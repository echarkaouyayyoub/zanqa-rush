// Procedural Atlantic light. Both targets use the same display-space palette.
// Noise comes from light.js. The sky and water need no lookup textures.
const skyFrag=`#version 300 es
precision highp float;
uniform mat3 view;
uniform vec2 lens;
uniform float time;
uniform float shift;
in vec2 ndc;
out vec4 color;
${noiseGL}
// Rotate between scales to avoid a visible lattice through successive octaves.
vec2 skyOctave(vec2 p){
  return vec2(1.71*p.x+1.29*p.y,1.71*p.y-1.29*p.x);
}
vec3 coastalSky(vec3 ray,float t){
  vec3 sun=normalize(vec3(-.83,.52,.34));
  float h=max(0.,ray.y);
  float facing=max(0.,dot(sun,ray));
  // A thin warm band of sea mist under the much deeper blue air column.
  vec3 c=vec3(.092,.376,.675)+vec3(.54,.463,.305)*exp(-3.3*h)
         +vec3(.308,.016,-.22)*exp(-12.*h);
  if(h<=0.) return c;
  c+=vec3(.326,.181,.044)*pow(facing,5.)*smoothstep(0.,.18,h);
  vec2 drift=vec2(-.006,.0015)*t;
  // High shear stretches this thin veil along the prevailing wind.
  vec2 high=ray.xz/(h+.16)+.45*drift;
  float shear=noise(high*2.5);
  vec2 cirrus=vec2(high.x+.27*high.y,high.y*6.+shear*1.5);
  float veil=.48*noise(cirrus*1.8)+.30*noise(cirrus*5.)+.22*noise(cirrus*11.);
  c=mix(c,vec3(1.,.947,.881),.36*smoothstep(.48,.85,veil)*shear*smoothstep(.07,.33,h));
  // Broken banks of lower clouds. Increase the projection height near the
  // horizon so the distant silhouettes disappear before they become subpixel.
  vec2 ground=ray.xz/(h+.19);
  vec2 p=ground*1.22+drift+vec2(12.27,7.9);
  vec2 q=skyOctave(p);
  vec2 r=skyOctave(q);
  vec2 s=skyOctave(r);
  vec2 u=skyOctave(s);
  float coarse=.44*noise(p)+.24*noise(q);
  float mid=noise(r);
  float fine=.091*noise(s)+.055*noise(u)+.034*noise(skyOctave(u));
  float detail=.14*mid+fine;
  float density=coarse+detail;
  float cover=smoothstep(.504,.595,density-.13*h)*smoothstep(.015,.125,h);
  if(cover>.001){
    // Sample the bank towards the light for a cool underside and a warm rim.
    vec2 offset=(sun.xz-ground*sun.y)*.18;
    float shade=.44*noise(p+offset)+.24*noise(q+skyOctave(offset));
    float light=clamp(.57+4.2*(coarse-shade)+1.75*(.595-density)+2.9*(fine-.09)+.27*(mid-.5),0.,1.);
    vec3 cloud=mix(vec3(.621,.69,.78),vec3(1.048,.99,.92),light);
    cloud+=vec3(.085,.052,.016)*pow(facing,4.);
    c=mix(c,cloud,.95*cover);
  }
  // Broad forward scattering, a tighter aureole and the solar disc.
  float radius=length(ray-sun);
  c+=smoothstep(0.,.06,h)*(1.-.65*cover)*(vec3(.72,.435,.146)*exp(-6.4*radius)
     +vec3(.9,.71,.56)*exp(-34.*radius)+vec3(1.-smoothstep(.007,.009,radius)));
  return c;
}
void main(){
  vec3 ray=normalize(view*vec3((ndc-vec2(shift,0))/lens,1.));
  color=vec4(coastalSky(ray,time),1.);
}`;

