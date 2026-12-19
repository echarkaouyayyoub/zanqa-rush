(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const show=(id,yes)=>{$(id).hidden=!yes;};
  const set=(id,value)=>{if($(id).textContent!==value)$(id).textContent=value;};
  const read=(key,defaultValue='')=>{try{return localStorage.getItem('zr1-'+key)??defaultValue;}catch{return defaultValue;}};
  const save=(key,v)=>{try{localStorage.setItem('zr1-'+key,String(v));}catch{}};
  const format=t=>{
    const ms=Math.max(0,Math.round(t*1000));
    return [String(Math.floor(ms/60000)).padStart(2,'0'),String(Math.floor(ms/1000)%60).padStart(2,'0')].join(':')+'.'+String(ms%1000).padStart(3,'0');
  };
  const canvas=$('scene'),map=$('map').getContext('2d');
  let render,screen='home',race=null,room=null,paused=false,playerId='me',previous=null,lastPacket=0;
  let startBest=0,paint=Sim.colors.includes(read('color'))?read('color'):Sim.colors[0];
  let muted=read('muted')==='true',toastTimer,last=performance.now(),accum=0,lastDraw=0;
  let lap=1,signal=null,boost=false,tile=-1,flash='',until=0;
  let mapOpen=false, overview;
  const keys=new Set(),held=new Map();
  function alertUser(message) {
    set('alert',message);show('alert',true);clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>show('alert',false),4200);
  }
  function navigate(next) {
    screen=next;
    const racing=!!race;
    const panel=next!=='home'&&next!=='play'&&next!=='inspect';
    show('inspection',next==='inspect');
    show('home',next==='home');show('toolbar',next==='home');show('shade',!racing);
    show('hud',racing&&next==='play');show('overlay',panel);
    for(const p of document.querySelectorAll('.panel'))p.hidden=p.id!==next;
    if(next!=='play') {Sound.stop();resetInput();}
    if(next==='home')set('best',+read('best')?'Record   '+format(+read('best')):'');
    if(document.activeElement?.tagName==='BUTTON')document.activeElement.blur();
  }
  function home(){
    race=room=previous=null;paused=false;
    Lan.leave();navigate('home');
  }
  function paintCar(color){
    paint=color;save('color',color);
    [...$('colors').children].forEach((button,i)=>button.setAttribute('aria-pressed',String(Sim.colors[i]===paint)));
  }
  for(const [i,c] of Sim.colors.entries()){
    const btn=document.createElement('button');
    btn.title=['Tangerine','Lagune','Safran','Majorelle','Orchidée','Écume'][i];
    btn.setAttribute('aria-label',btn.title);
    btn.style.background=c;btn.onclick=()=>paintCar(c);
    $('colors').append(btn);
  }
  paintCar(paint);
  function begin(next,id) {
    playerId=id;race=next;paused=false;previous=null;accum=0;
    closeCityMap();
    show('mapToggle',!!race.city);show('osmCredit',!!race.city);
    startBest=+read('best');lap=1;signal=null;Sound.resetRace();boost=false;tile=-1;until=0;
    set('message','');set('signal','');
    resetInput();navigate('play');
  }
  function solo(){
    const other=Sim.colors.filter(c=>c!==paint);
    const players=[{id:'me',name:'Toi',color:paint},
      ...['Inès','Amine','Yanis'].map((name,i)=>({id:'bot'+i,name,color:other[i],bot:true}))];
    begin(Sim.create(players),'me');
  }
  const cityRace=()=>begin(City.create(City.network,paint),'me');
  show('city',!!City.network);
  if(City.network)$('city').onclick=cityRace;
  const retry=()=>race?.city?cityRace():solo();
  function row(parent,p,desc){
    const line=document.createElement('div'),dot=document.createElement('i'),value=document.createElement('b');
    line.className='pair';dot.style.background=p.color;value.textContent=desc;
    line.append(dot,document.createTextNode(p.name),value);$(parent).append(line);
  }
  function finish(){
    const c=race.cars.find(c=>c.id===playerId),order=Sim.order(race.cars),place=order.indexOf(c)+1;
    if(screen!=='results') {
      const returning=screen==='inspect'&&inspectFrom==='results';
      navigate('results');if(!returning)Sound.event('finish');
      if(!race.city&&c.finish!==null&&(!startBest||c.finish<startBest))save('best',c.finish);
    }
    set('outcome',race.city?'Retour validé':c.finish===null?'Hors délai':place===1?'Victoire !':place+'ᵉ place');
    $('scores').replaceChildren();
    for(const [i,p] of order.entries()){
      const label=p.finish===null?(race.phase==='finished'?'Hors délai':'En piste'):i===0?format(p.finish):'+'+(p.finish-order[0].finish).toFixed(3)+' s';
      row('scores',{...p,name:(i+1)+'  '+p.name},label);
    }
    const record=!startBest||c.finish<startBest?'Nouveau record personnel !':'Record personnel　'+format(startBest);
    set('record',race.city?'Point B validé · Retour au point A':c.finish===null?'La course est terminée. Lance une revanche.':'Ton chrono　'+format(c.finish)+'　·　'+record);
    const waiting=room&&race.phase!=='finished',guest=room&&room.host!==playerId;
    const insufficient=room&&room.players.length<2;
    $('again').disabled=!!(waiting||guest||insufficient);
    set('again',race.city?'Nouveaux points':waiting?'Course en cours…':insufficient?'En attente d’un pilote':guest?'En attente de l’hôte':'Revanche');
  }
  function lobby(){
    if(screen!=='lobby'){race=previous=null;navigate('lobby');}
    set('room',room.code);
    set('addresses',room.urls.join('\n')||'Utilise l’adresse IPv4 locale de cet ordinateur et le port '+location.port+'.');
    $('seats').replaceChildren();
    for(const p of room.players)row('seats',p,p.id===room.host?'Hôte':p.id===room.id?'Toi':'Prêt');
    $('start').disabled=room.id!==room.host||room.players.length<2;
    set('start',room.id!==room.host?'En attente de l’hôte':room.players.length<2?'En attente d’un pilote':'Lancer la course');
  }
  Lan.onstate=packet=>{
    room=packet;
    if(!room.state){lobby();return;}
    if(!race||room.state.time<race.time-.3)begin(room.state,room.id);
    else {
      previous=race;race=room.state;
      if(screen!=='inspect'&&(screen==='results'||race.phase==='finished'))finish();
    }
    lastPacket=performance.now();
  };
  Lan.onerror=message=>{home();alertUser(message);};
  function network(fn){return async()=>{try{await fn();}catch(err){alertUser(err.message);}};}
  const username=()=>{
    const name=$('name').value.trim()||'Pilote';
    save('name',name);return name;
  };
  $('name').value=read('name');
  $('multi').onclick=()=>{show('online',Lan.available);show('offline',!Lan.available);navigate('connect');};
  $('create').onclick=network(()=>Lan.create(username(),paint));
  $('join').onclick=network(()=>Lan.join($('code').value,username(),paint));
  $('start').onclick=network(Lan.start);
  $('again').onclick=network(()=>room?Lan.start():retry());
  $('guide').onclick=()=>navigate('help');
  $('solo').onclick=solo;
  $('restart').onclick=retry;
  for(const b of document.querySelectorAll('.back'))b.onclick=home;
  function updateAudio() {
    Sound.mute(muted);save('muted',muted);
    $('soundIcon').setAttribute('href',muted?'#silent':'#volume');
    set('toggleSound',muted?'Activer le son':'Couper le son');
    $('audio').setAttribute('aria-pressed',String(!muted));
  }
  updateAudio();
  const levels={engine:1,effects:1,shake:.7};
  function applyLevel(key,value){
    if(Number.isFinite(value))levels[key]=Sim.clamp(value/100,0,1);
    const percent=Math.round(levels[key]*100);
    $(key).value=String(percent);
    set(key+'Value',percent+' %');
    Sound.setLevels(levels.engine,levels.effects);
  }
  for(const key of Object.keys(levels)){
    applyLevel(key,Number(read(key,levels[key]*100)));
    $(key).oninput=()=>{applyLevel(key,Number($(key).value));save(key,$(key).value);};
  }
  function closeSettings(){navigate(race?'paused':'home');}
  $('tune').onclick=$('tuneRace').onclick=()=>navigate('settings');
  $('closeSettings').onclick=closeSettings;
  $('audio').onclick=$('toggleSound').onclick=()=>{muted=!muted;updateAudio();};
  if(!document.documentElement.requestFullscreen)show('full',false);
  $('full').onclick=async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}
    catch{alertUser('Le plein écran est indisponible.');}
  };
  function pause(){
    if(screen==='play'){
      paused=!room;
      set('stopTitle',room?'Menu de course':'Pause');
      set('stopHint',room?'La course se poursuit pour tous les pilotes.':race.city?'Passe par B, puis reviens à A. Ouvre la carte avec M.':'Vise les losanges turquoise pour recharger la nitro.');
      show('restart',!room);navigate('paused');
    }else if(screen==='paused'){paused=false;navigate('play');}
  }
  let inspectFrom,inspected,angle=0,targetAngle=0,drag;
  function selectDriver(step){
    const i=race.cars.findIndex(c=>c.id===inspected);
    const car=race.cars[Sim.wrap(Math.max(i,0)+step,race.cars.length)];
    inspected=car.id;
    const zone=car.dents.indexOf(Math.max(...car.dents));
    angle=targetAngle=[.83,.47,-.83,2.32,2.65,-2.32,1.08,1.57,2.05,-1.08,-1.57,-2.05][zone];
  }
  function inspection(dt){
    if(!race.cars.some(c=>c.id===inspected))selectDriver(0);
    const car=race.cars.find(c=>c.id===inspected);
    angle=Sim.mix(angle,targetAngle,1-Math.exp(-dt*13));
    set('driverCount','Pilote '+(race.cars.indexOf(car)+1)+' / '+race.cars.length);
    set('driverName',car.name);
    $('driverName').style.color=car.color;
    const glass=car.glass.filter(v=>v>0).length;
    const worst=Math.max(...car.dents);
    const state=worst>60?'Tôle enfoncée':worst>0?'Carrosserie marquée':'Carrosserie intacte';
    set('bodyStatus',state+(glass?' · '+glass+(glass===1?' vitrage touché':' vitrages touchés'):''));
    return {car,angle};
  }
  function closeInspect(){
    drag=null;
    if(inspectFrom==='results'||race.phase==='finished')finish();
    else navigate('paused');
  }
  $('inspectRace').onclick=$('inspectFinish').onclick=()=>{
    inspectFrom=screen;inspected=playerId;selectDriver(0);inspection(0);navigate('inspect');
  };
  $('closeInspect').onclick=closeInspect;
  $('prevDriver').onclick=()=>selectDriver(-1);
  $('nextDriver').onclick=()=>selectDriver(1);
  $('spinLeft').onclick=()=>targetAngle-=Math.PI/4;
  $('spinRight').onclick=()=>targetAngle+=Math.PI/4;
  $('inspection').onpointerdown=e=>{
    if(e.target.closest('button'))return;
    drag={id:e.pointerId,x:e.clientX,angle};
    $('inspection').setPointerCapture(e.pointerId);
  };
  $('inspection').onpointermove=e=>{
    if(drag?.id===e.pointerId)targetAngle=drag.angle+(e.clientX-drag.x)*6/innerWidth;
  };
  $('inspection').onlostpointercapture=()=>{drag=null;};
  $('pause').onclick=$('resume').onclick=pause;
  $('reload').onclick=()=>location.reload();
  function resetInput(){
    keys.clear();held.clear();
    document.querySelectorAll('[data-key]').forEach(b=>b.classList.remove('active'));
  }
  const bindings={
    ArrowLeft:'left',KeyA:'left',KeyQ:'left',ArrowRight:'right',KeyD:'right',
    ArrowUp:'gas',KeyW:'gas',KeyZ:'gas',ArrowDown:'brake',KeyS:'brake',
    ShiftLeft:'nitro',ShiftRight:'nitro',KeyN:'nitro',Space:'drift'
  };
  const input=()=>{
    const down=k=>keys.has(k)||[...held.values()].includes(k);
    return {gas:down('gas'),brake:down('brake'),nitro:down('nitro'),drift:down('drift'),steer:+down('right')-Number(down('left'))};
  };
  addEventListener('keydown',e=>{
    if(e.repeat)return;
    Sound.unlock();
    if(e.code==='Escape'){if(screen==='play'&&mapOpen)closeCityMap();else if(screen==='inspect')closeInspect();else if(screen==='settings')closeSettings();else if(screen==='play'||screen==='paused')pause();else if(screen!=='errorPanel')home();return;}
    if(screen==='inspect'&&e.code.startsWith('Arrow')){
      e.preventDefault();
      if(e.code==='ArrowLeft'||e.code==='ArrowRight')targetAngle+=e.code==='ArrowLeft'?-Math.PI/4:Math.PI/4;
      else selectDriver(e.code==='ArrowUp'?-1:1);
      return;
    }
    if(e.target.tagName==='INPUT'||e.target.tagName==='BUTTON')return;
    if(screen==='home'&&e.code==='Enter'){solo();return;}
    if(screen==='play'&&race.city&&e.code==='KeyM'){toggleCityMap();return;}
    if(screen==='play'&&bindings[e.code]){e.preventDefault();keys.add(bindings[e.code]);}
  });
  addEventListener('keyup',e=>keys.delete(bindings[e.code]));
  addEventListener('blur',()=>{resetInput();if(screen==='play'&&!room)pause();});
  document.addEventListener('pointerdown',e=>{Sound.unlock();if(e.target.closest('button:not([data-key])'))Sound.event('click');},true);
  document.addEventListener('contextmenu',e=>{if(screen==='play')e.preventDefault();});
  for(const b of document.querySelectorAll('[data-key]')){
    b.onpointerdown=e=>{
      e.preventDefault();b.setPointerCapture(e.pointerId);held.set(e.pointerId,b.dataset.key);b.classList.add('active');
    };
    function updatePresses(){
      const buttons=[...held.values()];
      document.querySelectorAll('[data-key]').forEach(key=>key.classList.toggle('active',buttons.includes(key.dataset.key)));
    }
    b.onpointermove=e=>{
      if(!b.hasPointerCapture(e.pointerId)||screen!=='play')return;
      const key=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-key]');
      if(key)held.set(e.pointerId,key.dataset.key);
      else held.delete(e.pointerId);
      updatePresses();
    };
    b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>{
      held.delete(e.pointerId);updatePresses();
    };
  }
  const path=Array.from({length:240},(_,i)=>Sim.center(i*Sim.length/240));
  function closeCityMap() {
    mapOpen=false;
    $('map').classList.remove('overview');
    $('mapToggle').setAttribute('aria-pressed','false');
    $('mapToggle').setAttribute('aria-label','Agrandir la carte');
  }
  function toggleCityMap() {
    if (mapOpen) {closeCityMap();return;}
    mapOpen=true;
    $('map').classList.add('overview');
    $('mapToggle').setAttribute('aria-pressed','true');
    $('mapToggle').setAttribute('aria-label','Réduire la carte');
  }
  $('mapToggle').onclick=toggleCityMap;

  function drawRoads(ctx,roads,at,full) {
    ctx.fillStyle='#101d2b';ctx.fillRect(0,0,400,400);
    ctx.lineCap='round';
    ctx.beginPath();
    for (const line of City.network.data.coast) {
      ctx.moveTo(...at(line[0]));
      for (let i=1;i<line.length;i++)ctx.lineTo(...at(line[i]));
    }
    ctx.lineWidth=full?1.7:3;ctx.strokeStyle='#4599ac';ctx.stroke();
    for (const [kind,color] of ['#697d92','#9aaebf','#e5d4ab'].entries()) {
      ctx.beginPath();
      for (const road of roads) if (road.kind===kind) {
        ctx.moveTo(...at(road.a));ctx.lineTo(...at(road.b));
      }
      ctx.strokeStyle=color;ctx.lineWidth=(full?1.05:2.1)+kind*(full?.32:1.2);ctx.stroke();
    }
  }
  function cityMap(me) {
    const network=City.network;
    const [west,north,east,south]=network.bounds;
    const scale=mapOpen?360/Math.max(east-west,south-north):.85;
    const cx=mapOpen?(west+east)/2:me.cityX,cz=mapOpen?(north+south)/2:me.cityZ;
    const at=([x,z])=>[200+(x-cx)*scale,200+(z-cz)*scale];
    if (mapOpen) {
      if (!overview) {
        overview=document.createElement('canvas');overview.width=overview.height=400;
        drawRoads(overview.getContext('2d'),network.roads,at,true);
      }
      map.drawImage(overview,0,0);
    } else drawRoads(map,City.roadsNear(network,cx,cz,260),at,false);
    for (const [label,node,color] of [['A',race.city.from,'#dcff31'],['B',race.city.to,'#50ffe0']]) {
      const [x,y]=at(network.nodes[node]);
      const active=label===(race.city.passed?'A':'B');
      if (!active&&(x<15||x>385||y<15||y>385))continue;
      const dx=Sim.clamp(x,17,383),dy=Sim.clamp(y,17,383);
      map.beginPath();map.arc(dx,dy,active?15:11,0,Math.PI*2);
      map.fillStyle=color;map.fill();map.fillStyle='#111d2c';
      map.font='bold 16px sans-serif';map.textAlign='center';map.textBaseline='middle';map.fillText(label,dx,dy+1);
    }
    const [x,y]=at([me.cityX,me.cityZ]);
    map.save();map.translate(x,y);map.rotate(-me.heading);
    map.beginPath();map.moveTo(0,-12);map.lineTo(8,8);map.lineTo(0,5);map.lineTo(-8,8);map.closePath();
    map.lineWidth=3;map.strokeStyle='#101d2b';map.stroke();map.fillStyle='white';map.fill();map.restore();
  }
  function minimap(cars,me){
    const at=p=>[46+p[0]*.72,220+p[2]*.72];
    map.clearRect(0,0,400,400);map.lineJoin='round';
    map.beginPath();path.forEach(p=>map.lineTo(...at(p)));map.closePath();
    map.lineWidth=30;map.strokeStyle='#081020cc';map.stroke();map.lineWidth=9;map.strokeStyle='#e0e6f1';map.stroke();
    for(const c of [...cars.filter(c=>c!==me),me]){
      map.beginPath();map.arc(...at(Sim.center(c.s)),c===me?21:14,0,Math.PI*2);
      map.fillStyle=c.color;map.fill();map.strokeStyle=c===me?'white':'#10192a';map.lineWidth=5;map.stroke();
    }
  }
  function hint(message,duration){flash=message;until=race.time+duration;}
  function hud(me){
    const t=race.time,cars=race.cars;
    if(me.finish!==null){finish();return;}
    const cue=t<0?Math.ceil(-t):t<.88?'YALLAH !':'';
    if(cue!==signal){
      if(cue!=='')Sound.event(t<0?'count':'go');
      set('signal',String(cue));signal=cue;
    }
    if(me.boost&&!boost)Sound.event('boost');
    boost=me.boost;
    $('hud').classList.toggle('boosted',boost);
    if(!race.city&&lap===1&&me.s>=Sim.length){lap=2;Sound.event('lap');hint('Dernier tour  ·  '+format(me.lapTime),2.2);}
    if(race.city?.passed&&lap===1){lap=2;Sound.event('lap');hint('Point B validé',2.2);}
    if(tile!==me.tile){hint('Zellige   +6 nitro',1);tile=me.tile;}
    const heavy=me.impact?.power>=.7 && t-me.impact.at<.65;
    $('message').classList.toggle('heavy',heavy);
    const note=heavy?'CHOC VIOLENT':t<until?flash:me.boost?'NITRO':me.drift?'DÉRAPAGE':t>2&&t<6?
      (race.city?'Carte M · Frein maintenu pour reculer':'Vise les losanges turquoise pour recharger la nitro'):'';
    set('message',note);
    if(race.city) {
      const [x,z]=City.target(City.network,race.city);
      set('rank',race.city.passed?'A':'B');set('lap',race.city.passed?'Retour au départ':'Point de passage');
      set('sector',Math.round(Math.hypot(x-me.cityX,z-me.cityZ))+' m');
    } else {
      set('rank',(Sim.order(cars).indexOf(me)+1)+'/'+cars.length);
      set('lap','TOUR '+lap+' / '+Sim.laps);set('sector',Sim.sector(Math.max(0,me.s)));
    }
    set('clock',format(t));set('speed',String(Math.round(me.v*3.6)));
    set('charge','NITRO　'+Math.floor(me.charge)+'%');
    $('bar').style.transform='scaleX('+me.charge/100+')';show('keys',t<7);
    if(race.city)cityMap(me);else minimap(cars,me);
  }
  function interpolated(now) {
    if(!room||!previous||race.phase!=='race')return race;
    const f=Sim.clamp((now-lastPacket)/50,0,1);
    const cars=race.cars.map(car=>{
      const before=previous.cars.find(p=>p.id===car.id);
      if(!before||car.finish!==null)return car;
      const copy={...car};
      for(const k of ['s','x','turn','vx','yawKick'])copy[k]=Sim.mix(before[k],car[k],f);
      return copy;
    });
    // Advance contacts and particle lifetimes on the same clock as the displayed cars.
    return {cars,time:Sim.mix(previous.time,race.time,f)};
  }
  function resize(){
    const ratio=Math.min(window.devicePixelRatio||1,Math.sqrt(2000000/(innerWidth*innerHeight)),2);
    canvas.width=Math.round(innerWidth*ratio);canvas.height=Math.round(innerHeight*ratio);
  }
  function frame(now){
    const dt=Math.min(.2,(now-last)*.001);last=now;
    if(race&&!paused) {
      const controls=input();
      if(room&&race.phase!=='finished')Lan.input(controls);
      else if(!room&&race.phase!=='finished'){
        accum+=dt;
        while(accum>=1/60){
          if(race.city)City.step(City.network,race,controls,1/60);
          else Sim.step(race,{me:controls},1/60);
          accum-=1/60;
        }
      }
      const me=race.cars.find(c=>c.id===playerId);
      if(screen==='play')hud(me);
      else if(screen==='results'&&!room&&race.phase==='finished'&&!race.displayed){
        race.displayed=true;finish();
      }
    }
    if(screen==='play'||screen==='inspect'||now-lastDraw>40){
      lastDraw=now;
      const {cars,time}=race?interpolated(now):{cars:[],time:0};
      const player=cars.find(c=>c.id===playerId);
      if(screen==='play'&&player)Sound.drive(cars,player,time,Sim.length);
      render(canvas.width/canvas.height,now/1000,cars,player,paint,time,levels.shake,screen==='inspect'?inspection(dt):null,race?.city);
    }
    requestAnimationFrame(frame);
  }
  function fail(error){
    show('loading',false);navigate('errorPanel');
    set('failure',error.message||'Le contexte graphique a été perdu.');
  }
  canvas.addEventListener('webglcontextlost',fail);
  addEventListener('resize',resize);resize();
  try{
    render=Renderer(gpu(canvas));navigate('home');show('loading',false);
    requestAnimationFrame(frame);
  }catch(error){fail(error);}
})();
