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

test('adapted El Jadida widths include traversable shoulders, painted lanes and separate pavements',()=>{
  const network=ctx.City.prepare({
    id:'el-jadida-city-fixture',bounds:[-25,-50,115,50],
    nodes:[[0,0],[45,0],[90,0],[45,38],[45,-36]],
    edges:[[0,1,2.5,2],[1,2,2.5,2],[1,3,2.4,1],[1,4,1.6,0]],
    coast:[],land:[[[-25,-50],[115,-50],[115,50],[-25,50]]],
    buildings:[
      {id:4,points:[[10,4],[32,4],[32,17],[10,17]],levels:3,type:'commercial'},
      {id:5,points:[[58,-19],[80,-19],[80,-10],[58,-10]],levels:3}
    ],surfaces:[]
  });
  const meshes=[];
  const world=ctx.makeCityWorld(network,m=>(meshes.push(Array.from(m.data)),meshes.length-1));
  assert.equal(network.roads[0].pavedHalf,6.25);
  assert.equal(network.roads[0].half,7);
  assert.equal(network.roads[2].half,5.4);
  assert.equal(network.roads[3].half,3.3);
  assert.ok(world.stats.shoulderTriangles>0&&world.stats.roadMarkings>0);
  assert.equal(world.stats.clippedBuildings,1);

  const triangles=meshes.flatMap(m=>Array.from({length:m.length/30},(_,i)=>m.slice(i*30,(i+1)*30)));
  const projectedContains=(t,x,z)=>{
    const cross=(ax,az,bx,bz)=>(bx-ax)*(z-az)-(bz-az)*(x-ax);
    const area=(t[10]-t[0])*(t[22]-t[2])-(t[12]-t[2])*(t[20]-t[0]);
    if(Math.abs(area)<1e-7)return false;
    return [cross(t[0],t[2],t[10],t[12]),cross(t[10],t[12],t[20],t[22]),cross(t[20],t[22],t[0],t[2])]
      .every(s=>s*area>=-1e-6);
  };
  const surface=(kind,x,z)=>triangles.some(t=>t[9]===kind&&(kind!==24||t[1]>-.006)&&projectedContains(t,x,z));
  // Between junctions, independently test visual and simulation footprints.
  assert.ok(surface(1,17,6.20));
  assert.ok(!surface(1,17,6.70));
  assert.ok(surface(24,17,6.70));
  assert.ok(ctx.City.onRoad(network,17,6.70));
  assert.ok(!surface(1,17,7.10)&&!surface(24,17,7.10));
  assert.ok(!ctx.City.onRoad(network,17,7.10));
  assert.ok(surface(26,66,-8.2),'sidewalk beyond shoulder');
  assert.ok(!ctx.City.onRoad(network,66,-8.2),'curb cannot block a pass');
  assert.ok(surface(1,45,0),'unpartitioned intersection');
  assert.ok(triangles.some(t=>t[9]===25&&Math.abs(Math.abs(t[2])-3.125)<.1),'four-lane boulevard paint');
  for(const t of triangles.filter(t=>[21,22,23,29].includes(t[9]))){
    for(let i=0;i<30;i+=10)assert.ok(!ctx.City.onRoad(network,t[i],t[i+2]),'facade or detail intrudes on traversable shoulder');
  }
});


test('Known paving, gravel, dirt, sand and concrete use matching materials and no paint on loose surfaces',()=>{
  const surfaces=['paving','gravel','dirt','sand','concrete','asphalt'];
  const nodes=surfaces.flatMap((_,i)=>[[0,i*30],[100,i*30]]);
  const network=ctx.City.prepare({id:'fixture',bounds:[-20,-20,120,180],nodes,
    edges:surfaces.map((_,i)=>[i*2,i*2+1,6,2])});
  network.roads.forEach((r,i)=>r.surface=surfaces[i]);
  const meshes=[];
  const w=ctx.makeCityWorld(network,m=>(meshes.push(Array.from(m.data)),meshes.length-1));
  assert.equal(w.stats.lodTriangles.reduce((a,b)=>a+b,0),w.stats.triangles);
  const kinds=[96,97,98,99,100,1],seen=new Set();
  for(const m of meshes)for(let i=0;i<m.length;i+=30){
    const k=m[i+9];
    if(kinds.includes(k))seen.add(k);
    if(k===25){
      const z=(m[i+2]+m[i+12]+m[i+22])/3;
      assert.ok(z>110,'no painted lanes on loose or cobbled roads');
    }
  }
  assert.equal(seen.size,6,'all six material IDs appear');
  assert.ok(w.stats.roadMarkings>0,'asphalt/concrete still painted');
});
