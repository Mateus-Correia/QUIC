// Testes unitários da lógica pura do app (sem servidor). Ficam aqui, e não em
// app/src/**/__tests__, porque o app usa o alias `@/` e módulos nativos: o
// `importApp()` de helpers.ts resolve o alias e troca react-native/expo-*/lib/supabase
// por stubs, sem instalar nada (veja README.md).
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { FLORIPA_BOUNDS, LIMITS, PLATE_RE as SERVER_PLATE_RE, normalizePlate as serverNormalize } from '../supabase/functions/ride-publish/core.ts';
import { monthlyPrice, packagesFromMonthly } from '../matching/pricing.ts';
import { importApp, metersBetween } from './helpers.ts';

const format = await importApp('lib/format.ts');
const types = await importApp('data/types.ts');
const places = await importApp('data/places.ts');
const api = await importApp('lib/api.ts');
const driverApi = await importApp('lib/driver-api.ts');
const passengerMap = await importApp('components/passenger/ride-map.ts');
const driverMap = await importApp('components/driver/ride-map.ts');
const searchState = await importApp('components/passenger/search-state.ts');
const store = await importApp('store/app-store.tsx');
const mock = await importApp('data/mock.ts');
const packages = await importApp('lib/packages.ts');

describe('format.ts', () => {
  test('brl arredonda para reais inteiros', () => {
    assert.equal(format.brl(140.9), 'R$ 141');
    assert.equal(format.brl(49), 'R$ 49');
  });
  test('brlCents usa vírgula e 2 casas', () => {
    assert.equal(format.brlCents(140.9), 'R$ 140,90');
    assert.equal(format.brlCents(0), 'R$ 0,00');
    assert.equal(format.brlCents(24.62), 'R$ 24,62');
  });
  test('walk: porta, mínimo de 1 min e 80 m/min', () => {
    assert.equal(format.walk(0), 'Na sua porta, sem caminhar');
    assert.equal(format.walk(30), '30 m · 1 min a pé');
    assert.equal(format.walk(400), '400 m · 5 min a pé');
    assert.equal(format.walk(250), '250 m · 3 min a pé');
  });
  test('formatPhone formata enquanto digita', () => {
    assert.equal(format.formatPhone(''), '');
    assert.equal(format.formatPhone('4'), '(4');
    assert.equal(format.formatPhone('48'), '(48');
    assert.equal(format.formatPhone('489'), '(48) 9');
    assert.equal(format.formatPhone('4899111'), '(48) 99111');
    assert.equal(format.formatPhone('48991111111'), '(48) 99111-1111');
    assert.equal(format.formatPhone('(48) 99111-1111'), '(48) 99111-1111', 'idempotente');
    assert.equal(format.formatPhone('489911111119999'), '(48) 99111-1111', 'corta em 11 dígitos');
  });
  test('corrigido (BUG-5): formatPhone com o +55 do preenchimento automático deveria ignorar o código do país', () => {
    assert.equal(format.formatPhone('+55 48 99111-1111'), '(48) 99111-1111');
  });
});

describe('data/types.ts — dias', () => {
  test('daysShort', () => {
    assert.equal(types.daysShort(['seg', 'ter', 'qua', 'qui', 'sex']), 'seg a sex');
    assert.equal(types.daysShort(['sex', 'qui', 'qua', 'ter', 'seg']), 'seg a sex');
    assert.equal(types.daysShort(['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom']), 'todos os dias');
    assert.equal(types.daysShort(['qua', 'seg']), 'seg · qua');
    assert.equal(types.daysShort(['sab', 'dom']), 'sab · dom');
  });
  test('toDbDays/fromDbDays: ida e volta na ordem da semana', () => {
    assert.deepEqual(types.toDbDays(['seg', 'sex', 'dom']), ['mon', 'fri', 'sun']);
    assert.deepEqual(types.fromDbDays(['sun', 'mon', 'fri']), ['seg', 'sex', 'dom']);
    const all = types.DAYS.map((d: any) => d.key);
    assert.deepEqual(types.fromDbDays(types.toDbDays(all)), all);
    assert.deepEqual(types.fromDbDays(['xyz']), []);
  });
});

