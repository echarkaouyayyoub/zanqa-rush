// One-way snapshot stream + short POSTs for controls. No external server or packages.
import { createServer } from 'node:http';
import { randomBytes, randomInt } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { realpath, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const STEP = 1 / 60;
const MAX_PEERS = 4;
const MAX_ROOMS = 16;
const MAX_BODY = 1536;
const MIME = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', ttf: 'font/ttf', otf: 'font/otf',
  woff: 'font/woff', woff2: 'font/woff2', svg: 'image/svg+xml', ico: 'image/x-icon'
};

// Socket addresses come from Node, outside the HTTP request body and headers.
function isLocal(ip) {
  return ip === '::1' || /^(?:127|10|192\.168|172\.(?:1[6-9]|2\d|3[01])|169\.254)\./.test(ip);
}

function addresses() {
  // Some sandboxes allow loopback but do not expose a list of interfaces.
  let interfaces;
  try { interfaces = networkInterfaces(); } catch { return []; }
  return Object.values(interfaces).flat()
    .filter(a => a.family === 'IPv4' && !a.internal && isLocal(a.address))
    .map(a => a.address);
}

function reject(status, message) {
  throw Object.assign(new Error(message), { status });
}

function expect(condition, message = 'Requête invalide.') {
  if (!condition) reject(400, message);
}

function reply(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(value === undefined ? undefined : JSON.stringify(value));
}

async function serve(req, res, pathname) {
  const file = pathname === '/' ? 'index.html' : pathname.slice(1);
  if (!/^(?:index\.html|(?:src|fonts)\/(?:[\w-]+\/)*[\w.-]+\.(?:js|css|ttf|otf|woff2?|svg|ico))$/.test(file)) {
    reject(404, 'Fichier introuvable.');
  }
  const target = join(ROOT, file);
  let data;
  try {
    // Only serve regular project paths. A symlink cannot expose unrelated files.
    if (await realpath(target) !== target || !target.startsWith(ROOT)) throw Error();
    data = await readFile(target);
  } catch {
    reject(404, 'Fichier introuvable.');
  }
  res.writeHead(200, {
    'Content-Type': MIME[file.split('.').pop()],
    'Content-Length': data.length,
    'Cache-Control': 'no-cache'
  });
  res.end(req.method === 'HEAD' ? undefined : data);
}

async function body(req) {
  expect(req.headers['content-type']?.split(';')[0] === 'application/json');
  if (Number(req.headers['content-length']) > MAX_BODY) reject(413, 'Message trop long.');
  const parts = [];
  let length = 0;
  for await (const part of req) {
    length += part.length;
    if (length > MAX_BODY) reject(413, 'Message trop long.');
    parts.push(part);
  }
  let value;
  try { value = JSON.parse(Buffer.concat(parts).toString()); }
  catch { reject(400, 'JSON invalide.'); }
  expect(value && typeof value === 'object' && !Array.isArray(value));
  return value;
}

function controls(input) {
  expect(input && Number.isFinite(input.steer) && Math.abs(input.steer) <= 1);
  for (const k of ['gas', 'brake', 'nitro', 'drift']) expect(typeof input[k] === 'boolean');
  const { steer, gas, brake, nitro, drift } = input;
  return { steer, gas, brake, nitro, drift };
}

function playerList(room) {
  return room.seats.map(({ player }) => ({ ...player }));
}

