// Deterministic, non-interactive telemetry. Pass an alternative sim.js to compare
// a historical version with this one without modifying or rebuilding the game.
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const file=process.argv[2]?resolve(process.argv[2]):fileURLToPath(new URL('../src/sim.js',import.meta.url));
const ctx={};vm.runInNewContext(readFileSync(file,'utf8'),ctx,{filename:file});
const Sim=ctx.Sim, dt=1/60;
const tick=(race,input={})=>Sim.step(race,input,dt);
const race=positions=>{
  const r=Sim.create(positions.map((_,i)=>({id:String(i),color:Sim.colors[i]})));
  r.time=0;r.cars.forEach((c,i)=>Object.assign(c,positions[i]));return r;
};
const speed=c=>Math.hypot(c.v,c.vx);
function vec(c){
  const p=Sim.point(c.s);
  return [c.v*p.fx-c.vx*p.fz,c.v*p.fz+c.vx*p.fx];
}
function braking(steer){
  const r=race([{s:20,x:0,v:100/3.6}]),c=r.cars[0],start=vec(c);
  let frames=0,travel=0,last=Sim.point(c.s,c.x),maxAccel=0,previous=start;
  while(speed(c)>.05&&frames<600){
    tick(r,{'0':{brake:true,steer}});
    const p=Sim.point(c.s,c.x);
    travel+=Math.hypot(p.x-last.x,p.z-last.z);last=p;
    const w=vec(c);if(!c.hit)maxAccel=Math.max(maxAccel,Math.hypot(w[0]-previous[0],w[1]-previous[1])/dt);
    previous=w;frames++;
  }
  return {seconds:frames*dt,stationMetres:c.s-20,travelMetres:travel,x:c.x,speed: speed(c),hits:c.hit,maxAccel};
}
function turning(){
  const r=race([{s:20,x:0,v:35}]),c=r.cars[0];let previous=vec(c),peak=0,peakSide=0;
  const samples=[];
  for(let i=0;i<30;i++){
    tick(r,{'0':{steer:1}});
    const w=vec(c),p=Sim.point(c.s),ax=(w[0]-previous[0])/dt,az=(w[1]-previous[1])/dt;
    if(!c.hit){peak=Math.max(peak,Math.hypot(ax,az));peakSide=Math.max(peakSide,Math.abs(-ax*p.fz+az*p.fx));}
    previous=w;
    if(i%5===4)samples.push({time:(i+1)*dt,speed:speed(c),heading:c.heading??null,steerAngle:c.steerAngle??null,x:c.x,vx:c.vx});
  }
  return {peak,peakSide,hits:c.hit,samples};
}
const coasting=()=>{const r=race([{s:20,x:0,v:35}]);for(let n=0;n<120;n++)tick(r);return {speed:speed(r.cars[0]),stationMetres:r.cars[0].s-20,hits:r.cars[0].hit};};
const overlapping=()=>{const r=race([{s:20,x:0,v:20},{s:23.8,x:0,v:20}]);for(let n=0;n<60;n++)tick(r);return {gap:Math.abs(r.cars[1].s-r.cars[0].s),hits:r.impactSeq};};
const bots=()=>{const r=Sim.create([0,1,2,3].map(id=>({id:String(id),bot:true})));let ticks=0,at900;while(r.phase!=='finished'&&ticks<15000){tick(r);ticks++;if(ticks===900)at900=r.cars[0].s;}return {ticks,finish:r.cars.map(c=>c.finish),seconds:r.time,lapTimes:r.cars.map(c=>c.lapTime),impacts:r.impactSeq,hits:r.cars.map(c=>c.hit),firstAt900:at900,phase:r.phase};};
const manual=()=>{const r=Sim.create([{id:'driver'}]);for(let i=0;i<1080;i++)tick(r,{driver:{gas:true,steer:Math.sin(i/64),nitro:i>420&&i<495,drift:i>=600&&i<890,brake:i>900&&i<930}});return r.cars[0];};
console.log(JSON.stringify({brakingStraight:braking(0),brakingTurn:braking(.25),brakingHardTurn:braking(1),turning:turning(),coasting:coasting(),overlapping:overlapping(),bots:bots(),manual:manual()},null,2));