describe('data/places.ts — searchPlaces', () => {
  test('ignora acento, caixa e espaços; precisa de 2 letras', () => {
    assert.deepEqual(places.searchPlaces('a'), []);
    assert.deepEqual(places.searchPlaces(' '), []);
    assert.deepEqual(places.searchPlaces('TRINDADE').map((p: any) => p.label), ['Trindade']);
    assert.deepEqual(places.searchPlaces('  corrego ').map((p: any) => p.label), ['Córrego Grande']);
    assert.deepEqual(places.searchPlaces('sao jose').map((p: any) => p.label), ['Kobrasol, São José', 'Campinas, São José']);
    assert.deepEqual(places.searchPlaces('ufsc').map((p: any) => p.label), ['UFSC — Reitoria']);
  });
  test('limite padrão 4 e configurável', () => {
    assert.equal(places.searchPlaces('ca').length, 4, '5 lugares têm "ca"');
    assert.equal(places.searchPlaces('ca', 2).length, 2);
    assert.equal(places.searchPlaces('zzz').length, 0);
  });
  test('todo lugar da lista está dentro da área que o servidor aceita e é único', () => {
    const b = FLORIPA_BOUNDS;
    for (const p of places.PLACES) {
      assert.ok(p.lat >= b.minLat && p.lat <= b.maxLat && p.lng >= b.minLng && p.lng <= b.maxLng, p.label);
    }
    assert.equal(new Set(places.PLACES.map((p: any) => p.label)).size, places.PLACES.length);
  });
});

// ----------------------------------------------------------------- api.ts / toGroup
const apiMatch = (over: Record<string, unknown> = {}) => ({
  groupId: 'g1',
  driver: { id: 'd1', displayName: 'Ana R.', rating: null, ratingCount: 0, verified: false },
  vehicle: { make: 'Fiat', model: 'Argo', color: 'Prata' },
  pickup: { location: { lat: -27.6, lng: -48.52 }, mode: 'route_point', walkMeters: 250, time: '07:31' },
  dropoff: { location: { lat: -27.44, lng: -48.49 }, mode: 'door', walkMeters: 0, time: '07:56' },
  detourMinutes: 4.5,
  commonDays: ['fri', 'mon'],
  seatsTotal: 4,
  seatsLeft: 1,
  sharedKm: 12.3,
  timeline: [
    { time: '07:20', kind: 'start', me: false },
    { time: '07:25', kind: 'pickup', me: false },
    { time: '07:31', kind: 'pickup', me: true },
    { time: '07:50', kind: 'dropoff', me: false },
    { time: '07:56', kind: 'dropoff', me: true },
    { time: '07:58', kind: 'end', me: false },
  ],
  price: { totalCents: 4902, shareCents: 4263, platformFeeCents: 639, memo: '…' },
  ...over,
});

describe('lib/api.ts — toGroup (resposta da API → tela)', () => {
  test('mapeia motorista, carro, pontos, preço e vagas', () => {
    const g = api.toGroup(apiMatch());
    assert.equal(g.id, 'g1');
    assert.deepEqual(g.driver, { name: 'Ana R.', rating: 0, trips: 0, car: 'Argo prata', plate: '', verified: false });
    assert.deepEqual(g.pickup, { label: 'Ponto na rota, 250 m a pé', time: '07:31', walkMeters: 250 });
    assert.deepEqual(g.dropoff, { label: 'No seu destino', time: '07:56', walkMeters: 0 });
    assert.equal(g.detourMin, 5);
    assert.equal(g.priceMonth, 49.02);
    assert.equal(g.seatsTotal, 4);
    assert.equal(g.seatsTaken, 2, '4 vagas − 1 restante − você');
    assert.deepEqual(g.days, ['seg', 'sex']);
    assert.deepEqual(g.members, []);
    assert.equal(g.kmShared, 12.3);
    assert.deepEqual(g.pickupPoint, { lat: -27.6, lng: -48.52 });
    assert.deepEqual(g.routePreview, [], 'sem routePreview (resposta antiga) → lista vazia');
  });
  test('rótulos da linha do tempo distinguem as suas paradas das dos outros', () => {
    const g = api.toGroup(apiMatch());
    assert.deepEqual(
      g.stops.map((s: any) => s.label),
      ['Saída do motorista', 'Embarque de outro passageiro', 'Seu embarque', 'Desembarque de outro passageiro', 'Seu desembarque', 'Chegada do motorista'],
    );
  });
  test('embarque na porta e primeiro passageiro (ninguém no carro)', () => {
    const g = api.toGroup(
      apiMatch({
        pickup: { location: { lat: 0, lng: 0 }, mode: 'door', walkMeters: 0, time: '07:00' },
        seatsLeft: 3,
        driver: { id: 'd', displayName: 'X', rating: 4.8, ratingCount: 9, verified: true },
        routePreview: [{ lat: 1, lng: 2 }, { lat: 3, lng: 4 }],
      }),
    );
    assert.equal(g.pickup.label, 'Na sua porta');
    assert.equal(g.seatsTaken, 0);
    assert.equal(g.driver.rating, 4.8);
    assert.equal(g.routePreview.length, 2);
  });
});

