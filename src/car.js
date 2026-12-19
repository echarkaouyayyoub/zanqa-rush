// ZR-27, an original low-slung coupe. Coordinates are in metres, nose towards -Z.
// Paint, reflections, lights and pinstripes are part of the mesh, no texture atlas.
// The stock panes and every break pattern share the exact same facets.
const carCanopy = [-1, 1].map(s => [
  [-.95, .74, .767, .65, .816, .784],
  [-.76, .785, .785, .647, .942, .935],
  [-.264, .79, .777, .625, 1.222, 1.267],
  [-.175, .795, .774, .625, 1.249, 1.298],
  [ .304, .789, .79, .632, 1.258, 1.315],
  [ .624, .793, .80, .636, 1.213, 1.267],
  [ .728, .79, .80, .624, 1.170, 1.212],
  [1.265, .744, .807, .587, .977, 1.032],
  [1.682, .735, .819, .559, .863, .858],
  [1.763, .704, .823, .573, .843, .834]
].map(([z, w, h, hw, edge, crown], i) => {
  const pt = (x, y) => [s * x, y, z];
  const rim = pt(hw, edge), base = pt(w, h);
  const glass = t => pt(w + (hw - w) * t + .012, h + (edge - h) * t + .005);
  return {
    roof: [pt(0, crown), pt(.89 * hw, crown - .021), rim], rim, base,
    sill: glass(.105), top: glass(i === 1 || i === 7 ? .105 : .895), glint: glass(.74)
  };
}));

// Windscreen, rear, left (-X), right (+X). No frame or trim.
const carPanes = [[], [], [], []];
for (const [side, rows] of carCanopy.entries()) {
  const quad = (pane, a, b, c, d, color) => carPanes[pane].push([a, b, c, color], [c, d, a, color]);
  for (const [i, color] of [[0, '#233e56'], [1, '#315474'], [6, '#28445f'], [7, '#1e354b']]) {
    const a = rows[i].roof, b = rows[i + 1].roof, pane = i < 2 ? 0 : 1;
    quad(pane, a[0], a[1], b[1], b[0], color);
    quad(pane, a[1], a[2], b[2], b[1], '#162c41');
  }
  const pane = 2 + side;
  carPanes[pane].push([rows[1].sill, rows[2].sill, rows[2].top, '#162939']);
  for (let i = 2; i <= 5; i++) {
    const a = rows[i], b = rows[i + 1];
    quad(pane, a.sill, b.sill, b.glint, a.glint, '#172c43');
    quad(pane, a.glint, b.glint, b.top, a.top, '#2a455c');
  }
  carPanes[pane].push([rows[6].sill, rows[7].sill, rows[6].top, '#142337']);
}

