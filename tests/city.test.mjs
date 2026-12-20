import test from 'node:test';
import assert from 'node:assert/strict';
import { importCity } from '../tools/import-city.mjs';
import '../src/sim.js';
import '../src/el-jadida-data.js';
import '../src/city.js';

const { City, Sim } = globalThis;

test('import preserves shared OSM junctions, alleys and pedestrian paths', () => {
  const p = (lat,lon) => ({lat,lon});
  const a = p(33.24,-8.51), b = p(33.24,-8.50), c = p(33.245,-8.50), d = p(33.245,-8.49);
  const way = (id,nodes,geometry,tags) => ({type:'way',id,nodes,geometry,tags});
  const snapshot = { elements:[
    way(10,[1,2],[a,b],{highway:'secondary'}),
    way(20,[2,3],[b,c],{highway:'service',service:'alley'}),
    way(30,[3,4],[c,d],{highway:'footway',width:'1.5'}),
    way(40,[4,5],[d,p(33.23,-8.49)],{highway:'service',access:'private'}),
    way(50,[1,6],[a,p(33.23,-8.51)],{highway:'construction'}),
    way(60,[1,7],[a,p(33.23,-8.52)],{natural:'coastline'}),
    way(70,[11,12],[b,c],{highway:'cycleway'})
  ] };
  const data = importCity(snapshot);
  assert.deepEqual(data.ways,[10,20,30,70]);
  assert.deepEqual(data.edges.map(road=>road[3]),[2,0,0,0]);
  assert.equal(data.edges[0][1],data.edges[1][0]);
  assert.notEqual(data.edges[3][0],data.edges[1][0]);
  assert.equal(data.edges[2][2],1.9);
  assert.equal(data.coast.length,1);
  assert.deepEqual(City.prepare(data).points,[0,1,2,3]);
  assert.throws(()=>importCity({...snapshot,remark:'incomplete'}),/incomplet/);
});

const network = City.prepare({nodes:[[0,0],[0,-430],[120,-430],[500,500],[500,650]],
  edges:[[0,1,3,1],[1,2,1.9,0],[3,4,5,2]],coast:[]});

test('the countdown and a complete A–B–A drive validate in order', () => {
  const race = City.create(network,Sim.colors[0],()=>0);
  const car = race.cars[0], dt = 1/60;
  assert.deepEqual(race.city,{from:0,to:1,passed:false});
  City.step(network,race,{gas:true},dt);
  assert.equal(car.cityZ,0);
  assert.equal(car.finish,null);
  for(let i=0;i<2000 && !race.city.passed;i++) City.step(network,race,{gas:true},dt);
  assert.equal(race.city.passed,true);
  assert.equal(car.finish,null);
  for(let i=0;i<5000 && race.phase!=='finished';i++) City.step(network,race,{brake:true},dt);
  assert.equal(race.phase,'finished');
  assert.ok(car.finish>0);
  assert.ok(Math.abs(car.cityZ)<=8);
});

test('path width constrains driving, while repeated draws stay connected', () => {
  assert.equal(City.onRoad(network,30,-430),true);
  assert.equal(City.onRoad(network,30,-427),false);
  const large = City.network ?? network;
  let value = 1500;
  const random = () => (value = (Math.imul(1664525,value)+1013904223)>>>0)/2**32;
  const pairs = new Set(), connected = new Set(large.points);
  for(let i=0;i<40;i++) {
    const race = City.create(large,Sim.colors[0],random);
    const { from,to } = race.city;
    assert.notEqual(from,to);
    assert.ok(connected.has(from) && connected.has(to));
    assert.ok(City.onRoad(large,race.cars[0].cityX,race.cars[0].cityZ));
    pairs.add(`${from}:${to}`);
  }
  assert.ok(pairs.size>=3);
});

test('vehicle profiles, continuous world velocity and load transfer give plausible acceleration and braking', () => {
  const straight=City.prepare({nodes:[[0,0],[0,-2000],[0,2000]],edges:[[0,1,8,2],[0,2,8,2]]}),dt=1/60;
  const profiles=['golf','m3','mustang','zr27'];
  const times=[297,222,228,163],distances=[74.135188,54.529469,56.221488,41.102446];
  const braking=[152,138,146,137],brakeDistances=[34.802024,31.516936,33.269379,31.246255];
  for(let i=0;i<profiles.length;i++){
    const race=City.create(straight,Sim.colors[0],()=>0,profiles[i],0,{from:0,to:1});
    const c=race.cars[0];race.time=0;
    let n=0;
    while(c.v<100/3.6&&n<600){City.step(straight,race,{gas:true},dt);n++;}
    assert.equal(n,times[i]);assert.ok(Math.abs(c.s-distances[i])<.015);
    assert.ok(c.pitch>.005&&c.wheelDistance>30);
    const before=c.s;n=0;
    while(c.v>.36&&n<1000){City.step(straight,race,{brake:true},dt);n++;}
    assert.equal(n,braking[i]);assert.ok(Math.abs(c.s-before-brakeDistances[i])<.015);
    assert.ok(!c.reverse&&c.pitch<-.03);
    for(let j=0;j<150;j++)City.step(straight,race,{brake:true},dt);
    assert.ok(c.reverse&&c.worldVZ>1);
  }
  const turn=City.create(straight,Sim.colors[0],()=>0,'golf',0,{from:0,to:1});
  turn.time=0;
  for(let i=0;i<100;i++)City.step(straight,turn,{gas:true,steer:.16},dt);
  const c=turn.cars[0];
  assert.ok(Math.abs(c.cityX-1.1157182261)<.003);
  assert.ok(Math.abs(c.cityZ+9.0739537457)<.003);
  assert.ok(Math.abs(c.heading+.2153529239)<.0001);
  assert.ok(c.steerAngle>.025&&c.roll>.004);
  assert.ok(City.onRoad(straight,7.2,-100));
  assert.ok(City.footprint(straight,c,7.2,-100,0).gap<0);
});

