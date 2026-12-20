import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

const ctx={};
for(const name of ['sim','mesh','car','bodywork','damage','medina','coast','world','light','atmosphere','finish','shaders','effects','renderer'])
  vm.runInNewContext(fs.readFileSync(new URL('../src/'+name+'.js',import.meta.url),'utf8'),ctx);
const {Mesh,Sim,makeWorld,sunlight,surfaceGrain,Renderer}=vm.runInNewContext('({Mesh,Sim,makeWorld,sunlight,surfaceGrain,Renderer})',ctx);

test('Baked sunlight is deterministic and records elevated geometry, not road paint',()=>{
  const m=new Mesh(21),a=sunlight(256),b=sunlight(256);
  m.box(10,5,-10,5,10,5,'#ffffff');
  for(const map of [a,b]) map.cast(m);
  assert.deepEqual(a.pixels,b.pixels);
  assert.ok(a.pixels.some(n=>n>70));
  const snapshot=a.pixels.slice(),road=new Mesh(25);
  road.box(100,20,-50,5,40,5,'#ffffff');
  a.cast(road);
  assert.deepEqual(a.pixels,snapshot);
  const grain=surfaceGrain(128);
  assert.equal(grain.length,128*128*4);
  assert.deepEqual(grain,surfaceGrain(128));
  assert.ok(new Set(grain).size>180);
});

test('The licensed surface atlas has four complete, periodic and independent material channels',()=>{
  const tile=surfaceGrain(256),size=512,pixels=surfaceGrain(size);
  assert.equal(tile.length,256*256*4);
  assert.equal(createHash('sha256').update(tile).digest('hex'),'0446e93c3347f7db108487d49ad6aa10a71f854d8e670991da27518161858c50');
  assert.equal(pixels.length,size*size*4);
  assert.deepEqual(pixels,surfaceGrain(size));
  // A periodic bilinear tile boundary should have no sharp seam above its
  // natural pixel variation. R asphalt, G height, B plaster, A sand/rocks.
  for(let k=0;k<4;k++){
    let dx=0,dy=0,sx=0,sy=0,sum=0,squared=0;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const i=(y*size+x)*4+k,a=pixels[i];
      sum+=a;squared+=a*a;
      if(x<size-1)dx+=Math.abs(a-pixels[i+4]);
      else sx+=Math.abs(a-pixels[(y*size)*4+k]);
      if(y<size-1)dy+=Math.abs(a-pixels[i+size*4]);
      else sy+=Math.abs(a-pixels[x*4+k]);
    }
    const mean=sum/(size*size),std=Math.sqrt(squared/(size*size)-mean*mean);
    assert.ok(mean>120&&mean<137&&std>10,'normalised photographic material '+k);
    assert.ok(sx<=1.6*dx/(size-1)&&sy<=1.6*dy/(size-1),'periodic boundary '+k);
  }
  let differing=0;
  for(let i=0;i<pixels.length;i+=4)if(pixels[i]!==pixels[i+2]&&pixels[i+1]!==pixels[i+3])differing++;
  assert.ok(differing>size*size*.87,'material channels must not be duplicates');
});

