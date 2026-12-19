// Shared between browser practice and the authoritative LAN host. No wall clock or random inputs.
globalThis.Sim = (() => {
  const colors = ['#ff5526','#00dad0','#ffd238','#3869ff','#cf46ff','#ecf4ff'];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const wrap = (v, l) => v - Math.floor(v/l)*l;
  const mix = (a,b,t) => a + (b-a)*t;
  // A selected OSM-derived city loop uses a local metre projection. Keep
  // the original fictional circuit available to old deterministic fixtures.
  function cleanRoute(source) {
    if(!Array.isArray(source)||source.length<3||source.length>20000)return [];
    const route=[];
    for(const q of source) {
      if(!Array.isArray(q)||q.length!==3||!q.every(Number.isFinite))return [];
      if(!route.length||Math.hypot(q[0]-route.at(-1)[0],q[2]-route.at(-1)[2])>.15)route.push(q.slice());
    }
    if(route.length>2&&Math.hypot(route[0][0]-route.at(-1)[0],route[0][2]-route.at(-1)[2])<=.15)route.pop();
    // Simplify the two open halves of the loop by a bounded RDP tolerance.
    // GIS connector/lane offsets are handled at metre scale, not treated as
    // miniature sharp corners. Keep the chosen start and furthest vertex.
    if(route.length<3)return [];
    function simplify(points) {
      const keep=Array(points.length).fill(false),stack=[[0,points.length-1]];
      keep[0]=keep[points.length-1]=true;
      while(stack.length) {
        const [lo,hi]=stack.pop(),a=points[lo],c=points[hi],dx=c[0]-a[0],dz=c[2]-a[2],d2=dx*dx+dz*dz;
        let max=3.8,at=-1;
        for(let i=lo+1;i<hi;i++) {
          const b=points[i],t=clamp(((b[0]-a[0])*dx+(b[2]-a[2])*dz)/Math.max(d2,1e-9),0,1);
          const dist=Math.hypot(b[0]-a[0]-t*dx,b[2]-a[2]-t*dz);
          if(dist>max){max=dist;at=i;}
        }
        if(at>=0){keep[at]=true;stack.push([lo,at],[at,hi]);}
      }
      return points.filter((_,i)=>keep[i]);
    }
    let far=1;
    for(let i=2;i<route.length;i++)if(Math.hypot(route[i][0]-route[0][0],route[i][2]-route[0][2])>Math.hypot(route[far][0]-route[0][0],route[far][2]-route[0][2]))far=i;
    const simple=simplify(route.slice(0,far+1)).slice(0,-1).concat(simplify(route.slice(far).concat([route[0]])).slice(0,-1));
    return simple.length>=3?simple:route;
  }
  const geoKnots=cleanRoute(globalThis.ElJadidaMap?.route);
  const map=geoKnots.length?globalThis.ElJadidaMap:null;
  // Playable estimates, not official performance/trim specifications. Preserve
  // the original ZR-27 constants exactly for existing deterministic races.
  const models=Object.freeze({
    zr27:Object.freeze({name:'ZR-27',width:1.93,length:4,wheelbase:2.66,top:51,boostTop:68,accel:13,accelFalloff:7,grip:10.8,longGrip:12.4,brake:11.5,drag:.00165,mass:1450}),
    golf:Object.freeze({name:'Volkswagen Golf',width:1.799,length:4.268,wheelbase:2.637,top:54,boostTop:65,accel:6.9,accelFalloff:2.45,grip:9.6,longGrip:11.3,brake:10.3,drag:.00148,mass:1350}),
    m3:Object.freeze({name:'BMW M3',width:1.780,length:4.492,wheelbase:2.731,top:66,boostTop:76,accel:8.8,accelFalloff:3.1,grip:10.9,longGrip:12.3,brake:11.4,drag:.00152,mass:1570}),
    mustang:Object.freeze({name:'Ford Mustang',width:1.915,length:4.784,wheelbase:2.72,top:64,boostTop:75,accel:8.65,accelFalloff:3,grip:9.9,longGrip:11.8,brake:10.7,drag:.00168,mass:1710})
  });
  const profile=c=>Object.hasOwn(models,c.model)?models[c.model]:models.zr27;
  // Hand-laid original route, in metres. X increases inland, Z increases southwards.
  const knots = [
    [0,0,0],[0,0,-100],[6,0,-174],[43,2,-245],[114,5,-275],
    [190,6,-259],[285,5,-288],[381,3,-262],[404,3,-187],
    [337,4,-132],[268,6,-121],[228,9,-48],[256,10,14],
    [383,9,55],[424,5,123],[388,4,195],[295,3,216],
    [241,2,178],[173,1,185],[118,0,227],[40,0,201],[3,0,128]
  ];
  const table = [];
  let length=0;
  function prepareGeoTrack() {
    let points=[],start=0;
    for(let i=0;i<geoKnots.length;i++) {
      const a=geoKnots[wrap(i-1,geoKnots.length)],b=geoKnots[i],c=geoKnots[(i+1)%geoKnots.length];
      const il=Math.hypot(b[0]-a[0],b[2]-a[2]),ol=Math.hypot(c[0]-b[0],c[2]-b[2]);
      const ux=(b[0]-a[0])/il,uz=(b[2]-a[2])/il,vx=(c[0]-b[0])/ol,vz=(c[2]-b[2])/ol;
      const turn=Math.atan2(ux*vz-uz*vx,ux*vx+uz*vz),angle=Math.abs(turn);
      if(angle<.008) {points.push(b);continue;}
      // OSM sometimes crosses a divided street with a short perpendicular
      // connector. Approximate it as a gradual lane change, not two turns
      // with impossible radii. Match both incoming/outgoing tangents.
      if(i>0&&i<geoKnots.length-1&&angle>.8&&ol<12) {
        const next=geoKnots[(i+2)%geoKnots.length],nl=Math.hypot(next[0]-c[0],next[2]-c[2]),wx=(next[0]-c[0])/nl,wz=(next[2]-c[2])/nl;
        const turn2=Math.atan2(vx*wz-vz*wx,vx*wx+vz*wz);
        if(Math.abs(turn2)>.8&&turn*turn2<0&&Math.abs(turn+turn2)<.55) {
          const di=Math.min(il*.44,24),dout=Math.min(nl*.44,24),p0=[b[0]-ux*di,mix(b[1],a[1],di/il),b[2]-uz*di],p3=[c[0]+wx*dout,mix(c[1],next[1],dout/nl),c[2]+wz*dout];
          const control=(di+dout+ol)/3,p1=[p0[0]+ux*control,p0[1],p0[2]+uz*control],p2=[p3[0]-wx*control,p3[1],p3[2]-wz*control];
          const samples=Math.max(4,Math.ceil((di+dout+ol)/.65));
          for(let j=0;j<=samples;j++){const t=j/samples,u=1-t;points.push(p0.map((q,k)=>u*u*u*q+3*u*u*t*p1[k]+3*u*t*t*p2[k]+t*t*t*p3[k]));}
          i++;continue;
        }
      }
      // Adjacent shallow bends donate room to a large fillet without
      // overlapping it. Total cuts on one edge never exceed 94%.
      const cornerAngle=(p,q,r)=>Math.abs(Math.atan2((q[0]-p[0])*(r[2]-q[2])-(q[2]-p[2])*(r[0]-q[0]),(q[0]-p[0])*(r[0]-q[0])+(q[2]-p[2])*(r[2]-q[2])));
      const share=other=>angle>.7&&other<=.7?.62:angle<=.7&&other>.7?.32:.45;
      const a0=geoKnots[wrap(i-2,geoKnots.length)],c1=geoKnots[(i+2)%geoKnots.length];
      const tangent=Math.tan(angle/2),rLimit=4/Math.max(1e-6,1-Math.cos(angle/2));
      const d=Math.min(il*share(cornerAngle(a0,a,b)),ol*share(cornerAngle(b,c,c1)),rLimit*tangent),r=d/tangent;
      if(!Number.isFinite(r)||r<.03){points.push(b);continue;}
      const sign=Math.sign(turn),px=b[0]-ux*d,pz=b[2]-uz*d;
      const cx=px-uz*r*sign,cz=pz+ux*r*sign,rx=px-cx,rz=pz-cz;
      const y0=mix(b[1],a[1],d/il),y1=mix(b[1],c[1],d/ol);
      const n=Math.max(2,Math.ceil(angle*r/.65));
      if(i===0)start=points.length+Math.floor(n/2);
      for(let j=0;j<=n;j++) {
        const t=j/n,phi=turn*t,cs=Math.cos(phi),sn=Math.sin(phi);
        points.push([cx+cs*rx-sn*rz,mix(y0,y1,t),cz+sn*rx+cs*rz]);
      }
    }
    points=points.slice(start).concat(points.slice(0,start));
    let previous;
    for(const p of points.concat([points[0]])) {
      if(previous) {
        const d=Math.hypot(...p.map((v,j)=>v-previous[j]));
        if(d<1e-8)continue;
        length+=d;
      }
      table.push({p,at:length});
      previous=p;
    }
  }
  function prepareTrack() {
    if(map){prepareGeoTrack();return;}
    let previous;
    const get=i=>knots[wrap(i,knots.length)];
    for(let n=0;n<=knots.length*64;n++) {
      const i=n>>6,t=(n%64)/64;
      const p=[0,1,2].map(k=>{
        const a=get(i-1)[k],b=get(i)[k],c=get(i+1)[k],d=get(i+2)[k];
        return b+0.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*b-3*c+d-a)));
      });
      if(previous) length+=Math.hypot(...p.map((v,j)=>v-previous[j]));
      table.push({p,at:length});
      previous=p;
    }
  }
  prepareTrack();
  function center(s) {
    s=wrap(s,length);
    let a=0,b=table.length-1;
    while(b-a>1) {
      const mid=(b+a)>>1;
      if (table[mid].at<=s) a=mid;
      else b=mid;
    }
    const lo=table[a],hi=table[b],t=(s-lo.at)/(hi.at-lo.at);
    return lo.p.map((v,i)=>mix(v,hi.p[i],t));
  }
  function point(s,side=0) {
    const p=center(s),a=center(s-1),b=center(s+1);
    const d=Math.hypot(b[0]-a[0],b[2]-a[2]);
    const fx=(b[0]-a[0])/d,fz=(b[2]-a[2])/d;
    return {x:p[0]-fz*side,y:p[1],z:p[2]+fx*side,fx,fz,slope:(b[1]-a[1])/d,
      yaw:Math.atan2(-fx,-fz)};
  }
  function bend(s) {
    const a=center(s-15),b=center(s),c=center(s+15);
    return ((b[0]-a[0])*(c[2]-b[2])-(b[2]-a[2])*(c[0]-b[0]))/3375;
  }
  const localCurve=s=>{
    const k=-(wrap(point(s+2).yaw-point(s-2).yaw+Math.PI,Math.PI*2)-Math.PI)/4;
    // Exact straight segments must not choose opposite tile lanes because
    // of sub-nanometre floating-point differences across runtimes.
    return Math.abs(k)<1e-8?0:k;
  };
  const curves=Array.from({length:Math.ceil(length)},(_,i)=>map?localCurve(i):bend(i));
  const curve=s=>curves[Math.floor(wrap(s,length))];
  const legacySectors = [
    [0,'La Corniche'],[0.188,'Les remparts'],[0.402,'Galerie Azur'],
    [0.594,'La médina'],[0.816,'Le port']
  ];
  const geoSectors=Array.isArray(map?.sectors)?map.sectors.filter(p=>Number.isFinite(p.fraction)&&p.fraction>=0&&p.fraction<1&&typeof p.name==='string').map(p=>[p.fraction,p.name]).sort((a,b)=>a[0]-b[0]):[];
  const sectors=map?(geoSectors.length?[...(geoSectors[0][0]>0?[[0,'El Jadida']]:[]),...geoSectors]:[[0,'El Jadida']]):legacySectors;
  const sector=s=>sectors.filter(([p])=>p<=wrap(s,length)/length).at(-1)[1];
  // Diagonal zellige tiles mark a risk/reward lane. One charge per tile and lap.
  const laps=2,half=map?clamp(Number(map.half)||5.5,4.5,7):8.6;
  const edge=c=>half-profile(c).width/2-.085;
  const tiles=[.115,.245,.32,.46,.533,.651,.777,.906].flatMap(p=>
    Array.from({length:5},(_,j)=>({s:p*length+j*8,x:(curve(p*length+14)>0?-1:1)*(map?half-2:4.9)})));
  function create(players) {
    return {time:-3,phase:'countdown',impactSeq:0,cars:players.map((p,i)=>({
      id:p.id,name:p.name,color:p.color,bot:!!p.bot,slot:i,model:Object.hasOwn(models,p.model)?p.model:"zr27",
      s:-8-6*Math.floor(i/2),x:(i%2?1:-1)*(map?Math.min(2.35,half*.37):2.35),v:0,vx:0,turn:0,heading:0,steerAngle:0,yawRate:0,charge:42,
      gas:false,brake:false,boost:false,drift:false,wall:0,hit:0,grind:0,
      pitch:0,roll:0,ride:0,pitchV:0,rollV:0,rideV:0,wheelDistance:0,
      dents:Array(12).fill(0),glass:[0,0,0,0],origins:[1,1,1,1],
      impact:null,touching:0,yawKick:0,stun:0,tile:-1,spark:0,finish:null,lapTime:0,split:0
    }))};
  }
  function botInput(c,cars) {
    // Preview the next turn and brake before it, with a different pace per driver.
    const speed=Math.hypot(c.v,c.vx);
    const car=profile(c);
    let top=Math.min(48-c.slot*1.35,car.top-3),peak=0;
    for(let d=8;d<=85;d+=7) {
      const k=Math.abs(curve(c.s+d));
      peak=Math.max(peak,k);
      const limit=Math.sqrt((8.2-c.slot*.28)*(car.grip/10.8)*(map?.74:1)/Math.max(.0001,k));
      top=Math.min(top,Math.sqrt(limit*limit+2*5.7*Math.max(0,d-12)));
    }
    const target=(c.slot%2?1:-1)*(map?Math.min(1.9,half*.33):2.15)+(map?.28:.65)*Math.sin(c.s/80+c.slot*1.9)
      -(map?clamp(curve(c.s+Math.min(14,speed*.4+4))*6,-.8,.8):0);
    // Defensive following on the narrower city circuit. Brake for traffic
    // in the same lane rather than accelerate blindly into a slower car.
    if(map)for(const other of cars) {
      if(other===c||other.finish!==null)continue;
      const gap=wrap(other.s-c.s+length/2,length)-length/2;
      if(gap<=0||gap>36||Math.abs(other.x-c.x)>(car.width+profile(other).width)/2+.55)continue;
      const safe=(car.length+profile(other).length)/2+1.6+speed*.42;
      top=Math.min(top,Math.max(0,other.v+(gap-safe)*.8));
    }
    const correction=(target-c.x)*.44-c.vx*.18-c.heading*.6;
    return {steer:clamp(correction,-1,1),gas:speed<top-.4,brake:speed>top+1.0,
      nitro:peak<.004 && c.charge>14 && speed>30 && speed<top-4 && Math.abs(c.x-target)<2,drift:false};
  }
  function damage(c,offset) {
    // Front, rear, left, right. Sample each face left to right or nose to tail.
    const hit=c.impact,pane=hit.end>0?0:hit.end<0?1:hit.side<0?2:3;
    const focus=1+clamp(offset*1.25,-1,1),origin=focus<.5?0:focus>1.5?2:1;
    hit.zone=pane*3+origin;
    // Only closing speed loads the panel. Small taps stay elastic and successive
    // strikes can crush only the remaining depth, with falloff away from contact.
    const energy=hit.power*hit.power;
    if(energy<=.03)return;
    const previous=c.dents[hit.zone];
    for(let i=0;i<3;i++) {
      const zone=pane*3+i,weight=Math.max(0,1-.75*(i-focus)**2);
      c.dents[zone]+=Math.round((100-c.dents[zone])*weight*(energy-.03)/.97);
    }
    // A buckled frame loads nearby glass sooner. The bumpers give the end
    // panes more protection. Only a new fracture produces an event.
    const stress=energy*(1+previous*.005)-(pane<2?.08:0);
    const stage=stress>=.60?3:stress>=.46?2:stress>=.30?1:0;
    if(stage>c.glass[pane]) {
      c.glass[pane]=hit.fracture=stage;
      c.origins[pane]=origin;
      hit.pane=pane;
    }
  }
  function impact(state,c,kind,power,side,end,s,x,kick,offset) {
    c.hit++;
    c.impact={id:state.impactSeq,at:state.time,kind,power,side,end,s,x,pane:-1,fracture:0};
    damage(c,offset);
    // Positive yaw points left. Leave the brake available while the tyres regain grip.
    c.yawKick=kick*(.22+.6*power)*power;
    if(power>=.7) {
      c.stun=Math.max(c.stun,power-.5);
      c.boost=c.drift=false;
    }
  }
  function wall(state,c,dt) {
    const side=Math.sign(c.x),normal=side*c.vx;
    if(normal>1 && !c.wall && !c.grind) {
      const power=Math.min(1,normal/16);
      // Match the incoming body angle. A parallel slide catches the door,
      // turning into the wall catches the nose, countersteering can catch the tail.
      const yaw=c.heading-c.yawKick;
      const offset=clamp(-side*yaw*5,-.8,.8);
      state.impactSeq++;
      impact(state,c,'wall',power,side,0,c.s-offset*profile(c).length/2,side*half,side,offset);
      c.wall=.42;
      c.v*=1-power*(.14+.36*power);
      c.vx=-side*normal*.18;
      c.yawRate=clamp(c.yawRate+side*offset*power*1.25,-1.8,1.8);
    } else {
      // A sustained scrape costs speed continuously, without firing new impacts.
      c.grind=Math.min(1,c.v/32);
      c.v*=Math.max(0,1-.32*dt);
      c.vx=0;
    }
  }
  // Severe panel damage has mechanical consequences. Small scratches remain cosmetic.
  function condition(c) {
    const d=c.dents??Array(12).fill(0);
    const severity=depth=>clamp((depth-35)/65,0,1);
    const front=severity(Math.max(...d.slice(0,3))),rear=severity(Math.max(...d.slice(3,6)));
    const left=severity(Math.max(...d.slice(6,9),d[0])),right=severity(Math.max(...d.slice(9,12),d[2]));
    return {power:1-.32*front,grip:1-.24*Math.max(left,right),drag:.85*rear+.55*Math.max(left,right),
      pull:.18*(right-left),front,rear,left,right};
  }
  function spring(c,key,target,dt,limit) {
    const rate=key+'V';
    c[rate]+=((target-c[key])*105-c[rate]*15)*dt;
    c[key]=clamp(c[key]+c[rate]*dt,-limit,limit);
  }
  function suspension(c,before,dt) {
    if(c.finish!==null){c.pitch=c.roll=c.ride=c.pitchV=c.rollV=c.rideV=0;return;}
    const hc=Math.cos(c.heading),hs=Math.sin(c.heading);
    const frameRate=curve(c.s)*c.v/clamp(1-curve(c.s)*c.x,.74,1.26);
    const longitudinal=(c.v-before[0])/dt-frameRate*c.vx;
    const lateral=(c.vx-before[1])/dt+frameRate*c.v;
    const ax=clamp(longitudinal*hc+lateral*hs,-22,18);
    const ay=clamp(lateral*hc-longitudinal*hs,-19,19);
    const speed=(Math.max(0,before[0]*hc+before[1]*hs)+Math.max(0,c.v*hc+c.vx*hs))*.5;
    const slip=c.brake?.09:c.boost?-.045:c.drift?.12:0;
    c.wheelDistance+=speed*(1-slip)*dt;
    const bump=(.013*Math.sin(c.s*1.7)+.007*Math.sin(c.s*4.12))*clamp(c.v/28,0,1);
    spring(c,'pitch',clamp(ax*.0039,-.042,.038),dt,.045);
    spring(c,'roll',clamp(ay*.0034,-.042,.042),dt,.045);
    spring(c,'ride',bump-.0011*(Math.abs(ax)+Math.abs(ay)),dt,.045);
    // Clearance stop: maximum travel is constrained by the splitter and diffuser.
    c.ride=Math.max(c.ride,Math.abs(c.pitch)*2.3+Math.abs(c.roll)*1.08-.115);
  }
  function drive(state,c,input,dt) {
    const old=c.s,k=curve(old+3),steer=clamp(Number(input.steer)||0,-1,1);
    c.brake=!!input.brake;c.gas=!!input.gas&&!c.brake;
    c.stun=Math.max(0,c.stun-dt);
    c.yawKick*=Math.exp(-dt*4);
    if(Math.abs(c.yawKick)<.001) c.yawKick=0;
    c.turn=mix(c.turn,c.stun?steer*.25:steer,1-Math.exp(-dt*9));
    // Keep one contact latched while rubbing the same guardrail; release
    // only once the car has separated, not merely because time elapsed.
    if(Math.abs(c.x)<edge(c)-.35||c.impact?.kind!=='wall'||Math.sign(c.x)!==c.impact.side)
      c.wall=Math.max(0,c.wall-dt);
    c.spark=Math.max(0,c.spark-dt);
    c.drift=!!(!c.stun && input.drift && Math.abs(c.turn)>.27 && c.v>15);
    c.boost=!!(!c.stun && input.nitro && c.charge>(c.boost?0:2) && c.v>7 && !c.brake);
    c.charge=clamp(c.charge+dt*(c.boost?-32:c.drift?20:1.6),0,100);
    const gas=c.gas&&!c.stun,damage=condition(c),car=profile(c);
    const speed=Math.hypot(c.v,c.vx),gradient=point(old).slope;
    // The road-relative velocity is inertial. Forces act in the chassis frame;
    // the road rotates beneath the car rather than supplying lateral motion.
    const kLocal=-((wrap(point(old+2).yaw-point(old-2).yaw+Math.PI,Math.PI*2)-Math.PI)/4);
    const frameRate=kLocal*c.v/clamp(1-kLocal*c.x,map?.55:.74,map?1.45:1.26);
    const h=c.heading,hc=Math.cos(h),hs=Math.sin(h);
    const u=c.v*hc+c.vx*hs,w=-c.v*hs+c.vx*hc;
    const headingLimit=c.drift?.55:clamp(.38-speed*.004,.15,.38);
    const targetHeading=clamp((c.turn+damage.pull)*headingLimit,-.65,.65);
    const steerLimit=clamp(.48/(1+(speed/14)**1.6),.055,.48);
    const requestYaw=k*Math.max(0,c.v)/(map?clamp(1-k*c.x,.55,1.45):1)+(targetHeading-h)*3.2;
    // Bicycle kinematics plus assisted heading target; actual wheel angle
    // changes progressively, then tyres decide whether there is enough grip.
    const desiredSteer=clamp(Math.atan(car.wheelbase*requestYaw/Math.max(2.5,u)),-steerLimit,steerLimit);
    c.steerAngle=mix(c.steerAngle,desiredSteer,1-Math.exp(-dt*10.5));
    const rawYaw=clamp(Math.max(0,u)*Math.tan(c.steerAngle)/car.wheelbase,-1.8,1.8);
    const requestX=c.brake?-car.brake*damage.grip:(c.boost?22:gas?car.accel-car.accelFalloff*Math.min(speed/car.top,1):-.45)*damage.power;
    const requestY=clamp(Math.max(0,u)*rawYaw-w*(c.drift?1.6:5.2),-35,35);
    // Friction ellipse: accelerating/braking and cornering share one tyre
    // budget. Drift deliberately reduces rear lateral stability.
    const limitX=car.longGrip*damage.grip,limitY=(c.drift?6.6*car.grip/10.8:car.grip)*damage.grip;
    const use=Math.hypot(requestX/limitX,requestY/limitY);
    const scale=1/Math.max(1,use);
    let ax=requestX*scale;
    const ay=requestY*scale;
    if(!gas&&!c.boost&&u<=0)ax=0;
    const rolling=.15+damage.drag+(gas||c.boost?1.05:0)+(c.drift?.55:0);
    const drag=rolling+car.drag*speed*speed;
    const nx=ax*hc-ay*hs-(speed>.01?drag*c.v/speed:0)-9.81*gradient;
    const ny=ax*hs+ay*hc-(speed>.01?drag*c.vx/speed:0);
    const dv=c.v+nx*dt,dx=c.vx+ny*dt;
    const fc=Math.cos(frameRate*dt),fs=Math.sin(frameRate*dt);
    c.v=Math.max(0,dv*fc+dx*fs);c.vx=dx*fc-dv*fs;
    const top=(c.boost?car.boostTop:car.top)*(1-.21*damage.front);
    const nextSpeed=Math.hypot(c.v,c.vx),speedLimit=Math.max(top,speed-10*dt);
    if(nextSpeed>speedLimit){c.v*=speedLimit/nextSpeed;c.vx*=speedLimit/nextSpeed;}
    if(!gas&&!c.boost&&Math.hypot(c.v,c.vx)<.075){c.v=c.vx=0;}
    const yawTarget=rawYaw*(c.drift?mix(scale,1,.5):scale);
    c.yawRate=mix(c.yawRate,yawTarget,1-Math.exp(-dt*(c.drift?6:12)));
    // Stationary tyres can steer, but not rotate the car on the spot.
    if(speed<.075)c.yawRate=0;
    c.heading=clamp(h+(c.yawRate-frameRate)*dt,-1.05,1.05);
    const next=c.x+c.vx*dt;
    c.x=clamp(next,-edge(c),edge(c));
    const travel=dt/clamp(1-kLocal*c.x,map?.55:.74,map?1.45:1.26);
    if(next!==c.x) {
      // Split the step at the wall so sparks stay where contact actually began.
      const before=travel*clamp(1-Math.abs((next-c.x)/(c.vx*dt)),0,1);
      c.s+=c.v*before;
      if(c.s<laps*length) wall(state,c,dt);
      c.s+=c.v*(travel-before);
    } else {
      c.grind=0;
      c.s+=c.v*travel;
    }
    const lap=Math.floor(c.s/length);
    for(let i=0;i<tiles.length;i++) {
      const tile=tiles[i],s=tile.s+lap*length;
      if(old<s && s<=c.s && Math.abs(c.x-tile.x)<1.5) {
        c.tile=lap*tiles.length+i;c.charge=Math.min(100,c.charge+6);c.spark=.34;
      }
    }
    if(lap>0 && lap>Math.floor(old/length)) {
      const crossed=state.time-dt*(c.s-lap*length)/(c.s-old);
      c.lapTime=crossed-c.split;c.split=crossed;
      if(lap>=laps) {
        c.finish=crossed;c.gas=c.brake=c.boost=c.drift=false;
        c.v=c.vx=c.grind=c.yawKick=c.stun=c.wall=c.heading=c.steerAngle=c.yawRate=0;
      }
    }
  }
  function contact(state,a,b,dt,solve=false,hint=null) {
    // A lapped car occupies the same road. Slots survive a peer leaving.
    const ds=wrap(b.s-a.s+length/2,length)-length/2,dx=b.x-a.x;
    const ma=profile(a),mb=profile(b),carLength=(ma.length+mb.length)/2,carWidth=(ma.width+mb.width)/2;
    const gapS=Math.abs(ds)-carLength,gapX=Math.abs(dx)-carWidth,bit=1<<b.slot;
    if(!solve&&(gapS>.3||gapX>.3))a.touching&=~bit;
    if(gapS>=0||gapX>=0)return solve?false:null;
    const dir=dx>0?1:-1;
    if(solve) {
      // Project out interpenetration without inventing impacts/energy. Prefer
      // the first contact normal; later passes resolve stacks by minimum depth.
      const end=hint??(gapS>gapX?Math.sign(ds):0);
      if(end&&ds*end>0) {
        // The driving pass already committed tiles/splits. Never project a
        // centre across one of those markers, even a lap seam or the start.
        const room=(c,direction)=>{
          const lap=Math.floor(c.s/length);
          let lo=lap*length,hi=(lap+1)*length;
          for(const tile of tiles) {
            const at=tile.s+lap*length;
            if(at<=c.s)lo=Math.max(lo,at); else hi=Math.min(hi,at);
          }
          return Math.max(0,direction<0?c.s-lo:hi-c.s-1e-8);
        };
        const depth=-gapS+1e-9,ra=room(a,-end),rb=room(b,end);
        if(ra+rb>=depth) {
          const move=clamp(depth*.5,Math.max(0,depth-rb),ra);
          a.s-=end*move;b.s+=end*(depth-move);
          return true;
        }
        // Ignore a sub-micrometre residual rather than move sideways just
        // because two progress markers leave no floating-point clearance.
        if(depth<1e-7)return false;
      }
      // Side normals also provide an escape when progress is marker-constrained.
      // Shift the midpoint at a road edge so neither centre penetrates the wall.
      const width=carWidth+1e-9,lo=Math.max(-edge(a)+dir*width/2,-edge(b)-dir*width/2);
      const hi=Math.min(edge(a)+dir*width/2,edge(b)-dir*width/2),mid=clamp((a.x+b.x)/2,lo,hi);
      a.x=mid-dir*width/2;b.x=mid+dir*width/2;
      return true;
    }
    // Use incoming trajectories to distinguish first corner contact from a sideswipe.
    const along=Math.sign(ds)*(a.v-b.v),across=dir*(a.vx-b.vx);
    const end=gapS+dt*along>gapX+dt*across?Math.sign(ds):0;
    const side=end&&Math.abs(dx)<.12?0:dir;
    const closing=end?along:across;
    const power=closing>1&&!(a.touching&bit)?Math.min(1,closing/(end?28:21)):0;
    const normal=Math.max(0,closing)*(Math.abs(closing)>19?.53:.56);
    const massA=2*mb.mass/(ma.mass+mb.mass),massB=2*ma.mass/(ma.mass+mb.mass);
    if(power) {
      a.touching|=bit;
      const rewind=Math.min(dt,-(end?gapS:gapX)/closing);
      const s=a.s+ds/2-(a.v+b.v)*rewind/2,x=(a.x+b.x-(a.vx+b.vx)*rewind)/2;
      const offset=end?(dx+(a.vx-b.vx)*rewind)/carWidth:-(ds+(a.v-b.v)*rewind)/carLength;
      state.impactSeq++;
      impact(state,a,'car',power,side,end,s,x,0,offset);
      impact(state,b,'car',power,-side||0,-end||0,s,x,0,-offset);
      // An off-centre normal impulse also produces angular momentum. Apply a
      // small bounded yaw-rate impulse (equal mass/inertia approximation).
      // A centered rear hit or central side swipe has no invented yaw.
      const lever=end?(side?clamp(offset,-1,1)*carWidth/2:0):
        (Math.abs(offset)<.03?0:-clamp(offset,-1,1)*carLength/2);
      const angular=clamp((end?end*.22:-dir*.12)*normal*lever,-.75,.75);
      a.yawRate=clamp(a.yawRate+angular*massA,-1.8,1.8);
      b.yawRate=clamp(b.yawRate+angular*massB,-1.8,1.8);
      // Small visible transient, the integrated heading carries real rotation.
      a.yawKick=b.yawKick=angular===0?0:-angular*.15;
    }
    // Equal-mass impulse with low restitution; conserve momentum, dissipate
    // relative (not centre-of-mass) kinetic energy. Tangential grip is limited
    // by the normal impulse so a scrape cannot create speed or side thrust.
    if(end) {
      const impulse=end*normal;
      a.v-=impulse*massA;b.v+=impulse*massB;
      const friction=clamp((a.vx-b.vx)*.08,-normal*.2,normal*.2);
      a.vx-=friction*massA;b.vx+=friction*massB;
    } else {
      const impulse=dir*normal;
      a.vx-=impulse*massA;b.vx+=impulse*massB;
      const friction=clamp((a.v-b.v)*.08,-normal*.2,normal*.2);
      a.v-=friction*massA;b.v+=friction*massB;
    }
    return end;
  }
  function step(state,inputs,dt) {
    if(state.phase==='finished') return;
    state.time+=dt;
    if(state.time<0) return;
    state.phase='race';
    const before=state.cars.map(c=>[c.v,c.vx]);
    for(const c of state.cars) if(c.finish===null)
      drive(state,c,c.bot?botInput(c,state.cars):(inputs[c.id]||{}),dt);
    const pairs=[];
    for(let i=0;i<state.cars.length;i++) for(let j=i+1;j<state.cars.length;j++) {
      const a=state.cars[i],b=state.cars[j];
      if(a.finish===null&&b.finish===null) pairs.push([a,b,contact(state,a,b,dt)]);
    }
    // All impulses above use unprojected centres. Repeated position-only passes
    // handle three/four-car chains without multiplying impact events.
    for(let pass=0;pass<80;pass++) {
      let moved=false;
      for(const [a,b,hint] of pairs)
        moved=contact(state,a,b,dt,true,pass===0?hint:null)||moved;
      if(!moved)break;
    }
    state.cars.forEach((c,i)=>suspension(c,before[i],dt));
    if(state.cars.every(c=>c.finish!==null)) state.phase='finished';
  }
  const order=cars=>cars.slice().sort((a,b)=>(a.finish??Infinity)-(b.finish??Infinity)||b.s-a.s);
  return {create,step,point,center,curve,sector,condition,tiles,colors,length,laps,half,clamp,mix,wrap,order,map,models};
})();
