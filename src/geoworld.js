// ZANQA RUSH • El Jadida. Road axes, land boundary and building footprints
// come from the offline OSM extract. Facades, estimated heights, street
// furniture and race markings are original procedural art (not surveyed).
function makeGeoWorld(upload) {
  const map=Sim.map||globalThis.ElJadidaMap;
  if(!map)throw Error('El Jadida map missing');
  const {length:L,point,half:w}=Sim, tileSize=195, tiles=new Map();
  // A course turns back on itself, unlike a straight road. Spatial cells
  // avoid drawing a district merely because it shares a race-distance bin.
  function group(s,location){
    const p=location||(()=>{const q=point(s);return [q.x,q.z];})();
    const key=Math.floor(p[0]/tileSize)+','+Math.floor(p[1]/tileSize);
    if(!tiles.has(key))tiles.set(key,{s:Sim.wrap(s,L),mesh:new Mesh()});
    return tiles.get(key).mesh;
  }
  const points=[], net=new Map(), cell=48, step=L/Math.ceil(L/3);
  const cellKey=(x,z)=>x+','+z;
  function addCell(grid,x,z,index) {
    const key=cellKey(x,z);
    if(!grid.has(key))grid.set(key,[]);
    grid.get(key).push(index);
  }
  for(let i=0;i<Math.round(L/step);i++){
    const p=point(i*step), q=point((i+1)*step);
    const a=[p.x,p.z], b=[q.x,q.z], item={a,b,s:i*step};
    const index=points.push(item)-1;
    for(let x=Math.floor(Math.min(a[0],b[0])/cell);x<=Math.floor(Math.max(a[0],b[0])/cell);x++)
      for(let z=Math.floor(Math.min(a[1],b[1])/cell);z<=Math.floor(Math.max(a[1],b[1])/cell);z++)addCell(net,x,z,index);
  }
  const dist2=(a,b)=> (a[0]-b[0])**2+(a[1]-b[1])**2;
  function projection(p,a,b) {
    const dx=b[0]-a[0], dz=b[1]-a[1], t=Sim.clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz||1),0,1);
    return {t,d:(p[0]-a[0]-dx*t)**2+(p[1]-a[1]-dz*t)**2};
  }
  // Query a grid of centre-line segments, not a nearest sampled vertex.
  function nearest(p,limit=370) {
    let best={d:limit*limit,s:0};
    const ix=Math.floor(p[0]/cell), iz=Math.floor(p[1]/cell);
    for(let ring=0;ring<=Math.ceil(limit/cell);ring++){
      for(let x=ix-ring;x<=ix+ring;x++)for(let z=iz-ring;z<=iz+ring;z++){
        if(ring&&Math.abs(x-ix)!==ring&&Math.abs(z-iz)!==ring)continue;
        for(const i of net.get(cellKey(x,z))||[]){
          const {a,b,s}=points[i], hit=projection(p,a,b);
          if(hit.d<best.d)best={d:hit.d,s:s+step*hit.t};
        }
      }
      if(Math.max(0,ring-1)*cell>Math.sqrt(best.d))break;
    }
    return best;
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
    if(q.length===3)result.push([q[0],q[2],q[1]]);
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
    for(const t of triangulate(p))m.tri(v[t[0]],v[t[1]],v[t[2]],c);
  }
  const avg=p=>p.reduce((a,b)=>[a[0]+b[0]/p.length,a[1]+b[1]/p.length],[0,0]);
  const terrain=new Mesh(2), [left,top,right,bottom]=map.bounds;
  const far=2200;
  terrain.quad([left-far,-.75,top-far],[left-far,-.75,bottom+far],[right+far,-.75,bottom+far],[right+far,-.75,top-far],'#0b647a');
  terrain.kind=24;
  let land=(map.land||[]).map(p=>clean(p,.1)).filter(p=>p.length>=3);
  // Older extract versions may only supply open coastline chains; close the
  // longest mainland chain across the terrain boundary, land southward.
  if(!land.length) {
    const longest=(map.coast||[]).slice().sort((a,b)=>b.length-a.length)[0];
    if(longest?.length>2){
      let p=longest.slice();
      if(p[0][0]>p.at(-1)[0])p.reverse();
      p.push([right+far,p.at(-1)[1]],[right+far,bottom+far],[left-far,bottom+far],[left-far,p[0][1]]);
      land=[clean(p,.1)];
    }else land=[[[left-150,top-100],[right+far,top-100],[right+far,bottom+far],[left-150,bottom+far]]];
  }
  const groundY=-.21;
  for(const p of land)polygon(terrain,p,groundY,'#c3ad8c');
  const coast=map.coast||[];
  terrain.kind=29;
  // Actual water edge: low stone or sand at map boundary; no fictional port.
  for(const poly of coast)for(let i=0;i+1<poly.length;i++){
    const [ax,az]=poly[i],[bx,bz]=poly[i+1],a=[ax,groundY,az],b=[bx,groundY,bz];
    terrain.quad([ax,-.77,az],[bx,-.77,bz],b,a,'#9a927d');
  }

  const surfaceColors={beach:'#dcc4a0',forest:'#7b9560',garden:'#98a477',grass:'#9ba278',grassland:'#a5a47f',park:'#92a272',pitch:'#8e9d76',scrub:'#a6a17b'};
  const greenery=[];
  for(const area of map.surfaces||[]){
    const p=clean(area.points,.12), a=p.length>=3?Math.abs(signedArea(p)):0;
    if(a<4)continue;
    const centre=avg(p),hit=nearest(centre,370);
    if(hit.d>=370*370&&a<50000)continue;
    const m=group(hit.s,centre);
    m.kind=24;
    polygon(m,p,groundY+.014+(hashNumber(area.id)%7)*.0002,surfaceColors[area.type]||'#a3ab84');
    if(a>30&&['park','garden','forest','scrub'].includes(area.type)&&hit.d<240*240)greenery.push({p,centre,area,hit,a});
  }

  // Street width from mapped highway class and marked lane counts when present.
  // Secondary streets keep their centre-lines and intersection positions.
  const widths={motorway:8,trunk:7.2,primary:5.6,secondary:4.7,tertiary:3.8,residential:2.8,living_street:2.15,service:1.9,unclassified:2.6,pedestrian:1.8,footway:.65,cycleway:.85,path:.5,track:1.4};
  function offsetLine(p,w,i) {
    const a=p[Math.max(0,i-1)],b=p[i],c=p[Math.min(p.length-1,i+1)];
    let u=unit([-(b[1]-a[1]),0,b[0]-a[0]]),v=unit([-(c[1]-b[1]),0,c[0]-b[0]]);
    if(i===0)u=v;if(i===p.length-1)v=u;
    const n=unit(add(u,v)), ratio=1/Math.max(.52,Math.abs(n[0]*u[0]+n[2]*u[2]));
    return [b[0]+n[0]*w*ratio,b[1]+n[2]*w*ratio];
  }
  function ribbon(m,a,b,c,d,y,color) {
    m.quad([a[0],y,a[1]],[b[0],y,b[1]],[c[0],y,c[1]],[d[0],y,d[1]],color);
  }
  for(const road of map.roads||[]){
    const p=(road.points||[]).filter((a,i,p)=>!i||dist2(a,p[i-1])>.001);
    if(p.length<2)continue;
    const h=String(road.highway||'').replace('_link','');
    const foot=['footway','pedestrian','path','steps','cycleway'].includes(h);
    const hw=Math.min(11,Math.max(.55,(road.width&&Number.isFinite(+road.width)?+road.width/2:road.lanes&&+road.lanes>1?+road.lanes*1.55:widths[h]||2.5)));
    const sidewalk=!foot&&h!=='service'&&h!=='track', surround=hw+(sidewalk?.9:0);
    let prev=Array.from([-surround,-hw,hw,surround],x=>offsetLine(p,x,0));
    for(let i=1;i<p.length;i++){
      const next=Array.from([-surround,-hw,hw,surround],x=>offsetLine(p,x,i));
      // Subdivide long ways between spatial groups, keeping joins identical.
      const len=Math.sqrt(dist2(p[i-1],p[i])), segs=Math.max(1,Math.ceil(len/22));
      const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
      for(let k=0;k<segs;k++){
        const t=k/segs,u=(k+1)/segs,mid=lerp(p[i-1],p[i],(t+u)/2),hit=nearest(mid,320);
        if(hit.d>=320*320)continue;
        const m=group(hit.s,mid),a=prev.map((v,j)=>lerp(v,next[j],t)),b=prev.map((v,j)=>lerp(v,next[j],u));
        m.kind=24;
        if(sidewalk)ribbon(m,a[0],a[3],b[3],b[0],-.096,'#cec6b5');
        m.kind=24;
        ribbon(m,a[1],a[2],b[2],b[1],-.065,foot?'#9f9788':'#424548');
      }
      prev=next;
    }
  }

  // Keep all walls outside the driveable swept rectangle, including walls
  // crossing the centreline between two far-away polygon vertices.
  function crossesTrack(p) {
    const minX=Math.min(...p.map(v=>v[0]))-w-1.7,maxX=Math.max(...p.map(v=>v[0]))+w+1.7;
    const minZ=Math.min(...p.map(v=>v[1]))-w-1.7,maxZ=Math.max(...p.map(v=>v[1]))+w+1.7;
    const limit=(w+1.7)**2;
    const intersects=(a,b,c,d)=>Math.max(a[0],b[0])>=Math.min(c[0],d[0])&&Math.max(c[0],d[0])>=Math.min(a[0],b[0])&&Math.max(a[1],b[1])>=Math.min(c[1],d[1])&&Math.max(c[1],d[1])>=Math.min(a[1],b[1])&&area2(a,b,c)*area2(a,b,d)<=0&&area2(c,d,a)*area2(c,d,b)<=0;
    for(let x=Math.floor(minX/cell);x<=Math.floor(maxX/cell);x++)for(let z=Math.floor(minZ/cell);z<=Math.floor(maxZ/cell);z++)
      for(const i of net.get(cellKey(x,z))||[]){
        const {a,b}=points[i];
        if(Math.max(a[0],b[0])<minX||Math.min(a[0],b[0])>maxX||Math.max(a[1],b[1])<minZ||Math.min(a[1],b[1])>maxZ)continue;
        if(contains(a,p)||contains(b,p))return true;
        for(let j=0;j<p.length;j++){
          const c=p[j],d=p[(j+1)%p.length];
          if(projection(c,a,b).d<limit||projection(a,c,d).d<limit||projection(b,c,d).d<limit||intersects(a,b,c,d))return true;
        }
      }
    return false;
  }
  const occupied=new Map();
  function registerFootprint(p) {
    const minX=Math.floor(Math.min(...p.map(v=>v[0]))/cell), maxX=Math.floor(Math.max(...p.map(v=>v[0]))/cell);
    const minZ=Math.floor(Math.min(...p.map(v=>v[1]))/cell), maxZ=Math.floor(Math.max(...p.map(v=>v[1]))/cell);
    for(let x=minX;x<=maxX;x++)for(let z=minZ;z<=maxZ;z++)addCell(occupied,x,z,p);
  }
  function blocked(x,z) {
    const p=[x,z];
    return (occupied.get(cellKey(Math.floor(x/cell),Math.floor(z/cell)))||[]).some(v=>contains(p,v)||v.some((q,j)=>projection(p,q,v[(j+1)%v.length]).d<.7));
  }
  const walls=['#f2ebdc','#f1eee4','#ead4ad','#cbb58b','#dfbca6','#e6d8c3','#d9bdae','#c99d77','#e2e6dc','#dad7bd'];
  const roofs=['#b5aaa1','#d0c3b3','#afa89a','#9f9b90','#cfbeac'];
  const shutters=['#708188','#526a70','#43747b','#324a4e','#726452','#506757','#6c7773'];
  let buildings=0,omitted=0;
  for(const b of map.buildings||[]){
    let p=clean(b.points,.065);
    if(p.length<3||Math.abs(signedArea(p))<8)continue;
    const centre=avg(p), hit=nearest(centre,360);
    if(hit.d>=360*360)continue;
    if(crossesTrack(p)){omitted++;continue;}
    registerFootprint(p);
    buildings++;
    const m=group(hit.s,centre), rand=random(b.id), pick=a=>a[Math.min(a.length-1,Math.floor(rand()*a.length))];
    if(signedArea(p)>0)p.reverse(); // Roof and wall winding convention.
    const a=Math.abs(signedArea(p)), distance=Math.sqrt(hit.d);
    const floors=Math.max(1,Math.min(12,Number(b.levels)||Math.round((a<75?1.1:a<170?1.8:2.2)+rand()*1.8)));
    const h=Math.max(2.8,Math.min(45,Number(b.height)||floors*2.93+.4)), roof=pick(roofs), wall=pick(walls), old=String(b.building||'').includes('historic');
    const trim=rand()<.25?'#d5be9b':'#f0e6d0', dark='#283b40', shutter=pick(shutters);
    const highDetail=distance<36, midDetail=distance<72;
    const floor=h/floors;
    m.kind=21;
    polygon(m,p,h,roof);
    for(let i=0;i<p.length;i++){
      const v=p[i],q=p[(i+1)%p.length],dx=q[0]-v[0],dz=q[1]-v[1],len=Math.hypot(dx,dz);
      if(len<.05)continue;
      const nx=-dz/len,nz=dx/len;
      const coord=(s,y,o=0)=>[v[0]+dx*s+nx*o,y,v[1]+dz*s+nz*o];
      function face(x1,y1,x2,y2,offset,c,k=21){
        m.kind=k;
        m.quad(coord(x1,y1,offset),coord(x2,y1,offset),coord(x2,y2,offset),coord(x1,y2,offset),c);
      }
      face(0,groundY,1,h,0,wall,old?29:21);
      if(distance<125)face(0,h-.12,1,h+.24,.042,trim);
      if(midDetail){
        face(0,.07,1,Math.min(.65,floor*.25),.03,'#bea981',29);
        face(0,h-.32,1,h-.16,.07,trim);
        if(highDetail&&rand()<.48)for(let f=1;f<floors;f++)face(0,f*floor-.055,1,f*floor+.065,.045,trim);
      }
      if(!midDetail||len<2.1)continue;
      // Windows follow each real wall. Sparse frontage detail avoids tens of
      // thousands of tiny distant boxes and flickering sub-pixel triangles.
      const towards=nearest([(v[0]+q[0])/2+nx*4,(v[1]+q[1])/2+nz*4],130).d < nearest([(v[0]+q[0])/2-nx*4,(v[1]+q[1])/2-nz*4],130).d;
      if(!towards&&distance>16)continue;
      const retail=highDetail&&towards&&len>6&&rand()<.46;
      if(retail){
        const accents=['#1e6770','#b67946','#7d3d32','#355a66','#7d735d','#3d6f5d'],accent=pick(accents);
        const shops=Math.max(1,Math.floor(len/5.5));
        for(let j=0;j<shops;j++){
          const x=j/shops+.07/shops,X=(j+1)/shops-.07/shops;
          const t=Math.min(2.2,floor*.76),g=.12/len;
          face(x,.1,X,t+.25,.055,trim);
          face(x+g,.15,X-g,t-.03,.075,'#354347',22);
          face(x+g,t-.01,X-g,t+.24,.081,accent);
          face((x+X)/2-.035/len,.15,(x+X)/2+.035/len,t,.093,trim);
          if(j%2===0){
            // Cloth awning with alternating shaded folds; no copied storefront.
            m.kind=21;
            for(let k=0;k<7;k++){
              const a=x+(X-x)*k/7,b=x+(X-x)*(k+1)/7,c=k%2?trim:accent;
              m.quad(coord(a,t+.22,.085),coord(b,t+.22,.085),coord(b,t-.07,.68),coord(a,t-.07,.68),c);
              m.quad(coord(a,t-.07,.68),coord(b,t-.07,.68),coord(b,t-.24,.66),coord(a,t-.24,.66),c);
            }
          }else{
            face(x+g,t-.07,X-g,t+.06,.097,'#dfc095');
            for(let k=1;k<5;k++)face(x+g+k*(X-x-2*g)/5-.025/len,.15,x+g+k*(X-x-2*g)/5+.025/len,t-.08,.091,'#b2b0a0');
          }
        }
      }
      const slots=Math.max(1,Math.min(14,Math.floor(len/(highDetail?3.2:4.6))));
      const stepW=1/slots,win=Math.min(highDetail?.66:.48,stepW*.63*len)/len;
      for(let f=floors-1;f>=0;f--){
        if((!highDetail||retail)&&f===0)continue;
        const sill=f*floor+floor*.30, top=Math.min(h-.28,sill+floor*.44);
        for(let j=0;j<slots;j++){
          const x=(j+.5)*stepW;
          if(rand()<.12)continue;
          if(f===0&&j===Math.floor(slots*.5)&&len>3&&towards){
            face(x-win*1.18,.09,x+win*1.18,Math.min(2.22,floor*.81),.047,'#52473e');
            face(x-win*.82,.18,x+win*.82,Math.min(2.13,floor*.77),.055,shutter);
            continue;
          }
          if(highDetail)face(x-win-.045/len,sill-.09,x+win+.045/len,top+.073,.036,trim);
          if(highDetail)face(x-win,sill,x+win,top,.053,dark);
          m.kind=22;
          face(x-win+.055/len,sill+.06,x+win-.055/len,top-.067,.062,shutter,22);
          if(highDetail){
            face(x-.035/len,sill+.02,x+.035/len,top,.071,trim);
            face(x-win-.1/len,sill-.078,x+win+.1/len,sill-.019,.08,trim);
            if(towards&&f>0&&j%3===0&&len>5&&rand()<.55){
              // Shallow Moroccan-style masonry balcony and dark railings.
              const a=x-win-.17/len,b=x+win+.17/len,y=sill-.28;
              m.kind=21;
              m.quad(coord(a,y,.04),coord(a,y,.61),coord(b,y,.61),coord(b,y,.04),trim);
              face(a,y-.12,b,y,.61,trim);
              m.kind=0;
              face(a,y+.76,b,y+.805,.60,'#465659',0);
              for(let k=0;k<=4;k++){
                const t=a+(b-a)*k/4;
                face(t-.017/len,y,t+.017/len,y+.80,.60,'#465659',0);
              }
              for(const t of [a,b])m.quad(coord(t,y+.76,.06),coord(t+.018/len,y+.81,.06),coord(t+.018/len,y+.81,.61),coord(t,y+.76,.61),'#465659');
            }else if(towards&&rand()<.29){
              const aw=Math.min(.26/len,stepW*.12);
              face(x-win-aw,sill,x-win-.035/len,top,.078,shutter);
              face(x+win+.035/len,sill,x+win+aw,top,.078,shutter);
            }
          }
        }
      }
    }
    if(highDetail&&a>95){
      // Low roof sheds and capped service structures are artistic estimates;
      // keep entirely within the footprint, never floating over an alley.
      for(let i=0;i<2;i++){
        const x=centre[0]+(rand()-.5)*2,z=centre[1]+(rand()-.5)*2;
        if([[x-1,z-1],[x-1,z+1],[x+1,z-1],[x+1,z+1]].every(p0=>contains(p0,p))){
          m.kind=21;m.box(x,h+.55,z,1.5,1.10,1.5,wall);
          m.kind=0;m.box(x,h+1.12,z,1.68,.19,1.7,roof);
        }
      }
    }
  }

  // Actual wall alignments: municipal and historical walls share their
  // surveyed polylines. Unmapped dimensions are conservative estimates.
  for(const wall of map.walls||[]){
    const p=(wall.points||[]).filter((a,i,p)=>!i||dist2(a,p[i-1])>.001);
    const tag=wall.type||'', historic=tag==='citywalls'||tag.includes('historic');
    const h=Math.min(12,Math.max(.8,Number(wall.height)||(historic?6.2:1.65)));
    const hw=historic?1.4:.18, color=historic?'#ba9d79':'#b0a18a';
    for(let i=1;i<p.length;i++){
      const a=p[i-1],b=p[i],len=Math.sqrt(dist2(a,b)),seg=Math.max(1,Math.ceil(len/7));
      const aa=offsetLine(p,-hw,i-1),bb=offsetLine(p,hw,i-1),cc=offsetLine(p,-hw,i),dd=offsetLine(p,hw,i);
      const lerp=(p,q,t)=>[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t];
      for(let j=0;j<seg;j++){
        const t=j/seg,u=(j+1)/seg,mid=lerp(a,b,(t+u)/2),near=nearest(mid,300);
        if(near.d>=300*300||near.d<(w+hw+1.3+len/seg/2)**2)continue;
        const m=group(near.s,mid);
        const q=[lerp(aa,cc,t),lerp(bb,dd,t),lerp(bb,dd,u),lerp(aa,cc,u)];
        const bot=q.map(v=>[v[0],groundY,v[1]]),top=q.map(v=>[v[0],h,v[1]]);
        m.kind=29;m.quad(bot[0],top[0],top[3],bot[3],color);
        m.quad(bot[2],top[2],top[1],bot[1],color);
        m.kind=21;m.quad(...top,'#cfc2a9');
      }
    }
  }

  // Deterministic planted vegetation inside mapped park/garden polygons, with
  // clearances from the race lane and building footprints.
  function grove(m,x,z,h,rand) {
    m.kind=31;m.tube([x,groundY,z],[x,h*.58,z],.11+h*.011,'#886b50',6);
    m.kind=30;
    const foliage=['#42643e','#53723e','#72924b','#8d9c53'];
    for(let j=0;j<4;j++){
      const a=j*2.4,r=h*(j===0?.37:.29),cx=x+(j===0?0:Math.cos(a)*h*.19),cz=z+(j===0?0:Math.sin(a)*h*.19),y=h*(j===0?.92:.74);
      const ring=Array.from({length:8},(_,i)=>{const theta=i*Math.PI/4;return [cx+Math.cos(theta)*r*(.90+.18*rand()),y+(rand()-.5)*r*.52,cz+Math.sin(theta)*r*(.90+.18*rand())];});
      for(let i=0;i<ring.length;i++){
        const a=ring[i],b=ring[(i+1)%ring.length],c=foliage[(i+j)%4];
        m.tri([cx,y+r*.74,cz],a,b,c);
        m.tri([cx,y-r*.63,cz],b,a,foliage[(i+j+1)%3]);
      }
    }
    m.kind=0;
  }
  for(const {p,centre,area,a} of greenery){
    const randomPlant=random(area.id),n=Math.min(24,Math.ceil(a/130)),minX=Math.min(...p.map(p=>p[0])),maxX=Math.max(...p.map(p=>p[0])),minZ=Math.min(...p.map(p=>p[1])),maxZ=Math.max(...p.map(p=>p[1]));
    for(let i=0,created=0;i<n*8&&created<n;i++){
      const x=minX+(maxX-minX)*randomPlant(), z=minZ+(maxZ-minZ)*randomPlant(), hit=nearest([x,z],220);
      if(hit.d>=220*220||hit.d<(w+3.2)**2||blocked(x,z)||!contains([x,z],p))continue;
      grove(group(hit.s,[x,z]),x,z,2.9+randomPlant()*2.9,randomPlant);created++;
    }
  }

  const asphalt='#383a3e',paint='#e6e0cd',red='#aa493a',cream='#d6cbb5',iron='#425052';
  function strip(m,s,x,y,X,Y,col,kind=0,f=0,g=1) {
    const a=point(s+f*step),b=point(s+g*step);
    const v=(p,f,h)=>[p.x-p.fz*f,p.y+h,p.z+p.fx*f];
    const first=m.data.length;
    m.kind=kind;m.quad(v(a,x,y),v(a,X,Y),v(b,X,Y),v(b,x,y),col);
    if(kind===1||(kind>=25&&kind<=28)){
      const uv=(j,l,h,t)=>{const k=first+j*10;m.data[k+3]=l;m.data[k+4]=s+step*t;m.data[k+5]=h;};
      uv(0,x,y,f);uv(1,X,Y,f);uv(2,X,Y,g);uv(3,X,Y,g);uv(4,x,y,g);uv(5,x,y,f);
    }
    m.kind=0;
  }
  for(let i=0;i<points.length;i++){
    const s=i*step,m=group(s),line=(a,y,b,Y,c,k=0,f=0,g=1)=>strip(m,s,a,y,b,Y,c,k,f,g);
    line(-w,0,w,0,asphalt,1);
    for(const d of [-1,1]){
      const edge=d*w;
      // On the tight inner radius by the harbour, the outer pavement
      // would extend beyond the centre of curvature. Keep the race edge
      // on the safe swept surface; replace its bevel by a vertical curb.
      const peak=Math.max(d*Sim.curve(s),d*Sim.curve(s+step*.5),d*Sim.curve(s+step));
      if(peak>1/(w+1.46)){
        line(edge,0,edge,.53,'#bbb3a5',27);
        line(edge,.53,edge+d*.035,.53,i%6<3?'#ccc6ba':'#a6503f',27);
        line(edge-d*.33,.012,edge-d*.45,.012,paint,25);
        continue;
      }
      line(edge,0,edge,.115,'#b4ad9c',27);
      line(edge,.115,edge+d*.27,.14,i%4<2?'#ccc8be':'#bd6755',27);
      line(edge+d*.27,.14,edge+d*1.36,.14,'#bdafa0',26);
      line(edge+d*1.36,.14,edge+d*1.36,groundY,'#af9d86',27);
      line(edge-d*.33,.012,edge-d*.45,.012,paint,25);
      // Low race-control walls show exactly where wall contact in the
      // simulator begins. They never move into the original track width.
      line(edge,.12,edge+d*.13,.26,'#d0c9ba',27);
      line(edge+d*.13,.26,edge+d*.25,.57,'#bbb3a5',27);
      line(edge+d*.25,.57,edge+d*.47,.57,i%6<3?'#c9c0b0':'#a6503f',27);
      line(edge+d*.47,.57,edge+d*.47,.14,'#b0a99b',27);
      if(i%10===5)line(edge+d*.18,.33,edge+d*.25,.50,'#dfb35f',4,.14,.30);
    }
    if(i%3===0)line(-.068,.013,.068,.013,paint,25,.07,.92);
    if(s>=L-27)for(const x of [-2.35,2.35])for(const pos of [-8,-14,-20]){
      const a=L+pos+1.95,b=a+.115;
      if(a<s+step&&b>s)line(x-1.05,.019,x+1.05,.019,paint,25,Math.max(0,(a-s)/step),Math.min(1,(b-s)/step));
    }
    // Game finish-line checkers at the genuine avenue, not in the map data.
    if(i===0)for(let j=0;j<Math.ceil(2*w/.64);j++)for(let k=0;k<2;k++){
      const x=-w+j*.64, y=Math.min(w,x+.64);
      line(x,.018,y,.018,(j+k)%2?'#353d43':paint,25,k*.21,(k+1)*.21);
    }
  }
  const place=(m,s,x=0,ang=0,h=0)=>{const p=point(s,x);m.place(xyz(p,h),p.yaw+ang);return p;};
  const nearCoast=p=>coast.some(v=>v.some((a,j)=>j+1<v.length&&projection(p,a,v[j+1]).d<120*120));
  function lamp(m,s,d){
    place(m,s,d*(w+.94));
    m.kind=0;
    m.box(0,.26,0,.31,.25,.31,'#aba195');
    m.tube([0,.38,0],[0,6.2,0],.07,iron,7);
    m.tube([0,6.2,0],[-d*.9,6.75,0],.06,iron,6);
    m.box(-d*1.11,6.71,0,.79,.095,.28,iron);
    m.kind=5;m.box(-d*1.11,6.648,0,.60,.021,.17,'#fff0cc');
    m.kind=0;m.place();
  }
  function palm(m,s,d) {
    const pos=place(m,s,d*(w+2.45));
    const rand=random(Math.round(s)*7+d), h=5.9+rand()*3;
    const phase=rand()*Math.PI*2;
    m.kind=31;m.tube([0,0,0],[.21,h,0],.20,'#927450',7);
    m.kind=30;
    for(let k=0;k<12;k++){
      const theta=phase+k*Math.PI*2/12,r=2.5+rand()*.85,dx=Math.cos(theta),dz=Math.sin(theta);
      const leaf=(t,side)=>[.21+dx*r*t-dz*side,h+1.6*Math.sin(t*Math.PI)-t*t*1.48,dz*r*t+dx*side];
      const color=k%3===0?'#678640':'#476d36';
      for(let j=0;j<6;j++){
        const a=j/6,b=(j+1)/6,t=(a+b)/2,span=.49*Math.sin(t*Math.PI)**.65;
        m.tri(leaf(a,0),leaf(b,0),leaf(t,-span),color);
        m.tri(leaf(a,0),leaf(t,span),leaf(b,0),k%3?'#648743':'#86a158');
      }
    }
    m.kind=0;m.place();
  }
  for(let s=22;s<L-25;s+=29){
    const m=group(s),d=Math.floor(s/29)%2?1:-1,p=point(s,d*(w+.94));
    if(d*Sim.curve(s)<1/(w+1.8)&&!blocked(p.x,p.z))lamp(m,s,d);
    const tree=point(s+8,-d*(w+2.45));
    if(-d*Sim.curve(s+8)<1/(w+3.1)&&!blocked(tree.x,tree.z)&&nearCoast([tree.x,tree.z])&&land.some(p=>contains([tree.x,tree.z],p)))palm(m,s+8,-d);
  }
  // Benches, occasional planters and bins occupy mapped open space, never
  // the selected race lane or a real intersecting side street.
  function roadAt(p) {
    for(const street of map.roads||[]){
      const r=(Number(street.width)||4)/2+.52;
      const path=street.points;
      for(let i=0;i+1<path.length;i++){
        const a=path[i],b=path[i+1];
        if(Math.max(a[0],b[0])+r<p[0]||Math.min(a[0],b[0])-r>p[0]||Math.max(a[1],b[1])+r<p[1]||Math.min(a[1],b[1])-r>p[1])continue;
        if(projection(p,a,b).d<r*r)return true;
      }
    }
    return false;
  }
  function planter(m,s,d,x){
    place(m,s,d*x);
    m.kind=29;m.box(0,.18,0,1.15,.78,1.15,'#b9a584');
    m.kind=21;m.box(0,.575,0,1.29,.075,1.29,'#e0c9a7');
    m.kind=31;m.box(0,.614,0,.97,.01,.97,'#74614b');
    m.kind=30;
    for(let i=0;i<8;i++){
      const theta=i*2.4,h=.85+(i%3)*.11,dx=Math.cos(theta),dz=Math.sin(theta);
      const base=[0,.62,0],tip=[dx*.51,h+.42,dz*.51],bend=[dx*.23+dz*.10,h+.19,dz*.23-dx*.10];
      m.tri(base,tip,[dx*.17-dz*.13,h-.05,dz*.17+dx*.13],i%2?'#80935a':'#426c53');
      m.tri(base,bend,tip,'#97a66b');
    }
    m.kind=0;m.place();
  }
  function bench(m,s,d,x){
    place(m,s,d*x,d*Math.PI/2);
    m.kind=0;
    for(const z of [-.70,.70])m.box(0,.15,z,.34,.67,.11,'#59666a');
    for(let j=0;j<4;j++)m.box((j-1.5)*.109,.51,0,.098,.058,1.77,'#976e48');
    for(let j=0;j<3;j++)m.box(.27,.73+j*.12,0,.061,.091,1.77,'#ad8155');
    m.cyl(-.68,.20,1.35,.18,.79,'#4c6560',8);
    m.kind=0;m.place();
  }
  for(let s=38;s<L-40;s+=37){
    const d=Math.floor(s/37)%2?1:-1,x=w+2.4, p=point(s,d*x), pos=[p.x,p.z];
    if(d*Sim.curve(s)>1/(w+3.3)||blocked(...pos)||roadAt(pos)||!land.some(a=>contains(pos,a)))continue;
    if(nearest(pos,22).d<(w+1.1)**2)continue;
    const m=group(s);
    if(Math.floor(s/37)%3===0)bench(m,s,d,x);
    else planter(m,s,d,x);
  }
  // Finish gantry and race pads are the only large additions to real streets.
  {
    const m=group(0);place(m,0);
    for(const d of [-1,1]){
      m.box(d*(w+.51),2.9,0,.20,5.8,.26,iron);
      m.box(d*(w+.51),.34,0,.45,.68,.44,cream);
    }
    m.box(0,5.79,0,2*w+1.4,.28,.30,iron);
    m.box(0,6.22,0,Math.min(7,2*w-.5),.78,.26,'#213c45');
    // Original event identity hand-built from a small geometric alphabet.
    const letters={E:['111','100','110','100','111'],L:['100','100','100','100','111'],J:['011','001','001','101','111'],A:['010','101','111','101','101'],D:['110','101','101','101','110'],I:['111','010','010','010','111']};
    const text='EL JADIDA',pixel=.108;
    m.kind=4;
    for(let i=0;i<text.length;i++)for(let y=0;y<5;y++)for(let x=0;x<3;x++)if(letters[text[i]]?.[y]?.[x]==='1'){
      const a=(i*4+x-text.length*2+.5)*pixel,b=6.48-y*pixel;
      m.quad([a,b,.145],[a+pixel*.90,b,.145],[a+pixel*.90,b-pixel*.90,.145],[a,b-pixel*.90,.145],'#e8e7d5');
    }
    m.kind=0;
    for(const d of [-1,1])m.box(d*2.55,6.22,.142,.64,.075,.026,'#72d5b2');
    for(let k=-2;k<=2;k++){
      m.kind=4;m.box(k*.54,5.17,0,.28,.17,.22,'#b64437');
    }
    m.kind=0;m.place();
  }
  for(const tile of Sim.tiles||[]){
    const m=group(tile.s),span=Math.min(1.05,Math.max(.48,w-.65-Math.abs(tile.x)));
    place(m,tile.s,tile.x,0,.03);
    m.kind=5;
    for(const [r,col] of [[1,'#04dfce'],[.74,'#1a3640'],[.52,'#7affdf']]){
      const a=span*r,y=(1-r)*.018;
      m.quad([-a,y,0],[0,y,-a*1.45],[a,y,0],[0,y,a*1.45],col);
    }
    m.kind=0;m.place();
  }
  function meshBounds(m) {
    let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
    for(let i=0;i<m.data.length;i+=10){
      x0=Math.min(x0,m.data[i]);x1=Math.max(x1,m.data[i]);z0=Math.min(z0,m.data[i+2]);z1=Math.max(z1,m.data[i+2]);
    }
    return [x0,z0,x1,z1];
  }
  const terrainModel=upload(terrain);
  const groups=Array.from(tiles.values(),({s,mesh:m})=>({s,bounds:meshBounds(m),model:upload(m),shade:null}));
  return {terrain:terrainModel,groups,source:'OpenStreetMap',buildingCount:buildings,omittedBuildingCount:omitted};
}
