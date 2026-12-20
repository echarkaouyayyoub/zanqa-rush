// Independent test: scripted player chases real route with only controls; no
// manipulation of race pose or collision state. Same fixed seeds across commits.
import {resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
// Usage: node tests/city-audit.mjs [source-dir] [seed-count]
// Historical source-dir may point to a clean release's src/ directory;
// the exact same committed El Jadida dataset and controls are always used.
const repo=fileURLToPath(new URL('../',import.meta.url)),dir=process.argv[2]??resolve(repo,'src');
await import(pathToFileURL(resolve(dir,'sim.js')));
await import(pathToFileURL(resolve(repo,'src/el-jadida-data.js')));
await import(pathToFileURL(resolve(dir,'city.js')));
const {City,Sim}=globalThis, net=City.network, dt=1/60;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
const heading=(a,b)=>Math.atan2(a[0]-b[0],a[1]-b[1]);
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const lerp=(a,b,t)=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
const project=(p,a,b)=>clamp(((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/Math.max(.001,dist(a,b)**2),0,1);
function scriptedDriver(race){
 let path=[],goal=-1,i=1;
 function replan(car){
   const leg=car.cityPassed;goal=leg?race.city.from:race.city.to;
   let ids=City.nodePath(net,leg?race.city.to:race.city.from,goal);
   if(leg&&path.length>=2){
     const from=race.city.to, last=path.at(-2), previous=net.adjacency[from].find(r=>dist(net.nodes[r.i===from?r.j:r.i],last)<.001);
     if(previous){const other=City.nodePath(net,from,goal,0,previous.id);if(other.length>1)ids=other;}
   }
   const wide=ids.map(id=>net.nodes[id]),clean=[wide[0]];
   for(let j=1;j<wide.length-1;j++){
     const a=clean.at(-1),b=wide[j],c=wide[j+1];
     if(dist(a,b)+dist(b,c)-dist(a,c)<.04&&dist(a,b)+dist(b,c)<100)continue;
     clean.push(b);
   }
   path=[...clean,wide.at(-1)];i=1;
 }
 return car=>{
   if(race.time<0)return {};
   if(goal!==(car.cityPassed?race.city.from:race.city.to))replan(car);
   const p=[car.cityX,car.cityZ],speed=Math.hypot(car.worldVX,car.worldVZ);
   while(i<path.length-1&&(dist(p,path[i])<Math.min(4,2+.1*speed)||project(p,path[i-1],path[i])>.995&&dist(p,path[i])<7))i++;
   let a=path[i-1],b=path[i],foot=lerp(a,b,project(p,a,b)),remaining=dist(foot,b),look=Math.min(9,3+speed*.42),target=remaining>look?lerp(foot,b,look/remaining):b;
   for(let j=i+1;j<path.length&&remaining<look;j++){
     let l=dist(path[j-1],path[j]);
     if(remaining+l>=look){target=lerp(path[j-1],path[j],(look-remaining)/l);break;}
     target=path[j];remaining+=l;
   }
   const err=angle(heading(p,target)-car.heading);
   let desiredV=20,along=dist(p,b);
   for(let j=i;j<Math.min(path.length-1,i+18)&&along<75;j++){
     let bend=Math.abs(angle(heading(path[j-1],path[j])-heading(path[j],path[j+1])));
     let at=clamp(16/(1+5*bend),3.6,17);
     desiredV=Math.min(desiredV,Math.sqrt(at**2+2*4*Math.max(0,along-3)));
     along+=dist(path[j],path[j+1]);
   }
   if(!car.cityPassed)desiredV=Math.min(desiredV,Math.sqrt(6**2+2*5*Math.max(0,dist(p,path.at(-1))-8)));
   desiredV=Math.min(desiredV,20/(1+8*Math.abs(err)));
   const reverse=Math.abs(err)>2.1&&(speed<2.5||car.reverse);
   const steer=reverse?clamp(angle(err+Math.PI)*1.7,-1,1):clamp(-err*1.9,-1,1);
   if(reverse)return {steer,brake:!car.reverse||speed<3.6,gas:false,botBrake:car.reverse&&speed>4,reverse:true};
   if(car.reverse&&speed>.4)return {steer,gas:true,botBrake:true,reverse:false};
   return {steer,gas:speed<desiredV-.22,brake:speed>desiredV+.5,reverse:false};
 };
}
const seeds=[813,1051,817568,137,1500,19,499,211,3333,1024,2468,8756,98765,54321,111,222,333,444,555,666,777,888,999,10001,13001,42,2026,2027,4712,7921];
const count=Number(process.argv[3]??30), results=[];
assert.ok(Number.isInteger(count)&&count>0&&count<=seeds.length,'seed-count must be 1..30');
for(const seed of seeds.slice(0,count)){
 let v=seed;const rng=()=>((v=(Math.imul(v,1664525)+1013904223)>>>0)/4294967296);
 const r=City.create(net,Sim.colors[0],rng,'m3',3), c=r.cars[0]; r.time=0;
 const control=scriptedDriver(r); let minMargin=Infinity, reverse=[0,0,0], maxT=900;
 for(let k=0;k<maxT*60&&r.phase!=='finished';k++){
   City.step(net,r,control(c),dt);
   r.cityGrace=0;
   r.cars.slice(1).forEach((car,i)=>{if(car.reverse&&car.finish===null)reverse[i]+=dt;});
   if(k%30===0)for(const car of r.cars)if(car.finish===null)minMargin=Math.min(minMargin,City.footprint(net,car).gap);
 }
 const stats={seed,pair:[r.city.from,r.city.to],finish:r.cars.map(c=>c.finish),hit:r.cars.map(c=>c.hit),reverse,minMargin};
 results.push(stats);console.log(JSON.stringify(stats));
}
const summary={player:results.filter(r=>r.finish[0]!==null).length,ai:results.reduce((x,r)=>x+r.finish.slice(1).filter(t=>t!==null).length,0),
  aiHits:results.reduce((x,r)=>x+r.hit.slice(1).reduce((a,b)=>a+b,0),0),reverse:results.reduce((x,r)=>x+r.reverse.reduce((a,b)=>a+b,0),0),
  minMargin:Math.min(...results.map(r=>r.minMargin))};
console.log(JSON.stringify(summary));
assert.ok(summary.ai>=Math.ceil(.98*count*3),'at least 98% of rivals must finish');
assert.ok(summary.minMargin>=-.0080001,'sampled footprint exceeds the 8 mm numerical tolerance');
