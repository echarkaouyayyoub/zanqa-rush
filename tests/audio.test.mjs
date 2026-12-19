import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import '../src/sim.js';

// Trace Web Audio scheduling, including the automation normally performed in the audio thread.
function apparatus(stereo=true) {
  const sources=[],pans=[],events={};
  const param=()=>({
    value:0,
    setTargetAtTime(x,t,d){assert.ok(Number.isFinite(d)&&d>0);this.setValueAtTime(x,t);},
    setValueAtTime(x,t){assert.ok(Number.isFinite(x)&&Number.isFinite(t));this.value=x;},
    exponentialRampToValueAtTime(x,t){assert.ok(x>0);this.setValueAtTime(x,t);},
    linearRampToValueAtTime(x,t){this.setValueAtTime(x,t);}
  });
  const node=()=>({connect(out){assert.ok(out);this.out=out;}});
  const source=()=>({...node(),frequency:param(),playbackRate:param(),
    setPeriodicWave(){this.continuous=true;},
    start(){sources.push(this);},stop(){this.stopped=true;}});
  const context={
    state:'running',currentTime:0,sampleRate:44100,destination:node(),
    createWaveShaper:node, createGain:()=>({...node(),gain:param()}),
    createBuffer(_,n,rate){
      const samples=new Float32Array(n);
      return {getChannelData:()=>samples,duration:n/rate,sampleRate:rate};
    },
    createPeriodicWave:()=>({}),
    createBiquadFilter:()=>({...node(),Q:param(),frequency:param()}),
    createDelay:()=>({...node(),delayTime:param()}),
    createOscillator:source,createBufferSource:source
  };
  if(stereo)context.createStereoPanner=()=>{const pan=param();pans.push(pan);return {...node(),pan};};
  const env={Sim,addEventListener:(e,f)=>events[e]=f,AudioContext:function(){return context;}};
  runInNewContext(readFileSync(new URL('../src/audio.js',import.meta.url),'utf8'),env);
  env.Sound.unlock();
  const {cars}=Sim.create([{id:'me'},{id:'rival'}]);
  const [me,rival]=cars;
  Object.assign(me,{v:30,gas:true,s:Sim.length-2});
  Object.assign(rival,{v:32,gas:true,s:2});
  function frame(time){context.currentTime=time;env.Sound.drive([rival,me],me,time,Sim.length);}
  // Only the glass bank uses short PCM samples. Bursts use the two-second noise buffer.
  const glass=()=>sources.filter(s=>s.buffer?.duration<1);
  return {me,rival,sources,pans,events,frame,glass,sound:env.Sound};
}

test('Stereo engines wrap at finish, keep their voices and react to speed, road and interruptions',()=>{
  const {me,rival,sources,pans,events,frame,sound}=apparatus();
  frame(0);
  assert.equal(sources.filter(s=>s.loop).length,2);
  assert.ok(pans.some(p=>p.value>0));
  const n=sources.length,exhaust=sources.filter(s=>s.continuous)[3],pitch=exhaust.frequency.value;
  Object.assign(me,{s:820,v:49,brake:true,grind:.8,drift:true});
  rival.s=826;
  frame(.1);assert.equal(sources.length,n);assert.notEqual(exhaust.frequency.value,pitch);
  rival.s=1000;frame(.2);
  assert.equal(sources.filter(s=>s.loop&&!s.stopped).length,1);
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
  assert.equal(sources.filter(s=>s.loop&&!s.stopped).length,2);
  assert.ok(pans.at(-2).value>.6);
  me.heading=Math.PI;frame(.1);
  assert.ok(pans.at(-2).value<-.6);
  rival.cityX=700;frame(.2);
  assert.equal(sources.filter(s=>s.loop&&!s.stopped).length,1);
});