function buildCar(m, paint) {
  m.wheels = [];
  const carbon = '#141923', black = '#090d16', rubber = '#181c27';
  const graphite = '#313948', alloy = '#939fae', white = '#fff5df';
  const shade = (factor, tint = 0) => {
    const rgb = [1, 3, 5].map(i => parseInt(paint.slice(i, i + 2), 16));
    return '#' + rgb.map(v => Math.min(255, Math.round(v * factor + tint))
      .toString(16).padStart(2, '0')).join('');
  };
  const flank = shade(.86), recess = shade(.59), glint = shade(.94, 32);
  const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
  const join = (a, b, color) => {
    for (let i = 1; i < a.length; i++)
      m.quad(a[i - 1], a[i], b[i], b[i - 1], Array.isArray(color) ? color[i - 1] : color);
  };

  // Longitudinal stations: distance, half-width, deck, fender crest, outer crease.
  const profile = [
    [-2.20, .865, .609, .617, .516],
    [-2.06, .938, .661, .711, .608],
    [-1.75, .988, .694, .818, .744],
    [-1.32, 1.01, .739, .873, .807],
    [-.89, .974, .770, .827, .751],
    [-.68, .958, .778, .810, .734],
    [ .10, .941, .783, .804, .713],
    [ .89, .993, .788, .871, .779],
    [1.32, 1.02, .797, .922, .817],
    [1.75, 1.00, .830, .908, .784],
    [2.06, .983, .868, .904, .764],
    [2.18, .931, .844, .858, .746]
  ];
  // Asymmetric twin stripes. Leave the centre of the windscreen clear.
  function stripes(a, b, c, d) {
    const line = (p, q, u) => [u, mix(p, q, Math.abs(u / q[0]))[1] + .004, p[2]];
    for (const [l, r, col] of [[-.195, .095, carbon], [.117, .159, white]]) {
      m.quad(line(a, b, l), line(a, b, r), line(c, d, r), line(c, d, l), col);
    }
  }
  m.box(0, .197, 0, 1.51, .139, 4.13, black);
  for (const s of [-1, 1]) {
    const pt = (x, y, z) => [s * x, y, z];
    const shell = profile.map(([z, w, h, f, edge]) => [
      pt(0, h, z), pt(.54 * w, h - .011, z), pt(.762 * w, .62 * f + .38 * h, z),
      pt(.914 * w, f, z), pt(.968 * w, .71 * f + .29 * edge, z), pt(w, edge, z)
    ]);
    const belt = shell.map(r => r[5]);
    for (let i = 0; i < shell.length - 1; i++) {
      const a = shell[i], b = shell[i + 1];
      join(a, b, [paint, flank, paint, glint, flank]);
      if (s === 1 && (i < 4 || i >= 9)) stripes(a[0], a[1], b[0], b[1]);
    }
    // Map an inset onto an existing panel, including its slope.
    function patch(a, b, c, d, offset) {
      return (u, v) => mix(mix(a, b, u), mix(d, c, u), v).map((x, i) => x + offset[i]);
    }
    // Recessed twin hood extractors with two fins per vent.
    for (let i = 2; i <= 3; i++) {
      const a = shell[i], b = shell[i + 1];
      const uv = patch(a[0], a[1], b[1], b[0], [0, .005, 0]);
      const v = i === 2 ? .28 : 0, end = i === 2 ? 1 : .61;
      m.quad(uv(.46, v), uv(.85, v), uv(.85, end), uv(.46, end), carbon);
      for (const f of [.20, .58]) {
        const z = uv(.6, v + (end - v) * f);
        m.box(s * .35, z[1] + .004, z[2], .186, .009, .025, graphite);
      }
    }
    // Front light buckets wrap around the shoulders.
    for (let i = 0; i <= 1; i++) {
      const a = shell[i], b = shell[i + 1];
      for (let j = 1; j <= 3; j++) {
        const uv = patch(a[j], a[j + 1], b[j + 1], b[j], pt(.004, .005, -.003));
        const lo = j === 1 ? .21 : 0, hi = j === 3 ? .85 : 1;
        if (i === 0) {
          m.quad(uv(lo, .12), uv(hi, .12), uv(hi, 1), uv(lo, 1), black);
          for (const v of [.36, .80])
            m.quad(...[[lo, v - .092], [hi, v - .092], [hi, v + .092], [lo, v + .092]]
              .map(([u, t]) => {
                const p = uv(u, t);
                return [p[0] + .005 * s, p[1] + .006, p[2] - .005];
              }), '#d4faff');
        } else {
          m.quad(uv(lo, 0), uv(hi, 0), uv(hi, j === 3 ? .5 : .15), uv(lo, .13), carbon);
        }
      }
    }

    // Wheel wells interrupt the silhouette, avoiding painted-on circular tires.
    for (const i of [3, 8]) {
      const z = profile[i][0], arch = [], outer = [], liner = [];
      const edge = t => {
        const upper = t < 0 ? mix(belt[i - 1], belt[i], 1 + t) : mix(belt[i], belt[i + 1], t);
        return upper;
      };
      for (let k = 0; k <= 12; k++) {
        const t = -Math.cos(k * Math.PI / 12), r = Math.sin(k * Math.PI / 12);
        const x = i === 3 ? .998 : 1.009;
        arch.push(pt(x + .017 * r, .35 + .416 * r, z + .43 * t));
        outer.push(edge(t));
        liner.push(pt(.7, .35 + .416 * r, z + .43 * t));
      }
      join(outer, arch, paint);
      join(arch, liner, black);
      const trim = arch.map(p => [p[0] + .003 * s, p[1], p[2]]);
      join(trim, trim.map((p, k) => [
        p[0], p[1] + .017 * Math.sin(k * Math.PI / 12), p[2] - .017 * Math.cos(k * Math.PI / 12)
      ]), recess);
      for (const k of [0, 12]) {
        const a = arch[k], b = liner[k];
        m.quad(a, b, [b[0], .158, b[2]], [a[0], .158, a[2]], black);
      }
      const first = m.data.length / 30;
      wheel(z, i === 3 ? .999 : 1.010);
      for (let t = first; t < m.data.length / 30; t++) m.wheels.push(t);
    }
    // Carbon sill and a high contrast lightning slash across the door.
    function sideRow(i) {
      const [z, w, , , h] = profile[i];
      const outside = [2, 4].includes(i) ? .998 : [7, 9].includes(i) ? 1.009 : w - .004;
      return [belt[i], pt(w - .017, h - .095, z), pt(outside, .35, z),
        pt(outside, .188, z), pt(outside + .028, .156, z), pt(outside + .028, .106, z)];
    }
    const panels = profile.map((_, i) => sideRow(i));
    for (const i of [0, 1, 4, 5, 6, 9, 10]) {
      const a = panels[i], b = panels[i + 1];
      join(a, b, [flank, paint, flank, graphite, carbon]);
    }
    const onDoor = (i, y, u) => {
      const a = panels[i], b = panels[i + 1];
      const edge = row => {
        const j = row.findIndex((p, k) => k > 0 && p[1] <= y);
        return mix(row[j - 1], row[j], (row[j - 1][1] - y) / (row[j - 1][1] - row[j][1]));
      };
      const p = mix(edge(a), edge(b), u);
      p[0] += .012 * s;
      return p;
    };
    for (const i of [4, 5, 6]) {
      m.quad(onDoor(i, .23, 0), onDoor(i, .23, 1), onDoor(i, .278, 1), onDoor(i, .278, 0), carbon);
    }
    m.quad(onDoor(6, .23, .08), onDoor(6, .26, .96), onDoor(6, .63, .96), onDoor(6, .566, .56), black);
    m.quad(onDoor(6, .226, .045), onDoor(6, .224, .185), onDoor(6, .568, .665), onDoor(6, .567, .55), white);
    m.quad(onDoor(6, .223, .277), onDoor(6, .223, .328), onDoor(6, .528, .766), onDoor(6, .528, .718), white);
    m.tube(onDoor(6, .65, .22), onDoor(6, .65, .426), .016, recess, 5);
    m.tube(onDoor(4, .665, .4), onDoor(4, .19, .94), .007, recess, 4);
    // Racing number 27.
    const number = (x, y) => onDoor(5, .547 - y * .041, .62 - s * (x - 3.5) * .052);
    for (const [x, y, w, h] of [[0, 0, 3, 1], [2, 1, 1, 1], [0, 2, 3, 1],
      [0, 3, 1, 1], [0, 4, 3, 1], [4, 0, 3, 1], [6, 1, 1, 4]]) {
      m.quad(number(x, y), number(x + w, y), number(x + w, y + h), number(x, y + h), white);
    }
    // Low fastback canopy and tinted glass. The blue facets emulate sky reflections.
    const canopy = carCanopy[s < 0 ? 0 : 1];
    for (let i = 0; i < canopy.length - 1; i++) {
      const a = canopy[i], b = canopy[i + 1];
      const screen = i < 2 || i === 6 || i === 7;
      if (screen) m.tube(a.rim, b.rim, .017, carbon, 5);
      else {
        join(a.roof, b.roof, [paint, glint]);
        if (i >= 2 && i <= 5 && s === 1) stripes(a.roof[0], a.roof[1], b.roof[0], b.roof[1]);
      }
      if (i >= 1 && i <= 6) {
        // Leave an actual aperture between the rails, including under intact glass.
        m.quad(a.rim, b.rim, b.top, a.top, paint);
        m.quad(a.sill, b.sill, b.base, a.base, paint);
        m.tube(a.sill, b.sill, .012, black, 4);
        m.tube(b.top, a.top, .016, carbon, 4);
        if (i === 4) m.tube(a.sill, a.top, .034, black, 5);
      } else m.quad(a.rim, a.base, b.base, b.rim, paint);
    }
    for (const i of [2, 6, 8]) {
      const a = canopy[i].roof;
      m.tube(a[0], a[1], .013, black, 5);
      m.tube(a[1], a[2], .013, black, 5);
    }
    // Mirror pods.
    m.tube(pt(.76, .847, -.54), pt(.962, .881, -.617), .031, carbon, 6);
    m.box(s * .982, .902, -.61, .197, .078, .113, carbon, s * -.22);
    m.box(s * .982, .948, -.611, .191, .026, .107, paint, s * -.22);
    m.box(s * .982, .899, -.557, .164, .051, .017, alloy, s * -.22);

    // Nose, splitter, intake reliefs and badge.
    const nose = shell[0];
    const endFace = (row, z, bottom, color) => {
      const lo = row.map(p => [p[0], bottom, z]);
      join(row, lo, color);
    };
    endFace(nose, -2.193, .159, paint);
    const front = (x, y) => pt(x, y, -2.208);
    m.quad(front(0, .166), front(.56, .166), front(.411, .445), front(0, .445), black);
    m.quad(front(.6, .182), front(.841, .183), front(.828, .466), front(.535, .466), carbon);
    for (let i = 0; i < 3; i++) {
      m.box(.706 * s, .233 + i * .075, -2.219, .204 + .019 * i, .014, .047, graphite);
      m.box(.195 * s, .232 + i * .067, -2.214, .39, .008, .017, graphite);
    }
    m.quad(front(.153, .47), front(.507, .487), front(.44, .547), front(.125, .511), recess);
    m.tri(front(0, .476), front(.058, .545), front(0, .543), alloy);
    // Full-width dark lamp panel, with a continuous red blade and forked outer ends.
    const tail = shell[11];
    endFace(tail, 2.176, .159, flank);
    const rear = (x, y) => pt(x, y, 2.19);
    m.quad(rear(0, .604), rear(.859, .55), rear(.913, .729), rear(0, .769), black);
    m.tube(rear(0, .702), rear(.871, .669), .020, '#fe2438', 6);
    m.tube(rear(.443, .677), rear(.871, .661), .022, '#ff1831', 6);
    m.tube(rear(.443, .699), rear(.871, .684), .011, '#ffb3a0', 6);
    for (let j = 0; j < 3; j++) {
      const x = .58 + j * .116;
      m.tube(rear(x, .603), rear(x + .058, .682), .020, '#ff203b', 5);
    }
    m.quad(rear(0, .121), rear(.91, .164), rear(.831, .413), rear(0, .37), carbon);
    m.quad(rear(.489, .411), rear(.858, .444), rear(.858, .51), rear(.456, .481), recess);
    m.box(s * .759, .481, 2.199, .167, .024, .017, '#f7263a');
    for (const x of [.212, .397, .836]) {
      m.box(s * x, .192, 2.186, .022, .197, .24, black);
    }
    for (const x of [.562, .729]) {
      m.tube(pt(x, .28, 2.173), pt(x, .28, 2.272), .079, alloy, 10);
      m.tube(pt(x, .28, 2.27), pt(x, .28, 2.277), .061, black, 10);
    }
    // Raised rear aerofoil with profiled endplates and angled struts.
    m.tube(pt(.511, .861, 1.82), pt(.511, 1.023, 2.012), .037, carbon, 5);
    m.tube(pt(.511, .853, 2.044), pt(.511, 1.037, 2.012), .026, graphite, 4);
    m.quad(pt(.965, .992, 1.866), pt(.965, .982, 2.144),
      pt(.965, 1.121, 2.18), pt(.965, 1.07, 1.90), carbon);
    m.tube(pt(.965, 1.075, 1.90), pt(.965, 1.123, 2.18), .011, paint, 4);

    function wheel(z, x) {
      const slices = 18;
      const at = (angle, radius, depth) =>
        pt(x + depth, .351 + radius * Math.cos(angle), z + radius * Math.sin(angle));
      const cross = [[.35, -.24], [.35, -.034], [.323, -.008],
        [.264, 0], [.237, 0], [.223, -.03], [.001, -.03]];
      let last;
      for (let j = 0; j <= slices; j++) {
        const a = j * Math.PI * 2 / slices;
        const row = cross.map(([r, d]) => at(a, r, d));
        if (last) join(last, row, [rubber, black, rubber, alloy, carbon, graphite]);
        last = row;
      }
      m.box(s * (x - .019), .384, z - .155, .027, .182, .07, '#ec3628');
      for (let j = 0; j < 5; j++) {
        const angle = j * Math.PI * .4;
        for (const v of [-1, 1]) {
          const a = angle + v * .21;
          m.quad(at(angle - .4, .045, .012), at(angle + .4, .045, .012),
            at(a + .065, .253, .009), at(a - .065, .253, .009), carbon);
          m.quad(at(angle - .074, .075, .013), at(angle + .074, .075, .013),
            at(a + .021, .243, .012), at(a - .021, .243, .012), alloy);
        }
      }
      for (let k = 0; k < 8; k++) {
        const a = Math.PI * k / 4, b = Math.PI * (k + 1) / 4;
        m.quad(at(a, .066, .018), at(b, .066, .018), at(b, .036, .018), at(a, .036, .018), black);
        m.tri(at(a, .036, .018), at(b, .036, .018), pt(x + .022, .351, z), paint);
      }
    }
  }
  m.box(0, .136, -2.16, 1.796, .061, .201, carbon);
  m.box(0, .122, -2.254, 1.664, .011, .019, glint);
  m.box(0, 1.046, 2.016, 1.956, .034, .226, carbon);
  m.box(0, 1.071, 2.117, 1.953, .025, .035, graphite);
  m.box(0, .496, 2.202, .413, .153, .025, black);
  m.box(0, .496, 2.223, .37, .115, .021, white);
  const plate = (x, y) => [(x - 9) * .017, .538 - y * .017, 2.237];
  for (const [x, y, w, h] of [
    [0, 0, 3, 1], [0, 4, 3, 1], [1, 2, 1, 1], [2, 1, 1, 1], [0, 3, 1, 1],
    [4, 0, 1, 5], [5, 0, 2, 1], [6, 1, 1, 1], [5, 2, 2, 1], [5, 3, 1, 1], [6, 4, 1, 1],
    [8, 2, 2, 1], [11, 0, 3, 1], [13, 1, 1, 1], [11, 2, 3, 1], [11, 3, 1, 1],
    [11, 4, 3, 1], [15, 0, 3, 1], [17, 1, 1, 4]
  ]) {
    m.quad(plate(x, y), plate(x + w, y), plate(x + w, y + h), plate(x, y + h), carbon);
  }
  m.panes = carPanes.map(faces => faces.map(face => {
    const index = m.data.length / 30;
    m.tri(...face);
    return index;
  }));
}

