// Seaside stucco houses and a square tower. Local +Z looks out onto the street.
// Decoration uses the same flat-colour geometry as the road, without texture maps.
(() => {
  const lime = '#fff6de', shade = '#19354b', iron = '#1b3741', glass = '#397288';
  const plaster = ['#fff1d7', '#fff9ea', '#f5f5ed', '#fff7e2', '#ead6b3', '#f9c199', '#df8165'];
  const wood = ['#177677', '#245a9a', '#306d9d', '#139085', '#206368', '#2b5084'];
  const awnings = ['#e3563a', '#188977', '#f49c38', '#317eba'];

  function generator(seed) {
    // Mix consecutive street numbers before picking the first paint colour.
    let x = Math.imul((seed | 0) ^ 0xacc5113, 0x9e3779b1) || 1;
    return () => {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      return (x >>> 0) / 4294967296;
    };
  }

  // Face-local coordinates let the same ornaments wrap around corners.
  function facade(m, side, w, d, zOrigin = -d / 2) {
    const xAxis = [1, 0, -1, 0][side], zAxis = [0, 1, 0, -1][side];
    const p = (x, y, z) => [
      xAxis * x + zAxis * (w / 2 + z), y,
      zOrigin + xAxis * (d / 2 + z) - zAxis * x
    ];
    function panel(x, bottom, width, height, z, color) {
      const l = x - width / 2, r = x + width / 2, top = bottom + height;
      m.quad(p(l, bottom, z), p(r, bottom, z), p(r, top, z), p(l, top, z), color);
    }
    function diamond(x, y, w, h, z, color) {
      m.quad(p(x, y - h / 2, z), p(x + w / 2, y, z),
        p(x, y + h / 2, z), p(x - w / 2, y, z), color);
    }
    // A slightly pinched arch with a broad spring and a pointed crown.
    function arch(x, y, width, height, z, color) {
      const r = width * .5, apex = y + height, spring = apex - r * 1.24;
      panel(x, y, width * .88, spring - y, z, color);
      const contour = [[-.88, 0], [-1, .36], [-.83, .73], [0, 1.24],
        [.83, .73], [1, .36], [.88, 0]];
      const points = contour.map(([u, v]) => p(x + u * r, spring + v * r, z));
      for (let i = 1; i < 6; i++) m.tri(points[0], points[i + 1], points[i], color);
    }
    return {p, panel, diamond, arch};
  }

  function balcony(m, f, x, y, span, color) {
    m.box(x, y - .08, .34, span + .14, .17, .98, lime);
    f.panel(x, y - .14, span + .14, .06, .85, color);
    f.panel(x, y + .81, span, .077, .76, iron);
    f.panel(x, y + .14, span, .045, .76, iron);
    const steps = Math.ceil(span / .42);
    for (let i = 0; i <= steps; i++) {
      const px = x - span / 2 + i * span / steps;
      f.panel(px, y, .045, .86, .74, iron);
    }
    for (const sign of [-1, 1]) {
      const xx = x + sign * span * .5;
      m.quad([xx, y + .81, 0], [xx, y + .81, .76],
        [xx, y + .887, .76], [xx, y + .887, 0], iron);
    }
  }

  function awning(m, x, y, span, color) {
    const n = Math.ceil(span / .52) | 1;
    for (let i = 0; i < n; i++) {
      const a = x - span * .5 + i * span / n, b = a + span / n;
      const c = i % 2 ? lime : color;
      m.quad([a,y,.1], [a,y-.36,1.16], [b,y-.36,1.16], [b,y,.1], c);
      m.quad([a,y-.57,1.16], [b,y-.57,1.16], [b,y-.36,1.16], [a,y-.36,1.16], c);
    }
    for (const sign of [-1, 1]) {
      const edge = x + sign * span / 2;
      m.tri([edge,y,.1], [edge,y-.36,.1], [edge,y-.36,1.16], color);
    }
  }

  function buildHouse(m, seed, width, height, depth) {
    const rand = generator(seed);
    const pick = colors => colors[Math.floor(rand() * colors.length)];
    const wall = pick(plaster), shutter = pick(wood), bright = pick(awnings);
    const w = width, h = height, d = depth;
    const floors = Math.max(2, Math.min(5, Math.round(h / 3.35)));
    const ground = (h - .45) / floors + .3;
    const step = (h - .45 - ground) / (floors - 1);
    const cols = Math.max(2, Math.round(w / 3.35)), bay = w / cols;
    const cx = j => (j + .5) * bay - w / 2;
    const shop = rand() < .59, arches = rand() < .54, ironwork = rand() < .71;
    const door = rand() < .5 ? 0 : cols - 1;
    const f = facade(m, 0, w, d);
    m.box(0, h / 2, -d / 2, w, h, d, wall);
    m.box(0, h - .15, -d / 2, w + .23, .32, d + .23, lime);
    const base = rand() < .7 ? shutter : '#bd8061';
    f.panel(0, 0, w, .67, .024, base);
    f.panel(0, ground - .18, w, .1, .04, lime);
    f.panel(0, h - .42, w, .1, .032, shutter);
    if (rand() < .4) {
      for (let i = 0; i < cols * 3; i++)
        f.diamond((i + .5) * bay / 3 - w / 2, h - .53, .27, .2, .065, shutter);
    }

    // An inset painted entrance, with the remaining bays used for a shop or shutters.
    const doorH = Math.min(ground - .34, 2.85);
    f.arch(cx(door), 0, 1.95, doorH, .06, lime);
    f.arch(cx(door), 0, 1.64, doorH - .16, .09, shade);
    f.arch(cx(door), 0, 1.39, doorH - .31, .12, shutter);
    f.panel(cx(door), 0, .04, doorH - .4, .15, shade);
    f.diamond(cx(door) + .19, .95, .13, .18, .17, '#efa839');
    for (let j = 0; j < cols; j++) {
      if (j === door) continue;
      const x = cx(j);
      if (shop) {
        f.panel(x, 0, bay * .88, ground - .61, .06, shade);
        f.panel(x, .34, bay * .77, ground - 1.15, .09, glass);
        f.panel(x, 0, .085, ground - .64, .12, shutter);
      } else {
        f.arch(x, .73, bay * .5, ground - 1.13, .05, shade);
        f.panel(x, .76, bay * .4, (ground - 1.13) * .56, .08, shutter);
        f.panel(x, .66, bay * .57, .12, .11, lime);
      }
    }
    if (shop) awning(m, door ? -bay / 2 : bay / 2, ground - .36, (cols - 1) * bay - .2, bright);

    const balconyFloor = 1 + Math.floor(rand() * (floors - 1));
    const first = Math.floor(rand() * (cols - 1));
    const count = rand() < .57 ? 2 : 1;
    for (let k = 1; k < floors; k++) {
      const y = ground + (k - 1) * step;
      for (let j = 0; j < cols; j++) {
        const x = cx(j), wide = Math.min(bay * .46, 1.52);
        const full = ironwork && k === balconyFloor && j >= first && j < first + count;
        const low = full ? .03 : step * .24, high = step * .86 - low;
        if (arches && k === 1) f.arch(x, y + low, wide, high, .04, shade);
        else f.panel(x, y + low, wide, high, .04, shade);
        const pane = arches && k === 1 ? high * .62 : high - .16;
        const closed = rand() < .32;
        f.panel(x, y + low + .06, wide * .83, pane, .075, closed ? shutter : glass);
        f.panel(x, y + low, .065, pane + .1, .105, closed ? shade : lime);
        if (!closed && k <= 2) {
          for (const s of [-1, 1]) f.panel(x + s * wide * .635, y + low, wide * .24, pane, .08, shutter);
        }
        if (!full) f.panel(x, y + low - .12, wide + .2, .12, .12, lime);
      }
      if (ironwork && k === balconyFloor)
        balcony(m, f, cx(first) + (count - 1) * bay / 2, y, bay * count - .54, shutter);
    }

    // Sparse side openings read clearly even along the road's vanishing point.
    for (const side of [1, 2, 3]) {
      const a = facade(m, side, w, d);
      const length = side === 2 ? w : d;
      a.panel(0, 0, length, .67, .015, base);
      a.panel(0, h - .42, length, .1, .016, shutter);
      for (let k = 1; k < floors; k++) {
        const y = ground + (k - .73) * step;
        for (const sign of [-1, 1]) {
          const x = length * sign * .24;
          a.panel(x, y, .91, step * .53, .028, shade);
          a.panel(x, y, .38, step * .53, .061, shutter);
        }
      }
    }

    // A small roof access room or shaded rooftop canopy alters the skyline.
    const x = (rand() - .5) * w * .5;
    if (rand() < .65) {
      const roomW = Math.min(4.2, w * .46), roomH = 1.55 + rand() * .84;
      m.box(x, h + roomH / 2 - .08, -d * .52, roomW, roomH + .16, 3, wall);
      m.box(x, h + roomH, -d * .52, roomW + .26, .2, 3.24, lime);
      f.panel(x, h + .5, .85, .75, -d * .52 + 1.53, shutter);
    } else if (rand() < .7) {
      for (const s of [-1, 1]) m.box(x + s * 1.48, h + .89, -d * .45, .16, 1.88, .17, iron);
      m.box(x, h + 1.85, -d * .45, 3.53, .16, 2.77, bright);
    }
  }

  function buildTower(m) {
    const sand = '#edb276', edge = '#ffe1a4', brown = '#b36e49', tile = '#087c76';
    const width = 5.4;
    const block = (w, y, height, color) => m.box(0, y + height / 2, 0, w, height, w, color);
    block(width, 0, 20.25, sand);
    block(5.85, .01, .67, brown);
    block(5.59, 5.46, .29, edge);
    block(5.55, 15.01, .28, edge);
    block(5.63, 18.73, .43, tile);
    block(5.99, 19.14, .34, edge);
    block(5.78, 19.48, .79, sand);
    block(2.76, 20.15, 3.52, edge);
    block(3.08, 23.46, .22, brown);
    block(3.41, 23.67, .18, tile);

    for (let side = 0; side < 4; side++) {
      const f = facade(m, side, width, width, 0);
      f.arch(0, .6, 2.64, 4.38, .26, edge);
      f.arch(0, .62, 2.27, 4.13, .29, brown);
      f.arch(0, .62, 1.94, 3.87, .32, tile);
      f.panel(0, .62, .075, 3.73, .35, shade);
      f.panel(0, 6.19, 4.63, 8.38, .032, edge);
      f.panel(0, 6.36, 4.31, 8.03, .066, brown);
      // Interlacing diamond lattice, a distant high-contrast landmark.
      for (let row = 0; row < 9; row++) {
        const n = row % 2 ? 3 : 4;
        for (let j = 0; j < n; j++) {
          const x = (j - (n - 1) / 2) * 1.04, y = 7.08 + row * .82;
          f.diamond(x, y, .99, 1.52, .1, sand);
          f.diamond(x, y, .53, .94, .135, edge);
        }
      }
      for (const y of [7.5, 11]) {
        f.arch(0, y, 1.28, 2.36, .17, brown);
        f.arch(0, y + .1, .89, 2.03, .2, shade);
      }
      for (const x of [-1.57, 0, 1.57]) {
        f.arch(x, 15.8, 1.52, 2.58, .05, edge);
        f.arch(x, 15.94, 1.28, 2.24, .095, tile);
        f.arch(x, 16.02, .93, 1.98, .134, shade);
      }
      for (let j = -4; j <= 4; j++) f.diamond(j * .57, 18.94, .35, .28, .163, edge);
      for (let j = -2; j <= 2; j++) {
        const [x, y, z] = f.p(j * .99, 20.47, -.07);
        m.box(x, y, z, .59, .55, .59, sand);
        m.box(x, y + .29, z, .4, .18, .4, edge);
      }
      const top = facade(m, side, 2.76, 2.76, 0);
      top.arch(0, 20.84, 1.64, 2.22, .043, tile);
      top.arch(0, 20.99, 1.26, 1.91, .08, shade);
      top.panel(0, 20.97, .135, 1.69, .12, edge);
      m.tri(top.p(-1.7, 23.84, .32), top.p(1.7, 23.84, .32), [0,25.62,0], tile);
    }
    const gold = '#ecab39';
    m.cyl(0, 26.24, 0, .055, 1.62, gold, 8);
    for (const [y, r] of [[25.83, .32], [26.36, .21], [26.77, .14]]) {
      for (let i = 0; i < 8; i++) {
        const point = k => [r * Math.cos(k * Math.PI / 4), y, r * Math.sin(k * Math.PI / 4)];
        m.tri(point(i), [0,y+r,0], point(i+1), gold);
        m.tri(point(i+1), [0,y-r,0], point(i), gold);
      }
    }
  }
  Object.assign(globalThis, {buildHouse, buildTower});
})();
