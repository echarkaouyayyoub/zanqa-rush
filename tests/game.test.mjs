import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runInNewContext } from 'node:vm';
import '../src/sim.js';

const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
const player={name:'Pilote',id:'me',color:Sim.colors[0]};

test('Closed circuit, finite tangents, continuous seam and accessible tiles',()=>{
  assert.deepEqual(Sim.center(0),Sim.center(Sim.length));
  for(let s=-10;s<=Sim.length;s+=.75){
    const p=Sim.point(s);
    assert.ok(Object.values(p).every(Number.isFinite));
    assert.ok(Math.abs(Math.hypot(p.fx,p.fz)-1)<1e-6);
    assert.ok(Math.abs(Sim.curve(s))<.05);
  }
  for(const tile of Sim.tiles)assert.ok(Math.abs(tile.x)+1.5<Sim.half);
});

test('Countdown, drift, tile pickup, boost and hard shoulder',()=>{
  const state=Sim.create([player]),car=state.cars[0],x=car.s;
  const drive=(n,params)=>{for(let i=0;i<n;i++)Sim.step(state,{me:{gas:true,...params}},1/60);};
  drive(179);assert.equal(car.s,x);
  drive(130);assert.ok(car.v>15);
  drive(6,{drift:true,steer:1});assert.equal(car.drift,true);
  car.vx=car.turn=0;car.s=Sim.tiles[0].s-.01;car.x=Sim.tiles[0].x;
  const old=car.charge;drive(1);assert.ok(car.charge>=old+6);
  drive(30,{nitro:true});assert.ok(car.boost&&car.charge<old);
  drive(200,{steer:-1});assert.ok(car.hit>=1&&Math.abs(car.x)<=7.55);
});

test('Four-car deterministic race and standings',()=>{
  function run(){
    const state=Sim.create(Sim.colors.slice(0,4).map((color,i)=>({id:String(i),color,bot:true})));
    for(let i=0;i<11000&&state.phase!=='finished';i++)Sim.step(state,{},1/60);
    assert.equal(state.phase,'finished');
    const times=Sim.order(state.cars).map(c=>c.finish);
    assert.ok(times.every(t=>t>50&&t<160));
    assert.deepEqual([...times].sort((a,b)=>a-b),times);
    return times;
  }
  assert.deepEqual(run(),run());
});

test('Each scene emits finite triangle buffers and valid draw bindings',()=>{
  const ctx={};
  for(const f of ['sim','mesh','car','bodywork','damage','medina','world','shaders','effects','renderer'])runInNewContext(read('src/'+f+'.js'),ctx);
  let draws=0;
  const render=ctx.Renderer({
    clear(){draws=0;},
    upload(m){assert.equal(m.data.length%30,0);assert.ok(m.data.every(Number.isFinite));return m.data.length/10;},
    draw(m,uniforms){draws++;assert.ok(Object.values(uniforms).flat().every(Number.isFinite));}
  });
  render(16/9,0,[],null,player.color);assert.ok(draws>10);
  const state=Sim.create([player]);
  for(const s of [0,225,500,830,1220,1900]){
    state.cars[0].s=s;render(1.6,.2,state.cars,state.cars[0]);assert.ok(draws>10);
  }
});

test('UI smoke test with DOM and GPU doubles: menu, race, pause, replay and finish',()=>{
  const html=read('index.html'),elements={},events={},callbacks=[];
  const dummy=()=>{};
  const stub=()=>({style:{},dataset:{},addEventListener:dummy,setAttribute:dummy,children:[],classList:{add:dummy,remove:dummy,toggle:dummy},
    append(...c){this.children.push(...c);},replaceChildren(){this.children=[];},getContext(){return new Proxy({},{get:()=>dummy});}});
  for(const [,id] of html.matchAll(/id="([^"]+)"/g)){assert.ok(!elements[id]);elements[id]={...stub(),id};}
  const ctx={location:{protocol:'file:'},innerHeight:720,innerWidth:1280,
    performance:{now:()=>0},requestAnimationFrame:fn=>callbacks.push(fn),addEventListener:(e,f)=>events[e]=f,
    document:{getElementById:id=>elements[id],documentElement:{},createElement:stub,createTextNode:t=>t,
      addEventListener:dummy,querySelectorAll:s=>s==='.panel'?['help','settings','connect','paused','lobby','results','errorPanel'].map(k=>elements[k]):[]}};
  ctx.window=ctx;
  for(const [,path] of html.matchAll(/<script src="([^"]+)"/g)){
    if(path==='src/game.js'){ctx.gpu=()=>({});ctx.Renderer=()=>dummy;}
    runInNewContext(read(path),ctx);
  }
  assert.equal(elements.loading.hidden,true);
  assert.equal(elements.colors.children.length,6);
  elements.tune.onclick();assert.equal(elements.settings.hidden,false);
  assert.equal(elements.shake.value,'70');
  for(const key of ['shake','engine','effects']){
    elements[key].value='0';elements[key].oninput();assert.equal(elements[key+'Value'].textContent,'0 %');
  }
  elements.toggleSound.onclick();assert.equal(elements.toggleSound.textContent,'Activer le son');
  elements.toggleSound.onclick();elements.closeSettings.onclick();assert.equal(elements.home.hidden,false);
  elements.multi.onclick();assert.equal(elements.offline.hidden,false);
  elements.solo.onclick();assert.equal(elements.hud.hidden,false);
  events.keydown({code:'ArrowUp',target:{},preventDefault:dummy});
  let i=1;const frame=()=>callbacks.shift()(100*i++);
  for(;i<80;)frame();
  assert.ok(+elements.speed.textContent>20);
  elements.pause.onclick();assert.equal(elements.paused.hidden,false);
  const clock=elements.clock.textContent;
  elements.tuneRace.onclick();frame();assert.equal(elements.settings.hidden,false);
  events.keydown({code:'Escape'});frame();
  assert.equal(elements.paused.hidden,false);assert.equal(elements.clock.textContent,clock);
  elements.inspectRace.onclick();frame();
  assert.equal(elements.inspection.hidden,false);assert.equal(elements.driverName.textContent,'Toi');
  elements.nextDriver.onclick();elements.spinRight.onclick();frame();
  assert.equal(elements.driverName.textContent,'Inès');assert.equal(elements.clock.textContent,clock);
  events.keydown({code:'Escape'});assert.equal(elements.paused.hidden,false);
  elements.resume.onclick();elements.restart.onclick();
  events.keydown({code:'ArrowUp',target:{},preventDefault:dummy});
  for(;i<2000&&elements.results.hidden;)frame();
  assert.equal(elements.results.hidden,false);assert.equal(elements.scores.children.length,4);
  elements.inspectFinish.onclick();frame();elements.prevDriver.onclick();frame();
  assert.equal(elements.driverName.textContent,'Yanis');
  elements.closeInspect.onclick();assert.equal(elements.results.hidden,false);
});
