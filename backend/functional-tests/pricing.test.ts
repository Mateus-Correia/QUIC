// Preço (rateio) e vagas, conferidos contra a regra documentada (docs/01-equipe-e-plano.md,
// "Preço"; docs/backend/arquitetura.md, seção 6):
//   custo/km = min(6,30 ÷ km/l + 0,25 ; R$ 0,90)
//   cota     = custo/km × km compartilhados × dias ÷ (passageiros + 1)
//   taxa     = 15% da cota, à parte; total = cota + taxa
// Parte 1: o motor (backend/matching/pricing.ts) contra o exemplo de referência.
// Parte 2: o preço que a API devolve, com motoristas descartáveis em vários cenários.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { monthlyPrice, ridesPerMonth } from '../matching/pricing.ts';
import {
  addSeedMember,
  apiDownReason,
  checkPrice,
  cleanupTempUsers,
  lerp,
  P,
  publish,
  restoreTestPassengers,
  randomPlate,
  rideInput,
  search,
  setPassengerRoutine,
  tempUser,
  type Session,
} from './helpers.ts';

describe('Regra de preço no motor (sem rede)', () => {
  test('exemplo de referência: 10 km, 3 passageiros + motorista, seg–sex → R$ 36,85 + R$ 5,53 = R$ 42,38', () => {
    const p = monthlyPrice({ sharedKm: 10, rides: { days: ['mon', 'tue', 'wed', 'thu', 'fri'] }, passengers: 3 });
    assert.equal(p.costPerKm, 0.67); // 6,50/13 + 0,17 (ANP e Inmetro, dez/2026)
    assert.equal(p.ridesPerMonth, 22);
    assert.equal(p.occupants, 4);
    assert.equal(p.costShare, 36.85);
    assert.equal(p.platformFee, 5.53);
    assert.equal(p.total, 42.38);
    assert.equal(p.sharePerRide, 1.68);
  });

  test('dias com viagem: seg–sex → 22, seg/qua/sex → 13, repetidos contam uma vez', () => {
    assert.equal(ridesPerMonth(['mon', 'tue', 'wed', 'thu', 'fri']), 22);
    assert.equal(ridesPerMonth(['mon', 'wed', 'fri']), 13);
    assert.equal(ridesPerMonth(['mon', 'mon', 'wed']), 9);
  });

  test('teto público: carro gastão rateia a R$ 0,90/km e marca costPerKmCapped', () => {
    const p = monthlyPrice({ sharedKm: 10, rides: 22, passengers: 1, vehicleCostPerKm: 6.5 / 5 + 0.17 });
    assert.equal(p.costPerKm, 0.9);
    assert.equal(p.costPerKmCapped, true);
    assert.equal(p.costShare, 99); // 0,90 × 10 × 22 ÷ 2
  });

  test('o motorista nunca lucra: soma das cotas < custo do trecho', () => {
    for (let n = 1; n <= 4; n++) {
      const p = monthlyPrice({ sharedKm: 12.3, rides: 22, passengers: n });
      assert.ok(p.costShare * n < 0.67 * 12.3 * 22, `${n} passageiros`);
    }
  });
});

const down = await apiDownReason();
if (down) console.log(`# testes de preço na API pulados: ${down}`);

const A = P.sulA;
const B = P.sulB;
const ROUTINE = {
  origin: { ...lerp(A, B, 0.15), label: 'Casa' },
  destination: { ...lerp(A, B, 0.9), label: 'Trabalho' },
  days: ['mon', 'tue', 'wed', 'thu', 'fri'],
  earliest: '07:45',
  latest: '08:00',
};