test('full real city supports three opponents with ranked independent A–B–A results',()=>{
  const n=City.network,r=City.create(n,Sim.colors[0],()=>.42,'m3',3,{from:11014,to:11974});
  r.time=0;
  // Only the AI is under test: neutralize the stationary player obstacle.
  r.cars[0].finish=0;
  assert.equal(r.cars.length,4);
  for(let i=0;i<39000&&!r.cars.every(c=>c.finish!==null);i++){
    City.step(n,r,{},1/60);r.cityGrace=0;
    if(i%60===0)for(const c of r.cars)if(c.finish===null){
      assert.ok(City.footprint(n,c).gap>=-.02);
      assert.ok(Number.isFinite(c.cityRemaining));
    }
  }
  for(const c of r.cars.slice(1))assert.ok(c.cityPassed&&c.finish!==null);
  const results=City.rank(n,r);
  assert.equal(results.length,4);assert.ok(results.every((c,i)=>i===0||c.finish>=results[i-1].finish));
});

test('rivals do not stall when both reverse at a real junction',()=>{
  const n=City.network,r=City.create(n,Sim.colors[0],()=>.42,'m3',3,{from:32288,to:12760});
  r.time=0;r.cars[0].finish=0;
  for(let i=0;i<36000&&!r.cars.every(c=>c.finish!==null);i++){
    City.step(n,r,{},1/60);r.cityGrace=0;
  }
  for(const c of r.cars.slice(1))assert.ok(c.cityPassed&&c.finish!==null,'all rivals escape junctions');
});

test('speed-aware rack and tyre acceleration cap reduce yaw at highway speed without steering inversion',()=>{
  const n=City.prepare({nodes:[[0,0],[0,-5000],[0,5000]],edges:[[0,1,150,2],[0,2,150,2]]});
  const peaks=[];
  for(const speed of [100/3.6,45,60]){
    const r=City.create(n,Sim.colors[0],()=>0,'m3',0,{from:0,to:1}),c=r.cars[0];
    r.time=0;Object.assign(c,{v:speed,worldVX:0,worldVZ:-speed});
    let yaw=0;
    for(let i=0;i<90;i++){
      const v=Math.hypot(c.worldVX,c.worldVZ);
      City.step(n,r,{steer:i<30?1:0},1/60);
      yaw=Math.max(yaw,Math.abs(c.yawRate));
      assert.ok(Math.abs(c.yawRate)*v<=Sim.models.m3.grip*.85+1e-5);
    }
    assert.ok(c.cityX>0&&c.heading<0,'right key turns right on north-up map');
    assert.ok(Math.abs(c.yawRate)<.001&&Math.abs(c.steerAngle)<.001);
    assert.equal(c.hit,0);
    peaks.push(yaw*180/Math.PI);
  }
  assert.ok(peaks[0]<20&&peaks[2]<9&&peaks[2]<peaks[0]*.5,peaks.join(','));
});

