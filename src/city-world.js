// ZANQA RUSH — detailed city between real points. All geometry is built
// from the same road capsules used by City.prepare/City.step. Building
// footprints, coast and mapped parks are OSM; elevations, wall heights,
// materials, lighting furniture and facade patterns are original estimates.
function makeCityWorld(network, upload) {
  if(!network?.roads?.length)throw new Error('Réseau urbain indisponible');
  const map=network.data||{}, [left,top,right,bottom]=map.bounds||network.bounds;
  const tileSize=150, tiles=new Map(), cell=64;
  // Store the broad city in packed 32-bit vertex records even during
  // construction; ordinary JS number arrays consume ~3-4x more RAM.
  class PackedVertices {
    constructor(){this.length=0;this.buf=new Float32Array(0);}
    push(...v){
      const end=this.length+v.length;
      if(end>this.buf.length){
        const b=new Float32Array(Math.max(960,end,Math.ceil(this.buf.length*1.45)));b.set(this.buf);this.buf=b;
      }
      this.buf.set(v,this.length);this.length=end;
    }
    finish(){return this.buf.subarray(0,this.length);}
  }
  class CityMesh extends Mesh {
    constructor(kind=0){super(kind);this.data=new PackedVertices();}
  }
  const group=(p,detail=false)=>{
    const key=Math.floor(p[0]/tileSize)+':'+Math.floor(p[1]/tileSize)+':'+Number(detail);
    if(!tiles.has(key))tiles.set(key,{mesh:new CityMesh(),detail});
    return tiles.get(key).mesh;
  };
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const dist2=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2;
  function projection(p,a,b){
    const dx=b[0]-a[0], dz=b[1]-a[1], l2=dx*dx+dz*dz;
    const t=clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(l2||1),0,1);
    return {t,d:(p[0]-a[0]-dx*t)**2+(p[1]-a[1]-dz*t)**2};
  }
  // Building/road queries are independent of City simulation internals:
  // only shared axes and widths are required.
  const grid=new Map(), occupied=new Map(), roadSegments=[];
  const cellKey=(x,z)=>x+':'+z;
  function eachCell(box,callback){
    for(let i=Math.floor(box[0]/cell);i<=Math.floor(box[2]/cell);i++)
      for(let j=Math.floor(box[1]/cell);j<=Math.floor(box[3]/cell);j++)callback(cellKey(i,j));
  }
  function register(grid,box,value){
    eachCell(box,key=>{if(!grid.has(key))grid.set(key,[]);grid.get(key).push(value);});
  }
  function query(grid,box){
    const set=new Set();
    eachCell(box,key=>{for(const value of grid.get(key)||[])set.add(value);});
    return set;
  }
  const box=(p,r=0)=>[Math.min(...p.map(v=>v[0]))-r,Math.min(...p.map(v=>v[1]))-r,Math.max(...p.map(v=>v[0]))+r,Math.max(...p.map(v=>v[1]))+r];
  const overlaps=(a,b)=>a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];
  const pointBox=(p,r)=>[p[0]-r,p[1]-r,p[0]+r,p[1]+r];
  for(const [index,e] of network.roads.entries()){
    const {a,b}=e, half=Math.max(.6,Number(e.half)||2.2),dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
    if(length<.04)continue;
    const count=Math.max(1,Math.ceil(length/55)),kind=Number(e.kind)||0;
    const at=t=>[a[0]+dx*t,a[1]+dz*t];
    for(let k=0;k<count;k++){
      const p=at(k/count),q=at((k+1)/count);
      const r={a:p,b:q,dx:q[0]-p[0],dz:q[1]-p[1],length:length/count,kind,half,index,i:k===0?e.i:-1,j:k===count-1?e.j:-1};
      r.box=box([p,q],half);
      roadSegments.push(r);register(grid,r.box,r);
    }
  }
  // Distinct road side clearance, not a distance to one chosen route.
  function nearest(p,limit=120){
    let hit={d:limit*limit,edge:limit,road:null};
    for(const r of query(grid,pointBox(p,limit))){
      const d=projection(p,r.a,r.b).d,edge=Math.sqrt(d)-r.half;
      if(edge<hit.edge)hit={d,edge,road:r};
    }
    return hit;
  }
  function clearRoad(p,radius=.05,except=-1){
    for(const r of query(grid,pointBox(p,radius))){
      if(r.index!==except&&projection(p,r.a,r.b).d<(r.half+radius)**2)return false;
    }
    return true;
  }
  function hashNumber(id) {
    let h=2166136261;
    for(const char of String(id))h=Math.imul(h^char.charCodeAt(0),16777619);
    return h>>>0;
  }
  function random(id) {
    let n=hashNumber(id);
    return ()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);
  }
  function clean(poly,epsilon=.01) {
    if(!Array.isArray(poly))return [];
    let p=[];
    for(const a of poly)if(a?.length>=2&&Number.isFinite(a[0])&&Number.isFinite(a[1])&&(!p.length||dist2(a,p.at(-1))>epsilon*epsilon))p.push([a[0],a[1]]);
    if(p.length>2&&dist2(p[0],p.at(-1))<=epsilon*epsilon)p.pop();
    // Near-collinear vertices add no silhouette and are troublesome for ears.
    for(let j=0;j<3;j++){
      let n=[];
      for(let i=0;i<p.length;i++){
        const a=p[(i+p.length-1)%p.length],b=p[i],c=p[(i+1)%p.length];
        if(p.length<=3||projection(b,a,c).d>epsilon*epsilon)n.push(b);
      }
      if(n.length<3||n.length===p.length)break;
      p=n;
    }
    return p;
  }
  const signedArea=p=>p.reduce((sum,v,i)=>{const q=p[(i+1)%p.length];return sum+v[0]*q[1]-v[1]*q[0];},0)/2;
  const area2=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  function inTriangle(p,a,b,c) {
    return area2(a,b,p)>=-1e-7&&area2(b,c,p)>=-1e-7&&area2(c,a,p)>=-1e-7;
  }
  // Ear clipping honours concave OSM footprints; no bounding-box buildings.
  function triangulate(p) {
    if(p.length<3||Math.abs(signedArea(p))<.003)return [];
    const q=Array.from({length:p.length},(_,i)=>i), result=[];
    if(signedArea(p)<0)q.reverse();
    let failures=0,index=0;
    while(q.length>3&&failures<q.length){
      index%=q.length;
      const k=q[index],ka=q[(index+q.length-1)%q.length],kb=q[(index+1)%q.length],a=p[ka],b=p[k],c=p[kb];
      let good=area2(a,b,c)>1e-7;
      if(good)for(const i of q){
        if(i===ka||i===k||i===kb)continue;
        const v=p[i];
        if(v[0]<Math.min(a[0],b[0],c[0])||v[0]>Math.max(a[0],b[0],c[0])||v[1]<Math.min(a[1],b[1],c[1])||v[1]>Math.max(a[1],b[1],c[1]))continue;
        if(inTriangle(v,a,b,c)){good=false;break;}
      }
      if(good){result.push([ka,kb,k]);q.splice(index,1);failures=0;}
      else {index++;failures++;}
    }
    if(q.length===3)result.push([q[0],q[1],q[2]]);
    return result;
  }
  function contains(p,a) {
    let inside=false;
    for(let i=0,j=a.length-1;i<a.length;j=i++){
      const x=a[i],y=a[j];
      if((x[1]>p[1])!==(y[1]>p[1])&&p[0]<(y[0]-x[0])*(p[1]-x[1])/(y[1]-x[1])+x[0])inside=!inside;
    }
    return inside;
  }
  function polygon(m,p,y,c) {
    const v=p.map(a=>[a[0],y,a[1]]);
    for(const t of triangulate(p))m.tri(v[t[0]],v[t[2]],v[t[1]],c);
  }
  const avg=p=>p.reduce((a,b)=>[a[0]+b[0]/p.length,a[1]+b[1]/p.length],[0,0]);
  const groundY=-.065,waterY=-.67,terrain=new CityMesh(2),far=2600;
  terrain.quad([left-far,waterY,top-far],[left-far,waterY,bottom+far],[right+far,waterY,bottom+far],[right+far,waterY,top-far],'#0b647a');
  const coast=map.coast||[], land=(map.land||[]).map(p=>clean(p,.08)).filter(p=>p.length>=3);
  terrain.kind=24;
  if(!land.length){
    if(!coast.length)land.push([[left-far,top-far],[left-far,bottom+far],[right+far,bottom+far],[right+far,top-far]]);
    else {
      const p=coast.slice().sort((a,b)=>b.length-a.length)[0].slice();
      if(p[0][0]>p.at(-1)[0])p.reverse();
      p.push([right+far,p.at(-1)[1]],[right+far,bottom+far],[left-far,bottom+far],[left-far,p[0][1]]);
      land.push(clean(p,.1));
    }
  }
  for(const p of land){
    polygon(terrain,p,groundY,'#b4a58f');
    // Extrapolate inland beyond clipped map boundaries only on the three
    // continental-facing sides, not into the mapped Atlantic shoreline.
    for(let i=0;i<p.length;i++){
      const a=p[i],b=p[(i+1)%p.length];let dx=0,dz=0;
      if(Math.abs(a[0]-left)<2&&Math.abs(b[0]-left)<2)dx=-far;
      if(Math.abs(a[0]-right)<2&&Math.abs(b[0]-right)<2)dx=far;
      if(Math.abs(a[1]-bottom)<2&&Math.abs(b[1]-bottom)<2)dz=far;
      if(dx||dz)terrain.quad([a[0],groundY,a[1]],[b[0],groundY,b[1]],[b[0]+dx,groundY,b[1]+dz],[a[0]+dx,groundY,a[1]+dz],'#b4a58f');
    }
  }
  terrain.kind=29;
  for(const p of coast)for(let i=0;i+1<p.length;i++){
    const a=p[i],b=p[i+1];
    terrain.quad([a[0],waterY,a[1]],[b[0],waterY,b[1]],[b[0],groundY,b[1]],[a[0],groundY,a[1]],'#a79a83');
  }

  const surfaceColors={beach:'#dcc4a0',forest:'#76925b',garden:'#9aa775',grass:'#9ba278',grassland:'#a5a47f',park:'#92a272',pitch:'#8e9d76',scrub:'#a6a17b',sand:'#d9bd90',water:'#6ba3ae',parking:'#767574',industrial:'#b4b0a4',cemetery:'#c4b8a2',orchard:'#a3aa7e',wood:'#879566',farmland:'#b2ab83',recreation_ground:'#a8aa83'};
  const greenery=[];
  for(const area of map.surfaces||[]){
    const p=clean(area.points,.1);if(p.length<3)continue;
    const a=Math.abs(signedArea(p));if(a<4)continue;
    const center=avg(p),m=group(center);m.kind=24;
    polygon(m,p,groundY+.01+(hashNumber(area.id)%10)*.0001,surfaceColors[area.type]||'#a3ab84');
    if(a>30&&['park','garden','forest','scrub'].includes(area.type))greenery.push({p,center,area,a});
  }

  // Retain mapped polygons while clipping only minor conflicts against inferred road width.
  function segDist(a,b,c,d){
    const s0=area2(a,b,c),s1=area2(a,b,d),s2=area2(c,d,a),s3=area2(c,d,b);
    if(s0*s1<=0&&s2*s3<=0&&overlaps(box([a,b]),box([c,d])))return 0;
    return Math.min(projection(a,c,d).d,projection(b,c,d).d,projection(c,a,b).d,projection(d,a,b).d);
  }
  function crossesRoad(p,b){
    for(const r of query(grid,b)){
      if(!overlaps(b,r.box))continue;
      if(contains(r.a,p)||contains(r.b,p))return true;
      const min=Math.max(.3,r.half-.045)**2;
      for(let i=0;i<p.length;i++)if(segDist(p[i],p[(i+1)%p.length],r.a,r.b)<min)return true;
    }
    return false;
  }
  function blocked(p,radius=.1){
    const b=pointBox(p,radius);
    for(const o of query(occupied,b)){
      if(!overlaps(b,o.box))continue;
      if(contains(p,o.p))return true;
      for(let i=0;i<o.p.length;i++)if(projection(p,o.p[i],o.p[(i+1)%o.p.length]).d<radius**2)return true;
    }
    return false;
  }

  function clipFootprint(p,r){
    const mid=avg(p),t=projection(mid,r.a,r.b).t,q=[r.a[0]+r.dx*t,r.a[1]+r.dz*t],dx=mid[0]-q[0],dz=mid[1]-q[1],d=Math.hypot(dx,dz);
    const n=d>.0001?[dx/d,dz/d]:[-r.dz/r.length,r.dx/r.length];
    const sd=v=>(v[0]-q[0])*n[0]+(v[1]-q[1])*n[1]-r.half-.055;
    const out=[];
    for(let i=0;i<p.length;i++){
      const a=p[i],b=p[(i+1)%p.length],da=sd(a),db=sd(b);
      if(da>=0)out.push(a);
      if((da>=0)!==(db>=0)){const t=da/(da-db);out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);}
    }
    return clean(out,.035);
  }
  let skippedBuildings=0,clippedBuildings=0;
  const footprints=[];
  for(const building of map.buildings||[]){
    let p=clean(building.points,.04);
    if(p.length<3)continue;
    let area=Math.abs(signedArea(p)),b=box(p);
    if(area<2)continue;
    const originalArea=area;
    if(crossesRoad(p,b)){
      for(const r of query(grid,b)){
        if(!overlaps(b,r.box))continue;
        if(!contains(r.a,p)&&!contains(r.b,p)&&!p.some((a,i)=>segDist(a,p[(i+1)%p.length],r.a,r.b)<(r.half-.045)**2))continue;
        p=clipFootprint(p,r);
        if(p.length<3)break;
        b=box(p);
      }
      area=Math.abs(signedArea(p));
      if(p.length<3||area<Math.max(3,originalArea*.22)||crossesRoad(p,b)){skippedBuildings++;continue;}
      clippedBuildings++;
    }
    if(signedArea(p)>0)p.reverse();
    register(occupied,b,{p,box:b});
    footprints.push({building,p,area,b});
  }
  function inhabited(p,range=24){
    const b=pointBox(p,range);
    for(const o of query(occupied,b))if(overlaps(b,o.box))return true;
    return false;
  }
  // Roads are exact capsules in XZ, joined by the original network nodes.
  // Using a common world-coordinate material removes seams between strips.
  // Narrow and arterial surfaces have staggered sub-centimetre elevations so
  // intersections between different classes never flicker.
  const roadColors=['#807469','#44474a','#44474a'], asphaltY=[-.006,.008,.008];
  const joins=new Map();
  function join(p,r,q){
    // Includes subdivision points: all physical segments have rounded joins.
    const key=p[0].toFixed(4)+','+p[1].toFixed(4);
    const old=joins.get(key);
    if(!old)joins.set(key,{p,half:r.half,kind:r.kind,dirs:[{q,half:r.half}]});
    else {old.dirs.push({q,half:r.half});if(r.half>old.half||r.half===old.half&&r.kind>old.kind){old.half=r.half;old.kind=r.kind;}}
  }
  const ribbon=(m,a,b,c,d,color,kind,y0,y1=y0)=>{
    m.kind=kind;m.quad([a[0],y0,a[1]],[b[0],y1,b[1]],[c[0],y1,c[1]],[d[0],y0,d[1]],color);
  };
  const edgeProps=[], markersColor='#e3ddcc';
  for(const r of roadSegments){
    const {a,b,length:L,half:w,kind,index}=r, nx=-r.dz/L,nz=r.dx/L;
    const p=(s,t=0)=>[a[0]+r.dx*s/L+nx*t,a[1]+r.dz*s/L+nz*t];
    const m=group(p(L*.5));
    const y=asphaltY[kind]??.008;
    ribbon(m,p(0,-w),p(0,w),p(L,w),p(L,-w),roadColors[kind]||roadColors[1],kind===0?24:1,y);
    join(a,r,b);join(b,r,a);

    // Road borders consist of pedestrian pavements + modest kerbs; no
    // fences or race rails. Sample subsegments to leave intersections open.
    const urban=kind>0&&inhabited(p(L*.5),Math.min(34,L*.37+16));
    const sidewalk=urban&&w>=2.2, sw=kind===2?1.72:1.2, curb=.15;
    if(sidewalk){
      const parts=Math.max(1,Math.ceil(L/2.6));
      for(const side of [-1,1]){
        let start=-1;
        const flush=s=>{
          if(start<0||s-start<.10)return;
          const e=side*w,c=(w+.18)*side,o=(w+sw+.18)*side;
          ribbon(m,p(start,e),p(start,c),p(s,c),p(s,e),'#aca18a',27,y,curb);
          ribbon(m,p(start,c),p(start,o),p(s,o),p(s,c),'#c2b9aa',26,curb);
          ribbon(m,p(start,o),p(start,o),p(s,o),p(s,o),'#978979',27,curb,groundY);
        };
        for(let k=0;k<parts;k++){
          const s=k*L/parts,e=(k+1)*L/parts;
          const outward=(w+.24)*side,outer=(w+sw*.75)*side;
          // Keep a walking strip outside the road and entirely outside
          // the capsule of every intersecting branch (including curves).
          const okay=[s+.03,(s+e)*.5,Math.max(s+.03,e-.03)].every(t=>clearRoad(p(t,outward),.16,index)&&clearRoad(p(t,outer),.24,index));
          if(okay&&start<0)start=s;
          if(!okay&&start>=0){flush(s);start=-1;}
        }
        if(start>=0)flush(L);
      }
    }
    if(kind===2&&w>=2.8){
      const pad=(node)=>node>=0&&(network.links?.[node]?.length||0)>=3?Math.max(4,w*.75):.5;
      const lo=pad(r.i),hi=L-pad(r.j);
      // Painted dashes avoid junction mouths. Coordinates remain on the
      // shared centerline and never form a compulsory game trajectory.
      const phase=Math.abs(Math.round(a[0]+a[1]))%9;
      for(let s=lo-phase;s<hi;s+=9){
        const t=Math.max(lo,s),u=Math.min(hi,s+3.4);if(u-t<.4)continue;
        if(![t,u,(t+u)*.5].every(z=>clearRoad(p(z),.52,index)))continue;
        ribbon(m,p(t,-.068),p(t,.068),p(u,.068),p(u,-.068),markersColor,25,y+.014);
      }
      if(w>=4.5)for(const side of [-1,1]){
        const x=(w-.26)*side;
        for(let s=lo;s<hi;s+=3.3){
          const u=Math.min(hi,s+3.3);
          if(![s,u,(s+u)*.5].every(t=>clearRoad(p(t,x),.18,index)))continue;
          ribbon(m,p(s,x-.047),p(s,x+.047),p(u,x+.047),p(u,x-.047),markersColor,25,y+.016);
        }
      }
    }
    if(kind>0&&L>=18){
      const rand=random(index*4877+Math.round(a[0]*3));
      for(let i=9+rand()*21;i<L-5;i+=45){
        const side=(Math.floor(i/31)+index)%2?1:-1;
        edgeProps.push({p:p(i,side*(w+.98)),outer:p(i,side*(w+2.25)),yaw:Math.atan2(-r.dx,-r.dz),side,kind,urban,seed:index+i*19});
      }
    }
  }
  for(const {p,half:w,kind,dirs} of joins.values()){
    const m=group(p),y=asphaltY[kind]??.008, color=roadColors[kind]||roadColors[1];
    // A simple bend needs only the missing exterior wedge. This avoids
    // triangulating hundreds of thousands of hidden full discs at nearly
    // straight GIS vertices. Terminal and multi-road joins use a full disc.
    m.kind=kind===0?24:1;
    let from=0,arc=2*Math.PI;
    if(dirs.length===2&&Math.abs(dirs[0].half-dirs[1].half)<.005){
      let a=Math.atan2(dirs[0].q[1]-p[1],dirs[0].q[0]-p[0]),b=Math.atan2(dirs[1].q[1]-p[1],dirs[1].q[0]-p[0]);
      let angle=(b-a+2*Math.PI)%(2*Math.PI);
      if(angle>Math.PI){[a,b]=[b,a];angle=2*Math.PI-angle;}
      from=b+Math.PI*.5;arc=Math.PI-angle;
      if(arc<=.009)continue;
    }
    const n=Math.max(1,Math.ceil(arc/(w>5?Math.PI/8:Math.PI/6)));
    for(let i=0;i<n;i++){
      const t=from+i*arc/n,u=from+(i+1)*arc/n;
      m.tri([p[0],y+.0008,p[1]],[p[0]+Math.cos(u)*w,y+.0008,p[1]+Math.sin(u)*w],[p[0]+Math.cos(t)*w,y+.0008,p[1]+Math.sin(t)*w],color);
    }
  }
  const pastel=['#eee1c7','#f3ead6','#e7d8bd','#e4b88c','#d7b892','#f1ebda','#f1d2ae','#e3cebb','#d89979','#e6cab0','#e7e2ca','#c88f7a'],
    roofs=['#c2b5a2','#ad9e8a','#cbbdaf','#b7b5af','#b7aa98','#d4c8b8'],
    glazing=['#2d4857','#34484f','#45616a','#344f60','#3c5656'],
    frame=['#d9d8ce','#b6aba1','#7e7c71','#a68c73','#b8b9ae'],
    shutters=['#376b71','#51716c','#5e7468','#477078','#766b5b'],
    doors=['#5e594e','#425b59','#59716d','#86745c','#63696a'],
    awnings=['#a73d32','#54866d','#376b96','#8d584a','#c39540'],
    wallSize=(building,area,rand)=>{
      const height=parseFloat(building.height);
      if(Number.isFinite(height)&&height>=2.1)return clamp(height,2.7,60);
      const levels=parseFloat(building.levels??building['building:levels']);
      if(Number.isFinite(levels)&&levels>0)return clamp(levels*2.86+.35,2.9,45);
      if(['garage','shed','hut','roof','kiosk','service'].includes(building.type))return 2.6+rand()*.9;
      if(area<32)return 2.8+rand()*.65;
      if(area>570||['industrial','warehouse','supermarket','retail'].includes(building.type))return 5.5+rand()*3.2;
      return (area<74?1+(rand()>.5):2+Math.floor(rand()*2.6))*2.85+.3+rand()*.15;
    };
  let buildingCount=footprints.length;
  for(const {building,p,area,b} of footprints){
    const center=avg(p),m=group(center),dm=group(center,true),rand=random(building.id),H=wallSize(building,area,rand),
      floors=Math.min(10,Math.max(1,Math.floor(H/2.55))),wall=pastel[Math.floor(rand()*pastel.length)],roof=roofs[Math.floor(rand()*roofs.length)],
      glass=glazing[Math.floor(rand()*glazing.length)],trim=frame[Math.floor(rand()*frame.length)],accent=shutters[Math.floor(rand()*shutters.length)],
      storefront=doors[Math.floor(rand()*doors.length)],awning=awnings[Math.floor(rand()*awnings.length)];
    m.kind=21;polygon(m,p,H,roof);
    const near=nearest(center,32+Math.max(b[2]-b[0],b[3]-b[1])*.5);
    let detailBudget=Math.min(2400-dm.data.length/30,near.road?.kind===2?128:92);
    const commercial=area>55&&near.road?.kind===2&&H>5.2&&rand()<.34;
    const apartment=H>5.1&&rand()<.63;
    for(let i=0;i<p.length;i++){
      const a=p[i],c=p[(i+1)%p.length],d=[c[0]-a[0],c[1]-a[1]],l=Math.hypot(...d);if(l<.1)continue;
      const nx=-d[1]/l,nz=d[0]/l, f=(s,y,o=0)=>[a[0]+d[0]*s/l+nx*o,y,a[1]+d[1]*s/l+nz*o];
      m.kind=21;m.quad(f(0,groundY),f(l,groundY),f(l,H),f(0,H),wall);
      // Thin roof parapet catches real sunlight and reveals floor heights.
      if(area>34&&H>4.4&&i%2===0){
        m.kind=21;m.quad(f(0,H),f(l,H),f(l,H+.27),f(0,H+.27),wall);
        m.quad(f(0,H+.27),f(l,H+.27),f(l,H+.27,-.12),f(0,H+.27,-.12),trim);
      }
      if(l<2.2||!near.road||detailBudget<=8)continue;
      const mid=f(l*.5,0),out=nearest([mid[0]+nx*2.4,mid[2]+nz*2.4],42),
        inside=nearest([mid[0]-nx*3,mid[2]-nz*3],42);
      // Limit detailed facade geometry to fronts visible from driveable roads.
      if(out.edge>20||out.edge>inside.edge+4.0)continue;
      const s=out.edge+2.4,protrude=Math.max(0,Math.min(.82,s-.55));
      const face=(x0,x1,y0,y1,col,k=21,o=.018)=>{
        if(x1-x0<.05||y1-y0<.05||detailBudget<2)return;
        dm.kind=k;dm.quad(f(x0,y0,o),f(x1,y0,o),f(x1,y1,o),f(x0,y1,o),col);detailBudget-=2;
      };
      face(0,l,0,.38,'#a79e90',29,.015);
      // A continuous raised cornice and plinth stop surfaces reading like cubes.
      face(0,l,H-.18,H+.03,trim,21,.025);
      const bays=Math.min(5,Math.max(1,Math.round(l/4.4))),step=l/bays, floor=H/floors;
      const faceBudget=Math.max(16,Math.floor(Math.min(detailBudget,near.road?.kind===2?70:46)));
      const faceEnd=detailBudget-faceBudget;
      for(let j=0;j<floors;j++){
        const y0=j*floor;
        if(j>=5||detailBudget<=Math.max(6,faceEnd))break;
        if(j>0)face(.05,l-.05,y0-.06,y0+.10,trim,21,.027);
        for(let k=0;k<bays;k++){
          if(detailBudget<Math.max(6,faceEnd))break;
          const x=(k+.5)*step, ww=Math.min(1.45,step*.51), door=j===0&&(k===0||commercial&&k%2===0);
          if(door){
            const dw=commercial?Math.min(2.3,step*.84):Math.min(1.2,step*.70),h=Math.min(floor-.32,2.55);
            face(x-dw*.5-.10,x+dw*.5+.10,0,h+.10,trim,21,.024);
            face(x-dw*.5,x+dw*.5,.04,h,commercial?glass:storefront,commercial?22:21,.038);
            if(commercial){
              face(x-.026,x+.026,.06,h,trim,21,.049);
              const sw=dw*.49;
              face(x-sw,x+sw,h+.065,h+.37,awning,21,.042);
              const h0=h+.17;
              for(let l=0;l<3;l++){
                let s=x-sw*.66+l*sw*.52;
                face(s,s+sw*.25,h0,h0+.08,'#eee9d8',0,.058);
              }
            }
            else face(x+dw*.31,x+dw*.36,.88,1.02,'#b7a078',0,.049);
            if(commercial&&protrude>.28&&detailBudget>8){
              const shade=.68*protrude;dm.kind=21;
              const u=x-dw*.52,v=x+dw*.52;
              for(let n=0;n<4;n++){
                const A=u+(v-u)*n/4,B=u+(v-u)*(n+1)/4;
                dm.quad(f(A,h+.22,.04),f(B,h+.22,.04),f(B,h-.02,shade),f(A,h-.02,shade),n%2?awning:'#ddd6c4');
              }
              detailBudget-=8;
            }
            continue;
          }
          const bot=y0+Math.min(.78,floor*.25),top=bot+Math.min(1.35,floor*.52),left=x-ww*.5,right=x+ww*.5;
          face(left-.085,right+.085,bot-.09,top+.09,trim,21,.028);
          face(left,right,bot,top,glass,22,.042);
          if(j===0||near.road?.kind===2)face(x-.025,x+.025,bot,top,trim,21,.052);
          if(j>0&&k%2===0)face(left,right,bot-.105,bot-.055,trim,21,.06);
          if(j>0&&apartment&&(k+j+i)%3===0&&detailBudget>15&&protrude>.35){
            // Moroccan apartment balconies: shallow structural slab and
            // slim-painted iron railing, not ornament invading the roadway.
            const w=Math.min(step*.44,1.22),depth=protrude*.86,by=y0+.17;
            dm.kind=21;dm.quad(f(x-w,by,0),f(x+w,by,0),f(x+w,by,depth),f(x-w,by,depth),trim);
            dm.quad(f(x-w,by-.12,depth),f(x+w,by-.12,depth),f(x+w,by,depth),f(x-w,by,depth),trim);
            face(x-w,x+w,by+.70,by+.765,accent,0,depth);
            for(let n=0;n<5;n++){
              const xx=x-w+n*w*.5;
              face(xx-.024,xx+.024,by,by+.74,accent,0,depth);
            }
            detailBudget-=4;
          }else if(j>0&&rand()<.36&&ww>.85&&detailBudget>5){
            face(left-.22,left-.04,bot,top,accent,21,.044);
            face(right+.04,right+.22,bot,top,accent,21,.044);
          }
        }
      }
    }
    if(area>85&&rand()>.70&&contains(center,p)&&detailBudget>8){
      // Flat-roof stairwell enclosure placed only within the real footprint.
      const rw=Math.min(2.5,(b[2]-b[0])*.20),rd=Math.min(2.5,(b[3]-b[1])*.20);
      if(rw>.6&&rd>.6&&[-1,1].every(x=>[-1,1].every(z=>contains([center[0]+x*rw*.5,center[1]+z*rd*.5],p)))){
        dm.kind=21;dm.box(center[0],H+.65,center[1],rw,1.3,rd,wall);
      }
    }
  }

  let landmarkStructures=0;
  for(const item of map.landmarks||[]){
    if(item.type!=='mosque'||!/(mosqu|masjid|mosque)/i.test(item.name||''))continue;
    const q=item.point;if(!Array.isArray(q)||!clearRoad(q,1.75))continue;
    if(!inhabited(q,18))continue;
    // OSM gives place, not architectural elevations. These are deliberately
    // approximate local Moroccan minarets anchored on mapped religious sites.
    const rand=random(item.id),m=group(q),H=12+rand()*7,w=2.2+rand()*.4;
    m.kind=21;m.box(q[0],H*.5,q[1],w,H,w,'#e4d2b5');
    m.box(q[0],H-.62,q[1],w+.28,.25,w+.28,'#eee1c7');
    m.box(q[0],H+.78,q[1],w*.60,1.55,w*.60,'#e6d9be');
    m.kind=29;m.box(q[0],H+1.67,q[1],w*.75,.22,w*.75,'#43756e');
    m.kind=0;m.tube([q[0],H+1.78,q[1]],[q[0],H+2.72,q[1]],.035,'#b8a074',6);
    landmarkStructures++;
  }
  // Render actual mapped old-city walls and walls bordering urban parcels.
  // Openings and the road-capsule union take precedence over estimated walls.
  let wallCount=0;
  for(const item of map.walls||[]){
    const p=item.points||[],h=clamp(parseFloat(item.height)|| (item.type?.includes('city')?4.8:1.9),.5,8),
      w=item.type?.includes('city')?.75:.17,color=item.type?.includes('city')?'#b5a58e':'#c5b5a2';
    for(let i=0;i+1<p.length;i++){
      const a=p[i],b=p[i+1],L=Math.sqrt(dist2(a,b));if(L<.13)continue;
      const count=Math.ceil(L/5),yaw=Math.atan2(-(b[0]-a[0]),-(b[1]-a[1]));
      for(let j=0;j<count;j++){
        const t=(j+.5)/count,q=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
        if(!clearRoad(q,Math.min(2.7,L/count*.5)+w))continue;
        const m=group(q);m.kind=29;m.box(q[0],groundY+h*.5,q[1],w,h,L/count,color,yaw);wallCount++;
      }
    }
  }

  // Original palm, lamp and garden meshes, never placed inside a race lane.
  const coastGrid=new Map();
  for(const p of coast)for(let i=0;i+1<p.length;i++)register(coastGrid,box([p[i],p[i+1]],130),[p[i],p[i+1]]);
  const nearCoast=p=>{for(const e of query(coastGrid,pointBox(p,130)))if(projection(p,e[0],e[1]).d<130**2)return true;return false;};
  const furnitureCells=new Set(),propCells=new Set(),plantCells=new Set();
  function furniture(p,r){
    if(!clearRoad(p,r)||blocked(p,r)||nearCoast(p)&&!land.some(poly=>contains(p,poly)))return false;
    const k=Math.floor(p[0]/13)+','+Math.floor(p[1]/13);if(furnitureCells.has(k))return false;
    furnitureCells.add(k);return true;
  }
  function lamp(p,yaw){
    const m=group(p,true);
    m.place([p[0],.15,p[1]],yaw);m.kind=0;
    m.tube([0,0,0],[0,4.9,0],.075,'#65675f',5);
    m.tube([0,4.9,0],[.16,5.14,-.72],.052,'#77776d',5);
    m.box(.16,5.14,-.88,.23,.13,.46,'#646d69');
    m.kind=5;m.box(.16,5.064,-.89,.17,.018,.35,'#d8dacf');
    m.place();
  }
  function palm(p,rand,H){
    const m=group(p,true);
    const r=.17+H*.013,dx=(rand()-.5)*.5,dz=(rand()-.5)*.5;
    m.kind=31;m.tube([p[0],.02,p[1]],[p[0]+dx*.6,H*.65,p[1]+dz*.6],r,'#91816c',7);
    m.tube([p[0]+dx*.6,H*.65,p[1]+dz*.6],[p[0]+dx,H,p[1]+dz],r*.73,'#a28b6b',7);
    m.kind=30;
    const x=p[0]+dx,z=p[1]+dz,off=rand()*6.28;
    for(let j=0;j<11;j++){
      const a=off+j*2.399963,b=[Math.cos(a),Math.sin(a)],n=[-b[1],b[0]],length=2.0+rand()*1.35,y=H+.35+(rand()-.5)*.6;
      let v=[x,H,z];
      for(let t=1;t<=3;t++){
        const q=t/3,cx=x+b[0]*length*q,cz=z+b[1]*length*q,cy=y+(1-Math.pow(q-.30,2)*3)*.62,
          w=(Math.sin(q*Math.PI)*.33+.025)*length*.55;
        const col=j%3===0?'#557343':j%3===1?'#63844a':'#6c8c50';
        m.tri(v,[cx+n[0]*w,cy-.09,cz+n[1]*w],[cx,cy,cz],col);
        m.tri(v,[cx,cy,cz],[cx-n[0]*w,cy-.13,cz-n[1]*w],col);
        v=[cx,cy,cz];
      }
    }
  }
  function tree(p,rand,H){
    const m=group(p,true);
    m.kind=31;m.tube([p[0],.02,p[1]],[p[0],H*.76,p[1]],.16,'#81745d',5);
    m.kind=30;
    for(let j=0;j<3;j++){
      const x=p[0]+(rand()-.5)*H*.25,z=p[1]+(rand()-.5)*H*.25,y=H*(.64+j*.12),r=H*(.35-j*.055),n=7;
      const c=['#68794b','#788c56','#81965e'][j];
      for(let k=0;k<n;k++){
        let a=k*Math.PI*2/n,b=(k+1)*Math.PI*2/n;
        const u=[x+r*Math.cos(a),y,z+r*Math.sin(a)],v=[x+r*Math.cos(b),y,z+r*Math.sin(b)];
        m.tri([x,y+r*.66,z],v,u,c);m.tri([x,y-r*.44,z],u,v,c);
      }
    }
  }

  let lamps=0,palms=0,trees=0;
  for(const item of edgeProps){
    const rand=random(item.seed),k=Math.floor(item.p[0]/34)+','+Math.floor(item.p[1]/34);
    const seaside=nearCoast(item.p);
    if(propCells.has(k)||!item.urban&&!seaside||item.kind===1&&rand()>.42)continue;
    // Furthest countryside should not acquire dense fictional street lights.
    if(!nearest(item.p,18).road||!furniture(item.p,.28))continue;
    propCells.add(k);
    if(item.kind===2&&(seaside||item.urban)&&rand()<(seaside?.69:.32)){
      palm(item.p,rand,5+rand()*2.8);palms++;
    }else if(item.kind===2||rand()<.58){
      lamp(item.p,item.yaw+(item.side===-1?Math.PI*.5:-Math.PI*.5));lamps++;
      if(seaside&&rand()>.45&&furniture(item.outer,.62)){
        const m=group(item.outer,true);
        m.place([item.outer[0],.03,item.outer[1]],item.yaw);m.kind=0;
        m.box(0,.46,0,1.64,.11,.43,'#9a7354');m.box(0,.82,.20,1.64,.14,.11,'#9a7354');
        for(const x of [-.65,.65])m.box(x,.26,0,.09,.45,.37,'#666760');
        m.place();
      }
    }
  }
  for(const r of roadSegments){
    if(r.kind!==2||r.half<2.8||r.length<20)continue;
    const p=[(r.a[0]+r.b[0])*.5,(r.a[1]+r.b[1])*.5],coastal=nearCoast(p);
    if(!coastal&&!inhabited(p,24))continue;
    const k=Math.floor(p[0]/44)+','+Math.floor(p[1]/44);
    if(plantCells.has(k))continue;
    const rand=random(r.index+893),n=[-r.dz/r.length,r.dx/r.length],side=rand()>.5?1:-1;
    for(const t of [side,-side]){
      const dist=r.half+3.3;
      const q=[p[0]+n[0]*dist*t,p[1]+n[1]*dist*t];
      if(!furniture(q,1.25))continue;
      plantCells.add(k);
      const m=group(q,true);
      m.kind=24;
      m.box(q[0],groundY+.02,q[1],2.3,.025,2.3,'#8a956b',Math.atan2(-r.dx,-r.dz));
      if(coastal||rand()>.35){palm(q,rand,5+rand()*2.4);palms++;}
      else{tree(q,rand,3.8+rand()*1.3);trees++;}
      break;
    }
  }
  for(const {p,center,area,a} of greenery){
    const b=box(p),rand=random(area.id),n=Math.min(6,Math.floor(a/640)+1);
    if(!['park','garden','forest'].includes(area.type)&&!inhabited(center,70)&&!nearCoast(center))continue;
    if(!inhabited(center,180)&&area.type!=='park'&&rand()>.24)continue;
    for(let k=0;k<n;k++){
      for(let tryN=0;tryN<5;tryN++){
        const q=[b[0]+(b[2]-b[0])*rand(),b[1]+(b[3]-b[1])*rand()];
        if(!contains(q,p)||!furniture(q,1.35))continue;
        if(nearCoast(q)&&rand()>.35){palm(q,rand,4.5+rand()*2);palms++;}
        else{tree(q,rand,3.7+rand()*2.4);trees++;}
        break;
      }
    }
  }

  function marker(color,letter){
    const m=new Mesh(4),n=64;
    // Eight-metre ground target, separated from the asphalt without obstacles.
    for(let i=0;i<n;i++){
      if(i%4===3)continue;
      const a=i*2*Math.PI/n,b=(i+1)*2*Math.PI/n,v=(r,t)=>[Math.cos(t)*r,.169,Math.sin(t)*r];
      m.quad(v(7.55,a),v(8.0,a),v(8.0,b),v(7.55,b),color);
    }
    // Floating destination indicator; local coordinates for arbitrary A/B.
    m.kind=5;
    for(const side of [-1,1]){
      const z=side*.10;
      m.tri([-.48,4.10,z],[.48,4.10,z],[0,3.54,z],color);
      m.quad([-.54,4.14,z],[.54,4.14,z],[.54,5.36,z],[-.54,5.36,z],'#29383e');
      const rows=letter==='A'?['010','101','111','101','101']:['110','101','110','101','110'];
      for(let j=0;j<5;j++)for(let k=0;k<3;k++)if(rows[j][k]==='1'){
        const x=(k-1)*.21,y=5.15-j*.205,w=.185;
        m.quad([x-w*.5,y-w*.5,z+side*.012],[x+w*.5,y-w*.5,z+side*.012],[x+w*.5,y+w*.5,z+side*.012],[x-w*.5,y+w*.5,z+side*.012],color);
      }
    }
    return upload(m);
  }

  // Consume each chunk after upload. Shadow pass and camera frustum culling
  // can use compact bounds; detail groups have a shorter distance threshold.
  let triangles=terrain.data.length/30;
  terrain.data=terrain.data.finish();
  const terrainModel=upload(terrain),groups=[];
  terrain.data=null;
  for(const {mesh,detail} of tiles.values()){
    if(!mesh.data.length)continue;
    mesh.data=mesh.data.finish();
    const bounds=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
    for(let i=0;i<mesh.data.length;i+=10)for(let k=0;k<3;k++){
      const q=mesh.data[i+k];bounds[k]=Math.min(q,bounds[k]);bounds[k+3]=Math.max(q,bounds[k+3]);
    }
    triangles+=mesh.data.length/30;
    groups.push({model:upload(mesh),bounds:[bounds[0],bounds[2],bounds[3],bounds[5]],s:0,shade:null,detail});
    mesh.data=null;
  }
  // Scenic menu camera on a mapped avenue, not an artificial track pose.
  let showcase=null,score=-Infinity;
  for(const r of roadSegments){
    if(r.kind!==2||r.half<2.7||r.length<24)continue;
    const p=[(r.a[0]+r.b[0])*.5,(r.a[1]+r.b[1])*.5],d=Math.hypot(...p);
    if(d>1550)continue;
    const n=[-r.dz/r.length,r.dx/r.length],v=[r.dx/r.length,r.dz/r.length],b=pointBox(p,65);
    let sides=[0,0],front=0;
    for(const o of query(occupied,b)){
      if(!overlaps(b,o.box))continue;
      const c=avg(o.p),x=c[0]-p[0],z=c[1]-p[1],side=x*n[0]+z*n[1],ahead=x*v[0]+z*v[1];
      if(Math.abs(side)<30&&Math.abs(ahead)<65)sides[side>0?1:0]++;
      if(ahead>0&&ahead<60&&Math.abs(side)<22)front++;
    }
    if(!sides[0]||!sides[1])continue;
    const s=Math.min(sides[0],sides[1])*3+Math.min(12,sides[0]+sides[1])+r.half*3+Math.min(7,r.length*.11)-d*.005;
    if(s>score){
      score=s;showcase=[p[0],p[1],Math.atan2(-r.dx,-r.dz)+(front===0?Math.PI:0)];
    }
  }
  return {terrain:terrainModel,groups,models:groups,markers:[marker('#7ce5eb','A'),marker('#ffcf66','B')],showcase,
    source:map.source||'OpenStreetMap',stats:{triangles,groups:groups.length,buildings:buildingCount,skippedBuildings,clippedBuildings,lamps,palms,trees,wallCount,landmarkStructures}};
}