// ------------------------------------------------------------ driver-api.ts
const rideRow = (over: Record<string, unknown> = {}) => ({
  group_id: 'g9',
  status: 'paused',
  seats: 3,
  seats_filled: 1,
  days: ['fri', 'mon'],
  arrival_time: '07:30:00',
  planned_departure: null,
  max_detour_minutes: '8.0',
  max_stops: 2,
  origin_label: null,
  destination_label: 'Sapiens',
  origin_lat: -27.6,
  origin_lng: -48.5,
  destination_lat: -27.44,
  destination_lng: -48.49,
  route_line: null,
  stops: [{ lat: -27.55, lng: -48.5, label: null }],
  distance_m: 21000,
  duration_s: 1800,
  vehicle: { id: 'v1', make: 'Fiat', model: 'Argo', color: 'Branco', plate: 'TST1A23', kmPerLiter: null },
  ...over,
});

describe('lib/driver-api.ts', () => {
  test('toMyRide: rótulos padrão, dias do app, horários HH:MM e números', () => {
    const r = driverApi.toMyRide(rideRow());
    assert.equal(r.groupId, 'g9');
    assert.equal(r.status, 'paused');
    assert.equal(r.seatsFilled, 1);
    assert.deepEqual(r.days, ['seg', 'sex']);
    assert.equal(r.arrival, '07:30');
    assert.equal(r.departure, null);
    assert.equal(r.maxDetourMinutes, 8);
    assert.equal(r.origin.label, 'Partida');
    assert.equal(r.destination.label, 'Sapiens');
    assert.deepEqual(r.stops, [{ lat: -27.55, lng: -48.5, label: 'Parada 1' }]);
    assert.deepEqual(r.routeLine, []);
    assert.equal(r.vehicle.kmPerLiter, null);
    const r2 = driverApi.toMyRide(rideRow({ planned_departure: '07:00', route_line: [[-48.5, -27.6], [-48.49, -27.44]], vehicle: { ...rideRow().vehicle, kmPerLiter: '12.5' } }));
    assert.equal(r2.departure, '07:00');
    assert.deepEqual(r2.routeLine, [{ lat: -27.6, lng: -48.5 }, { lat: -27.44, lng: -48.49 }]);
    assert.equal(r2.vehicle.kmPerLiter, 12.5);
  });
  test('localRide (modo demonstração): aberta, sem passageiros, linha reta pelas paradas', () => {
    const draft = {
      origin: { lat: 1, lng: 1, label: 'A' },
      destination: { lat: 3, lng: 3, label: 'B' },
      stops: [{ lat: 2, lng: 2, label: 'S' }],
      days: ['seg'],
      arrival: '08:00',
      seats: 2,
      maxStops: 2,
      maxDetourMinutes: 5,
      vehicle: { make: 'a', model: 'b', color: 'c', plate: 'ABC1D23', kmPerLiter: null },
    };
    const r = driverApi.localRide(draft);
    assert.equal(r.status, 'open');
    assert.equal(r.groupId, 'local-ride');
    assert.equal(r.seatsFilled, 0);
    assert.deepEqual(r.routeLine, [{ lat: 1, lng: 1 }, { lat: 2, lng: 2 }, { lat: 3, lng: 3 }]);
    assert.equal(driverApi.localRide(draft, { ...r, groupId: 'antigo' }).groupId, 'antigo');
  });
  test('placa: normalização e padrão iguais aos do servidor', () => {
    for (const raw of ['abc-1d23', ' ABC1234 ', 'a b c 1 d 2 3', 'ABC12', 'AB1C234', '1BC1D23']) {
      assert.equal(driverApi.normalizePlate(raw), serverNormalize(raw));
      const n = driverApi.normalizePlate(raw);
      assert.equal(driverApi.PLATE_RE.test(n), SERVER_PLATE_RE.test(n), raw);
    }
    assert.ok(driverApi.PLATE_RE.test('ABC1D23'));
    assert.ok(driverApi.PLATE_RE.test('ABC1234'));
    assert.ok(!driverApi.PLATE_RE.test('ABC-1D23'));
  });
  test('limites da tela /publish batem com os do servidor', () => {
    const app = driverApi.RIDE_LIMITS;
    assert.deepEqual(app.seats, LIMITS.seats);
    assert.deepEqual(app.kmPerLiter, LIMITS.kmPerLiter);
    assert.equal(app.maxStopsOnRoute, LIMITS.maxWaypoints);
    for (const d of app.detourOptions) assert.ok(d >= LIMITS.detour.min && d <= LIMITS.detour.max, `${d} min`);
  });
  test('rideErrorMessage: mensagem do servidor quando é RideError, senão a genérica', () => {
    const e = new driverApi.RideError('Placa inválida.', 'invalid_input', [{ field: 'vehicle.plate', message: 'Placa inválida.' }]);
    assert.equal(e.name, 'RideError');
    assert.equal(e.fields.length, 1);
    assert.equal(driverApi.rideErrorMessage(e, () => 'genérica'), 'Placa inválida.');
    assert.equal(driverApi.rideErrorMessage(new Error('x'), () => 'genérica'), 'genérica');
    assert.deepEqual(new driverApi.RideError('m', 'c').fields, []);
  });
});

