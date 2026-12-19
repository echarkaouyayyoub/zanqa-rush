const noiseGL=`
float hash(vec2 v){
  vec3 p=fract(vec3(v.xyx)*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float noise(vec2 v){
  vec2 p=floor(v),t=fract(v);t=t*t*(3.-2.*t);
  return mix(mix(hash(p),hash(p+vec2(1,0)),t.x),
             mix(hash(p+vec2(0,1)),hash(p+vec2(1)),t.x),t.y);
}
`;

// Orthographic projection along the late-afternoon sun, onto the XZ plane.
// The depth is the highest sun-facing point seen along each ray, in 1/6 m
// units. Rasterize the static city once. Moving cars sample it every frame.
function sunlight(size,cityBounds=null) {
  // Route-local projection for the real map; cover the displayed corridor
  // rather than wasting shadow texels on the whole municipal data extract.
  let projection=[72,360,640];
  if(cityBounds){
    const [x0,z0,x1,z1]=cityBounds,span=Math.max(x1-x0,z1-z0)+220;
    projection=[span/2-(x0+x1)/2,span/2-(z0+z1)/2,span];
  }else if(Sim.map){
    const route=Sim.map.route;
    const xs=route.map(p=>p[0]),zs=route.map(p=>p[2]);
    const x0=Math.min(...xs)-420,x1=Math.max(...xs)+420,z0=Math.min(...zs)-420,z1=Math.max(...zs)+420;
    const span=Math.max(x1-x0,z1-z0);
    projection=[span/2-(x0+x1)/2,span/2-(z0+z1)/2,span];
  }
  const pixels=new Uint8Array(size*size), [offsetX,offsetZ,span]=projection,scale=size/span;
  function cast(mesh) {
    const a=mesh.data;
    if(a[9]===2)return; // Ocean, distant hills and boats outside the city.
    for(let i=0;i<a.length;i+=30){
      const k=a[i+9];
      if(k===1||k===5||k===6||k===25||k===26)continue;
      const ha=a[i+1],hb=a[i+11],hc=a[i+21];
      const x=(a[i]+ha*(.83/.52)+offsetX)*scale-.5,y=(a[i+2]-ha*(.34/.52)+offsetZ)*scale-.5;
      const bx=(a[i+10]+hb*(.83/.52)+offsetX)*scale-.5,by=(a[i+12]-hb*(.34/.52)+offsetZ)*scale-.5;
      const cx=(a[i+20]+hc*(.83/.52)+offsetX)*scale-.5,cy=(a[i+22]-hc*(.34/.52)+offsetZ)*scale-.5;
      const x0=Math.max(0,Math.ceil(Math.min(x,bx,cx))),x1=Math.min(size-1,Math.floor(Math.max(x,bx,cx)));
      const y0=Math.max(0,Math.ceil(Math.min(y,by,cy))),y1=Math.min(size-1,Math.floor(Math.max(y,by,cy)));
      const area=(bx-x)*(cy-y)-(cx-x)*(by-y);
      if(x0>x1||y0>y1||Math.abs(area)<.0001)continue;
      const du=(cy-y)/area,dv=(y-by)/area;
      for(let row=y0;row<=y1;row++){
        let u=(x0-x)*du-(row-y)*(cx-x)/area,v=(x0-x)*dv+(row-y)*(bx-x)/area;
        for(let col=x0;col<=x1;col++,u+=du,v+=dv){
          if(u<-.000001||v<-.000001||u+v>1.000001)continue;
          const h=Math.min(255,Math.round((ha+u*(hb-ha)+v*(hc-ha)+4)*6)),id=row*size+col;
          if(h>pixels[id])pixels[id]=h;
        }
      }
    }
  }
  return {cast,pixels,projection};
}

