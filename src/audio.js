// Original procedural sound bank. No fetches, audio files or worklets required.
(() => {
  'use strict';
  const limits = [52, 88, 126, 168, 210, 260]; // km/h at each upshift
  let ctx, master, noise, car, muted = false, unavailable = false;
  let gear = 0, shifted = -Infinity, lastImpact = -Infinity;
  const smooth = (param, value, seconds = .04) =>
    param.setTargetAtTime(value, ctx.currentTime, seconds);

  function gain(destination, level = 0) {
    const g = ctx.createGain();
    g.gain.value = level;
    g.connect(destination);
    return g;
  }

  function volume() {
    return muted || globalThis.document?.hidden ? 0 : .64;
  }

  // Call from a user gesture, including the first gesture after returning to the tab.
  function unlock() {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Context || unavailable) return;
    try {
      if (!ctx) {
        ctx = new Context({ latencyHint: 'interactive' });
        master = gain(ctx.destination, volume());
        noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const samples = noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
        globalThis.document?.addEventListener('visibilitychange', () =>
          smooth(master.gain, volume(), .01));
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch {
      unavailable = true;
      ctx?.close().catch(() => {});
      ctx = null;
    }
  }

  function mute(value) {
    muted = !!value;
    if (ctx) smooth(master.gain, volume(), .01);
  }

  function filter(type, hz, q, destination) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    f.connect(destination);
    return f;
  }

  function hiss(destination, hz, q, duration, loops) {
    const band = filter('bandpass', hz, q, destination);
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = !duration;
    source.connect(band);
    source.start();
    if (duration) source.stop(ctx.currentTime + duration);
    else loops.push(source);
    return band.frequency;
  }

  // A fixed graph for the whole race. No new sources are allocated per frame.
  function engine() {
    const loops = [];
    const output = gain(master);
    const pipe = filter('lowpass', 450, -.5, output);
    const motor = gain(pipe);
    function voice(partials, level) {
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(ctx.createPeriodicWave(
        new Float32Array(partials.length), new Float32Array(partials)));
      osc.connect(gain(motor, level));
      osc.frequency.value = 37;
      osc.start();
      loops.push(osc);
      return osc.frequency;
    }
    const exhaust = voice([0, 1, .65, .33, .29, .14, .18, .08, .11, .04, .02], 1);
    const intake = voice([0, .28, .5, .12, .21, .07, .1], .38);
    const wind = gain(output), tyre = gain(output), jet = gain(output);
    hiss(wind, 510, .65, 0, loops);
    const scrub = hiss(tyre, 1280, 6, 0, loops);
    const turbo = hiss(jet, 2300, 1.8, 0, loops);
    return { output, motor, pipe, exhaust, intake, wind, tyre, scrub, jet, turbo, loops };
  }

  function tick(speed, gas, boost, drift) {
    if (!ctx || ctx.state === 'suspended' || !Number.isFinite(speed)) return;
    if (!car) car = engine();
    const t = ctx.currentTime, v = Math.max(0, Math.min(speed, 260));
    const old = gear;
    while (gear < limits.length - 1 && v >= limits[gear]) gear++;
    while (gear > 0 && v < limits[gear - 1] - 10) gear--;
    if (gear > old) shifted = t;
    const change = t - shifted < .115;
    const rev = v / limits[gear];
    const load = change ? .2 : boost ? 1.2 : gas ? 1 : .32;
    const hz = 32 + 131 * rev + 12 * load + (drift ? 9 : 0) + .8 * Math.sin(33 * t);
    smooth(car.output.gain, 1);
    smooth(car.exhaust, hz, change ? .035 : .065);
    smooth(car.intake, hz * 1.506 + .45, .06);
    smooth(car.motor.gain, .075 + .06 * rev + .10 * load, .024);
    smooth(car.pipe.frequency, 270 + 620 * rev + 660 * load);
    smooth(car.wind.gain, .20 * (v / 250) ** 1.6, .12);
    smooth(car.tyre.gain, drift ? .46 * Math.min(1, v / 85) : 0);
    smooth(car.scrub, 960 + 1.5 * v + 105 * Math.sin(t * 18));
    smooth(car.jet.gain, boost ? .26 : 0, .07);
    smooth(car.turbo, 1460 + v * 6, .09);
  }

  function stop() {
    if (car) {
      smooth(car.output.gain, 0, .035);
      for (const source of car.loops) source.stop(ctx.currentTime + .2);
      car = null;
    }
    gear = 0;
    shifted = -Infinity;
  }

  function envelope(start, duration, level) {
    const amp = gain(master);
    amp.gain.setValueAtTime(0, start);
    amp.gain.linearRampToValueAtTime(level, start + .008);
    amp.gain.exponentialRampToValueAtTime(.0001, start + duration);
    return amp;
  }

  function tone(hz, duration, level, delay = 0, end = hz, type = 'sine') {
    const start = ctx.currentTime + delay;
    const note = ctx.createOscillator();
    note.type = type;
    note.frequency.setValueAtTime(hz, start);
    note.frequency.exponentialRampToValueAtTime(end, start + duration);
    note.connect(envelope(start, duration, level));
    note.start(start);
    note.stop(start + duration);
  }

  function event(name) {
    if (!ctx || !volume()) return;
    const now = ctx.currentTime;
    switch (name) {
      case 'click': tone(690, .085, .17, 0, 470); break;
      case 'count': tone(622, .31, .29, 0, 622, 'triangle'); break;
      case 'go':
        tone(1244, .53, .25);
        tone(622, .48, .2);
        break;
      case 'lap':
      case 'finish': {
        const finish = name === 'finish';
        const notes = finish ? [330, 494, 523, 659, 831, 988, 1319] : [659, 831, 988];
        notes.forEach((f, i) => tone(f, finish ? .72 : .36, .21, i * .09, f, 'triangle'));
        if (finish) tone(329.6, 1.2, .24, .54);
        break;
      }
      case 'hit':
        if (now - lastImpact < .22) break;
        lastImpact = now;
        tone(153, .32, .47, 0, 41, 'triangle');
        hiss(envelope(now, .28, .65), 830, .7, .28);
        break;
      case 'boost':
        hiss(envelope(now, .75, .58), 670, 1.5, .75)
          .exponentialRampToValueAtTime(4400, now + .45);
        tone(90, .46, .19, 0, 320);
        break;
    }
  }

  globalThis.Sound = { unlock, mute, tick, stop, event };
})();
