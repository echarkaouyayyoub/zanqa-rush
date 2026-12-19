// Procedural Web Audio. A car keeps its oscillator phases between frames and LAN snapshots.
(() => {
  'use strict';
  const limits = [52, 88, 126, 168, 210, 260]; // km/h
  const voices = new Map(), heard = new Map(), shots = new Set(), glassVoices = new Map();
  let ctx, master, noise, exhaust, intake, blocks, glass, mix;
  let muted = false, blurred = false, unavailable = false;
  let engineLevel = 1, effectsLevel = 1, lastLocal = -Infinity, lastRemote = -Infinity;
  const unit = x => Math.max(0, Math.min(1, x));
  const active = () => !muted && !blurred && !globalThis.document?.hidden;
  const targets = new WeakMap();
  function smooth(param, value, seconds = .04) {
    if (targets.get(param) === value) return;
    targets.set(param, value);
    param.setTargetAtTime(value, ctx.currentTime, seconds);
  }

  function gain(destination, level = 0) {
    const g = ctx.createGain();
    g.gain.value = level;
    g.connect(destination);
    return g;
  }

  function filter(type, hz, q, destination) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    f.connect(destination);
    return f;
  }

  function pan(destination, position = 0) {
    if (!ctx.createStereoPanner) return destination;
    const node = ctx.createStereoPanner();
    node.pan.value = position;
    node.connect(destination);
    return node;
  }

  function wave(harmonics) {
    return ctx.createPeriodicWave(new Float32Array(harmonics.length), new Float32Array(harmonics));
  }

  // Bake each cluster once. Even a shower of fragments uses just one buffer source.
  function glassSample(count, duration, shower = false) {
    const rate = 22050, buffer = ctx.createBuffer(1, Math.ceil(rate * duration), rate);
    const samples = buffer.getChannelData(0);
    for (let n = 0; n < count; n++) {
      const loose = shower && n >= 5;
      const delay = loose ? .075 + (n - 5 + Math.random()) * .014 :
        .03 + n * (shower ? .012 : .021) * (.78 + Math.random() * .22);
      const start = Math.floor(rate * delay);
      const hz = loose ? 2900 + Math.random() * 3800 : 1600 + Math.random() * 2200;
      const decay = loose ? 40 : 105;
      const level = n ? .72 * Math.exp(-2.6 * delay) : 1;
      const frames = Math.min(samples.length - start, 6 * rate / decay);
      for (let i = 0; i < frames; i++) {
        const t = i / rate;
        const snap = (Math.random() * 2 - 1) * Math.exp(-240 * t);
        const ring = Math.sin(2 * Math.PI * hz * t);
        samples[start + i] += (snap + ring * (loose ? .88 : .42)) * level *
          Math.exp(-decay * t) * Math.min(1, t * 4000);
      }
    }
    for (let i = 0; i < samples.length; i++) samples[i] = Math.tanh(samples[i]);
    return buffer;
  }

  function focusChanged() {
    if (!ctx) return;
    smooth(master.gain, active() ? .8 : 0, .01);
    if (!active()) stop();
    else if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }

  // User gestures can resume an interrupted context without changing the mute preference.
  function unlock() {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Context || unavailable) return;
    try {
      if (!ctx) {
        ctx = new Context({ latencyHint: 'interactive' });
        // Soft knee for overlapping impacts and a full starting grid. Keep headroom at the output.
        const limiter = ctx.createWaveShaper();
        limiter.curve = Float32Array.from({ length: 1025 }, (_, i) => {
          const x = i / 512 - 1;
          return x / (1 + .18 * x ** 4);
        });
        limiter.connect(ctx.destination);
        master = gain(limiter, active() ? .8 : 0);
        noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const samples = noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
        exhaust = wave([0, 1, .59, .42, .22, .26, .1, .14, .09, .11, .04, .08, .03]);
        intake = wave([0, .16, .6, .1, .25, .09, .18, .04, .1]);
        blocks = wave([0, 0, .06, .1, .2, .37, .46, .52, .45, .36, .24, .15, .08]);
        glass = [null, glassSample(1, .12), glassSample(5, .21), glassSample(13, .35),
          glassSample(42, .79, true)];
        globalThis.document?.addEventListener('visibilitychange', focusChanged);
        globalThis.addEventListener?.('blur', () => { blurred = true; focusChanged(); });
        globalThis.addEventListener?.('focus', () => { blurred = false; focusChanged(); });
      }
      if (active() && ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch {
      unavailable = true;
      ctx?.close().catch(() => {});
      ctx = null;
    }
  }

  function mute(value) {
    muted = !!value;
    focusChanged();
  }

  function setLevels(engine = 1, effects = 1) {
    engineLevel = unit(engine);
    effectsLevel = unit(effects);
    if (!mix) return;
    smooth(mix.engine.gain, engineLevel, .015);
    smooth(mix.effects.gain, effectsLevel, .015);
    smooth(mix.ui.gain, effectsLevel, .015);
  }

  function mixer() {
    if (mix) return mix;
    const output = gain(master, 1), dry = gain(output, 1);
    const engine = gain(dry, engineLevel), effects = gain(dry, effectsLevel);
    // Three damped early reflections. No feedback, no tunnel echo on menu or countdown cues.
    const wet = gain(filter('lowpass', 2350, -2, output));
    for (const [seconds, side, amount] of [[.038, -.75, .36], [.063, .8, .29], [.114, 0, .16]]) {
      const tap = ctx.createDelay(.12);
      tap.delayTime.value = seconds;
      dry.connect(tap);
      tap.connect(gain(pan(wet, side), amount));
    }
    mix = { output, engine, effects, wet, ui: gain(output, effectsLevel) };
    return mix;
  }

  function bufferSource() {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    return source;
  }

  function vehicle(local, slot) {
    const enginePan = local ? mix.engine : pan(mix.engine);
    const roadPan = local ? mix.effects : pan(mix.effects);
    const edgePan = local ? pan(mix.effects) : roadPan;
    const motor = gain(enginePan), road = gain(roadPan), edge = gain(edgePan);
    const pipe = filter('lowpass', 400, -2, motor);
    const air = bufferSource(), loops = [air];
    air.loop = true;
    air.start(0, Math.random());
    function oscillator(shape, destination) {
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(shape);
      osc.frequency.value = 32;
      osc.connect(destination);
      osc.start();
      loops.push(osc);
      return osc.frequency;
    }
    function band(destination, hz, q) {
      const amp = gain(destination);
      const f = filter('bandpass', hz, q, amp);
      air.connect(f);
      return { level: amp.gain, hz: f.frequency };
    }
    const induction = gain(pipe), kerb = gain(edge);
    const body = oscillator(exhaust, pipe);
    const rasp = oscillator(intake, induction);
    const bumps = oscillator(blocks, kerb);
    const grit = band(pipe, 340, 1.4), surface = band(road, 290, .75);
    const rush = band(road, 520, .67), tyre = band(road, 1100, 14);
    const jet = band(road, 1900, 2), scrape = band(edge, 1650, .95);
    const metal = band(edge, 2620, 18);
    return { motor, road, edge, enginePan, roadPan, edgePan, pipe, induction, kerb,
      body, rasp, bumps, grit, surface, rush, tyre, jet, scrape, metal, loops,
      tuning: local ? 1 : .93 + ((slot * 3) % 7) * .024,
      gear: 0, shifted: -Infinity, down: false, started: false };
  }

  function retire(voice) {
    for (const out of [voice.motor, voice.road, voice.edge]) smooth(out.gain, 0, .014);
    for (const source of voice.loops) source.stop(ctx.currentTime + .09);
  }

  function stop() {
    if (!mix) return;
    smooth(mix.output.gain, 0, .01);
    for (const voice of voices.values()) retire(voice);
    voices.clear();
    for (const shot of shots) shot.stop(ctx.currentTime + .06);
    shots.clear();
    glassVoices.clear();
    mix = null;
  }

  function resetRace() {
    stop();
    heard.clear();
    lastLocal = lastRemote = -Infinity;
  }

  // Distances are track metres. Wrapped offsets keep a lapped rival audible at the line.
  const gap = (s, length) => s - Math.round(s / length) * length;
  // Urban race coordinates are metric, independent of the previous circuit.
  const relativePosition=(c,me,length,side=0,forward=0)=>{
    if(Number.isFinite(c.cityX)&&Number.isFinite(me.cityX)){
      const h=c.heading||0,m=me.heading||0;
      const x=c.cityX-me.cityX+Math.cos(h)*side-Math.sin(h)*forward;
      const z=c.cityZ-me.cityZ-Math.sin(h)*side-Math.cos(h)*forward;
      return [x*Math.cos(m)-z*Math.sin(m),-x*Math.sin(m)-z*Math.cos(m)];
    }
    return [c.x-me.x+side,gap(c.s+forward-me.s,length)];
  };
  const stereo = (dx, ds) => .94 * dx / Math.hypot(2, dx, .36 * ds);
  const falloff = distance => unit((55 - distance) / 15) / (1 + (distance / 13) ** 1.6);

  function motorSound(v, c, speed, level, doppler) {
    const t = ctx.currentTime, old = v.gear;
    while (v.gear < limits.length - 1 && speed >= limits[v.gear]) v.gear++;
    while (v.gear > 0 && speed < limits[v.gear - 1] - 10) v.gear--;
    if (v.started && old !== v.gear) {
      v.shifted = t;
      v.down = old > v.gear;
    }
    v.started = true;
    const shift = t - v.shifted < .115;
    const rev = speed / limits[v.gear];
    const load = c.stun > 0 ? .05 : shift ? (v.down ? .72 : .06) :
      c.brake ? .1 : c.boost ? 1.16 : c.gas ? 1 : .27;
    // Synthetic four-stroke firing cadence; different model-specific engine layouts.
    const rpm = 940 + 5500 * rev + 430 * load + (c.drift ? 310 : 0) +
      (shift && v.down ? 380 : 0) + Math.sin(33 * t) * (32 - 20 * rev);
    const cylinders = c.model==="m3"?6:c.model==="mustang"?8:4;
    const firing = rpm*cylinders/120*v.tuning*doppler;
    smooth(v.body, firing, shift ? .028 : .058);
    smooth(v.rasp, firing * 1.503 + .55, .05);
    smooth(v.induction.gain, .12 + .35 * load);
    smooth(v.grit.level, .36 + .45 * load);
    smooth(v.grit.hz, 145 + firing * 2.4);
    smooth(v.motor.gain, level * (.073 + .069 * rev + .136 * load), .025);
    smooth(v.pipe.frequency, 260 + 790 * rev + 930 * load);
  }

  function roadSound(v, c, speed, level, local, ds, dx, relative, length) {
    const fast = speed / 250, rolling = unit(speed / 65);
    const flutter = Math.sin(19 * ctx.currentTime + dx);
    const slip = unit((c.drift ? 1 : c.brake ? .52 : 0) + Math.abs(c.yawKick || 0) * 2);
    smooth(v.road.gain, level);
    smooth(v.surface.level, .24 * Math.sqrt(fast));
    smooth(v.surface.hz, 145 + 380 * fast);
    smooth(v.tyre.level, .72 * rolling * slip, .026);
    smooth(v.tyre.hz, (c.brake && !c.drift ? 1420 : 960) + speed * 1.25 + 97 * flutter);
    smooth(v.jet.level, c.boost ? .24 : 0, .065);
    smooth(v.jet.hz, 1400 + speed * 5);
    if (local) {
      smooth(v.rush.level, .28 * fast ** 1.6, .13);
      smooth(v.rush.hz, 340 + 560 * fast);
      if (v.edgePan.pan) smooth(v.edgePan.pan, .76 * Math.sign(c.x||0));
    } else {
      // Continuous pass-by envelope follows separation even when snapshots skip the crossing.
      const near = unit(1 - Math.abs(ds) / 17);
      smooth(v.rush.level, .46 * near * near * unit(Math.abs(relative) / 24), .035);
      smooth(v.rush.hz, 1020 + 630 * Math.tanh(ds * relative / 75));
      const side = stereo(dx, ds);
      for (const node of [v.enginePan, v.roadPan]) if (node.pan) smooth(node.pan, side, .028);
    }
    // The alternating kerb blocks follow the 640 road sections in world.js.
    const shoulder = Number.isFinite(c.cityX) ? 0 : unit((Math.abs(c.x) - (globalThis.Sim?.half ?? 8.6) + 1.74) / .58);
    const grinding = unit(c.grind || 0) * (.88 + .12 * Math.sin((c.s||0) * 3.3));
    smooth(v.edge.gain, level * rolling);
    smooth(v.bumps, Math.max(2, c.v * 640 / length));
    smooth(v.kerb.gain, .12 * shoulder, .02);
    smooth(v.scrape.level, .46 * grinding, .023);
    smooth(v.scrape.hz, 960 + 1200 * fast + 180 * flutter);
    smooth(v.metal.level, .36 * grinding, .023);
    smooth(v.metal.hz, 2030 + 780 * fast + 265 * Math.sin((c.s||0) * .87));
  }

  function play(source, destination, delay, duration, level) {
    const start = ctx.currentTime + delay;
    const amp = gain(destination);
    amp.gain.setValueAtTime(0, start);
    amp.gain.linearRampToValueAtTime(level, start + .004);
    amp.gain.exponentialRampToValueAtTime(.0001, start + duration);
    source.connect(amp);
    shots.add(source);
    source.onended = () => shots.delete(source);
    source.start(start);
    source.stop(start + duration);
  }

  function tone(out, hz, duration, level, delay = 0, end = hz, type = 'sine') {
    const note = ctx.createOscillator();
    note.type = type;
    const start = ctx.currentTime + delay;
    note.frequency.setValueAtTime(hz, start);
    note.frequency.exponentialRampToValueAtTime(end, start + duration);
    play(note, out, delay, duration, level);
  }

  function burst(out, hz, end, q, duration, level, delay = 0) {
    const band = filter('bandpass', hz, q, out);
    const start = ctx.currentTime + delay;
    band.frequency.setValueAtTime(hz, start);
    band.frequency.exponentialRampToValueAtTime(end, start + duration * .72);
    const source = bufferSource();
    source.playbackRate.value = .87 + .25 * Math.random();
    play(source, band, delay, duration, level);
  }

  function crash(hit, level, side) {
    const wall = hit.kind === 'wall', p = unit(hit.power);
    const out = gain(pan(mix.effects, side), level * (.15 + .85 * p));
    const pitch = .93 + Math.random() * .15;
    // Body impulse, buckling panel or coarse masonry, then the chassis ringing out.
    tone(out, (wall ? 144 : 181) * pitch, .28 + .22 * p, .57, 0, 44, 'triangle');
    burst(out, wall ? 1020 : 2250, wall ? 190 : 460, .72, .29 + p * .25, .98);
    burst(out, wall ? 3200 : 1360, 710, 1.4, .31, .68, .038);
    tone(out, (wall ? 276 : hit.end ? 445 : 596) * pitch, .29, .17, .017, wall ? 87 : 280);
    if (!wall) burst(out, 2710, 840, 2, .21, .58, .094);
    if (p < .7) return;
    // Suspension bottoms out and a panel folds again, even with every pane broken.
    tone(out, 107, .49, .37, .095, 33);
    burst(out, 1510, 330, 1.8, .51, .68, .12);
    tone(out, 732 * pitch, .39, .12, .156, 184, 'triangle');
  }

  function glassSound(car, me, length) {
    const { pane, fracture, zone = 1 } = car.impact;
    if (!(fracture >= 1 && fracture <= 3 && pane >= 0 && pane <= 3)) return;
    // The laminated windshield holds together, even at maximum damage.
    const cue = fracture === 3 && pane !== 0 ? 4 : fracture;
    const origin = zone % 3 - 1;
    let position = pane === 2 ? -.78 : pane === 3 ? .78 : origin * .4;
    let level = .14 + .065 * cue;
    if (car.id !== me.id) {
      const forward = pane === 0 ? 1 : pane === 1 ? -1 : -origin;
      const [dx,ds] = relativePosition(car,me,length,position,forward);
      const distanceGain = .63 * falloff(Math.hypot(dx, ds));
      if (distanceGain < .025) return;
      level *= distanceGain;
      position = stereo(dx, ds);
    }
    const slot = car.slot, source = ctx.createBufferSource();
    source.buffer = glass[cue];
    source.playbackRate.value = (pane === 0 ? .84 : pane === 1 ? .94 : 1) + Math.random() * .06;
    source.connect(gain(pan(mix.effects, position), level));
    glassVoices.get(slot)?.stop();
    glassVoices.set(slot, source);
    shots.add(source);
    source.onended = () => {
      if (glassVoices.get(slot) === source) glassVoices.delete(slot);
      shots.delete(source);
    };
    source.start();
  }

  function incident(car, me, time, length, audible) {
    const hit = car.impact;
    if (!hit || time < hit.at) return;
    // One body impact per incident, one fracture per participant, even across LAN snapshots.
    const seen = heard.get(hit.id) || 0, bit = 1 << car.slot;
    if (seen & bit) return;
    heard.set(hit.id, seen | bit);
    if (heard.size > 64) heard.delete(heard.keys().next().value);
    if (!audible || !effectsLevel || time - hit.at > .32) return;
    glassSound(car, me, length);
    if (seen) return;
    if (car.id === me.id) {
      if (time - lastLocal < (hit.power >= .7 ? .09 : .21)) return;
      lastLocal = time;
      crash(hit, 1, hit.side * (hit.end ? .34 : .7));
    } else {
      const [dx,ds] = Number.isFinite(me.cityX) ? relativePosition(car,me,length) : [hit.x-me.x,gap(hit.s-me.s,length)];
      const level = .63 * falloff(Math.hypot(ds, dx));
      if (level < .025 || time - lastRemote < .17) return;
      lastRemote = time;
      crash(hit, level, stereo(dx, ds));
    }
  }

  function drive(cars, me, time, length) {
    if (!me || !Number.isFinite(me.v) || !Number.isFinite(time) || !(length > 0)) return;
    const audible = ctx?.state === 'running' && active() && (engineLevel || effectsLevel);
    if (audible) {
      mixer();
      const s = me.s - Math.floor(me.s / length) * length;
      smooth(mix.wet.gain, !Number.isFinite(me.cityX) && !globalThis.Sim?.map && s >= 765 && s < 940 ? 1 : 0, .078);
    }
    incident(me, me, time, length, audible);
    for (const c of cars) {
      const local = c.id === me.id;
      if (!local) incident(c, me, time, length, audible);
      if (!audible || c.finish != null || !Number.isFinite(c.v)) continue;
      const [dx,ds] = relativePosition(c,me,length);
      const distance = Math.hypot(dx, ds);
      let v = voices.get(c.id);
      if (distance > (v ? 63 : 55)) continue;
      if (!v) {
        v = vehicle(local, c.slot ?? 0);
        voices.set(c.id, v);
      }
      v.present = true;
      const urban=Number.isFinite(me.cityX)&&Number.isFinite(c.cityX);
      const h=me.heading||0;
      const dvx=(me.worldVX||0)-(c.worldVX||0),dvz=(me.worldVZ||0)-(c.worldVZ||0);
      const relative=urban ? -dvx*Math.sin(h)-dvz*Math.cos(h) : me.v-c.v;
      const doppler = 1 + (relative * ds + (urban ? (dvx*Math.cos(h)-dvz*Math.sin(h))*dx : 0)) / (343 * Math.hypot(3, distance));
      const level = local ? 1 : .54 * falloff(distance);
      const speed = Math.max(0, Math.min(260, c.v * 3.6));
      motorSound(v, c, speed, level, doppler);
      roadSound(v, c, speed, level, local, ds, dx, relative, length);
    }
    for (const [id, v] of voices) {
      if (!v.present) { retire(v); voices.delete(id); }
      v.present = false;
    }
  }

  function event(name) {
    if (ctx?.state !== 'running' || !active() || !effectsLevel) return;
    const out = mixer().ui;
    switch (name) {
      case 'click': tone(out, 690, .085, .17, 0, 470); break;
      case 'count': tone(out, 622, .31, .29, 0, 622, 'triangle'); break;
      case 'go':
        tone(out, 1244, .53, .25);
        tone(out, 622, .48, .2);
        break;
      case 'lap':
      case 'finish': {
        const finish = name === 'finish';
        const notes = finish ? [330, 494, 523, 659, 831, 988, 1319] : [659, 831, 988];
        notes.forEach((f, i) => tone(out, f, finish ? .72 : .36, .21, i * .09, f, 'triangle'));
        if (finish) tone(out, 329.6, 1.2, .24, .54);
        break;
      }
      case 'boost':
        burst(mix.effects, 670, 4400, 1.5, .75, .58);
        tone(mix.effects, 90, .46, .19, 0, 320);
        break;
    }
  }

  globalThis.Sound = { unlock, mute, setLevels, stop, resetRace, drive, event };
})();
