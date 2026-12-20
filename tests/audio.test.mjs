import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import '../src/sim.js';

// Trace Web Audio scheduling, including the automation normally performed in the audio thread.
function apparatus(stereo=true) {
  const sources=[],pans=[],events={},waves=[],filters=[],gains=[];
  const param=()=>({
    value:0,
    setTargetAtTime(x,t,d){assert.ok(Number.isFinite(d)&&d>0);this.setValueAtTime(x,t);},
    setValueAtTime(x,t){assert.ok(Number.isFinite(x)&&Number.isFinite(t));this.value=x;},
    exponentialRampToValueAtTime(x,t){assert.ok(x>0);this.setValueAtTime(x,t);},
    linearRampToValueAtTime(x,t){this.setValueAtTime(x,t);}
  });
  const node=()=>({connect(out){assert.ok(out);this.out=out;},disconnect(){this.disconnected=true;}});
  const source=()=>({...node(),frequency:param(),playbackRate:param(),
    setPeriodicWave(wave){this.continuous=true;this.wave=wave;},
    start(){sources.push(this);},stop(){this.stopped=true;}});
  const context={
    state:'running',currentTime:0,sampleRate:44100,destination:node(),
    createWaveShaper:node, createGain:()=>{const g={...node(),gain:param()};gains.push(g);return g;},
    createBuffer(_,n,rate){
      const samples=new Float32Array(n);
      return {getChannelData:()=>samples,duration:n/rate,sampleRate:rate};
    },
    createPeriodicWave:(real,imag)=>{const wave={real,imag};waves.push(wave);return wave;},
    createBiquadFilter:()=>{const f={...node(),Q:param(),frequency:param(),gain:param()};filters.push(f);return f;},
    createDelay:()=>({...node(),delayTime:param()}),
    createOscillator:source,createBufferSource:source
  };
  if(stereo)context.createStereoPanner=()=>{const pan=param();pans.push(pan);return {...node(),pan};};
  const env={Sim,atob,addEventListener:(e,f)=>events[e]=f,AudioContext:function(){return context;}};
  runInNewContext(readFileSync(new URL('../src/audio.js',import.meta.url),'utf8'),env);
  env.Sound.unlock();
  const {cars}=Sim.create([{id:'me'},{id:'rival'}]);
  const [me,rival]=cars;
  Object.assign(me,{v:30,gas:true,s:Sim.length-2});
  Object.assign(rival,{v:32,gas:true,s:2});
  function frame(time){context.currentTime=time;env.Sound.drive([rival,me],me,time,Sim.length);}
  // Only the glass bank uses short PCM samples. Bursts use the two-second noise buffer.
  const glass=()=>sources.filter(s=>!s.loop&&s.buffer?.duration<1);
  return {me,rival,sources,pans,events,frame,glass,waves,filters,gains,sound:env.Sound};
}

test('Stereo engines wrap at finish, keep their voices and react to speed, road and interruptions',()=>{
  const {me,rival,sources,pans,events,frame,sound}=apparatus();
  frame(0);
  assert.equal(sources.filter(s=>s.loop).length,3);
  assert.ok(pans.some(p=>p.value>0));
  const n=sources.length,exhaust=sources.filter(s=>s.continuous)[3],pitch=exhaust.frequency.value;
  Object.assign(me,{s:820,v:49,brake:true,grind:.8,drift:true});
  rival.s=826;
  frame(.1);assert.equal(sources.length,n);assert.notEqual(exhaust.frequency.value,pitch);
  rival.s=1000;frame(.2);
  assert.equal(sources.filter(s=>s.loop&&!s.stopped).length,2);
  events.blur();frame(.3);assert.ok(sources.every(s=>s.stopped));
  events.focus();frame(.4);assert.ok(sources.some(s=>!s.stopped));
  sound.setLevels(0,0);frame(.5);assert.ok(sources.every(s=>s.stopped));
  sound.setLevels(1,1);frame(.6);sound.stop();assert.ok(sources.every(s=>s.stopped));
});

