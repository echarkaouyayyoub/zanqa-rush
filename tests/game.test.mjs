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
  for(const f of ['sim','mesh','car','bodywork','damage','medina','coast','world','light','atmosphere','finish','shaders','effects','renderer'])runInNewContext(read('src/'+f+'.js'),ctx);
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

test('City UI smoke: sole urban race, settings, map, pause, same-pair replay and A-B-A finish',()=>{
  const html=read('index.html'),elements={},events={},callbacks=[],saved=new Map();
  let appliedQuality=null;
  const dummy=()=>{};
  const stub=()=>({style:{},dataset:{},addEventListener:dummy,setAttribute:dummy,blur:dummy,children:[],classList:{add:dummy,remove:dummy,toggle:dummy},
    append(...c){this.children.push(...c);},replaceChildren(){this.children=[];},getContext(){return new Proxy({},{get:()=>dummy});}});
  for(const [,id] of html.matchAll(/id="([^"]+)"/g)){assert.ok(!elements[id]);elements[id]={...stub(),id};}
  const panels=['help','settings','paused','results','errorPanel'].map(k=>elements[k]);
  const ctx={location:{protocol:'file:'},innerHeight:720,innerWidth:1280,setTimeout:()=>0,clearTimeout:dummy,
    localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)},
    performance:{now:()=>0},requestAnimationFrame:fn=>callbacks.push(fn),addEventListener:(e,f)=>events[e]=f,
    document:{getElementById:id=>elements[id],documentElement:{},createElement:stub,createTextNode:t=>t,
      addEventListener:dummy,querySelectorAll:s=>s==='.panel'?panels:[]}};
  ctx.window=ctx;
  let race,net;
  for(const [,path] of html.matchAll(/<script src="([^"]+)"/g)){
    if(path==='src/game.js'){
      ctx.gpu=()=>({});ctx.Renderer=()=>Object.assign(dummy,{setQuality:q=>{appliedQuality=q;}});
      ctx.devicePixelRatio=2;
      const create=ctx.City.create,seedRandom=()=>{let v=137;return ()=>{v=(Math.imul(v,1664525)+1013904223)>>>0;return v/4294967296;};};
      ctx.City.create=(n,p,_r,m,b,pair)=>{net=n;race=create(n,p,seedRandom(),m,b,pair);return race;};
    }
    runInNewContext(read(path),ctx);
  }
  assert.equal(elements.loading.hidden,true);
  assert.equal(elements.colors.children.length,6);
  assert.equal(elements.multi,undefined);
  assert.equal(elements.inspection,undefined);
  elements.carModel.value="m3";elements.carModel.onchange();
  elements.tune.onclick();assert.equal(elements.settings.hidden,false);
  assert.equal(appliedQuality,'auto');assert.equal(elements.quality.value,'auto');
  elements.quality.value='balanced';elements.quality.onchange();assert.equal(appliedQuality,'balanced');
  assert.ok(elements.scene.width*elements.scene.height<=1202000);
  elements.quality.value='high';elements.quality.onchange();assert.equal(appliedQuality,'high');
  assert.ok(elements.scene.width*elements.scene.height<=2303000);
  for(const key of ['shake','engine','effects']){
    elements[key].value='0';elements[key].oninput();assert.equal(elements[key+'Value'].textContent,'0 %');
  }
  elements.toggleSound.onclick();assert.equal(elements.toggleSound.textContent,'Activer le son');
  elements.toggleSound.onclick();elements.closeSettings.onclick();assert.equal(elements.home.hidden,false);
  elements.solo.onclick();assert.equal(elements.hud.hidden,false);assert.equal(race.cars.length,4);
  assert.equal(race.cars[0].model,'m3');
  const [a,b]=[race.city.from,race.city.to];
  assert.notEqual(a,b);assert.ok(net.roads.length>50000);
  let i=1;const frame=()=>callbacks.shift()(100*i++);
  for(;i<35;)frame();
  assert.equal(elements.lap.textContent,'ALLER · 1/2');
  events.keydown({code:'KeyM',target:{},preventDefault:dummy});
  frame();assert.equal(elements.mapLabel.textContent,'RÉSEAU ROUTIER');
  events.keydown({code:'Escape',target:{}});frame();assert.equal(elements.mapLabel.textContent,'CAP DU PILOTE');
  elements.pause.onclick();assert.equal(elements.paused.hidden,false);
  const clock=elements.clock.textContent;
  elements.tuneRace.onclick();frame();assert.equal(elements.settings.hidden,false);
  events.keydown({code:'Escape',target:{}});frame();assert.equal(elements.paused.hidden,false);assert.equal(elements.clock.textContent,clock);
  elements.resume.onclick();elements.restart.onclick();assert.equal(race.city.from,a);assert.equal(race.city.to,b);
  for(let j=0;j<40;j++)frame();
  // Position fixture at actual checkpoint; end-to-end AI navigation is tested separately.
  const car=race.cars[0];[car.cityX,car.cityZ]=net.nodes[b];car.worldVX=car.worldVZ=0;frame();
  assert.equal(car.cityPassed,true);assert.equal(elements.lap.textContent,'RETOUR · 2/2');
  assert.ok(elements.message.textContent.startsWith('B VALIDÉ · ALLER '));
  [car.cityX,car.cityZ]=net.nodes[a];car.worldVX=car.worldVZ=0;frame();
  assert.equal(elements.results.hidden,false);assert.equal(elements.scores.children.length,4);
  assert.equal(elements.legRecords.hidden,false);assert.ok(elements.outboundTime.textContent.includes(':'));assert.ok(elements.returnTime.textContent.includes(':'));
  const recordKey=[...saved.keys()].find(k=>k.includes('best010'));
  assert.ok(recordKey);const recorded=JSON.parse(saved.get(recordKey));
  assert.ok(recorded.outbound>0&&recorded.return>0&&recorded.total>0);
  elements.again.onclick();assert.equal(race.city.from,a);assert.equal(race.city.to,b);
});


