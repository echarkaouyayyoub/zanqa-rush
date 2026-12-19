import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

function loadRenderer(){
  const ctx={};
  for(const name of ['sim','mesh','car','bodywork','damage','medina','coast','world','light','atmosphere','finish','shaders','effects','renderer'])
    runInNewContext(readFileSync(new URL('../src/'+name+'.js',import.meta.url),'utf8'),ctx);
  return ctx;
}

test('The web renderer batches both drivers, holds a paused collision and clears a rematch',()=>{
  const {Sim,Renderer}=loadRenderer();
  const {cars}=Sim.create(Sim.colors.slice(0,2).map((color,id)=>({color,id})));
  const [a,b]=cars;
  let eye,types,batches;
  const render=Renderer({
    clear(){types=new Set();batches=[];},
    upload(m){
      if(!m.dynamic)return {};
      assert.ok(m.data.length<=512*60);
      assert.equal(m.data.length%30,0);
      assert.ok(m.data.every(Number.isFinite));
      for(let i=9;i<m.data.length;i+=10)types.add(m.data[i]);
      batches.push(m.data.slice());return m;
    },
    draw(m,params){if(params.eye)eye=params.eye;}
  });
  const frame=(t,shake=1)=>{
    render(16/9,t,cars,a,a.color,t,shake);
    assert.ok(batches.length<=2);
  };
  Object.assign(a,{s:33,x:0,v:24});
  Object.assign(b,{s:37,x:1,v:28,boost:true});
  frame(0);assert.ok(types.has(11));
  b.boost=false;
  a.impact=b.impact={id:1,at:.2,kind:'car',side:1,end:1,s:35,x:.5,power:.93};
  a.brake=true;
  frame(.2);
  const hitEye=eye,hit=batches;
  assert.ok(types.has(9)&&types.has(10)&&types.has(12));
  frame(.2);assert.deepEqual(batches,hit);
  frame(.2,0);assert.notDeepEqual(eye,hitEye);
  a.s+=1.8;b.s+=2;
  frame(.26);assert.ok(types.has(8));
  a.brake=false;a.impact=b.impact=null;
  frame(-3);assert.equal(batches.length,0);
  a.grind=.7;a.x=7.55;
  frame(0);assert.ok(types.has(12));assert.equal(types.has(10),false);
});

// Inspect the actual triangle stream. The two ends of a shard's first edge
// straddle its exact world position, independently of its tumbling motion.
function effectsScene(count=2){
  const {Sim,makeEffects,glassOrigin}=loadRenderer();
  const {cars}=Sim.create(Array.from({length:count},(_,id)=>({id})));
  const nearby=cars.map(c=>({c,p:Sim.point(0,c.x),origin:[c.x,.043,0],rot:[1,0,0,0,1,0,0,0,1]}));
  let solid,light;
  const effects=makeEffects({
    upload(m){
      assert.ok(m.data.length<=512*60&&m.data.every(Number.isFinite));
      if(m.additive)light=m.data.slice();else solid=m.data.slice();
    },
    draw(){}
  });
  function frame(time){
    solid=light=[];
    effects(nearby,time,{eye:[0,2,8],view:[1,0,0,0,1,0,0,0,-1]});
    const glass=[],metal=[];
    for(let i=0;i<solid.length;i+=30)if(solid[i+9]===10){
      const p=[0,1,2].map(j=>(solid[i+j]+solid[i+j+10])/2);
      (solid[i+8]>.9?glass:metal).push(p);
    }
    const lights=[];
    for(let i=0;i<light.length;i+=60)lights.push(light.slice(i,i+60));
    return {glass,metal,lights};
  }
  return {cars,nearby,frame,glassOrigin};
}

test('One metal impact releases separate chips from the two newly fractured panes',()=>{
  const {cars:[a,b],nearby,frame,glassOrigin}=effectsScene();
  const hit={id:1,at:0,kind:'car',s:0,x:0,power:1,fracture:3};
  a.impact={...hit,pane:0};a.origins[0]=0;
  b.impact={...hit,pane:2};b.origins[2]=2;
  nearby[1].rot=[0,0,-1,0,1,0,1,0,0];
  const start=frame(0);
  assert.equal(start.lights.filter(v=>v[9]===12).length,34);
  assert.ok(start.metal.length&&start.metal.every(p=>p[1]<.9));
  const screen=start.glass.filter(p=>p[0]<0),side=start.glass.filter(p=>p[0]>0);
  assert.ok(screen.length>0&&side.length>2*screen.length);
  const [x,y,z]=glassOrigin(0,0),[u,v,w]=glassOrigin(2,2);
  const close=(p,q)=>p.every((n,i)=>Math.abs(n-q[i])<.0001);
  assert.ok(screen.every(p=>close(p,[a.x+x,.043+y,z])));
  assert.ok(side.every(p=>close(p,[b.x+w,.043+v,-u])));
  assert.deepEqual(frame(0),start);
  const flight=frame(.15);
  assert.ok(flight.lights.some(v=>v[9]===11&&v[8]>.9),'cold glass glints');
  assert.ok(flight.glass.some(p=>p[1]>1.2));
  assert.ok(frame(.6).glass.every(p=>p[1]>=.069));
  assert.equal(frame(1.1).glass.length,0);
  a.impact={...hit,id:2,at:1.2,pane:-1,fracture:0};
  const repeat=frame(1.2);
  assert.ok(repeat.metal.length>0&&repeat.glass.length===0);
});

test('Two simultaneous impacts retain all four sprays and both sets of sparks',()=>{
  const {cars,frame}=effectsScene(4);
  for(const c of cars)c.impact={
    id:1+Math.floor(c.slot/2),at:0,kind:'car',s:0,x:0,power:1,fracture:3,pane:c.slot%2?2:3
  };
  const {glass,lights}=frame(0);
  assert.equal(glass.length,4*30);
  assert.equal(lights.filter(v=>v[9]===12).length,2*34);
});

test('Rear damage moves the nozzles and surviving brake light',()=>{
  const {cars:[a],nearby,frame}=effectsScene();
  a.brake=a.boost=true;
  a.dents[3]=66;a.dents[4]=75;a.dents[5]=65;
  nearby[0].mounts=[[0,0,0],[-.1,.04,-.2],[.02,-.04,-.3],[0,0,0]];
  const {lights}=frame(0);
  const strip=lights.filter(q=>q[9]===10);
  assert.equal(strip.length,1);
  assert.ok((strip[0][2]+strip[0][12])/2<2,'centre follows the crushed panel');
  const at=(x,y,z)=>lights.some(q=>[x+a.x,y+.043,z].every((n,i)=>Math.abs((q[i]+q[i+20])/2-n)<.0001));
  assert.ok(at(.545,.72,2.05)&&at(-.542,.24,1.99));
});
