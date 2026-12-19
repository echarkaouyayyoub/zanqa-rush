// Original, procedural set dressing for the fictional route. All measurements
// are in metres. A local seed leaves the street layout and other plants alone.
function coastRandom(seed) {
  let n=Math.imul(seed,2654435761);
  return ()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);
}

// Raised beds sit on the sloped promenade. The slanted inner edge meets the
// soil explicitly, so the two materials never occupy the same plane.
function coastBed(m,width,length,top) {
  const ring=(inset,y)=>[[-1,-1],[-1,1],[1,1],[1,-1]]
    .map(([x,z])=>[x*(width*.5-inset),y,z*(length*.5-inset)]);
  const base=ring(0,.05),rim=ring(0,top),soil=ring(.115,top-.028);
  for(let i=0;i<4;i++) {
    const j=(i+1)%4;
    m.quad(base[i],base[j],rim[j],rim[i],'#b99c79');
    m.quad(rim[i],rim[j],soil[j],soil[i],'#e1cfac');
  }
  m.kind=31;
  m.quad(...soil,'#674932');
}

// Two ranks of fleshy, folded blades. Younger leaves stand close to upright.
function coastAgave(m,rand,x,y,z,size) {
  m.kind=30;
  const phase=rand()*6.28;
  for(let i=0;i<13;i++) {
    const a=phase+i*2.4,c=Math.cos(a),s=Math.sin(a),age=i/13;
    const reach=(.18+age*.76)*size,rise=(1.32-age*.98+rand()*.25)*size;
    const p=(r,h,w=0)=>[x+c*r-s*w,y+h,z+s*r+c*w];
    const tip=p(reach,rise),base=p(0,-.025),fold=p(reach*.4,rise*.58,.027*size);
    const color=i%2?'#417762':'#5f8e6d';
    m.tri(base,p(reach*.33,rise*.47,-.19*size),tip,color);
    m.tri(base,tip,fold,'#7fa57c');
    m.tri(fold,tip,p(reach*.32,rise*.51,.2*size),'#95ad74');
  }
}

// The caller has aligned the local frame at the tree's foot.
function buildPalm(m,s,x,height) {
  const kind=m.kind,rand=coastRandom(Math.round(100*s)+(x<0?119:479));
  const shore=x<0&&(s<210||s>1700);
  coastBed(m,shore?1.94:1.48,shore?3.48:2.32,.32);
  if(shore||rand()<.27)coastAgave(m,rand,.11,.29,.86,shore?.67:.46);
  if(shore)coastAgave(m,rand,-.19,.29,-1,.51);
  // The base flares, the trunk bows, and the cut frond bases thicken the neck.
  const angle=rand()*Math.PI*2,lean=height*(.05+.091*rand());
  const breadth=.86+rand()*.32;
  const axis=y=>{
    const t=y/height,d=lean*t*(1.7-.7*t);
    return [Math.cos(angle)*d,y,Math.sin(angle)*d];
  };
  m.kind=31;
  let previous;
  for(const [y,r,color] of [[.14,.36], [.71,.26,'#7b5740'],
    [height*.40,.208,'#a07b55'], [height*.78,.19,'#937153'],
    [height-.81,.25,'#815739'], [height-.28,.39,'#65412b'], [height,.255,'#513420']]) {
    const ring=Array.from({length:7},(_,i)=>{
      const a=angle+i*2*Math.PI/7;
      return add(axis(y),[Math.cos(a)*r*breadth,0,Math.sin(a)*r*breadth]);
    });
    if(previous)for(let i=0;i<7;i++) {
      const j=(i+1)%7;
      m.quad(previous[i],ring[i],ring[j],previous[j],color);
      if(y===height) {
        const a=angle+(i+.5)*2*Math.PI/7;
        const edge=add(axis(y),[.62*Math.cos(a),-.56-.45*rand(),.62*Math.sin(a)]);
        m.tri(ring[i],ring[j],edge,i%2?'#947046':'#8e592f');
      }
    }
    previous=ring;
  }
  // Integrate a changing stem angle along each frond. Its paired leaflets
  // sweep forward along the tangent and fold down on either side of the rib.
  const crown=axis(height),radius=2.32+.17*height+rand()*.49;
  const colors=['#466331','#386337','#3e7642','#61803a','#738c41','#8d9b44'];
  const count=shore?17:15,segments=shore?11:8;
  m.kind=30;
  for(let j=0;j<count;j++) {
    const age=(j+rand()*.55)/count,a=angle+j*2.4+rand()*.22;
    const c=Math.cos(a),b=Math.sin(a),twist=(rand()-.5)*.65;
    const pitch=1.53-1.38*age,curve=.76+1.57*age;
    const length=radius*(.78+.32*Math.sin(age*Math.PI)+.13*rand());
    const width=(.47+.18*rand())*(shore?1:.93);
    const frond=(t,w=0,drop=0)=>{
      const bend=pitch-curve*t;
      const r=(Math.sin(pitch)-Math.sin(bend))*length/curve;
      const h=(Math.cos(bend)-Math.cos(pitch))*length/curve;
      const side=twist*t*t+w;
      return add(crown,[c*r-b*side,h-drop,b*r+c*side]);
    };
    const tone=Math.max(0,Math.min(4,Math.floor((1-age)*4+rand()-.15)));
    let start=crown;
    for(let k=0;k<segments;k++) {
      const t=(k+.5)/segments,end=frond((k+1)/segments);
      const span=width*(.2+.8*Math.sin(Math.PI*t)**.7);
      for(const side of [-1,1]) {
        const w=span*(.84+rand()*.29);
        const tip=frond(t+.115*(1-t)+.029,w*side,w*(.28+.39*rand()));
        const color=colors[tone+(rand()<.36+t*.28?1:0)];
        if(side>0)m.tri(start,tip,end,color);else m.tri(start,end,tip,color);
      }
      start=end;
    }
  }
  m.kind=kind;
}