// Seamless macro mottling, aggregate, eroded chips and fine grit. Mipmaps
// filter the high frequencies in the distance, including while the car moves.
function surfaceGrain(size=512) {
  const pixels=new Uint8Array(size*size*4);
  let seed=112063;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const field=Float32Array.from({length:size*size},random);
  const bands=new Float32Array(size*size);
  for(let step=64;step>=2;step/=2){
    const weight=Math.pow(step/64,.56);
    const at=(x,y)=>field[(y%size)*size+x%size];
    for(let y=0;y<size;y++){
      const iy=y-y%step,b=(y-iy)/step,t=b*b*(3-2*b);
      for(let x=0;x<size;x++){
        const ix=x-x%step,a=(x-ix)/step,u=a*a*(3-2*a);
        const left=at(ix,iy)*(1-t)+at(ix,iy+step)*t;
        const right=at(ix+step,iy)*(1-t)+at(ix+step,iy+step)*t;
        bands[y*size+x]+=(left*(1-u)+right*u-.5)*weight;
      }
    }
  }
  for(let i=0;i<field.length;i++){
    const value=field[i],next=field[(i+1)%field.length],down=field[(i+size)%field.length];
    pixels[i*4]=Math.max(0,Math.min(255,128+bands[i]*157));
    pixels[i*4+1]=Math.round((value*.54+next*.24+down*.22)*255);
    pixels[i*4+2]=value>.94?Math.floor(120+135*next):value<.13?0:64;
    pixels[i*4+3]=Math.floor(256*random());
  }
  return pixels;
}

