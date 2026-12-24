// Lógica da Edge Function match-search (backend/supabase/functions/match-search/core.ts)
// com dados iguais aos do seed.sql — roda sem banco e sem Deno.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildMatches, routePreview, toDriver, type GroupDetails } from '../../supabase/functions/match-search/core.ts';
import { haversineMeters } from '../geo.ts';
import type { PassengerRequest } from '../types.ts';

const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri'] as const;

// Grupo da Marina (Carvoeira → Sapiens Parque), com o Lucas — igual ao seed.
const marina: GroupDetails = {
  groupId: 'g-marina',
  seats: 4,
  days: [...WEEK],
  arrivalTime: '07:58',
  driver: { id: 'd-marina', displayName: 'Marina S.', avatarPath: null, rating: 4.9, ratingCount: 212, verified: true },
  vehicle: { make: 'Chevrolet', model: 'Onix', color: 'Prata', kmPerLiter: 12.5 },
  origin: { lat: -27.602, lng: -48.5262 },
  destination: { lat: -27.4372, lng: -48.4875 },
  routeLine: [
    [-48.5262, -27.602],
    [-48.5185, -27.589],
    [-48.506, -27.585],
    [-48.495, -27.54],
    [-48.489, -27.438],
    [-48.4875, -27.4372],
  ],
  members: [
    {
      memberId: 'm-lucas',
      passengerId: 'p-lucas',
      pickupOrder: 0,
      dropoffOrder: 1,
      pickup: { lat: -27.5893, lng: -48.518 },
      dropoff: { lat: -27.4382, lng: -48.4892 },
      window: { earliest: '07:45', latest: '08:00' },
    },
  ],
};

// Grupo lotado: 1 lugar, 1 passageiro.
const full: GroupDetails = {
  ...marina,
  groupId: 'g-full',
  seats: 1,
  driver: { ...marina.driver, id: 'd-full', displayName: 'Lotado' },
};

const me: PassengerRequest = {
  id: 'r-me',
  passengerId: 'p-me',
  origin: { lat: -27.589, lng: -48.5185 }, // Trindade
  destination: { lat: -27.438, lng: -48.489 }, // Sapiens Parque
  days: [...WEEK],
  arrivalWindow: { earliest: '07:45', latest: '08:00' },
};

test('toDriver mantém a ordem de embarque/desembarque do banco', () => {
  const d = toDriver(marina);
  assert.deepEqual(
    d.stops.map((s) => `${s.passengerId}:${s.kind}`),
    ['p-lucas:pickup', 'p-lucas:dropoff'],
  );
  assert.equal(d.routeLine?.[0].lat, -27.602);
  assert.ok(d.costPerKm && d.costPerKm > 0);
});

test('Trindade → Sapiens encaixa no grupo da Marina', () => {
  const { matches, empty } = buildMatches(me, [marina], 10);
  assert.equal(empty, null);
  assert.equal(matches.length, 1);
  const m = matches[0];
  assert.equal(m.groupId, 'g-marina');
  assert.equal(m.seatsLeft, 2);
  assert.equal(m.price.passengers, 2);
  assert.ok(m.detourMinutes <= 8);
  assert.ok(m.walkMeters <= 800);
  assert.equal(m.price.shareCents + m.price.platformFeeCents, m.price.totalCents);
  assert.match(m.price.memo, /Rateio/);
});

test('linha do tempo: saída, minhas duas paradas em ordem, chegada', () => {
  const { matches } = buildMatches(me, [marina], 10);
  const t = matches[0].timeline;
  assert.equal(t[0].kind, 'start');
  assert.equal(t.at(-1)!.kind, 'end');
  const mine = t.filter((s) => s.me);
  assert.deepEqual(
    mine.map((s) => s.kind),
    ['pickup', 'dropoff'],
  );
  for (let i = 1; i < t.length; i++) assert.ok(t[i].time >= t[i - 1].time, 'horários em ordem');
  assert.equal(t.length, 2 + 4); // saída + 2 passageiros × 2 paradas + chegada
});

test('resposta não vaza dados dos outros passageiros nem a casa do motorista', () => {
  const result = buildMatches(me, [marina], 10);
  const preview = result.matches[0].routePreview;
  assert.ok(preview.length >= 2, 'a resposta deveria trazer a prévia da rota');

  // Fora da prévia: nenhum id nem coordenada de terceiros (nem em pedaços de número).
  const rest = JSON.stringify({ ...result, matches: result.matches.map(({ routePreview: _p, ...m }) => m) });
  for (const secret of ['p-lucas', 'm-lucas', '-48.5262', '-48.4892', '-48.4875', '-27.602', '-27.4372']) {
    assert.ok(!rest.includes(secret), `não deveria conter ${secret}`);
  }

  // Na prévia: o caminho do motorista pode aparecer (passa pelos embarques por
  // definição), mas não as pontas nem as paradas exatas do Lucas.
  const secretPoints = [marina.origin, marina.destination, marina.members[0].pickup, marina.members[0].dropoff];
  for (const p of preview) {
    for (const s of secretPoints) assert.ok(!(p.lat === s.lat && p.lng === s.lng), `prévia contém ${s.lat},${s.lng}`);
    assert.ok(haversineMeters(p, marina.origin) >= 450, 'prévia perto da casa do motorista');
    assert.ok(haversineMeters(p, marina.destination) >= 450, 'prévia perto do trabalho do motorista');
  }
});