// Section selectors run from -X to +X on the screens, nose to tail on the sides.
function glassOrigin(pane, section) {
  const x = [-.335, .04, .335][section];
  if (pane === 0) return [x, section === 1 ? 1.064 : 1.053, -.565];
  if (pane === 1) return [x, section === 1 ? 1.06 : 1.048, 1.176];
  return [(pane === 2 ? -1 : 1) * [.715, .725, .712][section], 1.02, [-.256, .097, .676][section]];
}

// Build once per break pattern. Work in metres on the projected pane, then
// clip every chip and fissure against the original triangles before lifting it
// back to the canopy. This keeps the web seated across creases and off trim.
function buildDamageGlass(m, pane, stage, origin) {
  let seed = 2371 + pane * 953 + origin * 5119;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const side = pane === 2 ? -1 : 1;
  const project = ([x, y, z]) => pane >= 2 ? [z, y] : [x, z * (pane === 0 ? 1.2 : -1.06)];
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const area = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const facets = carPanes[pane].map(([a, b, c]) => {
    const uv = [project(a), project(b), project(c)], d = area(...uv);
    const surface = (p, lift) => {
      const u = area(uv[1], uv[2], p) / d, v = area(uv[2], uv[0], p) / d;
      const q = a.map((x, i) => x * u + b[i] * v + c[i] * (1 - u - v));
      if (pane < 2) q[1] += lift;
      else q[0] += side * lift;
      return q;
    };
    return {uv, surface, sign: Math.sign(d)};
  });
  function patch(points, color, lift) {
    for (const {uv, surface, sign} of facets) {
      let poly = points;
      for (let i = 0; i < 3 && poly.length; i++) {
        const a = uv[i], b = uv[(i + 1) % 3], clipped = [];
        let prev = poly[poly.length - 1], h = sign * area(a, b, prev);
        for (const p of poly) {
          const k = sign * area(a, b, p);
          if ((h < 0) !== (k < 0)) clipped.push(mix(prev, p, h / (h - k)));
          if (k >= 0) clipped.push(p);
          prev = p;
          h = k;
        }
        poly = clipped;
      }
      for (let i = 2; i < poly.length; i++) {
        if (Math.abs(area(poly[0], poly[i - 1], poly[i])) < 1e-8) continue;
        m.tri(surface(poly[0], lift), surface(poly[i - 1], lift), surface(poly[i], lift), color);
      }
    }
  }
  const ice = '#d8f7ff', frost = '#84cde4', glint = '#f7ffff';
  function crack(a, b, width, color, taper = .68) {
    const dx = b[0] - a[0], dy = b[1] - a[1], r = .5 * width / Math.hypot(dx, dy);
    const edge = (p, w) => [p[0] - dy * r * w, p[1] + dx * r * w];
    const corners = [edge(a, -1), edge(a, 1)];
    if (taper) corners.push(edge(b, taper), edge(b, -taper));
    else corners.push(b);
    patch(corners, color, .0035);
  }

  if (stage === 3 && pane !== 0) {
    // Tempered glass sheds its centre. Build the window reveal and dark cabin
    // below the tooth line. Matte surfaces inside mustn't reflect the sky.
    const rear = pane === 1, [left, right] = carCanopy, rows = carCanopy[pane - 2];
    const rim = rear ? [
      ...left[6].roof.slice(1).reverse(), ...right[6].roof, right[7].rim,
      ...right[8].roof.slice(1).reverse(), ...left[8].roof, left[7].rim
    ] : [...rows.slice(1, 8).map(r => r.sill), ...rows.slice(2, 7).reverse().map(r => r.top)];
    const recess = ([x, y, z]) => rear ? [x, .84, z] : [side * .52, y, z];
    const old = m.kind;
    m.kind = 4;
    for (const [a, b, c] of carPanes[pane]) m.tri(recess(a), recess(b), recess(c), '#090e19');
    for (const [i, a] of rim.entries()) {
      const b = rim[(i + 1) % rim.length];
      m.quad(a, b, recess(b), recess(a), i % 2 ? '#17212d' : '#1b2735');
    }
    // Sculpted bucket seats with shoulder bolsters and harness straps.
    if (rear) {
      m.quad([-.58, .87, 1.194], [.58, .87, 1.194], [.58, .87, 1.241], [-.58, .87, 1.241], '#354354');
      m.quad([-.58, .87, 1.241], [.58, .87, 1.241], [.58, .84, 1.241], [-.58, .84, 1.241], '#1d2634');
      for (const seat of [-.32, .32]) {
        const at = (u, y, d = 0) => [seat + u, y, .88 + d];
        m.quad(at(-.14, .84), at(.14, .84), at(.109, 1.01), at(-.109, 1.01), '#242e40');
        m.quad(at(-.109, 1.01), at(.109, 1.01), at(.083, 1.125), at(-.083, 1.125), '#303d50');
        m.quad(at(-.083, 1.125), at(.083, 1.125), at(.077, 1.14), at(-.077, 1.14), '#556778');
        for (const s of [-1, 1]) {
          m.quad(at(.14 * s, .84), at(.193 * s, .84, -.045),
            at(.165 * s, .98, -.04), at(.109 * s, 1.01), '#192432');
          m.quad(at(.014 * s, .945, .005), at(.087 * s, .945, .005),
            at(.081 * s, .987, .005), at(.014 * s, .987, .005), '#090e19');
          m.quad(at(.024 * s, .965, .006), at(.07 * s, .965, .006),
            at(.09 * s, .87, .34), at(.048 * s, .87, .34), '#843444');
        }
      }
    } else {
      const at = (z, y, d = 0) => [side * (.56 + d), y, z];
      m.quad(at(.13, .84), at(.49, .84), at(.53, 1.01), at(.24, .98), '#242e40');
      m.quad(at(.24, .98), at(.53, 1.01), at(.53, 1.135), at(.395, 1.135), '#303d50');
      m.quad(at(.24, .98), at(.36, 1.1), at(.39, 1.1, .016), at(.31, .975, .025), '#46586b');
      m.quad(at(.14, .84, .035), at(.2, .84, .035), at(.38, 1.012, .035), at(.338, 1.02, .035), '#843444');
      m.quad(at(-.465, .84), at(-.2, .84), at(-.25, .917), at(-.419, .93), '#253144');
    }
    m.kind = old;
    const center = rear ? [0, -1.23] : [.24, 1.01];
    for (const [i, point] of rim.entries()) {
      const a = project(point), b = project(rim[(i + 1) % rim.length]);
      const size = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const count = Math.ceil(size / .09), inward = Math.sign(area(a, b, center)) / size;
      let prev = a, foot = a;
      for (let j = 1; j <= count; j++) {
        const base = mix(a, b, j / count);
        const depth = .014 + random() ** 2 * (rear ? .14 : .087);
        const tip = mix(mix(foot, base, random()), center, .6 * depth);
        tip[0] += (a[1] - b[1]) * inward * depth;
        tip[1] += (b[0] - a[0]) * inward * depth;
        patch([foot, base, tip], '#27455e', 0);
        if (j > 1) patch([foot, tip, prev], random() < .3 ? '#659ab8' : '#416a85', 0);
        crack(prev, tip, .009 + .011 * random(), j % 3 ? ice : frost);
        foot = base;
        prev = tip;
      }
      crack(prev, b, .009, frost);
    }
    return;
  }

  // The laminated windscreen stays in its frame. Reuse the same knots as
  // damage grows, extending existing rays and opening secondary fractures.
  for (const face of carPanes[pane]) m.tri(...face);
  if (!stage) return;
  function star(center, count, scale, level, maxSteps) {
    const rays = [];
    for (let i = 0; i < count; i++) {
      const angle = (i + .54 * random()) * 2 * Math.PI / count;
      rays.push([.028, .067, .135, .232, .363, .54, .79, 1.14].map(radius => {
        const t = angle + .25 * (random() - .5), r = radius * scale * (.82 + .36 * random());
        return [center[0] + r * Math.cos(t), center[1] + r * Math.sin(t)];
      }));
    }
    // Stop at the first crossing of the frame. Don't start a link between two
    // out-of-bounds points or it could leave a detached stroke at the edge.
    const inside = p => facets.some(({uv, sign}) =>
      uv.every((a, i) => area(a, uv[(i + 1) % 3], p) * sign >= 0));
    const lengths = rays.map((ray, i) => {
      const end = ray.findIndex(p => !inside(p));
      const limit = level === 1 ? [3, 2, 4, 1][i % 4] : level === 2 ? 5 + i % 4 : ray.length;
      return Math.min(maxSteps, limit, end < 0 ? ray.length : end + 1);
    });
    for (const [i, ray] of rays.entries()) {
      const neighbor = (i + 1) % count, next = rays[neighbor], length = lengths[i];
      patch([center, ray[0], next[0]], [glint, '#547c99', frost, ice][i % 4], .005);
      for (let j = 1; j < ray.length; j++) {
        const a = ray[j - 1], b = ray[j], split = random(), link = random(), shift = random();
        if (j >= length) continue;
        if (j === 1 || (level >= 2 && shift < level * .14))
          patch([a, b, next[j - 1]], j === 1 ? '#80b1c8' : '#4b738f', .0015);
        crack(a, b, (.015 - j * .001) * scale, (i + j) % 3 ? ice : glint, j === length - 1 ? 0 : .76);
        if (j < lengths[neighbor] && (inside(b) || inside(next[j])) &&
            link < (level === 1 ? .24 : level === 2 ? .54 : .85))
          crack(b, next[j], .008 * scale, j % 2 ? frost : ice);
        if (j > 1 && split < .32) {
          const fork = mix(b, next[j], .23 + .32 * shift);
          crack(a, fork, .007 * scale, frost, 0);
        }
      }
    }
  }
  star(project(glassOrigin(pane, origin)), 13, 1, stage, 8);
  if (stage === 3) {
    const extra = project(glassOrigin(0, origin === 0 ? 2 : 0));
    extra[1] -= .17;
    star(extra, 7, .66, 2, 5);
  }
}
