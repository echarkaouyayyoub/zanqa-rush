import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const ctx = {};
for (const name of ['mesh', 'car'])
  runInNewContext(readFileSync(new URL('../src/' + name + '.js', import.meta.url), 'utf8'), ctx);
const {Mesh, buildCar, buildDamageGlass, glassOrigin} = runInNewContext(
  '({Mesh, buildCar, buildDamageGlass, glassOrigin})', ctx);
const car = new Mesh(3);
buildCar(car, '#fa5124');

test('Rigid wheel and pane triangles are disjoint and independent of paint', () => {
  const other = new Mesh(3);
  buildCar(other, '#141923');
  assert.deepEqual(car.panes, other.panes);
  assert.deepEqual(car.wheels, other.wheels);
  assert.deepEqual(Array.from(car.panes, panel => panel.length), [16, 16, 18, 18]);
  const fixed = [...car.wheels, ...car.panes.flat()];
  assert.equal(new Set(fixed).size, fixed.length);
  for (const i of fixed) {
    assert.ok(Number.isInteger(i) && i >= 0 && i < car.data.length / 30);
    // Hub badges follow the paint. Geometry and normals remain unchanged.
    for (let k = i * 30; k < i * 30 + 30; k += 10)
      assert.deepEqual(car.data.slice(k, k + 6), other.data.slice(k, k + 6));
  }
  const corners = new Set();
  for (const i of car.wheels) {
    const [x, y, z] = car.data.slice(i * 30, i * 30 + 3);
    assert.ok(Math.abs(x) > .75 && y < .71 && Math.abs(Math.abs(z) - 1.32) <= .351);
    corners.add(Math.sign(x) + ',' + Math.sign(z));
  }
  assert.equal(corners.size, 4);
});

// Sample the original glass surface in the projection used by each window.
function surface(pane) {
  const [u, v, depth] = pane < 2 ? [0, 2, 1] : [2, 1, 0];
  const area = (a, b, c) => (b[u] - a[u]) * (c[v] - a[v]) - (c[u] - a[u]) * (b[v] - a[v]);
  const triangles = car.panes[pane].map(t =>
    [0, 10, 20].map(k => car.data.slice(30 * t + k, 30 * t + k + 3)));
  return p => {
    for (const [a, b, c] of triangles) {
      const d = area(a, b, c), r = area(p, b, c) / d, s = area(a, p, c) / d, t = 1 - r - s;
      if (Math.min(r, s, t) >= -1e-7)
        return (p[depth] - r * a[depth] - s * b[depth] - t * c[depth]) * (pane === 2 ? -1 : 1);
    }
    assert.fail('Fracture beyond the glass perimeter');
  };
}

for (let pane = 0; pane < 4; pane++) {
  const label = ['Windscreen', 'Rear', 'Left', 'Right'][pane];
  test(label + ' damage grows from the chosen impact and follows the original facets', () => {
    const offset = surface(pane);
    const original = car.panes[pane].flatMap(t => car.data.slice(t * 30, t * 30 + 30));
    for (let origin = 0; origin < 3; origin++) {
      const hit = glassOrigin(pane, origin);
      assert.ok(Math.abs(offset(hit)) < .001);
      for (let stage = 1; stage <= 3; stage++) {
        const broken = pane !== 0 && stage === 3;
        const m = new Mesh(3), replay = new Mesh(3);
        buildDamageGlass(m, pane, stage, origin);
        buildDamageGlass(replay, pane, stage, origin);
        assert.deepEqual(m.data, replay.data);
        assert.equal(m.data.length % 30, 0);
        assert.ok(m.data.length / 30 <= 650);
        assert.ok(m.data.every(Number.isFinite));
        if (!broken) assert.deepEqual(m.data.slice(0, original.length), original);
        let cabin = false, nearest = Infinity, farthest = 0;
        for (let i = broken ? 0 : original.length; i < m.data.length; i += 10) {
          const p = m.data.slice(i, i + 3);
          assert.ok(Math.abs(Math.hypot(...m.data.slice(i + 3, i + 6)) - 1) < 1e-6);
          if (m.data[i + 9] === 4) {
            cabin = true;
            continue;
          }
          assert.equal(m.data[i + 9], 3);
          const lift = offset(p);
          assert.ok(lift >= -1e-7 && lift < .0051, 'All splinters and cracks sit on the glass');
          const distance = Math.hypot(...p.map((x, j) => x - hit[j]));
          nearest = Math.min(nearest, distance);
          farthest = Math.max(farthest, distance);
        }
        assert.equal(cabin, broken);
        assert.ok(broken ? nearest > .04 : nearest < .01, 'Only tempered glass loses its centre');
        assert.ok(stage === 1 ? farthest < .3 : farthest > .35);
      }
    }
  });
}
