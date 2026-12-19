// Shared between browser practice and the authoritative LAN host. No wall clock or random inputs.
globalThis.Sim = (() => {
  const colors = ['#ff5526','#00dad0','#ffd238','#3869ff','#cf46ff','#ecf4ff'];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const wrap = (v, l) => v - Math.floor(v/l)*l;
  const mix = (a,b,t) => a + (b-a)*t;
  // Hand-laid route, in metres. X increases inland, Z increases southwards.
  const knots = [
    [0,0,0],[0,0,-100],[6,0,-174],[43,2,-245],[114,5,-275],
    [190,6,-259],[285,5,-288],[381,3,-262],[404,3,-187],
    [337,4,-132],[268,6,-121],[228,9,-48],[256,10,14],
    [383,9,55],[424,5,123],[388,4,195],[295,3,216],
    [241,2,178],[173,1,185],[118,0,227],[40,0,201],[3,0,128]
  ];
  const table = [];
  let length=0;
  function prepareTrack() {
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
  const curves=Array.from({length:Math.ceil(length)},(_,i)=>bend(i));
  const curve=s=>curves[Math.floor(wrap(s,length))];
  const sectors = [
    [0,'La Corniche'],[0.188,'Les remparts'],[0.402,'Galerie Azur'],
    [0.594,'La médina'],[0.816,'Le port']
  ];
  const sector=s=>sectors.filter(([p])=>p<=wrap(s,length)/length).at(-1)[1];
  // Diagonal zellige tiles mark a risk/reward lane. One charge per tile and lap.
  const tiles=[.115,.245,.32,.46,.533,.651,.777,.906].flatMap(p=>
    Array.from({length:5},(_,j)=>({s:p*length+j*8,x:curve(p*length+14)>0?-4.9:4.9})));
  const laps=2,half=8.6,edge=half-1.05,carWidth=1.93,carLength=4;
  function create(players) {
    return {time:-3,phase:'countdown',impactSeq:0,cars:players.map((p,i)=>({
      id:p.id,name:p.name,color:p.color,bot:!!p.bot,slot:i,
      s:-8-6*Math.floor(i/2),x:i%2?2.35:-2.35,v:0,vx:0,turn:0,charge:42,
      gas:false,brake:false,boost:false,drift:false,wall:0,hit:0,grind:0,
      dents:Array(12).fill(0),glass:[0,0,0,0],origins:[1,1,1,1],
      impact:null,touching:0,yawKick:0,stun:0,tile:-1,spark:0,finish:null,lapTime:0,split:0
    }))};
  }
  function botInput(c) {
    const bend=curve(c.s+17);
    const target=clamp(bend*130,-3.5,3.5)+1.75*Math.sin(c.s/49+c.slot*2);
    const correction=(target-c.x)*.27-.079*c.vx+clamp(bend*17,-.56,.56);
    const max=47.8-c.slot*1.4-270*Math.abs(bend);
    return {steer:clamp(correction,-1,1),gas:c.v<max,brake:false,
      nitro:Math.abs(bend)<.005 && c.charge>14 && c.v>33,drift:false};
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
      const yaw=c.turn*(c.drift?.34:.09)+c.vx*.009-c.yawKick;
      const offset=clamp(-side*yaw*5,-.8,.8);
      state.impactSeq++;
      impact(state,c,'wall',power,side,0,c.s-offset*carLength/2,side*half,side,offset);
      c.wall=.42;
      c.v*=1-power*(.14+.36*power);
      c.vx=-side*normal*.45;
    } else {
      // A sustained scrape costs speed continuously, without firing new impacts.
      c.grind=Math.min(1,c.v/32);
      c.v*=Math.max(0,1-.32*dt);
      c.vx=0;
    }
  }
  function drive(state,c,input,dt) {
    const old=c.s,k=curve(old+3),steer=clamp(Number(input.steer)||0,-1,1);
    c.gas=!!input.gas;c.brake=!!input.brake;
    c.stun=Math.max(0,c.stun-dt);
    c.yawKick*=Math.exp(-dt*4);
    if(Math.abs(c.yawKick)<.001) c.yawKick=0;
    c.turn=mix(c.turn,c.stun?steer*.25:steer,1-Math.exp(-dt*9));
    c.wall=Math.max(0,c.wall-dt);
    c.spark=Math.max(0,c.spark-dt);
    c.drift=!!(!c.stun && input.drift && Math.abs(c.turn)>.27 && c.v>15);
    c.boost=!!(!c.stun && input.nitro && c.charge>(c.boost?0:2) && c.v>7 && !c.brake);
    c.charge=clamp(c.charge+dt*(c.boost?-32:c.drift?20:1.6),0,100);
    const gas=c.gas&&!c.stun;
    const acc=c.boost?22:gas?13-7*Math.min(c.v/51,1):0;
    const drag=(c.brake?31:gas||c.boost?1.2:6)+.00165*c.v*c.v+
      (c.drift?4:0)+Math.abs(k)*c.v*c.v*.095;
    c.v=clamp(c.v+(acc-drag)*dt,0,c.boost?68:Math.max(51,c.v-10*dt));
    // Road-following arcade steering. At high speed, steer into bends to hold the line.
    const lateral=(c.turn*(c.drift?18:13)-clamp(k*c.v*c.v*.17,-15,15))*Math.min(1,c.v/16);
    c.vx=mix(c.vx,lateral,1-Math.exp(-dt*(c.drift?3.1:6.5)));
    const next=c.x+c.vx*dt;
    c.x=clamp(next,-edge,edge);
    const travel=dt*(1-.042*Math.abs(c.turn))*clamp(1+k*c.x*.55,.93,1.07);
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
        c.v=c.vx=c.grind=c.yawKick=c.stun=c.wall=0;
      }
    }
  }
  function contact(state,a,b,dt) {
    // A lapped car still occupies the same road. Slots survive a peer leaving.
    const ds=wrap(b.s-a.s+length/2,length)-length/2,dx=b.x-a.x;
    const gapS=Math.abs(ds)-carLength,gapX=Math.abs(dx)-carWidth,bit=1<<b.slot;
    if(gapS>.3 || gapX>.3) a.touching&=~bit;
    if(gapS>=0 || gapX>=0) return;
    // Use the incoming trajectories to distinguish a fast corner hit from a sideswipe.
    const dir=dx>0?1:-1,along=Math.sign(ds)*(a.v-b.v),across=dir*(a.vx-b.vx);
    const end=gapS+dt*along>gapX+dt*across?Math.sign(ds):0;
    const side=end&&Math.abs(dx)<.12?0:dir;
    const closing=end?along:across;
    const power=closing>1 && !(a.touching&bit)?Math.min(1,closing/(end?28:21)):0;
    if(power) {
      a.touching|=bit;
      const kick=side||-end;
      const rewind=Math.min(dt,-(end?gapS:gapX)/closing);
      const s=a.s+ds/2-(a.v+b.v)*rewind/2,x=(a.x+b.x-(a.vx+b.vx)*rewind)/2;
      // Rewind both centres to first touch. Their midpoint gives mirrored local
      // offsets in half-widths or half-lengths, even across the timing line.
      const offset=end?(dx+(a.vx-b.vx)*rewind)/carWidth:-(ds+(a.v-b.v)*rewind)/carLength;
      state.impactSeq++;
      impact(state,a,'car',power,side,end,s,x,kick,offset);
      impact(state,b,'car',power,-side||0,-end||0,s,x,-kick,-offset);
      if(end) {
        a.vx-=kick*power*5;b.vx+=kick*power*5;
      }
    }
    if(end) {
      // Transfer momentum without shifting either car across a tile or finish line.
      const impulse=end*Math.max(0,closing)*.58;
      a.v-=impulse;b.v+=impulse;
    } else {
      const mid=clamp((a.x+b.x)/2,-edge+carWidth/2,edge-carWidth/2);
      a.x=mid-dir*carWidth/2;b.x=mid+dir*carWidth/2;
      const impulse=dir*Math.max(0,closing)*.66;
      a.vx-=impulse;b.vx+=impulse;
    }
    if(power) {
      const retain=1-(end?.12:.24)*power*power;
      a.v*=retain;b.v*=retain;
    }
  }
  function step(state,inputs,dt) {
    if(state.phase==='finished') return;
    state.time+=dt;
    if(state.time<0) return;
    state.phase='race';
    for(const c of state.cars) if(c.finish===null)
      drive(state,c,c.bot?botInput(c):(inputs[c.id]||{}),dt);
    for(let i=0;i<state.cars.length;i++) for(let j=i+1;j<state.cars.length;j++) {
      const a=state.cars[i],b=state.cars[j];
      if(a.finish===null&&b.finish===null) contact(state,a,b,dt);
    }
    if(state.cars.every(c=>c.finish!==null)) state.phase='finished';
  }
  const order=cars=>cars.slice().sort((a,b)=>(a.finish??Infinity)-(b.finish??Infinity)||b.s-a.s);
  return {create,step,point,center,curve,sector,tiles,colors,length,laps,half,clamp,mix,wrap,order};
})();
