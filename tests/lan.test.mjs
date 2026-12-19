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

const damage = ({ dents, glass, origins }) => JSON.stringify([dents, glass, origins]);
const pristine = damage(Sim.create([{ id: 'new' }]).cars[0]);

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
      location: { protocol: 'http:' }, Sim: {map:sim.map}, addEventListener: () => {},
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
  const { client } = await serve(t, {
    ...Sim, create(players) {
      const race = Sim.create(players);
      race.time = -.25;
      Object.assign(race.cars[1], { x: Sim.half - 1.07, v: 47, vx: 14 });
      return race;
    }
  });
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
  await until(() => c.frame.state.cars[1].glass[3] > 0);
  const beforeLeave = damage(c.frame.state.cars[1]);
  await b.lan.leave();
  await until(() => [c, d].every(p => p.frame.state?.cars.length === 2 && p.frame.host === c.frame.id));
  for (const p of [c, d]) {
    assert.equal(p.frame.state.cars[0].id, c.frame.id);
    assert.equal(damage(p.frame.state.cars[0]), beforeLeave);
    assert.equal(damage(p.frame.state.cars[1]), pristine);
  }
  await Promise.all([c.lan.leave(), d.lan.leave()]);
  await assert.rejects(e.lan.join(code, 'Jad'), /introuvable/);
});