const oceanGL=`
// Evaluate the wave height and both analytic partials from four samples.
// Keep a mean normal when a projected pixel covers multiple wave crests.
vec3 swellAt(vec2 uv,float footprint){
  if(footprint>1.65) return vec3(0.);
  vec2 cell=floor(uv);
  vec2 f=fract(uv);
  vec2 w=f*f*(3.-2.*f);
  float a=hash(cell);
  float b=hash(cell+vec2(1.,0.));
  float c=hash(cell+vec2(0.,1.));
  float d=hash(cell+vec2(1.));
  vec2 gradient=6.*f*(1.-f)*vec2(mix(b-a,d-c,w.y),mix(c-a,d-b,w.x));
  float height=mix(mix(a,b,w.x),mix(c,d,w.x),w.y)-.5;
  return vec3(gradient,height)*(1.-smoothstep(.45,1.65,footprint));
}
vec3 oceanColor(vec3 P,vec3 v,float time){
  vec2 p=P.xz;
  vec2 dx=fwidth(p);
  // Two trains of long swells travel obliquely toward the seawall.
  vec2 uv=vec2(p.x+.26*p.y,p.y-.26*p.x);
  vec2 crossSea=vec2(.83*p.x-.56*p.y,.56*p.x+.83*p.y);
  vec3 a=swellAt(uv*vec2(.27,.15)-vec2(.42,.026)*time,dot(dx,vec2(.29,.19)));
  vec3 b=swellAt(crossSea*vec2(.72,.63)-vec2(.64,.05)*time,dot(dx,vec2(.69,.63)));
  vec3 c=swellAt(uv*vec2(1.89,1.31)-vec2(1.08,-.11)*time+2.2*b.z,dot(dx,vec2(1.73,1.23)));
  vec3 d=swellAt(crossSea*vec2(3.24,1.9)-vec2(1.56,.2)*time+2.2*c.z,dot(dx,vec2(3.67,3.38)));
  vec2 first=a.xy*vec2(.09,.068)+c.xy*vec2(.126,.102);
  vec2 second=b.xy*vec2(.122,.108)+d.xy*vec2(.097,.072);
  vec2 slope=vec2(first.x-.26*first.y,first.y+.26*first.x)
             +vec2(.83*second.x+.56*second.y,.83*second.y-.56*second.x);
  // At a grazing angle even a single pixel integrates many capillary waves.
  // Approximate their residual spread in angular instead of world coordinates.
  float swell=a.z+b.z+.26*sin(48.*v.x+time)+.13*sin(217.*v.z-time);
  vec2 uvX=vec2(v.x*174.+time*.33, v.y*465.-time*.56+swell);
  vec2 uvZ=vec2(v.z*153.-time*.21, v.y*473.-time*.67-swell);
  float ripples=mix(noise(uvX),noise(uvZ),.16+.68*smoothstep(.42,.82,abs(v.x)))-.5;
  float attenuation=(1.-smoothstep(.73,1.65,fwidth(v.y)*465.))*smoothstep(0.,.078,v.y);
  slope+=v.xz*ripples*.153*attenuation*smoothstep(.05,.33,length(dx));
  vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
  vec3 sun=normalize(vec3(-.83,.52,.34));
  // The central section of the sea wall is straight. The two ends bend inland.
  float bend=max(0.,abs(p.y+15.)-125.);
  float coast=mix(-16.5+.00365*bend*bend-p.x,50.,isRealMap);
  float shallow=1.-smoothstep(2.,47.,coast);
  vec3 water=mix(vec3(.014,.225,.327),vec3(.025,.427,.475),shallow);
  water+=vec3(.014,.087,.099)*(a.z+.5*b.z);
  vec3 r=reflect(-v,n);
  vec3 reflected=mix(vec3(.604,.714,.781),vec3(.214,.483,.735),smoothstep(.04,.65,r.y));
  reflected+=vec3(.22,.128,.04)*pow(max(0.,dot(r,sun)),6.);
  float fresnel=.023+.62*pow(1.-clamp(dot(v,n),0.,1.),5.);
  vec3 color=mix(water,reflected,fresnel);
  // Widen the glints and conserve their energy at distance.
  vec3 halfVector=normalize(v+sun);
  float width=.0035+.052*smoothstep(.08,2.8,length(dx));
  vec3 error=n-halfVector;
  color+=vec3(1.,.85,.63)*(.013/width)*exp(-dot(error,error)/width);
  if(coast<12.){
    float surge=sin(1.26*coast+time*1.62+1.7*b.z+.8*a.z);
    float foam=.4*surge+.28+.41*c.z+1.27*d.z;
    color=mix(color,vec3(.92,.955,.928),.85*smoothstep(.43,.89,foam)*(1.-smoothstep(.4,9.,coast)));
  }
  float whitecap=smoothstep(.32,.48,.58*a.z+.42*b.z+.52*c.z+.15*d.z);
  return mix(color,vec3(.872,.935,.945),.83*whitecap);
}`;