// ------------------------------------------------------------ mapas
const routine = {
  origin: 'Casa',
  destination: 'Trabalho',
  originPoint: { lat: -27.6, lng: -48.52 },
  destinationPoint: { lat: -27.44, lng: -48.49 },
  days: ['seg'],
  arrival: '08:00',
};
const group = (id: string, over: Record<string, unknown> = {}) => ({
  ...api.toGroup(apiMatch({ groupId: id })),
  routePreview: [{ lat: -27.59, lng: -48.51 }, { lat: -27.5, lng: -48.5 }],
  ...over,
});

describe('components/passenger/ride-map.ts', () => {
  test('idleMap: só a origem (se tiver coordenada)', () => {
    assert.deepEqual(passengerMap.idleMap(routine), {
      markers: [{ id: 'origin', point: routine.originPoint, kind: 'origin', label: 'Casa' }],
      routes: [],
    });
    assert.deepEqual(passengerMap.idleMap({ ...routine, originPoint: undefined }).markers, []);
  });
  test('ridesMap sem seleção: rotas apagadas das caronas com prévia ≥ 2 pontos + origem/destino', () => {
    const groups = [group('a'), group('b', { routePreview: [{ lat: 0, lng: 0 }] }), group('c', { routePreview: undefined })];
    const m = passengerMap.ridesMap(routine, groups, undefined);
    assert.deepEqual(m.routes.map((r: any) => [r.id, r.tone]), [['ride-a', 'muted']]);
    assert.deepEqual(m.markers.map((x: any) => x.kind), ['origin', 'destination']);
  });
  test('ridesMap com seleção: selecionada por último em destaque; caminhada só onde walk > 0', () => {
    const a = group('a');
    const sel = group('sel'); // embarque 250 m a pé, desembarque na porta
    const m = passengerMap.ridesMap(routine, [a, sel], sel);
    assert.deepEqual(m.routes.map((r: any) => [r.id, r.tone]), [
      ['ride-a', 'muted'],
      ['ride-sel', 'primary'],
      ['walk-pickup', 'walk'],
    ]);
    assert.deepEqual(m.routes.at(-1).points, [routine.originPoint, sel.pickupPoint]);
    assert.deepEqual(m.markers.map((x: any) => x.id), ['origin', 'destination', 'pickup']);
    assert.equal(m.markers[2].label, 'Embarque 07:31');
  });
  test('ridesMap: na porta nos dois pontos não repete pino nem desenha caminhada', () => {
    const sel = group('s', {
      pickup: { label: 'Na sua porta', time: '07:00', walkMeters: 0 },
      dropoff: { label: 'No seu destino', time: '07:40', walkMeters: 0 },
    });
    const m = passengerMap.ridesMap(routine, [sel], sel);
    assert.deepEqual(m.markers.map((x: any) => x.id), ['origin', 'destination']);
    assert.deepEqual(m.routes.map((r: any) => r.tone), ['primary']);
  });
  test('ridesMap: desembarque a pé desenha a linha do ponto até o destino', () => {
    const sel = group('s', {
      pickup: { label: 'Na sua porta', time: '07:00', walkMeters: 0 },
      dropoff: { label: 'Ponto', time: '07:40', walkMeters: 120 },
    });
    const m = passengerMap.ridesMap(routine, [], sel);
    const walk = m.routes.find((r: any) => r.id === 'walk-dropoff');
    assert.deepEqual(walk.points, [sel.dropoffPoint, routine.destinationPoint]);
    assert.ok(m.markers.some((x: any) => x.id === 'dropoff' && x.label === 'Desembarque 07:40'));
  });
  test('ridesMap: rotina sem coordenadas não desenha caminhada (sem ponto de partida)', () => {
    const sel = group('s');
    const m = passengerMap.ridesMap({ ...routine, originPoint: undefined, destinationPoint: undefined }, [sel], sel);
    assert.ok(!m.routes.some((r: any) => r.tone === 'walk'));
    assert.deepEqual(m.markers.map((x: any) => x.id), ['pickup']);
  });
});