test('Browser rejects old impact-only snapshots before exposing them to the renderer', async t => {
  const { client } = await serve(t, {
    ...Sim, create(players) {
      const race = Sim.create(players);
      delete race.cars[1].dents;
      delete race.cars[1].glass;
      delete race.cars[1].origins;
      return race;
    }
  });
  const a = client(), b = client();
  await a.lan.create('Meriem');
  await b.lan.join(a.frame.code, 'Sam');
  await a.lan.start();
  await until(() => a.errors.length && b.errors.length);
  for (const c of [a, b]) {
    assert.match(c.errors[0], /Versions incompatibles/);
    assert.equal(c.frame.state, null);
  }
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
  let accepted;
  const { client, post } = await serve(t, {
    ...Sim, create(players) { return { ...Sim.create(players), time: 0 }; },
    step(state, inputs, dt) {
      accepted ??= inputs[state.cars[0].id];
      Sim.step(state, inputs, dt);
    }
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
  // Bypass the browser's input filter and verify what actually reaches the simulation.
  const forged = { time: 1000, s: 9999999, x: 8, finish: 1, impactSeq: 42,
    dents: Array(12).fill(100), glass: [3, 3, 3, 3], origins: [0, 0, 0, 0],
    impact: { id: 42, kind: 'wall', power: 1, zone: 0, pane: 0, fracture: 3 },
    grind: 1, yawKick: 2, stun: 9, heading: 3.14, steerAngle: 3, yawRate: 100 };
  assert.equal((await post('input', { token, ...forged, input: { ...input, ...forged } })).status, 204);
  await until(() => b.frame.state?.cars[0].v > 1);
  assert.deepEqual(accepted, input);
  assert.equal(b.frame.state.impactSeq, 0);
  assert.ok(b.frame.state.cars.every(car => car.impact === null && car.finish === null && damage(car) === pristine));
  // A released accelerator now coasts naturally; the server must erase
  // stale controls promptly, rather than applying artificial emergency braking.
  await until(() => !b.frame.state.cars[0].gas);
  const released = b.frame.state.cars[0].v;
  await until(() => b.frame.state.cars[0].v < released - .1);
  assert.equal(b.frame.state.cars[0].id, id);
  assert.ok(Math.abs(b.frame.state.cars[0].heading) <= 1.05 && Math.abs(b.frame.state.cars[0].steerAngle) <= .48);
  assert.ok(b.frame.state.cars[0].s < 10);
  await reader.cancel();
  await until(() => b.frame.state.cars.length === 1 && b.frame.host === b.frame.id);
  assert.equal((await post('input', { token, input })).status, 401);
});

test('Four HTTP drivers see the same rear hit and wall strike, then a clean rematch', async t => {
  let firstRace;
  const { client } = await serve(t, {
    ...Sim, create(players) {
      const race = Sim.create(players);
      if (firstRace) return race;
      firstRace = race;
      race.time = 0;
      const finish = Sim.length * Sim.laps;
      Object.assign(race.cars[0], { s: finish - 18.2, x: -2, v: 50 });
      Object.assign(race.cars[1], { s: finish - 14, x: -2, v: 6 });
      Object.assign(race.cars[2], { s: finish - 14, x: Sim.half - 1.07, v: 47, vx: 14 });
      race.cars[3].s = finish - 3; // A parked spectator stays clear of the collisions.
      return race;
    }
  }, .35);
  const drivers = Array.from({ length: 4 }, client);
  const host = drivers[0].lan;
  await host.create('Lina');
  for (const [i, c] of drivers.slice(1).entries()) await c.lan.join(drivers[0].frame.code, 'Pilote ' + i);
  // Simulate a spectator skipping every update around contact.
  let skipped = 0;
  const spectator = drivers[3];
  spectator.lan.onstate = frame => {
    if (frame.state?.impactSeq && frame.state.time < .2) skipped++;
    else spectator.frame = frame;
  };
  await host.start();
  await until(() => drivers.every(c => c.frame.state?.time >= .2));
  assert.ok(skipped > 0);
  const [rear, front, wall, parked] = firstRace.cars;
  assert.equal(firstRace.impactSeq, 2);
  assert.equal(rear.impact.kind, 'car');
  assert.equal(rear.impact.id, front.impact.id);
  assert.ok(rear.impact.power >= .7 && rear.impact.end === 1 && front.impact.end === -1);
  assert.equal(wall.impact.kind, 'wall');
  assert.notEqual(wall.impact.id, rear.impact.id);
  assert.equal(parked.impact, null);
  assert.equal(damage(parked), pristine);
  for (const [car, pane] of [[rear, 0], [front, 1], [wall, 3]]) {
    assert.equal(car.impact.pane, pane);
    assert.ok(car.glass[pane] > 0 && car.glass[pane] === car.impact.fracture);
    assert.ok(car.dents[car.impact.zone] > 0);
    assert.equal(car.impact.zone, pane * 3 + car.origins[pane]);
  }
  const contacts = state => JSON.stringify(state.cars.map(car => [car.id, car.impact, damage(car)]));
  for (const c of drivers) assert.equal(contacts(c.frame.state), contacts(firstRace));
  await until(() => drivers.every(c => c.frame.state.phase === 'finished'));
  assert.equal(parked.finish, null);
  for (const c of drivers) assert.equal(JSON.stringify(c.frame.state), JSON.stringify(firstRace));
  await host.start();
  await until(() => drivers.every(c => c.frame.state.phase === 'countdown'));
  for (const c of drivers) {
    assert.equal(c.frame.state.impactSeq, 0);
    assert.ok(c.frame.state.cars.every(car => car.impact === null && damage(car) === pristine
      && !car.grind && !car.yawKick && !car.stun));
    assert.deepEqual(c.errors, []);
  }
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

test('A client rejects an outdated or invalid heading/rack-angle state', async t => {
  const { client } = await serve(t, {
    ...Sim, create(players) {
      const race = Sim.create(players);
      delete race.cars[0].heading;
      race.cars[1].steerAngle = 1.5;
      return race;
    }
  });
  const a = client(), b = client();
  await a.lan.create('Pilote A'); await b.lan.join(a.frame.code, 'Pilote B');
  await a.lan.start();
  await until(() => a.errors.length && b.errors.length);
  for (const c of [a, b]) {
    assert.match(c.errors[0], /Versions incompatibles/);
    assert.equal(c.frame.state, null);
  }
});

test('Actual OSM map handshake, three selected models and invalid model rejection', async t => {
  const geo={};
  for (const file of ['eljadida-map','sim'])
    runInNewContext(await readFile(new URL('../src/'+file+'.js',import.meta.url),'utf8'),geo);
  const {client,post}=await serve(t,geo.Sim);
  const mapId=geo.Sim.map.id;
  assert.equal((await post('create',{name:'Lina',mapId:'wrong',model:'golf'})).status,400);
  assert.equal((await post('create',{name:'Lina',mapId,model:'forged'})).status,400);
  const [a,b,c]=[client(),client(),client()];
  await a.lan.create('Lina',geo.Sim.colors[0],'golf');
  await b.lan.join(a.frame.code,'Imane',geo.Sim.colors[1],'m3');
  await c.lan.join(a.frame.code,'Yanis',geo.Sim.colors[2],'mustang');
  await until(()=>a.frame.players.length===3);
  assert.equal(a.frame.players.map(p=>p.model).join(','),'golf,m3,mustang');
  assert.equal(a.frame.mapId,mapId);
  await a.lan.start();
  await until(()=>c.frame.state?.cars.length===3);
  assert.equal(c.frame.state.cars.map(p=>p.model).join(','),'golf,m3,mustang');
  assert.equal(c.errors.length,0);
});
