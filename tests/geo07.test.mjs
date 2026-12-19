import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const ctx={};
for(const src of ['eljadida-map','sim','mesh','car','bodywork','damage'])
  runInNewContext(read('src/'+src+'.js'),ctx);
const Sim=ctx.Sim,map=Sim.map;

test('Actual OSM provenance, projected road loop and surrounding data',()=>{
  const raw=JSON.parse(read('data/eljadida.geo.json'));
  assert.equal(map.source.license,'ODbL 1.0');
  assert.match(map.id,/^el-jadida-[a-f0-9]{12}$/);
  assert.match(map.source.url,/api\.openstreetmap\.org/);
  assert.ok(map.roads.length>1000&&map.buildings.length>3500);
  assert.ok(map.coast.length&&map.route.length>100);
  assert.equal(map.routeNodeIds.length,map.route.length);
  assert.deepEqual(JSON.parse(JSON.stringify(map.route)),raw.route);
  const rad=Math.PI/180;
  for(const [i,[lon,lat]] of raw.routeGeo.entries()){
    const [x,_,z]=raw.route[i];
    assert.ok(Math.abs(x-(lon-raw.origin[0])*rad*6371000*Math.cos(raw.origin[1]*rad))<2);
    assert.ok(Math.abs(z-(raw.origin[1]-lat)*rad*6371000)<2);
  }
  assert.ok(Math.abs(Sim.length-raw.routeLengthM)<80);
  assert.deepEqual(Sim.center(0),Sim.center(Sim.length));
  for(let s=0;s<Sim.length;s+=1.1) {
    assert.ok(Object.values(Sim.point(s)).every(Number.isFinite));
    assert.ok(Number.isFinite(Sim.curve(s)));
  }
});
test('Three modeled production cars use different dimensions, acceleration and mass',()=>{
  const profiles=['golf','m3','mustang'].map(model=>Sim.models[model]);
  assert.ok(profiles[0].width<profiles[2].width);
  assert.equal(new Set(profiles.map(p=>p.mass)).size,3);
  assert.equal(new Set(profiles.map(p=>p.wheelbase)).size,3);
  const signatures=['golf','m3','mustang'].map(model=>{
    const c=Sim.create([{id:'me',model,color:Sim.colors[0]}]).cars[0];
    assert.equal(c.model,model);
    const state={time:0,phase:'race',impactSeq:0,cars:[c]};
    c.s=45;
    for(let i=0;i<140;i++)Sim.step(state,{me:{gas:true}},1/60);
    return c.v;
  });
  assert.equal(new Set(signatures.map(v=>v.toFixed(2))).size,3);
});
test('All four model choices complete two laps of the real city as bots',()=>{
  const models=['golf','m3','mustang','zr27'];
  const state=Sim.create(models.map((model,i)=>({id:String(i),name:model,bot:true,model,color:Sim.colors[i]})));
  for(let i=0;i<33000&&state.phase!=='finished';i++)Sim.step(state,{},1/60);
  assert.equal(state.phase,'finished');
  assert.ok(state.cars.every(c=>c.finish>60&&c.finish<550));
  assert.deepEqual(Array.from(state.cars,c=>c.model),models);
  assert.ok(state.cars.every(c=>Number.isFinite(c.v)&&Number.isFinite(c.x)));
});