test('Heavy metal alone on already broken glass, duplicate packets, mute and rematch',()=>{
  const {me,rival,sources,frame,glass,sound}=apparatus(false);
  frame(0);
  const loops=sources.length;
  me.impact={id:1,kind:'car',side:1,end:1,power:1,at:1,s:0,x:0,pane:-1,fracture:0};
  rival.impact={...me.impact,end:-1};
  frame(1);
  const severe=sources.length-loops;
  assert.ok(severe>6);
  assert.equal(glass().length,0);
  frame(1.2);assert.equal(sources.length,loops+severe);
  rival.impact={...rival.impact,id:2,at:1.3,kind:'wall',power:.3};
  frame(1.3);const tap=sources.length-loops-severe;
  assert.ok(tap>0&&tap<severe);
  sound.mute(true);me.impact={...me.impact,id:3,at:1.6,pane:0,fracture:3};frame(1.6);
  const silent=sources.length;
  sound.mute(false);frame(1.7);
  assert.equal(sources.length,silent+loops);
  sound.resetRace();
  me.impact={...me.impact,id:1,at:0};rival.impact=null;
  frame(0);assert.equal(sources.length,silent+loops*2+severe+1);
  for(const cue of ['click','count','go','boost','lap','finish'])sound.event(cue);
  sound.stop();assert.ok(sources.every(s=>s.stopped));
});

test('Shared impact plays metal once and both panes separately, with a tail only for loose fragments',()=>{
  const {me,rival,sources,frame,glass}=apparatus();
  frame(0);
  const hit={id:1,kind:'car',side:-1,end:1,power:1,at:1,s:0,x:0,zone:0,pane:0,fracture:3};
  me.impact=hit;
  rival.impact={...hit,side:1,end:-1,zone:5,pane:1};
  const loops=sources.length;
  frame(1);
  assert.equal(glass().length,2);
  const [windshield,rear]=glass();
  assert.ok(windshield.out.out.pan.value<0&&rear.out.out.pan.value>0);
  assert.ok(windshield.out.gain.value>rear.out.gain.value);
  assert.ok(windshield.buffer.duration<.4);
  const samples=rear.buffer.getChannelData(0);
  assert.ok(samples.slice(rear.buffer.sampleRate*.45).some(x=>Math.abs(x)>.02));
  const shared=sources.length;
  frame(1.1);assert.equal(sources.length,shared);
  me.impact={...hit,id:2,at:1.4,pane:-1,fracture:0};
  frame(1.4);
  assert.equal(sources.length-shared,shared-loops-2);
  // Only the rival's pane breaks, arriving one packet after the common impact.
  rival.impact={...me.impact,end:0,pane:2,zone:7,fracture:3};
  frame(1.45);
  assert.equal(glass().length,3);
  assert.equal(glass()[2].buffer,rear.buffer);
  assert.ok(rear.stopped);
});

test('New cracking bypasses metal cooldown, stays bounded per car and respects interruptions',()=>{
  const {me,rival,events,frame,glass,sound}=apparatus();
  const hit={id:1,at:1,kind:'wall',side:-1,end:0,power:.6,s:0,x:-7,pane:2,zone:7,fracture:1};
  me.impact=hit;
  frame(1);
  me.impact={...hit,id:2,at:1.1,power:.7,fracture:2};
  frame(1.1);
  const [snap,web]=glass();
  assert.ok(snap.stopped&&!web.stopped&&snap.buffer.duration<web.buffer.duration);
  assert.ok(snap.out.out.pan.value<-.6);
  me.impact={...hit,id:3,at:1.2,side:1,pane:3,zone:10,fracture:3};
  frame(1.2);
  assert.ok(web.stopped&&glass()[2].out.out.pan.value>.6);
  events.blur();assert.ok(glass().every(s=>s.stopped));
  me.impact={...hit,id:4,at:1.4};frame(1.4);
  events.focus();frame(1.5);
  sound.setLevels(1,0);me.impact={...hit,id:5,at:1.6};frame(1.6);
  sound.setLevels(1,1);frame(1.7);
  rival.s=120;rival.impact={...hit,id:6,at:1.8,s:120};frame(1.8);
  rival.s=2;frame(1.9);
  assert.equal(glass().length,3);
});

