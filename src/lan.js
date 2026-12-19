// The LAN host accepts controls, never client positions or lap times.
(() => {
  'use strict';

  let current = null;
  const offline = 'Connexion au salon perdue. Vérifie le Wi-Fi et rejoins la partie.';
  const unavailable = 'Lance node server.mjs puis ouvre l’adresse Wi-Fi affichée.';
  const Lan = globalThis.Lan = {
    available: /^https?:$/.test(location.protocol),
    onstate: () => {}, onerror: () => {},
    create: (name, color, model='zr27') => open('create', { name, color, model, mapId:globalThis.Sim?.map?.id??'legacy' }),
    join: (code, name, color, model='zr27') => open('join', { code, name, color, model, mapId:globalThis.Sim?.map?.id??'legacy' }),
    start, input, leave
  };

  async function post(action, data, signal, keepalive = false) {
    let response;
    try {
      response = await fetch('/lan/' + action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        signal, keepalive, body: JSON.stringify(data)
      });
    } catch {
      throw new Error(offline);
    }
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || unavailable);
    }
    return response;
  }

  function reset(session) {
    clearInterval(session.watch);
    session.abort.abort();
    if (current === session) current = null;
  }

  function fail(session) {
    if (current !== session) return;
    reset(session);
    Lan.onerror(offline);
  }

  async function open(action, details) {
    if (!Lan.available) throw new Error(unavailable);
    if (current) throw new Error('Tu es déjà dans un salon.');
    const session = current = {
      abort: new AbortController(), lastFrame: performance.now(),
      sent: -Infinity, lastControl: -Infinity, sending: false
    };
    // The first frame confirms admission. Later frames arrive on the same response.
    const timeout = setTimeout(() => session.abort.abort(), 7000);
    try {
      const response = await post(action, details, session.abort.signal);
      if (current !== session) throw new Error(offline);
      if (!response.headers.get('Content-Type')?.includes('application/x-ndjson')) {
        throw new Error(unavailable);
      }
      await new Promise((resolve, reject) => {
        consume(session, response.body.getReader(), resolve).catch(() => {
          if (session.token) fail(session);
          else reject(new Error(offline));
        });
      });
    } catch (error) {
      reset(session);
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  // An older server can still stream impact events without persistent damage.
  function damageArray(values, length, max) {
    return Array.isArray(values) && values.length === length
      && values.every(n => Number.isInteger(n) && n >= 0 && n <= max);
  }

  function compatibleCar(car) {
    const hit = car?.impact;
    return ['golf','m3','mustang','zr27'].includes(car?.model) && [car?.pitch,car?.roll,car?.ride,car?.wheelDistance,car?.heading,car?.steerAngle].every(Number.isFinite)
      && Math.abs(car.pitch)<=.066 && Math.abs(car.roll)<=.061 && Math.abs(car.ride)<=.066 && car.wheelDistance>=0
      && Math.abs(car.heading)<=1.050001 && Math.abs(car.steerAngle)<=.480001
      && damageArray(car?.dents, 12, 100) && damageArray(car.glass, 4, 3)
      && damageArray(car.origins, 4, 2)
      && (hit === null || (Number.isInteger(hit?.zone) && hit.zone >= 0 && hit.zone < 12
        && Number.isInteger(hit.pane) && hit.pane >= -1 && hit.pane < 4
        && Number.isInteger(hit.fracture) && hit.fracture >= 0 && hit.fracture <= 3));
  }

  async function consume(session, reader, ready) {
    const utf8 = new TextDecoder();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) throw new Error(offline);
      buffer += utf8.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        if (current !== session) throw new Error(offline);
        if (!line) continue;
        const { token, ...frame } = JSON.parse(line);
        session.lastFrame = performance.now();
        if (token) {
          session.token = token;
          session.sent = session.lastFrame;
          session.watch = setInterval(() => {
            const now = performance.now();
            if (now - session.lastFrame > 10000) return fail(session);
            if (now - session.sent > 1500) send(session, 'ping', {});
          }, 1000);
          ready();
        }
        if ((globalThis.Sim?.map && frame.mapId!==globalThis.Sim.map.id) || (frame.state && (!Number.isInteger(frame.state.impactSeq)
            || !Array.isArray(frame.state.cars) || !frame.state.cars.every(compatibleCar)))) {
          reset(session);
          Lan.onerror('Versions incompatibles. Redémarre le serveur et recharge le jeu sur chaque appareil.');
          return;
        }
        Lan.onstate(frame);
      }
    }
  }

  async function send(session, action, payload) {
    if (session.sending) return;
    session.sending = true;
    session.sent = performance.now();
    try {
      await post(action, { token: session.token, ...payload }, session.abort.signal);
    } catch {
      fail(session);
    } finally {
      session.sending = false;
    }
  }

  function input(controls) {
    const s = current;
    if (!s?.token || s.sending || performance.now() - s.lastControl < 32) return;
    s.lastControl = performance.now();
    const input = {
      steer: Math.max(-1, Math.min(1, Number(controls.steer) || 0)),
      gas: !!controls.gas, brake: !!controls.brake,
      nitro: !!controls.nitro, drift: !!controls.drift
    };
    send(s, 'input', { input });
  }

  async function start() {
    if (!current?.token) throw new Error('Rejoins un salon.');
    await post('start', { token: current.token }, current.abort.signal);
  }

  async function leave() {
    const s = current;
    if (!s) return;
    reset(s);
    if (s.token) {
      // The server also detects the closed stream in case the tab has gone away.
      await post('leave', { token: s.token }, undefined, true).catch(() => {});
    }
  }

  addEventListener('pagehide', leave);
})();