test('City navigation uses right-handed world coordinates, heading-up local map and truthful offscreen bearings',()=>{
  const ctx={};
  runInNewContext(read('src/game.js').split("\n(() => {")[0],ctx);
  const nav=ctx.CityNavigation;
  for(const h of [0,Math.PI/2,Math.PI,-Math.PI/2,-Math.PI+.001]){
    const ahead=nav.offset(-Math.sin(h)*80,-Math.cos(h)*80,h);
    assert.ok(Math.abs(ahead[0])<1e-8 && Math.abs(ahead[1]+80)<1e-8);
    const right=nav.offset(Math.cos(h)*40,-Math.sin(h)*40,h);
    assert.ok(Math.abs(right[0]-40)<1e-8 && Math.abs(right[1])<1e-8);
    assert.ok(Math.abs(nav.angle(-Math.sin(h),-Math.cos(h),h))<1e-8);
    assert.ok(Math.abs(nav.angle(Math.cos(h),-Math.sin(h),h)-Math.PI/2)<1e-8);
  }
  const end=nav.edge([1000,450],[320,320],640,640,26);
  assert.equal(end[0],614);
  assert.ok(Math.abs((end[1]-320)/(end[0]-320)-130/680)<1e-8);
  assert.deepEqual(Array.from(nav.offset(18,-23,0)),[18,-23]);
});


test('Leg records are independent, version-safe values from completed valid A-B-A races only',()=>{
  const ctx={};
  runInNewContext(read('src/game.js').split("\n(() => {")[0],ctx);
  const R=ctx.CityRecords;
  const empty=R.normalise(null);
  assert.equal(empty.total,null);
  assert.equal(R.complete({cityPassed:true,split:40,finish:null}),null);
  assert.equal(R.complete({cityPassed:false,split:40,finish:80}),null);
  assert.equal(R.complete({cityPassed:true,split:80,finish:80}),null);
  assert.equal(R.complete({cityPassed:true,split:NaN,finish:80}),null);
  assert.equal(R.complete({cityPassed:true,split:0,finish:80}),null);
  const first=R.update(empty,{cityPassed:true,split:40,finish:100});
  const second=R.update(first,{cityPassed:true,split:60,finish:90});
  assert.equal(first.outbound,40);assert.equal(first.return,60);assert.equal(first.total,100);
  assert.equal(second.outbound,40);assert.equal(second.return,30);assert.equal(second.total,90);
  assert.notEqual(second.total,second.outbound+second.return);
  const dnf=R.update(second,{cityPassed:true,split:15,finish:null});assert.equal(dnf.outbound,40);
  assert.equal(R.delta(50,40),10);assert.equal(R.delta(30,40),-10);assert.equal(R.delta(50,null),null);
  assert.equal(R.normalise({outbound:Infinity,return:-1,total:'30'}).total,null);
});
