import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../src/sim.js'
const dt=1/60,width=1.93,length=4,edge=Sim.half-1.05;
function race(positions){
  const r=Sim.create(positions.map((_,i)=>({id:String(i),bot:false})));
  r.time=0; r.cars.forEach((c,i)=>Object.assign(c,positions[i]));
  return r;
}
const tick=r=>Sim.step(r,{},dt);
const gap=(a,b)=>Math.abs(Sim.wrap(b.s-a.s+Sim.length/2,Sim.length)-Sim.length/2);
function checkPairs(r){
  for(let i=0;i<r.cars.length;i++)for(let j=i+1;j<r.cars.length;j++){
    const a=r.cars[i],b=r.cars[j];
    assert.ok(gap(a,b)>=length-1e-7||Math.abs(a.x-b.x)>=width-1e-7,`overlap ${i},${j}: ${gap(a,b)} ${Math.abs(a.x-b.x)}`);
  }
  for(const car of r.cars) assert.ok(Math.abs(car.x)<=edge+1e-9);
}
test('Two co-moving cars separate without a fake hit or glass damage',()=>{
  const initial=[{s:20,x:0,v:20},{s:23.8,x:0,v:20}],r=race(initial);
  for(let i=0;i<60;i++){tick(r);checkPairs(r);}
  assert.ok(gap(...r.cars)>=4-1e-7);
  assert.equal(r.impactSeq,0);
  for(const c of r.cars)assert.ok(c.dents.every(d=>d===0));
});
test('Four-car longitudinal chains and cars against the road edge fully separate',()=>{
  for(const initial of [
    Array.from({length:4},(_,i)=>({s:20+3.8*i,x:0,v:20})),
    Array.from({length:4},(_,i)=>({s:20,x:edge,v:0})),
    Array.from({length:4},(_,i)=>({s:20+.5*i,x:0,v:0}))
  ]){
    const r=race(initial);tick(r);checkPairs(r);
    assert.equal(r.impactSeq,0);
  }
});
test('Position-only projection is seam-safe and cannot earn/skip a tile',()=>{
  const seam=race([{s:Sim.length-1.9,x:0,v:0},{s:1.9,x:0,v:0}]);
  tick(seam);checkPairs(seam);
  assert.ok(seam.cars[0].s<Sim.length&&seam.cars[1].s>=0);
  assert.equal(seam.cars[0].split,0);
  const tile=Sim.tiles[0],r=race([{s:tile.s+.01,x:tile.x,v:0},{s:tile.s+3.81,x:tile.x,v:0}]);
  tick(r);checkPairs(r);
  for(const c of r.cars){
    assert.ok(c.s>=tile.s&&c.s<Sim.tiles[1].s);
    assert.equal(c.tile,-1);assert.equal(c.split,0);
  }
  assert.equal(r.impactSeq,0);
});
test('Rear impacts transfer momentum without inventing spin or energy',()=>{
  const initial=[{s:40,x:0,v:34},{s:44.01,x:0,v:12}],r=race(initial);
  const alone=initial.map(p=>race([p]));
  alone.forEach(tick);tick(r);
  checkPairs(r);assert.equal(r.impactSeq,1);
  const before=alone.map(r=>r.cars[0]),after=r.cars;
  for(const k of ['v','vx'])
    assert.ok(Math.abs(after.reduce((s,c)=>s+c[k],0)-before.reduce((s,c)=>s+c[k],0))<1e-7,`momentum on ${k}`);
  const energy=cars=>cars.reduce((s,c)=>s+c.v*c.v+c.vx*c.vx,0);
  assert.ok(energy(after)<energy(before));
  assert.ok(after[0].v<before[0].v&&after[1].v>before[1].v);
  assert.ok(Math.abs(after[0].yawKick)<1e-9&&Math.abs(after[1].yawKick)<1e-9);
  for(let i=0;i<12;i++){tick(r);checkPairs(r);}
  assert.equal(r.impactSeq,1);
});

test('A packed marker interval resolves sideways without jumping markers',()=>{
  const tile=Sim.tiles[0],r=race([.05,2.5,5,7.5].map(s=>({s:tile.s+s,x:tile.x,v:0})));
  tick(r);checkPairs(r);
  for(const c of r.cars){
    assert.ok(c.s>=tile.s&&c.s<Sim.tiles[1].s);
    assert.ok(Math.abs(c.x-tile.x)<=width+1e-7);
    assert.equal(c.tile,-1);
  }
  assert.equal(r.impactSeq,0);
});

test('The road envelope stays stable on curved sections with nonzero chassis heading',()=>{
  const r=race([366,369.8].map(s=>({s,x:0,v:25,vx:4.5,heading:.18})));
  tick(r);checkPairs(r);
  assert.equal(r.impactSeq,0);
  assert.ok(r.cars.every(c=>Number.isFinite(c.heading)&&Math.abs(c.heading)>.1));
});

test('An offset sideswipe induces bounded physical yaw and permits a later new impact',()=>{
  const initial=[{s:60,x:-1,v:28,vx:10,heading:.10},{s:61.2,x:1,v:27,vx:-10,heading:-.10}];
  const r=race(initial),alone=initial.map(p=>race([p]));
  alone.forEach(tick);tick(r);checkPairs(r);
  assert.equal(r.impactSeq,1);
  for(let i=0;i<2;i++){
    const c=r.cars[i],delta=c.yawRate-alone[i].cars[0].yawRate;
    assert.equal(c.impact.end,0);
    assert.ok(delta<-.1&&delta>=-.75-1e-7);
  }
  assert.ok(r.cars[0].vx<0&&r.cars[1].vx>0);
  r.cars[1].s+=18;tick(r);
  r.cars.forEach((c,i)=>Object.assign(c,initial[i],{yawRate:0,steerAngle:0}));
  tick(r);checkPairs(r);
  assert.equal(r.impactSeq,2);
});
