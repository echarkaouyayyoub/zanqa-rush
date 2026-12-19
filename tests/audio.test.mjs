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
  const node=()=>({connect(out){assert.ok(out);}});
  const source=()=>({...node(),frequency:param(),playbackRate:param(),
    setPeriodicWave(){this.continuous=true;},
    start(){sources.push(this);},stop(){this.stopped=true;}});
  const context={
    state:'running',currentTime:0,sampleRate:44100,destination:node(),
    createWaveShaper:node, createGain:()=>({...node(),gain:param()}),
    createBuffer:(_,n)=>({getChannelData:()=>new Float32Array(n)}),createPeriodicWave:()=>({}),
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
  return {me,rival,sources,pans,events,frame,sound:env.Sound};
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

test('A shared severe collision, duplicate packets, remote scrape, mute and fresh rematch',()=>{
  const {me,rival,sources,frame,sound}=apparatus(false);
  frame(0);
  const loops=sources.length;
  me.impact={id:1,kind:'car',side:1,end:1,power:1,at:1,s:0,x:0};
  rival.impact={...me.impact,end:-1};
  frame(1);
  const severe=sources.length-loops;
  assert.ok(severe>6);
  frame(1.2);assert.equal(sources.length,loops+severe);
  rival.impact={...rival.impact,id:2,at:1.3,kind:'wall',power:.3};
  frame(1.3);const tap=sources.length-loops-severe;
  assert.ok(tap>0&&tap<severe);
  sound.mute(true);me.impact={...me.impact,id:3,at:1.6};frame(1.6);
  const silent=sources.length;
  sound.mute(false);frame(1.7);
  assert.equal(sources.length,silent+loops);
  sound.resetRace();
  me.impact={...me.impact,id:1,at:0};rival.impact=null;
  frame(0);assert.equal(sources.length,silent+loops*2+severe);
  for(const cue of ['click','count','go','boost','lap','finish'])sound.event(cue);
  sound.stop();assert.ok(sources.every(s=>s.stopped));
});