test('wide cartographic roads expose a traversable shoulder and permit collision-free overtaking',()=>{
  const data={id:'el-jadida-city-fixture',nodes:[[0,0],[0,-1000],[0,1000],[30,0],[30,-1000],[60,0],[60,-1000]],
    edges:[[0,1,1.9,0],[0,2,1.9,0],[3,4,3.5,1],[5,6,4,2]]};
  const n=City.prepare(data);
  assert.deepEqual(n.roads.map(r=>r.sourceHalf),data.edges.map(e=>e[2]));
  assert.deepEqual(n.roads.map(r=>r.pavedHalf),[2.9,2.9,4.75,6.25]);
  assert.deepEqual(n.roads.map(r=>r.half),[3.3,3.3,5.4,7]);
  const r=City.create(n,Sim.colors[0],()=>0,'golf',1,{from:0,to:1});r.time=0;
  const [leader,bot]=r.cars;
  Object.assign(leader,{cityX:0,cityZ:-50,v:8,worldVX:0,worldVZ:-8,heading:0});
  Object.assign(bot,{cityX:0,cityZ:-27,v:15,worldVX:0,worldVZ:-15,heading:0});
  let passed=false;
  for(let i=0;i<600;i++){
    City.step(n,r,{gas:leader.v<8},1/60);
    assert.ok(City.footprint(n,leader).gap>=-.008&&City.footprint(n,bot).gap>=-.008);
    if(bot.cityZ<leader.cityZ-8){passed=true;break;}
  }
  assert.ok(passed,'AI must safely pass slower player');
  assert.equal(bot.hit+leader.hit,0);
  // Motorsport shoulder remains legal at an adapted road edge.
  const c=City.create(n,Sim.colors[0],()=>0,'golf',0,{from:0,to:1}).cars[0];
  c.cityX=2.4;c.cityZ=-100;c.heading=0;
  assert.ok(City.footprint(n,c).gap>=0);
  assert.ok(City.onRoad(n,3.15,-100));
  assert.ok(!City.onRoad(n,3.31,-100));
  c.cityX=2.6;
  assert.ok(City.footprint(n,c).gap<0);
  const coasting=[0,2.4].map(cityX=>{
    const r=City.create(n,Sim.colors[0],()=>0,'golf',0,{from:0,to:1}),car=r.cars[0];
    r.time=0;Object.assign(car,{cityX,cityZ:-100,heading:0,v:20,worldVX:0,worldVZ:-20});
    for(let i=0;i<60;i++)City.step(n,r,{},1/60);
    assert.equal(car.hit,0);
    return car;
  });
  assert.equal(coasting[0].roadShoulder,0);
  assert.ok(coasting[1].roadShoulder>.1&&coasting[1].v<coasting[0].v-.15);
});


test('surface tags match graph edges, and four tyres blend traction and rolling resistance',()=>{
  const kinds=['asphalt','paving_stones','gravel','ground','sand','concrete:plates'];
  const n=City.prepare({nodes:[[0,0],[0,-500],[0,-1000],[50,0],[50,-500]],edges:[[0,1,5,1],[1,2,5,1],[3,4,5,1]],roads:[{points:[[0,-500],[0,-1000]],surface:'sett'},{points:[[50,0],[50,-500]],surface:'gravel'}]});
  assert.deepEqual(n.roads.map(r=>r.surface),['asphalt','paving','gravel']);
  const r=City.create(n,Sim.colors[0],()=>0,'golf',0,{from:0,to:2}),c=r.cars[0];
  r.time=0;Object.assign(c,{cityZ:-500,cityX:0,heading:0});
  for(let i=0;i<60;i++)City.step(n,r,{},1/60);
  assert.ok(c.roadGrip>.83&&c.roadGrip<1,'both axles straddle the surface seam');
  assert.ok(c.roadRoughness>.2&&c.roadRoughness<.5);
  const samples=kinds.map(surface=>{
    const n=City.prepare({nodes:[[0,0],[0,-1000]],edges:[[0,1,6,1,surface]]});
    const r=City.create(n,Sim.colors[0],()=>0,'golf',0,{from:0,to:1}),c=r.cars[0];
    r.time=0;Object.assign(c,{cityZ:-100,heading:0,v:20,worldVX:0,worldVZ:-20});
    for(let i=0;i<60;i++)City.step(n,r,{},1/60);
    return c;
  });
  assert.deepEqual(samples.map(c=>c.roadSurface),['asphalt','paving','gravel','dirt','sand','concrete']);
  assert.ok(samples[0].v>samples[2].v&&samples[2].v>samples[4].v);
  assert.ok(samples[0].roadGrip>samples[1].roadGrip&&samples[1].roadGrip>samples[4].roadGrip);
});

test('checkpoint cannot be earned from a nearby parallel street',()=>{
  const n=City.prepare({nodes:[[0,0],[0,-100],[6,-100],[6,0]],edges:[[0,1,2.7,1],[0,3,3,1],[3,2,2.7,1]]});
  const r=City.create(n,Sim.colors[0],()=>0,'golf',0,{from:0,to:1}),c=r.cars[0];
  r.time=0;Object.assign(c,{cityX:6,cityZ:-99,heading:0});
  City.step(n,r,{},1/60);
  assert.equal(c.cityPassed,false);
  Object.assign(c,{cityX:0,cityZ:-94,heading:0});
  City.step(n,r,{},1/60);
  assert.equal(c.cityPassed,true);
});

test('AI anticipates turnaround instead of entering B at avenue speed',()=>{
  const nodes=[[0,0],[0,-200],[0,-400],[100,-200],[100,0]];
  const n=City.prepare({nodes,edges:[[0,1,8,2],[1,2,8,2],[1,3,8,2],[3,4,8,2],[4,0,8,2]]});
  const r=City.create(n,Sim.colors[0],()=>0,'golf',1,{from:0,to:1}),c=r.cars[1];
  r.time=0;r.cars[0].finish=0;
  Object.assign(c,{cityX:0,cityZ:-158,heading:0,v:20,worldVX:0,worldVZ:-20});
  for(let i=0;i<900&&!c.cityPassed;i++){City.step(n,r,{},1/60);r.cityGrace=0;}
  assert.ok(c.cityPassed,'arrives at B');
  assert.ok(c.v<9,`crosses B at ${c.v} m/s`);
  assert.equal(c.hit,0);
});
