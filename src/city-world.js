// ZANQA RUSH — detailed city between real points. All geometry is built
// from the same road capsules used by City.prepare/City.step. Building
// footprints, coast and mapped parks are OSM; elevations, wall heights,
// materials, lighting furniture and facade patterns are original estimates.
function makeCityWorld(network, upload) {
  if(!network?.roads?.length)throw new Error('Réseau urbain indisponible');
  const map=network.data||{}, [left,top,right,bottom]=map.bounds||network.bounds;
  const tileSizes=[150,100,65], tiles=new Map(), cell=64;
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
  // Additive detail strata: silhouette and road geometry remain at level 0.
  // Medium facade openings persist further than small trims/furniture.
  const group=(p,level=0)=>{
    level=Number(level);
    const size=tileSizes[level],key=Math.floor(p[0]/size)+':'+Math.floor(p[1]/size)+':'+level;
    if(!tiles.has(key))tiles.set(key,{mesh:new CityMesh(),level});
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
    const {a,b}=e, half=Math.max(.6,Number(e.half)||2.2),pavedHalf=clamp(Number(e.pavedHalf)||half,.6,half),dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
    if(length<.04)continue;
    const count=Math.max(1,Math.ceil(length/55)),kind=Number(e.kind)||0;
    const at=t=>[a[0]+dx*t,a[1]+dz*t];
    for(let k=0;k<count;k++){
      const p=at(k/count),q=at((k+1)/count);
      const surface=e.surface||((kind===0)?'dirt':'asphalt');
      const r={a:p,b:q,dx:q[0]-p[0],dz:q[1]-p[1],length:length/count,kind,half,pavedHalf,surface,index,i:k===0?e.i:-1,j:k===count-1?e.j:-1};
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
      const min=Math.max(.3,r.half+.012)**2;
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
        if(!contains(r.a,p)&&!contains(r.b,p)&&!p.some((a,i)=>segDist(a,p[(i+1)%p.length],r.a,r.b)<(r.half+.012)**2))continue;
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
  // The render consumes the same effective road envelopes as City.prepare.
  // The paved lane, forgiving flush shoulder and raised pedestrian sidewalk
  // are separate surfaces; the shoulder ends precisely at the collision
  // capsule width. No decorative fence, prop or curb may enter that envelope.
  const material={asphalt:[1,'#454950'],paving:[96,'#8e8a7e'],gravel:[97,'#948b7b'],dirt:[98,'#927d69'],sand:[99,'#b6a083'],concrete:[100,'#999b98']};
  const roadMaterial=r=>material[r.surface]||material.asphalt;
  const shoulderColors=['#9e917e','#857e72','#7e7b73'], asphaltY=[.003,.009,.009];
  const shoulderY=-.005, joins=new Map();
  function join(p,r,q){
    const key=p[0].toFixed(4)+','+p[1].toFixed(4);
    const old=joins.get(key), entry={q,half:r.half,pavedHalf:r.pavedHalf};
    if(!old)joins.set(key,{p,half:r.half,pavedHalf:r.pavedHalf,kind:r.kind,surface:r.surface,dirs:[entry]});
    else {
      old.dirs.push(entry);
      if(r.half>old.half||r.half===old.half&&r.kind>old.kind){old.kind=r.kind;old.surface=r.surface;}
      old.half=Math.max(old.half,r.half);old.pavedHalf=Math.max(old.pavedHalf,r.pavedHalf);
    }
  }
  const ribbon=(m,a,b,c,d,color,kind,y0,y1=y0)=>{
    m.kind=kind;m.quad([a[0],y0,a[1]],[b[0],y1,b[1]],[c[0],y1,c[1]],[d[0],y0,d[1]],color);
  };
  // Permit paint alongside collinear consecutive GIS segments. Near a real
  // crossing or a separate parallel road it still stops before the mouth.
  function clearPaint(p,r,radius){
    const parent=network.roads[r.index];
    for(const q of query(grid,pointBox(p,radius))){
      if(q.index===r.index||projection(p,q.a,q.b).d>=(q.half+radius)**2)continue;
      const e=network.roads[q.index],shared=parent.i===e.i||parent.i===e.j?parent.i:parent.j===e.i||parent.j===e.j?parent.j:-1;
      if(shared>=0&&network.links?.[shared]?.length===2&&Math.abs((r.dx*q.dx+r.dz*q.dz)/(r.length*q.length))>.88)continue;
      return false;
    }
    return true;
  }
  const edgeProps=[], markersColor='#e8e3d6';
  let shoulderTriangles=0, crosswalks=0, roadMarkings=0;
  for(const r of roadSegments){
    const {a,b,length:L,half:w,pavedHalf:wp,kind,index}=r, nx=-r.dz/L,nz=r.dx/L;
    const p=(s,t=0)=>[a[0]+r.dx*s/L+nx*t,a[1]+r.dz*s/L+nz*t];
    const m=group(p(L*.5)), y=asphaltY[kind]??.009;
    if(w-wp>.015){
      // One underlay rather than two disjoint shoulders. Hiding its centre
      // beneath the pavement saves vertices and eliminates cracks at joins.
      ribbon(m,p(0,-w),p(0,w),p(L,w),p(L,-w),shoulderColors[kind]||shoulderColors[1],24,shoulderY);
      shoulderTriangles+=2;
    }
    const [surfaceID,surfaceColor]=roadMaterial(r),paintable=surfaceID===1||surfaceID===100;
    ribbon(m,p(0,-wp),p(0,wp),p(L,wp),p(L,-wp),surfaceColor,surfaceID,y);
    join(a,r,b);join(b,r,a);

    const urban=kind>0&&inhabited(p(L*.5),Math.min(32,L*.37+16));
    const sidewalk=urban&&w>=2.2, sw=kind===2?1.72:1.20, curb=.14;
    if(sidewalk){
      const parts=Math.max(1,Math.ceil(L/3.1));
      for(const side of [-1,1]){
        let start=-1,walk=0;
        const flush=s=>{
          if(start<0||s-start<.10)return;
          const e=side*w,c=(w+.15)*side,o=(w+walk+.15)*side;
          ribbon(m,p(start,e),p(start,c),p(s,c),p(s,e),'#a29785',27,shoulderY,curb);
          if(walk>.06){
            ribbon(m,p(start,c),p(start,o),p(s,o),p(s,c),'#bfb6a5',26,curb);
            ribbon(m,p(start,o),p(start,o),p(s,o),p(s,o),'#8b8272',27,curb,groundY);
          }
        };
        for(let k=0;k<parts;k++){
          const s=k*L/parts,e=(k+1)*L/parts,samples=[s+.028,(s+e)*.5,Math.max(s+.028,e-.028)];
          const okay=samples.every(t=>clearRoad(p(t,(w+.20)*side),.09,index)&&!blocked(p(t,(w+.22)*side),.15));
          // In tight mapped streets the walk narrows rather than passing
          // through a real building facade. Junction mouths stay open.
          const width=okay?[sw,.72].find(v=>samples.every(t=>clearRoad(p(t,(w+v+.17)*side),.16,index)&&!blocked(p(t,(w+v+.15)*side),.17)))||0:0;
          if(okay&&(start<0||walk!==width)){
            if(start>=0)flush(s);
            start=s;walk=width;
          }else if(!okay&&start>=0){flush(s);start=-1;}
        }
        if(start>=0)flush(L);
      }
    }
    if(paintable&&kind>0&&wp>=3.3&&L>4.0&&(urban||kind===2)){
      const pad=node=>node>=0&&(network.links?.[node]?.length||0)>=3?Math.max(4.2,wp*.84):.14;
      const lo=pad(r.i),hi=L-pad(r.j);
      // Segments belonging to the same boulevard share metric paint spacing.
      // Four lanes are marked only when their width supports 2.8 m lanes.
      // Narrow paths are unmarked, so the game does not invent race corridors.
      const offsets=[0];
      if(kind===2&&wp>=5.6)offsets.push(-wp*.5,wp*.5);
      const phase=((a[0]*r.dx+a[1]*r.dz)/L%12+12)%12;
      for(const o of offsets)for(let at=lo-phase;at<hi;at+=12){
        const t=Math.max(lo,at),u=Math.min(hi,at+3.8);if(u-t<.55)continue;
        if(![t,u,(t+u)*.5].every(z=>clearPaint(p(z,o),r,.18)))continue;
        const paintWidth=o===0?.067:.050;
        ribbon(m,p(t,o-paintWidth),p(t,o+paintWidth),p(u,o+paintWidth),p(u,o-paintWidth),markersColor,25,y+.011);
        roadMarkings+=2;
      }
      if(kind===2&&wp>=4.5&&hi-lo>1.2)for(const side of [-1,1]){
        const x=(wp-.21)*side;
        for(let s=lo;s<hi;s+=17){
          const u=Math.min(hi,s+17);
          if(u-s<.45||![s,u,(s+u)*.5].every(t=>clearPaint(p(t,x),r,.10)))continue;
          ribbon(m,p(s,x-.041),p(s,x+.041),p(u,x+.041),p(u,x-.041),markersColor,25,y+.012);
          roadMarkings+=2;
        }
      }
      // Selected city avenues have zebra crossings painted behind the
      // intersection, rather than barriers. Their location is decorative
      // and does not claim the corresponding OSM crossing tag.
      if(urban&&kind===2&&L>Math.max(16,wp*2.5))for(const end of [0,1]){
        const node=end?r.j:r.i;
        if(node<0||(network.links?.[node]?.length||0)<3||(hashNumber(node+':' + index)%7)>1)continue;
        const inset=Math.max(wp*.95+1.4,6.4),s0=end?L-inset-2.7:inset,s1=s0+2.7;
        if(s0<.35||s1>L-.35||![s0,s1].every(t=>clearPaint(p(t,0),r,.26)))continue;
        for(let q=-wp+.27;q<wp-.46;q+=.73){
          const n=q+.37;if(![q,n].every(v=>clearPaint(p((s0+s1)*.5,v),r,.12)))continue;
          ribbon(m,p(s0,q),p(s0,n),p(s1,n),p(s1,q),'#e5e0d4',25,y+.013);
          roadMarkings+=2;
        }
        crosswalks++;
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
  for(const {p,half:w,pavedHalf:wp,kind,surface,dirs} of joins.values()){
    const m=group(p),y=asphaltY[kind]??.009,[materialID,color]=roadMaterial({surface});
    // Triangulate only the part of the endpoint disk not already covered
    // by incident road rectangles. Each rectangle covers a computable
    // interval on the circumference, including short segments. This is
    // equivalent to the union of road capsules, while avoiding thousands
    // of redundant full discs at junctions and doubled shoulder surfaces.
    const cap=(radius,h,col,k,widthKey)=>{
      const tau=2*Math.PI,intervals=[];
      function interval(a,b){
        if(b-a<=1e-8)return;
        const start=(a%tau+tau)%tau,end=start+b-a;
        intervals.push([start,Math.min(tau,end)]);
        if(end>tau)intervals.push([0,end-tau]);
      }
      for(const dir of dirs){
        const l=Math.hypot(dir.q[0]-p[0],dir.q[1]-p[1]),angle=Math.atan2(dir.q[1]-p[1],dir.q[0]-p[0]);
        const near=Math.acos(Math.min(1,l/radius)),far=Math.asin(Math.min(1,dir[widthKey]/radius));
        if(near<=far){interval(angle-far,angle-near);interval(angle+near,angle+far);}
      }
      intervals.sort((a,b)=>a[0]-b[0]);
      let start=0,count=0;
      m.kind=k;
      // 0.10 m maximum sag at the collision edge; the vehicle footprint
      // has its own clearance and the ground remains flush below this rim.
      const maxStep=2*Math.acos(Math.max(-1,1-.10/radius));
      const wedge=(a,b)=>{
        if(b-a<.004)return;
        const n=Math.max(1,Math.ceil((b-a)/maxStep));
        for(let i=0;i<n;i++){
          const t=a+i*(b-a)/n,u=a+(i+1)*(b-a)/n;
          m.tri([p[0],h,p[1]],[p[0]+Math.cos(u)*radius,h,p[1]+Math.sin(u)*radius],[p[0]+Math.cos(t)*radius,h,p[1]+Math.sin(t)*radius],col);
        }
        count+=n;
      };
      for(const [a,b] of intervals){
        if(a>start)wedge(start,a);
        start=Math.max(start,b);
      }
      if(start<tau)wedge(start,tau);
      return count;
    };
    if(w-wp>.015)shoulderTriangles+=cap(w,shoulderY+.0004,shoulderColors[kind]||shoulderColors[1],24,'half');
    cap(wp,y+.0008,color,materialID,'pavedHalf');
  }
  // Original locally inspired palette: predominantly coastal whitewashed
  // plaster, warm adobe and stone, with varied blue/green painted trims.
  const pastel=['#eee8dc','#f0eee5','#f1eadb','#e5e7df','#e7d8bd','#e7bf96','#f0e9d1','#eae9d9','#d3dddd','#dfb6a1','#d8dfd2','#ecd7c2','#ebcaaa','#d5a38b'],
    plinths=['#a8a698','#b4b1a7','#b5a38c','#9a9d98','#bea68b','#c3a694'],
    roofs=['#c2b5a2','#ad9e8a','#cbbdaf','#b7b5af','#b7aa98','#d4c8b8'],
    glazing=['#2d4857','#34484f','#45616a','#344f60','#3c5656'],
    frame=['#e9e6dd','#bbb7ab','#a4a29a','#b49e86','#b8b9ae'],
    shutters=['#355e77','#3e6c68','#4b777c','#506d77','#826459','#5d6544'],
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
  const facadeBudgets=new Map();
  // Keep the original coarse per-block geometry ceiling even though medium
  // and fine draw chunks are smaller, otherwise dense streets inflate RAM.

  for(const {building,p,area,b} of footprints){
    const center=avg(p),m=group(center),dm=group(center,1),close=group(center,2),rand=random(building.id),H=wallSize(building,area,rand),
      levels=parseFloat(building.levels??building['building:levels']),
      floors=Math.min(10,Math.max(1,Number.isFinite(levels)&&levels>0?Math.floor(levels):Math.round(H/2.85))),
      wall=pastel[Math.floor(rand()*pastel.length)],roof=roofs[Math.floor(rand()*roofs.length)],
      glass=glazing[Math.floor(rand()*glazing.length)],trim=frame[Math.floor(rand()*frame.length)],accent=shutters[Math.floor(rand()*shutters.length)],
      storefront=doors[Math.floor(rand()*doors.length)],awning=awnings[Math.floor(rand()*awnings.length)],plinth=plinths[Math.floor(rand()*plinths.length)];
    m.kind=21;polygon(m,p,H,roof);
    const near=nearest(center,32+Math.max(b[2]-b[0],b[3]-b[1])*.5);
    const budgetKey=Math.floor(center[0]/150)+':'+Math.floor(center[1]/150);
    const initialTriangles=(dm.data.length+close.data.length)/30;
    let detailBudget=Math.min(2700-(facadeBudgets.get(budgetKey)||0),near.road?.kind===2?142:96);
    const commercial=area>55&&H>5.2&&(building.type==='commercial'||building.type==='retail'||near.road?.kind===2&&rand()<.39);
    const apartment=H>5.1&&rand()<.63,industrial=['industrial','warehouse','garage','shed'].includes(building.type)||area>850&&!commercial;
    const facadeEdges=[];
    for(let i=0;i<p.length;i++){
      const a=p[i],c=p[(i+1)%p.length],d=[c[0]-a[0],c[1]-a[1]],l=Math.hypot(...d);if(l<.1)continue;
      const nx=-d[1]/l,nz=d[0]/l, f=(s,y,o=0)=>[a[0]+d[0]*s/l+nx*o,y,a[1]+d[1]*s/l+nz*o];
      m.kind=21;m.quad(f(0,groundY),f(l,groundY),f(l,H),f(0,H),wall);
      // Continuous terraced roof silhouette, with a turned-in coping so
      // the parapet looks like an enclosure rather than an extra flat floor.
      if(area>34&&H>4.4){
        const coping=.22+(hashNumber(building.id)%3)*.04;
        m.quad(f(0,H),f(l,H),f(l,H+coping),f(0,H+coping),wall);
        if(i%2===0)m.quad(f(0,H+coping),f(l,H+coping),f(l,H+coping,-.13),f(0,H+coping,-.13),trim);
      }
      if(l<2.2||!near.road||detailBudget<=8)continue;
      const mid=f(l*.5,0),out=nearest([mid[0]+nx*2.4,mid[2]+nz*2.4],42),inside=nearest([mid[0]-nx*3,mid[2]-nz*3],42);
      if(out.edge>20||out.edge>inside.edge+4.0)continue;
      // Spend the fixed per-building LOD budget on the most exposed road
      // fronts, not whichever edge the OSM polygon happened to begin with.
      const score=Math.min(20,l)*.42-out.edge+(out.road?.kind===2?4:0);
      // Exact minimum clearance of the entire wall, not only its midpoint.
      // A clipped polygon may sit centimetres from the drivable shoulder.
      // Keep every moulding/awning outside that shoulder even at corners.
      let protrude=.88;
      const frontBox=box([a,c],.90);
      for(const road of query(grid,frontBox)){
        if(overlaps(frontBox,road.box))protrude=Math.min(protrude,Math.sqrt(segDist(a,c,road.a,road.b))-road.half-.006);
      }
      if(protrude<.014)continue;
      const scale=Math.min(1,protrude/.075);
      const detailPoint=(s,y,o=0)=>f(s,y,o<=.075?o*scale:Math.min(o,protrude));
      facadeEdges.push({f:detailPoint,l,i,out,score,protrude});
    }
    facadeEdges.sort((a,b)=>b.score-a.score);
    for(const {f,l,i,out,protrude} of facadeEdges){
      if(detailBudget<8)break;
      const face=(x0,x1,y0,y1,col,k=21,o=.018,fine=false)=>{
        if(x1-x0<.05||y1-y0<.05||detailBudget<2)return;
        const dst=fine?close:dm;
        dst.kind=k;dst.quad(f(x0,y0,o),f(x1,y0,o),f(x1,y1,o),f(x0,y1,o),col);detailBudget-=2;
      };
      face(0,l,0,industrial?.62:.52,plinth,29,.015);
      if(detailBudget>18&&commercial){
        face(.06,l-.06,Math.min(2.75,H-.6),Math.min(3.12,H-.4),accent,21,.027);
      }
      // A continuous raised cornice and plinth stop surfaces reading like cubes.
      face(0,l,H-.18,H+.03,trim,21,.025);
      const bays=Math.min(6,Math.max(1,Math.round(l/(industrial?6.0:3.65)))),step=l/bays,floor=H/floors;
      const faceBudget=Math.max(16,Math.floor(Math.min(detailBudget,out.road?.kind===2?82:52)));
      const faceEnd=detailBudget-faceBudget;
      for(let j=0;j<floors;j++){
        const y0=j*floor;
        if(j>=5||detailBudget<=Math.max(6,faceEnd))break;
        if(j>0)face(.05,l-.05,y0-.06,y0+.10,trim,21,.027);
        for(let k=0;k<bays;k++){
          if(detailBudget<Math.max(6,faceEnd))break;
          const x=(k+.5)*step, ww=Math.min(1.55,step*.54), door=j===0&&(k===0||commercial&&k%2===0||industrial&&k%2===0);
          if(door){
            const dw=commercial?Math.min(2.5,step*.84):industrial?Math.min(3.10,step*.83):Math.min(1.18,step*.70),h=Math.min(floor-.24,commercial||industrial?2.82:2.43);
            face(x-dw*.5-.14,x+dw*.5+.14,0,h+.14,trim,21,.026);
            face(x-dw*.5-.021,x+dw*.5+.021,.02,h+.025,'#454845',21,.036);
            face(x-dw*.5+.025,x+dw*.5-.025,.055,h-.038,commercial?glass:storefront,commercial?22:industrial?23:21,.046);
            if(commercial){
              face(x-.026,x+.026,.06,h,trim,21,.049);
              const sw=dw*.49;
              face(x-sw,x+sw,h+.065,h+.37,awning,21,.042);
              const h0=h+.17;
              for(let l=0;l<3;l++){
                let s=x-sw*.66+l*sw*.52;
                face(s,s+sw*.25,h0,h0+.08,'#eee9d8',0,.058,true);
              }
            }
            else if(!industrial){
              face(x+dw*.31,x+dw*.36,.88,1.02,'#b7a078',0,.058,true);
              face(x-dw*.31,x+dw*.31,.22,.56,accent,21,.055,true);
            }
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
          const bot=y0+Math.min(.82,floor*.27),top=bot+Math.min(1.45,floor*.51),left=x-ww*.5,right=x+ww*.5;
          // Dark jamb and inset glass stack convey aperture depth even
          // with a low-poly wall and distant baked sunlight resolution.
          face(left-.105,right+.105,bot-.11,top+.10,trim,21,.024);
          face(left-.021,right+.021,bot-.023,top+.022,'#454d4b',21,.039);
          face(left+.025,right-.025,bot+.035,top-.034,glass,22,.049);
          if(j>0&&detailBudget>10&&out.road?.kind===2){
            face(left+.016,right-.016,top+.021,top+.086,trim,21,.063,true);
            face(left+.016,right-.016,(bot+top)*.5-.028,(bot+top)*.5+.028,trim,21,.062,true);
          }
          if(j===0||out.road?.kind===2)face(x-.032,x+.032,bot,top,trim,21,.059,true);
          if(j>0&&k%2===0){
            face(left-.09,right+.09,bot-.13,bot-.063,trim,21,.075,true);
            if(protrude>.22&&detailBudget>4){
              close.kind=21;const o=Math.min(.19,protrude*.65);
              close.quad(f(left-.075,bot-.062,.058),f(right+.075,bot-.062,.058),f(right+.075,bot-.062,o),f(left-.075,bot-.062,o),trim);
              detailBudget-=2;
            }
          }
          if(j>0&&apartment&&(k+j+i)%3===0&&detailBudget>15&&protrude>.35){
            // Moroccan apartment balconies: shallow structural slab and
            // slim-painted iron railing, not ornament invading the roadway.
            const w=Math.min(step*.44,1.22),depth=protrude*.86,by=y0+.17;
            dm.kind=21;dm.quad(f(x-w,by,0),f(x+w,by,0),f(x+w,by,depth),f(x-w,by,depth),trim);
            dm.quad(f(x-w,by-.12,depth),f(x+w,by-.12,depth),f(x+w,by,depth),f(x-w,by,depth),trim);
            face(x-w,x+w,by+.70,by+.765,accent,0,depth,true);
            for(let n=0;n<5;n++){
              const xx=x-w+n*w*.5;
              face(xx-.027,xx+.027,by,by+.74,accent,0,depth,true);
            }
            detailBudget-=4;
          }else if(j>0&&rand()<.36&&ww>.85&&detailBudget>5){
            face(left-.24,left-.055,bot,top,accent,23,.055,true);
            face(right+.055,right+.24,bot,top,accent,23,.055,true);
          }
        }
      }
    }
    if(area>85&&rand()>.70&&contains(center,p)&&detailBudget>=12){
      // Flat-roof stairwell enclosure placed only within the real footprint.
      const rw=Math.min(2.5,(b[2]-b[0])*.20),rd=Math.min(2.5,(b[3]-b[1])*.20);
      if(rw>.6&&rd>.6&&[-1,1].every(x=>[-1,1].every(z=>contains([center[0]+x*rw*.5,center[1]+z*rd*.5],p)))){
        dm.kind=21;dm.box(center[0],H+.65,center[1],rw,1.3,rd,wall);
      }
    }
    const used=(dm.data.length+close.data.length)/30-initialTriangles;
    facadeBudgets.set(budgetKey,(facadeBudgets.get(budgetKey)||0)+used);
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
    const d=group(p,2);d.place([p[0],.15,p[1]],yaw);d.kind=0;
    d.box(0,.12,0,.26,.24,.26,'#565953');
    d.tube([0,.25,0],[0,.75,0],.092,'#7e8278',5);
    d.place();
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
        const m=group(item.outer,2);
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
  let triangles=terrain.data.length/30, lodTriangles=[triangles,0,0];
  terrain.data=terrain.data.finish();
  const terrainModel=upload(terrain),groups=[];
  terrain.data=null;
  for(const {mesh,level} of tiles.values()){
    if(!mesh.data.length)continue;
    mesh.data=mesh.data.finish();
    const bounds=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
    for(let i=0;i<mesh.data.length;i+=10)for(let k=0;k<3;k++){
      const q=mesh.data[i+k];bounds[k]=Math.min(q,bounds[k]);bounds[k+3]=Math.max(q,bounds[k+3]);
    }
    triangles+=mesh.data.length/30;lodTriangles[level]+=mesh.data.length/30;
    groups.push({model:upload(mesh),bounds:[bounds[0],bounds[2],bounds[3],bounds[5]],s:0,shade:null,detail:level>0,level});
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
    source:map.source||'OpenStreetMap',stats:{triangles,lodTriangles,groups:groups.length,shoulderTriangles,crosswalks,roadMarkings,buildings:buildingCount,skippedBuildings,clippedBuildings,lamps,palms,trees,wallCount,landmarkStructures}};
}
