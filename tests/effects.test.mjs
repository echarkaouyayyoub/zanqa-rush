import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

test('The web renderer batches both drivers, holds a paused collision and clears a rematch',()=>{
  const ctx={};
  for(const name of ['sim','mesh','car','medina','world','shaders','effects','renderer'])
    runInNewContext(readFileSync(new URL('../src/'+name+'.js',import.meta.url),'utf8'),ctx);
  const {Sim,Renderer}=ctx;
  const {cars}=Sim.create(Sim.colors.slice(0,2).map((color,id)=>({color,id})));
  const [a,b]=cars;
  let eye,types,batches;
  const render=Renderer({
    clear(){types=new Set();batches=[];},
    upload(m){
      if(!m.dynamic)return {};
      assert.ok(m.data.length<=512*60);
      assert.equal(m.data.length%30,0);
      assert.ok(m.data.every(Number.isFinite));
      for(let i=9;i<m.data.length;i+=10)types.add(m.data[i]);
      batches.push(m.data.slice());return m;
    },
    draw(m,params){if(params.eye)eye=params.eye;}
  });
  const frame=(t,shake=1)=>{
    render(16/9,t,cars,a,a.color,t,shake);
    assert.ok(batches.length<=2);
  };
  Object.assign(a,{s:33,x:0,v:24});
  Object.assign(b,{s:37,x:1,v:28,boost:true});
  frame(0);assert.ok(types.has(11));
  b.boost=false;
  a.impact=b.impact={id:1,at:.2,kind:'car',side:1,end:1,s:35,x:.5,power:.93};
  a.brake=true;
  frame(.2);
  const hitEye=eye,hit=batches;
  assert.ok(types.has(9)&&types.has(10)&&types.has(12));
  frame(.2);assert.deepEqual(batches,hit);
  frame(.2,0);assert.notDeepEqual(eye,hitEye);
  a.s+=1.8;b.s+=2;
  frame(.26);assert.ok(types.has(8));
  a.brake=false;a.impact=b.impact=null;
  frame(-3);assert.equal(batches.length,0);
  a.grind=.7;a.x=7.55;
  frame(0);assert.ok(types.has(12));assert.equal(types.has(10),false);
});
