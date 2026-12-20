import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext as run} from 'node:vm';

const files=['sim','city','mesh','car','bodywork','damage','medina','coast','world','light','effects','renderer'];
const ctx={ZanqaCityData:{nodes:[[0,-100],[0,0],[0,100],[100,0]],edges:[[0,1,5,0],[1,2,5,0],[1,3,5,0]],bounds:[-5,-105,105,105],buildings:[],land:[],coast:[]}};
for(const name of files)run(readFileSync(new URL('../src/'+name+'.js',import.meta.url),'utf8'),ctx);
run(`function makeCityWorld(network,upload){
  return {terrain:{tag:"terrain"},showcase:[0,0,0],markers:[{tag:"A"},{tag:"B"}],
    groups:[{model:{tag:"near"},bounds:[-15,-15,15,15],s:0},{model:{tag:"far"},bounds:[750,750,800,800],s:0},{model:{tag:"detail"},bounds:[0,-205,10,-195],detail:true,s:0}]};
}`,ctx);

test('City camera and vehicle use absolute world poses, signed axle travel, and cull detail by distance',()=>{
  const {Sim,Renderer}=ctx;
  let frames=[],body;
  const render=Renderer({
    upload:m=>({vehicle:!!m.wheels,shadow:!!m.carShadow}),
    clear(){frames=[];}, draw(m,p){frames.push({m,p});if(m?.vehicle)body=p;}
  });
  const c=Sim.create([{id:'driver',color:Sim.colors[0]}]).cars[0];
  Object.assign(c,{s:0,x:0,cityX:0,cityZ:0,heading:0,v:12,vx:0,slide:0,wheelDistance:0});
  const go=t=>render(16/9,t,[c],c,c.color,t,0,null,c.model,{from:1,to:0,passed:false});
  go(0);
  assert.equal(body.cityMode,1);
  assert.deepEqual(Array.from(body.origin),[0,.043,0]);
  assert.ok(body.eye[2]>2.7 && body.eye[1]>2.5);
  assert.ok(frames.some(f=>f.m?.tag==='near'));assert.ok(!frames.some(f=>f.m?.tag==='far'||f.m?.tag==='detail'));
  assert.deepEqual(Array.from(frames.find(f=>f.m?.tag==='B').p.origin),[0,0,-100]);
  Object.assign(c,{heading:Math.PI/2,wheelDistance:-.7,reverse:true,steerAngle:.25,pitch:.02});
  go(.06);
  assert.ok(body.rot[6]>.999 && Math.abs(body.rot[8])<.000001,'nose follows absolute yaw');
  assert.ok(body.wheelSpin>0,'wheels reverse along signed travel');
  assert.ok(body.chassis[5]>.019,'body still pitches independently');
  assert.ok(body.eye[2]>0,'chase camera damps through a sudden turn');
  Object.assign(c,{heading:-Math.PI+0.02,wheelDistance:-.9});go(.12);
  assert.ok(body.eye.every(Number.isFinite));
});

test('City showcase uses a real street and no legacy track position',()=>{
  let pose;
  const render=ctx.Renderer({upload:m=>({vehicle:!!m.wheels}),clear(){},draw(m,p){if(m?.vehicle)pose=p;}});
  render(16/9,0,[],null,ctx.Sim.colors[0],0);
  assert.deepEqual(Array.from(pose.origin),[0,.043,0]);
  assert.equal(pose.wheelSpin,0);assert.equal(pose.cityMode,1);
});


test('Chase view stays behind and remains right-handed through cardinal turns, wrap and reverse',()=>{
  let body;
  const render=ctx.Renderer({upload:m=>({vehicle:!!m.wheels}),clear(){},draw(m,p){if(m?.vehicle)body=p;}});
  const c=ctx.Sim.create([{id:'driver',color:ctx.Sim.colors[0]}]).cars[0];
  Object.assign(c,{cityX:0,cityZ:0,heading:0,v:30,vx:12,wheelDistance:0});
  const sequence=[0,Math.PI/2,Math.PI,-Math.PI+.01,-Math.PI/2,0,Math.PI];
  for(const [i,h] of sequence.entries()){
    c.heading=h;c.reverse=i%2===0;
    render(16/9,i*.05,[c],c,c.color,i*.05,0,null,c.model,{from:1,to:0,passed:false});
    const back=body.eye[0]*Math.sin(h)+body.eye[2]*Math.cos(h);
    const right=body.view[0]*Math.cos(h)-body.view[2]*Math.sin(h);
    assert.ok(back>.4,'camera must not cross in front of the nose');
    assert.ok(right>.75,'view right must match vehicle right, including reversing');
    assert.ok(body.eye.every(Number.isFinite));
  }
});


test('Three detail tiers use spatial bounds, quality ranges and exit hysteresis',()=>{
  const groups=[
    {model:'road',bounds:[-4,-390,4,-389],level:0},
    {model:'medium',bounds:[-4,-160,4,-159],level:1},
    {model:'fine',bounds:[-4,-57,4,-56],level:2},
    {model:'far',bounds:[5000,-1,5001,1],level:0},
  ];
  const select=ctx.cityVisibility(groups);
  const go=(z,mode)=>Array.from(select([0,3,z],[0,0,-1],[1,0,0],Math.PI/3,16/9,mode,false),v=>v.model);
  assert.deepEqual(go(0,'high').sort(),['fine','medium','road']);
  assert.ok(go(4,'high').includes('fine'),'exit radius avoids detail flicker');
  assert.ok(!go(11,'high').includes('fine'),'detail unloads outside hysteresis');
  assert.ok(!go(0,'balanced').includes('medium'));
  assert.deepEqual(go(0,'balanced'),['road']);
});