describe('components/driver/ride-map.ts', () => {
  const A = { lat: -27.6, lng: -48.5, label: 'Casa' };
  const B = { lat: -27.44, lng: -48.49, label: 'Trabalho' };
  const S = { lat: -27.5, lng: -48.5, label: 'Escola' };
  test('pinos na ordem partida → paradas → destino; parada vazia é pulada sem renumerar', () => {
    const m = driverMap.rideMap({ origin: A, destination: B, stops: [null, S] });
    assert.deepEqual(m.markers.map((x: any) => [x.id, x.kind, x.label]), [
      ['origin', 'origin', 'Casa'],
      ['stop-1', 'stop', 'Escola'],
      ['destination', 'destination', 'Trabalho'],
    ]);
    assert.deepEqual(m.markers[0].point, { lat: A.lat, lng: A.lng }, 'ponto sem o label');
  });
  test('sem rota do servidor: linha reta pelas paradas preenchidas', () => {
    const m = driverMap.rideMap({ origin: A, destination: B, stops: [S, null] });
    assert.deepEqual(m.routes, [{ id: 'ride', tone: 'primary', points: [A, S, B].map(({ lat, lng }) => ({ lat, lng })) }]);
  });
  test('com rota do servidor (≥ 2 pontos), usa a rota; com 1 ponto, cai na reta', () => {
    const line = [{ lat: 1, lng: 1 }, { lat: 2, lng: 2 }, { lat: 3, lng: 3 }];
    assert.deepEqual(driverMap.rideMap({ origin: A, destination: B, stops: [], routeLine: line }).routes[0].points, line);
    assert.equal(driverMap.rideMap({ origin: A, destination: B, stops: [], routeLine: [line[0]] }).routes[0].points.length, 2);
  });
  test('sem partida ou sem destino: nenhuma linha', () => {
    assert.deepEqual(driverMap.rideMap({ origin: A, destination: null, stops: [S] }).routes, []);
    assert.deepEqual(driverMap.rideMap({ origin: null, destination: null, stops: [] }), { markers: [], routes: [] });
  });
});

// ------------------------------------------------------------ busca e mensagens
describe('components/passenger/search-state.ts', () => {
  test('runSearch: buscando → resultado vazio com motivo', async () => {
    searchState.resetSearchStatus();
    let release!: (v: any) => void;
    const p = searchState.runSearch(() => new Promise((r) => (release = r)));
    assert.deepEqual(searchState.getSearchStatus(), { loading: true, error: null, empty: null });
    release({ groups: [], empty: 'no_drivers' });
    assert.equal(await p, true);
    assert.deepEqual(searchState.getSearchStatus(), { loading: false, error: null, empty: 'no_drivers' });
  });
  test('runSearch: erro de rede vira mensagem amigável e limpa o motivo', async () => {
    const ok = await searchState.runSearch(async () => {
      throw new TypeError('Failed to fetch');
    });
    assert.equal(ok, false);
    assert.deepEqual(searchState.getSearchStatus(), {
      loading: false,
      error: 'Sem conexão. Verifique a internet e tente de novo.',
      empty: null,
    });
    searchState.resetSearchStatus();
    assert.deepEqual(searchState.getSearchStatus(), { loading: false, error: null, empty: null });
  });
  test('nova busca com resultado limpa o erro anterior', async () => {
    await searchState.runSearch(async () => {
      throw new Error('boom');
    });
    await searchState.runSearch(async () => ({ groups: [{}], empty: null }));
    assert.deepEqual(searchState.getSearchStatus(), { loading: false, error: null, empty: null });
  });
  test('há texto para cada motivo documentado no contrato (api.md)', () => {
    for (const r of ['no_common_days', 'car_full', 'out_of_corridor', 'detour_too_long', 'time_window', 'no_drivers', 'passenger_delay']) {
      assert.ok(searchState.EMPTY_TEXT[r]?.length > 10, r);
    }
  });
  test('corrigido (BUG-3): há texto para todo motivo que o motor pode devolver (inclui already_in_group)', () => {
    assert.ok(searchState.EMPTY_TEXT.already_in_group, 'already_in_group sem texto');
  });
});

