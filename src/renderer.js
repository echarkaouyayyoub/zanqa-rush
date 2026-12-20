// Tiny WebGL2 renderer. A second backend can replay the same draws offscreen for testing.
function gpu(canvas) {
  const gl=canvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'high-performance'});
  if(!gl)throw Error('WebGL 2 indisponible. Active l’accélération graphique ou essaie un navigateur récent.');
  const programs=[[skyVert,skyFrag],[sceneVert,sceneFrag]].map(pair=>{
    const p=gl.createProgram();
    pair.forEach((src,i)=>{
      const s=gl.createShader(i?gl.FRAGMENT_SHADER:gl.VERTEX_SHADER);
      gl.shaderSource(s,src);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(p,s);
    });
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    return {p,loc:{}};
  });
  // Two reusable streams share the static mesh format. Reserve their full capacity
  // once, then upload only the populated part of each effect batch.
  const streams=[], replacements=[];
  // The city covers many square kilometres. Keep metric geometry packed on
  // the CPU, stream only the tiles visible on a given frame to the GPU,
  // and retire the least recently viewed tiles at a fixed memory budget.
  const cityResidents=new Map();let cityBytes=0;
  let cityBudget=160*1024*1024;
  let materialTexture=null;
  const aniso=gl.getExtension('EXT_texture_filter_anisotropic')||gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
  function textureQuality(high){
    if(!aniso||!materialTexture)return;
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,materialTexture);
    gl.texParameterf(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT),high?4:2));
  }
  function trimCity(){
    for(const [model,bytes] of cityResidents){
      if(cityBytes<=cityBudget)break;
      gl.deleteVertexArray(model.vao);gl.deleteBuffer(model.buffer);
      delete model.vao;delete model.buffer;
      cityResidents.delete(model);cityBytes-=bytes;
    }
  }
  const uploadCity=m=>({cpu:new Float32Array(m.data),count:m.data.length/10,shadow:m.data[9]===7});
  const upload=m=>{
    if(m.replace!=null&&replacements[m.replace]){
      const model=replacements[m.replace];
      gl.bindBuffer(gl.ARRAY_BUFFER,model.buffer);
      gl.bufferData(gl.ARRAY_BUFFER,m.data,gl.DYNAMIC_DRAW);
      model.count=m.data.length/10;
      return model;
    }
    const stream=+!!m.additive;
    if(m.dynamic&&streams[stream]){
      const model=streams[stream];
      gl.bindBuffer(gl.ARRAY_BUFFER,model.buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER,0,m.data);
      model.count=m.data.length/10;
      return model;
    }
    const vao=gl.createVertexArray();gl.bindVertexArray(vao);
    const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    if(m.dynamic){
      gl.bufferData(gl.ARRAY_BUFFER,m.data.buffer.byteLength,gl.DYNAMIC_DRAW);
      gl.bufferSubData(gl.ARRAY_BUFFER,0,m.data);
    }else gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(m.data),gl.STATIC_DRAW);
    for(let i=0;i<4;i++){
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,i===3?1:3,gl.FLOAT,false,40,12*i);
    }
    const model={vao,buffer,count:m.data.length/10,shadow:m.data[9]===7};
    if(m.replace!=null)replacements[m.replace]=Object.assign(model,{buffer});
    if(m.dynamic)streams[stream]=Object.assign(model,{buffer,dynamic:true,additive:m.additive});
    return model;
  };
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  let program;
  function draw(model,uniforms){
    if(model?.cpu){
      if(!model.vao){
        Object.assign(model,upload({data:model.cpu}));
        cityBytes+=model.cpu.byteLength;
      }else cityResidents.delete(model);
      cityResidents.set(model,model.cpu.byteLength);
    }
    const next=programs[model?1:0];
    if(next!==program){program=next;gl.useProgram(next.p);}
    for(const name in uniforms) {
      const u=uniforms[name],loc=program.loc[name]??=gl.getUniformLocation(program.p,name);
      if(loc===null)continue;
      if(typeof u==='number')gl.uniform1f(loc,u);
      else if(u.length===9)gl.uniformMatrix3fv(loc,false,u);
      else if(u.length===3)gl.uniform3fv(loc,u);
      else gl.uniform2fv(loc,u);
    }
    gl.bindVertexArray(model?.vao??null);
    if(model?.dynamic||model?.shadow)gl.depthMask(false);
    if(model?.additive)gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
    gl.drawArrays(gl.TRIANGLES,0,model?.count??3);
    if(model?.additive)gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    if(model?.dynamic||model?.shadow)gl.depthMask(true);
  }
  function lighting(depth, surface){
    const p=programs[1].p;
    gl.useProgram(p);
    for(const [unit,name,pixels,channels] of [[0,'sunMap',depth,1],[1,'surfaceMap',surface,4]]){
      const size=Math.sqrt(pixels.length/channels);
      gl.activeTexture(gl.TEXTURE0+unit);
      const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
      if(unit)materialTexture=texture;
      gl.texImage2D(gl.TEXTURE_2D,0,channels===1?gl.R8:gl.RGBA8,size,size,0,
        channels===1?gl.RED:gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,unit?gl.LINEAR:gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,unit?gl.LINEAR_MIPMAP_LINEAR:gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,unit?gl.REPEAT:gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,unit?gl.REPEAT:gl.CLAMP_TO_EDGE);
      if(unit)gl.generateMipmap(gl.TEXTURE_2D);
      gl.uniform1i(gl.getUniformLocation(p,name),unit);
    }
    textureQuality(!mobile&&!constrained);
    program=undefined;
  }
  // Desktop shadows use 16 MiB R8; low-memory/touch devices retain the
  // original 4 MiB atlas. Respect the actual GL texture-size limit.
  const mobile=globalThis.matchMedia?.('(pointer: coarse)')?.matches===true;
  const constrained=(globalThis.navigator?.deviceMemory??8)<4;
  const lightSize=Math.min(mobile||constrained?2048:4096,gl.getParameter(gl.MAX_TEXTURE_SIZE)||2048);
  return {upload,uploadCity,draw,lighting,lightSize,autoQuality:mobile||constrained?'balanced':'high',setQuality(mode){cityBudget=(mode==='balanced'?90:160)*1024*1024;textureQuality(mode==='high');},clear(){
    trimCity();
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  }};
}
// Spatially index static bounds once. Near-detail hysteresis prevents repeated
// uploads/visibility changes near a distance threshold at racing speed.
function cityVisibility(groups) {
  const cell=180,grid=new Map(),always=[],active=new Set(),maxRange=448;
  const key=(x,z)=>x+':'+z;
  const level=g=>g.level??(g.detail?1:0);
  const bounds=g=>g.bounds?.length===6?[g.bounds[0],g.bounds[2],g.bounds[3],g.bounds[5]]:g.bounds;
  function cells(box,visit){
    for(let x=Math.floor(box[0]/cell);x<=Math.floor(box[2]/cell);x++)
      for(let z=Math.floor(box[1]/cell);z<=Math.floor(box[3]/cell);z++)visit(key(x,z));
  }
  for(const g of groups){
    const b=bounds(g);if(!b?.every(Number.isFinite)||b.length!==4){always.push(g);continue;}
    cells(b,k=>{let a=grid.get(k);if(!a)grid.set(k,a=[]);a.push(g);});
  }
  return (eye,front,right,fov,aspect,profile,showcase)=>{
    const candidates=new Set(always),next=new Set(),ranges=profile==='balanced'?[430,140,36]:[430,185,58];
    cells([eye[0]-maxRange,eye[2]-maxRange,eye[0]+maxRange,eye[2]+maxRange],k=>{for(const g of grid.get(k)||[])candidates.add(g);});
    for(const g of candidates){
      const b=bounds(g);if(!b?.length){next.add(g);continue;}
      const [x,z,a,d]=b,dx=Math.max(x-eye[0],0,eye[0]-a),dz=Math.max(z-eye[2],0,eye[2]-d);
      const cx=(x+a)*.5-eye[0],cz=(z+d)*.5-eye[2],radius=Math.hypot(a-x,d-z)*.5;
      const k=level(g),range=(ranges[k]??ranges[0])+(active.has(g)?(k===0?12:8):0);
      const ahead=cx*front[0]+cz*front[2];
      if(dx*dx+dz*dz>=range*range||ahead<-radius-16)continue;
      if(!showcase){
        const depth=ahead/(Math.hypot(front[0],front[2])||1);
        const side=Math.abs(cx*right[0]+cz*right[2]);
        if(side-radius>Math.max(0,depth+radius)*Math.tan(fov*.5)*aspect+18)continue;
      }
      next.add(g);
    }
    active.clear();for(const g of next)active.add(g);
    return [...next];
  };
}
function Renderer(driver) {
  const {upload,draw}=driver;
  const network=typeof City!=="undefined"?City.network:null;
  const cityMode=!!network&&typeof makeCityWorld==="function";
  const sun=driver.lighting?sunlight(driver.lightSize||2048,cityMode?network.bounds:null):null;
  const sink=m=>{sun?.cast(m);return cityMode&&driver.uploadCity?driver.uploadCity(m):upload(m);};
  const world=cityMode?makeCityWorld(network,sink):makeWorld(sink),identity=basis(),zero=[0,0,0];
  const visibleCity=cityMode?cityVisibility(world.groups):null;
  let quality=driver.autoQuality||'high';
  const point=c=>cityMode&&Number.isFinite(c.cityX)?City.point(c):Sim.point(c.s,c.x);
  const parked=(color,model,course)=>{
    const r=network.roads.find(r=>r.length2>144)||network.roads[0];
    const v=world.showcase??[(r.a[0]+r.b[0])/2,(r.a[1]+r.b[1])/2,Math.atan2(-r.dx,-r.dz)];
    return {s:0,x:0,cityX:v[0],cityZ:v[1],heading:v[2],color,model,turn:0,vx:0};
  };
  if(sun)driver.lighting(sun.pixels,surfaceGrain(),sun.projection);
  const shadow=new Mesh(7);
  // Feathered contact + directional projected shadow, one plane per vehicle.
  shadow.quad([-3.6,.048,-4.7],[3.6,.048,-4.7],[3.6,.048,4.7],[-3.6,.048,4.7],'#09111e');
  shadow.carShadow=true;
  const blob=upload(shadow),thrusters={},flames={};
  for(const id of carModelIds){
    const thruster=new Mesh(5);
    carFlame(thruster,id);
    thrusters[id]=thruster;flames[id]=upload(thruster);
  }
  const model=garage(driver,thrusters,flames);
  let effects,chase;
  const wheelPhases=new Map();
  const bodyHeading=c=>c.heading??(c.turn*(c.drift?.34:.09)+c.vx*.009);
  const frontSteering=(angle,spec)=>{
    const t=Math.tan(Sim.clamp(angle,-.65,.65));
    // Ackermann geometry: projected wheel axes meet at the same rear-axle
    // turning centre. The inside front wheel turns a little more.
    return [-spec.trackF*.5,spec.trackF*.5].map(x=>Math.atan(t/(1+x*t/spec.wheelbase)));
  };
  function differential(c,yaw,raceTime){
    const key=c.id??c.slot, distance=c.wheelDistance??c.s,spec=carSpec(c.model);
    const previous=wheelPhases.get(key);
    let phase=0;
    if(previous&&raceTime>=previous.time&&raceTime-previous.time<.5&&Math.abs(distance-previous.distance)<35){
      const travel=Math.abs(distance-previous.distance);
      const turn=Sim.wrap(yaw-previous.yaw+Math.PI,2*Math.PI)-Math.PI;
      // Outer and inner wheels travel different distances along a curved path.
      // At a stop (or pure visual impact kick) do not spin the tyres.
      phase=(previous.phase-Sim.clamp(turn*(spec.trackF+spec.trackR)*.25,-travel,travel)/spec.radius)%(2*Math.PI);
    }
    wheelPhases.set(key,{distance,time:raceTime,yaw,phase});
    return phase;
  }
  const matmul=(a,b)=>[0,1,2].flatMap(i=>transform(b.slice(i*3,i*3+3),a,zero));
  const chassisPose=c=>{
    const pitch=c.pitch||0,roll=c.roll||0,heave=c.ride||0;
    const co=Math.cos(pitch),si=Math.sin(pitch),cr=Math.cos(roll),sr=Math.sin(roll);
    const rx=[1,0,0,0,co,si,0,-si,co],rz=[cr,sr,0,-sr,cr,0,0,0,1];
    const chassis=matmul(rz,rx),pivot=[0,carSpec(c.model).radius+.001,0];
    return {chassis,chassisOffset:sub(add(pivot,[0,heave,0]),transform(pivot,chassis,zero))};
  };
  function render(aspect,time,cars,player,showcaseColor,raceTime=time,shake=1,inspect=null,showcaseModel="zr27",course=null) {
    const showcase=!player||!!inspect;
    let eye,target,shift=0,fov,progress;
    if(showcase){chase=undefined;wheelPhases.clear();}
    if(cityMode&&showcase) {
      effects=undefined;progress=0;
      const c=parked(showcaseColor,showcaseModel,course);
      if(inspect?.car) Object.assign(c,inspect.car,{cityX:c.cityX,cityZ:c.cityZ,heading:c.heading,s:0,x:0,boost:false});
      const p=point(c),a=p.yaw+(inspect?inspect.angle:-.40+.075*Math.sin(time*.28));
      eye=add(xyz(p),[-Math.sin(a)*6.45,2.03+.12*Math.cos(time*.42),-Math.cos(a)*6.45]);
      target=xyz(p,.78);shift=inspect?0:aspect>1.05?.302:0;
      fov=2*Math.atan((aspect>1.05?.69:.422)/aspect);
      cars=[c];
    } else if(inspect) {
      // Present a parked copy on the seafront without changing the racing car.
      progress=54;
      const a=inspect.angle,distance=5.25,p=Sim.point(progress,-1.1);
      eye=add(xyz(p),[-Math.sin(a)*distance,2.21,-Math.cos(a)*distance]);
      target=xyz(p,.65);
      fov=2*Math.atan(Math.max(.395,.61/aspect));
      cars=[{...inspect.car,s:progress,x:-1.1,vx:0,turn:0,yawKick:0,boost:false,drift:false,pitch:0,roll:0,ride:0}];
    } else if(showcase) {
      effects=undefined;
      progress=54;
      const p=Sim.point(progress,-1.1),a=-.77+.095*Math.sin(time*.28);
      const distance=6.55;
      const pos=xyz(p);
      eye=add(pos,[-Math.sin(a)*distance,1.62+.12*Math.cos(time*.42),-Math.cos(a)*distance]);
      target=add(pos,[0,.84,0]);
      shift=aspect>1.05?.302:0;
      fov=2*Math.atan((aspect>1.05?.69:.422)/aspect);
      cars=[{s:progress,x:-1.1,color:showcaseColor,model:showcaseModel,turn:0,vx:0}];
    } else if(cityMode&&Number.isFinite(player.cityX)){
      progress=0;
      const p=point(player),speed=player.v||0;
      // Follow the chassis, not the potentially reversed velocity. Limit lag
      // relative to the current heading so a sharp turn cannot put the view
      // in front of the vehicle (including across the ±π wrap).
      const drift=player.reverse?0:Sim.clamp(Math.atan2(player.vx||0,Math.max(3,speed)),-.42,.42);
      const angle=p.yaw-drift*.22,desiredFov=59+Math.min(speed,66)*.14;
      const desiredDistance=7.4+speed*.023,elapsed=chase?raceTime-chase.time:0;
      if(!chase||chase.id!==player.id||elapsed<0||elapsed>.5||Math.hypot(p.x-chase.x,p.z-chase.z)>36){
        chase={id:player.id,angle,fov:desiredFov,distance:desiredDistance,arm:desiredDistance,time:raceTime,x:p.x,z:p.z};
        wheelPhases.clear();
      }else{
        chase.angle+= (Sim.wrap(angle-chase.angle+Math.PI,2*Math.PI)-Math.PI)*(1-Math.exp(-elapsed*7.8));
        chase.fov=Sim.mix(chase.fov,desiredFov,1-Math.exp(-elapsed*4.5));
        chase.distance=Sim.mix(chase.distance,desiredDistance,1-Math.exp(-elapsed*4.5));
        Object.assign(chase,{time:raceTime,x:p.x,z:p.z});
      }
      chase.angle=p.yaw+Sim.clamp(Sim.wrap(chase.angle-p.yaw+Math.PI,2*Math.PI)-Math.PI,-.42,.42);
      // A spring-arm-like continuous road sweep. Endpoint-only tests allowed
      // the camera to jump across a facade into another nearby street.
      const sweep=a=>{
        const bx=Math.sin(a),bz=Math.cos(a);
        let safe=0;
        for(let d=.35;d<=chase.distance+.001;d+=.35){
          if(!City.onRoad(network,p.x+bx*d,p.z+bz*d))return safe;
          safe=d;
        }
        return City.onRoad(network,p.x+bx*chase.distance,p.z+bz*chase.distance)?chase.distance:safe;
      };
      let safe=sweep(chase.angle);
      if(safe<3.2){
        const behind=sweep(p.yaw);
        if(behind>safe){chase.angle=p.yaw;safe=behind;}
      }
      chase.arm=Math.min(safe,(chase.arm??chase.distance)+Math.max(0,elapsed)*8);
      const bx=Math.sin(chase.angle),bz=Math.cos(chase.angle);
      const distance=Math.max(.7,chase.arm);
      const hit=player.impact,age=hit?raceTime-hit.at:-1;
      const kick=age<0?0:Sim.clamp(shake,0,1)*hit.power*Math.max(0,1-age/(.16+.18*hit.power))**2;
      const rise=Math.min(2.25,(chase.distance-distance)*.38);
      eye=[p.x+bx*distance+Math.cos(chase.angle)*kick*.18*Math.cos(55*age),p.y+2.82+rise+.12*kick*Math.cos(72*age),p.z+bz*distance-Math.sin(chase.angle)*kick*.18*Math.cos(55*age)];
      const look=8.4+Math.min(speed,65)*.065;
      target=[p.x+p.fx*look,p.y+1.05,p.z+p.fz*look];
      fov=chase.fov*Math.PI/180*(aspect<1?1.15:1);
    } else {
      progress=player.s;
      const p=Sim.point(progress,player.x);
      const hit=player.impact,age=hit?raceTime-hit.at:-1;
      const gain=Sim.clamp(shake,0,1);
      const kick=age<0?0:gain*hit.power*Math.max(0,1-age/(.16+.18*hit.power))**2;
      const lift=.12*kick*Math.cos(72*age)+gain*(player.grind||0)*.024*Math.sin(73*raceTime);
      // The chase camera follows the direction of motion more than the nose,
      // so a slide remains legible rather than snapping to the steering key.
      const motionAngle=Math.atan2(player.vx,Math.max(2,player.v));
      const angle=Sim.clamp(.62*motionAngle+.38*bodyHeading(player),-.36,.36);
      const desiredFov=57+Math.min(player.v,60)*.11+(player.boost?5:0);
      const desiredDistance=7.65+player.v*.012;
      const elapsed=chase?raceTime-chase.time:0;
      if(!chase||chase.id!==player.id||elapsed<0||elapsed>.5||Math.abs(progress-chase.s)>36){
        chase={id:player.id,angle,fov:desiredFov,distance:desiredDistance,time:raceTime,s:progress};
        wheelPhases.clear();
      }else{
        chase.angle=Sim.mix(chase.angle,angle,1-Math.exp(-elapsed*5.3));
        chase.fov=Sim.mix(chase.fov,desiredFov,1-Math.exp(-elapsed*4.5));
        chase.distance=Sim.mix(chase.distance,desiredDistance,1-Math.exp(-elapsed*4.5));
        chase.time=raceTime;chase.s=progress;
      }
      const distance=chase.distance;
      const along=Math.cos(chase.angle)*distance-.16*kick*Math.cos(31*age)*(hit?.end||0);
      // Keep the view on the drivable side of the roadside barriers.
      const across=Sim.clamp(player.x-Math.sin(chase.angle)*distance,-Sim.half+.4,Sim.half-.4)-player.x
        -kick*.18*Math.cos(55*age)*(hit?.side||.35);
      eye=[p.x-p.fx*along-p.fz*across,p.y+3.31-p.slope*along+lift,p.z-p.fz*along+p.fx*across];
      const look=9+Math.min(player.v,60)*.075;
      const lane=Sim.clamp(player.x*.86+Math.sin(chase.angle)*look*.32,-Sim.half+1,Sim.half-1);
      target=xyz(Sim.point(progress+look,lane),.94);
      fov=chase.fov*Math.PI/180;
      if(aspect<1)fov*=1.2;
    }
    const front=unit(sub(target,eye)),right=unit(cross(front,worldUp)),up=cross(right,front);
    const lensY=1/Math.tan(fov/2);
    const view=[...right,...up,...front],lens=[lensY/aspect,lensY];
    driver.clear();
    draw(null,{view,lens,shift,time});
    const shared={eye,view,lens,time,shift,sunProjection:sun?.projection??[72,360,640],cityMode:cityMode?1:0,isRealMap:cityMode||Sim.map?1:0,roadHalf:Sim.half};
    const base={...shared,origin:zero,rot:identity,road:[0,0],wheelSpin:0,wheelSpinSplit:0,steering:[0,0],braking:0,chassis:identity,chassisOffset:zero,shadowDir:[0,0],frontWheel:carFrontWheel("zr27"),rearWheel:carRearWheel("zr27"),vehicleBounds:[1.08,2.21,0]};
    draw(world.terrain,base);
    const list=visibleCity?visibleCity(eye,front,right,fov,aspect,quality,showcase):world.groups.filter(g=>{
      if(Sim.map&&g.bounds){
        const [x,z,a,b]=g.bounds.length===6?[g.bounds[0],g.bounds[2],g.bounds[3],g.bounds[5]]:g.bounds,dx=Math.max(x-eye[0],0,eye[0]-a),dz=Math.max(z-eye[2],0,eye[2]-b);
        const centerX=(x+a)*.5-eye[0],centerZ=(z+b)*.5-eye[2],radius=Math.hypot(a-x,b-z)*.5;
        const range=350;
        const ahead=centerX*front[0]+centerZ*front[2];
        if(dx*dx+dz*dz>=range*range||ahead<-radius-16)return false;
        return true;
      }
      const delta=Sim.wrap(g.s-progress+Sim.length/2,Sim.length)-Sim.length/2;
      return delta>-290&&delta<350;
    });
    for(const g of list)draw(g.model,base);
    for(const g of list)if(g.shade)draw(g.shade,base);
    if(cityMode&&course&&world.markers&&!showcase){
      [course.from,course.to].forEach((id,i)=>{
        const n=network.nodes[id];if(n&&world.markers[i]!=null&&Math.hypot(n[0]-eye[0],n[1]-eye[2])<470)
          draw(world.markers[i],{...base,origin:[n[0],0,n[1]]});
      });
    }
    const nearby=[];
    for(const c of cars) {
      const inCity=cityMode&&Number.isFinite(c.cityX);
      const gap=inCity?(showcase?0:Math.hypot(c.cityX-player.cityX,c.cityZ-player.cityZ)):Sim.wrap(c.s-progress+Sim.length/2,Sim.length)-Sim.length/2;
      if(!showcase&&c!==player&&(c.finish!=null||gap < -260||gap>320))continue;
      const p=point(c);
      const heading=inCity||showcase?0:bodyHeading(c),spec=carSpec(c.model),id=carId(c.model);
      const yawOffset=-heading+(showcase?0:(c.yawKick||0));
      // Steer around the graded road's normal, not global Y: all four tyre
      // contact points remain on the road plane even during a slide on a hill.
      const rootRot=matmul(basis(p.yaw,p.slope),basis(yawOffset)),origin=xyz(p,.043);
      const body=showcase?{chassis:identity,chassisOffset:zero}:chassisPose(c);
      const steering=frontSteering(showcase?0:-(c.steerAngle??c.turn*(.32-.20*Sim.clamp((c.v||0)/54,0,1))),spec);
      const params={...base,origin,rot:rootRot,...body,
        road:inCity?[0,0]:[Sim.wrap(c.s,Sim.length),c.x],frontWheel:carFrontWheel(id),rearWheel:carRearWheel(id),
        vehicleBounds:[spec.width*.5+.05,spec.length*.5,(spec.front+spec.rear)*.5],
        steering,braking:!showcase&&c.brake?1:0,wheelSpin:showcase?0:(-(c.wheelDistance??c.s)/spec.radius)%(Math.PI*2),
        wheelSpinSplit:showcase?0:differential(c,p.yaw-heading,raceTime)};
      const light=[.83/.52,0,-.34/.52],localSun=[0,2].map(i=>rootRot.slice(i*3,i*3+3).reduce((a,v,j)=>a+v*light[j],0));
      const vehicle=model(c);
      draw(blob,{...params,chassis:identity,chassisOffset:zero,shadowDir:localSun});
      draw(vehicle.body,params);
      if(c.boost)draw(vehicle.flame,params);
      if(!showcase&&c.finish==null&&gap>-16&&gap<100)nearby.push({c,p,mounts:vehicle.mounts,
        rot:rootRot,origin,bodyRot:matmul(rootRot,body.chassis),bodyOrigin:transform(body.chassisOffset,rootRot,origin)});
    }
    if(!showcase) {
      effects??=makeEffects(driver);
      effects(nearby,raceTime,base);
    }
  }
  render.setQuality=value=>{
    quality=value==='balanced'||value==='high'?value:(driver.autoQuality||'high');
    driver.setQuality?.(quality);
    return quality;
  };
  return render;
}
