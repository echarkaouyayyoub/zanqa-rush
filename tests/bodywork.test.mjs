import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const ctx = {Math};
for (const name of ['mesh', 'car', 'bodywork'])
  runInNewContext(readFileSync(new URL('../src/' + name + '.js', import.meta.url), 'utf8'), ctx);
const {crushZone} = ctx;
const {stock, cross, sub} = runInNewContext('({stock: new Mesh(3), cross, sub})', ctx);
ctx.buildCar(stock, '#ffb500');
const fixed = new Set([...stock.wheels, ...stock.panes.flat()]);

test('Each contact pushes inwards, leaves the far end intact and mirrors across the car', () => {
  const mirror = [2, 1, 0, 5, 4, 3, 9, 10, 11, 6, 7, 8];
  for (const [zone, other] of mirror.entries()) {
    const section = zone % 3 - 1;
    const x = zone < 6 ? section * .865 : zone < 9 ? -1 : 1;
    const z = zone < 6 ? zone < 3 ? -2.20 : 2.18 : section * 1.32 || .10;
    const [dx, dy, dz, wear] = crushZone(x, .44, z, zone);
    assert.ok(zone < 6 ? -Math.sign(z) * dz > .37 : -x * dx > .19);
    assert.ok(wear > .7);
    const reflected = crushZone(-x, .44, z, other);
    assert.ok(Math.abs(dx + reflected[0]) < 1e-9);
    assert.deepEqual([...reflected.slice(1)], [dy, dz, wear]);
    for (const point of [[-x, .44, -z], [0, .78, 0], [.61, 1.25, -.2]])
      assert.deepEqual([...crushZone(...point, zone)], [0, 0, 0, 0]);
  }
});

test('The hood buckles between its hinges and the spoiler follows its struts', () => {
  const hood = z => crushZone(0, .70, z, 1)[1];
  assert.ok(hood(-1.75) > .14);
  assert.ok(hood(-2.06) < 0);
  assert.equal(hood(-.89), 0);
  for (const zone of [3, 4, 5]) {
    const wing = x => crushZone(x, 1.046, 2.016, zone);
    const left = wing(-.978), right = wing(.978);
    for (const x of [-.511, .511]) {
      const t = (x + .978) / 1.956, strut = crushZone(x, 1.037, 2.012, zone);
      for (let j = 0; j < 3; j++)
        assert.ok(Math.abs(strut[j] - (left[j] * (1 - t) + right[j] * t)) < .005);
    }
  }
});

test('All twelve full dents keep the coupe triangles finite and facing out', () => {
  const {data} = stock;
  for (let zone = 0; zone < 12; zone++) {
    let peak = 0;
    for (let i = 0; i < data.length; i += 30) {
      if (fixed.has(i / 30)) continue;
      const points = [], original = [];
      for (let j = i; j < i + 30; j += 10) {
        const [x, y, z] = data.slice(j, j + 3);
        const [dx, dy, dz, wear] = crushZone(x, y, z, zone);
        assert.ok(wear >= 0 && wear <= 1);
        assert.ok(y + dy >= .06 && Math.abs(dy) <= .22);
        peak = Math.max(peak, Math.abs(zone < 6 ? dz : dx));
        original.push([x,y,z]);
        points.push([x + dx, y + dy, z + dz]);
      }
      const [a, b, c] = points;
      const normal = cross(sub(b, a), sub(c, a));
      // Dot against the original normal, including the thin lamp and trim facets.
      const n0 = cross(sub(original[1],original[0]),sub(original[2],original[0]));
      const area = normal.reduce((sum, x, j) => sum + x * n0[j], 0);
      assert.ok(Number.isFinite(area) && area > 0, 'zone ' + zone + ', triangle ' + i / 30);
    }
    assert.ok(zone < 6 ? peak > .45 && peak <= .57 : peak > .21 && peak <= .25);
  }
});
