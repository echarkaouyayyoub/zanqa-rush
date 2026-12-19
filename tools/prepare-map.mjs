// Generate the identical licensed geography for the browser and Godot.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=fileURLToPath(new URL('..',import.meta.url));
const raw=readFileSync(root+'/data/eljadida.geo.json','utf8');
const map=JSON.parse(raw);
map.id='el-jadida-'+createHash('sha256').update(raw).update('\0rules07r2').digest('hex').slice(0,12);
const json=JSON.stringify(map);
mkdirSync(root+'/native/generated',{recursive:true});
writeFileSync(root+'/src/eljadida-map.js','// OpenStreetMap contributors · ODbL, https://www.openstreetmap.org/copyright\n'+'globalThis.ElJadidaMap='+json.replace(/</g,'\\u003c')+';\n');
writeFileSync(root+'/native/generated/map.json',json+'\n');
writeFileSync(root+'/native/generated/LICENCE-ELJADIDA.txt',readFileSync(root+'/data/LICENCE-ELJADIDA.md'));
console.log('Carte OSM '+map.id+' : '+map.roads.length+' rues, '+map.buildings.length+' bâtiments');