describe('store/app-store.tsx — friendlyError', () => {
  test('traduz os erros do Supabase Auth e de rede', () => {
    assert.equal(store.friendlyError(new Error('Token has expired or is invalid')), 'Código inválido ou vencido. Confira e tente de novo.');
    assert.equal(store.friendlyError(new Error('Invalid OTP')), 'Código inválido ou vencido. Confira e tente de novo.');
    assert.equal(
      store.friendlyError(new Error('For security purposes, you can only request this after 5 seconds.')),
      'Muitas tentativas. Espere um pouco e tente de novo.',
    );
    assert.equal(store.friendlyError(new Error('Email rate limit exceeded')), 'Muitas tentativas. Espere um pouco e tente de novo.');
    assert.equal(store.friendlyError(new TypeError('Network request failed')), 'Sem conexão. Verifique a internet e tente de novo.');
    assert.equal(store.friendlyError('qualquer coisa'), 'Algo deu errado. Tente de novo em instantes.');
  });
});

describe('data/mock.ts (modo demonstração, sem servidor)', () => {
  test('preço simulado bate com a fórmula do servidor (custo R$ 0,67, +15% no mês)', () => {
    for (const g of mock.GROUPS) {
      const passengers = Math.min(g.seatsTaken, g.seatsTotal - 1) + 1;
      const server = monthlyPrice({ sharedKm: g.kmShared, rides: { days: g.days.length }, passengers });
      assert.ok(Math.abs(g.priceMonth - server.total) <= 0.01, `${g.id}: ${g.priceMonth} × ${server.total}`);
      assert.ok(server.costPerKm <= 0.9);
    }
  });
  test('pacotes do modo demonstração batem com os do servidor', () => {
    for (const g of mock.GROUPS) {
      const passengers = Math.min(g.seatsTaken, g.seatsTotal - 1) + 1;
      const month = monthlyPrice({ sharedKm: g.kmShared, rides: { days: g.days.length }, passengers });
      const server = packagesFromMonthly(month, g.days.length);
      assert.deepEqual(
        g.packages.map((p: any) => [p.kind, p.rides]),
        server.map((p) => [p.kind, p.ridesPerMonth]),
      );
      for (const [i, p] of g.packages.entries()) {
        assert.ok(Math.abs(p.totalCents / 100 - server[i].total) <= 0.02, `${g.id}/${p.kind}: ${p.totalCents} × ${server[i].total}`);
      }
    }
  });
  test('período do pacote: começa no próximo dia de carona e conta as viagens', () => {
    // segunda, 14/12/2026
    const mon = new Date(2026, 11, 14, 9, 0);
    const day = packages.packagePeriod(['seg', 'qua', 'sex'], 1, mon);
    assert.equal(day.start.getDate(), 16); // amanhã (ter) não tem carona: quarta
    assert.equal(day.end.getDate(), 16);
    const week = packages.packagePeriod(['seg', 'ter', 'qua', 'qui', 'sex'], 5, new Date(2026, 11, 18, 9, 0)); // sexta
    assert.equal(packages.periodLabel(week), 'seg, 21/12 a sex, 25/12');
    assert.equal(packages.ridesIn('month', 5), 22);
    assert.equal(packages.ridesIn('two_weeks', 3), 6);
  });
  test('findGroups: só dias em comum, lotados por último, depois menor desvio', () => {
    const r = mock.findGroups({ ...mock.DEFAULT_ROUTINE, days: ['seg', 'ter', 'qua', 'qui', 'sex'] });
    const fullIdx = r.findIndex((g: any) => g.seatsTaken >= g.seatsTotal);
    if (fullIdx >= 0) assert.ok(r.slice(fullIdx).every((g: any) => g.seatsTaken >= g.seatsTotal));
    assert.deepEqual(mock.findGroups({ ...mock.DEFAULT_ROUTINE, days: ['dom'] }), []);
    const mwf = mock.findGroups({ ...mock.DEFAULT_ROUTINE, days: ['ter'] });
    assert.ok(mwf.every((g: any) => g.days.includes('ter')));
  });
});