test('grupo lotado: lista vazia com motivo car_full', () => {
  const { matches, empty } = buildMatches(me, [full], 10);
  assert.equal(matches.length, 0);
  assert.deepEqual(empty, { reason: 'car_full', waitlist: true });
});

test('respeita o limite', () => {
  const g2 = { ...marina, groupId: 'g-2', driver: { ...marina.driver, id: 'd-2' } };
  assert.equal(buildMatches(me, [marina, g2], 1).matches.length, 1);
});

// ---------------------------------------------------------------------------
// Prévia da rota do motorista (LGPD M2): sem ~500 m em cada ponta
// ---------------------------------------------------------------------------

test('prévia da rota: pontas a ≥ 450 m da casa e do trabalho do motorista', () => {
  const { matches } = buildMatches(me, [marina], 10);
  const preview = matches[0].routePreview;
  assert.ok(preview.length >= 2, 'a prévia deveria ter ao menos 2 pontos');
  assert.ok(haversineMeters(preview[0], marina.origin) >= 450, 'começo perto demais da casa');
  assert.ok(haversineMeters(preview.at(-1)!, marina.destination) >= 450, 'fim perto demais do trabalho');
  // Nenhum ponto da prévia fica dentro do raio de 450 m das pontas.
  for (const p of preview) {
    assert.ok(haversineMeters(p, marina.origin) >= 450);
    assert.ok(haversineMeters(p, marina.destination) >= 450);
  }
});

test('prévia da rota: no máximo 60 pontos, mesmo com rota detalhada', () => {
  // Rota com 2.000 pontos em zigue-zague leve entre Carvoeira e Sapiens.
  const n = 2000;
  const dense: [number, number][] = Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    const wiggle = (i % 2 === 0 ? 1 : -1) * 0.0004;
    return [-48.5262 + (-48.4875 + 48.5262) * t + wiggle, -27.602 + (-27.4372 + 27.602) * t];
  });
  dense[0] = [-48.5262, -27.602];
  dense[n - 1] = [-48.4875, -27.4372];
  const preview = routePreview(toDriver({ ...marina, routeLine: dense }));
  assert.ok(preview.length >= 2 && preview.length <= 60, `pontos: ${preview.length}`);
  assert.ok(haversineMeters(preview[0], marina.origin) >= 450);
  assert.ok(haversineMeters(preview.at(-1)!, marina.destination) >= 450);
});

test('prévia da rota: rota que volta perto de casa também é cortada em linha reta', () => {
  // Sai de casa, dá a volta no quarteirão (fica < 500 m em linha reta por > 500 m percorridos) e segue.
  const loop: [number, number][] = [
    [-48.5262, -27.602],
    [-48.5232, -27.602], // ~300 m a leste
    [-48.5232, -27.5995], // ~280 m ao norte
    [-48.5262, -27.5995], // volta para oeste
    [-48.5262, -27.58],
    [-48.4875, -27.4372],
  ];
  const preview = routePreview(toDriver({ ...marina, routeLine: loop }));
  assert.ok(preview.length >= 2);
  for (const p of preview) assert.ok(haversineMeters(p, marina.origin) >= 450);
});

test('prévia da rota: rota curta demais para esconder as pontas não é enviada', () => {
  const short: GroupDetails = {
    ...marina,
    destination: { lat: -27.597, lng: -48.5262 }, // ~560 m da origem
    routeLine: [
      [-48.5262, -27.602],
      [-48.5262, -27.597],
    ],
  };
  assert.deepEqual(routePreview(toDriver(short)), []);
});

test('pacotes na resposta: dia, 1, 2 e 4 semanas e mês; o mês é o preço mensal', () => {
  const { matches } = buildMatches(me, [marina], 10);
  const m = matches[0];
  assert.deepEqual(
    m.packages.map((p) => p.kind),
    ['day', 'week', 'two_weeks', 'four_weeks', 'month'],
  );
  assert.deepEqual(
    m.packages.map((p) => p.rides),
    [1, 5, 10, 20, 22],
  );
  const month = m.packages.find((p) => p.kind === 'month')!;
  assert.equal(month.totalCents, m.price.totalCents);
  for (const p of m.packages) {
    assert.equal(p.totalCents, p.shareCents + p.platformFeeCents);
    assert.ok(p.perRideCents > 0);
  }
  // por viagem, o avulso custa mais que o mês (taxa 20% × 15%)
  assert.ok(m.packages[0].perRideCents > month.perRideCents);
});
