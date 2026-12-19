// Dynamic geometry uses the same ten-float layout as Mesh. Each frame needs at
// most one translucent draw (rubber, smoke, fragments) and one additive draw.
function effectBatch(driver, additive) {
  const buffer=new Float32Array(512*6*10);
  let size=0;
  function vertex(p,u,v,color,alpha,kind) {
    buffer[size++]=p[0];buffer[size++]=p[1];buffer[size++]=p[2];
    buffer[size++]=u;buffer[size++]=v;buffer[size++]=alpha;
    buffer[size++]=color[0];buffer[size++]=color[1];buffer[size++]=color[2];
    buffer[size++]=kind;
  }
  function quad(a,b,c,d,color,alpha,kind) {
    if(size+60>buffer.length||alpha<.006)return;
    vertex(a,-1,-1,color,alpha,kind);vertex(b,1,-1,color,alpha,kind);vertex(c,1,1,color,alpha,kind);
    if(!d)return;
    vertex(c,1,1,color,alpha,kind);vertex(d,-1,1,color,alpha,kind);vertex(a,-1,-1,color,alpha,kind);
  }
  function flush(params) {
    if(!size)return;
    const model=driver.upload({data:buffer.subarray(0,size),dynamic:true,additive});
    driver.draw(model,params);
    size=0;
  }
  return {quad,flush};
}

