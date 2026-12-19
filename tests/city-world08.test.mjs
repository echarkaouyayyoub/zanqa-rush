import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const ctx={};
for(const name of ['mesh','city','city-world']){
  runInNewContext(readFileSync(new URL('../src/'+name+'.js',import.meta.url),'utf8'),ctx);
}

test('city scenery shares the traversable streets, concave footprint and real coast',()=>{
  const network=ctx.City.prepare({
    id:'fixture',bounds:[-40,-40,100,100],
    nodes:[[0,0],[0,30],[35,0],[35,30]],
    edges:[[0,1,3.5,2],[0,2,3.5,2],[2,3,3,1],[1,3,2,0]],
    coast:[[[100,-20],[90,50],[100,100]]],
    land:[[[-40,-40],[100,-40],[100,100],[-40,100]]],
    buildings:[
      {id:1,points:[[4,5],[14,5],[14,10],[9,10],[9,17],[4,17]],levels:3},
      {id:2,points:[[-13,6],[-2,6],[-2,15],[-13,15]],levels:2}
    ],
    surfaces:[{id:3,type:'park',points:[[45,40],[64,40],[64,75],[45,75]]}],
  });
  const meshes=[];
  const w=ctx.makeCityWorld(network,m=>(meshes.push(Array.from(m.data)),meshes.length-1));
  assert.equal(w.stats.buildings,2);
  assert.equal(w.stats.clippedBuildings,1);
  assert.equal(w.stats.skippedBuildings,0);
  assert.ok(w.groups.length>0 && w.groups.some(g=>g.detail));
  assert.ok(w.groups.every(g=>g.bounds.length===4 && g.bounds.every(Number.isFinite)));
  assert.ok(meshes.every(m=>m.length%30===0 && m.every(Number.isFinite)));
  assert.equal(w.markers.length,2);
  const triangles=meshes.flatMap(m=>Array.from({length:m.length/30},(_,i)=>m.slice(i*30,(i+1)*30)));
  assert.ok(triangles.some(t=>t[9]===2),'water geometry');
  assert.ok(triangles.some(t=>t[9]===1),'asphalt geometry');
  assert.ok(triangles.some(t=>t[9]===21),'facade geometry');
  assert.ok(triangles.some(t=>t[9]===22),'glass geometry');
  // Building walls and roofs must be outside even an inferred wider road.
  for(const t of triangles.filter(t=>t[9]===21)){
    for(let i=0;i<30;i+=10){
      assert.ok(!ctx.City.onRoad(network,t[i],t[i+2]),'structure intrudes on driveable road');
    }
  }
});
