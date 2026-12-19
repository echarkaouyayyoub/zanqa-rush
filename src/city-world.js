// Baked from the same street widths that the driving simulation uses.
function makeCityWorld(network, upload) {
  const ground = new Mesh();
  const [west,north,east,south] = network.bounds;
  const pad = 900;
  ground.quad([west-pad,-.14,north-pad],[west-pad,-.14,south+pad],
    [east+pad,-.14,south+pad],[east+pad,-.14,north-pad],'#c6a888');
  ground.kind = 2;
  for (const line of network.data.coast) for (let i = 1; i < line.length; i++) {
    const [ax,az] = line[i-1], [bx,bz] = line[i];
    const distance = Math.hypot(bx-ax,bz-az);
    if (!distance) continue;
    const dx = (az-bz)*900/distance, dz = (bx-ax)*900/distance;
    ground.quad([ax,-.08,az],[bx,-.08,bz],[bx+dx,-.08,bz+dz],[ax+dx,-.08,az+dz],'#159db9');
  }
  const terrain = upload(ground), tiles = new Map();
  const colors = ['#6b6570','#454a58','#343e51'];
  const joins = new Array(network.nodes.length);
  function meshAt(x,z) {
    const id = `${Math.floor(x/180)}:${Math.floor(z/180)}`;
    if (!tiles.has(id)) tiles.set(id,new Mesh(1));
    return tiles.get(id);
  }
  const lots = new Set();
  const walls = ['#e8d8bd','#f5ebd2','#d3c1a7','#dcbfa3'];
  for (const road of network.roads) {
    const { a,b,dx,dz,half,kind,i,j } = road;
    const length = Math.sqrt(road.length2), nx = -dz/length, nz = dx/length;
    const mesh = meshAt((a[0]+b[0])/2,(a[1]+b[1])/2);
    const v = (p,w,y) => [p[0]+nx*w,y,p[1]+nz*w];
    mesh.kind = 1;
    mesh.quad(v(a,-half,.01),v(a,half,.01),v(b,half,.01),v(b,-half,.01),colors[kind]);
    if (kind === 2) {
      mesh.kind = 4;
      for (const side of [-1,1]) {
        mesh.quad(v(a,side*(half-.35),.018),v(a,side*(half-.48),.018),
          v(b,side*(half-.48),.018),v(b,side*(half-.35),.018),'#f0dfbc');
      }
    }
    for (const node of [i,j]) if (!joins[node] || joins[node].half < half) joins[node] = road;
    // Low, stylized blocks give the road network scale. Keep their footprints
    // clear of all nearby streets and paths before drawing a building.
    if (length < 18 || kind === 0) continue;
    for (const side of [-1,1]) {
      const x = (a[0]+b[0])/2+side*nx*(half+11), z = (a[1]+b[1])/2+side*nz*(half+11);
      const lot = `${Math.floor(x/22)}:${Math.floor(z/22)}`;
      if (lots.has(lot)) continue;
      const clear = [...City.roadsNear(network,x,z,20)].every(other => {
        const ox = x-other.a[0], oz = z-other.a[1];
        const t = Sim.clamp((ox*other.dx+oz*other.dz)/other.length2,0,1);
        return Math.hypot(ox-other.dx*t,oz-other.dz*t) > other.half+7.4;
      });
      if (!clear) continue;
      lots.add(lot);
      const block = meshAt(x,z), height = 4+(i*17%7);
      block.kind = 0;
      block.box(x,height*.5-.1,z,8,height,10,walls[i%walls.length],Math.atan2(-dx,-dz));
      block.box(x,height+.12,z,8.3,.34,10.3,'#ab8e76',Math.atan2(-dx,-dz));
    }
  }
  for (const [i,road] of joins.entries()) {
    if (!road) continue;
    const [x,z] = network.nodes[i], mesh = meshAt(x,z);
    mesh.kind = 1;
    const ring = k => [x+road.half*Math.cos(k*Math.PI/4),.013,z+road.half*Math.sin(k*Math.PI/4)];
    for (let k = 0; k < 8; k++) mesh.tri([x,.013,z],ring(k+1),ring(k),colors[road.kind]);
  }
  const models = [...tiles.values()].map(mesh => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < mesh.data.length; i += 10) {
      x0 = Math.min(x0,mesh.data[i]); x1 = Math.max(x1,mesh.data[i]);
      z0 = Math.min(z0,mesh.data[i+2]); z1 = Math.max(z1,mesh.data[i+2]);
    }
    return { model:upload(mesh),bounds:[x0,z0,x1,z1] };
  });
  const markers = ['#dcff31','#50ffe0'].map(color => {
    const mesh = new Mesh(4), radius = 6;
    const ring = (i,width) => [(radius-width)*Math.cos(i*Math.PI/18),.027,(radius-width)*Math.sin(i*Math.PI/18)];
    for (let i = 0; i < 36; i++) mesh.quad(ring(i,0),ring(i+1,0),ring(i+1,.37),ring(i,.37),color);
    for (const side of [-1,1]) {
      mesh.box(side*2.8,1.6,0,.17,3.2,.17,color);
      mesh.box(side*2.8,3.26,0,.51,.27,.51,color);
    }
    return upload(mesh);
  });
  return { terrain,models,markers };
}