function makeEffects(driver) {
  const solid=effectBatch(driver,false),light=effectBatch(driver,true);
  const traces=[],smoke=[],debris=[],cars=new Map(),hits=new Map();
  const sides=[-1,1],gears=[52,88,126,168,210],zero=[0,0,0];
  let now=-Infinity,seed=1,eye,right,up,front;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const depth=p=>(p[0]-eye[0])*front[0]+(p[1]-eye[1])*front[1]+(p[2]-eye[2])*front[2];
  const fade=(age,life)=>Math.max(0,1-age/life);
  function sprite(batch,p,w,h,color,alpha,kind) {
    const x=mul(right,w),y=mul(up,h),a=sub(p,y),b=add(p,y);
    batch.quad(sub(a,x),add(a,x),add(b,x),sub(b,x),color,alpha,kind);
  }
  function glow(p,w,h,color,alpha) {
    sprite(light,p,w,h,color,alpha,11);
  }
  // A world-space ribbon, presented edge-on to the direction of travel.
  function streak(tail,tip,width,color,alpha,kind=12) {
    const side=mul(unit(cross(sub(tip,tail),sub(eye,tip))),width);
    light.quad(sub(tail,side),add(tail,side),add(tip,side),sub(tip,side),color,alpha,kind);
  }
  function reflection(at,x,z,w,h,color,alpha) {
    light.quad(at(x-w,.024,z-h),at(x+w,.024,z-h),at(x+w,.024,z+h),at(x-w,.024,z+h),color,alpha,11);
  }
  function puff(p,track,speed,radius,color,opacity,life,lateral=0) {
    smoke.push({at:now,p,radius,color,opacity,life,
      velocity:[track.fx*speed-track.fz*lateral+random()-.5,.7+random()*.8,track.fz*speed+track.fx*lateral+random()-.5]});
  }
  function burst(track,at,speed,power,wall,grind=false) {
    const sparks=grind?2+Math.floor(4*power):6+Math.floor(28*power);
    const pieces=grind?0:Math.floor(15*power*power);
    for(let i=0;i<sparks+pieces;i++) {
      const shard=i>=sparks;
      const across=(wall?-wall*random():random()*2-1)*(4+power*11);
      const along=speed*(.35+.6*random())-random()*(grind?11:6);
      const dy=(1+random()*6)*(grind?.58:.45+.8*power);
      const y=.36+random()*.37;
      // Gravity at 18 m/s² keeps short showers legible at racing speeds.
      const bounce=(dy+Math.sqrt(dy*dy+36*y))/18;
      debris.push({at,track,shard,y,dy,bounce,along,
        dx:track.fx*along-track.fz*across,dz:track.fz*along+track.fx*across,
        life:(shard?.95:grind?.32:.59)*(.57+.43*random()),
        size:shard?.045+random()*.1:.012+random()*.019,angle:random()*6.28,
        color:shard?rgb(i%2?'#77818e':'#1c2332'):rgb(i%3?'#ff8612':'#ffe55e')});
    }
  }
  function shatter(c,p,rot,origin) {
    const {pane,fracture,power,at}=c.impact;
    // Start at the actual crack on this car. Rewind its travel for late packets.
    const center=transform(glassOrigin(pane,c.origins[pane],c.model),rot,origin);
    const sideways=c.vx||0;
    const [x,h,z]=sub(center,mul([p.fx*c.v-p.fz*sideways,p.slope*c.v,p.fz*c.v+p.fx*sideways],now-at));
    const track={x,z,y:p.y+((x-p.x)*p.fx+(z-p.z)*p.fz)*p.slope,slope:p.slope};
    const y=h-track.y-.07;
    const normal=transform([[0,0,-1],[0,0,1],[-1,0,0],[1,0,0]][pane],rot,zero);
    // The laminate holds the windscreen together. Only shattered tempered
    // glass releases a full shower of chips.
    const broken=pane!==0&&fracture===3,force=.45+.55*power;
    const count=Math.round((broken?30:fracture*3)*force);
    for(let i=0;i<count;i++) {
      const out=force*(1.1+random()*6.1),across=force*(random()*10-5);
      const speed=c.v*(.66+.32*random());
      const dx=p.fx*speed-p.fz*sideways+normal[0]*out-normal[2]*across;
      const dz=p.fz*speed+p.fx*sideways+normal[2]*out+normal[0]*across;
      const dy=(.9+3.6*random())*force;
      debris.push({at,track,shard:true,glass:true,y,dy,dx,dz,along:p.fx*dx+p.fz*dz,
        bounce:(dy+Math.sqrt(dy*dy+36*y))/18,life:.67+.32*random(),
        size:(.025+.048*random())*(broken?1:.62),angle:random()*6.28,
        color:rgb(i%2?'#defaff':'#7eccee')});
    }
  }
  function airborne(bit,age) {
    const {track:t,shard,size,bounce}=bit;
    const after=Math.max(age-bounce,0),travel=age-after*.5;
    const y=after?Math.max(0,after*((18*bounce-bit.dy)*.33-9*after)):bit.y+age*(bit.dy-9*age);
    const p=[t.x+bit.dx*travel,t.y+.07+bit.along*t.slope*travel+y,t.z+bit.dz*travel];
    if(depth(p)<1)return;
    const opacity=Math.min(1,3*fade(age,bit.life));
    if(shard) {
      const a=bit.angle+age*19,s=Math.sin(a),c=Math.cos(a);
      const axis=mul(add(mul(right,c),mul(up,s)),size);
      const tilt=Math.cos(1.7*a);
      const edge=mul(sub(mul(up,c),mul(right,s)),size*tilt);
      const glint=bit.glass?Math.max(0,(Math.abs(tilt)-.88)/.12):0;
      const alpha=bit.glass?opacity*(.57+.43*glint):opacity;
      solid.quad(sub(p,axis),add(p,axis),add(p,edge),null,bit.color,alpha,10);
      if(glint)glow(p,.16,.08,rgb('#d1f5ff'),opacity*glint);
    } else {
      const velocity=[bit.dx,bit.dy-18*age+after*18,bit.dz];
      const offset=mul(velocity,Math.min(.025,age+.008));
      streak(sub(p,offset),p,size,bit.color,opacity);
      glow(p,size*3,size*3,bit.color,.74*opacity);
    }
  }
  function vehicle({c,p,origin,rot,mounts,bodyRot=rot,bodyOrigin=origin}) {
    const at=(x,y,z)=>transform([x,y,z],bodyRot,bodyOrigin);
    const groundAt=(x,y,z)=>transform([x,y,z],rot,origin);
    const key=c.id??c.slot,hit=c.impact,id=carId(c.model),spec=carSpec(id),az=spec.wheelbase*.5,track=spec.trackR*.5;
    let state=cars.get(key);
    if(!state||now-state.time>.25) {
      state={sample:-Infinity,time:now,pop:-Infinity,damage:-Infinity,gear:0};
      cars.set(key,state);
    }
    // One shared metal contact. Each car can independently shed glass and smoke.
    if(hit&&now>=hit.at&&now-hit.at<1.5) {
      let contact=hits.get(hit.id);
      if(!contact) {
        const track=Number.isFinite(hit.cityX)?City.point(hit):Sim.point(hit.s,hit.x);
        contact={at:hit.at,power:hit.power,track,glass:new Set()};
        hits.set(hit.id,contact);
        burst(track,hit.at,c.v,hit.power,hit.kind==='wall'?hit.side:0);
      }
      if(now-hit.at<=.36&&hit.fracture>0&&hit.pane>=0&&!contact.glass.has(key)) {
        contact.glass.add(key);
        shatter(c,p,bodyRot,bodyOrigin);
      }
      if(hit.power>=.7)state.damage=hit.at;
    }
    const throttle=c.gas&&!c.stun&&!c.brake;
    const old=state.gear;
    while(state.gear<gears.length&&c.v*3.6>=gears[state.gear])state.gear++;
    while(state.gear>0&&c.v*3.6<gears[state.gear-1]-10)state.gear--;
    if(state.gas&&!c.stun&&!c.boost&&c.v>22&&(!throttle||state.gear>old))state.pop=now;
    const pop=fade(now-state.pop,.115);
    const sample=now-state.sample>=.049;
    // Slip can exist without pressing Drift: a car may still be travelling
    // obliquely after an evasive steer or a collision.
    const sideslip=Number.isFinite(c.cityX)?Math.abs(Math.atan2(c.vx,Math.max(2,c.v)))>.16:Number.isFinite(c.heading)&&Math.abs(c.heading-Math.atan2(c.vx,Math.max(2,c.v)))>.16;
    const slide=c.v>8&&(c.brake||c.drift||c.stun>0||sideslip);
    if(!slide)state.wheels=null;
    if(sample) {
      state.sample=now;
      if(c.grind>0) {
        const side=Number.isFinite(c.cityX)?(c.impact?.side||Math.sign(c.vx)||1):Math.sign(c.x);
        burst(Number.isFinite(c.cityX)?p:Sim.point(c.s,side*Sim.half),now,c.v,c.grind,side,true);
      }
      const damage=fade(now-state.damage,1.5);
      if(damage)puff(at(.35*Math.sin(now*11),.89,-1.24),p,c.v*.69,.92,rgb('#4b5159'),.49*damage,1.08);
      if(slide) {
        const wheels=sides.map(side=>{
          const x=track*side;
          const drifting=c.drift||sideslip,w=spec.tread*.5;
          puff(groundAt(x,.14,az+.23),p,c.v*.49,drifting?.9:.69,rgb('#dce2e8'),drifting?.44:.34,.76,c.vx*.49);
          return [groundAt(x-w,.014,az),groundAt(x+w,.014,az)];
        });
        if(state.wheels&&Math.hypot(...sub(origin,state.origin))<9)
          traces.push({at:now,before:state.wheels,after:wheels});
        state.wheels=wheels;state.origin=origin;
      }
    }
    state.time=now;
    state.gas=throttle;
    const pulse=.82+.18*Math.sin(49*now+3*c.slot);
    // Both halves of the brake strip meet on the centre rear panel.
    let joint;
    if(c.brake&&id==="zr27") {
      const mid=[0,.702,2.217];
      const offset=c.dents?.[4]?mul(crushZone(...mid,4),c.dents[4]/100):zero;
      joint=at(...add(mid,offset));
    }
    for(const side of sides) {
      const i=side<0?0:1, [tx,ty,tz]=spec.tail,[hx,hy,hz]=spec.head;
      // The fictional covered gallery is absent on the real El Jadida map.
      const station=Sim.wrap(c.s,Sim.length);
      if(!Number.isFinite(c.cityX)&&!Sim.map&&station>765&&station<942&&!(c.dents?.[2*i]>65)){
        const white=rgb('#dceaff');
        glow(at(side*hx,hy,hz),.29,.18,white,.55);
        reflection(groundAt,side*hx,hz-5.2,1.26,5.5,white,.27);
      }
      if(c.brake&&!(c.dents?.[3+2*i]>65)) {
        const [dx,dy,dz]=mounts?.[i]??zero;
        const red=rgb('#ff1622');
        if(joint)streak(joint,at(.87*side+dx,.67+dy,2.217+dz),.024,red,.91,10);
        glow(at(tx*side+dx,ty+dy+(id==="zr27"?.005:0),tz+dz+.02),id==="zr27"?.53:.32,.22,red,.74);
        reflection(groundAt,tx*side+dx,tz+.46+dz,.58,1.07,red,.21);
      }
      if(!throttle&&!pop&&!c.boost)continue;
      const [dx,dy,dz]=mounts?.[i+2]??zero;
      const flame=c.boost?rgb('#31cfff'):rgb('#ff6b18');
      const length=c.boost?1.61*pulse:pop*.72;
      const anchor=spec.pipes[Math.floor(spec.pipes.length/2)],x=anchor[0]*side,y=anchor[1],z=anchor[2];
      if(sample&&throttle&&!c.boost&&!slide)
        puff(at(x+dx,y+dy,z+dz+.09),p,c.v*.59-2,.31,rgb('#b6cadc'),.19,.33,c.vx*.59);
      for(const pipe of spec.pipes) {
        const nozzle=at(side*pipe[0]+dx,pipe[1]+dy,pipe[2]+dz);
        glow(nozzle,.1,.1,flame,c.boost||pop?.97:.43*pulse);
        if(length)streak(at(side*pipe[0]+dx,pipe[1]+dy,pipe[2]+dz+length),nozzle,.108,flame,.99);
      }
      if(length) {
        glow(at(x+dx,y+dy,z+dz+.28),.46,.32,flame,c.boost?.63:.56*pop);
        reflection(groundAt,x+dx,z+dz+.51,.65,1.27,flame,c.boost?.46*pulse:.26*pop);
      }
    }
  }

  return (nearby,time,params)=>{
    if(time<now) {
      traces.length=smoke.length=debris.length=0;
      cars.clear();hits.clear();seed=1;
    }
    now=time;
    if(time<0)return;
    eye=params.eye;
    right=params.view.slice(0,3);up=params.view.slice(3,6);front=params.view.slice(6);
    for(const car of nearby)vehicle(car);
    for(const [id,hit] of hits) {
      const age=now-hit.at;
      if(age>=1.5)hits.delete(id);
      if(age<.14) {
        const size=.47+hit.power*1.4;
        glow(xyz(hit.track,.59),size,size*.74,rgb('#ff8e22'),fade(age,.14));
      }
    }
    // Room for two simultaneous metal impacts and all four panes. Even if
    // every particle is a triangle, 288 marks + 112 puffs + 109 quads fit.
    for(const [pool,limit,life] of [[traces,144,3],[smoke,112,1.1],[debris,218,1]]) {
      let n=Math.max(0,pool.length-limit);
      while(n<pool.length&&now-pool[n].at>=life)n++;
      if(n)pool.splice(0,n);
    }
    for(const mark of traces) {
      const a=fade(now-mark.at,3);
      if(depth(mark.after[0][0])<1)continue;
      for(let i=0;i<2;i++) {
        const [l,r]=mark.before[i],[nextL,nextR]=mark.after[i];
        solid.quad(l,r,nextR,nextL,rgb('#070915'),.74*a,8);
      }
    }
    for(const puff of smoke) {
      const age=now-puff.at;
      if(age>=puff.life)continue;
      const p=add(puff.p,mul(puff.velocity,age));
      const size=puff.radius*(.46+1.54*age/puff.life);
      const opacity=puff.opacity*fade(age,puff.life)*Sim.clamp((depth(p)-2)*.4,0,1);
      if(opacity>.01)sprite(solid,p,size,size,puff.color,opacity,9);
    }
    for(const bit of debris)if(now-bit.at<bit.life)airborne(bit,now-bit.at);
    solid.flush(params);
    light.flush(params);
  };
}
