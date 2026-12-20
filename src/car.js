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

function buildCar(m, paint, model = "zr27") {
  model=carId(model);
  if(model!=="zr27")return buildProductionCar(m,paint,model);
  m.model=model;
  m.wheels = [];
  // The two renderers share these material IDs. Both spinning parts and the
  // stationary calipers belong to the rigid wheel sets for collision damage.
  const originalKind = m.kind;
  const lacquer = 3, tire = 13, metal = 14, caliper = 15, composite = 16;
  const glass = 17, tailLamp = 18, headLamp = 19, chrome = 20;
  const carbon = '#141923', black = '#090d16', rubber = '#181c24';
  const graphite = '#303948', alloy = '#a5b1bf', white = '#f7f4e8';
  const shade = (factor, tint = 0) => {
    const rgb = [1, 3, 5].map(i => parseInt(paint.slice(i, i + 2), 16));
    return '#' + rgb.map(v => Math.min(255, Math.round(v * factor + tint))
      .toString(16).padStart(2, '0')).join('');
  };
  const flank = shade(.93), recess = shade(.59), glint = shade(.98, 10);
  const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
  const join = (a, b, color) => {
    for (let i = 1; i < a.length; i++)
      m.quad(a[i - 1], a[i], b[i], b[i - 1], Array.isArray(color) ? color[i - 1] : color);
  };
  // Smooth reflections across the long panels without increasing the triangle
  // count. A separate grid on either side of a crease leaves the edge crisp.
  function skin(rows, colors) {
    const tangent = (a, p, b) => unit(add(a ? unit(sub(p, a)) : [0, 0, 0],
      b ? unit(sub(b, p)) : [0, 0, 0]));
    const normals = rows.map((row, i) => row.map((p, j) =>
      unit(cross(tangent(row[j - 1], p, row[j + 1]),
        tangent(rows[i - 1]?.[j], p, rows[i + 1]?.[j])))));
    for (let i = 1; i < rows.length; i++) {
      let k = m.data.length;
      join(rows[i - 1], rows[i], colors);
      const a = normals[i - 1], b = normals[i];
      for (let j = 1; j < a.length; j++) {
        for (const n of [a[j - 1], a[j], b[j], b[j], b[j - 1], a[j - 1]]) {
          for (let t = 0; t < 3; t++) m.data[k + 3 + t] = n[t];
          k += 10;
        }
      }
    }
  }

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
  m.kind = composite;
  m.box(0, .197, 0, 1.51, .139, 4.13, black);
  for (const s of [-1, 1]) {
    const pt = (x, y, z) => [s * x, y, z];
    const shell = profile.map(([z, w, h, f, edge]) => [
      pt(0, h, z), pt(.54 * w, h - .011, z), pt(.762 * w, .62 * f + .38 * h, z),
      pt(.914 * w, f, z), pt(.968 * w, .71 * f + .29 * edge, z), pt(w, edge, z)
    ]);
    const belt = shell.map(r => r[5]);
    m.kind = lacquer;
    skin(shell, [paint, flank, paint, glint, flank]);
    if (s === 1) {
      for (let i = 0; i < shell.length - 1; i++) {
        const a = shell[i], b = shell[i + 1];
        if (i < 4 || i >= 9) stripes(a[0], a[1], b[0], b[1]);
      }
    }

    // Inset hood vents and angled vanes following the rise of the bonnet.
    for (let i = 2; i <= 3; i++) {
      const hood = (u, v, height) => {
        const section = row => mix(row[0], row[1], u);
        return add(mix(section(shell[i]), section(shell[i + 1]), v), [0, height, 0]);
      };
      const v = i === 2 ? .31 : 0, end = i === 2 ? 1 : .61;
      m.kind = composite;
      m.quad(hood(.46, v, .004), hood(.85, v, .004),
        hood(.85, end, .004), hood(.46, end, .004), black);
      for (const f of [.14, .45, .76]) {
        const z = v + (end - v) * f;
        const vane = u => [hood(u, z, .005), hood(u, z + .085, .015), hood(u, z + .097, .015)];
        join(vane(.472), vane(.839), [carbon, '#61707c']);
      }
    }

    // The lens wraps over the hood edge. The lower half houses a pair of
    // projector optics. The upper running light follows the wheel arch.
    const brow = i => shell[i].slice(1, 5).map(p => add(p, pt(.004, .007, -.005)));
    const frontEdge = brow(0), crease = brow(1);
    const bottom = [pt(.511, .515, -2.22), pt(.666, .526, -2.218),
      pt(.789, .545, -2.216), pt(.841, .551, -2.211)];
    const swept = crease.map((p, j) => mix(p, brow(2)[j], [.041, .18, .43, .65][j]));
    m.kind = composite;
    join(bottom, frontEdge, black);
    join(frontEdge, crease, ['#101c2b', '#1e3043', carbon]);
    join(crease, swept, [carbon, '#1a2738', carbon]);
    const light = (row, height) => row.map(p => add(p, [0, height, -.005]));
    m.kind = chrome;
    join(bottom, light(bottom, .009), graphite);
    join(crease, light(crease, .009), '#7793a8');
    m.kind = headLamp;
    join(light(frontEdge, -.001), light(frontEdge, .012), '#dcfaff');
    join(light(bottom, .009), light(bottom, .018), '#97dfff');
    m.quad(light(frontEdge, .012)[3], light(crease, .012)[3],
      light(crease, .012)[2], light(frontEdge, .012)[2], '#c1ecff');
    m.tri(light(crease, .012)[2], light(crease, .012)[3], light(swept, .01)[3], '#d9faff');
    for (const [x, y, r] of [[.592, .569, .034], [.712, .58, .032]]) {
      const lens = (j, radius, depth) => pt(x + radius * Math.cos(j * Math.PI / 4),
        y + .89 * radius * Math.sin(j * Math.PI / 4), -2.224 - depth);
      for (let j = 0; j < 8; j++) {
        const a = lens(j, r * .71, .008), b = lens(j + 1, r * .71, .008);
        m.kind = chrome;
        m.quad(lens(j, r, 0), lens(j + 1, r, 0), b, a, j < 4 ? '#6b8294' : alloy);
        m.kind = headLamp;
        m.tri(a, b, lens(0, 0, .012), j < 4 ? '#e9fcff' : '#80d1ff');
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
      m.kind = lacquer;
      join(outer, arch, paint);
      m.kind = composite;
      join(arch, liner, black);
      m.kind = lacquer;
      const trim = arch.map(p => [p[0] + .003 * s, p[1], p[2]]);
      join(trim, trim.map((p, k) => [
        p[0], p[1] + .017 * Math.sin(k * Math.PI / 12), p[2] - .017 * Math.cos(k * Math.PI / 12)
      ]), recess);
      m.kind = composite;
      for (const k of [0, 12]) {
        const a = arch[k], b = liner[k];
        m.quad(a, b, [b[0], .158, b[2]], [a[0], .158, a[2]], black);
      }
      const first = m.data.length / 30;
      wheel(z, i === 3 ? .999 : 1.010);
      for (let t = first; t < m.data.length / 30; t++) m.wheels.push(t);
    }
    // Bring the lower sidewall out to the wheel arches.
    function sideRow(i) {
      const [z, w, , , h] = profile[i];
      const outside = [2, 4].includes(i) ? .998 : [7, 9].includes(i) ? 1.009 : w - .004;
      return [belt[i], pt(w - .017, h - .095, z), pt(outside, .35, z),
        pt(outside, .188, z), pt(outside + .028, .156, z), pt(outside + .028, .106, z)];
    }
    const panels = profile.map((_, i) => sideRow(i));
    for (const [start, end] of [[0, 2], [4, 7], [9, 11]]) {
      m.kind = lacquer;
      skin(panels.slice(start, end + 1).map(row => row.slice(0, 4)), [flank, paint, flank]);
      m.kind = composite;
      for (let i = start; i < end; i++)
        join(panels[i].slice(3), panels[i + 1].slice(3), [graphite, carbon]);
    }
    const onDoor = (i, y, u, offset = .012) => {
      const edge = row => {
        const j = row.findIndex((p, k) => k > 0 && p[1] <= y);
        return mix(row[j - 1], row[j], (row[j - 1][1] - y) / (row[j - 1][1] - row[j][1]));
      };
      return add(mix(edge(panels[i]), edge(panels[i + 1]), u), pt(offset, 0, 0));
    };
    // Sill blade and rear quarter intake, rising out of the rocker panel.
    for (const i of [4, 5, 6]) {
      const sill = u => [onDoor(i, .151, u), onDoor(i, .176, u, .028),
        onDoor(i, .185, u, .028), onDoor(i, .241, u, .007)];
      join(sill(0), sill(1), [black, '#6b7582', carbon]);
    }
    const scoop = (u, y, offset) => onDoor(6, y, u, offset);
    const mouth = [scoop(.32, .243), scoop(.61, .574), scoop(.951, .633), scoop(.956, .249)];
    const throat = [scoop(.432, .268, .025), scoop(.657, .549, .04),
      scoop(.884, .584, .022), scoop(.886, .268, .023)];
    m.kind = lacquer;
    join(mouth, throat, [glint, recess, flank]);
    m.kind = composite;
    m.quad(...throat, black);
    for (let i = 0; i < 4; i++) {
      const t = .15 + i * .221;
      const louver = v => add(mix(mix(throat[0], throat[1], v), mix(throat[3], throat[2], v), .03),
        pt(.005, 0, 0));
      m.quad(louver(t), scoop(.881, .27 + .31 * t, .033),
        scoop(.881, .279 + .31 * t, .034), louver(t + .037), graphite);
    }
    m.kind = lacquer;
    for (const [start, end, w] of [[.037, .453, .084], [.165, .581, .022]]) {
      m.quad(scoop(start, .223), scoop(start + w, .223),
        scoop(end + w, .564), scoop(end, .564), white);
    }
    // Shut lines and a flush lever in a recessed pocket.
    m.kind = composite;
    for (const [i, a, b] of [[4, .45, .93], [6, .48, .06]]) {
      const gap = u => [onDoor(i, .678, a + u), onDoor(i, .368, (a + b) * .5 + u),
        onDoor(i, .243, b + u)];
      join(gap(0), gap(.008 / (profile[i + 1][0] - profile[i][0])), '#372428');
    }
    m.quad(scoop(.207, .625), scoop(.424, .625), scoop(.452, .657), scoop(.24, .659), recess);
    m.kind = chrome;
    m.quad(scoop(.233, .636, .016), scoop(.417, .637, .016),
      scoop(.436, .652, .016), scoop(.253, .653, .016), '#717983');

    // Slanted cut-vinyl racing number. The long strokes follow the door.
    m.kind = lacquer;
    const number = (x, y) => onDoor(5, .568 - .043 * y, .62 - s * (x - 3.5 - .19 * (y - 2.5)) * .054);
    const stroke = (x1, y1, x2, y2, x3, y3, x4, y4) =>
      m.quad(number(x1, y1), number(x2, y2), number(x3, y3), number(x4, y4), white);
    stroke(.38, 0, 2.64, 0, 2.23, .91, .12, .91);
    stroke(2.64, 0, 3.14, .54, 3.14, 2.19, 2.23, .91);
    m.tri(number(2.23, .91), number(3.14, 2.19), number(2.23, 1.62), white);
    stroke(2.23, 1.62, 3.14, 2.19, .95, 3.47, .05, 2.95);
    stroke(.05, 2.95, .95, 3.47, .95, 4.08, .05, 5);
    stroke(.05, 5, .95, 4.08, 3.14, 4.08, 2.91, 5);
    stroke(3.94, 0, 7.05, 0, 7.05, .91, 3.94, .91);
    stroke(5.99, .91, 7.05, .91, 5.52, 5, 4.47, 5);

    // Leave an aperture between the rails, including under intact glass.
    const canopy = carCanopy[s < 0 ? 0 : 1];
    const trim = (p, edge) => [
      add(p, pt(0, -.013 * edge, 0)), add(p, pt(.014, -.008 * edge, 0)),
      add(p, pt(.013, 0, 0)), add(p, pt(.005, .012 * edge, 0))];
    for (let i = 0; i < canopy.length - 1; i++) {
      const a = canopy[i], b = canopy[i + 1];
      const screen = i < 2 || i === 6 || i === 7;
      if (screen) {
        m.kind = composite;
        m.tube(a.rim, b.rim, .017, carbon, 4);
      } else {
        m.kind = lacquer;
        join(a.roof, b.roof, [paint, glint]);
        if (i >= 2 && i <= 5 && s === 1) stripes(a.roof[0], a.roof[1], b.roof[0], b.roof[1]);
      }
      m.kind = lacquer;
      if (i >= 1 && i <= 6) {
        m.quad(a.rim, b.rim, b.top, a.top, paint);
        m.quad(a.sill, b.sill, b.base, a.base, paint);
        m.kind = composite;
        join(trim(a.sill, 1), trim(b.sill, 1), [carbon, '#8794a0', black]);
        join(trim(a.top, -1), trim(b.top, -1), [carbon, '#475465', black]);
        if (i === 4) m.tube(a.sill, a.top, .026, black, 4);
      } else m.quad(a.rim, a.base, b.base, b.rim, paint);
    }
    m.kind = composite;
    for (const i of [2, 6, 8]) {
      const a = canopy[i].roof;
      const gasket = p => [add(p, [0, -.007, -.016]), add(p, [0, .013, -.008]),
        add(p, [0, .012, .008]), add(p, [0, -.007, .016])];
      join(gasket(a[0]), gasket(a[1]), [black, carbon, black]);
      join(gasket(a[1]), gasket(a[2]), [black, carbon, black]);
    }

    // Teardrop mirror with a painted cap, lower shell and recessed lens.
    m.tube(pt(.76, .847, -.54), pt(.972, .881, -.615), .027, carbon, 5);
    const mirror = (u, v, z) => pt(.989 + u, .911 + v, -.555 + z + .28 * u);
    for (let j = 0; j < 10; j++) {
      const ring = k => {
        const a = k * Math.PI / 5, u = Math.cos(a), v = Math.sin(a);
        return [mirror(.089 * u, .043 * v, -.003), mirror(.106 * u, .058 * v, 0),
          mirror(.112 * u, .063 * v, -.053), mirror(.089 * u, .042 * v, -.107)];
      };
      const a = ring(j), b = ring(j + 1);
      m.kind = chrome;
      m.tri(a[0], b[0], mirror(0, 0, -.002), '#7493a6');
      m.kind = composite;
      m.quad(a[0], a[1], b[1], b[0], black);
      if (j < 5) m.kind = lacquer;
      const coat = j < 5 ? paint : carbon;
      join(a.slice(1), b.slice(1), coat);
      m.tri(a[3], b[3], mirror(-.02, 0, -.126), coat);
    }

    // Recessed radiator and side ducts. The lips are raised ahead of the
    // grille face, leaving a shadow along the intake in a low camera view.
    const endFace = (row, z, bottom, color) => join(row, row.map(p => [p[0], bottom, z]), color);
    m.kind = lacquer;
    endFace(shell[0], -2.193, .159, paint);
    const front = (x, y, depth = 0) => pt(x, y, -2.205 - depth);
    const center = [front(0, .171), front(.53, .171), front(.421, .431), front(0, .448)];
    const lip = [front(0, .152, .047), front(.574, .163, .043),
      front(.452, .461, .028), front(0, .478, .03)];
    const duct = [front(.612, .197), front(.826, .211), front(.821, .468), front(.531, .451)];
    const surround = [front(.581, .17, .042), front(.859, .189, .019),
      front(.85, .491, .014), front(.488, .478, .029)];
    m.kind = composite;
    m.quad(...center, black);
    m.quad(...duct, black);
    join(center, lip, [graphite, carbon, '#202733']);
    join(duct, surround, [graphite, '#1a2532', carbon]);
    m.quad(duct[3], duct[0], surround[0], surround[3], graphite);
    for (let i = 0; i < 8; i++) {
      const y = .196 + .031 * i;
      const slat = x => [front(x, y, .006), front(x, y + .007, .009)];
      join(slat(0), slat(.518 - .013 * i), '#344153');
    }
    for (let i = 0; i < 3; i++) {
      const y = .244 + .077 * i;
      const vane = x => [front(x, y - .013, .02), front(x, y, .042), front(x, y + .014, .008)];
      join(vane(.598 - .025 * i), vane(.833), [carbon, '#697889']);
    }
    // Floating outer air curtain and a paint-matched lip.
    m.kind = lacquer;
    m.quad(surround[0], surround[3], lip[2], lip[1], paint);
    m.quad(surround[1], surround[2], front(.865, .503), front(.874, .167), flank);
    m.quad(surround[3], surround[2], front(.857, .509), front(.49, .504), glint);
    m.kind = composite;
    const fin = (z, x, y) => pt(x, y, z);
    m.tri(fin(-2.202, .858, .212), fin(-2.119, .974, .224),
      fin(-1.956, .961, .329), carbon);
    m.quad(front(0, .488), front(.416, .481), front(.326, .52), front(0, .534), recess);
    m.kind = chrome;
    m.tri(front(0, .495, .009), front(.054, .54, .011), front(0, .545, .018), alloy);
    m.tri(front(0, .51, .014), front(.034, .537, .016), front(0, .54, .021), black);

    // Smoked rear light panel. The continuous blade follows the existing
    // brake flare from (0, .702) to (.87, .67) on each end of the car.
    m.kind = lacquer;
    endFace(shell[11], 2.176, .159, flank);
    const rear = (x, y, depth = 0) => pt(x, y, 2.19 + depth);
    const lamp = [rear(0, .611), rear(.866, .552), rear(.915, .734), rear(0, .777)];
    const bezel = [rear(0, .594, .008), rear(.882, .536, .007),
      rear(.931, .746, .006), rear(0, .799, .018)];
    m.kind = composite;
    m.quad(...lamp, black);
    join(lamp, bezel, ['#3d4756', carbon, graphite]);
    m.kind = lacquer;
    m.quad(bezel[2], bezel[3], rear(0, .821, .013), rear(.914, .763), glint);
    m.kind = tailLamp;
    const blade = (x, y) => [rear(x, y - .021, .006), rear(x, y - .009, .017),
      rear(x, y + .006, .021), rear(x, y + .011, .017), rear(x, y + .02, .007)];
    join(blade(0, .702), blade(.875, .67), ['#90121e', '#ff1630', '#ff8e74', '#dc102b']);
    const lens = (x, y) => [rear(x, y - .024, .004), rear(x, y, .012),
      rear(x, y + .012, .009)];
    join(lens(.416, .656), lens(.887, .639), ['#67101f', '#e0112c']);
    for (let j = 0; j < 5; j++) {
      const x = .455 + .086 * j;
      const fin = (u, v) => rear(x + .059 * v + u, .618 - .009 * j + .052 * v, .016);
      m.quad(fin(0, 0), fin(.035, 0), fin(.035, 1), fin(0, 1), '#ff1630');
      m.quad(fin(.035, 0), fin(.044, 0), fin(.044, 1), fin(.035, 1), '#ff816f');
    }
    m.kind = chrome;
    m.quad(rear(.617, .713, .004), rear(.871, .703, .004),
      rear(.887, .716, .006), rear(.71, .723, .006), '#57606e');

    // Stepped bumper, reflectors, deep finned diffuser and integrated tips.
    m.kind = lacquer;
    m.quad(rear(.24, .405), rear(.91, .432), rear(.876, .517, .019),
      rear(.356, .469, .025), recess);
    m.quad(rear(.356, .469, .025), rear(.876, .517, .019),
      rear(.871, .526, .012), rear(.299, .481, .013), glint);
    m.kind = composite;
    m.quad(rear(.585, .445, .012), rear(.855, .451, .015),
      rear(.854, .491, .024), rear(.545, .462, .022), carbon);
    m.kind = tailLamp;
    m.quad(rear(.632, .456, .021), rear(.841, .459, .021),
      rear(.841, .48, .025), rear(.607, .464, .025), '#d0232f');
    m.kind = composite;
    const pan = [rear(0, .352), rear(.374, .361), rear(.468, .423),
      rear(.817, .425), rear(.889, .372), rear(.931, .174)];
    const ridge = pan.map(([x, y, z]) => [x, y + .014, z + .024]);
    join(pan, ridge, graphite);
    join(pan, pan.map(([x, , z]) => [x, .139, z]), black);
    const ramp = x => [rear(x, .154), rear(x, .202, .048), rear(x, .22, .092)];
    join(ramp(0), ramp(.432), [carbon, graphite]);
    for (const x of [.116, .245, .417, .861]) {
      const strip = u => [rear(u, .302, .002), rear(u, .236, .099),
        rear(u, .101, .072), rear(u, .115, -.128)];
      const a = strip(x - .009), b = strip(x + .009);
      join(a, b, [graphite, '#111923', black]);
      m.quad(...a, carbon);
      m.quad(...b, carbon);
    }
    for (const x of [.562, .729]) {
      const ring = j => {
        const a = j * Math.PI / 6;
        const tip = (r, d) => rear(x + r * Math.cos(a), .28 + r * Math.sin(a), d);
        return [tip(.077, -.009), tip(.079, .079), tip(.073, .088), tip(.063, .088), tip(.059, .014)];
      };
      for (let i = 0; i < 12; i++) {
        const a = ring(i), b = ring(i + 1);
        m.kind = chrome;
        join(a, b, ['#7e8a9a', '#cae4f2', '#91a1ac', '#2a2930']);
        m.kind = composite;
        m.tri(a[4], b[4], rear(x, .28, .014), '#05080b');
      }
    }
    // Swaged wing pylons and endplates. The roots and tips follow the
    // bending field used by the collision model.
    const pylon = x => [pt(x, .852, 1.82), pt(x, 1.034, 1.997),
      pt(x, 1.034, 2.055), pt(x, .86, 2.044)];
    join(pylon(.495), pylon(.527), [carbon, black, graphite]);
    m.quad(...pylon(.495), carbon);
    m.quad(...pylon(.527), carbon);
    const plate = x => [pt(x, .995, 1.864), pt(x, .976, 2.143),
      pt(x, 1.121, 2.171), pt(x, 1.071, 1.934)];
    join(plate(.963), plate(.978), [black, graphite, paint]);
    m.quad(...plate(.963), carbon);
    m.quad(...plate(.978), carbon);
    m.kind = lacquer;
    m.quad(pt(.98, 1.051, 1.918), pt(.98, 1.093, 2.16),
      pt(.98, 1.118, 2.168), pt(.98, 1.07, 1.934), paint);

    function wheel(z, x) {
      const slices = 24, step = Math.PI * 2 / slices;
      const at = (angle, radius, depth) =>
        pt(x + depth, .351 + radius * Math.cos(angle), z + radius * Math.sin(angle));
      const hub = depth => pt(x + depth, .351, z);
      // One continuous tread, radius shoulder, proud sidewall and bead.
      // Tilt the shoulder normals into the adjacent arcs for a rounded profile.
      for (let j = 0; j < slices; j++) {
        const a = j * step, b = a + step;
        m.kind = tire;
        const tread = angle => [at(angle, .35, -.24), at(angle, .35, -.036),
          at(angle, .34, -.013), at(angle, .305, .001), at(angle, .264, -.003)];
        const ta = tread(a), tb = tread(b);
        let k = m.data.length;
        join(ta, tb, [rubber, '#1c2028', '#20232a', '#191c23']);
        const tilt = [0, .12, .75, 1.43, 1.7];
        for (let i = 1; i < tilt.length; i++) {
          for (const [t, r] of [[a, i - 1], [a, i], [b, i], [b, i], [b, i - 1], [a, i - 1]]) {
            m.data[k + 3] = s * Math.sin(tilt[r]);
            m.data[k + 4] = Math.cos(tilt[r]) * Math.cos(t);
            m.data[k + 5] = Math.cos(tilt[r]) * Math.sin(t);
            k += 10;
          }
        }
        m.tri(ta[0], tb[0], hub(-.24), black);
        if (j % 6 < 3) {
          const arc = t => [at(t, .286, .002), at(t + .016, .293, .002)];
          join(arc(a), arc(b - .04), '#373d44');
        }
        // Turned rim, deep barrel, shadow gap and the brake rotor.
        m.kind = metal;
        const barrel = t => [at(t, .265, -.003), at(t, .249, .003),
          at(t, .238, -.006), at(t, .234, -.087), at(t, .202, -.067), at(t, .093, -.067)];
        const ra = barrel(a), rb = barrel(b);
        join(ra, rb, ['#bcc6d0', '#465060', '#222934', black, '#686e78']);
        m.tri(ra[5], rb[5], hub(-.049), graphite);
      }

      // Concave split spokes with a polished bevel on each arm. The black
      // return is deep enough to read as a forging in a three-quarter view.
      const bolt = hub(.017);
      for (let j = 0; j < 5; j++) {
        const t = j * Math.PI * .4;
        for (const v of [-1, 1]) {
          const edge = (a, width, r, depth) => [
            at(a - width, r, depth - .021), at(a - width, r, depth),
            at(a + width * .45, r, depth + .003), at(a + width, r, depth - .003),
            at(a + width, r, depth - .021)];
          const foot = edge(t + v * .18, .18, .054, -.004);
          const fork = edge(t + v * .14, .103, .12, .009);
          const tip = edge(t + v * .235, .061, .25, .004);
          const finish = ['#202935', '#626f80', '#dae2e8', '#202935'];
          join(foot, fork, finish);
          join(fork, tip, finish);
        }
        for (const a of [t, t + Math.PI * .2]) {
          const cap = b => [at(b, .071, -.012), at(b, .06, .012), at(b, .036, .012)];
          const p = cap(a), q = cap(a + Math.PI * .2);
          join(p, q, ['#566575', carbon]);
          m.tri(p[2], q[2], bolt, paint);
        }
        m.quad(at(t - .11, .046, .014), at(t + .11, .046, .014),
          at(t + .09, .057, .014), at(t - .09, .057, .014), alloy);
      }
      // Monobloc caliper stays behind the spokes as the wheel turns.
      m.kind = caliper;
      for (let j = -2; j < 2; j++) {
        const brake = k => {
          const a = k * .265 + Math.PI * (z > 0 ? -.5 : .5);
          const cut = Math.abs(k) === 2 ? .017 : 0;
          return [at(a, .144 + cut, -.034), at(a, .196 - cut, -.034),
            at(a, .213 - cut, -.049), at(a, .213 - cut, -.078)];
        };
        join(brake(j), brake(j + 1), ['#ee321f', '#ff5a29', '#921f17']);
      }
    }
  }
  m.kind = composite;
  m.box(0, .136, -2.16, 1.796, .061, .201, carbon);
  m.box(0, .122, -2.254, 1.664, .011, .019, glint);
  const blade = x => [[x, 1.029, 1.895], [x, 1.056, 1.931], [x, 1.061, 2.066],
    [x, 1.087, 2.131], [x, 1.052, 2.13], [x, 1.029, 1.895]];
  join(blade(-.97), blade(.97), [graphite, carbon, graphite, black, carbon]);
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
  m.kind = glass;
  m.panes = carPanes.map(faces => faces.map(face => {
    const index = m.data.length / 30;
    m.tri(...face);
    return index;
  }));
  m.kind = originalKind;
}

// Section selectors run from -X to +X on the screens, nose to tail on the sides.
function glassOrigin(pane, section, model = "zr27") {
  model=carId(model);
  if(model!=="zr27"){
    const facets=panesFor(model)[pane];
    // Choose a barycentre known to be on a triangle of this model's pane.
    const centers=facets.map(face=>[0,1,2].map(k=>(face[0][k]+face[1][k]+face[2][k])/3));
    const key=pane<2?0:2, v=pane<2?2:1;
    const lo=Math.min(...centers.map(p=>p[key])),hi=Math.max(...centers.map(p=>p[key]));
    const low=Math.min(...centers.map(p=>p[v])),high=Math.max(...centers.map(p=>p[v]));
    const target=lo+(hi-lo)*[.17,.50,.83][section],h=(low+high)*.5;
    return centers.sort((a,b)=>Math.abs(a[key]-target)+.79*Math.abs(a[v]-h)-Math.abs(b[key]-target)-.79*Math.abs(b[v]-h))[0];
  }
  const x = [-.335, .04, .335][section];
  if (pane === 0) return [x, section === 1 ? 1.064 : 1.053, -.565];
  if (pane === 1) return [x, section === 1 ? 1.06 : 1.048, 1.176];
  return [(pane === 2 ? -1 : 1) * [.715, .725, .712][section], 1.02, [-.256, .097, .676][section]];
}

// Build once per break pattern. Work in metres on the projected pane, then
// clip every chip and fissure against the original triangles before lifting it
// back to the canopy. This keeps the web seated across creases and off trim.
function buildDamageGlass(m, pane, stage, origin, model = "zr27") {
  model=carId(model);
  const source=panesFor(model)[pane];
  let seed = 2371 + pane * 953 + origin * 5119;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const side = pane === 2 ? -1 : 1;
  const project = ([x, y, z]) => pane >= 2 ? [z, y] : [x, z * (pane === 0 ? 1.2 : -1.06)];
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const area = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const facets = source.map(([a, b, c]) => {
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

  if(stage===3&&pane!==0&&model!=="zr27"){
    // Only fabricate fragments from true perimeter edges. Adjacent stock
    // triangles share edges, so interior tessellation cannot become glass.
    const old=m.kind, seams=new Map();
    const recess=([x,y,z])=>pane===1?[x*.92,y-.095,z-.018]:[x*.79,y-.025,z];
    m.kind=4;
    for(const [a,b,c] of source){
      m.tri(recess(a),recess(b),recess(c),'#111c29');
      for(const [p,q] of [[a,b],[b,c],[c,a]]){
        const key=[p.join('/'),q.join('/')].sort().join('|');
        if(seams.has(key))seams.delete(key);else seams.set(key,[p,q]);
      }
    }
    m.kind=old;
    const center=project(glassOrigin(pane,1,model));
    for(const [a,b] of seams.values()){
      m.kind=4;m.quad(a,b,recess(b),recess(a),'#18222b');m.kind=old;
      const p=project(a),q=project(b),n=Math.max(1,Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/.075));
      for(let i=0;i<n;i++){
        const l=mix(p,q,i/n),r=mix(p,q,(i+1)/n),mid=mix(l,r,.25+.5*random());
        const tip=mix(mid,center,.065+random()*.09);
        patch([l,r,tip],i%3?'#345669':'#7595ad',.001);
        crack(l,tip,.007,'#bedde7');
      }
    }
    return;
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
    for (const [a, b, c] of source) m.tri(recess(a), recess(b), recess(c), '#090e19');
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
  const originalKind = m.kind;
  m.kind = 17;
  if(model==='zr27')for (const face of source) m.tri(...face);
  else emitProductionPane(m,source);
  m.kind = originalKind;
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
  star(project(glassOrigin(pane, origin, model)), 13, 1, stage, 8);
  if (stage === 3) {
    const extra = project(glassOrigin(0, origin === 0 ? 2 : 0, model));
    extra[1] -= .17;
    star(extra, 7, .66, 2, 5);
  }
}

// Original procedural interpretations of three production silhouettes. The
// proportions are based on published manufacturer dimensions, not game assets.
// Z denotes the longitudinal station measured from the axle midpoint.
const carSpecs={
  zr27:{length:4.48,width:2.04,height:1.315,wheelbase:2.64,trackF:1.76,trackR:1.76,radius:.35,front:-2.24,rear:2.24,
    head:[.72,.51,-2.20],tail:[.645,.675,2.23],pipes:[[.562,.28,2.29],[.729,.28,2.29]],tread:.24},
  golf:{length:4.268,width:1.799,height:1.442,wheelbase:2.637,trackF:1.535,trackR:1.516,radius:.323,front:-2.1875,rear:2.0805,
    head:[.69,.66,-2.185],tail:[.68,.75,2.075],pipes:[[.66,.23,2.081]],tread:.225,
    belt:[[-2.1875,.704,.852],[-2.09,.766,.872],[-1.91,.795,.884],[-1.52,.826,.8995],[-1.06,.844,.894],[-.70,.856,.873],
      [.38,.842,.88],[1.20,.835,.8995],[1.68,.841,.89],[1.96,.826,.865],[2.0805,.815,.845]],
    cabin:[-.99,.841,.744,-.23,1.405,.681,1.51,1.386,.665,2.03,.819,.760],
    lampWidth:.30,bodyStyle:'hatch',plateY:.50},
  m3:{length:4.492,width:1.780,height:1.372,wheelbase:2.731,trackF:1.508,trackR:1.525,radius:.326,front:-2.2355,rear:2.2565,
    head:[.66,.66,-2.231],tail:[.66,.69,2.252],pipes:[[.38,.22,2.266],[.54,.22,2.266]],tread:.235,
    belt:[[-2.2355,.708,.840],[-2.12,.757,.853],[-1.91,.799,.874],[-1.52,.827,.890],[-.85,.838,.874],[-.48,.836,.868],
      [.56,.811,.858],[1.17,.801,.889],[1.60,.805,.888],[2.06,.794,.86],[2.2565,.739,.829]],
    cabin:[-.74,.837,.733,.04,1.338,.648,.89,1.328,.643,1.68,.805,.735],
    lampWidth:.32,bodyStyle:'coupe',plateY:.56},
  mustang:{length:4.784,width:1.915,height:1.381,wheelbase:2.720,trackF:1.582,trackR:1.655,radius:.342,front:-2.32,rear:2.464,
    head:[.72,.69,-2.314],tail:[.70,.715,2.46],pipes:[[.66,.25,2.471]],tread:.255,
    belt:[[-2.32,.758,.867],[-2.22,.808,.891],[-1.98,.823,.923],[-1.55,.858,.946],[-.87,.862,.937],[-.36,.859,.913],
      [.48,.846,.919],[1.13,.871,.9575],[1.66,.857,.952],[2.20,.818,.923],[2.464,.787,.884]],
    cabin:[-.46,.858,.750,.17,1.351,.662,.74,1.339,.668,2.10,.826,.764],
    lampWidth:.31,bodyStyle:'fastback',plateY:.52}
};
const carModelIds=Object.keys(carSpecs);
const carId=id=>Object.prototype.hasOwnProperty.call(carSpecs,id)?id:'zr27';
const carSpec=id=>carSpecs[carId(id)];
const productionPanes=new Map();
const carFrontWheel=id=>{const c=carSpec(id);return [c.trackF*.5,c.radius+.001,-c.wheelbase*.5];};
const carRearWheel=id=>{const c=carSpec(id);return [c.trackR*.5,c.radius+.001,c.wheelbase*.5];};
const modelAnchors=id=>{
  const c=carSpec(id),p=c.pipes.reduce((sum,a)=>sum.map((v,j)=>v+a[j]/c.pipes.length),[0,0,0]);
  return [[-c.tail[0],c.tail[1],c.tail[2]],c.tail,[-p[0],p[1],p[2]],p];
};
function productionWindows(id) {
  if(productionPanes.has(id))return productionPanes.get(id);
  const c=carSpec(id);
  const [fz,fy,fw,ft,fh,tw,rt,rh,rw,rz,ry,bw]=c.cabin;
  const panes=[[],[],[],[]];
  const mixP=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
  const quad=(pane,a,b,d,e,color)=>panes[pane].push([a,b,d,color],[d,e,a,color]);
  const screen=(pane,z0,y0,w0,z1,y1,w1)=>{
    // A slightly rounded glass surface, identical stock and damage triangles.
    const at=(u,v)=>[
      u*(w0+(w1-w0)*v),
      y0+(y1-y0)*v+.027*(1-u*u),
      z0+(z1-z0)*v
    ];
    // Curved automotive glass is tessellated at low cost; its smooth normal
    // field is also reused by damaged panes rather than flat strip reflections.
    const across=12,along=4;
    for(let j=0;j<along;j++)for(let i=0;i<across;i++){
      const u=-1+2*i/across,v=-1+2*(i+1)/across;
      quad(pane,at(u,j/along),at(v,j/along),at(v,(j+1)/along),at(u,(j+1)/along),'#304a5c');
    }
  };
  screen(0,fz+.045,fy+.027,fw-.045,ft-.025,fh-.034,tw-.037);
  screen(1,rt+.035,rh-.041,rw-.043,rz-.045,ry+.037,bw-.04);
  const outer=[],inner=[];
  for(const side of [-1,1]){
    const pane=side<0?2:3;
    const o=[[side*fw,fy,fz],[side*tw,fh,ft],[side*rw,rh,rt],[side*bw,ry,rz]];
    const a=[side*(fw-.014),fy+.057,fz+.080],b=[side*(tw-.012),fh-.045,ft+.038],
      d=[side*(rw-.018),rh-.052,rt-.041],e=[side*(bw-.023),ry+.092,rz-(id==='golf'?.21:.15)];
    const t=id==='golf'?.54:.61;
    // At the B pillar interpolate top and sill on their own line.
    const top=mixP(b,d,t),bottom=mixP(a,e,t);
    const i=[a,b,top,d,e,bottom];
    const front=[a,b,top,bottom],rear=[bottom,top,d,e];
    // Two gently bowed panels follow the same rim points; tessellation
    // preserves an exact shared edge beneath the B pillar.
    for(const poly of [front,rear]){
      const q=(u,v)=>{
        const t=mixP(mixP(poly[0],poly[3],u),mixP(poly[1],poly[2],u),v);
        t[0]+=side*.014*Math.sin(Math.PI*u)*Math.sin(Math.PI*v);
        return t;
      };
      for(let j=0;j<2;j++)for(let k=0;k<4;k++)
        quad(pane,q(k/4,j/2),q(k/4,(j+1)/2),q((k+1)/4,(j+1)/2),q((k+1)/4,j/2),'#29495c');
    }
    outer.push(o);
    inner.push(i);
  }
  const result={panes,outer,inner};
  productionPanes.set(id,result);return result;
}
const panesFor=id=>id==='zr27'?carPanes:productionWindows(id).panes;
// Average normals only over the glazing interval, not across seals, pillars
// or detached panes. Stable rounded keys join the mirrored mesh's vertices.
function emitProductionPane(m,faces) {
  const sums=new Map(),key=p=>p.map(x=>Math.round(x*100000)).join('/');
  for(const [a,b,c] of faces){
    const n=cross(sub(b,a),sub(c,a));
    for(const p of [a,b,c]){
      const k=key(p);sums.set(k,add(sums.get(k)||[0,0,0],n));
    }
  }
  const result=[];
  for(const face of faces){
    const at=m.data.length;
    result.push(at/30);m.tri(...face);
    for(let i=0;i<3;i++){
      const normal=unit(sums.get(key(face[i])));
      if(Math.hypot(...normal)>.5)m.data.splice(at+10*i+3,3,...normal);
    }
  }
  return result;
}

function buildProductionCar(m,paint,id) {
  const c=carSpec(id), width=c.width*.5, W=c.wheelbase*.5, R=c.radius, old=m.kind;
  const black='#0b1017', rubber='#1c2027', grey='#242e3c', chrome='#b5bfcb', glass='#2c475b';
  const tint=(k,n=0)=>'#'+[1,3,5].map(i=>Math.min(255,Math.round(parseInt(paint.slice(i,i+2),16)*k+n)).toString(16).padStart(2,'0')).join('');
  const shade=tint(.80), glint=tint(.98,12), flank=tint(.92), rim='#8c97a5';
  const mixP=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
  const stitch=(a,b,color)=>{for(let i=1;i<a.length;i++)m.quad(a[i-1],a[i],b[i],b[i-1],Array.isArray(color)?color[Math.min(i-1,color.length-1)]:color);};
  const kind=(k,fn)=>{m.kind=k;fn();};
  // Interpolate analytic surface normals over each curved panel. The positions
  // and the normal field are shared by both renderers and every paint.
  function skin(rows,colors){
    const tangent=(a,p,b)=>unit(add(a?unit(sub(p,a)):[0,0,0],b?unit(sub(b,p)):[0,0,0]));
    const normals=rows.map((r,i)=>r.map((p,j)=>unit(cross(tangent(r[j-1],p,r[j+1]),tangent(rows[i-1]?.[j],p,rows[i+1]?.[j])))));
    for(let i=1;i<rows.length;i++){
      let k=m.data.length;
      stitch(rows[i-1],rows[i],colors);
      const a=normals[i-1],b=normals[i];
      for(let j=1;j<a.length;j++)for(const n of [a[j-1],a[j],b[j],b[j],b[j-1],a[j-1]]){
        if(Math.hypot(...n)>.5)m.data.splice(k+3,3,...n);
        k+=10;
      }
    }
  }
  m.model=id;m.wheels=[];
  function belt(z){
    let i=1;while(i<c.belt.length-1&&c.belt[i][0]<z)i++;
    const a=c.belt[i-1],b=c.belt[i],span=b[0]-a[0],t=Math.max(0,Math.min(1,(z-a[0])/span));
    // Monotone cubic profile: the shoulder and fender contours curve
    // continuously between the control stations without overshooting width.
    const slope=(j,k)=>{
      if(!j||j===c.belt.length-1){
        const low=c.belt[Math.max(0,j-1)],hi=c.belt[Math.min(j+1,c.belt.length-1)];
        return (hi[k]-low[k])/(hi[0]-low[0]);
      }
      const lo=c.belt[j-1],v=c.belt[j],hi=c.belt[j+1];
      const x=(v[k]-lo[k])/(v[0]-lo[0]),y=(hi[k]-v[k])/(hi[0]-v[0]);
      return x*y<=0?0:2*x*y/(x+y);
    };
    return [z,...[1,2].map(k=>(2*t*t*t-3*t*t+1)*a[k]+(t*t*t-2*t*t+t)*span*slope(i-1,k)+(-2*t*t*t+3*t*t)*b[k]+(t*t*t-t*t)*span*slope(i,k))];
  }
  // Rounded bumper corners: piecewise convex extension of the nose and rear
  // fascias. All the face details use exactly the same curvature.
  const faceWidth=rear=>belt(rear?c.rear:c.front)[2];
  const fractions=[0,.46,.72,.88,1], offsets=[0,.006,.027,.064,.109];
  function wrapFace(x,rear){
    const t=Math.min(1,Math.abs(x)/faceWidth(rear));
    let i=1;while(i<fractions.length-1&&t>fractions[i])i++;
    return offsets[i-1]+(offsets[i]-offsets[i-1])*(t-fractions[i-1])/(fractions[i]-fractions[i-1]);
  }
  // A bumper is not a vertical plate: recess the lower diffuser and deck,
  // tapering the curvature continuously into the quarter panels.
  const capY=[.115,.27,.42,.58,.73,.86,.98];
  const capDepth=rear=>rear?[.065,.03,0,0,.015,.060,.072]:[.073,.022,0,0,.022,.064,.078];
  const recess=(y,rear)=>{
    const d=capDepth(rear);let i=1;while(i<capY.length-1&&y>capY[i])i++;
    const t=Math.max(0,Math.min(1,(y-capY[i-1])/(capY[i]-capY[i-1])));
    return d[i-1]+t*(d[i]-d[i-1]);
  };
  const shellPoint=(x,y,z)=>{
    const f=Math.max(0,1-(z-c.front)/.35),r=Math.max(0,1-(c.rear-z)/.35);
    return [x,y,z+f*f*(wrapFace(x,false)+recess(y,false))-r*r*(wrapFace(x,true)+recess(y,true))];
  };
  const [fz,fy,fw,ft,fh,tw,rt,rh,rw,rz,ry,bw]=c.cabin;
  const archR=R+.061,under=.15;
  const base=[...c.belt.map(p=>p[0]),fz,rz,-W-archR-.012,-W+archR+.012,W-archR-.012,W+archR+.012];
  for(const w of [-W,W])for(let k=0;k<=16;k++)base.push(w-archR*Math.cos(k*Math.PI/16));
  // Distinct door lengths and end-seams. Insert only enough longitudinal
  // stations for curved metal skins rather than subdividing every triangle.
  const doorCuts=id==='golf'?[-.94,.37,1.08]:id==='m3'?[-.62,.98]:[-.57,1.06];
  const handles=id==='golf'?[.19,.88]:id==='m3'?[.80]:[.85];
  base.push(...doorCuts,...handles,...handles.flatMap(z=>[z-.078,z+.078]));
  for(const z of [c.rear-.14,c.rear-.30,c.front+.14,c.front+.30])base.push(z);
  const zControl=[...new Set(base.map(v=>+v.toFixed(7)))].sort((a,b)=>a-b);
  const zs=[zControl[0]];
  for(let i=1;i<zControl.length;i++){
    const a=zControl[i-1],b=zControl[i],n=Math.ceil((b-a)/.25);
    for(let k=1;k<=n;k++)zs.push(a+(b-a)*k/n);
  }
  const lower=z=>{
    let y=under;
    for(const w of [-W,W])if(Math.abs(z-w)<=archR+1e-7)y=Math.max(y,R+.001+Math.sqrt(Math.max(0,archR*archR-(z-w)*(z-w))));
    return y;
  };
  for(const side of [-1,1]){
    const at=(x,y,z)=>[side*x,y,z];
    const row=z=>{
      const [,y,w]=belt(z),bottom=lower(z),tuck=bottom>.30?.013:.048;
      return [[0,tuck],[.21,.025],[.44,.012],[.66,0],[.84,.008],[.95,.030],[1,.067]]
        .map(([t,off])=>shellPoint(side*(w-off),bottom+(y-bottom)*t,z));
    };
    const sideRows=zs.map(row);
    kind(3,()=>skin(sideRows,[shade,flank,paint,paint,glint,paint]));
    // Intersect trims with the deformed cross section. This positions the
    // seam and handles millimetres outside the actual skin, not a flat plane.
    function sideAt(z,y,offset=.004){
      const p=row(z);let i=1;while(i<p.length-1&&p[i][1]<y)i++;
      const a=p[i-1],b=p[i],t=Math.max(0,Math.min(1,(y-a[1])/(b[1]-a[1]||1)));
      const q=mixP(a,b,t);q[0]+=side*offset;return q;
    }
    function trimLine(z0,z1,y0,y1,thickness,color,offset=.006){
      const n=Math.max(1,Math.ceil(Math.abs(z1-z0)/.1));
      for(let i=0;i<n;i++){
        const a=i/n,b=(i+1)/n,za=z0+(z1-z0)*a,zb=z0+(z1-z0)*b,ya=y0+(y1-y0)*a,yb=y0+(y1-y0)*b;
        if(ya-thickness/2<=lower(za)||yb-thickness/2<=lower(zb))continue;
        m.quad(sideAt(za,ya-thickness/2,offset),sideAt(zb,yb-thickness/2,offset),
          sideAt(zb,yb+thickness/2,offset),sideAt(za,ya+thickness/2,offset),color);
      }
    }
    for(let i=1;i<zs.length;i++) {
      const a=sideRows[i-1],b=sideRows[i];
      kind(16,()=>m.quad(a[0],b[0],[side*.60,b[0][1],b[0][2]],[side*.60,a[0][1],a[0][2]],black));
      if(lower(zs[i-1])<.18&&lower(zs[i])<.18){
        kind(16,()=>m.quad(at(belt(zs[i-1])[2]-.012,.158,zs[i-1]),at(belt(zs[i])[2]-.012,.158,zs[i]), at(belt(zs[i])[2]-.02,.117,zs[i]),at(belt(zs[i-1])[2]-.02,.117,zs[i-1]),grey));
      }
    }
    // Add a slightly crowned bonnet (the centre is raised above the fenders).
    // The alloy and tyre normals remain crisp rather than blending into this.
    const deck=z=>{
      const [,y,w]=belt(z),edge=w-.067;
      return [1,.88,.72,.46,.23,0].map(t=>shellPoint(side*edge*t,
        y+.034*(1-t*t)+(id==='m3'?.031:id==='mustang'?.04:.014)*(1-Math.min(1,Math.abs((z-fz+.58)/1.30)**2))*Math.exp(-5*t*t),z));
    };
    for(const segment of [zs.filter(z=>z<=fz+1e-6),zs.filter(z=>z>=rz-1e-6)])
      kind(3,()=>skin(segment.map(deck),[flank,paint,paint,paint,paint]));
    for(const z of [-W,W]){
      const track=(z<0?c.trackF:c.trackR)*.5;
      const outer=w=>{
        const t=w*Math.PI/16,z0=z-archR*Math.cos(t);
        return at(belt(z0)[2]-.005,R+.001+archR*Math.sin(t),z0);
      };
      const lip=Array.from({length:17},(_,i)=>outer(i));
      kind(3,()=>stitch(lip,lip.map(([x,y,z0])=>[x-side*.007,y+.012,z0]),shade));
      // Complete the wheel arch lip and expose a genuine rotating wheel.
      const first=m.data.length/30;
      const atWheel=(angle,r,d)=>at(track+d,R+.001+r*Math.cos(angle),z+r*Math.sin(angle));
      // Revolved tyre and dish: analytic radial normals remove the segmented
      // metallic highlights and wheel wobble without increasing draw calls.
      function lathe(profile,colors,k){
        const segments=32,normal=(a,i)=>{
          const lo=profile[Math.max(0,i-1)],hi=profile[Math.min(i+1,profile.length-1)];
          const dr=hi[0]-lo[0],dx=hi[1]-lo[1];
          return unit([-side*dr,Math.cos(a)*dx,Math.sin(a)*dx]);
        };
        kind(k,()=>{
          for(let j=0;j<segments;j++){
            const a=j*2*Math.PI/segments,b=(j+1)*2*Math.PI/segments;
            for(let i=1;i<profile.length;i++){
              const u=profile[i-1],v=profile[i],start=m.data.length;
              // Mirroring the wheel also mirrors winding. Keep the normals
              // outward and aligned with both the vertex and triangle order.
              const reverse=side>0;
              const corners=[atWheel(a,...u),atWheel(a,...v),atWheel(b,...v),atWheel(b,...u)];
              const ns=[normal(a,i-1),normal(a,i),normal(b,i),normal(b,i-1)];
              const order=reverse?[0,3,2,1]:[0,1,2,3];
              m.quad(...order.map(j=>corners[j]),colors[i-1]);
              const norms=[0,1,2,2,3,0].map(j=>ns[order[j]]);
              for(let l=0;l<6;l++)m.data.splice(start+l*10+3,3,...norms[l]);
            }
          }
        });
      }
      lathe([[R*.975,-c.tread*.5],[R,-c.tread*.32],[R,c.tread*.32],[R*.975,c.tread*.47],[R*.90,c.tread*.52],[R*.815,c.tread*.505]],
        ['#1b2027',rubber,'#292d32','#23282e','#1c2027'],13);
      // Real open alloy wheel: the barrel only supports the outer rim;
      // the independent brake rotor and caliper sit behind the spokes.
      lathe([[R*.815,c.tread*.505],[R*.78,c.tread*.53],[R*.745,c.tread*.51],[R*.70,c.tread*.35],[R*.69,c.tread*.075],[R*.71,-c.tread*.32]],
        [chrome,rim,'#30363c',grey,'#404750'],14);
      const discR=R*(id==='m3'?.62:id==='mustang'?.64:.59), discD=c.tread*.115;
      lathe([[discR,discD-.018],[discR,discD],[discR*.96,discD+.009],[discR*.39,discD+.009]],
        ['#555a60','#b1b5b9','#85898d'],14);
      // A machined hub and faint radial slots (not floating above the spokes).
      for(let j=0;j<12;j++){
        const a=j*2*Math.PI/12;
        kind(14,()=>m.quad(atWheel(a-.025,discR*.61,discD+.011),atWheel(a+.025,discR*.61,discD+.011),
          atWheel(a+.07,discR*.90,discD+.011),atWheel(a+.036,discR*.90,discD+.011),'#3f4448'));
      }
      for(let j=0;j<24;j++){
        const a=j*2*Math.PI/24,b=(j+1)*2*Math.PI/24;
        kind(14,()=>m.tri(atWheel(a,discR*.39,discD+.009),atWheel(b,discR*.39,discD+.009),atWheel(0,0,discD+.009),'#353c47'));
      }
      const spokes=id==='golf'?5:id==='m3'?10:5;
      for(let j=0;j<spokes;j++){
        const t=j*2*Math.PI/spokes;
        for(const branch of (id==='m3'?[0]:[-1,1])){
          const offset=branch*(id==='golf'?.089:.105),w=id==='m3'?.063:.056;
          const a=atWheel(t+offset*.22-w*1.4,R*.18,c.tread*.525),b=atWheel(t+offset*.22+w*1.4,R*.18,c.tread*.525),
            c0=atWheel(t+offset+w,R*.735,c.tread*.46),d=atWheel(t+offset-w,R*.735,c.tread*.46);
          const bevel=p=>[p[0]-side*.014,p[1],p[2]];
          kind(14,()=>{m.quad(a,b,c0,d,rim);m.quad(a,d,bevel(d),bevel(a),'#4c5763');m.quad(b,bevel(b),bevel(c0),c0,chrome);});
        }
      }
      kind(14,()=>m.tube(atWheel(0,0,c.tread*.54),atWheel(0,0,c.tread*.57),R*.14,grey,16));
      for(let j=0;j<5;j++){
        const t=j*2*Math.PI/5;
        kind(14,()=>m.tube(atWheel(t,R*.20,c.tread*.525),atWheel(t,R*.20,c.tread*.555),.013,chrome,6));
      }
      kind(15,()=>{m.box(side*(track+c.tread*.21),R+.001+.015,z+R*.47,.065,.135,.10,id==='golf'?'#a21821':id==='m3'?'#253d65':grey);
        m.box(side*(track+c.tread*.247),R+.001+.015,z+R*.47,.01,.087,.065,'#b2b9bf');});
      for(let k=first;k<m.data.length/30;k++)m.wheels.push(k);
    }
    // Model-specific panel shut lines and handle recesses on actual skin.
    kind(16,()=>{
      for(const dz of doorCuts){
        const top=belt(dz)[1]-.045,baseY=Math.max(.23,lower(dz)+.012);
        if(top>baseY+.01)for(let y=baseY;y<top;y+=.12){
          const hi=Math.min(top,y+.12);
          m.quad(sideAt(dz-.004,y),sideAt(dz+.004,y),sideAt(dz+.004,hi),sideAt(dz-.004,hi),black);
        }
      }
      trimLine(doorCuts[0],doorCuts.at(-1),.231,.231,.012,grey);
    });
    for(const hz of handles){
      const hy=belt(hz)[1]-.119;
      kind(16,()=>trimLine(hz-.085,hz+.085,hy,hy,.037,black,.009));
      kind(3,()=>trimLine(hz-.069,hz+.069,hy+.005,hy+.005,.022,paint,.013));
      kind(20,()=>trimLine(hz-.059,hz+.059,hy+.016,hy+.016,.004,chrome,.015));
    }
    // A rear-quarter fuel door remains flush with the curved body.
    if(side===(id==='mustang'?-1:1)){
      const z1=c.rear-.16,z0=z1-.16,y=belt((z0+z1)/2)[1]-.139,h=.076;
      kind(16,()=>{
        if(y-h>Math.max(lower(z0),lower(z1))+.008){
          trimLine(z0,z1,y-h,y-h,.006,'#34383c',.007);
          trimLine(z0,z1,y+h,y+h,.006,'#34383c',.007);
          for(const z of [z0,z1])m.quad(sideAt(z-.003,y-h,.007),sideAt(z+.003,y-h,.007),sideAt(z+.003,y+h,.007),sideAt(z-.003,y+h,.007),'#34383c');
        }
      });
    }
    // A visible wrapping tail-light extension, bounded by the rear panel.
    if(id!=='mustang')kind(18,()=>{
      const z0=c.rear-(id==='golf'?.28:.21),z1=c.rear-.055;
      trimLine(z0,z1,belt(z0)[1]-.12,belt(z1)[1]-.12,.095,'#a71d29',.01);
      trimLine(z0+.02,z1,belt(z0)[1]-.093,belt(z1)[1]-.093,.018,'#fb4447',.012);
    });
    const mx=fw+.12,my=fy+.091,mz=fz+.12;
    kind(16,()=>m.tube(at(fw,fy+.035,mz),at(mx,my,mz),.026,black,8));
    // A curved aerodynamic mirror housing with optical front cap, indicator
    // and reflective rear glass rather than a painted rectangular block.
    const mirror=(z,wx,hy)=>Array.from({length:9},(_,i)=>{
      const a=i*Math.PI/4;
      return at(mx+.04+wx*Math.cos(a),my+hy*Math.sin(a),mz+z);
    });
    const rings=[mirror(-.112,.019,.016),mirror(-.081,.068,.043),mirror(-.023,.086,.053),mirror(.070,.081,.051),mirror(.105,.069,.043)];
    kind(3,()=>skin(rings,[paint,flank,glint,paint,paint,flank,paint,paint]));
    const edge=rings.at(-1),inside=mirror(.111,.060,.034);
    kind(16,()=>stitch(edge,inside,black));
    kind(20,()=>{const center=at(mx+.04,my,mz+.114);for(let i=1;i<inside.length;i++)m.tri(center,inside[i-1],inside[i],'#8ca9be');});
    kind(19,()=>m.quad(at(mx+.092,my-.019,mz-.055),at(mx+.122,my-.019,mz-.024),at(mx+.122,my-.005,mz-.024),at(mx+.092,my-.005,mz-.055),'#dfecf5'));
  }
  // Roof crown, swept front screen, pillars and rear deck/hatch.
  const win=productionWindows(id);
  for(const side of [-1,1]){
    const at=(x,y,z)=>[side*x,y,z];
    const roof=(z,y,w,h)=>[0,.25,.50,.75,.9,1].map(t=>at(w*t,y+(h-y)*(1-t*t),z));
    const rows=Array.from({length:7},(_,i)=>{
      const t=i/6,z=ft+(rt-ft)*t,mid=Math.sin(t*Math.PI);
      const y=fh+(rh-fh)*t+mid*.012,w=tw+(rw-tw)*t+mid*.007;
      const h=Math.min(c.height,fh+.034+(rh-fh)*t+mid*.023);
      return roof(z,y,w,h);
    });
    kind(3,()=>skin(rows,[paint,paint,paint,glint,flank]));
    const [a,b,d,e]=win.outer[side<0?0:1], [ia,ib,bt,idr,ie,bb]=win.inner[side<0?0:1];
    kind(3,()=>{
      m.quad(a,b,ib,ia,flank);
      m.quad(b,d,idr,ib,paint);
      m.quad(d,e,ie,idr,paint);
      m.quad(e,a,ia,ie,flank);
      m.quad(at(fw,fy,fz),at(belt(fz)[2]-.067,fy,fz),at(belt(rz)[2]-.067,ry,rz),at(bw,ry,rz),paint);
    });
    kind(16,()=>{
      m.tube(ia,ib,.016,black,5);m.tube(ib,idr,.014,black,5);
      m.tube(idr,ie,.015,black,5);m.tube(ie,ia,.014,black,5);
      m.tube(bb,bt,id==='golf'?.033:.021,black,5);
    });
    // Body panels border glass, not a solid box over the aperture.
    const frontA=at(fw,fy,fz),frontB=at(tw,fh,ft),rearA=at(rw,rh,rt),rearB=at(bw,ry,rz);
    kind(3,()=>{
      m.quad(frontA,frontB,at(tw-.035,fh-.03,ft-.025),at(fw-.045,fy+.03,fz+.045),paint);
      m.quad(rearA,rearB,at(bw-.042,ry+.04,rz-.045),at(rw-.043,rh-.04,rt+.035),paint);
    });
    // A short spoiler on the GTI hatch and subtle lip on the other trunks.
    kind(3,()=>{
      if(id==='golf')m.box(side*.34,1.368,rt+.04,.68,.039,.25,paint);
      else m.box(side*.39,ry+.023,c.rear-.10,.78,.048,.18,paint);
    });
  }
  kind(3,()=>{
    // Header/cowl strips across the glass openings.
    for(const [z0,y0,w0,z1,y1,w1] of [[fz,fy,fw,fz+.045,fy+.027,fw-.045],[ft-.025,fh-.034,tw-.037,ft,fh,tw],[rt,rh,rw,rt+.035,rh-.041,rw-.043],[rz-.045,ry+.037,bw-.04,rz,ry,bw]])
      m.quad([-w0,y0+.026,z0],[w0,y0+.026,z0],[w1,y1+.026,z1],[-w1,y1+.026,z1],paint);
  });
  // Park the two wipers just above the laminated front screen. The same
  // analytic surface as productionWindows keeps the rubber against the glass.
  const onScreen=(u,v,lift=.009)=>{
    const w0=fw-.045,w1=tw-.037;
    return [u*(w0+(w1-w0)*v),fy+.027+(fh-.034-fy-.027)*v+.027*(1-u*u)+lift,
      fz+.045+(ft-.025-fz-.045)*v-.005];
  };
  kind(16,()=>{
    for(const [pivot,target] of [[-.67,-.25],[.05,.55]]){
      const arm0=onScreen(pivot,.018),arm1=onScreen(target,.132,.016);
      m.tube(arm0,arm1,.009,black,6);
      const a=onScreen(target-.30,.096),b=onScreen(target+.30,.166);
      m.tube(a,b,.010,'#10151b',6);
      m.tube(onScreen(target-.23,.107,.017),onScreen(target+.23,.155,.017),.005,'#3b454d',5);
    }
  });
  kind(4,()=>m.box(0,.735,(fz+rz)*.5,1.30,.12,(rz-fz)*.78,'#0d1622'));
  // Face-specific geometry. All trims/emblems are original geometry, no logos.
  const face=(rear,points,color,k=3,depth=.0)=>{
    const dir=rear?1:-1,z=(rear?c.rear:c.front)+dir*depth,w=faceWidth(rear);
    const cuts=[-Infinity,...[...fractions.slice(1)].reverse().map(f=>-f*w),0,...fractions.slice(1).map(f=>f*w),Infinity];
    // Clip to the shared curvature stations so a lens or grille cannot cut
    // through its convex underlying bumper at the middle of a long triangle.
    const clip=(poly,limit,sign,axis=0)=>{
      const out=[];let a=poly[poly.length-1];
      for(const b of poly){
        const ia=(a[axis]-limit)*sign>=0,ib=(b[axis]-limit)*sign>=0;
        if(ia!==ib)out.push(mixP(a,b,(limit-a[axis])/(b[axis]-a[axis])));
        if(ib)out.push(b);
        a=b;
      }
      return out;
    };
    kind(k,()=>{
      for(let j=1;j<cuts.length;j++){
        const a=Number.isFinite(cuts[j-1])?clip(points,cuts[j-1],1):points;
        if(a.length<3)continue;
        const slab=Number.isFinite(cuts[j])?clip(a,cuts[j],-1):a;
        // Split at both bend axes so layered optics, seams and painted
        // skins share an identical bumper profile at every bend.
        if(slab.length<3)continue;
        const rows=[-Infinity,...capY,Infinity];
        for(let l=1;l<rows.length;l++){
          const h=Number.isFinite(rows[l-1])?clip(slab,rows[l-1],1,1):slab;
          if(h.length<3)continue;
          const pts=(Number.isFinite(rows[l])?clip(h,rows[l],-1,1):h).map(([x,y])=>[x,y,z-dir*(wrapFace(x,rear)+recess(y,rear))]);
          for(let i=2;i<pts.length;i++)if(Math.hypot(...cross(sub(pts[i-1],pts[0]),sub(pts[i],pts[0])))>.0000001)m.tri(pts[0],pts[i-1],pts[i],color);
        }
      }
    });
  };
  const rect=(rear,x0,x1,y0,y1,col,k=3,depth=.0)=>face(rear,[[x0,y0],[x1,y0],[x1,y1],[x0,y1]],col,k,depth);
  const endFace=(rear)=>{
    const z=rear?c.rear:c.front,[,y,w]=belt(z);
    const edge=w-.067;
    const top=[-.88,-.72,-.46,-.23,0,.23,.46,.72,.88].map(t=>[edge*t,y+.034*(1-t*t)]);
    const profile=[[0,.048],[.21,.025],[.44,.012],[.66,0],[.84,.008],[.95,.030],[1,.067]].map(([t,o])=>[w-o,under+(y-under)*t]);
    face(rear,[...profile.map(([x,y])=>[-x,y]).slice(0,1),...profile,...top.reverse(),...profile.slice().reverse().map(([x,y])=>[-x,y])],rear?flank:paint,3);
    face(rear,[[-w+.032,.119],[w-.032,.119],[w-.017,.165],[-w+.017,.165]],black,16,.018);
  };
  endFace(false);endFace(true);
  if(id==='golf'){
    rect(false,-.78,.78,.625,.737,black,16,.012);
    rect(false,-.76,.76,.635,.646,'#b52a2c',3,.027);
    face(false,[[-.58,.205],[.58,.205],[.48,.485],[-.48,.485]],black,16,.014);
    for(let j=0;j<6;j++)rect(false,-.48,.48,.22+j*.04,.229+j*.04,grey,16,.018);
    for(const s of [-1,1]){
      face(false,[[s*.42,.650],[s*.812,.654],[s*.807,.729],[s*.48,.738]],'#263845',16,.022);
      face(false,[[s*.45,.667],[s*.79,.672],[s*.785,.716],[s*.49,.726]],'#b8ccdc',19,.024);
      face(false,[[s*.49,.667],[s*.755,.667],[s*.742,.696],[s*.51,.702]],'#91dcf3',19,.031);
      rect(false,Math.min(s*.82,s*.63),Math.max(s*.82,s*.63),.25,.42,black,16,.016);
      face(true,[[s*.42,.695],[s*.80,.637],[s*.805,.785],[s*.50,.811]],'#961c25',18,.012);
      face(true,[[s*.44,.713],[s*.76,.683],[s*.769,.707],[s*.44,.751]],'#f0272e',18,.022);
      face(true,[[s*.62,.775],[s*.81,.747],[s*.80,.727],[s*.61,.752]],'#ffe2de',18,.022);
    }
    rect(true,-.63,.63,.165,.29,black,16,.013);
  }else if(id==='m3'){
    for(const s of [-1,1]){
      face(false,[[s*.022,.522],[s*.22,.511],[s*.26,.719],[s*.055,.739]],chrome,20,.02);
      face(false,[[s*.049,.55],[s*.198,.544],[s*.23,.691],[s*.073,.708]],black,16,.028);
      for(let k=0;k<5;k++)rect(false,Math.min(s*(.059+k*.03),s*(.07+k*.03)),Math.max(s*(.059+k*.03),s*(.07+k*.03)),.554,.694,grey,16,.034);
      face(false,[[s*.31,.586],[s*.55,.57],[s*.81,.596],[s*.805,.702],[s*.72,.725],[s*.31,.737]],'#263846',16,.019);
      face(false,[[s*.315,.707],[s*.80,.684],[s*.803,.71],[s*.315,.737]],'#6c8a9d',20,.023);
      for(const x of [.44,.665]){
        const ring=(r,k)=>[s*x+r*Math.cos(k*Math.PI/10),.655+r*Math.sin(k*Math.PI/10)];
        for(let k=0;k<20;k++){
          face(false,[ring(.062,k),ring(.062,k+1),ring(.047,k+1),ring(.047,k)],'#dceeff',19,.025);
          face(false,[[s*x,.655],ring(.044,k),ring(.044,k+1)],'#42596c',19,.029);
        }
      }
      face(true,[[s*.40,.63],[s*.78,.576],[s*.814,.735],[s*.47,.775]],'#a7222a',18,.016);
      face(true,[[s*.45,.687],[s*.79,.645],[s*.791,.678],[s*.44,.719]],'#f6d4d1',18,.025);
      rect(true,Math.min(s*.46,s*.77),Math.max(s*.46,s*.77),.603,.648,'#f1232f',18,.026);
    }
    face(false,[[-.63,.20],[.63,.20],[.53,.407],[-.53,.407]],black,16,.017);
    for(let i=0;i<4;i++)rect(false,-.51,.51,.238+i*.041,.25+i*.041,grey,16,.022);
    rect(true,-.65,.65,.155,.315,grey,16,.013);
  }else{
    face(false,[[-.64,.505],[.64,.505],[.58,.759],[-.58,.759]],black,16,.015);
    face(false,[[-.68,.53],[.68,.53],[.555,.777],[-.555,.777]],grey,16,.009);
    face(false,[[-.60,.542],[.60,.542],[.53,.749],[-.53,.749]],black,16,.024);
    for(let i=0;i<5;i++)rect(false,-.53,.53,.558+i*.038,.567+i*.038,'#303944',16,.029);
    face(false,[[-.58,.206],[.58,.206],[.45,.392],[-.45,.392]],black,16,.016);
    rect(true,-.83,.83,.596,.786,black,16,.012);
    for(const s of [-1,1]){
      face(false,[[s*.56,.788],[s*.84,.743],[s*.80,.659],[s*.53,.708]],'#17232e',16,.021);
      for(let j=0;j<3;j++){
        const x=s*(.59+j*.075);
        face(false,[[x-.022,.719-j*.012],[x+.025,.711-j*.012],[x+.030,.756-j*.012],[x-.015,.764-j*.012]],'#e7f4ff',19,.028);
        const xx=s*(.50+j*.12);
        face(true,[[xx-.043,.615],[xx+.043,.615],[xx+.033,.761],[xx-.053,.761]],'#e72a34',18,.026);
        rect(true,xx-.026,xx+.026,.627,.746,'#ff5354',18,.031);
      }
    }
    rect(true,-.73,.73,.17,.37,black,16,.017);
  }
  // Rear upper shut-line and bumper crease follow curvature, and reflectors
  // sit low in the diffuser; the original generic plate gains a surround.
  const rw0=faceWidth(true),tailY=belt(c.rear)[1];
  rect(true,-rw0*.79,rw0*.79,tailY-.052,tailY-.047,'#272d33',16,.009);
  rect(true,-rw0*.83,rw0*.83,.394,.402,shade,3,.005);
  for(const sign of [-1,1]){
    const a=Math.min(sign*.72,sign*.56),b=Math.max(sign*.72,sign*.56);
    rect(true,a,b,.311,.345,'#592028',16,.012);
    rect(true,a+.012,b-.012,.316,.339,'#a51f2a',18,.016);
  }
  if(id==='golf')kind(18,()=>m.box(0,1.367,rt+.169,.55,.014,.009,'#b8222b'));
  // Neutral plate recessed between molded bumper surfaces and exhausts.
  kind(16,()=>m.box(0,c.plateY,c.rear+.016,.43,.137,.016,black));
  kind(20,()=>m.box(0,c.plateY,c.rear+.027,.375,.100,.009,'#aeb8bf'));
  // No unreadable emblems or trademarks. A few strokes create a neutral plate.
  for(let i=0;i<6;i++)kind(16,()=>m.box(-.143+i*.057,c.plateY+.003,c.rear+.033,.024,.052,.006,grey));
  for(const side of [-1,1])for(const pipe of c.pipes){
    const center=[side*pipe[0],pipe[1],pipe[2]],a=[center[0],center[1],center[2]-.07];
    kind(20,()=>{
      for(let i=0;i<16;i++){
        const ring=(k,r,z)=>[center[0]+r*Math.cos(k*Math.PI/8),center[1]+r*Math.sin(k*Math.PI/8),center[2]+z];
        m.quad(ring(i,.052,-.05),ring(i+1,.052,-.05),ring(i+1,.052,.01),ring(i,.052,.01),chrome);
        m.quad(ring(i,.052,.01),ring(i+1,.052,.01),ring(i+1,.040,.011),ring(i,.040,.011),rim);
        m.tri(ring(i,.04,.008),ring(i+1,.04,.008),a,black);
      }
    });
  }
  m.kind=17;
  m.panes=win.panes.map(faces=>emitProductionPane(m,faces));
  m.kind=old;
}

function carFlame(m,id) {
  const c=carSpec(id);
  for(const side of [-1,1])for(const pipe of c.pipes)for(let j=0;j<6;j++){
    const p=i=>[side*pipe[0]+.063*Math.cos(i*Math.PI/3),pipe[1]+.063*Math.sin(i*Math.PI/3),pipe[2]];
    m.tri(p(j),p(j+1),[side*pipe[0],pipe[1]-.03,pipe[2]+.93],j%2?'#2ccfff':'#a6ffff');
  }
  m.flameId=id;
}
