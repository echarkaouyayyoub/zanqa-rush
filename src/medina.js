// Fictional Atlantic coast streets. Houses face local +Z, with a skirt extending
// 1.75 m below pavement level to cover the slopes between successive plots.
(() => {
  const STUCCO = 21, GLASS = 22, TRIM = 23, CLOTH = 24;
  const lime = '#f4efe0', iron = '#283336', recess = '#2a3030';
  const plaster = ['#f0e6d3', '#f6efe6', '#e5e6df', '#eeeade', '#d8c4a5', '#e7cab4', '#eadfcc', '#ead8c6'];
  const wood = ['#2b6865', '#244b73', '#417283', '#346a61', '#42564a', '#426581', '#755442'];
  const panes = ['#314652', '#42555b', '#243740', '#222f35', '#435354'];
  const awnings = ['#ad4a33', '#326658', '#c68945', '#395b73', '#f1d6a6', '#863b31'];

  function generator(seed) {
    let x = Math.imul((seed | 0) ^ 0xacc5113, 0x9e3779b1) || 1;
    return () => {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      return (x >>> 0) / 4294967296;
    };
  }

  // Tint the two edge pairs of a quad for soft contact shadows. This shares
  // the normal ten-float vertex stream with Godot and needs no extra draw.
  function gradient(m, bottom, top) {
    let i = m.data.length - 60 + 6;
    for (const gain of [bottom, bottom, top, top, top, bottom]) {
      m.data[i] *= gain;
      m.data[i + 1] *= gain;
      m.data[i + 2] *= gain;
      i += 10;
    }
  }

  // Same local coordinates for openings and ornament on all four elevations.
  function facade(m, side, w, d, zOrigin = -d / 2) {
    const xAxis = [1, 0, -1, 0][side], zAxis = [0, 1, 0, -1][side];
    const p = (x, y, z) => [
      xAxis * x + zAxis * (w / 2 + z), y,
      zOrigin + xAxis * (d / 2 + z) - zAxis * x
    ];
    function panel(x, y, width, height, z, color, kind = STUCCO, bottom = 1, top = 1) {
      const l = x - width / 2, r = x + width / 2, t = y + height;
      m.kind = kind;
      m.quad(p(l, y, z), p(r, y, z), p(r, t, z), p(l, t, z), color);
      if (bottom !== 1 || top !== 1) gradient(m, bottom, top);
    }
    function diamond(x, y, w, h, z, color) {
      m.kind = STUCCO;
      m.quad(p(x, y - h / 2, z), p(x + w / 2, y, z),
        p(x, y + h / 2, z), p(x - w / 2, y, z), color);
    }
    function arch(x, y, width, height, z, color, kind = STUCCO) {
      const r = width * .5, spring = y + height - r * 1.23;
      panel(x, y, width * .86, spring - y, z, color, kind);
      const contour = [[-.86, 0], [-1, .34], [-.94, .6], [-.7, .87], [0, 1.23],
        [.7, .87], [.94, .6], [1, .34], [.86, 0]];
      const points = contour.map(([u, v]) => p(x + u * r, spring + v * r, z));
      for (let i = 1; i < points.length - 1; i++) m.tri(points[0], points[i + 1], points[i], color);
    }
    return {p, panel, diamond, arch};
  }

  // Leave an actual hole in the street wall, returning the reveal to the
  // glazing plane. The splayed jambs remain legible at grazing angles.
  function opening(m, f, x, y, span, height, z, wall, w, bottom, top, depth, shade) {
    const l = x - w / 2, r = x + w / 2, back = z - depth;
    const pier = (span - w) / 2;
    for (const s of [-1, 1]) {
      f.panel(x + s * (w + pier) / 2, y, pier, height, z, wall, STUCCO, 1, shade);
      const a = x + s * w / 2, b = a - s * .05;
      m.quad([a,bottom,z], [a,top,z], [b,top,back], [b,bottom,back], wall);
      gradient(m, .89, .42);
    }
    const at = level => 1 + (shade - 1) * (level - y) / height;
    f.panel(x, y, w, bottom - y, z, wall, STUCCO, 1, at(bottom));
    f.panel(x, top, w, y + height - top, z, wall, STUCCO, at(top), shade);
    for (const h of [bottom, top]) {
      m.quad([l,h,z], [r,h,z], [r-.05,h,back], [l+.05,h,back], wall);
      gradient(m, h === top ? .72 : 1, .51);
    }
    return back;
  }

  function casement(m, f, x, y, w, h, z, glass, frame, shutter, closed) {
    f.panel(x, y, w, h, z, frame, TRIM, .83, .55);
    f.panel(x, y + .07, w - .15, h - .15, z + .024, closed ? shutter : glass,
      closed ? TRIM : GLASS, 1, .58);
    f.panel(x, y + .04, .066, h - .09, z + .05, closed ? recess : frame, TRIM);
    if (closed) {
      for (const edge of [.18, .81]) f.panel(x, y + edge * h, w - .15, .08, z + .06, shutter, TRIM);
    } else {
      f.panel(x, y + h * .74, w - .08, .052, z + .055, frame, TRIM);
    }
    if (shutter && !closed) {
      for (const s of [-1, 1]) {
        const a = x + s * (w / 2 + .085), b = a + s * w * .39;
        const tip = s > 0 ? .12 : .26;
        m.quad([a,y,.035], [b,y,tip], [b,y+h,tip], [a,y+h,.035], shutter);
        gradient(m, .92, .74);
        const v = y + .76 * h;
        m.quad([a,v,.056], [b,v,tip+.021], [b,v+.07,tip+.021], [a,v+.07,.056], shutter);
      }
    }
  }

  function awning(m, x, y, span, color, striped) {
    const n = striped ? Math.ceil(span / .51) | 1 : 1;
    const l = x - span * .5, r = x + span * .5;
    m.kind = CLOTH;
    for (let i = 0; i < n; i++) {
      const a = l + i * span / n, b = a + span / n;
      const c = i % 2 ? lime : color;
      m.quad([b,y,.08], [a,y,.08], [a,y-.47,1.53], [b,y-.47,1.53], c);
      gradient(m, .63, 1);
      m.quad([a,y-.68,1.53], [b,y-.68,1.53], [b,y-.47,1.53], [a,y-.47,1.53], c);
      gradient(m, .81, 1);
    }
    for (const edge of [l, r]) m.tri([edge,y,.08], [edge,y-.47,.08], [edge,y-.47,1.53], color);
    m.kind = TRIM;
    m.quad([l,y-.51,1.54], [r,y-.51,1.54], [r,y-.46,1.54], [l,y-.46,1.54], lime);
  }

  function planter(m, x, y, z) {
    m.kind = STUCCO;
    m.box(x, y + .16, z, .83, .32, .37, '#b56749');
    m.kind = 0;
    for (let i = 0; i < 12; i++) {
      const a = 2.4 * i, dx = Math.cos(a) * .28, dz = Math.sin(a) * .23;
      const u = x + (i % 3 - 1) * .26;
      m.tri([u+dz*.33,y+.28,z-dx*.33], [u-dz*.33,y+.28,z+dx*.33],
        [u+dx,y+.43+i%5*.088,z+dz], ['#43633b','#688044','#2c5737','#738847'][i%4]);
    }
  }

  function balcony(m, f, x, y, span, solid, rand) {
    const l = x - span / 2, r = x + span / 2;
    m.kind = STUCCO;
    m.box(x, y - .094, .58, span + .19, .19, 1.21, lime);
    f.panel(x, y - .19, span + .19, .06, 1.206, '#9d917e');
    const h = solid ? .63 : .13, railBase = solid ? y + h : y;
    f.panel(x, y + .94, span, .068, 1.15, iron, TRIM);
    f.panel(x, y + h, span, .042, 1.15, iron, TRIM);
    const count = Math.ceil(span / (solid ? .78 : .285));
    for (let j = 0; j <= count; j++)
      f.panel(l + j * span / count, railBase, .042, y + 1 - railBase, 1.127, iron, TRIM);
    for (const edge of [l, r]) {
      m.quad([edge,y+.94,0], [edge,y+.94,1.15], [edge,y+1,1.15], [edge,y+1,0], iron);
      for (const v of solid ? [.57] : [.28,.56,.84])
        m.quad([edge,railBase,v], [edge,railBase,v+.043], [edge,y+.96,v+.043], [edge,y+.96,v], iron);
      if (solid) {
        m.kind = STUCCO;
        m.quad([edge,y,0], [edge,y,1.16], [edge,y+h,1.16], [edge,y+h,0], lime);
        m.kind = TRIM;
      }
    }
    if (solid) {
      f.panel(x, y, span, h, 1.16, lime, STUCCO, .92, 1);
      m.quad([l,y+h,1.16], [r,y+h,1.16], [r,y+h,.81], [l,y+h,.81], lime);
    }
    const u = rand();
    if (u < .47) planter(m, l + .64, railBase, solid ? .98 : .87);
    if (u > .76) {
      const color = awnings[Math.floor(rand() * awnings.length)];
      const w = .84 + .36 * rand(), bottom = y + .14 + rand() * .34;
      f.panel(r - .81, bottom, w, y + 1.02 - bottom, 1.197, color, CLOTH, .72, 1);
      f.panel(r - .81, bottom + .09, w, .052, 1.215, lime, CLOTH);
      m.quad([r-.81-w/2,y+1.02,1.197], [r-.81+w/2,y+1.02,1.197],
        [r-.81+w/2,y+1.02,1.07], [r-.81-w/2,y+1.02,1.07], color);
    }
  }

  function rooftop(m, f, w, h, d, wall, rand) {
    const x = (rand() - .5) * w * .55, z = -d * .4;
    m.kind = STUCCO;
    if (rand() < .6) {
      const rw = Math.min(4.54, w * .42), rh = 1.55 + rand() * .89;
      m.box(x, h + rh / 2, z, rw, rh, 3.3, wall);
      m.box(x, h + rh, z, rw + .29, .17, 3.55, lime);
      f.panel(x - .55, h + .49, 1.15, .77, z + 1.68, recess, TRIM);
      f.panel(x - .55, h + .49, .07, .77, z + 1.71, lime, TRIM);
    } else if (rand() < .55) {
      // Terrace pergola. Crossed uprights read from either approach.
      m.kind = TRIM;
      for (const dx of [-1.86,1.86]) for (const dz of [-1.22,1.22]) {
        const u = x + dx, v = z + dz;
        f.panel(u, h, .09, 1.96, v, iron, TRIM);
        m.quad([u,h,v-.05], [u,h,v+.05], [u,h+1.96,v+.05], [u,h+1.96,v-.05], iron);
      }
      m.box(x, h + 1.95, z, 4.36, .17, 2.88, '#9f8468');
    }
    if (rand() < .39) {
      const u = x > 0 ? -w * .33 : w * .33;
      f.panel(u, h, .051, 2.92, -.86, iron, TRIM);
      for (let j = 0; j < 3; j++) {
        const y = h + 2.37 + j * .2;
        f.panel(u, y, 1.52 - j * .29, .04, -.86, iron, TRIM);
      }
    }
  }

  function buildHouse(m, seed, width, height, depth) {
    const previous = m.kind;
    const rand = generator(seed);
    const pick = colors => colors[Math.floor(rand() * colors.length)];
    const wall = pick(plaster), shutter = pick(wood), bright = pick(awnings);
    const w = width, h = height, d = depth, pavement = 1.75;
    const floors = Math.max(1, Math.round((h - pavement - .65) / 3.24));
    const roof = h - (floors === 1 ? .8 : .56);
    const step = (roof - pavement - .29) / floors;
    const ground = pavement + step + .29;
    const traditional = rand() < (floors > 3 ? .19 : .59);
    const shop = rand() < .61;
    const cols = Math.max(3, Math.round(w / (traditional ? 3.25 : 3.92)));
    const bay = w / cols, cx = j => (j + .5) * bay - w / 2;
    const door = rand() < .5 ? 0 : cols - 1;
    const f = facade(m, 0, w, d);
    const plinth = traditional ? pick([shutter, '#96856d', '#ae9373']) : '#a69d8d';
    const frame = traditional ? '#c9c4b8' : pick(['#b7b2a7', '#645749', '#394144']);
    const cornice = traditional && rand() < .65 ? shutter : '#c0b4a2';
    m.kind = STUCCO;
    m.box(0, h - .095, -d / 2, w + .32, .19, d + .32, lime);
    f.panel(0, roof, w, h - roof, 0, wall, STUCCO, 1, .72);
    f.panel(0, h - .31, w, .1, .027, cornice);
    f.panel(0, 0, w, pavement - .18, 0, plinth);
    if (traditional && rand() < .58) {
      const n = cols * 4;
      for (let i = 0; i < n; i++)
        f.diamond((i + .5) * w / n - w / 2, h - .425, .24, .17, .036, cornice);
    }

    // Deep shopfronts and timber doors rise from the pavement.
    const sill = pavement - .18, lintel = Math.min(ground - .37, pavement + 3.1);
    const arch = traditional || rand() < .44;
    const awningY = Math.min(ground - .19, pavement + 3.24);
    for (let j = 0; j < cols; j++) {
      const x = cx(j);
      if (j === door) {
        const dh = lintel - sill;
        f.panel(x, sill, bay, ground - sill, 0, wall, STUCCO, .82, .8);
        f.panel(x, sill, bay, .83, .03, plinth);
        if (arch) {
          f.arch(x, sill, 2.21, dh, .06, lime);
          f.arch(x, sill, 1.91, dh - .14, .09, recess, TRIM);
          f.arch(x, sill, 1.58, dh - .33, .124, shutter, TRIM);
        } else {
          f.panel(x, sill, 1.93, dh, .066, recess, TRIM);
          f.panel(x, sill, 1.64, dh - .39, .09, shutter, TRIM, 1, .67);
          f.panel(x, lintel - .33, 1.64, .22, .12, pick(panes), GLASS);
        }
        const hh = dh - (arch ? 1.31 : .48);
        for (const s of [-1, 1]) {
          f.panel(x + s * .33, sill + .19, .49, hh - .21, .15, shutter, TRIM, 1, .67);
          f.panel(x + s * .12, pavement + .91, .055, .17, .18, '#d1a363', TRIM);
        }
        f.panel(x, sill, .045, dh - .42, .155, recess, TRIM);
      } else if (shop) {
        const span = bay - .43, top = lintel - .11;
        const z = opening(m, f, x, sill, bay, ground - sill, 0, wall, span, sill + .08, top, .46, .58);
        const glass = pick(panes);
        f.panel(x, sill + .08, span, top - sill - .08, z, glass, GLASS, .74, .37);
        for (const sign of [-1,1]) {
          f.panel(x + sign * span * .18, sill, .072, top - sill, z + .07, frame, TRIM);
          f.panel(x + sign * span * .34, sill, span * .32, .55, z + .04, plinth, TRIM, .58, 1);
        }
        f.panel(x, top - .44, span, .071, z + .068, frame, TRIM);
        f.panel(x + span * .12, pavement + .84, .045, .37, z + .09, lime, TRIM);
      } else {
        const bottom = pavement + .88, ww = bay * .5;
        const z = opening(m, f, x, sill, bay, ground - sill, 0, wall, ww, bottom, lintel, .22, .75);
        casement(m, f, x, bottom, ww, lintel - bottom, z, pick(panes), frame, shutter, rand() < .25);
        f.panel(x, sill, bay, .83, .03, plinth);
      }
    }
    if (shop) awning(m, door ? -bay / 2 : bay / 2, awningY, (cols - 1) * bay - .25, bright, rand() < .49);
    f.panel(0, ground - .23, w, .13, .078, lime, STUCCO, .8, 1);

    // The projected stair bay breaks the street line. Adjoining balconies
    // have full-height doors, with independent casements in the other bays.
    const projection = !traditional && rand() < .78 ? .45 + rand() * .39 : 0;
    const stair = door;
    const accent = pick(['#c9b091','#b79a7d', '#e2d5bf', '#b29b88']);
    const first = door ? 0 : cols - 2;
    const balconyFloor = rand() < .78 ? 1 + Math.floor(rand() * (floors - 1)) : 0;
    const stack = !traditional && rand() < .55;
    const solid = !traditional && rand() < .59;
    const count = traditional || rand() < .32 ? 1 : 2;
    if (projection && floors > 1) {
      m.kind = STUCCO;
      const l = cx(stair) - bay / 2, r = l + bay;
      for (const x of [l, r]) {
        m.quad([x,ground,0], [x,ground,projection], [x,h,projection], [x,h,0], accent);
        gradient(m, .94, .72);
      }
      m.quad([l,ground,0], [r,ground,0], [r,ground,projection], [l,ground,projection], accent);
      f.panel(cx(stair), roof, bay, h - roof, projection, accent, STUCCO, 1, .78);
      m.box(cx(stair), h - .095, projection / 2, bay + .26, .2, projection + .32, lime);
    }
    for (let k = 1; k < floors; k++) {
      const y = ground + (k - 1) * step;
      const terrace = k === balconyFloor || stack;
      for (let j = 0; j < cols; j++) {
        const x = cx(j), full = terrace && j >= first && j < first + count;
        const wide = bay * (traditional ? .424 : full ? .64 : .57);
        const bottom = y + (full ? .05 : Math.min(step * .28, .98)), top = y + step * .83;
        const raised = j === stair ? projection : 0;
        const z = opening(m, f, x, y, bay, step, raised, raised ? accent : wall,
          wide, bottom, top, full ? .38 : .2, terrace && stack && full ? .59 : .86);
        const closed = !full && traditional && rand() < .28;
        casement(m, f, x, bottom, wide, top - bottom, z, pick(panes), frame,
          traditional ? shutter : null, closed);
        if (!full) f.panel(x, bottom - .093, wide + .18, .093, raised + .083, lime, STUCCO, .78, 1);
      }
      if (terrace) balcony(m, f, cx(first) + (count - 1) * bay / 2, y, bay * count - .62, solid, rand);
    }

    for (const side of [1, 2, 3]) {
      const a = facade(m, side, w, d);
      const length = side === 2 ? w : d;
      a.panel(0, 0, length, h, 0, wall, STUCCO, .68, 1);
      a.panel(0, 0, length, pavement + .65, .022, plinth);
      a.panel(0, h - .31, length, .1, .026, cornice);
      if (side === 2) continue;
      const pipe = (side === 1 ? -1 : 1) * (length / 2 - .46);
      a.panel(pipe, pavement - .5, .108, h - pavement + .43, .08, '#857e70', TRIM);
      for (let k = 1; k < floors; k++) {
        const y = ground + (k - .71) * step;
        for (const sign of [-1, 1]) {
          if (sign === (side === 1 ? 1 : -1) && k % 2 === 0) continue;
          const x = length * sign * .22;
          a.panel(x, y, 1.19, step * .53, .04, recess, TRIM);
          a.panel(x, y + .07, 1.01, step * .53 - .16, .062, pick(panes), GLASS, 1, .55);
          a.panel(x, y, .07, step * .53, .087, frame, TRIM);
          a.panel(x, y - .095, 1.37, .095, .11, lime);
        }
      }
    }
    rooftop(m, f, w, h, d, wall, rand);
    m.kind = previous;
  }

  function buildTower(m) {
    const previous = m.kind;
    m.kind = STUCCO;
    const sand = '#d1a779', edge = '#ead2ad', brown = '#936744', tile = '#246455';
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
      f.panel(0, .62, .075, 3.73, .35, recess);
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
        f.arch(0, y + .1, .89, 2.03, .2, recess);
      }
      for (const x of [-1.57, 0, 1.57]) {
        f.arch(x, 15.8, 1.52, 2.58, .05, edge);
        f.arch(x, 15.94, 1.28, 2.24, .095, tile);
        f.arch(x, 16.02, .93, 1.98, .134, recess);
      }
      for (let j = -4; j <= 4; j++) f.diamond(j * .57, 18.94, .35, .28, .163, edge);
      for (let j = -2; j <= 2; j++) {
        const [x, y, z] = f.p(j * .99, 20.47, -.07);
        m.box(x, y, z, .59, .55, .59, sand);
        m.box(x, y + .29, z, .4, .18, .4, edge);
      }
      const top = facade(m, side, 2.76, 2.76, 0);
      top.arch(0, 20.84, 1.64, 2.22, .043, tile);
      top.arch(0, 20.99, 1.26, 1.91, .08, recess);
      top.panel(0, 20.97, .135, 1.69, .12, edge);
      m.tri(top.p(-1.7, 23.84, .32), top.p(1.7, 23.84, .32), [0,25.62,0], tile);
    }
    m.kind = TRIM;
    const gold = '#c99547';
    m.cyl(0, 26.24, 0, .055, 1.62, gold, 8);
    for (const [y, r] of [[25.83, .32], [26.36, .21], [26.77, .14]]) {
      for (let i = 0; i < 8; i++) {
        const point = k => [r * Math.cos(k * Math.PI / 4), y, r * Math.sin(k * Math.PI / 4)];
        m.tri(point(i), [0,y+r,0], point(i+1), gold);
        m.tri(point(i+1), [0,y-r,0], point(i), gold);
      }
    }
    m.kind = previous;
  }
  Object.assign(globalThis, {buildHouse, buildTower});
})();
