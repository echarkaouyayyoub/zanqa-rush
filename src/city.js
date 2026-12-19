// Street positions and the sprint clock are measured in metres and seconds.
globalThis.City = (() => {
  const cell = 96, checkpointRadius = 8;
  const key = (x,z) => `${x},${z}`;
  const bucket = (v) => Math.floor(v / cell);
  const clamp = (v, min, max) => Math.max(min, Math.min(max,v));
  const heading = (a,b) => Math.atan2(a[0]-b[0],a[1]-b[1]);

  function prepare(data) {
    const { nodes, edges } = data;
    const links = nodes.map(() => []), grid = new Map();
    let west = Infinity, north = Infinity, east = -Infinity, south = -Infinity;
    const roads = edges.map(([i,j,half,kind]) => {
      const a = nodes[i], b = nodes[j], dx = b[0]-a[0], dz = b[1]-a[1];
      links[i].push(j); links[j].push(i);
      const road = { i,j,a,b,half,kind,dx,dz,length2:dx*dx+dz*dz };
      const x0 = Math.min(a[0],b[0])-half, x1 = Math.max(a[0],b[0])+half;
      const z0 = Math.min(a[1],b[1])-half, z1 = Math.max(a[1],b[1])+half;
      west = Math.min(west,x0); east = Math.max(east,x1);
      north = Math.min(north,z0); south = Math.max(south,z1);
      for (let x = bucket(x0); x <= bucket(x1); x++) for (let z = bucket(z0); z <= bucket(z1); z++) {
        const tile = key(x,z);
        if (!grid.has(tile)) grid.set(tile,[]);
        grid.get(tile).push(road);
      }
      return road;
    });

    const seen = new Set(), components = [];
    for (let i = 0; i < nodes.length; i++) {
      if (seen.has(i) || links[i].length === 0) continue;
      const queue = [i];
      seen.add(i);
      for (let j = 0; j < queue.length; j++) for (const neighbor of links[queue[j]]) {
        if (seen.has(neighbor)) continue;
        seen.add(neighbor);
        queue.push(neighbor);
      }
      components.push(queue);
    }
    components.sort((a,b) => b.length-a.length);
    return { data, nodes, roads, links, grid, points:components[0] ?? [], bounds:[west,north,east,south] };
  }

  function roadsNear(network, x,z,radius) {
    const result = new Set();
    for (let i = bucket(x-radius); i <= bucket(x+radius); i++) {
      for (let j = bucket(z-radius); j <= bucket(z+radius); j++) {
        for (const road of network.grid.get(key(i,j)) ?? []) result.add(road);
      }
    }
    return result;
  }

  function onRoad(network,x,z) {
    for (const { a,dx,dz,length2,half } of network.grid.get(key(bucket(x),bucket(z))) ?? []) {
      const ox = x-a[0], oz = z-a[1];
      const t = clamp((ox*dx+oz*dz)/length2,0,1);
      if ((ox-dx*t)**2+(oz-dz*t)**2 <= (half-.55)**2) return true;
    }
    return false;
  }

  function create(network,paint,random=Math.random) {
    const pick = list => list[Math.floor(random()*list.length)];
    const first = pick(network.points), from = network.nodes[first];
    const distance = p => Math.hypot(network.nodes[p][0]-from[0],network.nodes[p][1]-from[1]);
    const choices = network.points.filter(p => p !== first && distance(p) >= 30);
    const nearby = choices.filter(p => distance(p) >= 300 && distance(p) <= 1800);
    const second = pick(nearby.length ? nearby : choices.length ? choices : network.points.filter(p => p !== first));
    const race = Sim.create([{ id:'me',name:'Toi',color:paint }]);
    race.city = { from:first,to:second,passed:false };
    const car = race.cars[0];
    const next = network.links[first].reduce((best,p) => distance(p) > distance(best) ? p : best);
    Object.assign(car,{ s:0,x:0,cityX:from[0],cityZ:from[1],heading:heading(from,network.nodes[next]),reverse:false });
    return race;
  }

  function target(network,city) {
    return network.nodes[city.passed ? city.from : city.to];
  }

  function step(network,race,input,dt) {
    if (race.phase === 'finished') return;
    race.time += dt;
    if (race.time < 0) return;
    race.phase = 'race';
    const c = race.cars[0], steer = clamp(Number(input.steer)||0,-1,1);
    if (input.gas) c.reverse = false;
    else if (input.brake && c.v < .35) c.reverse = true;
    c.brake = !!input.brake && !c.reverse;
    c.gas = c.reverse ? !!input.brake : !!input.gas;
    c.drift = !!input.drift && c.v > 10 && Math.abs(steer) > .25;
    c.boost = !!input.nitro && !c.reverse && !c.brake && c.charge > 1 && c.v > 6;
    c.charge = clamp(c.charge+dt*(c.boost ? -32 : c.drift ? 18 : 1.6),0,100);
    c.turn += (steer-c.turn)*(1-Math.exp(-dt*12));
    const direction = c.reverse ? -1 : 1;
    c.heading -= c.turn*direction*dt*Math.min(1,c.v/2)*(c.drift ? 2.45 : 1.95)/(1+c.v/37);
    const thrust = c.boost ? 21 : c.gas ? 12 : 0;
    const drag = (c.brake ? 28 : c.gas || c.boost ? 1 : 5)+.0048*c.v*c.v;
    c.v = clamp(c.v+(thrust-drag)*dt,0,c.reverse ? 9 : c.boost ? 62 : Math.max(43,c.v-9*dt));
    const travel = c.v*direction*dt;
    const x = c.cityX-Math.sin(c.heading)*travel, z = c.cityZ-Math.cos(c.heading)*travel;
    if (onRoad(network,x,z)) {
      c.cityX = x; c.cityZ = z;
      c.s += Math.abs(travel);
      c.grind = 0;
    } else {
      c.grind = Math.min(1,c.v/15);
      c.v *= .28;
    }

    const [tx,tz] = target(network,race.city);
    if (Math.hypot(c.cityX-tx,c.cityZ-tz) > checkpointRadius) return;
    if (race.city.passed) {
      c.finish = race.time;
      c.v = 0; c.gas = c.brake = c.boost = c.drift = false;
      race.phase = 'finished';
    } else {
      race.city.passed = true;
    }
  }

  const point = c => ({ x:c.cityX,y:0,z:c.cityZ,yaw:c.heading,fx:-Math.sin(c.heading),fz:-Math.cos(c.heading),slope:0 });
  const network = globalThis.ZanqaCityData?.edges.length ? prepare(globalThis.ZanqaCityData) : null;
  return { network,prepare,roadsNear,onRoad,create,target,step,point };
})();
