float dayLight(vec3 p,float facing){
  vec2 uv=(p.xz+vec2(.83,-.34)*(p.y/.52)+sunProjection.xy)/sunProjection.z;
  if(any(lessThan(uv,vec2(.001)))||any(greaterThan(uv,vec2(.999))))return 1.0;
  vec2 pixels=uv*vec2(textureSize(sunMap,0))-.5;
  ivec2 a=ivec2(floor(pixels));
  vec2 f=fract(pixels);
  float front=(p.y+4.0+.15+.23*(1.0-facing))*(6.0/255.0);
  vec4 depths=vec4(texelFetch(sunMap,a,0).r,texelFetch(sunMap,a+ivec2(1,0),0).r,
                   texelFetch(sunMap,a+ivec2(0,1),0).r,texelFetch(sunMap,a+ivec2(1,1),0).r);
  vec4 lit=vec4(1.0)-smoothstep(vec4(front),vec4(front+.0065),depths);
  float result=mix(mix(lit.x,lit.y,f.x),mix(lit.z,lit.w,f.x),f.y);
  return mix(result,1.0,cityMode*.38*smoothstep(1.4,4.0,sunProjection.z/float(textureSize(sunMap,0).x)));
}
float inTunnel(float s){
  return (1.0-isRealMap)*smoothstep(764.0,773.0,s)*(1.0-smoothstep(935.0,944.0,s));
}
float mortar(vec2 coord, float width){
  vec2 d=abs(fract(coord+.5)-.5);
  vec2 fw=clamp(fwidth(coord),vec2(.002),vec2(.5));
  vec2 lines=(vec2(1.0)-smoothstep(vec2(width),fw+vec2(width),d))*min(vec2(1.0),width/fw);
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
  float lamp=1.0-smoothstep(.13,.53,overhead);
  float grazing=pow(max(0.0,1.0-dot(v,n)),4.0);
  // City streets have independent mesh UVs. Sample real asphalt colour
  // and height in world metres, so paving stays continuous at junctions.
  if(cityMode>.5&&(kind==1.0||kind==25.0)){
    vec4 broad=texture(surfaceMap,p.xz*.039);
    vec2 uv=p.xz*.52;
    vec4 asphaltTex=texture(surfaceMap,uv);
    // One directional height sample adds micro-relief in sunlight. The
    // implicit mip level suppresses the effect at oblique/distant views.
    float relief=clamp((asphaltTex.g-texture(surfaceMap,uv+vec2(-.005,.002)).g)*.52,-.06,.06);
    float worn=clamp(1.0+(broad.r-.5)*.50+(asphaltTex.r-.5)*.87+relief*sun,.63,1.34);
    vec3 asphalt=base*worn;
    if(kind==25.0){
      float faded=smoothstep(.43,.63,asphaltTex.r*.54+broad.r*.46);
      asphalt=mix(base*(.85+.30*asphaltTex.r),vec3(.35,.35,.33),faded*.8);
    }
    return asphalt*light+vec3(.065,.082,.104)*grazing*(.48+.66*broad.r);
  }
  if(kind==1.0||kind==25.0){
    // A faded bituminous binder with wheel-polished bands, tar repairs and grit.
    vec4 broad=texture(surfaceMap,p.xz*.047);
    vec4 chips=texture(surfaceMap,road*.315);
    vec4 grit=texture(surfaceMap,p.xz*1.17);
    float ground=(chips.r-.5)*.24+(chips.g-.5)*.094+(grit.r-.5)*.11;
    float patchiness=(broad.r-.5)*.105+(chips.r-.5)*.036;
    float laneWidth=mix(5.8,max(2.8,roadHalf),isRealMap);
    float lane=abs(mod(route.x+laneWidth*.5,laneWidth)-laneWidth*.5);
    float wear=1.0-smoothstep(.04,.55,abs(lane-.93));
    float seam=abs(fract((q+.04*broad.r)/laneWidth+.5)-.5)*laneWidth;
    float joinLine=(1.0-smoothstep(.009,.026+min(.1,distanceEye*.0006),seam))*.023;
    float halfWidth=mix(8.6,roadHalf,isRealMap);
    float margin=smoothstep(halfWidth-1.8,halfWidth-.08,q);
    float exposure=.76+.24*smoothstep(0.0,.9,halfWidth+.01-q);
    float scuff=(.008+.028*broad.r)*wear;
    vec3 asphalt=base+vec3(.024,.023,.02)+ground+patchiness-scuff-joinLine;
    // Weathered transverse repairs with an irregular joint and dark tar seal.
    float district=floor(s/33.0);
    float repair=smoothstep(.61,.8,grain_at(vec2(district,8.0)));
    float joint=abs(fract((s+.39*(chips.r-.5)+.24*sin(route.x*.61))/33.0+.5)-.5)*33.0;
    float scar=repair*(1.0-smoothstep(.022,.052+min(.15,distanceEye*.001),joint));
    float resurfaced=repair*(1.0-smoothstep(.65,1.35,joint));
    asphalt+=resurfaced*(.033+.025*(broad.r-.5))-scar*.047;
    asphalt+=.025*(chips.r-.5)*smoothstep(halfWidth-2.0,halfWidth-.2,q);
    asphalt+=margin*(.016+.04*chips.r)*vec3(.96,.78,.62);
    if(kind==25.0){
      float lost=smoothstep(.43,.65,chips.r*.6+broad.r*.4);
      asphalt=mix(base*(.87+.19*chips.r),vec3(.31,.30,.26),lost*.95)+ground;
    }
    vec3 shade=vec3(.32,.437,.565)+vec3(.18,.206,.24)*lamp;
    vec3 c=asphalt*mix(light,shade,gallery)*exposure;
    c+=mix(vec3(.115,.134,.152),vec3(.032,.075,.13),gallery)*grazing*(.65+.55*broad.r+.11*wear);
    vec2 offset=vec2((q-4.30)*.6,overhead*2.25);
    float stripLight=exp(-dot(offset,offset));
    c+=gallery*stripLight*vec3(.068,.102,.135)*(.6+chips.g);
    c+=gallery*pow(margin,3.0)*vec3(.015,.09,.112);
    return c;
  }
  if(kind==28.0){
    float panel=mortar(vec2(s/2.9865,(h+max(0.0,9.25-q))*.59),.015);
    vec3 glaze=mix(vec3(.39,.485,.6),base,.42);
    vec3 c=glaze*(.38+.3*lamp-panel*.35+.07*texture(surfaceMap,road*.35).r);
    c+=vec3(.18,.28,.35)*lamp*smoothstep(4.0,8.0,h);
    c+=vec3(.01,.32,.38)*exp(-2.8*abs(h-1.2));
    return c*(.6+.4*smoothstep(.02,.85,h));
  }
  vec2 wall=vec2(p.x+.7*p.z,p.y);
  vec2 plane=abs(n.y)>.72?p.xz:(abs(n.x)>.72?p.zy:p.xy);
  if(cityMode>.5&&(kind==26.0||kind==27.0)){
    vec4 dust=texture(surfaceMap,plane*.39);
    vec2 tile=kind==26.0?p.xz/vec2(.63,.82):plane/vec2(.84,.28);
    tile.y+=.5*mod(floor(tile.x),2.0);
    float seam=mortar(tile,.018);
    float stain=1.0+.29*(dust.b-.5)+.15*(dust.a-.5);
    float stoneVariation=(grain_at(floor(tile))-.5)*.10;
    return base*(stain-.19*seam+stoneVariation)*light;
  }
  if(kind==26.0||kind==27.0){
    vec4 dust=texture(surfaceMap,road*.23);
    vec2 tile=kind==26.0?vec2(route.x/.62,s/.82):vec2(route.x*.78+h*2.0,s/2.9865);
    tile.y+=.5*mod(floor(tile.x),2.0);
    float seam=mortar(tile,.017);
    float stain=.92+.15*dust.b+.076*(dust.a-.5)+.06*(texture(surfaceMap,floor(tile)/512.0).a-.5);
    float edgeAO=kind==26.0?smoothstep(.15,1.0,q-mix(8.6,roadHalf,isRealMap)):smoothstep(.0,.28,h);
    return base*(stain-.28*seam)*(.77+.23*edgeAO)*mix(light,vec3(.27,.44,.56),gallery);
  }
  if(kind==22.0){
    vec3 r=reflect(-v,n);
    float f=smoothstep(-.14,.66,r.y);
    vec3 sky=mix(vec3(.77,.72,.64),vec3(.28,.56,.77),f);
    float opposite=smoothstep(.3,.5,texture(surfaceMap,wall*.031).r)*(.5+.5*(1.0-f));
    sky*=1.0-.57*opposite;
    vec3 glass=mix(base*(.76+.6*sun),sky,(.1+.48*f+.28*grazing)*(.6+.4*sun));
    if(cityMode>.5)glass=mix(base*vec3(.42,.57,.72),sky*vec3(.66,.78,.92),(.19+.55*f+.24*grazing)*(.72+.28*sun));
    return glass;
  }
  // Painted shutters and industrial roller doors: fine horizontal
  // ribs with a highlight and recessed groove, fading before they alias.
  if(kind==23.0){
    float ribs=p.y/.095;
    float phase=6.2831853*fract(ribs);
    float visible=1.0-smoothstep(.30,.70,fwidth(ribs));
    float corrugation=(sin(phase)*.09+cos(phase*2.0)*.045)*visible;
    float groove=(1.0-smoothstep(.06,.16,abs(fract(ribs+.5)-.5)))*visible;
    float satin=pow(grazing,.7)*(.012+.026*sun);
    float patina=(texture(surfaceMap,plane*.53).b-.5)*.24;
    return base*(1.0+corrugation*(.5+.5*sun)+patina-.16*groove)*light+vec3(satin);
  }
  vec4 grit=texture(surfaceMap,plane*.46);
  vec3 albedo=base;
  if(kind==21.0||kind==29.0){
    vec4 weather=texture(surfaceMap,plane*vec2(.1,.049));
    // Photo-derived chipped plaster plus vertical rain tracks; avoid
    // pretending the facade texture is a photograph of this building.
    float stain=(weather.b-.5)*.25+(grit.b-.5)*.48;
    stain+=.12*(texture(surfaceMap,plane*vec2(.47,.035)).b-.5);
    if(cityMode>.5&&kind==21.0){
      float risingDamp=1.0-smoothstep(.1,.72,p.y);
      stain-=.065*risingDamp;
      albedo*=vec3(1.045,1.012,.972);
    }
    albedo*=1.0+stain;
    if(kind==29.0){
      vec2 block=plane/vec2(.87,.38);
      block.x+=.5*mod(floor(block.y),2.0)+.035*grit.b;
      albedo*=.92+.16*texture(surfaceMap,floor(block)/512.0).a-.24*mortar(block,.026);
    }
  } else if(kind==30.0){
    float vein=grit.b*.22+(grit.a-.5)*.14;
    float transmission=.34*sun*max(0.0,dot(-n,normalize(vec3(-.83,.52,.34))));
    return albedo*(.91+vein)*(light+vec3(1.0,1.0,.42)*transmission+vec3(.02,.085,.03));
  } else if(kind==31.0){
    float bark=texture(surfaceMap,plane*vec2(2.4,.55)).b;
    albedo*=.74+.35*bark+.17*grit.a;
  } else if(kind==24.0){
    // Sandy coastal ground keeps the photographed rock and sand detail.
    // Tint the photo with the mapped terrain class rather than replacing
    // parks and dirt roads with generic sand.
    float vegetation=smoothstep(.0,.10,base.g-base.r);
    vec4 weather=texture(surfaceMap,p.xz*.037);
    float detail=mix((grit.a-.5)*.48,(grit.b-.5)*.29,vegetation);
    albedo*=1.0+(weather.a-.5)*.32+detail;
    light+=vec3(.035,.029,.019);
  } else {
    albedo*=.94+.12*grit.b;
  }
  return albedo*light;
}
