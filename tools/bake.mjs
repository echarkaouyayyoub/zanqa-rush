// Bake renderer-native assets from the same mesh generators used by the web build.
// No browser, GPU, external packages or online assets are required.
import './prepare-map.mjs';
import './prepare-city.mjs';
import fs from 'node:fs';
import vm from 'node:vm';
import { gzipSync } from 'node:zlib';

const src = name => fs.readFileSync(new URL('../src/' + name + '.js', import.meta.url), 'utf8');
for (const name of ['sim','el-jadida-data','city','mesh','car','bodywork','damage','medina','coast','geoworld','world','city-world','light','effects']) {
  vm.runInThisContext(src(name), { filename: name + '.js' });
}

// Inject an upload sink into the renderer. This reuses its shadow and flame
// geometry, too. The ordinary driver's lazy paint cache isn't needed here.
const Scene = vm.runInThisContext('(function(makeWorld,makeCityWorld){\n' + src('renderer') + '\nreturn Renderer;})');
const meshes = [];
let lighting;
let world;
Scene(upload => (world = makeWorld(upload)), (network,upload) => (world = makeCityWorld(network,upload)))({ lightSize: 2048, lighting(depth, surface, projection){lighting={depth,surface,projection};}, upload(m) {
  if(m.data.length%30||!m.data.every(Number.isFinite))throw Error('Invalid triangle stream');
  meshes.push({data:new Float32Array(m.data),carShadow:m.carShadow,flameId:m.flameId});
  return meshes.length - 1;
}});
const shadow=meshes.findIndex(m=>m.carShadow),flames={};
meshes.forEach((m,i)=>{if(m.flameId)flames[m.flameId]=i;});
if(shadow<0||Object.keys(flames).length!==carModelIds.length)throw Error('Missing shadow or flame assets.');
const modelPaints={},rigs={},anchors={},panes={},glassOrigins={},specs={};
for(const id of carModelIds){
  modelPaints[id]={};
  for(const color of Sim.colors){
    const model=new Mesh(3);
    buildCar(model,color,id);
    modelPaints[id][color]=meshes.push(model)-1;
  }
  const reference=meshes[Object.values(modelPaints[id])[0]];
  const rig=rigs[id]=makeDamageRig(reference);
  anchors[id]=rig.anchors;panes[id]=rig.panes;
  let last=-1;
  for(const indices of rig.panes){
    if(!indices.length||indices[0]<=last||indices.some((t,i)=>t!==indices[0]+i))throw Error("Glass must be contiguous and ordered: "+id);
    last=indices.at(-1);
  }
  glassOrigins[id]=Array.from({length:12},(_,i)=>glassOrigin(Math.floor(i/3),i%3,id));
  const c=carSpec(id);
  specs[id]={length:c.length,width:c.width,height:c.height,wheelbase:c.wheelbase,trackF:c.trackF,trackR:c.trackR,
    radius:c.radius,front:c.front,rear:c.rear,head:c.head,tail:c.tail,pipes:c.pipes,tread:c.tread};
}
const paints=modelPaints.zr27,flame=flames.zr27;
const meta=Buffer.from(JSON.stringify({
  world,shadow,flame,paints,modelPaints,flames,specs,glassOrigins:glassOrigins.zr27,modelGlassOrigins:glassOrigins,
  anchors:anchors.zr27,panes:panes.zr27,modelAnchors:anchors,modelPanes:panes,rigModels:carModelIds,
  sunProjection:lighting.projection, count:meshes.length
}));
const u32 = value => {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value);
  return bytes;
};
// ZR01, byte length of UTF-8 manifest, manifest, then mesh records. Each
// record begins with a vertex count followed by ten float32 values per vertex.
const blocks = [Buffer.from('ZR01'), u32(meta.length), meta];
let count = 0;
for (const { data } of meshes) {
  if (data.length % 30 || !data.every(Number.isFinite)) throw new Error('Invalid triangle stream');
  count += data.length / 10;
  const packed=data instanceof Float32Array?data:new Float32Array(data);
  const raw=Buffer.from(packed.buffer,packed.byteOffset,packed.byteLength);
  blocks.push(u32(data.length / 10), raw);
}
const dir = new URL('../native/generated/', import.meta.url);
fs.mkdirSync(dir, {recursive:true});
fs.writeFileSync(new URL('sun.bin', dir), lighting.depth);
fs.writeFileSync(new URL('surface.bin', dir), lighting.surface);
// ZRD2 contains a record set per model: 12 sparse float fields (vertex index, dx, dy, dz, wear)
// and 4 panes × 3 damage stages × 3 strike positions in standard mesh format.
const deformation = [Buffer.from('ZRD2')];
function record(floats) {
  if (!floats.length || !floats.every(Number.isFinite)) throw Error('Invalid deformation data');
  const raw = Buffer.allocUnsafe(floats.length * 4);
  for (let i = 0; i < floats.length; i++) raw.writeFloatLE(floats[i], i * 4);
  deformation.push(u32(raw.length), raw);
}
for(const id of carModelIds){
  for(const field of rigs[id].targets)record(field);
  for(let pane=0;pane<4;pane++)for(let stage=1;stage<=3;stage++)for(let origin=0;origin<3;origin++){
    const replacement=new Mesh(3);
    buildDamageGlass(replacement,pane,stage,origin,id);
    if(replacement.data.length%30)throw Error('Partial window triangle');
    record(replacement.data);
  }
}
const damage = gzipSync(Buffer.concat(deformation), {level:9});
fs.writeFileSync(new URL('damage.zrb', dir), damage);
console.log('damage.zrb • '+carModelIds.length+' models • 12 zones + 36 glass meshes/model • ' + damage.length + ' bytes');
const bytes = gzipSync(Buffer.concat(blocks), {level:5});
fs.writeFileSync(new URL('coast.zrb', dir), bytes);
console.log('coast.zrb • ' + meshes.length + ' meshes • ' + count / 3 + ' triangles • ' + bytes.length + ' bytes');
for(const [from,to] of [
  ['BarlowCondensed_700Bold_Italic.woff','display.bin'],
  ['SpaceGrotesk_700Bold.woff','text.bin'],
  ['barlow-condensed-OFL.txt','barlow-condensed-OFL.txt'],
  ['space-grotesk-OFL.txt','space-grotesk-OFL.txt']
]) fs.copyFileSync(new URL('../fonts/'+from, import.meta.url),new URL(to,dir));
