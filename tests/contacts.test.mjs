import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/sim.js';

const tick=(race,input={})=>Sim.step(race,input,1/60);
function grid(...positions) {
  const race=Sim.create(positions.map((_,i)=>({id:String(i),color:Sim.colors[i]})));
  race.time=0;
  race.cars.forEach((c,i)=>Object.assign(c,positions[i]));
  return race;
}

test('A rear hit across the timing line transfers speed and interrupts nitro only briefly',()=>{
  const r=grid({s:Sim.length-2.2,x:0,v:47},{s:2,x:0,v:14});
  const [a,b]=r.cars;
  tick(r,{0:{gas:true,nitro:true}});
  assert.equal(r.impactSeq,1);
  assert.equal(a.impact.kind,'car');
  assert.equal(a.impact.id,b.impact.id);
  assert.equal(a.impact.end,1);assert.equal(b.impact.end,-1);
  assert.equal(a.impact.power,1);assert.equal(a.boost,false);
  assert.ok(a.stun>0&&a.stun<=.5&&Math.abs(a.yawKick)>0);
  assert.ok(b.v>14&&a.v<47);
  for(let i=0;i<36;i++)tick(r,{0:{gas:true,nitro:true},1:{gas:true}});
  assert.equal(a.stun,0);assert.equal(a.boost,true);
  assert.equal(r.impactSeq,1);
});

test('A sideswipe is distinct from a rear hit and both participants share the event',()=>{
  const r=grid({s:50,x:-1,v:28,vx:8},{s:50,x:1,v:28,vx:-8});
  tick(r);
  const [a,b]=r.cars;
  assert.equal(a.impact.end,0);
  assert.equal(a.impact.side,1);assert.equal(b.impact.side,-1);
  assert.equal(a.impact.id,b.impact.id);
  assert.ok(a.vx<0&&b.vx>0);
  assert.ok(b.x-a.x>=1.93-1e-8);
});

test('A continuous scrape makes just one impact until the car moves away',()=>{
  const r=grid({s:5,x:7.5,v:34,vx:8,turn:1});
  const [a]=r.cars;
  for(let i=0;i<100;i++)tick(r,{0:{gas:true,steer:1}});
  assert.equal(a.hit,1);assert.ok(a.grind>.1);
  assert.equal(a.impact.kind,'wall');assert.equal(a.impact.x,Sim.half);
  assert.equal(a.stun,0);
  for(let i=0;i<40;i++)tick(r,{0:{gas:true,steer:-1}});
  assert.equal(a.grind,0);
  for(let i=0;i<65;i++)tick(r,{0:{gas:true,steer:1}});
  assert.equal(a.hit,2);
});

test('Human controls and four bots follow the native 60 Hz reference replays',()=>{
  const manual=Sim.create([{id:'driver'}]);
  for(let i=0;i<1080;i++)tick(manual,{driver:{gas:true,steer:Math.sin(i/64),nitro:i>420&&i<495,drift:i>=600&&i<890,brake:i>900&&i<930}});
  const [c]=manual.cars;
  assert.equal(c.hit,4);
  assert.ok(Math.abs(c.s-291.81853513590534)<1e-6);
  const r=Sim.create([0,1,2,3].map(i=>({id:String(i),bot:true})));
  for(let i=0;i<5976;i++)tick(r);
  assert.equal(r.impactSeq,4);assert.equal(r.phase,'finished');
  assert.deepEqual(r.cars.map(c=>c.hit),[2,2,2,2]);
  const expected=[89.427903287197,91.6860458809213,94.0887009527145,96.59120638370028];
  r.cars.forEach((car,i)=>assert.ok(Math.abs(car.finish-expected[i])<1e-6));
});
