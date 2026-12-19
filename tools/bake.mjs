// Bake renderer-native assets from the same mesh generators used by the web build.
// No browser, GPU, external packages or online assets are required.
import fs from 'node:fs';
import vm from 'node:vm';
import { gzipSync } from 'node:zlib';

const src = name => fs.readFileSync(new URL('../src/' + name + '.js', import.meta.url), 'utf8');
for (const name of ['sim', 'mesh', 'car', 'bodywork', 'damage', 'medina', 'world', 'effects',
  'el-jadida-data', 'city', 'city-world']) {
  vm.runInThisContext(src(name), { filename: name + '.js' });
}

// Inject an upload sink into the renderer. This reuses its shadow and flame
// geometry, too. The ordinary driver's lazy paint cache isn't needed here.
const Scene = vm.runInThisContext('(function(makeWorld){\n' + src('renderer') + '\nreturn Renderer;})');
const meshes = [];
let world;
const upload = m => {
  meshes.push(m);
  return meshes.length - 1;
};
Scene(sink => (world = makeWorld(sink)))({ upload });
const [shadow, flame] = [meshes.length - 2, meshes.length - 1];
if (meshes[shadow].data[9] !== 7 || meshes[flame].data[9] !== 5)
  throw new Error('Unexpected renderer effects. Check the mesh upload order.');
const paints = {};
for (const color of Sim.colors) {
  const model = new Mesh(3);
  buildCar(model, color);
  paints[color] = meshes.push(model) - 1;
}

const glassOrigins=Array.from({length:12},(_,i)=>glassOrigin(Math.floor(i/3),i%3));
const reference = meshes[Object.values(paints)[0]];
const { targets, panes, anchors } = makeDamageRig(reference);
// Native replacement uses each pane's consecutive run of triangles.
let last = -1;
for (const indices of panes) {
  if (!indices.length || indices[0] <= last || indices.some((t,i)=>t!==indices[0]+i))
    throw Error('Glass must be contiguous and ordered.');
  last = indices.at(-1);
}
const u32 = value => {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value);
  return bytes;
};
// ZR01, byte length of UTF-8 manifest, manifest, then mesh records. Each
// record begins with a vertex count followed by ten float32 values per vertex.
const dir = new URL('../native/generated/', import.meta.url);
fs.mkdirSync(dir, {recursive:true});
function archive(file, models, manifest) {
  const meta = Buffer.from(JSON.stringify({ ...manifest, count:models.length }));
  const blocks = [Buffer.from('ZR01'), u32(meta.length), meta];
  let count = 0;
  for (const { data } of models) {
    if (data.length % 30 || !data.every(Number.isFinite)) throw new Error('Invalid triangle stream');
    count += data.length / 10;
    const raw = Buffer.allocUnsafe(4 * data.length);
    for (let i = 0; i < data.length; i++) raw.writeFloatLE(data[i], i * 4);
    blocks.push(u32(data.length / 10), raw);
  }
  const raw = Buffer.concat(blocks);
  if (raw.length > 67108864) throw new Error(`${file} dépasse la limite de décompression Godot`);
  const bytes = gzipSync(raw, {level:9});
  fs.writeFileSync(new URL(file, dir), bytes);
  console.log(`${file} • ${models.length} meshes • ${count / 3} triangles • ${bytes.length} bytes`);
}
archive('coast.zrb', meshes, { world, shadow, flame, paints, glassOrigins, anchors, panes });
if (City.network) {
  const cityMeshes = [];
  const city = makeCityWorld(City.network, mesh => cityMeshes.push(mesh)-1);
  archive('city.zrb', cityMeshes, { city });
} else {
  fs.rmSync(new URL('city.zrb', dir), {force:true});
}
fs.writeFileSync(new URL('city.json',dir),JSON.stringify(City.network?.data ?? null));
// ZRD1 contains 12 sparse float fields (vertex index, dx, dy, dz, wear)
// and 4 panes × 3 damage stages × 3 strike positions in standard mesh format.
const deformation = [Buffer.from('ZRD1')];
function record(floats) {
  if (!floats.length || !floats.every(Number.isFinite)) throw Error('Invalid deformation data');
  const raw = Buffer.allocUnsafe(floats.length * 4);
  for (let i = 0; i < floats.length; i++) raw.writeFloatLE(floats[i], i * 4);
  deformation.push(u32(raw.length), raw);
}
for (const field of targets) record(field);
for (let pane = 0; pane < 4; pane++) {
  for (let stage = 1; stage <= 3; stage++) {
    for (let origin = 0; origin < 3; origin++) {
      const replacement = new Mesh(3);
      buildDamageGlass(replacement, pane, stage, origin);
      if (replacement.data.length % 30) throw Error('Partial window triangle');
      record(replacement.data);
    }
  }
}
const damage = gzipSync(Buffer.concat(deformation), {level:9});
fs.writeFileSync(new URL('damage.zrb', dir), damage);
console.log('damage.zrb • 12 zones • 36 glass meshes • ' + damage.length + ' bytes');
for(const [from,to] of [
  ['BarlowCondensed_700Bold_Italic.woff','display.bin'],
  ['SpaceGrotesk_700Bold.woff','text.bin'],
  ['barlow-condensed-OFL.txt','barlow-condensed-OFL.txt'],
  ['space-grotesk-OFL.txt','space-grotesk-OFL.txt']
]) fs.copyFileSync(new URL('../fonts/'+from, import.meta.url),new URL(to,dir));
