import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInThisContext} from 'node:vm';

for(const f of ['sim','mesh','car','bodywork','damage'])
  runInThisContext(readFileSync(new URL('../src/'+f+'.js',import.meta.url),'utf8'));
const paint=Sim.colors[0];
const grid=()=>Sim.create([0,1,2,3].map(i=>({id:String(i),color:paint}))).cars;

test('Identical paint, four independent bodies, replay from full state and undamaged rematch',()=>{
  const uploaded=[],data=new Float32Array([-.65,.28,2.29,0,1,0,0,0,1,5]);
  const get=garage({upload:m=>{uploaded.push(m);return m;}},{data},{data});
  const cars=grid(),clean=get(cars[0]);
  const original=new Float32Array(clean.body.data);
  cars.forEach((c,i)=>{c.dents[3*i+1]=88;c.glass[i]=3;});
  const variants=cars.map(get);
  assert.equal(new Set(variants.map(v=>v.body)).size,4);
  const before=uploaded.length;
  for(const c of structuredClone(cars).reverse())assert.equal(get(c),variants[c.slot]);
  assert.equal(uploaded.length,before);
  assert.notDeepEqual(variants[1].flame.data,data);
  assert.deepEqual(variants[0].flame.data,data);
  for(const c of cars){
    const out=get(c);
    assert.equal(out.body.replace,2*c.slot);
    assert.ok(out.body.data.every(Number.isFinite));
    assert.equal(out.body.data.length%30,0);
    for(const i of clean.stock.wheels)
      assert.deepEqual(out.body.data.subarray(i*30,i*30+30),original.subarray(i*30,i*30+30));
  }
  const snapshot=structuredClone(cars[0]);
  cars[0].dents[9]=95;cars[0].glass[3]=2;
  assert.notEqual(get(cars[0]),variants[0]);
  assert.deepEqual(get(snapshot).body.data,variants[0].body.data);
  for(const c of grid())assert.equal(get(c),clean);
  assert.deepEqual(new Float32Array(clean.stock.data),original);
});

test('A crushed car replaces exactly the struck panes and recomputes normals',()=>{
  const mesh=new Mesh(3);
  buildCar(mesh,paint);
  const rig=makeDamageRig(mesh),[c]=grid();
  c.dents.fill(100);
  c.origins=[2,0,1,1];c.glass=[3,3,3,3];
  const {data}=damagedCar(mesh,rig,c);
  assert.equal(data.length,mesh.data.length-mesh.panes.flat().length*30+
    Array.from(rig.replacements.values()).reduce((sum,f)=>sum+f.length,0));
  assert.ok(data.every(Number.isFinite));
  let different=0;
  for(let i=0;i<mesh.panes[0][0]*30;i+=10){
    const p=mesh.data;
    assert.ok(Math.abs(data[i]-p[i])<=.3001&&Math.abs(data[i+1]-p[i+1])<=.2201&&Math.abs(data[i+2]-p[i+2])<=.5701);
    if(Math.abs(data[i+3]-p[i+3])>.01)different++;
  }
  assert.ok(different>100);
});
