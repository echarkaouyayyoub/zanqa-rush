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
  assert.ok(a.stun>0&&a.stun<=.5&&a.yawKick===0);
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
  assert.deepEqual(a.glass,[0,0,0,2]);assert.deepEqual(b.glass,[0,0,2,0]);
  assert.ok(a.vx<0&&b.vx>0);
  assert.ok(b.x-a.x>=1.93-1e-8);
});

test('A hard hit mirrors its position across the two vehicles, including AI and lapped cars',()=>{
  function check(car,pane,origin) {
    const zone=3*pane+origin;
    assert.equal(car.impact.zone,zone);
    assert.equal(car.impact.pane,pane);
    assert.equal(car.impact.fracture,3);
    assert.deepEqual(car.glass,[0,1,2,3].map(i=>i===pane?3:0));
    assert.equal(car.origins[pane],origin);
    assert.equal(car.dents[zone],100);
    assert.ok(car.dents.every((depth,i)=>i===zone||!depth||(Math.floor(i/3)===pane&&depth<50)));
  }
  for(let index=0;index<3;index++) {
    const rear=grid({s:Sim.length-2.2,x:0,v:47},{s:2,x:(index-1)*1.45,v:14,bot:true});
    tick(rear);
    check(rear.cars[0],0,index);check(rear.cars[1],1,2-index);
    const side=grid({s:Sim.length-.3,x:-1,v:28,vx:13},{s:-.3+(1-index)*3,x:1,v:28,vx:-13});
    tick(side);
    check(side.cars[0],3,index);check(side.cars[1],2,2-index);
  }
});

test('Fast crossing trajectories damage the corner at first touch, before the centres align',()=>{
  const end=grid({s:10,x:0,v:47,vx:10},{s:14.01,x:.9,v:14,vx:-10});
  tick(end);
  assert.deepEqual(end.cars[0].dents.slice(0,3),[0,75,87]);
  assert.deepEqual(end.cars[1].dents.slice(3,6),[87,75,0]);
  const side=grid({s:Sim.length-.2,x:-.97,v:45,vx:13},{s:1.55,x:.97,v:18,vx:-13});
  tick(side);
  assert.deepEqual(side.cars[0].dents.slice(9),[84,78,0]);
  assert.deepEqual(side.cars[1].dents.slice(6,9),[0,78,84]);
});

test('Taps, dents and repeated blows progress to broken glass once per pane',()=>{
  const r=grid({},{}),[a,b]=r.cars;
  // Same closing speed on the last four blows, with separation between contacts.
  for(const [speed,depth,stage,fracture] of [
    [2,0,0,0],[10,10,0,0],[20,54,1,1],[20,77,2,2],[20,88,3,3],[20,94,3,0]
  ]) {
    Object.assign(a,{s:10,x:0,v:14+speed,vx:0});
    Object.assign(b,{s:14.01,x:0,v:14,vx:0});
    tick(r);
    for(const [car,pane] of [[a,0],[b,1]]) {
      assert.equal(car.dents[pane*3+1],depth);
      assert.equal(car.glass[pane],stage);
      assert.equal(car.impact.pane,fracture?pane:-1);
      assert.equal(car.impact.fracture,fracture);
    }
    b.s+=18;tick(r);
  }
  const fresh=grid({},{}).cars[0];
  assert.deepEqual(fresh.dents,Array(12).fill(0));
  assert.deepEqual(fresh.glass,[0,0,0,0]);
  assert.deepEqual(fresh.origins,[1,1,1,1]);
});

test('Tyre-limited steering dents the leading corner; a severe slide breaks the side glass',()=>{
  const r=grid({}),[c]=r.cars;
  for(let i=0;i<280&&!c.hit;i++)tick(r,{0:{gas:true,steer:i>=150?1:0}});
  assert.equal(c.impact.zone,9);
  assert.deepEqual(c.dents.slice(9),[26,6,0]);
  assert.deepEqual(c.glass,[0,0,0,0]);
  const hard=grid({s:5,x:7.54,v:34,vx:14,heading:.25});
  tick(hard);
  assert.equal(hard.cars[0].impact.zone,9);
  assert.deepEqual(hard.cars[0].dents.slice(9),[74,18,0]);
  assert.deepEqual(hard.cars[0].glass,[0,0,0,3]);
  assert.deepEqual(hard.cars[0].origins,[1,1,1,0]);
  const glance=grid({s:5,x:7.54,v:34,vx:6});
  tick(glance);
  assert.equal(glance.cars[0].impact.zone,10);
  assert.deepEqual(glance.cars[0].dents.slice(9),[3,11,3]);
  assert.deepEqual(glance.cars[0].glass,[0,0,0,0]);
});

test('A continuous scrape makes just one impact until the car moves away',()=>{
  const r=grid({s:5,x:7.5,v:34,vx:8,turn:1});
  const [a]=r.cars;
  for(let i=0;i<100;i++)tick(r,{0:{gas:true,steer:1}});
  assert.equal(a.hit,1);assert.ok(a.grind>.1);
  assert.equal(a.impact.kind,'wall');assert.equal(a.impact.x,Sim.half);
  assert.deepEqual(a.dents.slice(9),[5,21,5]);
  assert.deepEqual(a.glass,[0,0,0,0]);
  assert.equal(a.stun,0);
  for(let i=0;i<40;i++)tick(r,{0:{gas:true,steer:-1}});
  assert.equal(a.grind,0);
  for(let i=0;i<100&&! (a.hit>1);i++)tick(r,{0:{gas:true,steer:1}});
  assert.equal(a.hit,2);
});

test('Human controls and four bots follow the native 60 Hz reference replays',()=>{
  const manual=Sim.create([{id:'driver'}]);
  for(let i=0;i<1080;i++)tick(manual,{driver:{gas:true,steer:Math.sin(i/64),nitro:i>420&&i<495,drift:i>=600&&i<890,brake:i>900&&i<930}});
  const [c]=manual.cars;
  assert.equal(c.hit,4);
  assert.deepEqual(c.dents,[0,0,0,0,0,0,100,28,0,0,0,0]);
  assert.deepEqual(c.glass,[0,0,3,0]);
  for(const [key,value] of Object.entries({s:300.1042515584122,x:-4.338623970040643,v:26.782839536109666,heading:-0.24328328818707115,steerAngle:0.003661346264211962,yawRate:0.021467838184753237,pitch:0.023427017174163393,roll:5.9269991241714176e-05,ride:-0.007590421473493467,wheelDistance:305.2186011644185}))
    assert.ok(Math.abs(c[key]-value)<1e-6,key);
  const r=Sim.create([0,1,2,3].map(i=>({id:String(i),bot:true})));
  for(let i=0;i<9036;i++)tick(r);
  assert.equal(r.impactSeq,0);assert.equal(r.phase,'finished');
  assert.deepEqual(r.cars.map(c=>c.hit),[0,0,0,0]);
  const expected=[143.4694328414934,143.8238456953607,147.5890593611835,147.05774009374457];
  r.cars.forEach((car,i)=>assert.ok(Math.abs(car.finish-expected[i])<1e-6));
});
