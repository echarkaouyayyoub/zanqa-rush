// One original car, twelve sparse displacement fields. Positions refer to the
// pristine mesh, so snapshot order and repainting never accumulate distortion.
function makeDamageRig(stock) {
  const model=stock.model??"zr27";
  const fixed=new Set([...stock.wheels,...stock.panes.flat()]);
  const targets=Array.from({length:12},()=>[]);
  const mounts=model==="zr27"?[[-.65,.675,2.23],[.65,.675,2.23],[-.645,.28,2.31],[.645,.28,2.31]]:modelAnchors(model);
  const memo=new Map();
  for(let i=0;i<stock.data.length;i+=10){
    if(fixed.has(Math.floor(i/30)))continue;
    const [x,y,z]=stock.data.slice(i,i+3);
    const key=x+','+y+','+z;
    let weights=memo.get(key);
    if(!weights){
      weights=[];
      for(let k=0;k<12;k++){
        const delta=modelCrushZone(x,y,z,k,model);
        if(delta.some(v=>Math.abs(v)>.00001))weights.push([k,delta]);
      }
      memo.set(key,weights);
    }
    for(const [k,d] of weights)targets[k].push(i/10,...d);
  }
  return {
    targets:targets.map(a=>Float32Array.from(a)),
    anchors:mounts.map(p=>targets.map((_,i)=>modelCrushZone(...p,i,model).slice(0,3))),
    model,
    panes:stock.panes,
    replacements:new Map()
  };
}

function displacement(x,y,z,dyLimit) {
  return [Sim.clamp(x,-.30,.30),Sim.clamp(y,-dyLimit,.22),Sim.clamp(z,-.57,.57)];
}

function damagedCar(stock,rig,car) {
  const n=stock.data.length/10;
  const delta=new Float32Array(n*4), touched=new Uint8Array(n/3);
  // Only the affected sections of the body need new normals.
  for(let k=0;k<12;k++){
    const w=car.dents[k]/100;
    if(!w)continue;
    const field=rig.targets[k];
    for(let j=0;j<field.length;j+=5){
      const index=field[j];
      touched[Math.floor(index/3)]=1;
      for(let q=0;q<4;q++)delta[index*4+q]+=w*field[j+1+q];
    }
  }
  const body=new Float32Array(stock.data), patches=[];
  for(let i=0;i<touched.length;i++){
    if(!touched[i])continue;
    for(let vertex=3*i;vertex<3*i+3;vertex++){
      const d=vertex*4, p=vertex*10;
      const offset=displacement(delta[d],delta[d+1],delta[d+2],Math.min(.14,Math.max(0,body[p+1]-.06)));
      for(let j=0;j<3;j++)body[p+j]+=offset[j];
      // Encoded as alpha in Godot. The same shader decodes it at each vertex.
      body[p+9]=32+Math.round(Sim.clamp(delta[d+3],0,1)*63);
    }
    const a=i*30,b=a+10,c=b+10;
    const normal=unit(cross(sub(body.subarray(b,b+3),body.subarray(a,a+3)),sub(body.subarray(c,c+3),body.subarray(a,a+3))));
    for(const j of [a,b,c])body.set(normal,j+3);
  }
  let removed=0,added=0;
  for(let pane=0;pane<4;pane++){
    const stage=car.glass[pane];
    if(!stage)continue;
    const origin=car.origins[pane],key=9*pane+3*(stage-1)+origin;
    if(!rig.replacements.has(key)){
      const m=new Mesh(3);
      buildDamageGlass(m,pane,stage,origin,rig.model);
      rig.replacements.set(key,new Float32Array(m.data));
    }
    const patch=rig.replacements.get(key);
    for(const index of rig.panes[pane])touched[index]=2;
    removed+=rig.panes[pane].length*30;
    patches.push(patch);
    added+=patch.length;
  }
  const mounts=rig.anchors.map(weights=>{
    const offset=[0,0,0];
    for(let k=0;k<12;k++)for(let j=0;j<3;j++)offset[j]+=weights[k][j]*car.dents[k]/100;
    return displacement(...offset,.14);
  });
  if(!patches.length)return {data:body,mounts};
  const data=new Float32Array(body.length-removed+added);
  let start=0,at=0;
  for(let i=0;i<touched.length;i++)if(touched[i]===2){
    data.set(body.subarray(start,i*30),at);
    at+=i*30-start;start=(i+1)*30;
  }
  data.set(body.subarray(start),at);at+=body.length-start;
  for(const patch of patches){data.set(patch,at);at+=patch.length;}
  return {data,mounts};
}

// Do not key damaged cars by paint. Two players may have chosen the same paint.
// Up to four replaceable body + exhaust buffers are retained across rematches.
function garage(driver,thruster,flame) {
  const paints=new Map(),slots=[],rigs=new Map();
  return c=>{
    const model=carId(c.model),color=c.color??'#ff5526',key=model+'/'+color;
    const jetSource=thruster.data?thruster:thruster[model];
    const stockFlame=thruster.data?flame:flame[model];
    if(!paints.has(key)){
      const stock=new Mesh(3);
      buildCar(stock,color,model);
      if(!rigs.has(model))rigs.set(model,makeDamageRig(stock));
      paints.set(key,{stock,body:driver.upload(stock),flame:stockFlame});
    }
    const clean=paints.get(key);
    if(!c.dents||(!c.dents.some(Boolean)&&!c.glass.some(Boolean)))return clean;
    const signature=[key,...c.dents,...c.glass,...c.origins].join('/');
    if(slots[c.slot]?.signature===signature)return slots[c.slot];
    const {data,mounts}=damagedCar(clean.stock,rigs.get(model),c);
    const body=driver.upload({data,replace:2*c.slot});
    const jet=new Float32Array(jetSource.data);
    for(let i=0;i<jet.length;i+=10){
      const offset=mounts[jet[i]<0?2:3];
      for(let j=0;j<3;j++)jet[i+j]+=offset[j];
    }
    const exhaust=driver.upload({data:jet,replace:2*c.slot+1});
    return slots[c.slot]={signature,body,mounts,flame:exhaust};
  };
}