// Small overlapping leaves break up the contours of each clipped shrub.
function coastShrub(m,rand,x,y,z,radius) {
  const angle=rand()*6.28,peak=[x,y+radius*1.04,z],base=[x,y-.32*radius,z];
  const belt=Array.from({length:7},(_,i)=>{
    const a=angle+i*Math.PI*2/7,r=radius*(.85+rand()*.23);
    return [x+r*Math.cos(a),y+r*(.25+rand()*.45),z+r*Math.sin(a)];
  });
  m.kind=30;
  for(let i=0;i<7;i++) {
    const v=belt[i],w=belt[(i+1)%7];
    m.tri(base,v,w,i%2?'#354e2b':'#355535');
    m.tri(peak,w,v,i%2?'#577638':'#637e43');
    m.tri(v,add(w,[0,-.12,0]),add(v,[.12,.14,-.11]),i%2?'#87943a':'#708543');
  }
}

function buildVerge(m,s,i,side,shore) {
  if(Math.abs(s-348)<5||Math.abs(s-556)<5||Math.abs(s-767)<6||
      Math.abs(s-941)<6||s<6||s>Sim.length-6)return;
  // Offset beds from the regularly spaced trees, lamps, city gates and signs.
  const seaward=side<0&&shore;
  if(seaward?i%12!==0:(i+(side>0?0:4))%18!==4)return;
  if(!seaward&&i%11===2)return;
  const kind=m.kind,rand=coastRandom(i*3+side);
  const p=Sim.point(s,side*(seaward?11.56:10.99));
  m.place(xyz(p),p.yaw,p.slope);
  m.kind=0;
  coastBed(m,1.67,4.38,.51);
  coastAgave(m,rand,-.14,.48,1.36,.57+rand()*.18);
  coastShrub(m,rand,.03,.49,-1.17,.63);
  coastShrub(m,rand,.06,.49,-.16,.69+rand()*.19);
  m.kind=kind;
  m.place();
}

