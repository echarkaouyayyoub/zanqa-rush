// Procedural scenery. Groups are partitioned by distance along the track for culling.
function makeWorld(upload) {
  const {length:L,point,half:w}=Sim, groups=[];
  let seed=4242;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pick=a=>a[Math.floor(rand()*a.length)];
  const pieces=640,step=L/pieces;
  const asphalt='#353947',lime='#deff36',ink='#162134',mint='#00e6de',red='#ef5438';
  const col='#f9f0d9',sand='#e5bd8f';
  const ground=new Mesh(2);
  ground.quad([-750,-1.5,-920],[-15,-1.5,-920],[-15,-1.5,920],[-750,-1.5,920],'#159db9');
  ground.kind=0;
  ground.box(380,-4,0,791,4.4,1510,sand);
  for(let i=0;i<24;i++) {
    const x=-49-rand()*158,z=-345+rand()*725,h=4+rand()*8;
    ground.box(x,-1.16,z,5,.7,1.65,pick([red,ink,col]),.16);
    ground.tri([x,-.83,z],[x,h,z],[x+h*.42,-.7,z],col);
    ground.tri([x-1,-.7,z],[x-.15,h*.67,z],[x-h*.29,-.7,z],i%2?red:col);
  }
  for(let i=0;i<140;i++) {
    const a=rand()*Math.PI*2,x=210+Math.cos(a)*410,z=Math.sin(a)*470;
    if(x<-50)continue;
    const p=[x,6+rand()*31,z];
    for(let j=0;j<8;j++) {
      const edge=j=>[x+Math.cos(j*.7854)*86,-3,z+Math.sin(j*.7854)*88];
      ground.tri(edge(j),edge(j+1),p,'#987583');
    }
  }
  const terrain=upload(ground);
  let m,shade;
  const place=(s,x=0,ang=0,h=0,mesh=m)=>{
    const p=point(s,x);
    return mesh.place(xyz(p,h),p.yaw+ang,p.slope);
  };
  function palm(s,x,height) {
    place(s,x);
    const lean=rand()*1.5-.75;
    const crown=[lean,height,0];
    m.tube([0,-.3,0],crown,.19,'#965339',7);
    for(let j=0;j<5;j++)m.cyl(lean*(1-j*.035),height-j*.035*height,0,.25,.15,'#643929',7);
    for(let j=0;j<11;j++) {
      const a=j*2.4,r=height*(.32+rand()*.17),h=(j%3)*.92;
      const c=Math.cos(a),b=Math.sin(a);
      const v=(k,y,o=0)=>[lean+r*c*k-b*o,height+y,r*b*k+c*o];
      const base=pick(['#007d61','#176d4a','#449345','#6fa748']);
      const tip=pick(['#80bf47','#55ac51','#429c50']);
      const p1=v(.42,1.27+h*.1),p2=v(.8,.8-h*.47),p3=v(1,-.1-h);
      for(let j of [-1,1]){
        const a=v(.39,.95+h*.1,j*.52),b=v(.79,.42-h*.47,j*.32);
        m.tri(crown,p1,a,base);m.quad(a,p1,p2,b,base);m.tri(b,p2,p3,tip);
        m.tri(a,v(.68,.75-h*.5,j*.49),v(.61,.88-h*.19,j*.15),base);
      }
    }
    place(s,x,0,.06,shade);
    const end=x<0?6.6:3.4;
    shade.quad([0,0,0],[end,0,-3],[end+.13,0,-2.8],[0,0,.28],ink);
    for(let j=0;j<8;j++){
      const t=.785*j;
      shade.quad([end,0,-3],[end+Math.cos(t)*1.4,0,-2.52+Math.sin(t)*1.4],
       [end+Math.cos(t)*3,0,-3+Math.sin(t)*2.3],[end+Math.cos(t)*1.4,0,-3.38+Math.sin(t)*1.4],ink);
    }
  }
  function arrow(x,y,z,size,dir,color) {
    const p=(a,b)=>[x+dir*size*a,y+size*b,z];
    m.quad(p(-.52,.72),p(-.03,.72),p(.53,0),p(.04,0),color);
    m.quad(p(.04,0),p(.53,0),p(-.03,-.72),p(-.52,-.72),color);
  }
  function gate(s) {
    place(s);
    for(const a of [-1,1]) {
      m.box(9.1*a,3.55,0,.75,7.1,1.2,ink);
      m.box(9.1*a,3.15,.62,.25,5.6,.06,lime);
    }
    m.box(0,6.82,0,19,1.95,1.23,ink);
    m.kind=4;
    const type={
      Z:['11111','00001','00010','00100','01000','10000','11111'],
      A:['01110','10001','10001','11111','10001','10001','10001'],
      N:['10001','11001','11001','10101','10011','10011','10001'],
      Q:['01110','10001','10001','10001','10101','10010','01101'],
      R:['11110','10001','10001','11110','10100','10010','10001'],
      U:['10001','10001','10001','10001','10001','10001','01110'],
      S:['01111','10000','10000','01110','00001','00001','11110'],
      H:['10001','10001','10001','11111','10001','10001','10001']
    };
    [...'ZANQA RUSH'].forEach((l,i)=>type[l]?.forEach((line,row)=>[...line].forEach((v,j)=>{
      if(v==='0')return;
      const x=(i*6+j-29)*.189-row*.023,y=6.82+(3-row)*.187;
      m.quad([x,y,.63],[x+.19,y,.63],[x+.19,y+.19,.63],[x,y+.19,.63],i<5?col:lime);
    })));
    for(const d of [-1,1]) for(let i=0;i<3;i++) arrow((7+i*.83)*d,6.82,.65,.85,-d,lime);
    m.kind=0;
  }
  function battlements(s,x) {
    place(s,x);
    m.box(0,3.6,0,4.4,9.5,9.5,'#cf8952');
    m.box(0,8.1,0,4.8,.6,9.7,'#e4a965');
    for(let j=-4;j<=4;j+=2) m.box(0,8.85,j,4.45,1,1.1,'#ce8757');
    if(Math.abs(s%74)<10) {
      m.cyl(0,5,0,4.7,13,'#d6995e',10);
      m.cyl(0,11.6,0,5,.72,'#e7ad6e',10);
      for(let j=0;j<10;j++)m.box(4.4*Math.cos(j*.628),12.5,4.4*Math.sin(j*.628),1.3,1.35,1.2,sand);
    }
  }
  function vault(s) {
    place(s);
    for(const a of [-1,1]) {
      m.box(10*a,2,0,1.35,6.2,2.3,'#d18c54');
      m.tube([10*a,5,0],[6.4*a,8,0],1.45,'#e4ac73',8);
    }
    m.box(0,8.1,0,15,2.25,2.3,'#cf885a');
    m.box(0,9.25,0,15.6,.25,2.5,sand);
    for(let i=-7;i<8;i+=2)m.box(i,9.88,0,1.1,1,2,sand);
  }
  const roadside=(s,edge,h)=>xyz(point(s,edge),h);
  for(let start=0;start<pieces;start+=16) {
    m=new Mesh();shade=new Mesh(6);
    const s0=start*step,s1=s0+16*step;
    for(let i=start;i<start+16;i++) {
      const s=i*step,t=(i+1)*step;
      const a=point(s),b=point(t);
      const v=(p,x,y)=>[p.x-p.fz*x,p.y+y,p.z+p.fx*x];
      const strip=(x,y,xx,yy,color,kind=0)=>{
        m.kind=kind;m.quad(v(a,x,y),v(a,xx,yy),v(b,xx,yy),v(b,x,y),color);
      };
      const gallery=s>=765&&s<940;
      const shore=s<210||s>1700;
      m.place();
      strip(-w,0,w,0,gallery?'#19263d':asphalt,gallery?4:1);
      for(const side of [-1,1]) {
        const edge=w*side,curb=side*(w+.24);
        const curbColor=i%2?col:red;
        strip(edge,0,edge,.25,curbColor);
        strip(edge,.25,curb,.25,curbColor);
        strip(curb,.15,side*(shore&&side<0?16.5:42),.15,gallery?ink:'#cfb395');
        strip(curb,.15,curb,-4,'#c39e74');
        strip(edge-.55*side,.015,edge-.37*side,.015,col,4);
        if(i%3===0)strip(2.9*side,.013,3.03*side,.013,col,4);
        if(gallery) {
          strip(side*9.25,.1,side*9.25,6,'#213051',4);
          strip(side*9.25,6,side*6,8.7,'#193456',4);
          strip(side*6,8.7,0,9,'#132638',4);
          strip(side*9.19,.9,side*9.19,1.13,mint,4);
          strip(side*9.19,1.28,side*9.19,1.34,mint,4);
          if(i%3===1){
            strip(side*9.17,5.96,side*6,8.6,'#4baffd',4);
            strip(side*5.1,8.66,side*3.5,8.74,'#defeff',4);
          }
        } else if(shore&&side<0) {
          strip(-14,.16,-14,.86,'#ede5ca');strip(-14,.87,-14.6,.87,'#fff9dc');
          strip(-14.6,.87,-14.6,-2,'#b49d84');
        } else if(!shore || (s>25&&s<95)) {
          strip(side*9,.19,side*9,.87,i%6<3?'#204157':'#f2e6cf');
          strip(side*9,.87,side*9.4,.87,col);
        }
      }
      m.kind=0;
      if(gallery)continue;
      for(const side of [-1,1]) {
        if(shore&&side===-1) {
          if(i%6===3)palm(s,-11.5,6+rand()*4);
          continue;
        }
        if(s>360&&s<592&&side===-1){if(i%3===0)battlements(s,-14.7);continue;}
        if(i%4===1 && !(s>1640&&side===-1)) {
          const dist=16+rand()*3;
          const height=(s>290&&s<740?4:6)+rand()*10;
          place(s,dist*side,side*-Math.PI/2,-1.6);
          buildHouse(m,i*37+side,10+rand()*3.6,height+1.65,7+rand()*3);
        }
        if((i+(side>0?0:4))%9===0) palm(s,11.8*side,6.2+rand()*4.8);
        else if(i%11===2){
          place(s,side*9.79);
          m.cyl(0,3.8,0,.085,7.5,ink,5);
          m.tube([0,7.54,0],[-side*1.9,7.54,0],.074,ink,5);
          m.box(-1.75*side,7.49,0,.89,.16,.39,ink);
          m.box(-1.75*side,7.38,0,.8,.08,.29,col);
          m.box(.55*side,5.35,0,1,2.4,.09,side===1?red:'#0a9499');
          m.kind=4;arrow(.55*side,5.35,.07,.57,-side,col);m.kind=0;
        }
      }
      const bend=Sim.curve(s+6);
      if(Math.abs(bend)>.0108&&i%3===0) {
        const dir=Math.sign(bend);
        place(s,-9.47*dir,-dir*.36);
        m.box(0,1.64,0,2.2,1.44,.14,ink);
        m.kind=4;arrow(-.43,1.66,.085,.79,dir,lime);arrow(.43,1.66,.085,.79,dir,lime);m.kind=0;
      }
    }
    if(s0===0) {
      gate(0);m.place();m.kind=4;
      for(let i=0;i<32;i++)for(let j=0;j<3;j++) {
        const x=-8+i*.5,z=j*.5;
        m.quad([x,.025,z],[x+.5,.025,z],[x+.5,.025,z+.5],[x,.025,z+.5],(i+j)%2?col:ink);
      }
      m.kind=0;
    }
    for(const s of [348,556]) if(s>=s0&&s<s1)vault(s);
    for(const s of [112,627,1230,1825]) if(s>=s0&&s<s1){
      place(s,24.6);buildTower(m);
    }
    for(const tile of Sim.tiles) if(tile.s>=s0&&tile.s<s1) {
      place(tile.s,tile.x,0,.038);
      m.kind=5;
      for(const [w,c] of [[1.38,mint],[1,ink],[.68,'#8affe6']]){
        const y=.016*(1.5-w);
        m.quad([-w,y,0],[0,y,-w*1.5],[w,y,0],[0,y,w*1.5],c);
      }
      m.kind=0;
    }
    groups.push({s:(s0+s1)/2,model:upload(m),shade:shade.data.length?upload(shade):null});
  }
  return {terrain,groups};
}
