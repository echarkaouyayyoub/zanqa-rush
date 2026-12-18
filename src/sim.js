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
  const laps=2,half=8.6;
  function create(players) {
    return {time:-3,phase:'countdown',cars:players.map((p,i)=>({
      id:p.id,name:p.name,color:p.color,bot:!!p.bot,slot:i,
      s:-8-6*Math.floor(i/2),x:i%2?2.35:-2.35,v:0,vx:0,turn:0,charge:42,
      boost:false,drift:false,wall:0,hit:0,tile:-1,spark:0,finish:null,lapTime:0,split:0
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
  function drive(c,input,dt,t) {
    const old=c.s,k=curve(old+3),steer=clamp(Number(input.steer)||0,-1,1);
    c.turn=mix(c.turn,steer,1-Math.exp(-dt*9));
    c.wall=Math.max(0,c.wall-dt);
    c.spark=Math.max(0,c.spark-dt);
    c.drift=!!(input.drift && Math.abs(c.turn)>.27 && c.v>15);
    c.boost=!!(input.nitro && c.charge>(c.boost?0:2) && c.v>7 && !input.brake);
    c.charge=clamp(c.charge+dt*(c.boost?-32:c.drift?20:1.6),0,100);
    const acc=c.boost?22:input.gas?13-7*Math.min(c.v/51,1):0;
    const drag=(input.brake?31:input.gas||c.boost?1.2:6)+.00165*c.v*c.v+
      (c.drift?4:0)+Math.abs(k)*c.v*c.v*.095;
    c.v=clamp(c.v+(acc-drag)*dt,0,c.boost?68:Math.max(51,c.v-10*dt));
    // Road-following arcade steering. At high speed, steer into bends to hold the line.
    const lateral=(c.turn*(c.drift?18:13)-clamp(k*c.v*c.v*.17,-15,15))*Math.min(1,c.v/16);
    c.vx=mix(c.vx,lateral,1-Math.exp(-dt*(c.drift?3.1:6.5)));
    c.x+=c.vx*dt;
    const edge=half-1.05;
    if(Math.abs(c.x)>edge) {
      c.x=Math.sign(c.x)*edge;
      if(c.wall<=0) { c.v*=.71;c.hit++;c.wall=.42; }
      c.vx=-Math.sign(c.x)*Math.max(3,Math.abs(c.vx)*.56);
    }
    c.s+=c.v*dt*(1-.042*Math.abs(c.turn))*clamp(1+k*c.x*.55,.93,1.07);
    const lap=Math.floor(c.s/length);
    for(let i=0;i<tiles.length;i++) {
      const tile=tiles[i],s=tile.s+lap*length;
      if(old<s && s<=c.s && Math.abs(c.x-tile.x)<1.5) {
        c.tile=lap*tiles.length+i;c.charge=Math.min(100,c.charge+6);c.spark=.34;
      }
    }
    if(lap>0 && lap>Math.floor(old/length)) {
      const crossed=t-dt*(c.s-lap*length)/(c.s-old);
      c.lapTime=crossed-c.split;c.split=crossed;
      if(lap>=laps) {c.finish=crossed;c.boost=c.drift=false;c.v=c.vx=0;}
    }
  }
  function step(state,inputs,dt) {
    if(state.phase==='finished') return;
    state.time+=dt;
    if(state.time<0) return;
    state.phase='race';
    for(const c of state.cars) if(c.finish===null)
      drive(c,c.bot?botInput(c):(inputs[c.id]||{}),dt,state.time);
    // Gentle side-by-side contact, with no hard spin-outs on the phone.
    for(const [i,a] of state.cars.entries()) for (const b of state.cars.slice(i+1)) {
      if(a.finish!==null||b.finish!==null) continue;
      if(Math.abs(a.s-b.s)<4 && Math.abs(a.x-b.x)<1.93) {
        const dx=Math.sign(a.x-b.x)||1, gap=(1.93-Math.abs(a.x-b.x))*.5;
        a.x=clamp(a.x+dx*gap,-7.55,7.55);
        b.x=clamp(b.x-dx*gap,-7.55,7.55);
        if(Math.abs(a.s-b.s)>2) {
          const rear=a.s<b.s?a:b,front=rear===a?b:a;
          rear.v=Math.min(front.v+1,rear.v);
        }
      }
    }
    if(state.cars.every(c=>c.finish!==null)) state.phase='finished';
  }
  const order=cars=>cars.slice().sort((a,b)=>(a.finish??Infinity)-(b.finish??Infinity)||b.s-a.s);
  return {create,step,point,center,curve,sector,tiles,colors,length,laps,half,clamp,mix,wrap,order};
})();