// Street furniture sits off the driving envelope, with slatted timber, metal
// legs, fasteners and bins. Independent seed/pattern leaves the city lots intact.
function coastFurniture(m,s,i,side,shore){
  const sea=shore&&side<0;
  if(sea?i%15!==8:(i+(side>0?0:9))%27!==7)return;
  if([0,348,556,767,941].some(g=>Math.abs(s-g)<13)||s>Sim.length-12)return;
  const p=Sim.point(s,side*(sea?13.13:12.45));
  const kind=m.kind;
  m.place(xyz(p,.155),p.yaw,p.slope);
  m.kind=23;
  const grey='#303c3d',wood='#988163',wood2='#ba9871';
  for(const z of [-.68,.68]){
    m.box(-.12,.24,z,.075,.48,.095,grey);
    m.box(.20,.29,z,.075,.58,.095,grey);
    m.box(.04,.43,z,.52,.058,.083,grey);
    m.box(.24,.685,z,.075,.43,.083,grey);
  }
  for(let j=0;j<4;j++){
    const x=-.17+j*.116;
    m.box(x,.485,0,.092,.043,1.70,j%2?wood:wood2);
    m.box(.26,.64+j*.10,0,.048,.078,1.70,j%2?wood2:wood);
  }
  for(const z of [-.78,.78]){
    m.tube([-.27,.50,z],[-.27,.69,z],.025,grey,6);
    m.tube([-.27,.69,z],[.27,.69,z],.025,grey,6);
  }
  const z=1.32;
  m.cyl(.07,.34,z,.24,.67,'#475451',10);
  m.cyl(.07,.68,z,.264,.055,'#273439',10);
  m.cyl(.07,.714,z,.15,.015,'#151d23',10);
  m.kind=kind;m.place();
}

// Five-sided, irregular blocks of armour stone. Their bases always extend
// below the waterline and their tops are individually tilted and weathered.
function coastRocks(m,rand,x,z,radius,height) {
  const color=['#827263','#6c6359','#665952','#93816b'][Math.floor(rand()*4)];
  const a=rand()*6.28,tip=[x,-1.5+height,z],width=radius*(.58+.37*rand());
  const bottom=[],top=[];
  for(let i=0;i<5;i++) {
    const t=a+i*2*Math.PI/5,d=radius*(.86+rand()*.25);
    const u=Math.cos(t)*d,v=Math.sin(t)*width;
    bottom.push([x+u,-2.35,z+v]);
    top.push([x+u*.67,-1.5+height*(.51+rand()*.46),z+v*.7]);
  }
  for(let i=0;i<5;i++) {
    const j=(i+1)%5;
    m.quad(bottom[i],top[i],top[j],bottom[j],color);
    m.tri(top[i],tip,top[j],color);
  }
}

function coastLand(m,rand) {
  m.kind=31;
  // Trace the curved sea wall all the way around the two headlands. Land
  // overlaps the paving from below and has a short bevel down into the water.
  const edge=[[-14,-960],[-9,-397],[-48,-293],[-45,-258],[-21,-236]];
  for(let i=70;i>=-70;i-=2) {
    const p=Sim.point(i*Sim.length/640,-14.32);
    edge.push([p.x,p.z]);
  }
  edge.push([28,222],[15,239],[-16,253],[-31,274],[-8,365],[0,960]);
  for(let i=1;i<edge.length;i++) {
    const [u,v]=edge[i-1],[x,z]=edge[i];
    m.quad([u,-.72,v],[x,-.72,z],[1000,-.72,z],[1000,-.72,v],'#bda47c');
    m.quad([u-2,-2,v],[x-2,-2,z],[x,-.72,z],[u,-.72,v],'#816e59');
  }
  // Scattered groynes and outcrops, leaving stretches of calm open water.
  for(const s of [-195,-163,-107,-69,-13,21,83,124,155,186,207]) {
    for(let i=0;i<6;i++) {
      const p=Sim.point(s+rand()*14-7,-16-rand()*6);
      coastRocks(m,rand,p.x,p.z,1.5+rand()*2.6,.5+rand()*1.39);
    }
  }
  // Two continuous ridgelines, with foothills, folds and coastal cliffs.
  // The western sector remains open to the Atlantic.
  for(let layer=0;layer<2;layer++) {
    let last;
    const steps=128;
    for(let j=0;j<=steps;j++) {
      const t=j/steps,a=4.72*(t-.5),b=a+layer*1.61;
      const relief=1+.36*Math.sin(b*7)+.21*Math.sin(b*15)+.1*Math.cos(b*38);
      const h=(layer?49:21)*relief*(.35+.65*Math.sin(t*Math.PI)**.42)+rand()*3.8;
      const offset=layer*94+5*Math.sin(a*27)+rand()*4;
      const p=(d,y)=>[209+Math.cos(a)*(325+offset+d),y,Math.sin(a)*(355+offset+d)];
      const row=[p(-10,-2),p(8,h*(.44+rand()*.14)),p(38,h),p(66,-2)];
      if(last) {
        const slopes=layer?['#938f85','#859291','#868b88']:['#a08b63','#888660','#82765b'];
        for(let i=0;i<3;i++)m.quad(last[i],row[i],row[i+1],last[i+1],slopes[i]);
      }
      // Small clusters of whitewashed buildings give the hills a scale.
      if(!layer&&j%19===4) {
        m.kind=0;
        for(let k=0;k<6;k++) {
          const [x,,z]=p(-5-rand()*9);
          const high=3+rand()*9;
          m.box(x+rand()*24-12,high*.5-2,z+rand()*25-12,5+rand()*9,high,6+rand()*7,
            ['#c5946e','#ebdabe','#e8c79a'][k%3],-.17*k);
        }
        m.kind=31;
      }
      last=row;
    }
  }
}

