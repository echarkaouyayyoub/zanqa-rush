// Generate identical city geography from the licensed offline database.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
const map=JSON.parse(readFileSync(root+'/data/city.geo.json','utf8'));
if(!map.id||!map.nodes?.length||!map.edges?.length)throw Error("City unavailable: run tools/import-city-osm.py first");
const json=JSON.stringify(map);
mkdirSync(root+'/native/generated',{recursive:true});
writeFileSync(root+'/src/el-jadida-data.js','// © OpenStreetMap contributors · ODbL 1.0; see data/LICENCE-CITY.md.\n'+'globalThis.ZanqaCityData='+json.replace(/</g,'\\u003c')+';\n');
writeFileSync(root+'/native/generated/city.json',json+'\n');
writeFileSync(root+'/native/generated/LICENCE-CITY.txt',readFileSync(root+'/data/LICENCE-CITY.md'));
console.log(map.id+': '+map.nodes.length+' points · '+map.edges.length+' road segments · '+map.buildings.length+' buildings');