test('The native street shader is identical to the WebGL material and shadow functions',()=>{
  const web=vm.runInNewContext('cityGL',ctx).trim()
    .replace(/\b(\d+)\.(?!\d)/g,'$1.0')
    .replace(/\bhash\(/g,'grain_at(');
  const native=fs.readFileSync(new URL('../native/city.gdshaderinc',import.meta.url),'utf8').trim();
  assert.equal(native,web);
});

test('Road coordinates survive bends and all new material IDs fit the native pack',()=>{
  let total=0,route=0,classes=new Set();
  const world=makeWorld(m=>{
    assert.ok(m.data.every(Number.isFinite));
    for(let i=0;i<m.data.length;i+=30){
      const k=m.data[i+9];
      classes.add(k);
      assert.ok(k>=0&&k<32&&m.data[i+19]===k&&m.data[i+29]===k);
      if(k===1||(k>=25&&k<=28)){
        for(let j=i;j<i+30;j+=10){
          assert.ok(Math.abs(m.data[j+3])<80);
          assert.ok(m.data[j+4]>=0&&m.data[j+4]<=Sim.length+0.001);
          assert.ok(Math.abs(m.data[j+5])<30);
        }
        route++;
      }
      total++;
    }
    return total;
  });
  assert.equal(world.groups.length,40);
  assert.ok(total<330000&&route>10000);
  for(const k of [1,2,21,22,25,26,27,28,29,30,31])assert.ok(classes.has(k));
});

test('Wheel animation follows distance and stays fixed while stopped or inspecting',()=>{
  let spin;
  const render=Renderer({upload:m=>({vehicle:!!m.wheels}),clear(){},draw(m,p){if(m?.vehicle)spin=p.wheelSpin;}});
  const state=Sim.create([{id:'a',color:Sim.colors[0]}]),car=state.cars[0];
  car.s=30;car.v=0;
  render(16/9,0,state.cars,car,car.color);const angle=spin;
  render(16/9,1,state.cars,car,car.color);assert.equal(spin,angle);
  car.s+=.35;car.wheelDistance+=.35;
  render(16/9,2,state.cars,car,car.color);assert.ok(Math.abs(spin-angle+1)<1e-7);
  render(16/9,3,state.cars,car,car.color,3,.7,{angle:1,car});assert.equal(spin,0);
});

test('The chassis tilts independently of shadow and wheel steering; inspection resets the pose',()=>{
  let body,shadow;
  const render=Renderer({
    upload:m=>({vehicle:!!m.wheels,shadow:m.data[9]===7}),
    clear(){},draw(m,p){if(m?.vehicle)body=p;if(m?.shadow)shadow=p;}
  });
  const state=Sim.create([{id:'a',color:Sim.colors[0]}]),car=state.cars[0];
  Object.assign(car,{s:35,v:26,pitch:-.031,roll:.023,ride:-.014,turn:.65,steerAngle:.21,brake:true});
  render(16/9,0,state.cars,car,car.color);
  assert.ok(Math.abs(body.chassis[5])>.02&&Math.abs(body.chassis[1])>.01);
  assert.ok(Math.abs(body.chassisOffset[1])>.01&&body.steering.every(a=>a<-.1)&&body.braking===1);
  assert.deepEqual(Array.from(shadow.chassis,v=>v||0),[1,0,0,0,1,0,0,0,1]);
  assert.ok(Math.hypot(...shadow.shadowDir)>1);
  render(16/9,1,state.cars,car,car.color,1,.7,{angle:1,car});
  assert.deepEqual(Array.from(body.chassis,v=>v||0),[1,0,0,0,1,0,0,0,1]);
  assert.deepEqual(Array.from(body.steering,v=>v||0),[0,0]);assert.equal(body.braking,0);
});

test('Steering follows the simulated heading on a slope, while front wheels obey Ackermann geometry',()=>{
  let body;
  const render=Renderer({
    upload:m=>({vehicle:!!m.wheels}),clear(){},draw(m,p){if(m?.vehicle)body=p;}
  });
  const c=Sim.create([{id:'a',color:Sim.colors[0]}]).cars[0];
  // A bank-less graded road has the same normal at any vehicle heading.
  let s=0;
  for(let k=0;k<Sim.length;k+=5)if(Math.abs(Sim.point(k).slope)>Math.abs(Sim.point(s).slope))s=k;
  Object.assign(c,{s,x:0,v:20,vx:-4,heading:.32,steerAngle:.24,turn:-.9});
  render(16/9,0,[c],c,c.color,0);
  const right=body.rot.slice(0,3),up=body.rot.slice(3,6),nose=body.rot.slice(6).map(v=>-v);
  const p=Sim.point(s);
  const roadNormal=[-p.fx*p.slope,1,-p.fz*p.slope].map(v=>v/Math.hypot(1,p.slope));
  const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
  assert.ok(dot(up,roadNormal)>1-1e-8&&Math.abs(dot(right,roadNormal))<1e-8);
  // Positive heading points the nose to the right despite a negative steer key.
  assert.ok(dot(nose,[-p.fz,0,p.fx])>.3);
  const [left,rightWheel]=body.steering;
  assert.ok(rightWheel<left&&left<0);
  // The projected turning centre from each front wheel is identical.
  assert.ok(Math.abs(2.64/Math.tan(left)+.88-(2.64/Math.tan(rightWheel)-.88))<1e-8);
  c.steerAngle=-.24;
  render(16/9,1,[c],c,c.color,1);
  assert.ok(body.steering[0]>body.steering[1]&&body.steering[1]>0);
});

test('Inner and outer tyres roll distinct distances; at rest or in inspection the phases do not advance',()=>{
  let body;
  const render=Renderer({upload:m=>({vehicle:!!m.wheels}),clear(){},draw(m,p){if(m?.vehicle)body=p;}});
  const c=Sim.create([{id:'a',color:Sim.colors[0]}]).cars[0];
  Object.assign(c,{s:30,x:0,v:20,heading:0,wheelDistance:0});
  render(16/9,0,[c],c,c.color,0);
  Object.assign(c,{heading:.1,wheelDistance:.7});
  render(16/9,.05,[c],c,c.color,.05);
  assert.ok(Math.abs(body.wheelSpinSplit-.1*.88/.35)<1e-8);
  const spin=body.wheelSpin,split=body.wheelSpinSplit;
  c.heading=.2;c.v=0;
  render(16/9,.1,[c],c,c.color,.1);
  assert.equal(body.wheelSpin,spin);assert.equal(body.wheelSpinSplit,split);
  render(16/9,.1,[c],c,c.color,.1,.7,{angle:0,car:c});
  assert.equal(body.wheelSpin,0);assert.equal(body.wheelSpinSplit,0);
});

test('Camera direction damps over race time and resets on inspection or rematch',()=>{
  let body;
  const render=Renderer({upload:m=>({vehicle:!!m.wheels}),clear(){},draw(m,p){if(m?.vehicle)body=p;}});
  const c=Sim.create([{id:'a',color:Sim.colors[0]}]).cars[0];
  Object.assign(c,{s:30,x:0,v:30,vx:0,heading:0});
  const show=t=>{render(16/9,t,[c],c,c.color,t,0);return Array.from(body.eye);};
  const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  const initial=show(0);
  Object.assign(c,{vx:9,heading:.38,boost:true});
  const first=show(1/60);
  assert.ok(distance(initial,first)<.35&&distance(initial,first)>.03);
  const firstLens=body.lens[1];
  let after;
  for(let i=2;i<=18;i++)after=show(i/60);
  assert.ok(distance(initial,after)>1.5);
  assert.ok(body.lens[1]<firstLens);
  assert.deepEqual(show(.3),after,'pause uses race clock, not wall clock');
  Object.assign(c,{vx:0,heading:0,boost:false});
  assert.ok(distance(initial,show(-3))<1e-8,'rematch resets chase state');
});

test('Skid effects follow actual slip angle even without the drift control',()=>{
  let kinds;
  const render=Renderer({upload(m){if(m.dynamic)
    for(let k=9;k<m.data.length;k+=10)kinds.add(m.data[k]);return {};},
    clear(){kinds=new Set();},draw(){}});
  const c=Sim.create([{id:'a',color:Sim.colors[0]}]).cars[0];
  Object.assign(c,{s:30,v:25,x:0,vx:-4,heading:.38,brake:false,drift:false});
  render(16/9,0,[c],c,c.color,0);
  assert.ok(kinds.has(9));
  c.s+=1.7;c.x-=.25;
  render(16/9,.07,[c],c,c.color,.07);
  assert.ok(kinds.has(8),'slipping rear tires leave a trace');
});

test('Urban material IDs are isolated from damage and reflect atlas gradients in both shaders',()=>{
  const web=vm.runInNewContext('sceneFrag',ctx);
  const vert=vm.runInNewContext('sceneVert',ctx);
  const native=fs.readFileSync(new URL('../native/coast.gdshader',import.meta.url),'utf8');
  assert.match(vert,/kind>=32\.&&kind<96\./);
  assert.match(web,/K>=96\.&&K<=100\./);
  assert.match(native,/kind >= 32\.0 && kind < 96\.0/);
  assert.match(native,/kind >= 96\.0 && kind <= 100\.0/);
  assert.match(web,/dFdx\(h\)\*a\+dFdy\(h\)\*b/);
  assert.match(web,/roadRepairs\(p\.xz,detail\.r\)/);
  for(const id of [96,97,98,99,100])assert.match(web,new RegExp('kind=='+id+'\\.'));
});

test('Vehicle reflection uses the same world frame in WebGL and Godot city mode',()=>{
  const web=vm.runInNewContext('finishGL',ctx);
  const native=fs.readFileSync(new URL('../native/finish.gdshaderinc',import.meta.url),'utf8');
  for(const shader of [web,native]){
    assert.match(shader,/ray=vec3\(dot\(r\.xz,cityAcross\),r\.y,-dot\(r\.xz,cityAlong\)\)/);
    assert.match(shader,/run=dot\(world\.xz,cityAlong\)/);
    assert.match(shader,/edge=max\(dash\*\(1\.[0]?\-smoothstep\(2\.8,3\.1,z\)\),line\)\*\(1\.[0]?\-\.82\*cityMode\)/);
  }
});