function newCode(rooms) {
  let code;
  do {
    code = Array.from({ length: 4 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
  } while (rooms.has(code));
  return code;
}

// The same deterministic simulation runs in the solo client and the LAN host.
export function createLanServer(sim, finishGrace = 45) {
  const ips = addresses();
  const rooms = new Map(), sessions = new Map(), activity = new Map();
  const colors = [...new Set(sim.colors)];
  const mapId=sim.map?.id??'legacy';
  const allowedModels=['golf','m3','mustang','zr27'];
  if (colors.length < MAX_PEERS) throw new Error('Il faut quatre couleurs de voiture.');
  let timer;

  function broadcast(room) {
    const { code, state, seats } = room;
    const frame = { code, mapId, host: seats[0].player.id, players: playerList(room), state };
    for (const seat of seats) {
      // Do not accumulate stale frames when a phone or its network is slow.
      if (seat.res.destroyed || seat.res.writableNeedDrain) continue;
      const packet = { ...frame, id: seat.player.id, urls: seat.urls };
      if (!seat.welcomed) {
        packet.token = seat.token;
        seat.welcomed = true;
      }
      seat.res.write(JSON.stringify(packet) + '\n');
    }
    room.lastSent = performance.now();
  }

  function detach(seat) {
    if (!sessions.delete(seat.token)) return;
    const { room, player } = seat;
    room.seats.splice(room.seats.indexOf(seat), 1);
    seat.res.end();
    if (!room.seats.length) {
      rooms.delete(room.code);
      return;
    }
    if (room.state) room.state.cars = room.state.cars.filter(car => car.id !== player.id);
    // The first remaining player becomes the new host.
    broadcast(room);
  }

  function subscribe(res, action, data, socket) {
    expect(typeof data.name === 'string');
    const name = data.name.trim().normalize('NFC').replace(/\s+/gu, ' ');
    expect(/^[\p{L}\p{M}\p{N}_. -]{1,20}$/u.test(name), 'Pseudo invalide (1 à 20 caractères).');
    if (mapId!=='legacy') expect(data.mapId===mapId,'Carte incompatible. Recharge le jeu depuis cet hôte.');
    expect(data.model===undefined||allowedModels.includes(data.model),'Modèle de voiture invalide.');
    let room;
    if (action === 'create') {
      if (rooms.size >= MAX_ROOMS) reject(503, 'Serveur complet.');
      const code = newCode(rooms);
      room = { code, seats: [], state: null };
      rooms.set(code, room);
    } else {
      expect(typeof data.code === 'string');
      room = rooms.get(data.code.trim().toUpperCase());
      if (!room) reject(404, 'Salon introuvable. Vérifie le code.');
      if (room.seats.length >= MAX_PEERS) reject(409, 'Salon complet (4 pilotes).');
      if (room.state && room.state.phase !== 'finished') reject(409, 'Course en cours. Attends l’arrivée.');
      room.state = null; // Joining after a race takes everyone to the lobby.
    }

    const free = colors.filter(c => !room.seats.some(s => s.player.color === c));
    const player = {
      id: randomBytes(8).toString('hex'), name,
      color: free.includes(data.color) ? data.color : free[0], model: data.model??"zr27"
    };
    // Phones only need the address they already used to reach this host.
    const advertised = socket.localAddress.startsWith('127.') ? ips : [socket.localAddress];
    const seat = {
      urls: advertised.map(ip => 'http://' + ip + ':' + socket.localPort),
      room, player, token: randomBytes(24).toString('hex'), res,
      lastSeen: performance.now(), lastControl: -Infinity, input: null
    };
    room.seats.push(seat);
    sessions.set(seat.token, seat);
    res.on('close', () => detach(seat));
    res.writeHead(200, {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no'
    });
    broadcast(room);
  }

  function rateLimit(ip, action) {
    const now = performance.now();
    let counter = activity.get(ip);
    if (!counter || now >= counter.end) {
      counter = { end: now + 1000, requests: 0, joins: 0 };
      activity.set(ip, counter);
    }
    const opening = action === 'join' || action === 'create';
    if (++counter.requests > 240 || (opening && ++counter.joins > 12)) {
      reject(429, 'Trop de requêtes. Réessaie dans quelques secondes.');
    }
  }

  async function handle(req, res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    const host = req.headers.host;
    const port = req.socket.localPort;
    // Only accept this machine's own IPs, with same-origin browser requests.
    if (!isLocal(req.socket.remoteAddress) || !isLocal(req.socket.localAddress)
        || ![...HOSTS, ...ips, req.socket.localAddress].some(h => host === h + ':' + port || (port === 80 && host === h))
        || (req.headers.origin && req.headers.origin !== 'http://' + host)) {
      reject(403, 'Origine refusée.');
    }
    const path = req.url.split('?')[0];
    if (req.method === 'GET' || req.method === 'HEAD') return serve(req, res, path);
    if (req.method !== 'POST' || !path.startsWith('/lan/')) reject(405, 'Méthode refusée.');
    const action = path.slice('/lan/'.length);
    rateLimit(req.socket.remoteAddress, action);
    const data = await body(req);
    if (res.destroyed) return;
    if (action === 'create' || action === 'join') return subscribe(res, action, data, req.socket);
    const seat = sessions.get(data.token);
    if (!seat && action === 'leave') return reply(res, 204); // Stream may have closed first.
    if (!seat) reject(401, 'Session expirée. Rejoins le salon.');
    const room = seat.room;
    const now = performance.now();
    if (action === 'start') {
      if (seat !== room.seats[0]) reject(403, 'Seul l’hôte peut lancer la course.');
      if (room.seats.length < 2) reject(409, 'Attends un autre pilote.');
      if (room.state && room.state.phase !== 'finished') reject(409, 'Course déjà lancée.');
      room.state = sim.create(playerList(room));
      room.tick = room.accumulator = 0;
      room.lastUpdate = now;
      for (const s of room.seats) s.input = null;
      broadcast(room);
    } else if (action === 'input') {
      const input = controls(data.input);
      // Browser coalesces controls at 30 Hz. Ignore bursts faster than 60 Hz.
      if (now - seat.lastControl >= 1000 / 60) {
        seat.input = input;
        seat.lastControl = now;
      }
    } else if (action === 'leave') {
      detach(seat);
    } else if (action !== 'ping') {
      reject(404, 'Action inconnue.');
    }
    seat.lastSeen = now;
    reply(res, 204);
  }

  function update() {
    const now = performance.now();
    for (const [ip, counter] of activity) if (now >= counter.end) activity.delete(ip);
    for (const seat of sessions.values()) if (now - seat.lastSeen > 12000) detach(seat);
    for (const room of rooms.values()) {
      if (!room.state || room.state.phase === 'finished') {
        if (now - room.lastSent >= 2000) broadcast(room);
        continue;
      }
      room.accumulator += Math.min(0.25, (now - room.lastUpdate) / 1000);
      room.lastUpdate = now;
      if (room.accumulator < STEP) continue;
      const inputs = Object.create(null);
      for (const seat of room.seats) {
        // Never drive on a stale accelerator after a wireless dropout.
        if (seat.input && now - seat.lastControl < 450) inputs[seat.player.id] = seat.input;
      }
      let send = false;
      while (room.accumulator >= STEP && room.state.phase !== 'finished') {
        sim.step(room.state, inputs, STEP);
        const state = room.state;
        if (state.deadline == null && state.cars.some(c => c.finish != null))
          state.deadline = state.time + finishGrace;
        if (state.time >= state.deadline) state.phase = 'finished';
        room.accumulator -= STEP;
        if (++room.tick % 3 === 0) send = true;
      }
      if (send || room.state.phase === 'finished') broadcast(room);
    }
  }

  const server = createServer({ requestTimeout: 7000, headersTimeout: 5000 }, (req, res) => {
    handle(req, res).catch(error => {
      if (res.headersSent || res.destroyed) return res.destroy();
      if (!error.status) console.error(error);
      reply(res, error.status || 500, { error: error.status ? error.message : 'Erreur du serveur.' });
    });
  });
  server.on('listening', () => { timer = setInterval(update, 8); });
  server.on('close', () => clearInterval(timer));
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] ?? process.env.PORT ?? 8080);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error('Port invalide. Exemple : node server.mjs 8080');
    process.exit(1);
  }
  await import('./src/eljadida-map.js');
  await import('./src/sim.js');
  const server = createLanServer(globalThis.Sim);
  server.on('error', error => {
    console.error(error.code === 'EADDRINUSE' ? 'Port occupé. Essaie node server.mjs 8081.' : error.message);
    process.exitCode = 1;
  });
  server.listen(port, '0.0.0.0', () => {
    const actualPort = server.address().port;
    console.log('ZANQA RUSH · http://localhost:' + actualPort);
    for (const ip of addresses()) console.log('Wi-Fi · http://' + ip + ':' + actualPort);
    console.log('Utiliser uniquement sur un réseau privé de confiance. Ctrl+C pour arrêter.');
  });
}