// ------------------------------------------------------------ sessão cifrada
describe('lib/secure-session-storage.ts (sessão persistida, com stubs nativos)', async () => {
  const { authStorage } = await importApp('lib/secure-session-storage.ts');
  const { asyncStore } = await import('./stubs/async-storage.ts');
  const { secureStore } = await import('./stubs/secure-store.ts');
  const KEY = 'sb-127-auth-token';
  const session = JSON.stringify({ access_token: 'eyJ…', user: { phone: '5548991111111', nome: 'João Ação 🚗' } });

  test('grava cifrado no AsyncStorage e a chave AES no SecureStore; lê de volta igual (UTF-8)', async () => {
    await authStorage.setItem(KEY, session);
    const sealed = asyncStore.get(KEY)!;
    assert.ok(sealed && !sealed.includes('access_token'), 'sessão em texto puro no AsyncStorage');
    assert.equal(secureStore.size, 1);
    const [name] = [...secureStore.keys()];
    assert.match(name, /^click\.k\.[A-Za-z0-9._-]+$/);
    assert.equal(await authStorage.getItem(KEY), session);
  });
  test('cada gravação troca a chave', async () => {
    const before = [...secureStore.values()][0];
    await authStorage.setItem(KEY, session);
    assert.notEqual([...secureStore.values()][0], before);
    assert.equal(await authStorage.getItem(KEY), session);
  });
  test('nome de chave com caracteres inválidos para o SecureStore é sanitizado', async () => {
    await authStorage.setItem('sb:auth/token@x', 'v');
    assert.equal(await authStorage.getItem('sb:auth/token@x'), 'v');
    await authStorage.removeItem('sb:auth/token@x');
  });
  test('dado adulterado ou chave perdida: devolve null e apaga tudo (pede login de novo)', async () => {
    const sealed = asyncStore.get(KEY)!;
    const bytes = Buffer.from(sealed, 'base64');
    bytes[bytes.length - 1] ^= 0xff;
    asyncStore.set(KEY, bytes.toString('base64'));
    assert.equal(await authStorage.getItem(KEY), null);
    assert.equal(asyncStore.has(KEY), false);
    assert.equal(secureStore.size, 0);

    await authStorage.setItem(KEY, session);
    secureStore.clear();
    assert.equal(await authStorage.getItem(KEY), null);
    assert.equal(asyncStore.has(KEY), false);
  });
  test('sessão antiga sem cifra (texto puro) é descartada', async () => {
    asyncStore.set(KEY, session);
    assert.equal(await authStorage.getItem(KEY), null);
    assert.equal(asyncStore.has(KEY), false);
  });
  test('removeItem apaga os dois lados; ler sem nada devolve null', async () => {
    await authStorage.setItem(KEY, session);
    await authStorage.removeItem(KEY);
    assert.equal(asyncStore.size, 0);
    assert.equal(secureStore.size, 0);
    assert.equal(await authStorage.getItem(KEY), null);
  });
});

// garante que metersBetween (usado nas conferências da API) está certo
test('helpers: metersBetween ~ 1 grau de latitude = 111 km', () => {
  assert.ok(Math.abs(metersBetween({ lat: 0, lng: 0 }, { lat: 1, lng: 0 }) - 111_195) < 50);
});

