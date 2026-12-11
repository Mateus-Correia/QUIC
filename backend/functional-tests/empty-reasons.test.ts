// Motivo da lista vazia (empty.reason) que chega ao app em situações reais, e se o app
// tem texto para ele (EMPTY_TEXT de components/passenger/search-state.ts).
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import {
  addSeedMember,
  apiDownReason,
  cleanupTempUsers,
  importApp,
  lerp,
  P,
  publish,
  restoreTestPassengers,
  rideInput,
  search,
  setPassengerRoutine,
  tempUser,
  type Session,
} from './helpers.ts';

const down = await apiDownReason();
if (down) console.log(`# testes de motivo da lista vazia pulados: ${down}`);

const DIEGO_GROUP = '55555555-0000-4000-8000-000000000004';
// Coqueiros → Pantanal, no trajeto do Diego (grupo lotado no seed: 4 de 4)
const COQUEIROS_PANTANAL = {
  origin: { lat: -27.6, lng: -48.5652, label: 'Coqueiros' },
  destination: { lat: -27.6028, lng: -48.5152, label: 'Pantanal' },
  days: ['mon', 'tue', 'wed', 'thu', 'fri'],
  earliest: '07:30',
  latest: '07:50',
};

describe('Motivo da lista vazia (API local)', { skip: down ?? false, timeout: 240_000 }, () => {
  let q: Session;
  let emptyText: Record<string, string>;

  before(async () => {
    q = await tempUser('Lia Passageira');
    // search-state importa o store (React): só o mapa de textos interessa aqui
    emptyText = (await importApp('components/passenger/search-state.ts')).EMPTY_TEXT;
  });
  after(async () => {
    await cleanupTempUsers();
    await restoreTestPassengers();
  });

  test('grupo lotado do seed (Diego, 4/4) nunca aparece na busca', async () => {
    await setPassengerRoutine(q, COQUEIROS_PANTANAL);
    const res = await search(q.token);
    assert.ok(!res.matches.some((m) => m.groupId === DIEGO_GROUP));
    for (const m of res.matches) assert.ok(m.seatsLeft >= 0);
    if (res.empty) assert.ok(emptyText[res.empty.reason], `app sem texto para "${res.empty.reason}"`);
  });

  test('trajeto só com carro lotado: o motivo deveria ser car_full ("carros lotados")', { todo: 'BUG-1' }, async () => {
    await setPassengerRoutine(q, COQUEIROS_PANTANAL);
    const res = await search(q.token);
    assert.deepEqual(res.matches, []);
    assert.equal(res.empty?.reason, 'car_full');
  });

  test('corrigido (BUG-3): todo motivo devolvido pela API tem texto no app (passageiro que já está no único grupo do trajeto)', async () => {
    const d = await tempUser('Gil Motorista');
    const r = await publish(d.token, rideInput({ origin: P.sulA, destination: P.sulB }));
    assert.equal(r.status, 200);
    const routine = {
      origin: { ...lerp(P.sulA, P.sulB, 0.2), label: 'Casa' },
      destination: { ...lerp(P.sulA, P.sulB, 0.8), label: 'Trabalho' },
      days: ['mon', 'tue', 'wed', 'thu', 'fri'],
      earliest: '07:45',
      latest: '08:00',
    };
    await setPassengerRoutine(q, routine);
    await addSeedMember(r.body.ride.group_id, q.userId, routine.origin, routine.destination);
    const res = await search(q.token);
    assert.deepEqual(res.matches, []);
    const reason = res.empty!.reason;
    assert.ok(emptyText[reason], `a API respondeu empty.reason = "${reason}" e o app não tem texto para isso (tela vazia em branco)`);
  });
});