describe('Preço e vagas na resposta da API', { skip: down ?? false, timeout: 300_000 }, () => {
  let d: Session;
  let q: Session;
  let plate = randomPlate();
  const vehicle = (kmPerLiter: number | null) => ({ make: 'Renault', model: 'Sandero', color: 'Azul', plate, kmPerLiter });
  const ride = (over: Record<string, unknown> = {}) =>
    rideInput({ origin: A, destination: B, vehicle: vehicle(null), ...over });

  before(async () => {
    d = await tempUser('Pri Motorista');
    q = await tempUser('Teo Passageiro');
    await setPassengerRoutine(q, ROUTINE);
  });
  after(async () => {
    await cleanupTempUsers();
    await restoreTestPassengers();
  });

  async function publishAndFind(over: Record<string, unknown>, routine = ROUTINE) {
    const r = await publish(d.token, ride(over));
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const res = await search(q.token);
    const m = res.matches.find((x) => x.groupId === r.body.ride.group_id);
    assert.ok(m, `carona não apareceu (motivo: ${res.empty?.reason})`);
    checkPrice(m);
    return { m, groupId: r.body.ride.group_id as string };
  }

  for (const [kml, cpk, capped] of [
    [null, 0.67, false], // padrão: 13 km/l
    [12, 0.7117, false], // 6,50/12 + 0,17
    [50, 0.3, false], // 6,50/50 + 0,17
    [5, 0.9, true],
    [3, 0.9, true],
  ] as const) {
    test(`consumo ${kml ?? 'não informado'} km/l → custo/km R$ ${cpk}${capped ? ' (teto)' : ''}`, async () => {
      const { m } = await publishAndFind({ vehicle: vehicle(kml) });
      assert.equal(m.price.costPerKm, cpk);
      assert.equal(m.price.costPerKmCapped, capped);
      assert.equal(m.price.passengers, 1);
      assert.equal(m.price.occupants, 2);
    });
  }

  test('sem preço dinâmico: duas buscas seguidas dão o mesmo preço', async () => {
    const { groupId } = await publishAndFind({ vehicle: vehicle(null) });
    const a = (await search(q.token)).matches.find((x) => x.groupId === groupId);
    const b = (await search(q.token)).matches.find((x) => x.groupId === groupId);
    assert.deepEqual(a.price, b.price);
  });

  for (const [driverDays, passengerDays, common, rides] of [
    [['mon', 'tue', 'wed', 'thu', 'fri'], ['mon', 'wed', 'fri'], ['mon', 'wed', 'fri'], 13],
    [['mon', 'tue', 'wed', 'thu'], ['mon', 'tue', 'wed', 'thu', 'fri'], ['mon', 'tue', 'wed', 'thu'], 17],
    [['mon', 'tue', 'wed', 'thu', 'fri'], ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], ['mon', 'tue', 'wed', 'thu', 'fri'], 22],
    [['sat'], ['fri', 'sat'], ['sat'], 4],
  ] as const) {
    test(`dias: motorista ${driverDays.join('/')} × passageiro ${passengerDays.join('/')} → ${rides} viagens/mês`, async () => {
      const routine = { ...ROUTINE, days: [...passengerDays] };
      await setPassengerRoutine(q, routine);
      try {
        const { m } = await publishAndFind({ days: [...driverDays] }, routine);
        assert.deepEqual(m.commonDays, common);
        assert.equal(m.price.ridesPerMonth, rides);
      } finally {
        await setPassengerRoutine(q, ROUTINE);
      }
    });
  }

  test('com um passageiro já no grupo, o rateio divide por 3 (2 passageiros + motorista)', async () => {
    const solo = (await publishAndFind({ seats: 3, maxStops: 3 })).m;
    const r = await publish(d.token, ride({ seats: 3, maxStops: 3 }));
    await addSeedMember(r.body.ride.group_id, 3, lerp(A, B, 0.1), lerp(A, B, 0.95));
    const res = await search(q.token);
    const m = res.matches.find((x) => x.groupId === r.body.ride.group_id);
    assert.ok(m, `grupo com 1 passageiro não apareceu (motivo: ${res.empty?.reason})`);
    checkPrice(m);
    assert.equal(m.price.passengers, 2);
    assert.equal(m.price.occupants, 3);
    assert.equal(m.seatsLeft, 1);
    // mesmo trecho (o outro passageiro cobre o seu): a cota cai para ~2/3 da cota sozinho
    if (m.sharedKm === solo.sharedKm) {
      assert.ok(Math.abs(m.price.shareCents - (solo.price.shareCents * 2) / 3) <= 1);
    }
  });

  test('carro de 1 vaga: o primeiro vê 0 vagas restantes; ocupado, some da busca (nunca negativo)', async () => {
    await newDriver();
    const { m, groupId } = await publishAndFind({ seats: 1, maxStops: 1 });
    assert.equal(m.seatsTotal, 1);
    assert.equal(m.seatsLeft, 0);
    await addSeedMember(groupId, 4, lerp(A, B, 0.2), lerp(A, B, 0.8));
    const res = await search(q.token);
    assert.ok(!res.matches.some((x) => x.groupId === groupId));
    for (const x of res.matches) assert.ok(x.seatsLeft >= 0);
  });

  test('corrigido (BUG-2): vagas restantes deveriam respeitar o limite de paradas (4 vagas, limite 1 → 0 restantes)', async () => {
    await newDriver();
    const { m } = await publishAndFind({ seats: 4, maxStops: 1 });
    assert.equal(m.seatsLeft, 0, `mostra ${m.seatsLeft} vagas, mas o grupo fecha depois deste passageiro`);
  });

  /** Motorista novo (com outra placa): a carona anterior tem passageiro e não pode ser editada. */
  async function newDriver() {
    d = await tempUser('Pri Motorista');
    plate = randomPlate();
  }
});