test('City audio attenuates actual world distance and pans by listener heading independently of legacy s/x',()=>{
  const {me,rival,sources,pans,frame}=apparatus();
  Object.assign(me,{cityX:600,cityZ:-200,heading:0,worldVX:0,worldVZ:-30});
  Object.assign(rival,{cityX:610,cityZ:-204,heading:0,worldVX:0,worldVZ:-32});
  frame(0);
  assert.equal(sources.filter(s=>s.loop&&!s.stopped).length,3);
  assert.ok(pans.at(-2).value>.6);
  me.heading=Math.PI;frame(.1);
  assert.ok(pans.at(-2).value<-.6);
  rival.cityX=700;frame(.2);
  assert.equal(sources.filter(s=>s.loop&&!s.stopped).length,2);
});

test('Model-specific firing orders, offline mechanical texture and smooth gear changes',()=>{
  const {me,rival,sources,frame,waves,sound}=apparatus();
  // 4 model pairs, then the legacy kerb waveform. Intake pressure has
  // energy at twice the cylinder firing order: 8, 12, 16 per cycle.
  for (const [index,n] of [[1,4],[3,4],[5,6],[7,8]]) {
    const w=waves[index];
    const power=k=>Math.hypot(w.real[k],w.imag[k]);
    assert.ok(power(n*2)>5*power(n*2+1),'model firing order');
  }
  // The embedded loop is mono 11.025 kHz and has an exactly joined seam.
  rival.s=500;me.model='golf';me.v=47/3.6;frame(0);
  const bed=sources.find(s=>s.loop&&s.buffer?.sampleRate===11025);
  assert.ok(bed&&bed.buffer.duration>.8&&bed.buffer.duration<1);
  const pcm=bed.buffer.getChannelData(0);
  assert.equal(pcm.at(0),pcm.at(-1));
  assert.ok(pcm.every(x=>Number.isFinite(x)&&Math.abs(x)<1));
  let exhaust=sources.find(s=>s.wave===waves[2]);
  assert.ok(exhaust);
  const before=exhaust.frequency.value, initial=sources.length;
  me.v=50/3.6;frame(.016);
  // RPM cannot teleport across the ratio change on this render tick.
  const after=exhaust.frequency.value;
  assert.ok(after<before&&after>before*.65);
  me.v=48/3.6;
  for(let i=2;i<=20;i++)frame(i*.016);
  assert.ok(exhaust.frequency.value<before*.70);
  assert.equal(sources.length,initial); // no phase restart during gear change
  me.model='m3';frame(.4);
  assert.ok(exhaust.stopped&&sources.some(s=>s.wave===waves[4]&&!s.stopped));
  me.model='mustang';frame(.5);
  assert.ok(sources.some(s=>s.wave===waves[6]&&!s.stopped));
  me.reverse=true;me.v=4;for(let i=1;i<=4;i++)frame(.5+i*.15);
  assert.ok(sources.filter(s=>s.wave===waves[6]).at(-1).frequency.value<3900/120);
  for(let i=0;i<5;i++){sound.resetRace();frame(i+1);assert.equal(sources.filter(s=>!s.stopped).length,5);}
  sound.stop();assert.ok(sources.every(s=>s.stopped));
});

test('City tyre slip, gravel on shoulder and quiet urban environment respond continuously',()=>{
  const {me,rival,sources,frame,filters}=apparatus();
  Object.assign(me,{cityX:0,cityZ:0,heading:0,worldVX:0,worldVZ:-15,model:'golf',v:15,roadShoulder:0,vx:0,drift:false,brake:false});
  Object.assign(rival,{cityX:1000,cityZ:1000});
  frame(0);
  // Filtered noise bands are independent, persistent voices.
  const tyre=filters.find(f=>f.Q.value===14);
  const gravel=filters.find(f=>f.Q.value===.8);
  const ambience=filters.find(f=>f.Q.value===.55);
  assert.ok(tyre && gravel && ambience);
  assert.equal(tyre.out.gain.value,0);
  assert.equal(gravel.out.gain.value,0);
  assert.ok(ambience.out.gain.value>0);
  me.vx=8;me.roadShoulder=.75;frame(.1);
  assert.ok(tyre.out.gain.value>.2);
  assert.ok(gravel.out.gain.value>.1);
  me.vx=0;me.roadShoulder=0;frame(.2);
  assert.equal(tyre.out.gain.value,0);
  assert.equal(gravel.out.gain.value,0);
  assert.equal(sources.filter(s=>!s.stopped).length,5);
});

