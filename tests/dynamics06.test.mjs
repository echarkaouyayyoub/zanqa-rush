import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../src/sim.js';
const DT=1/60;
const race=v=>{
  const r=Sim.create([{id:'a'}]);r.time=0;Object.assign(r.cars[0],{s:20,v,x:0});
  return r;
};
function ticks(r,input,n){
  for(let i=0;i<n;i++)Sim.step(r,{a:input},DT);
  return r.cars[0];
}
function worldVelocity(c){
  const p=Sim.point(c.s);
  return [c.v*p.fx-c.vx*p.fz,c.v*p.fz+c.vx*p.fx];
}
test('Stationary steering changes wheel angle without translating or swivelling the chassis',()=>{
  const c=ticks(race(0),{steer:1},60);
  assert.ok(c.steerAngle>.4&&c.steerAngle<=.48);
  assert.equal(c.heading,0);assert.equal(c.s,20);assert.equal(c.x,0);assert.equal(c.wheelDistance,0);
});
test('Inertial high-speed steering limits the peak force and unwinds the real heading progressively',()=>{
  const r=race(35),c=r.cars[0];
  let previous=worldVelocity(c),peak=0;
  for(let i=0;i<30;i++){
    ticks(r,{steer:1},1);
    const now=worldVelocity(c);
    peak=Math.max(peak,Math.hypot(now[0]-previous[0],now[1]-previous[1])/DT);
    previous=now;
  }
  assert.ok(peak<12&&peak>8);
  assert.ok(c.heading>.1&&c.vx>3&&c.x>.6&&c.hit===0);
  assert.ok(Math.abs(Math.atan2(c.vx,c.v)-c.heading)<.06);
  const heading=c.heading;
  ticks(r,{steer:0},1);
  assert.ok(Math.abs(c.heading-heading)<.025);
  ticks(r,{steer:0},50);
  assert.ok(Math.abs(c.heading)<.05&&Math.abs(c.vx)<1);
});
test('Shared friction ellipse makes hard corner braking take longer than straight braking',()=>{
  const stop=steer=>{
    const r=race(100/3.6),c=r.cars[0];
    let n=0;
    while(Math.hypot(c.v,c.vx)>.05&&n<400){ticks(r,{steer,brake:true,gas:true},1);n++;}
    assert.equal(c.hit,0);
    return {n,d:c.s-20};
  };
  const a=stop(0),b=stop(1);
  assert.ok(a.d>29&&a.d<34);
  assert.ok(b.n>a.n&&b.d>a.d+2);
});
test('A deliberate drift visibly separates body heading from its inertial direction of travel',()=>{
  const normal=ticks(race(28),{steer:1},45),drift=ticks(race(28),{steer:1,drift:true},45);
  const slip=c=>Math.abs(Math.atan2(c.vx,c.v)-c.heading);
  assert.ok(slip(normal)<.04&&slip(drift)>.12);
  assert.ok(normal.hit===0&&drift.hit===0&&drift.drift);
});
test('Coasting preserves momentum instead of applying the service brake automatically',()=>{
  const c=ticks(race(35),{},120);
  assert.ok(c.v>29&&c.v<32&&c.s>80);
});
