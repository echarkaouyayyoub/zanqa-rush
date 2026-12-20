// Street positions and the sprint clock are measured in metres and seconds.
globalThis.City = (() => {
  const cell = 96, checkpointRadius = 8;
  const key = (x,z) => `${x},${z}`;
  const bucket = (v) => Math.floor(v / cell);
  const clamp = (v, min, max) => Math.max(min, Math.min(max,v));
  const heading = (a,b) => Math.atan2(a[0]-b[0],a[1]-b[1]);

  // Surface labels follow OSM way tags, not visual appearance. Unknown ways use
  // dry asphalt as a neutral game assumption, not an observed survey.
  const SURFACES={asphalt:[1,0,.0],paving:[.83,.68,.33],gravel:[.70,.76,.67],dirt:[.62,.79,.83],sand:[.48,.9,1.22],concrete:[.95,.32,.1]};
  function surfaceKind(tag){
    tag=String(tag||'').toLowerCase();
    if(['sett','cobblestone','paving_stones','unhewn_cobblestone','brick'].includes(tag))return 'paving';
    if(['gravel','fine_gravel','pebblestone','compacted'].includes(tag))return 'gravel';
    if(['dirt','earth','ground','mud','grass','unpaved'].includes(tag))return 'dirt';
    if(tag==='sand')return 'sand';if(tag.startsWith('concrete'))return 'concrete';return 'asphalt';
  }
  const coordinateKey=p=>p[0]+','+p[1];
  function prepare(data) {
    const { nodes, edges } = data;
    const adapted=typeof data.id==='string'&&data.id.startsWith('el-jadida-city-');
    const links = nodes.map(() => []), adjacency = nodes.map(() => []), grid = new Map();
    // The graph and each original way share the same rounded coordinates.
    // Only match exact pairs so adjacent/parallel roads never share their tags.
    const coords=new Map(nodes.map((p,i)=>[coordinateKey(p),i])),tags=new Map();
    for(const w of data.roads??[])if(w.surface){
      const surface=surfaceKind(w.surface);
      for(let k=1;k<w.points.length;k++){
        const i=coords.get(coordinateKey(w.points[k-1])),j=coords.get(coordinateKey(w.points[k]));
        if(i!==undefined&&j!==undefined)tags.set(i<j?key(i,j):key(j,i),surface);
      }
    }
    let west = Infinity, north = Infinity, east = -Infinity, south = -Infinity;
    const roads = edges.filter(([i,j])=>i!==j&&Math.hypot(nodes[i][0]-nodes[j][0],nodes[i][1]-nodes[j][1])>.03).map(([i,j,sourceHalf,kind,tag],id) => {
      // Keep OSM centre lines and tags intact. Model wider competition streets,
      // with a small traversable, lower-grip verge beyond their asphalt.
      const pavedHalf=adapted?Math.max(sourceHalf,[2.9,4.75,6.25][kind]??sourceHalf):sourceHalf;
      const shoulder=adapted?([.4,.65,.75][kind]??0):0,half=pavedHalf+shoulder;
      const a = nodes[i], b = nodes[j], dx = b[0]-a[0], dz = b[1]-a[1];
      links[i].push(j); links[j].push(i);
      const road = { id,i,j,a,b,sourceHalf,pavedHalf,shoulder,half,kind,surface:tag?surfaceKind(tag):tags.get(i<j?key(i,j):key(j,i))??'asphalt',dx,dz,length2:dx*dx+dz*dz };
      adjacency[i].push(road);adjacency[j].push(road);
      const x0 = Math.min(a[0],b[0])-half, x1 = Math.max(a[0],b[0])+half;
      const z0 = Math.min(a[1],b[1])-half, z1 = Math.max(a[1],b[1])+half;
      west = Math.min(west,x0); east = Math.max(east,x1);
      north = Math.min(north,z0); south = Math.max(south,z1);
      for (let x = bucket(x0); x <= bucket(x1); x++) for (let z = bucket(z0); z <= bucket(z1); z++) {
        const tile = key(x,z);
        if (!grid.has(tile)) grid.set(tile,[]);
        grid.get(tile).push(road);
      }
      return road;
    });

    const seen = new Set(), components = [];
    for (let i = 0; i < nodes.length; i++) {
      if (seen.has(i) || links[i].length === 0) continue;
      const queue = [i];
      seen.add(i);
      for (let j = 0; j < queue.length; j++) for (const neighbor of links[queue[j]]) {
        if (seen.has(neighbor)) continue;
        seen.add(neighbor);
        queue.push(neighbor);
      }
      components.push(queue);
    }
    components.sort((a,b) => b.length-a.length);
    return { data, adapted, nodes, roads, links, adjacency, grid, routes:new Map(), points:components[0] ?? [], bounds:[west,north,east,south] };
  }

  function roadsNear(network, x,z,radius) {
    const result = new Set();
    for (let i = bucket(x-radius); i <= bucket(x+radius); i++) {
      for (let j = bucket(z-radius); j <= bucket(z+radius); j++) {
        for (const road of network.grid.get(key(i,j)) ?? []) result.add(road);
      }
    }
    return result;
  }

  function onRoad(network,x,z) {
    for (const { a,dx,dz,length2,half } of network.grid.get(key(bucket(x),bucket(z))) ?? []) {
      const ox = x-a[0], oz = z-a[1];
      const t = clamp((ox*dx+oz*dz)/length2,0,1);
      if ((ox-dx*t)**2+(oz-dz*t)**2 <= half**2) return true;
    }
    return false;
  }

  const angle = a=>Math.atan2(Math.sin(a),Math.cos(a));
  const profile=c=>Sim.models[c.model]??Sim.models.zr27;
  const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const carPos=c=>[c.cityX,c.cityZ];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
  const forward=h=>[-Math.sin(h),-Math.cos(h)];
  const right=h=>[Math.cos(h),-Math.sin(h)];
  const mix=(a,b,t)=>a+(b-a)*t;

  // Reverse Dijkstra over real shared junctions. A ranking field measures route
  // distance rather than straight-line distance across inaccessible buildings.
  // AI profiles use a small deterministic preference for different streets.
  function field(net,target,bias=0,banned=-1) {
    const cacheKey=target+':'+bias+':'+banned;
    if(net.routes.has(cacheKey))return net.routes.get(cacheKey);
    const n=net.nodes.length,d=new Float64Array(n).fill(Infinity),next=new Int32Array(n).fill(-1),heap=[];
    function push(node,cost){
      let i=heap.length;heap.push([node,cost]);
      while(i>0){let p=(i-1)>>1;if(heap[p][1]<=cost)break;heap[i]=heap[p];i=p;}heap[i]=[node,cost];
    }
    function pop(){
      const top=heap[0],tail=heap.pop();if(!heap.length)return top;
      let i=0;while(i*2+1<heap.length){let c=i*2+1;if(c+1<heap.length&&heap[c+1][1]<heap[c][1])c++;if(heap[c][1]>=tail[1])break;heap[i]=heap[c];i=c;}heap[i]=tail;return top;
    }
    push(target,0);d[target]=0;
    while(heap.length){
      const [u,at]=pop();if(at!==d[u])continue;
      for(const r of net.adjacency[u]){
        const q=r.i===u?r.j:r.i;if(r.id===banned)continue;
        // A narrow alley is traversable, but wider avenues allow higher pace.
        // Bias is applied only to the bot's decision, not to human eligibility.
        const weight=bias?1+(r.half<2.45?.65:r.half<3.2?.22:0)+.22*(.5+.5*Math.sin((r.id+1)*.817+bias*2.73)):1;
        const cost=at+Math.sqrt(r.length2)*weight;
        if(cost+1e-8<d[q]){d[q]=cost;next[q]=u;push(q,cost);}
      }
    }
    const result={d,next};if(net.routes.size>=22)net.routes.clear();net.routes.set(cacheKey,result);return result;
  }
  function nodePath(net,start,end,bias=0,banned=-1) {
    const f=field(net,end,bias,banned),ids=[start];
    for(let i=start;i!==end&&ids.length<=net.nodes.length;i=f.next[i]){
      if(f.next[i]<0)return [];
      ids.push(f.next[i]);
    }
    return ids;
  }
  function makePath(net,ids){
    if(ids.length<2)return ids.map(i=>net.nodes[i]);
    // Collapse nearly straight GIS vertices but not intersections, then use a
    // short quadratic fillet through each remaining turn. The rounded corners
    // are guidance for AI only; the player never follows these waypoints.
    const p=ids.map(i=>net.nodes[i]),clean=[p[0]];
    for(let i=1;i<p.length-1;i++){
      const a=clean.at(-1),b=p[i],c=p[i+1],ac=dist(a,c),l=dist(a,b),m=dist(b,c);
      if(l+m-ac<.045&&l+m<140)continue;
      clean.push(b);
    }
    clean.push(p.at(-1));const result=[clean[0]];
    for(let i=1;i<clean.length-1;i++){
      const a=clean[i-1],b=clean[i],c=clean[i+1],l=dist(a,b),m=dist(b,c);
      const t=Math.min(5,.43*l,.43*m),p0=[mix(b[0],a[0],t/l),mix(b[1],a[1],t/l)],p2=[mix(b[0],c[0],t/m),mix(b[1],c[1],t/m)];
      result.push(p0);
      for(let j=1;j<=6;j++){
        const u=j/6,v=1-u;
        result.push([v*v*p0[0]+2*u*v*b[0]+u*u*p2[0],v*v*p0[1]+2*u*v*b[1]+u*u*p2[1]]);
      }
    }
    result.push(clean.at(-1));return result;
  }

  // Capsule union defined by road axes and width. A moving vehicle has an
  // oriented rounded body, sampled along its length, not a single point.
  // Each support disk has to remain inside the union of the street capsules.
  function support(net,x,z,radius,paved=false){
    let best=-Infinity,nx=0,nz=0,road=null;
    for(const r of net.grid.get(key(bucket(x),bucket(z)))??[]){
      const t=clamp(((x-r.a[0])*r.dx+(z-r.a[1])*r.dz)/r.length2,0,1);
      const dx=x-r.a[0]-t*r.dx,dz=z-r.a[1]-t*r.dz,len=Math.hypot(dx,dz);
      const gap=(paved?r.pavedHalf:r.half)-radius-len;if(gap>best){best=gap;nx=len>1e-8?dx/len:0;nz=len>1e-8?dz/len:0;road=r;}
    }
    return {gap:best,nx,nz,road};
  }
  function footprint(net,c,x=c.cityX,z=c.cityZ,h=c.heading){
    const m=profile(c),r=m.width*.46,extent=m.length*.5-r,f=forward(h);
    let worst={gap:Infinity,nx:0,nz:0,offset:0};
    for(const t of [-1,-.5,0,.5,1]){
      const p=support(net,x+t*extent*f[0],z+t*extent*f[1],r+.035);
      if(p.gap<worst.gap)worst={...p,offset:t};
    }
    return worst;
  }
  const valid=(net,c,x,z,h)=>footprint(net,c,x,z,h).gap>=-.008;
  function contactLoad(net,c,m,f,r,dt) {
    // Four distinct tyres, one continuous load mixture at 60 Hz. The margin
    // remains the same physical capsule union used by the body collider.
    let shoulder=0,grip=0,roughness=0,rolling=0;
    const counts={};
    for(const axle of [-.5,.5])for(const side of [-.39,.39]){
      const p=support(net,c.cityX+axle*m.wheelbase*f[0]+side*m.width*r[0],c.cityZ+axle*m.wheelbase*f[1]+side*m.width*r[1],0,true);
      const slip=net.adapted?clamp(-p.gap/.45,0,1):0,kind=p.road?.surface??'asphalt',def=SURFACES[kind];
      shoulder+=slip*.25;grip+=def[0]*.25;roughness+=def[1]*.25;rolling+=def[2]*.25;counts[kind]=(counts[kind]??0)+1;
    }
    c.roadSurface=Object.keys(counts).reduce((a,b)=>counts[b]>counts[a]?b:a,c.roadSurface&&counts[c.roadSurface]?c.roadSurface:Object.keys(counts)[0]);
    const blend=1-Math.exp(-dt*12);
    c.roadShoulder=mix(c.roadShoulder,shoulder,blend);
    c.roadGrip=mix(c.roadGrip,grip*(1-.27*shoulder),blend);
    c.roadRoughness=mix(c.roadRoughness,Math.max(roughness,.55*shoulder),blend);c.roughness=c.roadRoughness;
    c.roadRolling=mix(c.roadRolling,rolling+.85*shoulder,blend);
  }

  function spawn(net,c,from,h,slot,allowBots){
    const f=forward(h),r=right(h),a=net.nodes[from];
    c.cityX=a[0];c.cityZ=a[1];c.heading=h;
    // Grid launches: stagger on the roadway, and never spawn inside a wall
    // or another vehicle. Try a small safe shift when A is a narrow cul-de-sac.
    if(!allowBots&&valid(net,c,a[0],a[1],h))return;
    const candidates=slot===0?[0,2,4,6,-3]:[-6*slot,6*slot,-6*slot-4,6*slot+4];
    for(const s of candidates)for(const lane of slot===0?[0,-1.05,1.05]:[slot%2?1.1:-1.1,0]){
      const x=a[0]+s*f[0]+lane*r[0],z=a[1]+s*f[1]+lane*r[1];
      if(valid(net,c,x,z,h)){c.cityX=x;c.cityZ=z;return;}
    }
    // Junctions can be too narrow for a long coupe. A valid nearby shift
    // along a connected edge is safer than abruptly popping onto a sidewalk.
    for(const j of net.links[from]){
      const b=net.nodes[j],yaw=heading(a,b),u=forward(yaw);
      for(let s=2+slot*5;s<Math.min(34,dist(a,b));s+=2){
        const x=a[0]+s*u[0],z=a[1]+s*u[1];
        if(valid(net,c,x,z,yaw)){c.cityX=x;c.cityZ=z;c.heading=yaw;return;}
      }
    }
  }
  function create(net,paint,random=Math.random,model="golf",bots=-1,fixed={}){
    if(!net?.points?.length)throw Error("Réseau urbain vide");
    const pick=list=>list[Math.min(list.length-1,Math.max(0,Math.floor(random()*list.length)))];
    if(bots<0)bots=net.points.length>=12?3:0;
    // Select usable intersections with sufficiently broad connected streets.
    // Keep the user's original deterministic fixture compatible.
    const choices=net.points.filter(p=>{
      const a=net.nodes[p],r=net.adjacency[p].filter(q=>q.sourceHalf>=3.5&&q.kind>=1);
      if(Math.hypot(...a)>=2500||r.length<2||!r.some(q=>q.length2>=360))return false;
      const dirs=r.map(q=>{const b=q.i===p?q.b:q.a,l=Math.sqrt(q.length2);return [(b[0]-a[0])/l,(b[1]-a[1])/l];});
      return dirs.some((u,i)=>dirs.some((v,j)=>i!==j&&dot(u,v)<-.77));
    });
    const open=choices.length>8?choices:net.points;
    const first=net.points.includes(fixed?.from)?fixed.from:pick(open),from=net.nodes[first];
    const distance=p=>dist(net.nodes[p],from);
    const eligible=open.filter(p=>p!==first&&distance(p)>=30);
    const near=eligible.filter(p=>distance(p)>=300&&distance(p)<=1600&&net.links[p].length>=2);
    const second=net.points.includes(fixed?.to)&&fixed.to!==first?fixed.to:pick(near.length?near:eligible.length?eligible:net.points.filter(p=>p!==first));
    const colors=Sim.colors.filter(c=>c!==paint),models=['golf','m3','mustang'];
    const players=[{id:'me',name:'Toi',color:paint,model}];
    for(let i=0;i<bots;i++)players.push({id:'b'+i,name:['Amine','Yassine','Nora'][i]??'Pilote '+(i+2),color:colors[i%colors.length],bot:true,model:models[i%3]});
    const race=Sim.create(players);race.city={from:first,to:second,passed:false};race.cityGrace=0;
    const initial=nodePath(net,first,second,0);
    let next=initial[1]??net.links[first][0];
    const h=heading(from,net.nodes[next]);
    for(const c of race.cars){
      Object.assign(c,{s:0,x:0,cityX:from[0],cityZ:from[1],heading:h,reverse:false,worldVX:0,worldVZ:0,cityPassed:false,cityRoute:[],routeIndex:1,routeStuck:0,routeRecover:0,routePrev:-1,routeLane:0,routePass:0,routeAttempts:0,routeYield:0,roadShoulder:0,roadSurface:'asphalt',roadGrip:1,roadRoughness:0,roughness:0,roadRolling:0,routeLastX:from[0],routeLastZ:from[1],cityRemaining:Infinity});
      spawn(net,c,first,h,c.slot,bots>0);
      if(c.bot)assignRoute(net,race,c,first,second,-1,true);
      c.cityRemaining=remaining(net,race,c);
    }
    // In the rare case a spawn cannot safely fit three additional cars, place
    // the extra racer farther down the same legal street, not on top of a car.
    for(let i=1;i<race.cars.length;i++){
      const c=race.cars[i],overlap=()=>race.cars.slice(0,i).some(o=>dist(carPos(c),carPos(o))<4.85);
      if(overlap()){
        const f=forward(h);let placed=false;
        for(let d=5;d<90&&!placed;d+=5)for(const dir of [-1,1]){
          const x=from[0]+d*dir*f[0],z=from[1]+d*dir*f[1];
          if(valid(net,c,x,z,h)&&race.cars.slice(0,i).every(o=>dist([x,z],carPos(o))>4.85)){c.cityX=x;c.cityZ=z;placed=true;break;}
        }
      }
    }
    return race;
  }
  function target(net,city,car){
    return net.nodes[(car?.cityPassed??city.passed)?city.from:city.to];
  }
  function remaining(net,race,c){
    if(c.finish!==null)return 0;
    const goal=c.cityPassed?race.city.from:race.city.to,f=field(net,goal),p=carPos(c);
    let best=Infinity,closest=Infinity;
    for(const r of roadsNear(net,...p,12)){
      const t=clamp(((p[0]-r.a[0])*r.dx+(p[1]-r.a[1])*r.dz)/r.length2,0,1);
      const gap=dist(p,[r.a[0]+r.dx*t,r.a[1]+r.dz*t]);
      if(gap>r.half+.8)continue;
      const l=Math.sqrt(r.length2),value=gap+Math.min(f.d[r.i]+l*t,f.d[r.j]+l*(1-t));
      if(gap<closest-.4){closest=gap;best=value;}
      else if(gap<=closest+.4)best=Math.min(best,value);
    }
    if(!Number.isFinite(best))best=dist(p,net.nodes[goal])+5000;
    return best+(c.cityPassed?0:field(net,race.city.from).d[race.city.to]);
  }
  function rank(net,race){
    return [...race.cars].sort((a,b)=>(a.finish??Infinity)-(b.finish??Infinity)||
      (a.cityRemaining??remaining(net,race,a))-(b.cityRemaining??remaining(net,race,b))||a.slot-b.slot);
  }
  function assignRoute(net,race,c,start,end,avoid=-1,align=false){
    let ids=nodePath(net,start,end,c.slot||1,avoid);
    if(ids.length<2)ids=nodePath(net,start,end,c.slot||1);
    if(align&&ids.length>=2){
      // Cars face the start street. Do not start a racer backwards merely
      // because its individual path preference weights a different street.
      const f=field(net,end,c.slot||1,avoid),origin=net.nodes[start];
      let choice=null,best=Infinity;
      for(const r of net.adjacency[start]){
        if(r.id===avoid)continue;
        const next=r.i===start?r.j:r.i;
        if(f.next[next]===start||!Number.isFinite(f.d[next]))continue;
        const bend=Math.abs(angle(heading(origin,net.nodes[next])-c.heading));
        const cost=f.d[next]+Math.sqrt(r.length2)+120*(1-Math.cos(bend));
        if(cost<best){best=cost;choice=next;}
      }
      if(choice!==null&&choice!==ids[1]){
        const continuation=nodePath(net,choice,end,c.slot||1,avoid);
        if(continuation.length&&!continuation.includes(start))ids=[start,...continuation];
      }
    }
    c.cityRoute=makePath(net,ids);c.routeIndex=1;c.routeStuck=0;c.routeRecover=0;c.routeLane=0;c.routePass=0;c.routeAttempts=0;c.routeYield=0;
    c.routePrev=ids.at(-2)??-1;
  }
  function nearestNode(net,c){
    const p=carPos(c);let node=-1,d=Infinity;
    for(const r of roadsNear(net,...p,35))for(const id of [r.i,r.j]){
      const l=dist(p,net.nodes[id]);if(l<d){d=l;node=id;}
    }
    return node;
  }
  function botInput(net,race,c,dt){
    const p=carPos(c),path=c.cityRoute,goal=c.cityPassed?race.city.from:race.city.to;
    if(!path||path.length<2){const start=nearestNode(net,c);if(start>=0)assignRoute(net,race,c,start,goal);return {brake:true};}
    let i=clamp(c.routeIndex,1,path.length-1);
    const speed=Math.hypot(c.worldVX,c.worldVZ),reach=clamp(3+speed*.15,3,7.5);
    while(i<path.length-1){
      const a=path[i-1],b=path[i],l=dist(a,b);
      const t=((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/Math.max(.01,l*l);
      if(dist(p,b)<=reach||t>1&&dist(p,b)<12)i++;else break;
    }
    c.routeIndex=i;
    const aim=path[i],look=clamp(speed*.55+2.4,3.5,16),prev=path[i-1];
    const edge=[aim[0]-prev[0],aim[1]-prev[1]],t=clamp(dot([p[0]-prev[0],p[1]-prev[1]],edge)/Math.max(.0001,dot(edge,edge)),0,1);
    const foot=[mix(prev[0],aim[0],t),mix(prev[1],aim[1],t)];
    let walked=dist(foot,aim),tgt=walked>look?[mix(foot[0],aim[0],look/walked),mix(foot[1],aim[1],look/walked)]:aim;
    for(let j=i+1;j<path.length&&walked<look;j++){
      const l=dist(path[j-1],path[j]);
      if(walked+l>=look){const t=(look-walked)/Math.max(l,.01);tgt=[mix(path[j-1][0],path[j][0],t),mix(path[j-1][1],path[j][1],t)];break;}
      walked+=l;tgt=path[j];
    }
    // Keep the racing-line target independent of road borders. A bot may
    // offset its look-ahead to pass, but only on a clear, sufficiently straight
    // corridor where its whole footprint fits. Never force the player to a lane.
    const lineA=path[i-1],lineB=path[i],lineH=heading(lineA,lineB),lineR=right(lineH);
    const sideOf=q=>dot([q[0]-lineA[0],q[1]-lineA[1]],lineR);
    const f=forward(c.heading),rr=right(c.heading);
    let leader=null,leaderAhead=Infinity;
    for(const other of race.cars) {
      if(other===c||other.finish!==null)continue;
      const d=[other.cityX-p[0],other.cityZ-p[1]],ahead=dot(d,f),side=dot(d,rr);
      if(ahead>4.5&&ahead<28&&Math.abs(side)<1.95&&Math.abs(angle(other.heading-c.heading))<.38&&
         other.v<Math.max(speed+1,21)&&ahead<leaderAhead) {leader=other;leaderAhead=ahead;}
    }
    const corridor=(lane)=>{
      const offset=[lineR[0]*lane,lineR[1]*lane],sideDelta=lane-sideOf(p);
      const start=[p[0]+lineR[0]*sideDelta,p[1]+lineR[1]*sideDelta],end=[tgt[0]+offset[0],tgt[1]+offset[1]];
      if(!valid(net,c,start[0],start[1],lineH)||!valid(net,c,end[0],end[1],lineH)||
         !valid(net,c,mix(start[0],end[0],.5),mix(start[1],end[1],.5),lineH))return false;
      for(const o of race.cars){
        if(o===c||o.finish!==null)continue;
        const rel=[o.cityX-p[0],o.cityZ-p[1]],a=dot(rel,f);
        if(a>-8&&a<Math.max(26,leaderAhead===Infinity?0:leaderAhead+7)&&Math.abs(sideOf(carPos(o))-lane)<(profile(c).width+profile(o).width)*.5+.18)return false;
      }
      return true;
    };
    c.routePass=Math.max(0,(c.routePass||0)-dt);
    let lane=c.routeLane||0;
    const straight=Math.abs(angle(lineH-c.heading))<.55&&Math.abs(angle(lineH-heading(lineA,tgt)))<.38&&!c.reverse&&!c.routeRecover&&(i<path.length-1||dist(p,aim)>35);
    if(straight&&leader&&c.routePass===0){
      const first=sideOf(carPos(leader))>=0?-2.05:2.05;
      for(const candidate of [first,-first])if(corridor(candidate)){lane=candidate;c.routePass=2.8;break;}
    }
    if(!straight||lane!==0&&!corridor(lane)){lane=0;c.routePass=0;}
    else if(lane!==0&&c.routePass===0 && !leader && corridor(0))lane=0;
    c.routeLane=lane;
    if(straight){
      const damp=clamp(dot([c.worldVX,c.worldVZ],lineR)*.55,-.9,.9),aimLane=lane-damp;
      tgt=[tgt[0]+lineR[0]*aimLane,tgt[1]+lineR[1]*aimLane];
    }
    const wanted=heading(p,tgt),error=angle(wanted-c.heading);
    // Pursuit drives gently at tight turns. The braking envelope looks at
    // the next bends and obeys the same tyre limits as manual driving.
    let targetV=Math.min(31-c.slot*1.2,profile(c).top*.75),along=dist(p,path[i]);
    for(let j=i;j<Math.min(path.length-1,i+28)&&along<65;j++){
      const a=path[j-1],b=path[j],q=path[j+1],bend=Math.abs(angle(heading(a,b)-heading(b,q)));
      const rad=Math.max(2.8,Math.min(dist(a,b),dist(b,q))/Math.max(.04,2*Math.sin(bend*.5)));
      const v=Math.sqrt(Math.max(2.5,rad)*4.4);
      targetV=Math.min(targetV,Math.sqrt(v*v+2*5.2*Math.max(0,along-3)));along+=dist(b,q);
    }
    // Anticipate the turnaround before entering B's 8 m scoring disc.
    // At the end of either leg aim for 6 m/s, using a 5 m/s² brake envelope.
    const goalDistance=dist(p,net.nodes[goal]);
    targetV=Math.min(targetV,Math.sqrt(36+10*Math.max(0,goalDistance-checkpointRadius)));
    targetV=Math.min(targetV,Math.sqrt(4.2*Math.max(2.5,dist(p,tgt))/Math.max(.1,Math.abs(Math.sin(error))*2)));
    if(c.routeRecover>0)c.routeRecover=Math.max(0,c.routeRecover-dt);
    // A real three-point turn can use reverse in a blind alley. Never teleport.
    // When target lies behind, reverse initially until an intersection opens.
    const reverseAim=Math.abs(error)>1.9&&(c.routeRecover>0||speed<4||c.reverse);
    let steer=clamp(-error*1.6,-1,1),wantReverse=reverseAim;
    if(reverseAim){const backError=angle(error+Math.PI);steer=clamp(backError*1.55,-1,1);targetV=5.2;}
    if(Math.abs(error)>1&&!reverseAim)targetV=Math.min(targetV,4.2);
    // Cars ahead have a braking distance. Cross traffic is handled by contact.
    for(const other of race.cars){
      if(other===c||other.finish!==null)continue;
      // In reverse, the obstacle envelope must look behind the chassis.
      // Otherwise two bots turning at the same junction can block forever.
      const direction=wantReverse?-1:1;
      const delta=[other.cityX-p[0],other.cityZ-p[1]],ahead=dot(delta,f)*direction,side=dot(delta,rr);
      if(ahead>0&&ahead<26&&Math.abs(side)<1.9){
        const signed=dot([other.worldVX,other.worldVZ],f)*direction;
        // Relative speed is signed: an approaching car cannot be treated as
        // a leader moving away. Brake for closing traffic and occupied space.
        if(Math.abs(angle(c.heading-other.heading))<1.3||signed<-1)targetV=Math.min(targetV,Math.max(0,signed+(ahead-5-speed*.30)*.85));
      }
    }
    c.routeStuck=speed<.6?c.routeStuck+dt:Math.max(0,c.routeStuck-dt*.5);
    // A stopped pair may need to give way rather than indefinitely braking.
    // One rival takes a short, slow retreat; others retain regular avoidance.
    c.routeYield=Math.max(0,(c.routeYield||0)-dt);
    if(c.routeStuck>2.5+c.slot*.3&&targetV<1&&!c.routeYield){
      const direction=wantReverse?1:-1;
      const clear=race.cars.every(o=>o===c||o.finish!==null||dot([o.cityX-p[0],o.cityZ-p[1]],f)*direction<0||dist(p,carPos(o))>9);
      if(clear&&valid(net,c,p[0]+f[0]*2*direction,p[1]+f[1]*2*direction,c.heading)){
        c.routeYield=2.8;c.routeYieldReverse=!wantReverse;c.routeStuck=0;
      }
    }
    if(c.routeYield>0){
      const reverse=c.routeYieldReverse;
      if(reverse)return {steer:0,brake:!c.reverse||speed<3.5,gas:false,botBrake:c.reverse&&speed>4,reverse:true};
      return {steer:0,gas:c.reverse||speed<3.5,brake:!c.reverse&&speed>4,botBrake:c.reverse&&speed>.4,reverse:false};
    }
    if(c.routeStuck>1.25&&targetV>1){
      c.routeAttempts=(c.routeAttempts||0)+1;
      if(c.routeAttempts>=3){
        const start=nearestNode(net,c);
        if(start>=0&&start!==goal)assignRoute(net,race,c,start,goal);
        c.routeAttempts=0;
      }
      c.routeRecover=1.5;c.routeStuck=0;
    }
    if(speed>6)c.routeAttempts=Math.max(0,(c.routeAttempts||0)-dt*.15);
    if(c.routeRecover>0&&!wantReverse){wantReverse=true;steer=clamp(error*1.5,-1,1);targetV=3.0;}
    // Explicit gear-neutral controls preserve manual brake/reverse semantics.
    if(wantReverse)return {steer,brake:c.reverse?speed<targetV:true,gas:false,botBrake:c.reverse&&speed>targetV+.6,reverse:true};
    if(c.reverse&&speed>.4)return {steer,gas:true,botBrake:true,reverse:false};
    return {steer,gas:speed<targetV-.28,brake:speed>targetV+.7,nitro:speed>16&&targetV>25&&Math.abs(error)<.07&&c.charge>15,reverse:false};
  }

  function damage(c,hit,offset){
    const pane=hit.end>0?0:hit.end<0?1:hit.side<0?2:3;
    const focus=1+clamp(offset*1.25,-1,1),origin=focus<.5?0:focus>1.5?2:1;
    hit.zone=pane*3+origin;const energy=hit.power**2;
    if(energy<=.03)return;
    const previous=c.dents[hit.zone];
    for(let i=0;i<3;i++){
      const zone=pane*3+i,weight=Math.max(0,1-.75*(i-focus)**2);
      c.dents[zone]+=Math.round((100-c.dents[zone])*weight*(energy-.03)/.97);
    }
    const stress=energy*(1+previous*.005)-(pane<2?.08:0),stage=stress>=.60?3:stress>=.46?2:stress>=.30?1:0;
    if(stage>c.glass[pane]){c.glass[pane]=hit.fracture=stage;c.origins[pane]=origin;hit.pane=pane;}
  }
  function hit(state,c,nx,nz,power,kind,offset=0){
    const f=forward(c.heading),r=right(c.heading),long=nx*f[0]+nz*f[1],lat=nx*r[0]+nz*r[1];
    const end=Math.abs(long)>Math.abs(lat)*.94?Math.sign(long):0,side=end===0?Math.sign(lat):Math.abs(lat)>.16?Math.sign(lat):0;
    c.hit++;c.impact={id:state.impactSeq,at:state.time,kind,power,side,end,s:c.s,x:0,cityX:c.cityX,cityZ:c.cityZ,heading:c.heading,pane:-1,fracture:0};
    damage(c,c.impact,offset);
    c.yawKick=clamp(lat*offset*power*.24,-.25,.25);
    if(power>.72)c.stun=Math.max(c.stun,.28+power*.15);
  }
  function condition(c){
    const d=c.dents,sev=n=>clamp((n-35)/65,0,1),f=sev(Math.max(...d.slice(0,3))),r=sev(Math.max(...d.slice(3,6))),l=sev(Math.max(...d.slice(6,9),d[0])),rr=sev(Math.max(...d.slice(9,12),d[2]));
    return {power:1-.32*f,grip:1-.24*Math.max(l,rr),drag:.85*r+.55*Math.max(l,rr),pull:.18*(rr-l),front:f};
  }
  function spring(c,k,t,dt,limit){
    c[k+'V']+=((t-c[k])*105-c[k+'V']*15)*dt;c[k]=clamp(c[k]+c[k+'V']*dt,-limit,limit);
  }

  function drive(net,state,c,input,dt){
    const m=profile(c),d=condition(c),steer=clamp(Number(input.steer)||0,-1,1),v0=[c.worldVX,c.worldVZ],old=[c.cityX,c.cityZ,c.heading],speed=Math.hypot(...v0);
    c.wall=Math.max(0,c.wall-dt);c.stun=Math.max(0,c.stun-dt);c.yawKick*=Math.exp(-4*dt);c.spark=Math.max(0,c.spark-dt);
    const f=forward(c.heading),r=right(c.heading),u=dot(v0,f),w=dot(v0,r);
    contactLoad(net,c,m,f,r,dt);
    const surfaceGrip=c.roadGrip;
    // Only engage reverse when nearly stopped. Accelerating while reversing
    // brakes the vehicle first, then shifts gear; no instant velocity flip.
    if(input.gas&&speed<.4)c.reverse=false;
    if(input.brake&&!input.gas&&speed<.4&&input.reverse!==false)c.reverse=true;
    c.brake=!!input.botBrake||(!c.reverse&&!!input.brake)||(c.reverse&&!!input.gas);
    c.gas=!c.brake&&!!(c.reverse?input.brake:input.gas);
    c.drift=!!input.drift&&speed>9&&!c.reverse&&Math.abs(steer)>.22&&!c.stun;
    c.boost=!!input.nitro&&speed>7&&!c.brake&&!c.reverse&&!c.stun&&c.charge>(c.boost?0:2);
    c.charge=clamp(c.charge+dt*(c.boost?-32:c.drift?18:1.3),0,100);
    // Steering wheel response softens with speed, but returns promptly to
    // centre. The bicycle rack obeys a physical lateral-acceleration budget:
    // a_y = v² tan(delta)/L. A previous minimum rack angle violated this at
    // speed and rotated the chassis much faster than tyre forces could turn.
    const response=mix(9,5,clamp(speed/48,0,1))+(Math.abs(steer)<.015?3:0);
    c.turn=mix(c.turn,steer*(c.stun?.25:1),1-Math.exp(-dt*response));
    const gripY=m.grip*d.grip*surfaceGrip*(c.drift?.62:1);
    const latBudget=gripY*.85;
    const rack=Math.min(.62,Math.atan(m.wheelbase*latBudget/Math.max(1,speed*speed)));
    c.steerAngle=clamp(mix(c.steerAngle,clamp(c.turn+d.pull*(c.reverse?0:.15),-1,1)*rack,1-Math.exp(-dt*12)),-rack,rack);
    const yaw=-u*Math.tan(c.steerAngle)/m.wheelbase;
    const yawLimit=Math.min(1.6,latBudget/Math.max(1,speed));
    let ax=c.brake?-Math.sign(u)*m.brake*d.grip:c.gas?(c.reverse?-3.4:m.accel-m.accelFalloff*speed/m.top)*d.power:c.boost?16*d.power:-Math.sign(u)*.22;
    if(c.boost)ax=Math.max(ax,15*d.power);
    const yawTarget=clamp(yaw,-yawLimit,yawLimit);
    const ay=clamp(-u*yawTarget-w*(c.drift?1.55:6.5),-32,32),limx=m.longGrip*d.grip*surfaceGrip,limy=gripY;
    const scale=1/Math.max(1,Math.hypot(ax/limx,ay/limy));ax*=scale;
    const rolling=.18+d.drag+m.drag*speed*speed+c.roadRolling;
    let vx=v0[0]+dt*(f[0]*ax+r[0]*ay*scale-(speed>.02?rolling*v0[0]/speed:0));
    let vz=v0[1]+dt*(f[1]*ax+r[1]*ay*scale-(speed>.02?rolling*v0[1]/speed:0));
    if(c.brake&&Math.sign(u)*dot([vx,vz],f)<0){const lateral=dot([vx,vz],r);vx=lateral*r[0];vz=lateral*r[1];}
    if(!c.gas&&!c.boost&&Math.hypot(vx,vz)<.095){vx=vz=0;}
    const top=(c.reverse?8.0:c.boost?m.boostTop:m.top)*(1-.21*d.front),newSpeed=Math.hypot(vx,vz),cap=Math.max(top,speed-10*dt);
    if(newSpeed>cap){vx*=cap/newSpeed;vz*=cap/newSpeed;}
    c.yawRate=clamp(mix(c.yawRate,yawTarget*scale,1-Math.exp(-dt*(c.drift?5.8:11.5))),-yawLimit,yawLimit);
    if(speed<.08)c.yawRate=0;
    let h=angle(c.heading+c.yawRate*dt),x=old[0]+vx*dt,z=old[1]+vz*dt;
    let contact=footprint(net,c,x,z,h);
    c.grind=0;
    if(contact.gap<-.008){
      // Find a legal motion on the road edge; first slide along the contact
      // tangent, then trim the orientation or movement if a corner catches.
      let nx=contact.nx,nz=contact.nz;
      if(!Number.isFinite(contact.gap)||Math.hypot(nx,nz)<.5){nx=(x-old[0])/Math.max(.001,Math.hypot(x-old[0],z-old[1]));nz=(z-old[1])/Math.max(.001,Math.hypot(x-old[0],z-old[1]));}
      const normal=Math.max(0,vx*nx+vz*nz);
      if(normal>1.2&&c.wall<=0){state.impactSeq++;hit(state,c,nx,nz,Math.min(1,normal/17),'wall',Math.abs(nx*f[0]+nz*f[1])>.75?0:contact.offset);c.wall=.52;}
      c.grind=Math.min(1,(normal+speed*.18)/11);
      vx-=nx*normal*1.10;vz-=nz*normal*1.10;
      vx*=.985;vz*=.985;
      const trialX=old[0]+vx*dt,trialZ=old[1]+vz*dt;
      // Sliding around a tight apex can require progressively smaller steps.
      let solved=false;
      for(const t of [1,.65,.35,0]){
        for(const q of [1,.5,0]){
          const qh=angle(old[2]+angle(h-old[2])*q),qx=mix(old[0],trialX,t),qz=mix(old[1],trialZ,t);
          if(valid(net,c,qx,qz,qh)){x=qx;z=qz;h=qh;solved=true;break;}
        }
        if(solved)break;
      }
      if(!solved){x=old[0];z=old[1];h=old[2];}
      vx=(x-old[0])/dt;vz=(z-old[1])/dt;
      c.yawRate=angle(h-old[2])/dt;
    }
    c.cityX=x;c.cityZ=z;c.heading=h;c.worldVX=vx;c.worldVZ=vz;c.s+=Math.hypot(x-old[0],z-old[1]);
    const ff=forward(h),rr=right(h),newU=dot([vx,vz],ff);
    c.v=Math.abs(newU);c.vx=dot([vx,vz],rr);
    const axBody=clamp(dot([vx-v0[0],vz-v0[1]],ff)/dt,-22,18),ayBody=clamp(dot([vx-v0[0],vz-v0[1]],rr)/dt,-19,19);
    c.wheelDistance+=(newU+u)*.5*(c.brake?.91:c.boost?1.045:1)*dt;
    const bump=(.009*Math.sin(c.s*1.7)+.005*Math.sin(c.s*4.12))*clamp(speed/28,0,1)*(1+c.roadRoughness*1.6);
    spring(c,'pitch',clamp(axBody*.0039,-.042,.038),dt,.045);
    spring(c,'roll',clamp(ayBody*.0034,-.042,.042),dt,.045);
    spring(c,'ride',bump-.0011*(Math.abs(axBody)+Math.abs(ayBody)),dt,.045);
    c.ride=Math.max(c.ride,Math.abs(c.pitch)*2.3+Math.abs(c.roll)*1.08-.115);
  }

  // Oriented box SAT contact, two bodies and impulse based on actual closing
  // velocity/mass. Separate by the minimum overlap, only when both street
  // footprints remain legal (no projection through a building).
  function pair(net,state,a,b){
    const pa=carPos(a),pb=carPos(b),delta=[pb[0]-pa[0],pb[1]-pa[1]],ma=profile(a),mb=profile(b);
    if(dist(pa,pb)>6.2){a.touching&=~(1<<b.slot);return;}
    const af=forward(a.heading),ar=right(a.heading),bf=forward(b.heading),br=right(b.heading);
    let depth=Infinity,n=[0,0];
    for(const axis of [af,ar,bf,br]){
      const radiusA=Math.abs(dot(af,axis))*(ma.length*.5-.08)+Math.abs(dot(ar,axis))*(ma.width*.5-.03);
      const radiusB=Math.abs(dot(bf,axis))*(mb.length*.5-.08)+Math.abs(dot(br,axis))*(mb.width*.5-.03);
      const side=dot(delta,axis),over=radiusA+radiusB-Math.abs(side);
      if(over<=0){if(over<-.18)a.touching&=~(1<<b.slot);return;}
      if(over<depth){depth=over;n=axis.map(v=>v*(side>=0?1:-1));}
    }
    const close=(a.worldVX-b.worldVX)*n[0]+(a.worldVZ-b.worldVZ)*n[1],bit=1<<b.slot;
    if(close>1.1&&!(a.touching&bit)){
      const power=Math.min(1,close/23);state.impactSeq++;
      hit(state,a,n[0],n[1],power,'car',clamp(dot(delta,ar)/ma.width,-1,1));
      hit(state,b,-n[0],-n[1],power,'car',clamp(-dot(delta,br)/mb.width,-1,1));a.touching|=bit;
    }
    if(close>0){
      const impulse=close*(1.16)/(1/ma.mass+1/mb.mass);
      a.worldVX-=impulse/ma.mass*n[0];a.worldVZ-=impulse/ma.mass*n[1];
      b.worldVX+=impulse/mb.mass*n[0];b.worldVZ+=impulse/mb.mass*n[1];
    }
    const part=mb.mass/(ma.mass+mb.mass);
    for(const [c,sign,amount] of [[a,-1,part],[b,1,1-part]]){
      const x=c.cityX+n[0]*sign*depth*amount,z=c.cityZ+n[1]*sign*depth*amount;
      if(valid(net,c,x,z,c.heading)){c.cityX=x;c.cityZ=z;}
      const f=forward(c.heading),r=right(c.heading);
      c.v=Math.abs(c.worldVX*f[0]+c.worldVZ*f[1]);c.vx=c.worldVX*r[0]+c.worldVZ*r[1];
    }
  }
  function crossing(a,b,target,r){
    const dx=b[0]-a[0],dz=b[1]-a[1],ox=a[0]-target[0],oz=a[1]-target[1],A=dx*dx+dz*dz,B=2*(dx*ox+dz*oz),C=ox*ox+oz*oz-r*r;
    if(C<=0)return 0;if(A<1e-9)return null;const disc=B*B-4*A*C;
    if(disc<0)return null;const t=(-B-Math.sqrt(disc))/(2*A);return t>=0&&t<=1?t:null;
  }
  // A geometrically close but disconnected/parallel street isn't a valid
  // checkpoint approach. Match the closest street centre line and graph cost.
  function checkpointStreet(net,p,goal){
    const f=field(net,goal);let nearest=Infinity,best=Infinity;
    for(const r of roadsNear(net,...p,checkpointRadius+3)){
      const t=clamp(((p[0]-r.a[0])*r.dx+(p[1]-r.a[1])*r.dz)/r.length2,0,1),l=Math.sqrt(r.length2);
      const offset=dist(p,[r.a[0]+r.dx*t,r.a[1]+r.dz*t]);
      if(offset>r.half||offset>nearest+.35)continue;
      const route=Math.min(f.d[r.i]+l*t,f.d[r.j]+l*(1-t));
      if(offset<nearest-.35){nearest=offset;best=route;}else{nearest=Math.min(nearest,offset);best=Math.min(best,route);}
    }
    return best<=checkpointRadius+2;
  }
  function step(net,race,input={},dt=1/60){
    if(race.phase==="finished")return;
    race.time+=dt;if(race.time<0)return;race.phase="race";
    const previous=race.cars.map(carPos);
    for(const c of race.cars)if(c.finish===null){
      const controls=c.bot?botInput(net,race,c,dt):input[c.id]??input;
      drive(net,race,c,controls,dt);
    }
    for(let i=0;i<race.cars.length;i++)for(let j=i+1;j<race.cars.length;j++)
      if(race.cars[i].finish===null&&race.cars[j].finish===null)pair(net,race,race.cars[i],race.cars[j]);
    for(let i=0;i<race.cars.length;i++){
      const c=race.cars[i];if(c.finish!==null)continue;
      const goal=target(net,race.city,c),cross=crossing(previous[i],carPos(c),goal,checkpointRadius);
      if(cross!==null&&checkpointStreet(net,[mix(previous[i][0],c.cityX,cross),mix(previous[i][1],c.cityZ,cross)],c.cityPassed?race.city.from:race.city.to)){
        if(c.cityPassed){
          c.finish=race.time-dt+dt*cross;c.v=c.vx=c.worldVX=c.worldVZ=0;c.gas=c.brake=c.boost=c.drift=false;
        }else{
          c.cityPassed=true;c.split=race.time-dt+dt*cross;
          if(c.bot){
            // Avoid the arriving street when an alternate return road exists.
            const a=race.city.to,b=c.routePrev,ban=net.adjacency[a].find(r=>r.i===b||r.j===b)?.id??-1;
            assignRoute(net,race,c,a,race.city.from,ban,true);
          }
        }
      }
      if(Math.round(race.time/dt)%12===0||cross!==null)c.cityRemaining=remaining(net,race,c);
    }
    race.city.passed=race.cars[0].cityPassed;
    if(race.cars[0].finish!==null){race.cityGrace+=dt;if(race.cityGrace>=240)race.phase="finished";}
    if(race.cars.every(c=>c.finish!==null)||race.time>900)race.phase="finished";
  }

  const point=c=>({x:c.cityX,y:0,z:c.cityZ,yaw:c.heading,fx:-Math.sin(c.heading),fz:-Math.cos(c.heading),slope:0});
  const network=globalThis.ZanqaCityData?.edges?.length?prepare(globalThis.ZanqaCityData):null;
  return {network,prepare,roadsNear,onRoad,create,target,step,point,remaining,rank,footprint,nodePath};
})();
