// Hand-laid fictional circuit. Street furniture is modelled in metres, with
// local -Z along the route. Keep static features in the 40 culling groups.
function makeWorld(upload) {
  if(Sim.map && typeof makeGeoWorld==="function") return makeGeoWorld(upload);
  const {length:L,point,half:w}=Sim, groups=[];
  const pieces=640,step=L/pieces;
  const entrance=Math.ceil(765/step),exit=Math.ceil(940/step);
  const minarets=[112,627,1230,1825],gates=[348,556];
  const asphalt='#3a3c40',paint='#e7e4d7',amber='#edb347',lime='#dbfa4c';
  const iron='#2c3a40',zinc='#929d9f',ink='#17252c',mint='#00e6de',red='#b94738';
  const stone='#cd9265',sand='#e7b882',ochre='#b67b50',cream='#f5d7a0';
  const ground=new Mesh();
  buildHorizon(ground);
  const terrain=upload(ground);
  let m;

  // Preserve the original lot sequence independently of harbour and leaf detail.
  // The seed is the state at the first plot, after the old horizon was built.
  let seed=1637275126;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function place(s,x=0,ang=0,h=0,vertical=false) {
    const p=point(s,x);
    m.place(xyz(p,h),p.yaw+ang,vertical?0:p.slope);
  }
  function palm(s,x,height) {
    // A palm used to consume 34 samples between adjacent lots.
    for(let j=0;j<34;j++)rand();
    if(gates.some(g=>Math.abs(s-g)<2)||Math.abs(s-exit*step)<1)return;
    place(s,x);
    buildPalm(m,s,x,height);
  }

  // Join adjacent cross sections exactly, including at group boundaries.
  // On road materials the normal channel carries (offset, station, elevation)
  // for markings, paving and stains that follow the bends in both renderers.
  function section(i) {
    const s=i*step,a=point(s),b=point((i+1)*step);
    const v=(x,y,f)=>{
      const p=[a.x-a.fz*x,a.y+y,a.z+a.fx*x];
      const q=[b.x-b.fz*x,b.y+y,b.z+b.fx*x];
      if(f===0)return p;
      if(f===1)return q;
      return p.map((val,j)=>val+(q[j]-val)*f);
    };
    return (x,y,X,Y,color,kind=0,f=0,g=1)=>{
      m.kind=kind;
      const data=m.data,first=data.length;
      m.quad(v(x,y,f),v(X,Y,f),v(X,Y,g),v(x,y,g),color);
      if(kind===1||(kind>=25&&kind<=28)) {
        const uv=(j,u,h,t)=>{
          const k=first+j*10;
          data[k+3]=u;data[k+4]=s+t*step;data[k+5]=h;
        };
        uv(0,x,y,f);uv(1,X,Y,f);uv(2,X,Y,g);
        uv(3,X,Y,g);uv(4,x,y,g);uv(5,x,y,f);
      }
      m.kind=0;
    };
  }

  function road(strip,i,side,gallery,shore) {
    const edge=w*side,curb=side*(w+.29);
    const kerb=gallery?'#aca89e':i%2?'#e6ddc7':red;
    strip((w-.24)*side,.006,edge,.006,'#5a5b59',27);
    strip(edge,0,edge,.145,kerb,27);
    strip(edge,.145,edge+.048*side,.192,kerb,27);
    strip(edge+.048*side,.192,curb,.184,kerb,27);
    strip(curb,.184,curb,.15,kerb,27);
    const outer=side*(shore&&side<0?14.6:42);
    strip(curb,.15,outer,.15,gallery?'#898f8d':'#cbbca8',26);
    strip(outer,.15,outer,-4,'#b7a188',27);

    strip(8.135*side,.016,7.965*side,.016,gallery?amber:paint,25);
    if(i%3===0&&i>2&&i<pieces-9)strip(2.83*side,.016,2.975*side,.016,paint,25);
    // Recessed cast-iron drain between the shoulder stripe and kerb.
    if(!gallery&&(i+(side<0?6:0))%12===3) {
      strip(8.35*side,.015,8.59*side,.015,'#242927',27,.2,.53);
      for(let j=0;j<8;j++)
        strip(8.36*side,.019,8.58*side,.019,'#7f7c71',27,.21+j*.04,.224+j*.04);
    }
    if(i%4===1) {
      strip(7.78*side,.016,7.93*side,.016,iron,27,.11,.166);
      strip(7.78*side,.017,7.93*side,.045,amber,4,.109,.121);
    }
    // Brackets enclose the six actual starting positions.
    if(i>=pieces-8) {
      const s=(i-pieces)*step;
      const line=(x,X,start,end)=>{
        if(start<s+step&&end>s)
          strip(x*side,.019,X*side,.019,paint,25,Math.max(0,(start-s)/step),Math.min(1,(end-s)/step));
      };
      for(const car of [-8,-14,-20]){
        line(.95,3.75,car+2.22,car+2.36);
        for(const x of [.95,3.61])line(x,x+.14,car+.97,car+2.22);
        line(1.94,2.76,car-2.25,car-2.11);
      }
    }
  }

  function cover(s,x) {
    place(s,x,0,.017);
    const p=(k,r,y)=>[Math.cos(k*Math.PI/8)*r,y,Math.sin(k*Math.PI/8)*r];
    for(let k=0;k<16;k++){
      m.quad(p(k,.45,0),p(k+1,.45,0),p(k+1,.39,.005),p(k,.39,.005),'#202424');
      m.tri([0,.005,0],p(k,.388,.005),p(k+1,.388,.005),'#51504a');
    }
    for(let j=-3;j<=3;j++){
      const z=.094*j,dx=Math.sqrt(.115-z*z);
      m.quad([-dx,.009,z],[dx,.009,z],[dx,.009,z+.03],[-dx,.009,z+.03],'#303332');
    }
  }

  function barrier(strip,i,d) {
    // Battered foot, inset upper wall, narrow coping and panel joints.
    strip(8.98*d,.15,8.98*d,.28,'#8c8a7f',27);
    strip(8.98*d,.28,9.15*d,.50,'#c4bfb3',27);
    strip(9.15*d,.5,9.18*d,.92,'#bbb8ae',27);
    strip(9.18*d,.92,9.42*d,.92,'#dfd9ca',27);
    strip(9.42*d,.92,9.42*d,.15,'#97958b',27);
    strip(9.143*d,.5,9.173*d,.92,'#797a73',27,0,.012);
    if(i%3===0){
      strip(9.15*d,.69,9.16*d,.86,iron,27,.15,.31);
      strip(9.14*d,.72,9.15*d,.83,amber,4,.16,.30);
    }
  }

  function promenade(strip,s) {
    strip(-13.95,.15,-13.95,.42,'#c4aa8d',27);
    strip(-13.95,.42,-14.6,.42,'#ece2cd',27);
    for(const h of [.64,.94,1.26])strip(-14.2,h,-14.2,h+.058,iron);
    strip(-14.2,1.318,-14.29,1.318,'#546962');
    strip(-14.29,1.318,-14.29,1.24,iron);
    place(s,-14.24,0,0,true);
    m.box(0,.86,0,.105,.92,.11,iron);
    m.box(0,.48,0,.20,.14,.19,'#465655');
  }

  function arrow(x,y,z,size,dir,color) {
    const p=(a,b)=>[x+dir*size*a,y+size*b,z];
    m.quad(p(-.52,.72),p(-.03,.72),p(.53,0),p(.04,0),color);
    m.quad(p(.04,0),p(.53,0),p(-.03,-.72),p(-.52,-.72),color);
  }
  function chevron(s,dir,gallery) {
    place(s,-dir*(gallery?9.86:9.76),-dir*(gallery?1.16:.46),gallery?.83:0,true);
    if(!gallery)for(const x of [-.67,.67])m.box(x,.96,-.1,.075,1.73,.08,zinc);
    m.box(0,1.67,0,2.05,1.29,.085,'#c4c9c4');
    m.quad([-1,1.06,.05],[1,1.06,.05],[1,2.28,.05],[-1,2.28,.05],ink);
    m.kind=4;
    for(const x of [-.458,.458])arrow(x,1.67,.061,.742,dir,'#ffd459');
    m.kind=0;
  }

  function lamp(s,d,banner) {
    place(s,d*9.85,0,0,true);
    const pole='#374b4e';
    m.box(0,.26,0,.48,.25,.48,'#a79f8e');
    m.cyl(0,.89,0,.137,1.13,pole,8);
    m.cyl(0,1.45,0,.15,.086,'#b7985b',8);
    // Continuous tapered shaft, raked arm and flat LED head.
    const p=(k,r,y)=>[r*Math.cos(k*Math.PI/4),y,r*Math.sin(k*Math.PI/4)];
    for(let k=0;k<8;k++)m.quad(p(k,.106,1.47),p(k,.061,7.05),p(k+1,.061,7.05),p(k+1,.106,1.47),pole);
    m.tube([0,6.91,0],[-1.37*d,7.56,0],.064,pole,6);
    m.tube([-1.37*d,7.56,0],[-1.96*d,7.56,0],.054,pole,6);
    m.box(-2.15*d,7.54,0,1.01,.14,.38,pole);
    m.kind=5;
    m.quad([-1.85*d,7.46,-.145],[-2.57*d,7.46,-.145],[-2.57*d,7.46,.145],[-1.85*d,7.46,.145],'#ffedcc');
    m.kind=0;
    if(!banner)return;
    for(const h of [3.72,5.79])m.box(.49*d,h,0,1.11,.045,.04,pole);
    m.quad([.09*d,3.72,0],[.99*d,3.72,0],[.99*d,5.79,0],[.09*d,5.79,0],d===1?'#b3372a':'#15685e');
    for(let j=0;j<3;j++){
      const x=.54*d,y=4.25+j*.5,r=j===1?.34:.18;
      m.quad([x-r,y,.01],[x,y+r,.01],[x+r,y,.01],[x,y-r,.01],cream);
      m.quad([x-r*.65,y,.02],[x,y+r*.65,.02],[x+r*.65,y,.02],[x,y-r*.65,.02],iron);
    }
  }

  // Continuous bevelled strokes keep the gantry lettering legible from the grid.
  function lettering() {
    const loop=[[2,0],[6,0],[8,2],[8,8],[6,10],[2,10],[0,8],[0,2],[2,0]];
    const type={
      Z:[[[0,10],[8,10],[0,0],[8,0]]],
      A:[[[0,0],[3,10],[5,10],[8,0]],[[1,3],[7,3]]],
      N:[[[0,0],[0,10],[1,10],[7,0],[8,0],[8,10]]],
      Q:[loop,[[4.8,3],[9,-1.3]]],
      R:[[[0,0],[0,10],[6.4,10],[8,8.5],[8,6.3],[6.4,4.8],[0,4.8]],[[4.6,4.8],[8.4,0]]],
      U:[[[0,10],[0,2],[2,0],[6,0],[8,2],[8,10]]],
      S:[[[8,10],[1.5,10],[0,8.5],[0,6.5],[1.5,5],[6.5,5],[8,3.5],[8,1.5],[6.5,0],[0,0]]],
      H:[[[0,0],[0,10]],[[8,0],[8,10]],[[0,5],[8,5]]]
    };
    [...'ZANQA RUSH'].forEach((letter,i)=>{
      for(const path of type[letter]||[]){
        const closed=path===loop,last=path.length-1;
        const normal=j=>{
          const [x,y]=path[j],[X,Y]=path[j+1],k=1/Math.hypot(x-X,y-Y);
          return [(Y-y)*k,(x-X)*k];
        };
        const stroke=path.map(([x,y],j)=>{
          const a=normal(j===0?(closed?last-1:0):j-1),b=normal(j===last?(closed?0:last-1):j);
          const k=.89/(1+a[0]*b[0]+a[1]*b[1]);
          return [-k,k].map(r=>[(i*12+x+(y-5)*.19-58+r*(a[0]+b[0]))*.106,
            6.82+(y-5+r*(a[1]+b[1]))*.111,.718]);
        });
        for(let j=0;j<last;j++)
          m.quad(stroke[j][0],stroke[j][1],stroke[j+1][1],stroke[j+1][0],i<5?paint:lime);
      }
    });
  }

  function gantry() {
    place(0);
    for(const d of [-1,1]){
      const x=9.56*d;
      m.box(x,.59,0,1.47,1.06,1.75,'#b9b9af');
      m.box(x,1.13,0,1.32,.15,1.57,iron);
      for(const a of [-1,1])for(const b of [-1,1])
        m.box(x+.49*a,4.44,b*.61,.145,6.62,.145,iron);
      for(let j=0;j<5;j++){
        const y=1.2+j*1.02,f=j%2?1:-1;
        m.tube([x-.49*f,y,.61],[x+.49*f,y+1.02,.61],.064,zinc,4);
        m.tube([x-.49*d,y,.61*f],[x-.49*d,y+1.02,-.61*f],.067,iron,4);
        m.box(x,y,.61,1,.069,.09,zinc);
      }
      m.box(x,3.58,.72,.42,4.54,.08,ink);
      m.box(x,3.58,.77,.087,4.4,.025,lime);
      m.tube([x-.45*d,4.38,0],[7.37*d,5.94,0],.105,iron,6);
    }
    for(const y of [5.91,7.74]){
      m.box(0,y,0,20.24,.155,1.5,iron);
      m.box(0,y,.766,20.24,.042,.036,zinc);
    }
    m.box(0,6.82,.54,20.04,1.78,.33,'#101d25');
    for(let j=0;j<16;j++){
      const x=-10+j*1.25;
      m.tube([x,j%2?5.91:7.74,-.56],[x+1.25,j%2?7.74:5.91,-.56],.084,iron,4);
    }
    for(const x of [-5,-2.5,0,2.5,5]){
      m.box(x,5.79,.29,.88,.15,.51,ink);
      m.kind=5;
      m.quad([x-.37,5.71,.09],[x+.37,5.71,.09],[x+.37,5.71,.49],[x-.37,5.71,.49],'#fff4d7');
      m.kind=0;
    }
    m.kind=4;
    lettering();
    for(const d of [-1,1])for(let i=0;i<3;i++)arrow((7.32+i*.87)*d,6.82,.727,.8,-d,lime);
    m.kind=0;
    m.place();
    const strip=section(pieces-1);
    for(let i=0;i<32;i++)for(let j=0;j<3;j++){
      const x=-8+i*.5;
      strip(x,.022,x+.5,.022,(i+j)%2?paint:'#202123',25,1-(j+1)*.5/step,1-j*.5/step);
    }
  }

  // A stepped merlon with a small weathering bevel at the crown.
  function merlon(x,y,z,width,depth) {
    m.box(x,y+.34,z,width,.68,depth,stone);
    m.box(x,y+.76,z,width*.76,.21,depth*.88,sand);
    const v=(d,a,h)=>[x+d*width*(h?.21:.33),y+(h?1.09:.86),z+a*depth*(h?.28:.41)];
    for(const d of [-1,1]) {
      m.quad(v(d,-1,0),v(d,1,0),v(d,1,1),v(d,-1,1),stone);
      m.quad(v(-1,d,0),v(1,d,0),v(1,d,1),v(-1,d,1),stone);
    }
    m.quad(v(-1,-1,1),v(1,-1,1),v(1,1,1),v(-1,1,1),sand);
  }

  function bastion(s) {
    place(s,-15.12,0,0,true);
    m.box(0,4.9,0,8.18,11.56,8.18,stone);
    m.box(0,.78,0,8.63,2.03,8.63,ochre);
    m.box(0,1.86,0,8.54,.17,8.54,sand);
    m.box(0,9.46,0,8.52,.22,8.52,ochre);
    m.box(0,9.7,0,8.88,.28,8.88,sand);
    m.box(0,10.12,0,8.69,.67,8.69,stone);
    m.box(0,10.55,0,8.94,.25,8.94,sand);
    for(const d of [-1,1]){
      for(let j=-2;j<=2;j++)merlon(j*1.85,10.67,3.72*d,1.07,1.07);
      for(let j=-1;j<=1;j++)merlon(3.72*d,10.67,j*1.85,1.07,1.07);
    }
    for(const face of [0,Math.PI/2,-Math.PI/2]){
      place(s,-15.12,face,0,true);
      for(let j=-1;j<=1;j++){
        const x=j*2.15;
        m.box(x,8.1,4.1,.51,1.37,.065,ochre);
        m.quad([x-.09,7.6,4.15],[x+.09,7.6,4.15],[x+.09,8.62,4.15],[x-.09,8.62,4.15],'#49362d');
      }
    }
  }

  function rampart(strip,s,i) {
    strip(-11.98,.14,-12.38,1.46,ochre,29);
    strip(-12.38,1.46,-12.6,1.57,sand,29);
    strip(-12.6,1.57,-12.68,7.25,stone,29);
    strip(-12.68,7.25,-12.34,7.54,ochre,29);
    strip(-12.34,7.54,-12.34,7.82,sand,29);
    strip(-12.34,7.82,-16.8,7.82,sand,29);
    strip(-16.8,7.82,-16.8,.10,stone,29);
    for(let j=0;j<3;j++){
      const y=2.24+1.47*j,x=-12.6-(y-1.57)*.014+.018;
      const f=.11+(i*7+j*13)%6*.115;
      strip(x,y,x,y+.125,'#795035',29,f,f+.065);
    }
    place(s,-13.26);
    m.kind=29;
    merlon(0,7.81,0,1.45,1.67);
    if(i%24===4)bastion(s);
    m.kind=0;
  }

  // Half-shell shared by the lining, structural ribs and the two tunnel mouths.
  const profile=(radius,spring,rise,n)=>Array.from({length:n+1},(_,j)=>{
    const theta=j*Math.PI/(2*n);
    return [j===n?0:radius*Math.cos(theta),spring+rise*Math.sin(theta)];
  });
  const tunnel=profile(10.4,4.35,4.8,7),arch=profile(9.27,4.68,4.1,12);
  function portal(s,gallery) {
    place(s,0,0,0,true);
    const curve=gallery?tunnel:arch;
    const [span,spring]=curve[0],top=gallery?10.86:10.41;
    const depth=gallery?.82:1.17,width=gallery?14:12.73;
    const body=gallery?'#b3b1a5':stone,trim=gallery?'#dbd7c6':sand;
    m.kind=gallery?0:29;
    for(const d of [-1,1]){
      const x=(span+width)*.5*d;
      m.box(x,(top-.45)/2,0,width-span,top+.45,2*depth,body);
      m.box(x,.86,0,width-span+.38,1.68,2*depth+.46,gallery?zinc:ochre);
      m.box(x,spring-.11,0,width-span+.45,.36,2*depth+.46,trim);
      m.box(x,6.64,0,width-span-.56,3.88,2*depth+.38,trim);
      m.box(x,6.64,0,width-span-1.01,3.44,2*depth+.42,body);
      for(let j=1;j<curve.length;j++){
        const [u,h]=curve[j-1],[v,k]=curve[j];
        m.quad([d*u,h,-depth],[d*v,k,-depth],[d*v,k,depth],[d*u,h,depth],gallery?'#737976':ochre);
        for(const face of [-1,1]){
          const z=face*depth;
          m.quad([d*u,h,z],[d*v,k,z],[d*v,top,z],[d*u,top,z],body);
          // Projecting voussoirs with a recessed shadow line at the soffit.
          const cap=face*(depth+.085),scale=gallery?1.085:1.11;
          const point=(x,y)=>[d*x*scale,spring+(y-spring)*1.22,cap];
          const a=[d*u,h,cap],b=[d*v,k,cap];
          m.quad(a,b,point(v,k),point(u,h),gallery||j%2?trim:cream);
          m.quad(a,b,[d*v,k,z],[d*u,h,z],gallery?zinc:ochre);
        }
      }
      for(const face of [-1,1]){
        const z=(depth+.226)*face;
        if(gallery) {
          for(let j=0;j<7;j++){
            const y=5.26+j*.427;
            m.quad([x-.98,y,z],[x+.98,y,z],[x+.98,y+.215,z],[x-.98,y+.215,z],iron);
          }
        } else for(let j=0;j<3;j++){
          const y=5.67+j*.96;
          for(const r of [.66,.43,.23])
            m.quad([x-r,y,z-r*face*.014],[x,y+r,z-r*face*.014],
              [x+r,y,z-r*face*.014],[x,y-r,z-r*face*.014],r===.43?'#20665c':cream);
        }
      }
    }
    m.box(0,top+.025,0,width*2+.41,.26,2*depth+.53,trim);
    if(!gallery)for(let j=-7;j<=7;j++)merlon(j*1.68,top+.15,0,1.05,1.62);
    m.kind=0;
  }

  function galleryBay(strip,i,d) {
    strip(10.4*d,.15,10.4*d,4.35,'#b6c2c3',28);
    for(let j=1;j<tunnel.length;j++){
      const [x,y]=tunnel[j-1],[X,Y]=tunnel[j];
      strip(x*d,y,X*d,Y,'#9da6ad',28);
    }
    // Opaque roof slab and returns close the shell seen across the bend.
    strip(14*d,.15,14*d,10.86,'#959892');
    strip(14*d,10.86,0,10.86,'#b7b7aa');
    strip(10.37*d,1.06,10.37*d,1.59,'#32717a',28);
    strip(10.37*d,1.65,10.37*d,1.71,'#73c0bc',28);
    for(const h of [3.35,3.65]){
      strip(10.23*d,h,10.23*d,h+.13,iron);
      strip(10.23*d,h,10.4*d,h,'#556268');
    }
    // Raised inspection walk, handrail, service conduits and reflector studs.
    strip(8.97*d,.15,8.97*d,.71,'#a6aca9',27);
    strip(8.97*d,.71,10.4*d,.71,'#a4acad',27);
    strip(8.963*d,.57,8.963*d,.66,amber,27);
    strip(9.11*d,1.14,9.11*d,1.19,zinc);
    strip(9.11*d,1.62,9.11*d,1.69,zinc);
    strip(9.11*d,1.69,9.19*d,1.69,'#cbd3d4');
    strip(4.04*d,8.42,4.61*d,8.42,iron);
    strip(4.04*d,8.42,4.04*d,8.66,'#525d61');
    strip(4.61*d,8.42,4.61*d,8.72,'#525d61');
    strip(.5*d,8.94,.88*d,8.94,iron);
    strip(.5*d,8.94,.5*d,9.18,'#525d61');
    if(i%2===0)strip(8.95*d,.29,8.95*d,.43,'#ecf9fa',4,.05,.16);
    place(i*step,9.15*d,0,0,true);
    m.box(0,1.19,0,.08,.98,.08,iron);
  }

  function galleryRib(s) {
    place(s,0,0,0,true);
    const beam='#707e85';
    for(const d of [-1,1]){
      m.box(d*10.25,2.44,0,.34,3.94,.37,beam);
      for(let j=1;j<tunnel.length;j++){
        const [x,y]=tunnel[j-1],[X,Y]=tunnel[j];
        const p=(x,y,z)=>[d*x*.97,y-.19,z];
        for(const z of [-.18,.18])
          m.quad([x*d,y+.06,z],[X*d,Y+.06,z],p(X,Y,z),p(x,y,z),'#728085');
        m.quad(p(x,y,-.18),p(X,Y,-.18),p(X,Y,.18),p(x,y,.18),'#a3abac');
      }
    }
  }

  function galleryLights(s,index) {
    place(s);
    for(const d of [-1,1]){
      const x=4.3*d;
      m.box(x,8.3,0,.67,.276,4.31,'#414e55');
      m.kind=5;
      for(const j of [-1,1]){
        const z=j*1.02;
        m.quad([x-.23,8.15,z-.98],[x+.23,8.15,z-.98],
          [x+.23,8.15,z+.98],[x-.23,8.15,z+.98],'#deefff');
      }
      m.kind=0;
      if(index%4!==0)continue;
      m.box(10.15*d,1.76,0,.29,1.55,1.11,'#772f29');
      m.box(9.98*d,1.76,0,.074,1.36,.94,'#cb4934');
      m.box(9.93*d,1.89,.31,.04,.28,.065,zinc);
      m.box(10.0*d,2.89,0,.79,.43,.22,iron);
      m.kind=4;
      m.quad([d*9.65,2.72,.116],[d*10.35,2.72,.116],[d*10.35,3.06,.116],[d*9.65,3.06,.116],'#00976a');
      arrow(10*d,2.89,.13,.18,-d,paint);
      m.kind=0;
    }
  }

  for(let start=0;start<pieces;start+=16) {
    m=new Mesh();
    const s0=start*step,s1=(start+16)*step;
    for(let i=start;i<start+16;i++) {
      const s=i*step,strip=section(i);
      const gallery=i>=entrance&&i<exit,shore=s<210||s>1700;
      const bend=Sim.curve(s+6);
      m.place();
      strip(-w,0,w,0,asphalt,1);
      for(const side of [-1,1]){
        m.place();
        road(strip,i,side,gallery,shore);
        if(gallery){
          galleryBay(strip,i,side);
          continue;
        }
        if(shore&&side<0)promenade(strip,s);
        else if(!shore||(s>25&&s<95))barrier(strip,i,side);
        m.place();
        buildVerge(m,s,i,side,shore);
        coastFurniture(m,s,i,side,shore);
        m.kind=0;
        m.place();
        if(shore&&side===-1) {
          if(i%6===3)palm(s,-11.5,6+rand()*4);
          if(i%12===0&&s>20&&s<L-20)lamp(s,side,false);
          continue;
        }
        if(s>360&&s<592&&side===-1){
          rampart(strip,s,i);
          continue;
        }
        if(i%4===1&&!(s>1640&&side===-1)) {
          const dist=16+rand()*3;
          let height=(s>290&&s<740?4:6)+rand()*10;
          if(side>0&&minarets.some(p=>Math.abs(s-p)<8))height=Math.min(8,height);
          place(s,dist*side,side*-Math.PI/2,-1.6);
          buildHouse(m,i*37+side,10+rand()*3.6,height+1.65,7+rand()*3);
        }
        if((i+(side>0?0:4))%9===0)palm(s,11.8*side,6.2+rand()*4.8);
        else if(i%11===2)lamp(s,side,i%3!==0);
      }
      if(gallery) {
        if(i===entrance||i===exit-1)portal((i===entrance?entrance:exit)*step,true);
        if((i-entrance)%3===0&&i>entrance&&i<exit-1)galleryRib(s);
        if((i-entrance)%3===1)galleryLights(s+.5*step,(i-entrance-1)/3);
      } else if(i%31===10)cover(s,i%2?-6.31:1.33);
      if(Math.abs(bend)>.0108&&i%3===0&&i!==exit)chevron(s,Math.sign(bend),gallery);
    }
    if(s0===0)gantry();
    for(const s of gates)if(s>=s0&&s<s1)portal(s,false);
    for(const s of minarets)if(s>=s0&&s<s1){
      place(s,24.6);buildTower(m);
    }
    for(const tile of Sim.tiles)if(tile.s>=s0&&tile.s<s1){
      place(tile.s,tile.x,0,.038);
      m.kind=5;
      for(const [w,c] of [[1.38,mint],[1,ink],[.68,'#8affe6']]){
        const y=.016*(1.5-w);
        m.quad([-w,y,0],[0,y,-w*1.5],[w,y,0],[0,y,w*1.5],c);
      }
      m.kind=0;
    }
    m.kind=0;
    groups.push({s:(s0+s1)/2,model:upload(m),shade:null});
  }
  return {terrain,groups};
}
