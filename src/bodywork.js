// ZR-27 full-impact offsets in local metres, plus a 0–1 abrasion mask.
// Only the undeformed position selects the fold. Coincident vertices on
// separate triangles (including opposite halves of the shell) stay welded.
function crushZone(x, y, z, zone) {
  const ramp = t => Math.max(0, Math.min(1, t));
  const ridge = (t, a, b, c) => ramp(Math.min((t - a) / (b - a), (c - t) / (c - b)));
  if (y > 1.16 || y < .08 || Math.abs(x) > 1.11 || Math.abs(z) > 2.34) return [0, 0, 0, 0];
  const section = zone % 3 - 1;
  if (zone >= 6) {
    const side = zone < 9 ? -1 : 1;
    const u = x * side, d = z * section;
    if (u <= .81) return [0, 0, 0, 0];

    // Follow the door's two long facets so the number and slash stay flush.
    // The rails above the glass sill and the floor resist a side impact.
    const seam = section < 0 ? .68 : .89;
    const reach = section
      ? .35 * ramp((d - section * .1) / (seam - section * .1)) + .65 * ramp((d - seam) / (1.32 - seam))
      : .56 * ridge(z, -.89, .1, .89) + .44 * ramp((y - .188) / .43) * ramp((1.32 - Math.abs(z)) / .43);
    const rail = section ? (u - .81) / .11 : (u - .81 + .19 * ramp((.77 - y) / .12)) / .27;
    const pressure = reach * ramp((2.35 - d) / 1.03) * ramp(rail);
    if (!pressure) return [0, 0, 0, 0];
    const sill = ramp((.188 - y) / .082);
    const crown = ramp((y - .69) / .19);
    const lip = ridge(y, .69, .77, .87);
    const buckle = section ? Math.cos((d - 1.32) * 18) : Math.sin(8 * z);
    const depth = .24 - .064 * sill - .117 * crown + .035 * lip * buckle;
    const rise = .039 * crown + .031 * lip * buckle - .021 * sill;
    const drag = section ? .031 * section * Math.sin((d - 1.32) * 9) : .034 * (y - .4);
    return [-side * pressure * depth, pressure * rise, pressure * drag,
      ramp(pressure * (1.25 - .58 * sill - .34 * crown + .11 * buckle))];
  }

  const rear = zone >= 3, end = rear ? 1 : -1, d = end * z;
  if (d <= (rear ? 1.65 : 1.13)) return [0, 0, 0, 0];
  const u = Math.abs(x);

  // The spoiler bends at its mounts. Interpolate the whole span, including
  // the tops of the struts, so the blade cannot float above the rear deck.
  if (rear && d > 1.82 && y > .97) {
    const flex = section ? ramp((1 + section * x / .965) * .5) : 1;
    const pitch = section ? .135 : .096;
    return [-section * .042 * flex, flex * (pitch + .23 * (d - 2.016)),
      -flex * (section ? .292 : .191), flex * .52];
  }

  // The plate and its raised lettering share a flat backing across the seam.
  if (rear && d > 2.186 && u <= .207 && y > .41 && y < .58) {
    const lean = section ? x * section * .5 : .78;
    return [-.01 * section, .012 * lean, -.46 * lean, Math.abs(lean)];
  }

  // The single-piece undertray and splitter span the impact with no
  // interior vertices. Draw them back with the centre of the bumper.
  if (!section && y < .27) {
    if (u > .75 && u < .76 && d > 2.06 && d < 2.07) return [0, -.02, -end * .455, 0];
    if (!rear && u > .83 && u < .90 && y < .17 && (d > 2.24 || d > 2.05 && d < 2.08))
      return [0, -.024, d > 2.24 ? .55 : .42, .59];
  }

  const width = ramp(section ? section * x / .91 : 1 - u / .91);
  if (!width) return [0, 0, 0, 0];

  // Fold the fender around the wheel opening. The cabin and the rear
  // windscreen are hard stops. The short tail folds up against the glass.
  const outer = ramp((u - .48) / .31);
  const hinge = rear ? 1.695 + .065 * ramp((y - .31) / .5) : 1.13 + .535 * outer;
  const load = ramp((d - hinge) / ((rear ? 2.176 : 2.193) - hinge));
  const depth = rear ? .514 - .12 * (y - .16) - (section ? .055 * outer : 0) : .55 - .055 * outer;
  const fold = rear ? ridge(d, 1.76, 2.06, 2.18) : ridge(d, 1.32, 1.75, 2.06);
  if (!load && !fold) return [0, 0, 0, 0];
  const crease = ridge(u, .71, .89, 1.01) - ridge(u, .89, .98, 1.07);
  const deck = ramp((y - .44) / .23);
  const lift = fold * deck * (rear ? .12 + .064 * crease : .174 + .043 * crease);
  const tuck = !rear ? .059 * ridge(d, 1.75, 2.06, 2.20) * deck : 0;
  const roll = section ? section * (.107 * fold * outer - .027 * load) : .117 * x * fold;
  const rise = lift - tuck + load * (.106 * y - .043);
  const wear = width * (1.28 * load + .62 * fold * deck) * (.9 + .1 * Math.cos(26 * y + 7 * u));
  return [width * roll, width * rise, -end * width * load * depth, ramp(wear)];
}

// Same twelve panels as ZR-27; infer pressure from production-model dimensions.
// The shell is intact above the belt and the wheel/whole-pane sets stay rigid.
function modelCrushZone(x,y,z,k,model='zr27'){
  if(model==='zr27')return crushZone(x,y,z,k);
  const c=carSpec(model), w=c.width*.5;
  if(y<.08||Math.abs(x)>w+.045||y>.98)return [0,0,0,0];
  const clamp=t=>Math.max(0,Math.min(1,t)),section=k%3-1;
  const strengthY=clamp((.98-y)/.23)*clamp((y-.08)/.12);
  const region=t=>clamp(1-Math.abs(t-section)*.88);
  if(k>=6){
    const side=k<9?-1:1,outer=clamp((side*x-(w-.23))/.23);
    const along=clamp((z-c.front)/c.length)*2-1;
    const weight=outer*strengthY*region(along)*clamp(1-Math.abs(along)*.25);
    return [-side*.19*weight,.027*weight*Math.sin(z*9),.03*section*weight,weight];
  }
  const side=k<3?-1:1,end=side<0?c.front:c.rear;
  const depth=clamp(1-Math.abs(z-end)/.92),weight=depth*strengthY*region(x/w);
  return [-section*.028*weight,.048*weight*Math.cos(x*7),-side*.39*weight,weight];
}