// ---------------------------------------------------------------------------
// Conta (0006): as regras do app batem com as do banco
// ---------------------------------------------------------------------------
describe('conta: nome, e-mail e termos', () => {
  const coreName = (s: string) => {
    // public.public_name / match-search publicName
    const parts = s.trim().split(/\s+/).filter(Boolean);
    return parts.length < 2 ? parts[0] ?? '' : `${parts[0]} ${parts[parts.length - 1].replace(/\.$/, '').charAt(0).toUpperCase()}.`;
  };
  test('nome público: primeiro nome + inicial do último sobrenome', () => {
    assert.equal(format.publicName('Ana Ribeiro'), 'Ana R.');
    assert.equal(format.publicName('  maria   josé da silva  '), 'maria S.');
    assert.equal(format.publicName("Élodie D'Ávila"), 'Élodie D.');
    for (const n of ['Ana Ribeiro', 'João Pedro', 'Zé Mané-Ção']) assert.equal(format.publicName(n), coreName(n));
  });
  test('nome completo: aceita os mesmos nomes que o banco', () => {
    for (const ok of ['Ana Ribeiro', "Élodie D'Ávila-Prado", 'Zé Mané-Ção', 'João  Pedro']) assert.equal(format.fullNameError(ok), null, ok);
  });
  test('nome completo: recusa o que o banco recusa, com mensagem para a tela', () => {
    for (const bad of ['', 'Ana', 'Ana 123', 'Ana <b>', 'Suporte Click', 'Equipe Oficial', `${'A'.repeat(31)} Silva`]) {
      assert.equal(typeof format.fullNameError(bad), 'string', bad);
    }
    assert.match(format.fullNameError('Ana'), /sobrenome/);
  });
  test('e-mail: formato plausível', () => {
    for (const ok of ['a@b.co', 'duda.martins+click@example.com.br']) assert.ok(format.isEmail(ok), ok);
    for (const bad of ['duda@', '@example.com', 'duda@example', 'duda example@x.com', 'a@b.c']) assert.ok(!format.isEmail(bad), bad);
  });
  test('textos legais: termos e privacidade têm título, data e seções', async () => {
    const { LEGAL } = await importApp('data/legal.ts');
    for (const doc of ['terms', 'privacy']) {
      assert.ok(LEGAL[doc].title && LEGAL[doc].updated && LEGAL[doc].sections.length >= 5, doc);
    }
  });
  test('friendlyError traduz os erros novos da conta', () => {
    assert.match(store.friendlyError({ code: 'email_exists', message: 'A user with this email address has already been registered' }), /outra conta/);
    assert.match(store.friendlyError({ code: '23514', message: 'violates check constraint "profile_private_full_name_format"' }), /nome/);
  });
});

describe('lib/notifications.ts (lembrete de embarque, no aparelho)', () => {
  test('agenda um lembrete por viagem do pacote, 10 min antes, só no futuro, e troca os antigos', async () => {
    const notifications = await importApp('lib/notifications.ts');
    const stub = await import('./stubs/expo-notifications.ts');
    const base = new Date();
    const day = (n: number) => new Date(base.getFullYear(), base.getMonth(), base.getDate() + n);
    const n1 = await notifications.schedulePickupReminders({ dates: [day(1), day(2)], pickupTime: '07:32', driverName: 'Marina S.' });
    assert.equal(n1, 2);
    // ontem já passou: não agenda
    const n2 = await notifications.schedulePickupReminders({ dates: [day(-1), day(1), day(3), day(5)], pickupTime: '07:05', driverName: 'Marina S.' });
    assert.equal(n2, 3);
    const all = await stub.getAllScheduledNotificationsAsync();
    assert.equal(all.length, 3, 'os lembretes antigos deveriam ter sido trocados');
    for (const n of all) {
      assert.equal(n.trigger.type, 'date', 'lembrete com data: acaba junto com a reserva');
      assert.equal(n.trigger.date.getHours(), 6);
      assert.equal(n.trigger.date.getMinutes(), 55);
    }
    await notifications.cancelPickupReminders();
    assert.equal((await stub.getAllScheduledNotificationsAsync()).length, 0);
  });
  test('situação da reserva: antes, durante e depois; pacote que renova não termina', () => {
    const sub = { periodStart: '2026-12-15', periodEnd: '2026-12-28', autoRenew: false };
    assert.equal(packages.reservationStatus(sub, new Date(2026, 11, 14, 22)), 'upcoming');
    assert.equal(packages.reservationStatus(sub, new Date(2026, 11, 15, 6)), 'active');
    assert.equal(packages.reservationStatus(sub, new Date(2026, 11, 28, 23)), 'active');
    assert.equal(packages.reservationStatus(sub, new Date(2026, 11, 29, 0, 1)), 'ended');
    assert.equal(packages.reservationStatus({ ...sub, autoRenew: true }, new Date(2027, 0, 10)), 'active');
    assert.equal(packages.packageRideDates(['seg', 'qua'], 3, new Date(2026, 11, 14)).map((d: Date) => d.getDate()).join(','), '16,21,23');
  });
  test('cada tipo de notificação abre a tela certa', async () => {
    const notifications = await importApp('lib/notifications.ts');
    assert.equal(notifications.notificationTarget({ kind: 'group_closed' }), '/matches');
    assert.equal(notifications.notificationTarget({ kind: 'member_joined' }), '/today');
  });
});