test('Both offline builds embed the identical licensed acoustic recording',()=>{
  const web=readFileSync(new URL('../src/audio.js',import.meta.url),'utf8');
  const native=readFileSync(new URL('../native/sound.gd',import.meta.url),'utf8');
  const pcm=s=>[...s.matchAll(/"([A-Za-z0-9+/=]+)"/g)].map(x=>x[1]).join('');
  const data=pcm(web.split('const acousticPCM = [')[1].split('].join')[0]);
  assert.equal(data,pcm(native.split('const ACOUSTIC_PCM := (')[1].split('\n)')[0]));
  assert.equal(Buffer.from(data,'base64').length,9307);
  for(const source of [web,native]){
    assert.match(source,/CC0/);
    assert.match(source,/opengameart\.org\/content\/racing-car-engine-sound-loops/);
    assert.ok(source.includes('69d74b106509037ce547429e4c3f9ae906b0fffe88d0bb8b3b5a8b0cfc239048'));
  }
});

test('Six surfaces blend distinct tyre beds and retain source phase through changes',()=>{
  const {me,rival,sources,filters,frame,sound}=apparatus();
  Object.assign(me,{cityX:0,cityZ:0,heading:0,v:20,vx:6,brake:false,roadShoulder:0});
  Object.assign(rival,{cityX:1000,cityZ:1000});
  frame(0);
  const roll=filters.find(f=>f.Q.value===.75),
        detail=filters.find(f=>f.Q.value===2.1),
        grit=filters.find(f=>f.Q.value===.8),
        tyre=filters.find(f=>f.Q.value===14);
  assert.ok(roll&&detail&&grit&&tyre);
  const n=sources.length;
  const signatures={};
  for(const [i,surface] of ['asphalt','paving','gravel','dirt','sand','concrete'].entries()){
    me.roadSurface=surface;frame(.1*(i+1));
    signatures[surface]=[roll.out.gain.value,roll.frequency.value,detail.out.gain.value,grit.out.gain.value,tyre.out.gain.value];
    assert.equal(sources.length,n);
  }
  assert.equal(new Set(Object.values(signatures).map(x=>x.join(','))).size,6);
  assert.ok(signatures.paving[2]>signatures.asphalt[2]*3);
  assert.ok(signatures.gravel[3]>signatures.dirt[3]&&signatures.asphalt[3]===0);
  assert.ok(signatures.asphalt[4]>signatures.gravel[4]);
  me.roadSurface='unknown';
  frame(1);assert.deepEqual([roll.out.gain.value,roll.frequency.value,detail.out.gain.value,grit.out.gain.value,tyre.out.gain.value],signatures.asphalt);
  me.roadRoughness=.9;frame(1.1);assert.ok(detail.out.gain.value>signatures.asphalt[2]);
  me.v=0;frame(1.2);assert.equal(roll.out.gain.value,0);assert.equal(detail.out.gain.value,0);
  sound.stop();assert.ok(sources.every(s=>s.stopped));
});

test('Perpendicular city passes use signed radial Doppler and distance instead of forward displacement',()=>{
  const {me,rival,sources,frame,filters}=apparatus();
  Object.assign(me,{cityX:0,cityZ:0,heading:0,worldVX:0,worldVZ:0,v:0});
  Object.assign(rival,{cityX:9,cityZ:-1,heading:Math.PI/2,worldVX:-20,worldVZ:0,v:20});
  frame(0);
  const exhaust=sources.filter(s=>s.continuous)[0];
  const before=exhaust.frequency.value;
  const rush=filters.filter(f=>f.Q.value===.67)[0];
  assert.ok(rush.out.gain.value>0);
  rival.cityX=-9;frame(.1);
  assert.ok(exhaust.frequency.value<before);
  rival.cityX=-50;frame(.2);
  assert.equal(rush.out.gain.value,0);
});
