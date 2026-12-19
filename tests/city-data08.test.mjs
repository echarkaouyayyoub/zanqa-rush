import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import '../src/el-jadida-data.js';
const data=globalThis.ZanqaCityData;
test('complete source-backed OSM network, bounded nodes and valid unique road segments', ()=>{
  assert.equal(data.source.license,'ODbL 1.0');
  assert.deepEqual(data.source.bbox,[-8.56,33.19,-8.445,33.278]);
  assert.equal(data.source.tiles.length,16);
  assert.ok(data.source.tiles.every(t=>/^https:\/\/api\.openstreetmap\.org\/api\/0\.6\/map\?bbox=/.test(t.url)&&/^[a-f0-9]{64}$/.test(t.sha256)));
  assert.ok(data.edges.length>50000&&data.buildings.length>10000);
  assert.ok(data.stats.largestComponent/data.nodes.length>.98);
  const [x0,z0,x1,z1]=data.bounds;
  assert.ok(data.nodes.every(([x,z])=>Number.isFinite(x)&&Number.isFinite(z)&&x>=x0-.01&&x<=x1+.01&&z>=z0-.01&&z<=z1+.01));
  const seen=new Set();
  for(const [a,b,half,kind] of data.edges){
    assert.ok(Number.isInteger(a)&&Number.isInteger(b)&&a>=0&&b>=0&&a<data.nodes.length&&b<data.nodes.length&&a!==b);
    assert.ok(Math.hypot(data.nodes[a][0]-data.nodes[b][0],data.nodes[a][1]-data.nodes[b][1])>.01);
    assert.ok(half>=1.9&&half<=12&&[0,1,2].includes(kind));
    const id=Math.min(a,b)+':'+Math.max(a,b);
    assert.ok(!seen.has(id));seen.add(id);
  }
});
test('geometry includes the actual Atlantic shoreline, land, footprints and road widths',()=>{
  const contains=(poly,[x,z])=>{
    let yes=false;
    for(let i=0,j=poly.length-1;i<poly.length;j=i++){
      const [a,b]=poly[i],[c,d]=poly[j];
      if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)yes=!yes;
    }
    return yes;
  };
  assert.equal(data.stats.coastFragmentsIncomplete,0);
  assert.equal(data.land.length,1);
  assert.ok(contains(data.land[0],[0,0])); // origin on Avenue Mohammed VI
  assert.ok(!contains(data.land[0],[-1500,-2800])); // Atlantic north of city
  assert.ok(data.roads.some(r=>r.highway==='residential'));
  assert.ok(data.roads.some(r=>r.highway==='footway'));
  assert.ok(data.roads.some(r=>r.highway==='track'));
  assert.ok(data.roads.every(r=>r.points.length>=2&&r.width>=3.8));
  assert.equal(data.roads.some(r=>r.highway==='steps'),false);
  const disk=JSON.parse(readFileSync(new URL('../data/city.geo.json',import.meta.url),'utf8'));
  assert.deepEqual(disk,data);
});
