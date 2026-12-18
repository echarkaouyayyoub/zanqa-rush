import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { runInNewContext } from 'node:vm';
import { setTimeout as pause } from 'node:timers/promises';
import { createLanServer } from '../server.mjs';
import '../src/sim.js';

const Sim = globalThis.Sim;
const browserSource = await readFile(new URL('../src/lan.js', import.meta.url), 'utf8');

async function serve(t, sim = Sim, grace = 45) {
  const server = createLanServer(sim, grace);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const clients = [];
  t.after(async () => {
    await Promise.all(clients.map(c => c.lan.leave()));
    server.close();
    server.closeAllConnections();
  });

  // Run each instance of the actual browser client with its own globals.
  function client() {
    const context = {
      location: { protocol: 'http:' }, addEventListener: () => {},
      fetch: (path, init) => fetch(base + path, init),
      setInterval, setTimeout, clearInterval, clearTimeout, AbortController, TextDecoder, performance
    };
    runInNewContext(browserSource, context);
    const c = { lan: context.Lan, frame: null, errors: [] };
    c.lan.onstate = frame => { c.frame = frame; };
    c.lan.onerror = message => c.errors.push(message);
    clients.push(c);
    return c;
  }
  const post = (action, fields, headers = {}) => fetch(base + '/lan/' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(fields)
  });
  return { base, post, client };
}

async function until(check) {
  const end = performance.now() + 4000;
  while (!check()) {
    if (performance.now() > end) assert.fail('Timed out waiting for LAN state');
    await pause(10);
  }
}

test('Only game assets and same-origin requests are allowed', async t => {
  const { base, post } = await serve(t);
  assert.equal((await fetch(base + '/src/lan.js')).status, 200);
  assert.equal((await fetch(base + '/fonts/SpaceGrotesk_700Bold.woff')).headers.get('content-type'), 'font/woff');
  for (const url of ['/server.mjs', '/tests/lan.test.mjs', '/.git/config', '/src/%2e%2e/server.mjs']) {
    assert.equal((await fetch(base + url)).status, 404);
  }
  assert.equal((await post('create', { name: 'Ali' }, { Origin: 'http://outside.test' })).status, 403);
  assert.equal((await post('create', { name: '<img>' })).status, 400);
  assert.equal((await post('create', { name: 'a'.repeat(2000) })).status, 413);
  assert.equal((await post('input', { token: 'unknown' })).status, 401);
});

test('Four distinct seats, restricted start, host transfer and room cleanup', async t => {
  const { client } = await serve(t);
  const [a, b, c, d, e] = Array.from({ length: 5 }, client);
  await assert.rejects(b.lan.join('zzzz', 'B'), /introuvable/);
  await a.lan.create('أيوب', Sim.colors[1]);
  const { code } = a.frame;
  assert.match(code, /^[A-Z0-9]{4}$/);
  assert.equal(a.frame.state, null);
  assert.equal(a.frame.id, a.frame.host);
  assert.equal(a.frame.token, undefined);
  await assert.rejects(a.lan.start(), /autre pilote/);
  await b.lan.join(code.toLowerCase(), 'Salma', Sim.colors[1]);
  await c.lan.join(code, 'Younès');
  await d.lan.join(code, 'Sam');
  await until(() => a.frame.players.length === 4);
  assert.equal(new Set(a.frame.players.map(p => p.color)).size, 4);
  assert.equal(a.frame.players[0].color, Sim.colors[1]);
  await assert.rejects(e.lan.join(code, 'Jad'), /complet/);
  await assert.rejects(b.lan.start(), /hôte/);
  await a.lan.leave();
  await until(() => b.frame.id === b.frame.host);
  await b.lan.start();
  await until(() => c.frame.state?.phase === 'countdown');
  await assert.rejects(e.lan.join(code, 'Jad'), /en cours/);
  await b.lan.leave();
  await until(() => c.frame.state.cars.length === 2 && c.frame.host === c.frame.id);
  await Promise.all([c.lan.leave(), d.lan.leave()]);
  await assert.rejects(e.lan.join(code, 'Jad'), /introuvable/);
});

test('The server simulates both clients, ignores forged distances and accepts a rematch', async t => {
  // Move the starting line close to the finish and shorten the lights, but keep real car logic.
  const { client } = await serve(t, {
    ...Sim, create(players) {
      const race = Sim.create(players);
      race.time = -0.08;
      for (const car of race.cars) car.s = Sim.length * Sim.laps - 2;
      return race;
    }
  });
  const a = client(), b = client();
  await a.lan.create('Aya');
  await b.lan.join(a.frame.code, 'Yassine');
  await a.lan.start();
  await until(() => b.frame.state?.phase === 'race');
  const timer = setInterval(() => {
    a.lan.input({ gas: true, s: 9999999, finish: 0 });
    b.lan.input({ gas: true });
  }, 40);
  try {
    await until(() => a.frame.state.phase === 'finished' && b.frame.state.phase === 'finished');
  } finally {
    clearInterval(timer);
  }
  assert.equal(JSON.stringify(a.frame.state), JSON.stringify(b.frame.state));
  for (const car of a.frame.state.cars) {
    assert.ok(car.finish > 0.4);
    assert.ok(car.s < Sim.length * Sim.laps + 1);
  }
  await a.lan.start();
  await until(() => b.frame.state.cars.every(car => car.finish === null));
  assert.deepEqual([...a.errors, ...b.errors], []);
});

test('Inputs are validated, expire on silence and stop at a disconnected stream', async t => {
  const { client, post } = await serve(t, {
    ...Sim, create(players) { return { ...Sim.create(players), time: 0 }; }
  });
  const response = await post('create', { name: 'Lina' });
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  while (!text.includes('\n')) text += decoder.decode((await reader.read()).value, { stream: true });
  const { token, code, id } = JSON.parse(text.split('\n')[0]);
  const b = client();
  await b.lan.join(code, 'Imane');
  assert.equal((await post('start', { token })).status, 204);
  const input = { gas: true, brake: false, drift: false, nitro: false, steer: 0 };
  assert.equal((await post('input', { token, input: { ...input, steer: 2 } })).status, 400);
  assert.equal((await post('input', { token, input: { ...input, gas: 'on' } })).status, 400);
  assert.equal((await post('input', { token, input, time: 1000, s: 9999999 })).status, 204);
  await until(() => b.frame.state?.cars[0].v > 1);
  await until(() => b.frame.state.cars[0].v === 0);
  assert.equal(b.frame.state.cars[0].id, id);
  assert.ok(b.frame.state.cars[0].s < 10);
  await reader.cancel();
  await until(() => b.frame.state.cars.length === 1 && b.frame.host === b.frame.id);
  assert.equal((await post('input', { token, input })).status, 401);
});

test('A parked player gets no invented time and cannot lock the rematch', async t => {
  const { client } = await serve(t, {
    ...Sim, create(players) {
      const race = Sim.create(players);
      race.time = 0;
      race.cars[0].s = Sim.length * Sim.laps - .03;
      return race;
    }
  }, .25);
  const a = client(), b = client();
  await a.lan.create('Rim');
  await b.lan.join(a.frame.code, 'Hicham');
  await a.lan.start();
  await until(() => a.frame.state?.phase === 'race');
  a.lan.input({ gas: true });
  await until(() => b.frame.state?.phase === 'finished');
  assert.equal(b.frame.state.cars[1].finish, null);
  assert.ok(b.frame.state.cars[0].finish > 0);
  await a.lan.start();
  await until(() => b.frame.state?.phase === 'race');
});
