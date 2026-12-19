// Bake renderer-native assets from the same mesh generators used by the web build.
// No browser, GPU, external packages or online assets are required.
import fs from 'node:fs';
import vm from 'node:vm';
import { gzipSync } from 'node:zlib';

const src = name => fs.readFileSync(new URL('../src/' + name + '.js', import.meta.url), 'utf8');
for (const name of ['sim', 'mesh', 'car', 'medina', 'world', 'effects']) {
  vm.runInThisContext(src(name), { filename: name + '.js' });
}

// Inject an upload sink into the renderer. This reuses its shadow and flame
// geometry, too. The ordinary driver's lazy paint cache isn't needed here.
const Scene = vm.runInThisContext('(function(makeWorld){\n' + src('renderer') + '\nreturn Renderer;})');
const meshes = [];
let world;
Scene(upload => (world = makeWorld(upload)))({ upload(m) {
  meshes.push(m);
  return meshes.length - 1;
}});
const [shadow, flame] = [meshes.length - 2, meshes.length - 1];
if (meshes[shadow].data[9] !== 7 || meshes[flame].data[9] !== 5)
  throw new Error('Unexpected renderer effects. Check the mesh upload order.');
const paints = {};
for (const color of Sim.colors) {
  const model = new Mesh(3);
  buildCar(model, color);
  paints[color] = meshes.push(model) - 1;
}

const meta = Buffer.from(JSON.stringify({ world, shadow, flame, paints, count: meshes.length }));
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
  const raw = Buffer.allocUnsafe(4 * data.length);
  for (let i = 0; i < data.length; i++) raw.writeFloatLE(data[i], i * 4);
  blocks.push(u32(data.length / 10), raw);
}
const dir = new URL('../native/generated/', import.meta.url);
fs.mkdirSync(dir, {recursive:true});
const bytes = gzipSync(Buffer.concat(blocks), {level:9});
fs.writeFileSync(new URL('coast.zrb', dir), bytes);
console.log('coast.zrb • ' + meshes.length + ' meshes • ' + count / 3 + ' triangles • ' + bytes.length + ' bytes');
for(const [from,to] of [
  ['BarlowCondensed_700Bold_Italic.woff','display.bin'],
  ['SpaceGrotesk_700Bold.woff','text.bin'],
  ['barlow-condensed-OFL.txt','barlow-condensed-OFL.txt'],
  ['space-grotesk-OFL.txt','space-grotesk-OFL.txt']
]) fs.copyFileSync(new URL('../fonts/'+from, import.meta.url),new URL(to,dir));
