import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx={};
for(const file of ['sim','mesh','car','bodywork','damage'])
  vm.runInNewContext(fs.readFileSync(new URL('../src/'+file+'.js',import.meta.url),'utf8'),ctx);
const {Mesh,carId,carSpec,carFrontWheel,carRearWheel,buildCar,buildDamageGlass,makeDamageRig,damagedCar,carFlame,garage,glassOrigin}=vm.runInNewContext('({Mesh,carId,carSpec,carFrontWheel,carRearWheel,buildCar,buildDamageGlass,makeDamageRig,damagedCar,carFlame,garage,glassOrigin})',ctx);
const ids=['zr27','golf','m3','mustang'];
const specs={golf:[4.268,1.799,1.442,2.637],m3:[4.492,1.780,1.372,2.731],mustang:[4.784,1.915,1.381,2.720]};
const stock=new Map(ids.map(id=>{const m=new Mesh(3);buildCar(m,'#ce402b',id);return [id,m];}));
const xyz=(m,tri,k)=>m.data.slice(tri*30+k*10,tri*30+k*10+3);
function shape(m){const coords=[];for(let k=0;k<m.data.length;k+=10)coords.push(m.data.slice(k,k+3));return coords;}

test('All roster models carry original geometry, distinct dimensions and real axle centres',()=>{
  assert.equal(carId('constructor'),'zr27');assert.equal(carSpec('unknown'),carSpec('zr27'));
  let sizes=new Set(),silhouettes=new Set();
  for(const id of ids){
    const m=stock.get(id),sp=carSpec(id),pts=shape(m);
    assert.ok(m.data.every(Number.isFinite));sizes.add(m.data.length);silhouettes.add(JSON.stringify(pts));
    const dims=[0,1,2].map(j=>Math.max(...pts.map(v=>v[j]))-Math.min(...pts.map(v=>v[j])));
    assert.ok(Math.abs(dims[0]-sp.width)<.42&&Math.abs(dims[1]-sp.height)<.10&&Math.abs(dims[2]-sp.length)<.17);
    if(specs[id])assert.deepEqual([sp.length,sp.width,sp.height,sp.wheelbase],specs[id]);
    assert.ok(Math.abs(carRearWheel(id)[2]-carFrontWheel(id)[2]-sp.wheelbase)<1e-10);
    const rigid=[...m.wheels,...m.panes.flat()];assert.equal(new Set(rigid).size,rigid.length);
    const corners=new Set();
    for(const i of m.wheels){const p=xyz(m,i,0),axle=p[2]<0?carFrontWheel(id):carRearWheel(id);
      assert.ok(Math.abs(Math.abs(p[0])-axle[0])<.19);
      assert.ok(Math.hypot(p[1]-axle[1],p[2]-axle[2])<sp.radius+.006);
      corners.add([Math.sign(p[0]),Math.sign(p[2])].join(','));
    }
    assert.equal(corners.size,4);
  }
  assert.equal(sizes.size,4);assert.equal(silhouettes.size,4);
});

test('Every production window pattern replaces the correct glass and damaged tyres remain rigid',()=>{
  for(const id of ids.slice(1)){
    const m=stock.get(id),rig=makeDamageRig(m);
    for(let pane=0;pane<4;pane++)for(let section=0;section<3;section++){
      assert.ok(glassOrigin(pane,section,id).every(Number.isFinite));
      for(let stage=1;stage<=3;stage++){
        const patch=new Mesh(3);buildDamageGlass(patch,pane,stage,section,id);
        assert.ok(patch.data.length>30&&patch.data.every(Number.isFinite));
      }
    }
    const c={dents:Array(12).fill(85),glass:[0,0,0,0],origins:[2,1,0,2]};
    const deformed=damagedCar(m,rig,c);assert.ok(deformed.data.some((v,i)=>Math.abs(v-m.data[i])>1e-4));
    assert.ok(deformed.data.every(Number.isFinite));
    for(const t of m.wheels)assert.deepEqual(Array.from(deformed.data.slice(t*30,t*30+30)),Array.from(m.data.slice(t*30,t*30+30),Math.fround));
    c.glass.fill(3);const fractured=damagedCar(m,rig,c);assert.ok(fractured.data.every(Number.isFinite));assert.equal(fractured.mounts.length,4);
    assert.notEqual(fractured.data.length,m.data.length);
  }
});

test('Garage cache switches silhouettes, not only paints, with same slot and damage signature',()=>{
  let i=0;const flames={},jets={};for(const id of ids){const m=new Mesh(5);carFlame(m,id);flames[id]={id};jets[id]=m;}
  const driver={upload:m=>({index:i++,length:m.data.length})};const car=garage(driver,jets,flames);
  const driverCar={slot:0,color:'#ce402b',model:'golf',dents:Array(12).fill(25),glass:[2,1,3,2],origins:[1,2,1,0]};
  const golf=car(driverCar);assert.equal(car({...driverCar}),golf);
  driverCar.model='m3';const bmw=car(driverCar);assert.notEqual(bmw.body.index,golf.body.index);assert.notEqual(bmw.flame.length,golf.flame.length);
  driverCar.dents.fill(0);driverCar.glass.fill(0);assert.equal(car(driverCar).stock.model,'m3');driverCar.model='mustang';assert.equal(car(driverCar).stock.model,'mustang');
});
