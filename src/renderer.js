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
    const model={vao,count:m.data.length/10};
    if(m.replace!=null)replacements[m.replace]=Object.assign(model,{buffer});
    if(m.dynamic)streams[stream]=Object.assign(model,{buffer,dynamic:true,additive:m.additive});
    return model;
  };
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  let program;
  function draw(model,uniforms){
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
    if(model?.dynamic)gl.depthMask(false);
    if(model?.additive)gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
    gl.drawArrays(gl.TRIANGLES,0,model?.count??3);
    if(model?.additive)gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    if(model?.dynamic)gl.depthMask(true);
  }
  return {upload,draw,clear(){
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  }};
}
function Renderer(driver) {
  const {upload,draw}=driver;
  const world=makeWorld(upload),identity=basis(),zero=[0,0,0];
  const shadow=new Mesh(7);
  for(const [w,h] of [[1.2,2.42],[1.05,2.23]]) {
    const ring=Array.from({length:28},(_,i)=>{
      const t=i*Math.PI/14,f=a=>Math.sign(a)*Math.pow(Math.abs(a),.48);
      return [w*f(Math.cos(t))+.11,.048,h*f(Math.sin(t))-.1];
    });
    for(const [i,p] of ring.entries())shadow.tri([0,.048,0],p,ring[(i+1)%ring.length],'#090f1e');
    shadow.kind=6;
  }
  const blob=upload(shadow),thruster=new Mesh(5);
  for(const x of [-.73,-.56,.56,.73])for(let j=0;j<6;j++) {
    const p=i=>[x+.075*Math.cos(Math.PI*i/3),.28+.075*Math.sin(Math.PI*i/3),2.29];
    thruster.tri(p(j),p(j+1),[x,.25,3.26],j%2?'#2ccfff':'#a6ffff');
  }
  const flame=upload(thruster),model=garage(driver,thruster,flame);
  let effects, cityWorld;
  function render(aspect,time,cars,player,showcaseColor,raceTime=time,shake=1,inspect=null,city=null) {
    if (city && !inspect) cityWorld ??= makeCityWorld(City.network,upload);
    const inCity = !!city && !inspect;
    const showcase=!player||!!inspect;
    let eye,target,shift=0,fov,progress;
    if(inspect) {
      // Present a parked copy on the seafront without changing the racing car.
      progress=54;
      const a=inspect.angle,distance=5.25,p=Sim.point(progress,-1.1);
      eye=add(xyz(p),[-Math.sin(a)*distance,2.21,-Math.cos(a)*distance]);
      target=xyz(p,.65);
      fov=2*Math.atan(Math.max(.395,.61/aspect));
      cars=[{...inspect.car,s:progress,x:-1.1,vx:0,turn:0,yawKick:0,boost:false,drift:false}];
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
      cars=[{s:progress,x:-1.1,color:showcaseColor,turn:0,vx:0}];
    } else {
      progress=player.s;
      const p=inCity?City.point(player):Sim.point(progress,player.x);
      const hit=player.impact,age=hit?raceTime-hit.at:-1;
      const gain=Sim.clamp(shake,0,1);
      const kick=age<0?0:gain*hit.power*Math.max(0,1-age/(.16+.18*hit.power))**2;
      const lift=.12*kick*Math.cos(72*age)+gain*(player.grind||0)*.024*Math.sin(73*raceTime);
      const offset=player.turn*.44+kick*.18*Math.cos(55*age)*(hit?.side||.35);
      const distance=7.65+player.v*.012-.16*kick*Math.cos(31*age)*(hit?.end||0);
      eye=[p.x-p.fx*distance+p.fz*offset,p.y+3.31-p.slope*distance+lift,p.z-p.fz*distance-p.fx*offset];
      target=inCity?[p.x+9*p.fx,.94,p.z+9*p.fz]:xyz(Sim.point(progress+9,player.x*.86),.94);
      fov=(57+Math.min(player.v,60)*.11+(player.boost?5:0))*Math.PI/180;
      if(aspect<1)fov*=1.2;
    }
    const front=unit(sub(target,eye)),right=unit(cross(front,worldUp)),up=cross(right,front);
    const lensY=1/Math.tan(fov/2);
    const view=[...right,...up,...front],lens=[lensY/aspect,lensY];
    driver.clear();
    draw(null,{view,lens,shift,time});
    const shared={eye,view,lens,time,shift};
    const base={...shared,origin:zero,rot:identity};
    draw(inCity?cityWorld.terrain:world.terrain,base);
    const list=inCity?[]:world.groups.filter(g=>{
      const delta=Sim.wrap(g.s-progress+Sim.length/2,Sim.length)-Sim.length/2;
      return delta>-290&&delta<350;
    });
    for(const g of list)draw(g.model,base);
    for(const g of list)if(g.shade)draw(g.shade,base);
    if(inCity) {
      for(const {model,bounds:[x0,z0,x1,z1]} of cityWorld.models) {
        if (eye[0]+620>=x0&&eye[0]-620<=x1&&eye[2]+620>=z0&&eye[2]-620<=z1)draw(model,base);
      }
      const [x,z]=City.target(City.network,city);
      draw(cityWorld.markers[city.passed?0:1],{...base,origin:[x,0,z]});
    }
    const nearby=[];
    for(const c of cars) {
      const gap=Sim.wrap(c.s-progress+Sim.length/2,Sim.length)-Sim.length/2;
      if(!showcase&&c!==player&&(c.finish!=null||gap < -260||gap>320))continue;
      const p=inCity?City.point(c):Sim.point(c.s,c.x);
      const yaw=p.yaw-(inCity?0:c.turn*(c.drift?.34:.09))-c.vx*.009+(c.yawKick||0);
      const params={...shared,origin:xyz(p,.043),rot:basis(yaw,p.slope)};
      const vehicle=model(c);
      draw(blob,params);draw(vehicle.body,params);
      if(c.boost)draw(vehicle.flame,params);
      if(!showcase&&c.finish==null&&gap>-16&&gap<100)nearby.push({c,p,mounts:vehicle.mounts,rot:params.rot,origin:params.origin});
    }
    if(!showcase&&!inCity) {
      effects??=makeEffects(driver);
      effects(nearby,raceTime,base);
    }
  }
  return render;
}
