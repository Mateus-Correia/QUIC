// Limites escolhidos pelo motorista ao publicar a carona: desvio máximo e limite de
// paradas (passageiros a buscar). Ambos são opcionais no Driver.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { FIXTURE_DRIVERS, FIXTURE_REQUESTS, HaversineProvider, evaluateDriver, findMatches } from '../index.ts';
import type { Driver, PassengerRequest } from '../index.ts';

const provider = new HaversineProvider();
const driver = (id: string): Driver => structuredClone(FIXTURE_DRIVERS.find((x) => x.id === id)!);
const request = (id: string): PassengerRequest => structuredClone(FIXTURE_REQUESTS.find((x) => x.id === id)!);

test('maxDetourMinutes do motorista afrouxa o limite padrão', () => {
  // Coqueiros → UFSC no carro do Bruno passa de 8 min (padrão).
  assert.equal(evaluateDriver(request('req-pedro'), driver('drv-bruno'), provider).ok, false);
  const loose = evaluateDriver(request('req-pedro'), driver('drv-bruno'), provider, { maxDriverDetourMinutes: 30 });
  assert.ok(loose.ok);
  const needed = loose.ok ? loose.match.detourMinutes : 0;
  assert.ok(needed > 8);
  // O motorista aceita um pouco mais que o necessário: casa sem mexer nas opções globais.
  const own = evaluateDriver(request('req-pedro'), { ...driver('drv-bruno'), maxDetourMinutes: needed + 0.5 }, provider);
  assert.ok(own.ok, JSON.stringify(own));
});

test('maxDetourMinutes do motorista aperta o limite e tem prioridade sobre as opções', () => {
  const r = request('req-juliana');
  const base = evaluateDriver(r, driver('drv-ana'), provider);
  assert.ok(base.ok, JSON.stringify(base));
  const detour = base.ok ? base.match.detourMinutes : 0;
  assert.ok(detour > 0.5, `desvio de referência ${detour}`);

  // Limite do motorista abaixo do desvio necessário: rejeita, mesmo com opção global folgada.
  const strict = { ...driver('drv-ana'), maxDetourMinutes: Math.max(0, detour - 0.5) };
  const ev = evaluateDriver(r, strict, provider, { maxDriverDetourMinutes: 30 });
  assert.equal(ev.ok, false);
  assert.equal(!ev.ok && ev.reason, 'detour_too_long');

  // Limite do motorista acima do desvio: aceita, mesmo com opção global apertada.
  const roomy = { ...driver('drv-ana'), maxDetourMinutes: detour + 1 };
  assert.ok(evaluateDriver(r, roomy, provider, { maxDriverDetourMinutes: 0 }).ok);
});

test('sem maxDetourMinutes vale o padrão das opções (comportamento anterior)', () => {
  const r = request('req-juliana');
  const a = evaluateDriver(r, driver('drv-ana'), provider);
  const b = evaluateDriver(r, { ...driver('drv-ana'), maxDetourMinutes: undefined }, provider);
  assert.deepEqual(a, b);
});

test('maxStops: grupo com o limite de passageiros atingido é rejeitado como car_full', () => {
  // Bruno tem 4 lugares e 1 passageira (Helena). Com limite 1, não aceita mais ninguém.
  const r = request('req-larissa');
  assert.ok(evaluateDriver(r, driver('drv-bruno'), provider).ok);
  const limited = { ...driver('drv-bruno'), maxStops: 1 };
  const ev = evaluateDriver(r, limited, provider);
  assert.equal(ev.ok, false);
  assert.equal(!ev.ok && ev.reason, 'car_full');
  // Limite 2: ainda cabe uma parada.
  assert.ok(evaluateDriver(r, { ...driver('drv-bruno'), maxStops: 2 }, provider).ok);
});

test('maxStops maior que seats não libera assento além dos oferecidos', () => {
  const d = { ...driver('drv-bruno'), seats: 1, maxStops: 6 };
  const ev = evaluateDriver(request('req-larissa'), d, provider);
  assert.equal(!ev.ok && ev.reason, 'car_full');
});

test('findMatches ignora o grupo no limite de paradas', () => {
  const r = request('req-larissa');
  const all = findMatches(r, [driver('drv-bruno')], provider);
  assert.equal(all.length, 1);
  assert.equal(findMatches(r, [{ ...driver('drv-bruno'), maxStops: 1 }], provider).length, 0);
});
