float dayLight(vec3 p,float facing){
  vec2 uv=(p.xz+vec2(.83,-.34)*(p.y/.52)+sunProjection.xy)/sunProjection.z;
  if(any(lessThan(uv,vec2(.001)))||any(greaterThan(uv,vec2(.999))))return 1.0;
  vec2 pixels=uv*vec2(textureSize(sunMap,0))-.5;
  ivec2 a=ivec2(floor(pixels));
  vec2 f=fract(pixels);
  float metresPerTexel=sunProjection.z/float(textureSize(sunMap,0).x);
  float front=(p.y+4.0+.10+.18*(1.0-facing)+cityMode*min(.21,metresPerTexel*.065))*(6.0/255.0);
  vec4 depths=vec4(texelFetch(sunMap,a,0).r,texelFetch(sunMap,a+ivec2(1,0),0).r,
                   texelFetch(sunMap,a+ivec2(0,1),0).r,texelFetch(sunMap,a+ivec2(1,1),0).r);
  vec4 lit=vec4(1.0)-smoothstep(vec4(front),vec4(front+.0065),depths);
  float result=mix(mix(lit.x,lit.y,f.x),mix(lit.z,lit.w,f.x),f.y);
  return mix(result,1.0,cityMode*.23*smoothstep(1.4,4.0,metresPerTexel));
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
// Screen-space surface gradients reconstruct a normal from the existing
// height channels (no tangent attributes, normal map or extra texture taps).
float cityRelief(vec3 p,vec3 n,float h,float strength,float referenceDiffuse){
  vec3 px=dFdx(p),py=dFdy(p);
  vec3 a=cross(py,n),b=cross(n,px);
  float det=dot(px,a);
  if(abs(det)<.0000001)return 0.0;
  vec3 gradient=(dFdx(h)*a+dFdy(h)*b)/det;
  gradient*=strength/max(1.0,length(gradient)*strength/.46);
  vec3 reliefNormal=normalize(n-gradient);
  float reliefDiffuse=max(0.0,dot(reliefNormal,normalize(vec3(-.83,.52,.34))));
  return reliefDiffuse-referenceDiffuse;
}
// A world-space repair network. Sparse, uneven seal joints remain
// continuous across junctions; fwidth avoids crawling as the car moves.
float roadRepairs(vec2 xz,float roughness){
  vec2 patchUV=vec2(xz.x*.94+xz.y*.34,-xz.x*.34+xz.y*.94);
  vec2 cell=floor(patchUV/vec2(19.0,31.0));
  float shifted=patchUV.y+.65*sin(.21*patchUV.x)+.35*(roughness-.5);
  float seam=abs(fract(shifted/31.0+.5)-.5)*31.0;
  float aa=clamp(fwidth(shifted),.012,.36);
  float repairs=smoothstep(.43,.73,grain_at(cell));
  float repairMask=repairs*smoothstep(.03,.16,fract(patchUV.x/19.0))*(1.0-smoothstep(.84,.97,fract(patchUV.x/19.0)));
  float seal=(1.0-smoothstep(.016,.026+aa,seam))*min(1.0,.064/aa);
  return repairMask*(.055*(1.0-smoothstep(.55,1.45,seam))-.15*seal);
}
vec3 streetColor(float kind,vec3 p,vec3 base,vec3 n,vec3 v,vec3 route,float sun,float diffuse,float distanceEye){
  vec3 skyFill=vec3(.47,.54,.66)+vec3(.12,.115,.10)*n.y;
  vec3 direct=vec3(.67,.556,.40)*diffuse*sun;
  skyFill=mix(skyFill,vec3(.46,.52,.60)+vec3(.115,.103,.08)*n.y,cityMode);
  direct=mix(direct,vec3(.86,.72,.56)*diffuse*sun,cityMode);
  vec3 light=skyFill+direct;
  float q=abs(route.x);
  float s=route.y;
  float h=route.z;
  vec2 road=route.xy;
  float gallery=inTunnel(s);
  float overhead=abs(fract((s-772.02)/8.96+.5)-.5);
  float lamp=1.0-smoothstep(.13,.53,overhead);
  float grazing=pow(max(0.0,1.0-dot(v,n)),4.0);
  // City road materials use world metres. The four licensed channels
  // are shared across asphalt, paving, gravel, earth, sand and concrete.
  // Tile size, relief, colour variance and grazing reflectance distinguish
  // them; these are texture approximations rather than photos of each road.
  if(cityMode>.5&&(kind==1.0||kind==25.0||(kind>=96.0&&kind<=100.0))){
    vec4 broad=texture(surfaceMap,p.xz*.039);
    vec2 uv=p.xz*.52;
    if(kind==97.0)uv=p.xz*1.27;
    if(kind==98.0||kind==99.0)uv=p.xz*.72;
    if(kind==100.0)uv=p.xz*.43;
    vec4 detail=texture(surfaceMap,uv);
    float microRelief=cityRelief(p,n,detail.g,.032,diffuse);
    float tint=clamp(1.0+(broad.r-.5)*.60+(detail.r-.5)*1.06,.58,1.42);
    float rough=.75;
    if(kind==1.0){
      tint+=roadRepairs(p.xz,detail.r);
      rough=.52+.48*detail.r;
    }else if(kind==25.0){
      float lost=smoothstep(.43,.67,detail.r*.57+broad.r*.43);
      vec3 faded=mix(base*(.86+.32*detail.r),vec3(.27,.28,.275),lost*.78);
      return faded*(light+vec3(.86,.72,.56)*microRelief*sun)+vec3(.032,.041,.055)*grazing*sun;
    }else if(kind==96.0){
      vec2 tile=p.xz/vec2(.22,.135);
      tile.x+=.5*mod(floor(tile.y),2.0);
      float joint=mortar(tile,.065);
      vec2 cell=floor(tile);
      float variation=(grain_at(cell)-.5)*.24;
      float closeDetail=1.0-smoothstep(.55,1.1,max(fwidth(tile.x),fwidth(tile.y)));
      tint=.94+(broad.b-.5)*.24+(detail.a-.5)*.51+variation*closeDetail-joint*.46;
      // Bevel: one sun-lit edge and one shaded, softened on distant setts.
      float bevel=sin(fract(tile.x)*6.2831853)*.055-sin(fract(tile.y)*6.2831853)*.032;
      microRelief=cityRelief(p,n,detail.a,.037,diffuse);
      tint+=bevel*closeDetail*sun;
      rough=.91;
    }else if(kind==97.0){
      // Larger dry angular aggregate, not painted asphalt.
      tint=.90+(broad.a-.5)*.22+(detail.a-.5)*.92+(detail.g-.5)*.52;
      microRelief=cityRelief(p,n,detail.a,.055,diffuse);
      rough=.93;
    }else if(kind==98.0||kind==99.0){
      float strength=kind==98.0?1.0:.64;
      tint=1.0+(broad.a-.5)*.35+(detail.a-.5)*strength+(detail.b-.5)*.26;
      microRelief=cityRelief(p,n,detail.a,.032*strength,diffuse);
      rough=1.0;
    }else{
      vec2 slab=p.xz/vec2(3.4,4.1);
      float expansion=mortar(slab,.0048);
      tint=1.0+(broad.b-.5)*.31+(detail.b-.5)*.43-expansion*.23;
      microRelief=cityRelief(p,n,detail.b,.018,diffuse);
      rough=.83;
    }
    vec3 asphalt=base*max(.48,tint);
    return asphalt*(light+vec3(.86,.72,.56)*microRelief*sun)+vec3(.067,.082,.104)*grazing*(1.15-.75*rough)*(.48+.6*broad.r);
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
    float stain=1.0+.46*(dust.b-.5)+.24*(dust.a-.5);
    float stoneVariation=(grain_at(floor(tile))-.5)*.10;
    float relief=cityRelief(p,n,dust.b,.028,diffuse);
    return base*(stain-.25*seam+stoneVariation)*(light+vec3(.86,.72,.56)*relief*sun);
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
    if(cityMode>.5){
      // Fresnel and broad sky/building bands are world-anchored. Soft
      // variation avoids identical flat blue panels on different facades.
      float nv=clamp(dot(v,n),0.0,1.0);
      float reflectance=.075+.83*pow(1.0-nv,5.0);
      float band=smoothstep(.28,.62,texture(surfaceMap,vec2(p.x+.62*p.z,p.y+r.y*5.0)*.053).b);
      vec3 reflected=mix(sky*vec3(.57,.66,.77),sky,band*.52);
      vec3 interior=base*vec3(.48,.55,.64)*(1.0-.22*band);
      glass=mix(interior,reflected,clamp(.18+.42*f+reflectance,0.0,.97))*(.8+.2*sun);
    }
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
      stain-=.12*risingDamp;
      stain+=(grit.b-.5)*.38+(weather.b-.5)*.14;
      light+=vec3(.86,.72,.56)*cityRelief(p,n,grit.b,.024,diffuse)*sun;
      albedo*=vec3(1.045,1.012,.972);
    }
    albedo*=1.0+stain;
    if(kind==29.0){
      vec2 block=plane/vec2(.87,.38);
      block.x+=.5*mod(floor(block.y),2.0)+.035*grit.b;
      albedo*=.92+.16*texture(surfaceMap,floor(block)/512.0).a-.24*mortar(block,.026);
      if(cityMode>.5){
        float joint=mortar(block,.035);
        float aa=1.0-smoothstep(.35,.8,max(fwidth(block.x),fwidth(block.y)));
        float edgeLight=(sin(fract(block.x)*6.2831853)*-.044+sin(fract(block.y)*6.2831853)*.07)*aa*sun;
        albedo*=1.0+(grit.a-.5)*.36-.15*joint+edgeLight;
        light+=vec3(.86,.72,.56)*cityRelief(p,n,grit.a,.036,diffuse)*sun;
      }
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