function coastBoat(m,x,z,angle,length,paint,fishing=false) {
  m.place([x,-1.5,z],angle);
  m.kind=0;
  const p=(x,y,z=0)=>[x*length,y*length,z*length];
  // Hull stations describe the sheer line, the narrower waterline and the
  // changing beam from the transom to the bow. The stripe follows the deck.
  const stations=[[-.48,.12,.096],[-.32,.108,.144],[.1,.102,.156],[.34,.116,.092]];
  const profile=[...stations,[.52,.14,0],...stations.slice().reverse().map(([x,y,z])=>[x,y,-z])];
  const navy='#223b48',cream='#e5e1cb';
  const hull=profile.map(([a,b,d])=>[p(a*.88,-.052,d*.62),p(a,b-.022,d),p(a,b,d)]);
  for(let i=0;i<hull.length;i++) {
    const [a,b,c]=hull[i],[d,e,f]=hull[(i+1)%hull.length];
    m.quad(a,b,e,d,paint);
    m.quad(b,c,f,e,cream);
    m.tri(p(0,.113),f,c,cream);
  }
  const box=(x,y,z,w,h,d,c)=>m.box(...p(x,y,z),...p(w,h,d),c);
  const mast=(x,low,high)=>{
    m.quad(p(x-.006,low),p(x+.006,low),p(x+.006,high),p(x-.006,high),navy);
    m.quad(p(x,low,-.006),p(x,low,.006),p(x,high,.006),p(x,high,-.006),navy);
  };
  if(fishing) {
    box(.12,.163,0,.25,.115,.223,cream);
    box(.12,.244,0,.246,.052,.217,navy);
    box(.12,.277,0,.286,.019,.25,cream);
    box(.067,.311,0,.049,.062,.054,paint);
    mast(.165,.264,.51);
    mast(-.227,.11,.38);
    m.tube(p(-.227,.195),p(-.443,.332),.073,navy,4);
    m.tube(p(-.227,.357),p(-.443,.332),.042,navy,4);
  } else {
    box(-.03,.133,0,.31,.06,.156,cream);
    box(-.032,.165,0,.246,.018,.143,navy);
    mast(.044,.112,1.28);
    // Curved canvas, separate mainsail and jib, broad seam near the foot.
    for(const side of [-1,1]) {
      const sheet=(t,w)=>{
        const rise=side<0?1.02:.83;
        const spread=side<0?.426:.392;
        const luff=side<0?.031:.063+.023*(1-t);
        return p(luff+spread*side*(1-t)*w,.217+rise*t-(side>0?.067:0),
          (.073*Math.sin(Math.PI*w)+.075*w)*(1-t));
      };
      for(let i=0;i<3;i++) {
        const a=i/3,b=(i+1)/3;
        m.quad(sheet(0,a),sheet(0,b),sheet(.058,b),sheet(.058,a),paint);
        m.tri(sheet(.058,a),sheet(.058,b),sheet(1,0),i===1?'#efe9d1':'#e1ddca');
      }
    }
    m.tri(p(.044,1.278),p(.044,1.24),p(-.074,1.263,.062),'#d5422e');
  }
  m.place();
}

