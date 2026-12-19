import './prepare-city.mjs';
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const read=path=>readFileSync(path,'utf8');
const styles=read('src/game.css').replace(/\.\.\/(fonts\/[\w.-]+\.woff)/g,
  (_,path)=>'data:font/woff;base64,'+readFileSync(path).toString('base64'));
const licenses=['barlow-condensed','space-grotesk'].map(f=>read('fonts/'+f+'-OFL.txt')).join('\n');
const mapLicense=read('data/LICENCE-CITY.md');
const html=read('index.html')
  .replace('<link rel="stylesheet" href="src/game.css">',()=>'<style>'+styles+'</style>')
  .replace(/<script src="(src\/[\w.-]+)"><\/script>/g,(_,path)=>'<script>\n'+read(path)+'\n</script>')
  .replace('</body>',()=>'<script type="text/plain" id="font-licenses">\n'+licenses+'</script>\n<script type="text/plain" id="map-license">\n'+mapLicense+'</script>\n</body>');
mkdirSync('dist',{recursive:true});
writeFileSync('dist/Zanqa-Rush.html',html);
console.log('dist/Zanqa-Rush.html');