// Shared with Godot via tools/bake.mjs. Coordinates for road strips are
// (lateral offset, race distance, height). The other meshes use world metres.
const cityGL=`
float dayLight(vec3 p,float facing){
  vec2 uv=(p.xz+vec2(.83,-.34)*(p.y/.52)+sunProjection.xy)/sunProjection.z;
  if(any(lessThan(uv,vec2(.001)))||any(greaterThan(uv,vec2(.999))))return 1.;
  vec2 pixels=uv*vec2(textureSize(sunMap,0))-.5;
  ivec2 a=ivec2(floor(pixels));
  vec2 f=fract(pixels);
  float front=(p.y+4.+.15+.23*(1.-facing))*(6./255.);
  vec4 depths=vec4(texelFetch(sunMap,a,0).r,texelFetch(sunMap,a+ivec2(1,0),0).r,
                   texelFetch(sunMap,a+ivec2(0,1),0).r,texelFetch(sunMap,a+ivec2(1,1),0).r);
  vec4 lit=vec4(1.)-smoothstep(vec4(front),vec4(front+.0065),depths);
  float result=mix(mix(lit.x,lit.y,f.x),mix(lit.z,lit.w,f.x),f.y);
  return mix(result,1.,cityMode*.38*smoothstep(1.4,4.,sunProjection.z/float(textureSize(sunMap,0).x)));
}
float inTunnel(float s){
  return (1.-isRealMap)*smoothstep(764.,773.,s)*(1.-smoothstep(935.,944.,s));
}
float mortar(vec2 coord, float width){
  vec2 d=abs(fract(coord+.5)-.5);
  vec2 fw=clamp(fwidth(coord),vec2(.002),vec2(.5));
  vec2 lines=(vec2(1.)-smoothstep(vec2(width),fw+vec2(width),d))*min(vec2(1.),width/fw);
  return max(lines.x,lines.y);
}
vec3 streetColor(float kind,vec3 p,vec3 base,vec3 n,vec3 v,vec3 route,float sun,float diffuse,float distanceEye){
  vec3 skyFill=vec3(.47,.54,.66)+vec3(.12,.115,.10)*n.y;
  vec3 direct=vec3(.67,.556,.40)*diffuse*sun;
  skyFill=mix(skyFill,vec3(.52,.57,.63)+vec3(.1,.095,.075)*n.y,cityMode);
  direct=mix(direct,vec3(.76,.64,.50)*diffuse*sun,cityMode);
  vec3 light=skyFill+direct;
  float q=abs(route.x);
  float s=route.y;
  float h=route.z;
  vec2 road=route.xy;
  float gallery=inTunnel(s);
  float overhead=abs(fract((s-772.02)/8.96+.5)-.5);
  float lamp=1.-smoothstep(.13,.53,overhead);
  float grazing=pow(max(0.,1.-dot(v,n)),4.);
  // Intersection meshes have independent local UVs. Use a seamless metric
  // asphalt texture and restrained polished sheen over the whole street grid.
  if(cityMode>.5&&(kind==1.||kind==25.)){
    vec4 broad=texture(surfaceMap,p.xz*.043);
    vec4 aggregate=texture(surfaceMap,p.xz*.47);
    vec4 fine=texture(surfaceMap,p.xz*1.63);
    float grain=(aggregate.g-.5)*.19+(aggregate.b-.25)*.055+(fine.a-.5)*.085;
    float weatherPatch=(broad.r-.5)*.079+(aggregate.r-.5)*.046;
    vec3 asphalt=base+vec3(.022,.020,.018)+grain+weatherPatch;
    if(kind==25.)asphalt=mix(base*(.92+.19*broad.r),vec3(.28,.27,.25),smoothstep(.61,.85,aggregate.a*.45+fine.g*.55)*.85);
    return asphalt*light+vec3(.082,.102,.125)*grazing*(.7+.5*broad.r);
  }
  if(kind==1.||kind==25.){
    // A faded bituminous binder with wheel-polished bands, tar repairs and grit.
    vec4 broad=texture(surfaceMap,p.xz*.047);
    vec4 chips=texture(surfaceMap,road*.315);
    vec4 grit=texture(surfaceMap,p.xz*1.17);
    float ground=(chips.g-.5)*.31+(chips.b-.25)*.086+(grit.a-.5)*.11;
    float patchiness=(broad.r-.5)*.105+(chips.r-.5)*.036;
    float laneWidth=mix(5.8,max(2.8,roadHalf),isRealMap);
    float lane=abs(mod(route.x+laneWidth*.5,laneWidth)-laneWidth*.5);
    float wear=1.-smoothstep(.04,.55,abs(lane-.93));
    float seam=abs(fract((q+.04*broad.r)/laneWidth+.5)-.5)*laneWidth;
    float joinLine=(1.-smoothstep(.009,.026+min(.1,distanceEye*.0006),seam))*.023;
    float halfWidth=mix(8.6,roadHalf,isRealMap);
    float margin=smoothstep(halfWidth-1.8,halfWidth-.08,q);
    float exposure=.76+.24*smoothstep(0.,.9,halfWidth+.01-q);
    float scuff=(.008+.028*broad.r)*wear;
    vec3 asphalt=base+vec3(.024,.023,.02)+ground+patchiness-scuff-joinLine;
    // Weathered transverse repairs with an irregular joint and dark tar seal.
    float district=floor(s/33.);
    float repair=smoothstep(.61,.8,hash(vec2(district,8.)));
    float joint=abs(fract((s+.39*(chips.r-.5)+.24*sin(route.x*.61))/33.+.5)-.5)*33.;
    float scar=repair*(1.-smoothstep(.022,.052+min(.15,distanceEye*.001),joint));
    float resurfaced=repair*(1.-smoothstep(.65,1.35,joint));
    asphalt+=resurfaced*(.033+.025*(broad.r-.5))-scar*.047;
    asphalt+=.025*(chips.b-.3)*smoothstep(halfWidth-2.,halfWidth-.2,q);
    asphalt+=margin*(.016+.04*chips.r)*vec3(.96,.78,.62);
    if(kind==25.){
      float lost=smoothstep(.58,.84,chips.a*.36+broad.r*.24+chips.g*.4);
      asphalt=mix(base*(.87+.19*chips.r),vec3(.31,.30,.26),lost*.95)+ground;
    }
    vec3 shade=vec3(.32,.437,.565)+vec3(.18,.206,.24)*lamp;
    vec3 c=asphalt*mix(light,shade,gallery)*exposure;
    c+=mix(vec3(.115,.134,.152),vec3(.032,.075,.13),gallery)*grazing*(.65+.55*broad.r+.11*wear);
    vec2 offset=vec2((q-4.30)*.6,overhead*2.25);
    float stripLight=exp(-dot(offset,offset));
    c+=gallery*stripLight*vec3(.068,.102,.135)*(.6+chips.g);
    c+=gallery*pow(margin,3.)*vec3(.015,.09,.112);
    return c;
  }
  if(kind==28.){
    float panel=mortar(vec2(s/2.9865,(h+max(0.,9.25-q))*.59),.015);
    vec3 glaze=mix(vec3(.39,.485,.6),base,.42);
    vec3 c=glaze*(.38+.3*lamp-panel*.35+.07*texture(surfaceMap,road*.35).r);
    c+=vec3(.18,.28,.35)*lamp*smoothstep(4.,8.,h);
    c+=vec3(.01,.32,.38)*exp(-2.8*abs(h-1.2));
    return c*(.6+.4*smoothstep(.02,.85,h));
  }
  vec2 wall=vec2(p.x+.7*p.z,p.y);
  vec2 plane=abs(n.y)>.72?p.xz:(abs(n.x)>.72?p.zy:p.xy);
  if(cityMode>.5&&(kind==26.||kind==27.)){
    vec4 dust=texture(surfaceMap,plane*.25);
    vec2 tile=kind==26.?p.xz/vec2(.63,.82):plane/vec2(.84,.28);
    tile.y+=.5*mod(floor(tile.x),2.);
    float seam=mortar(tile,.018);
    float stain=.92+.16*dust.r+.08*(dust.a-.5);
    return base*(stain-.23*seam)*light;
  }
  if(kind==26.||kind==27.){
    vec4 dust=texture(surfaceMap,road*.23);
    vec2 tile=kind==26.?vec2(route.x/.62,s/.82):vec2(route.x*.78+h*2.,s/2.9865);
    tile.y+=.5*mod(floor(tile.x),2.);
    float seam=mortar(tile,.017);
    float stain=.92+.13*dust.r+.076*(dust.a-.5)+.06*(texture(surfaceMap,floor(tile)/512.).a-.5);
    float edgeAO=kind==26.?smoothstep(.15,1.,q-mix(8.6,roadHalf,isRealMap)):smoothstep(.0,.28,h);
    return base*(stain-.28*seam)*(.77+.23*edgeAO)*mix(light,vec3(.27,.44,.56),gallery);
  }
  if(kind==22.){
    vec3 r=reflect(-v,n);
    float f=smoothstep(-.14,.66,r.y);
    vec3 sky=mix(vec3(.77,.72,.64),vec3(.28,.56,.77),f);
    float opposite=smoothstep(.3,.5,texture(surfaceMap,wall*.031).r)*(.5+.5*(1.-f));
    sky*=1.-.57*opposite;
    vec3 glass=mix(base*(.76+.6*sun),sky,(.1+.48*f+.28*grazing)*(.6+.4*sun));
    if(cityMode>.5)glass=mix(base*vec3(.42,.57,.72),sky*vec3(.66,.78,.92),(.19+.55*f+.24*grazing)*(.72+.28*sun));
    return glass;
  }
  vec4 grit=texture(surfaceMap,plane*.33);
  vec3 albedo=base;
  if(kind==21.||kind==29.){
    vec4 weather=texture(surfaceMap,plane*vec2(.1,.049));
    float stain=(weather.r-.5)*.16+(grit.r-.5)*.085+(grit.a-.5)*.09;
    stain+=.063*(texture(surfaceMap,plane*vec2(.5,.03)).r-.5);
    if(cityMode>.5&&kind==21.){
      stain*=.56;
      albedo*=vec3(1.075,1.021,.948);
    }
    albedo*=1.+stain;
    if(kind==29.){
      vec2 block=plane/vec2(.87,.38);
      block.x+=.5*mod(floor(block.y),2.)+.035*grit.r;
      albedo*=.88+.22*texture(surfaceMap,floor(block)/512.).a-.28*mortar(block,.026);
    }
  } else if(kind==30.){
    float vein=grit.r*.24+(grit.a-.5)*.14;
    float transmission=.34*sun*max(0.,dot(-n,normalize(vec3(-.83,.52,.34))));
    return albedo*(.91+vein)*(light+vec3(1.,1.,.42)*transmission+vec3(.02,.085,.03));
  } else if(kind==31.){
    float bark=texture(surfaceMap,plane*vec2(.55,2.4)).r;
    albedo*=.76+.27*bark+.24*grit.g;
  } else if(kind==24.){
    albedo*=1.0+.14*(grit.g-.5);
    // Dry ground and mapped greens retain broad texture in open lots;
    // asphalt ribbons stay dark and understated.
    float terrainMask=smoothstep(.34,.56,max(base.r,base.g));
    vec4 weather=texture(surfaceMap,p.xz*.039);
    albedo*=1.+terrainMask*((weather.r-.5)*.23+(grit.a-.5)*.08);
    light+=vec3(.04,.035,.022);
  } else {
    albedo*=.94+.12*grit.r;
  }
  return albedo*light;
}
`;
