import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../src/sim.js';
const dt=1/60;
function race(v=0,dents=[]) {
  const r=Sim.create([{id:'a'}]);r.time=0;
  Object.assign(r.cars[0],{s:20,x:0,v});dents.forEach(([i,d])=>r.cars[0].dents[i]=d);
  return r;
}
const step=(r,input)=>Sim.step(r,{a:input},dt);
test('Sports-arcade brake wins over throttle and stops from 100 in a measured distance',()=>{
  const r=race(100/3.6),c=r.cars[0];
  let count=0;
  while(c.v>0&&count<250){step(r,{gas:true,brake:true,nitro:true});count++;assert.ok(!c.gas&&!c.boost);}
  assert.equal(count,138);
  assert.ok(Math.abs(c.s-20-31.18094897389212)<1e-6);
  assert.ok(c.pitch<-.02);
  const wheels=c.wheelDistance;
  for(let i=0;i<90;i++)step(r,{brake:true});
  assert.ok(Math.abs(c.pitch)<.0001&&Math.abs(c.ride)<.0001);
  assert.equal(c.wheelDistance,wheels);
});
test('Severe front and side damage reduces performance, glancing scratches do not',()=>{
  const good=race(8),small=race(8,[[1,20]]),bad=race(8,[[1,100]]);
  for(let i=0;i<170;i++)for(const r of [good,small,bad])step(r,{gas:true});
  assert.equal(small.cars[0].v,good.cars[0].v);
  assert.ok(bad.cars[0].v<good.cars[0].v*.88);
  assert.ok(Math.abs(Sim.condition(bad.cars[0]).power-.68)<1e-9);
  const side=race(20,[[9,100]]),c=side.cars[0];
  assert.equal(Sim.condition(c).grip,.76);
  for(let i=0;i<25;i++)step(side,{gas:true});
  assert.ok(c.x>0);
  assert.deepEqual(Sim.condition(race().cars[0]),{power:1,grip:1,drag:0,pull:0,front:0,rear:0,left:0,right:0});
});
test('Damped physical presentation rolls outwards, remains bounded and has clearance',()=>{
  const r=race(26),c=r.cars[0];
  for(let i=0;i<30;i++)step(r,{gas:true,steer:1});
  assert.ok(c.roll>0&&c.pitch>0);
  for(let i=0;i<300;i++){
    step(r,{gas:i%70<35,brake:i%70>=35,steer:Math.sin(i/15),drift:i%80>35});
    assert.ok([c.pitch,c.roll,c.ride,c.wheelDistance].every(Number.isFinite));
    assert.ok(Math.abs(c.pitch)<=.045&&Math.abs(c.roll)<=.045&&c.ride<=.066);
    assert.ok(c.ride>=Math.abs(c.pitch)*2.3+Math.abs(c.roll)*1.08-.115-1e-9);
  }
});
test('Braking while steering gives slower lateral tyre response than coasting',()=>{
  const a=race(35),b=race(35);
  for(let i=0;i<6;i++){step(a,{steer:1});step(b,{steer:1,brake:true});}
  assert.ok(b.cars[0].vx<a.cars[0].vx);
});