// A breakwater, fishing quay and a striped harbour light on its northern tip.
function coastHarbour(m,rand) {
  m.kind=31;
  m.box(-102,-.54,171,8.4,3.6,110,'#8c806e');
  m.box(-29,-.73,222,138,3.72,10.2,'#97836b');
  m.box(-102,1.38,171,8.65,.26,110,'#d7b891');
  m.box(-29,1.24,222,138,.24,10.34,'#d7b891');
  for(let i=0;i<34;i++)coastRocks(m,rand,-106-rand()*3,115+i*3.45,3.6+rand()*2,1.2+rand()*1.62);
  for(let i=0;i<14;i++)coastRocks(m,rand,-98+i*9,228+rand()*3,4+rand()*4,1.6+rand());
  m.kind=0;
  const white='#eedfc1',red='#c34b35',iron='#35464c';
  m.place([-102,1.5,121]);
  const ring=(r,y)=>Array.from({length:12},(_,i)=>[r*Math.cos(i*Math.PI/6),y,r*Math.sin(i*Math.PI/6)]);
  let last=ring(2.9,-.05);
  for(const [r,y,color] of [[2.9,.79,iron],[2.54,.9,white],[2.21,5.9,white],
    [1.96,9.7,red],[1.73,13.4,white],[2.46,14.11,red],[2.46,14.38,iron]]) {
    const row=ring(r,y);
    for(let j=0;j<12;j++)m.quad(last[j],row[j],row[(j+1)%12],last[(j+1)%12],color);
    last=row;
  }
  m.cyl(0,14.92,0,1.42,1.12,iron,10);
  m.cyl(0,16.18,0,1.26,1.48,'#ffe399',10);
  m.cyl(0,16.95,0,1.53,.24,iron,10);
  const roof=ring(1.49,17.06);
  for(let j=0;j<12;j++) {
    const t=j*Math.PI/6;
    if(j%2===0)m.box(1.23*Math.cos(t),16.17,1.23*Math.sin(t),.13,1.6,.14,iron);
    m.tri(roof[j],[0,18.14,0],roof[(j+1)%12],red);
  }
  m.cyl(0,18.8,0,.078,1.65,iron,5);
  for(let i=0;i<3;i++)m.box(2.33-.26*i,3.61+3.8*i,0,.26,1.29,.57,iron);
  m.place();
  // Warehouses and a loading jib are visible above the quay on the last bend.
  for(let i=0;i<6;i++) {
    const x=-74+i*15,h=4+rand()*4;
    m.box(x,1.2+h*.5,222,13,h,8,i%2?white:'#ca9365');
    m.box(x,1.27+h,222,13.28,.28,8.34,iron);
    m.box(x,3.3,217.91,6,4,.23,'#556265');
  }
  m.place([-92,1.25,222]);
  const ochre='#bc7433';
  for(const a of [-1,1])for(const b of [-1,1])
    m.tube([a*2.7,0,b*2.6],[a*.85,9,b*.95],.32,ochre,4);
  m.box(0,9.6,0,4.8,2.4,7,iron);
  m.box(0,11.1,-2.46,2.81,1.21,2.64,white);
  m.tube([0,10,0],[0,18.4,-15.2],.41,ochre,4);
  m.tube([0,10,2.8],[0,17.7,1.9],.29,ochre,4);
  m.tube([0,17.7,1.9],[0,18.4,-15.2],.086,iron,4);
  m.tube([0,18.4,-15.2],[0,8,-15.2],.072,iron,4);
  m.place();
}

function buildHorizon(m) {
  const kind=m.kind,rand=coastRandom(501);
  m.place();
  m.kind=2;
  m.quad([-1300,-1.5,-1500],[-1300,-1.5,1500],[580,-1.5,1500],[580,-1.5,-1500],'#187d93');
  coastLand(m,rand);
  coastHarbour(m,rand);
  for(const boat of [
    [-101,-283,.83,12,'#95452e'],[-55,-208,-.18,9,'#254456'],
    [-152,-179,.45,13,'#27516a'],[-87,-108,.98,8.7,'#bd5d37'],
    [-183,-54,.07,12,'#c59048'],[-73,-3,.98,11.3,'#30516a'],
    [-134,35,.43,8.2,'#547070'],[-217,90,.22,13.6,'#354f69'],
    [-61,102,1.21,9.7,'#ad472c'],[-184,173,.77,11,'#a88957'],
    [-59,172,1.29,14,'#357277',true],[-77,199,.44,11,'#b44a34',true],
    [-36,207,.05,14,'#1c4353',true],[-113,-20,.57,17,'#215470',true]
  ])coastBoat(m,...boat);
  m.kind=kind;
  m.place();
}
