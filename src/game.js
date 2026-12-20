// The only playable activity: a city race A → B → A, using any connected street.
// The shared world is X east / Z south; heading is positive towards west.
// A heading-up map rotates by +heading, so the forward vector is always up.
globalThis.CityNavigation = (() => {
  const offset = (dx,dz,heading=0) => [
    Math.cos(heading)*dx-Math.sin(heading)*dz,
    Math.sin(heading)*dx+Math.cos(heading)*dz
  ];
  const angle = (dx,dz,heading) => {
    const [right,down]=offset(dx,dz,heading);
    return Math.atan2(right,-down);
  };
  // Intersect the ray from the car with the inset map rectangle; independent
  // clamping of X/Y would give a misleading bearing for a diagonal target.
  const edge = (p,origin,w,h,margin) => {
    const dx=p[0]-origin[0],dz=p[1]-origin[1];
    const tx=dx>0?(w-margin-origin[0])/dx:dx<0?(margin-origin[0])/dx:Infinity;
    const tz=dz>0?(h-margin-origin[1])/dz:dz<0?(margin-origin[1])/dz:Infinity;
    const t=Math.max(0,Math.min(1,tx,tz));
    return [origin[0]+dx*t,origin[1]+dz*t];
  };
  return {offset,angle,edge};
})();
// Store independently measured leg minima; the two best legs may come from
// different races, so never add them and label the sum a race record.
globalThis.CityRecords = (() => {
  const fields=['outbound','return','total'];
  const valid=t=>typeof t==='number'&&Number.isFinite(t)&&t>0;
  const normalise=r=>Object.fromEntries(fields.map(k=>[k,valid(r?.[k])?r[k]:null]));
  function complete(car){
    const outbound=car?.split,total=car?.finish;
    if(car?.cityPassed!==true||!valid(outbound)||!valid(total)||total<=outbound)return null;
    return {outbound,return:total-outbound,total};
  }
  function update(record,car){
    const old=normalise(record),current=complete(car);
    if(!current)return old;
    return Object.fromEntries(fields.map(k=>[k,Math.min(old[k]??Infinity,current[k])]));
  }
  function delta(time,best){return valid(time)&&valid(best)?time-best:null;}
  return {normalise,complete,update,delta};
})();
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const show=(id,yes)=>{$(id).hidden=!yes;};
  const set=(id,value)=>{const e=$(id); if(e.textContent!==String(value))e.textContent=String(value);};
  const read=(key,fallback='')=>{try{return localStorage.getItem('zr8-'+key)??fallback;}catch{return fallback;}};
  const save=(key,v)=>{try{localStorage.setItem('zr8-'+key,String(v));}catch{}};
  const format=t=>{const ms=Math.max(0,Math.round(t*1000));return String(Math.floor(ms/60000)).padStart(2,'0')+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');};
  const fmtDistance=d=>d>=1000?(d/1000).toFixed(2).replace('.',',')+' km':Math.round(d)+' m';
  const net=City.network,canvas=$('scene'),map=$('map').getContext('2d');
  let render,screen='home',race=null,paused=false,accum=0,last=performance.now(),lastDraw=0;
  let paint=Sim.colors.includes(read('color'))?read('color'):Sim.colors[0];
  const modelIds=['golf','m3','mustang'];
  let model=modelIds.includes(read('model'))?read('model'):'golf';
  let muted=read('muted')==='true',toastTimer,signal=null,boost=false,passed=false,flash='',until=0,overview=false,startBest=CityRecords.normalise(null);
  const keys=new Set(),held=new Map();
  const player=()=>race?.cars.find(c=>c.id==='me')??race?.cars[0];
  const order=()=>City.rank?City.rank(net,race):race.cars.slice().sort((a,b)=>(a.finish??Infinity)-(b.finish??Infinity));
  // New physics/road widths are not directly comparable to 0.8 records.
  const recordKey=()=>['best010',net.data.id,race.city.from,race.city.to,model].join('-');
  function loadBest(){try{return CityRecords.normalise(JSON.parse(read(recordKey(),'null')));}catch{return CityRecords.normalise(null);}}
  function deltaText(value,best){
    const d=CityRecords.delta(value,best);
    return d===null?'':(' · '+(d<0?'−':'+')+Math.abs(d).toFixed(2)+' s');
  }
  function alertUser(message){set('alert',message);show('alert',true);clearTimeout(toastTimer);toastTimer=setTimeout(()=>show('alert',false),3500);}
  function navigate(next){
    screen=next;show('home',next==='home');show('toolbar',next==='home');
    show('shade',next==='home');show('hud',next==='play');show('overlay',!['home','play'].includes(next));
    for(const p of document.querySelectorAll('.panel'))p.hidden=p.id!==next;
    if(next!=='play'){Sound.stop();resetInput();}
    if(document.activeElement?.tagName==='BUTTON')document.activeElement.blur();
  }
  function home(){race=null;paused=false;toggleMap(false);navigate('home');}
  function paintCar(color){paint=color;save('color',color);[...$('colors').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(Sim.colors[i]===paint)));}
  for(const [i,color] of Sim.colors.entries()){
    const b=document.createElement('button');b.title=['Tangerine','Lagune','Safran','Majorelle','Orchidée','Écume'][i];b.setAttribute('aria-label',b.title);b.style.background=color;b.onclick=()=>paintCar(color);$('colors').append(b);
  }
  paintCar(paint);$('carModel').value=model;
  $('carModel').onchange=()=>{if(modelIds.includes($('carModel').value)){model=$('carModel').value;save('model',model);}};
  function start(same=false){
    if(!net){alertUser('Données cartographiques indisponibles.');return;}
    const pair=same&&race?{from:race.city.from,to:race.city.to}:null;
    race=City.create(net,paint,Math.random,model,3,pair);paused=false;accum=0;startBest=loadBest();signal=null;boost=false;passed=false;flash='';until=0;
    Sound.resetRace();toggleMap(false);set('message','');set('signal','');resetInput();navigate('play');
  }
  function row(parent,c,desc,i){
    const el=document.createElement('div'),dot=document.createElement('i'),value=document.createElement('b');
    el.className='pair';dot.style.background=c.color;value.textContent=desc;
    el.append(dot,document.createTextNode((i+1)+'  '+c.name),value);$(parent).append(el);
  }
  function results(update=false){
    const c=player(),ranking=order(),place=ranking.indexOf(c)+1;
    const legs=CityRecords.complete(c);
    if(!update){
      navigate('results');Sound.event('finish');
      if(legs){const best=CityRecords.update(startBest,c);if(JSON.stringify(best)!==JSON.stringify(startBest))save(recordKey(),JSON.stringify(best));}
    }
    set('outcome',c.finish===null?'Hors délai':place===1?'Victoire !':place+'ᵉ place');
    $('scores').replaceChildren();
    ranking.forEach((p,i)=>row('scores',p,p.finish===null?(race.phase==='finished'?'Non classé':'En course'):format(p.finish),i));
    set('record',!legs?'Course terminée.':('Ton chrono : '+format(legs.total)+' · '+(!startBest.total||legs.total<startBest.total?'Record sur ces points !':'Record : '+format(startBest.total))));
    show('legRecords',!!legs);
    if(legs){
      set('outboundTime',format(legs.outbound)+deltaText(legs.outbound,startBest.outbound));
      set('returnTime',format(legs.return)+deltaText(legs.return,startBest.return));
    }
  }
  $('solo').onclick=()=>start(false);$('restart').onclick=$('again').onclick=()=>start(true);$('newPoints').onclick=()=>start(false);
  $('guide').onclick=()=>navigate('help');for(const b of document.querySelectorAll('.back'))b.onclick=home;
  function updateAudio(){Sound.mute(muted);save('muted',muted);$('soundIcon').setAttribute('href',muted?'#silent':'#volume');set('toggleSound',muted?'Activer le son':'Couper le son');$('audio').setAttribute('aria-pressed',String(!muted));}
  updateAudio();
  const levels={engine:1,effects:1,shake:.7};
  function applyLevel(key,value){if(Number.isFinite(value))levels[key]=Sim.clamp(value/100,0,1);const p=Math.round(levels[key]*100);$(key).value=String(p);set(key+'Value',p+' %');Sound.setLevels(levels.engine,levels.effects);}
  for(const key of Object.keys(levels)){applyLevel(key,Number(read(key,levels[key]*100)));$(key).oninput=()=>{applyLevel(key,Number($(key).value));save(key,$(key).value);};}
  const qualityIds=['auto','high','balanced'];
  let quality=qualityIds.includes(read('quality'))?read('quality'):'auto',effectiveQuality=quality;
  $('quality').value=quality;
  $('quality').onchange=()=>{
    const q=$('quality').value;
    if(qualityIds.includes(q)){quality=q;save('quality',q);effectiveQuality=render?.setQuality?.(q)??q;resize();}
  };
  $('tune').onclick=$('tuneRace').onclick=()=>navigate('settings');$('closeSettings').onclick=()=>navigate(race?'paused':'home');
  $('audio').onclick=$('toggleSound').onclick=()=>{muted=!muted;updateAudio();};
  if(!document.documentElement.requestFullscreen)show('full',false);
  $('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{alertUser('Plein écran indisponible.');}};
  function pause(){if(screen==='play'){paused=true;toggleMap(false);navigate('paused');}else if(screen==='paused'){paused=false;accum=0;navigate('play');}}
  $('pause').onclick=$('resume').onclick=pause;$('reload').onclick=()=>location.reload();
  function resetInput(){keys.clear();held.clear();document.querySelectorAll('[data-key]').forEach(b=>b.classList.remove('active'));}
  const bindings={ArrowLeft:'left',KeyA:'left',KeyQ:'left',ArrowRight:'right',KeyD:'right',ArrowUp:'gas',KeyW:'gas',KeyZ:'gas',ArrowDown:'brake',KeyS:'brake',ShiftLeft:'nitro',ShiftRight:'nitro',KeyN:'nitro',Space:'drift'};
  function input(){const down=k=>keys.has(k)||[...held.values()].includes(k);return {gas:down('gas'),brake:down('brake'),nitro:down('nitro'),drift:down('drift'),steer:Number(down('right'))-Number(down('left'))};}
  function toggleMap(open=!overview){
    overview=open;lastMapTick=-Infinity;$('mapPanel').classList.toggle('overview',open);$('mapToggle').setAttribute('aria-pressed',String(open));set('mapToggle',open?'M · Fermer':'M · Carte');set('mapLabel',open?'RÉSEAU ROUTIER':'CAP DU PILOTE');
  }
  $('mapToggle').onclick=()=>{toggleMap();$('mapToggle').blur();};
  addEventListener('keydown',e=>{
    if(e.repeat)return;Sound.unlock();
    if(e.code==='Escape'){if(screen==='settings')navigate(race?'paused':'home');else if(screen==='play'&&overview)toggleMap(false);else if(['play','paused'].includes(screen))pause();else if(screen!=='errorPanel')home();return;}
    if(screen==='play'&&e.code==='KeyM'){e.preventDefault();toggleMap();return;}
    if(['INPUT','SELECT','BUTTON'].includes(e.target.tagName))return;
    if(screen==='home'&&e.code==='Enter'){start();return;}
    if(screen==='play'&&bindings[e.code]){e.preventDefault();keys.add(bindings[e.code]);}
  });
  addEventListener('keyup',e=>keys.delete(bindings[e.code]));
  addEventListener('blur',()=>{resetInput();if(screen==='play')pause();});
  document.addEventListener('pointerdown',e=>{Sound.unlock();if(e.target.closest('button:not([data-key])'))Sound.event('click');},true);
  document.addEventListener('contextmenu',e=>{if(screen==='play')e.preventDefault();});
  for(const b of document.querySelectorAll('[data-key]')){
    b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);held.set(e.pointerId,b.dataset.key);b.classList.add('active');};
    const sync=()=>document.querySelectorAll('[data-key]').forEach(k=>k.classList.toggle('active',[...held.values()].includes(k.dataset.key)));
    b.onpointermove=e=>{if(!b.hasPointerCapture(e.pointerId)||screen!=='play')return;const k=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-key]');if(k)held.set(e.pointerId,k.dataset.key);else held.delete(e.pointerId);sync();};
    b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>{held.delete(e.pointerId);sync();};
  }
  const SZ=640,roadColors=['#486377','#91a2b3','#e3c894'],roadsWidths=[1,2.1,3.2];
  let fullMap=null,lastMapTick=-Infinity;
  function mapTransform(me,full){
    const b=net.bounds,w=b[2]-b[0],h=b[3]-b[1],cx=full?(b[0]+b[2])/2:me.cityX,cz=full?(b[1]+b[3])/2:me.cityZ,k=full?(SZ-44)/Math.max(w,h):SZ/475;
    const heading=full?0:me.heading;
    return {cx,cz,k,heading,at:(x,z)=>CityNavigation.offset(x-cx,z-cz,heading).map(v=>SZ/2+v*k)};
  }
  function background(g,transform,full){
    const {cx,cz,k,at}=transform;g.fillStyle='#102333';g.fillRect(0,0,SZ,SZ);
    // Actual coastline and land polygon, when supplied by OSM.
    const land=net.data.land;
    if(Array.isArray(land)&&land.length){g.fillStyle='#23343d';for(const poly of land){if(!Array.isArray(poly)||!Array.isArray(poly[0]))continue;g.beginPath();poly.forEach(p=>g.lineTo(...at(p[0],p[1])));g.closePath();g.fill();}}
    const roads=full?net.roads:City.roadsNear(net,cx,cz,360);
    const list=Array.from(roads);
    for(let kind=0;kind<3;kind++){g.beginPath();for(const r of list){if(r.kind!==kind)continue;g.moveTo(...at(r.a[0],r.a[1]));g.lineTo(...at(r.b[0],r.b[1]));}g.strokeStyle=roadColors[kind];g.lineWidth=full?roadsWidths[kind]*.72:[6.6,10.8,14][kind]*k;g.lineCap='round';g.stroke();}
  }
  function minimap(me){
    if(!net)return;const tr=mapTransform(me,overview),{at}=tr;map.clearRect(0,0,SZ,SZ);
    if(overview){
      if(!fullMap){fullMap=document.createElement('canvas');fullMap.width=fullMap.height=SZ;background(fullMap.getContext('2d'),tr,true);}
      map.drawImage(fullMap,0,0);
    }else background(map,tr,false);
    const active=me.cityPassed??race.city.passed,here=at(me.cityX,me.cityZ);
    const mark=(index,name,on)=>{
      const [x,z]=net.nodes[index],p=at(x,z);if(!on&&!overview&&(p[0]<12||p[0]>SZ-12||p[1]<12||p[1]>SZ-12))return;
      const edge=overview?p:CityNavigation.edge(p,here,SZ,SZ,26);
      if(on&&(Math.abs(edge[0]-p[0])>.1||Math.abs(edge[1]-p[1])>.1)){
        const dx=p[0]-here[0],dy=p[1]-here[1],l=Math.hypot(dx,dy)||1;
        map.beginPath();map.moveTo(edge[0]-dx/l*40,edge[1]-dy/l*40);map.lineTo(edge[0],edge[1]);map.strokeStyle='#dcff31';map.lineWidth=5;map.stroke();
      }
      map.beginPath();map.arc(...edge,on?22:16,0,Math.PI*2);map.fillStyle=on?'#dcff31':'#51ffe6';map.fill();map.lineWidth=4;map.strokeStyle='#081829';map.stroke();map.fillStyle='#0c1724';map.font='bold 21px Arial';map.textAlign='center';map.textBaseline='middle';map.fillText(name,...edge);
    };
    mark(race.city.from,'A',active);mark(race.city.to,'B',!active);
    for(const c of race.cars){if(c===me)continue;const p=at(c.cityX,c.cityZ);if(p.some(n=>n<0||n>SZ))continue;map.beginPath();map.arc(...p,9,0,Math.PI*2);map.fillStyle=c.color;map.fill();map.strokeStyle='#081829';map.lineWidth=3;map.stroke();}
    const p=at(me.cityX,me.cityZ);map.save();map.translate(...p);map.rotate(tr.heading-me.heading);map.beginPath();map.moveTo(0,-19);map.lineTo(12,13);map.lineTo(0,7);map.lineTo(-12,13);map.closePath();map.fillStyle='#fff';map.fill();map.lineWidth=3;map.strokeStyle='#071729';map.stroke();map.restore();
    // Compass remains geographically truthful in both modes; the local map
    // rotates with the car while the full-city overview stays north-up.
    map.save();map.translate(SZ-32,32);map.beginPath();map.arc(0,0,24,0,Math.PI*2);map.fillStyle='#081829d9';map.fill();
    map.rotate(tr.heading);map.beginPath();map.moveTo(0,-17);map.lineTo(7,5);map.lineTo(0,1);map.lineTo(-7,5);map.closePath();map.fillStyle='#e2eff5';map.fill();map.restore();
    map.fillStyle='#d4e4ee';map.font='bold 14px Arial';map.textAlign='center';map.fillText('N',SZ-32,44);
  }
  function hud(me){
    const time=race.time,city=race.city;
    if(me.finish!==null||race.phase==='finished'){results();return;}
    const cue=time<0?Math.ceil(-time):time<.9?'YALLAH !':'';
    if(cue!==signal){if(cue!=='')Sound.event(time<0?'count':'go');set('signal',cue);signal=cue;}
    if(me.boost&&!boost)Sound.event('boost');boost=me.boost;$('hud').classList.toggle('boosted',boost);
    const done=me.cityPassed??city.passed;if(done&&!passed){passed=true;Sound.event('lap');flash='B VALIDÉ · ALLER '+(Number.isFinite(me.split)?format(me.split)+deltaText(me.split,startBest.outbound):'');until=time+3;}
    const dest=City.target(net,city,me),dx=dest[0]-me.cityX,dz=dest[1]-me.cityZ,d=Math.hypot(dx,dz);
    set('rank',(order().indexOf(me)+1)+'/'+race.cars.length);set('lap',done?'RETOUR · 2/2':'ALLER · 1/2');set('sector',done?'Revenir au départ':'Rejoindre le point B');
    set('destination',done?'ARRIVÉE · A':'BALISE · B');set('targetDistance',fmtDistance(d));
    $('bearing').style.transform='rotate('+CityNavigation.angle(dx,dz,me.heading)+'rad)';
    const heavy=me.impact?.power>=.7&&time-me.impact.at<.65;set('message',heavy?'CHOC VIOLENT':time<until?flash:me.reverse?'MARCHE ARRIÈRE':me.boost?'NITRO':me.drift?'DÉRAPAGE':'');$('message').classList.toggle('heavy',heavy);
    set('clock',format(time));set('speed',Math.round(me.v*3.6));set('charge','NITRO  '+Math.floor(me.charge)+' %');$('bar').style.transform='scaleX('+me.charge/100+')';show('keys',time<7);
    if(time<lastMapTick||time-lastMapTick>=.083){minimap(me);lastMapTick=time;}
  }
  function resize(){const ratio=Math.min(window.devicePixelRatio||1,Math.sqrt((effectiveQuality==='balanced'?1200000:2300000)/(innerWidth*innerHeight)),2);canvas.width=Math.round(innerWidth*ratio);canvas.height=Math.round(innerHeight*ratio);}
  let lastResultUpdate=-Infinity;
  function frame(now){
    const dt=Math.max(0,Math.min(.1,(now-last)*.001));last=now;
    if(race&&!paused&&race.phase!=='finished'){accum+=dt;const controls=screen==='play'?input():{};while(accum>=1/60){City.step(net,race,controls,1/60);accum-=1/60;}}
    const me=player();if(screen==='play'&&me)hud(me);else if(screen==='results'&&race&&now-lastResultUpdate>650){lastResultUpdate=now;results(true);}
    if(screen==='play'||now-lastDraw>40){lastDraw=now;const cars=race?.cars??[],time=race?.time??0;if(screen==='play'&&me)Sound.drive(cars,me,time,1e9);render(canvas.width/canvas.height,now/1000,cars,me,paint,time,levels.shake,null,model,race?.city??null);}
    requestAnimationFrame(frame);
  }
  function fail(error){show('loading',false);navigate('errorPanel');set('failure',error.message||'Le contexte graphique a été perdu.');}
  canvas.addEventListener('webglcontextlost',fail);addEventListener('resize',resize);resize();
  try{if(!net)throw Error('Carte d’El Jadida manquante.');render=Renderer(gpu(canvas));effectiveQuality=render.setQuality?.(quality)??quality;resize();navigate('home');show('loading',false);requestAnimationFrame(frame);}catch(err){fail(err);}
})();
