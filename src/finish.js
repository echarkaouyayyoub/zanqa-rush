// Paired with native/finish.gdshaderinc.
const finishGL=`
// Distance down the course and offset from its centre form a local road frame.
// Intersect the reflected ray with roadside planes. These inexpensive proxies
// give moving parallax without rendering a second camera or sampling the frame.
vec3 vehicleReflection(vec3 r,vec3 ray,vec3 world,vec2 lane,float height,
                       float tunnel,float facing,float blur){
  float side=sign(ray.x);
  float across=max(.11,abs(ray.x));
  float run=lane.x;
  if(cityMode>.5)run=world.x*.44+world.z*.89;
  float offset=lane.y;
  float h=max(0.,r.y);
  vec3 env=vec3(.055,.061,.078);
  if(tunnel<1. && ray.y>-.16){
    // Low-frequency part of the Atlantic sky, in approximate linear light.
    vec3 sky=vec3(.105,.36,.68)+vec3(.59,.465,.31)*exp(-3.2*h)
             +vec3(.245,.03,-.23)*exp(-16.*h);
    vec2 uv=r.xz*1.22/(h+.19)+vec2(12.27,7.9)+world.xz*.0006;
    float cloud=noise(uv)*.65+noise(vec2(1.71*uv.x+1.29*uv.y,1.71*uv.y-1.29*uv.x))*.35;
    sky=mix(sky,vec3(1.,.95,.88),.83*smoothstep(.48,.72,cloud-.14*h)*smoothstep(.03,.16,h));
    env=sky*sky*1.74+vec3(.92,.63,.34)*pow(facing,9.);
    if(ray.y<across*1.5 && across>.11){
      float distanceToWall=(15.-side*offset)/across;
      vec2 wall=vec2(run,height)+vec2(-ray.z,ray.y)*distanceToWall;
      float width=.08+distanceToWall*blur;
      float coverage=smoothstep(.11,.45,across);
      float house=floor(wall.x/12.);
      float seed=hash(vec2(house,side));
      float roof=5.+seed*9.;
      float coast=(1.-smoothstep(195.,226.,run)+smoothstep(1680.,1720.,run))*step(side,0.);
      if(cityMode>.5)coast=.10+.12*hash(vec2(house,7.+side));
      float facade=(1.-smoothstep(roof-width,roof+width,wall.y))*coverage*(1.-coast);
      vec2 panes=abs(fract(wall/vec2(2.4,3.1))-.5);
      float pane=1.-smoothstep(.10,.28+.3*width,max(panes.x,panes.y*.8));
      vec3 stucco=mix(vec3(.16,.21,.28),vec3(1.02,.76,.47),.5+.47*side);
      stucco*=.65+.45*seed;
      stucco*=1.-.86*pane-.12*smoothstep(.38,.47,panes.y);
      env=mix(env,stucco,facade);
      // Leaning palm trunks and arched fronds at a nearer depth.
      float treeDistance=(11.8-side*offset)/across;
      vec2 palm=vec2(run,height)+vec2(-ray.z,ray.y)*treeDistance;
      float spacing=mix(26.88,17.92,coast);
      float u=abs(mod(palm.x+.05*palm.y,spacing)-spacing*.5);
      float y=palm.y-8.4;
      float stem=(1.-smoothstep(.11,.24+width*.42,u))*(1.-smoothstep(0.,.32,y));
      float leaves=min(abs(y-.65+.30*u*u),abs(y-.94*u+.48*u*u));
      float crown=(1.-smoothstep(.19,.61+width*.35,leaves))*(1.-smoothstep(2.2,3.6,u));
      env=mix(env,vec3(.024,.056,.049),coverage*max(stem,crown)/(1.+.46*width));
    }
    env=mix(vec3(.12,.135,.155),env,smoothstep(-.034,.01,ray.y));
  }
  if(tunnel>0.){
    float toRoof=(8.15-height)/max(.08,ray.y);
    float lampX=abs(abs(offset+ray.x*toRoof)-4.3);
    float lampZ=abs(mod(run-ray.z*toRoof-767.54,8.96)-4.48);
    float width=.08+blur*toRoof;
    float segment=1.-smoothstep(1.85,2.12+width,lampZ);
    float bar=(1.-smoothstep(.12,.32+width,lampX))*segment/(1.+width);
    float wallY=height+ray.y*(10.4-side*offset)/across;
    float stripe=(1.-smoothstep(.06,.2+9.*blur,abs(wallY-1.09)))*smoothstep(.12,.35,across);
    vec3 ceiling=vec3(.017,.041,.082)+vec3(3.,5.5,7.)*bar*smoothstep(.09,.36,ray.y);
    env=mix(env,ceiling+vec3(.025,1.18,1.39)*stripe,tunnel);
  }
  if(ray.y<0.){
    float t=height/max(.02,-ray.y);
    float x=abs(offset+t*ray.x);
    float z=mod(run-t*ray.z,8.96);
    float width=.02+t*blur;
    float dash=1.-smoothstep(.05,.095+width,abs(x-2.9));
    float line=1.-smoothstep(.05,.12+width,abs(x-8.05));
    float edge=max(dash*(1.-smoothstep(2.8,3.1,z)),line);
    vec3 roadColor=vec3(.039,.045,.059)+vec3(.61,.59,.5)*edge/(1.+8.*width);
    roadColor*=1.-.67*tunnel;
    env=mix(env,roadColor,smoothstep(.01,.11,-ray.y));
  }
  return env;
}

// Project the seat backs behind the tinted panes so they shift with the eye.
vec3 vehicleCabin(vec3 pos,vec3 eyeDir,float pixel,float tunnel){
  bool side=abs(pos.x)>.65;
  vec2 p;
  if(side){
    float t=(abs(pos.x)-.34)/max(.23,abs(eyeDir.x));
    p=pos.zy-eyeDir.zy*t-vec2(.42,1.06);
  }else{
    float t=abs(pos.z-.42)/max(.23,abs(eyeDir.z));
    p=pos.xy-eyeDir.xy*t;
    p=vec2(abs(p.x)-.32,p.y-1.06);
  }
  float seat=max(abs(p.x)-.092+.25*min(p.y,0.),p.y-.062);
  float shadow=1.-smoothstep(-.01,.013+pixel,seat);
  float shelf=smoothstep(.805,.96,pos.y);
  vec3 cabin=mix(vec3(.003,.006,.011),vec3(.022,.043,.051),shelf);
  cabin*=1.-.85*shadow;
  if(!side && pos.z>.72){
    float wire=1.-smoothstep(.002,.006+pixel,abs(fract(pos.z*12.)-.5)/12.);
    cabin+=vec3(.026,.014,.007)*wire*(1.-smoothstep(.006,.025,pixel));
  }
  return cabin*(1.-.78*tunnel);
}

vec3 vehicleColor(float kind,vec3 pos,vec3 world,vec3 tint,vec3 n,vec3 v,
                  float sun,float tunnel,float wear,float height,mat3 carRotation,vec2 road){
  vec3 lightDir=normalize(vec3(-.83,.52,.34));
  vec3 r=reflect(-v,n);
  vec3 ray=r*carRotation;
  float facing=clamp(dot(r,lightDir),0.,1.);
  float grazing=1.-clamp(dot(n,v),0.,1.);
  float fresnel=grazing*grazing*grazing*grazing*grazing;
  float pixel=length(fwidth(pos))*.52;
  float blur=min(.16,length(fwidth(ray))*.38)+.005;
  float lit=sun*(1.-tunnel);
  float diffuse=max(0.,dot(n,lightDir))*lit;
  float upward=smoothstep(-.65,.87,n.y);
  vec3 fill=mix(vec3(.079,.072,.08),vec3(.39,.49,.67),upward);
  fill=mix(fill,vec3(.045,.096,.16)+vec3(.12,.16,.24)*upward,tunnel);
  vec3 illumination=fill+vec3(1.19,.96,.66)*diffuse;
  float ao=(.29+.71*smoothstep(.016,.42,height))*(.64+.36*smoothstep(-.82,-.04,n.y));
  vec3 axle=pos.z<0.?frontWheel:rearWheel;
  float scale=.35/max(.24,axle.y-.001);
  vec2 wheel=vec2(pos.y-axle.y,pos.z-axle.z)*scale;
  float radius=length(wheel);
  float depth=(axle.x+.12-abs(pos.x))*scale;
  if(kind==13.){
    // Wheel-space coordinates spin with the tire. The contact darkening does not.
    float angle=atan(wheel.y,wheel.x);
    float tracks=abs(fract(depth*19.)-.5);
    float blocks=abs(fract(angle*9.5493+abs(depth-.13)*6.)-.5);
    float cuts=1.-smoothstep(.044,.14,min(tracks,blocks));
    float bead=1.-smoothstep(.001,.0035,min(abs(radius-.277),abs(radius-.316)));
    float grooves=mix(bead,cuts,smoothstep(.326,.345,radius))*(1.-smoothstep(.004,.021,pixel));
    float arch=smoothstep(.33,.68,height)*smoothstep(-.01,.052,depth);
    vec3 rubber=tint*tint*illumination*(1.-.65*grooves);
    rubber+=vec3(.011,.014,.018)*(grazing*grazing+.6*diffuse)*(.32+upward);
    return sqrt(rubber*ao*(1.-.85*arch));
  }
  vec2 lane=road+vec2(-pos.z,pos.x);
  vec3 env=vehicleReflection(r,ray,world,lane,height,tunnel,facing,blur);
  // A narrow solar reflection rides over a broader specular lobe from the base.
  float spread=.00066+blur*blur;
  float peak=spread/(spread+1.-facing);
  float halo=.038/(1.038-facing);
  vec3 solar=vec3(1.,.84,.63)*lit*(peak*peak*.0041/spread+.21*halo*halo);
  vec3 base=tint*tint;
  vec3 result;
  if(kind==17.){
    vec3 interior=vehicleCabin(pos,v*carRotation,pixel,tunnel);
    vec3 glass=env*vec3(.61,.89,.99)*(.064+.79*fresnel);
    result=interior*(1.-fresnel)+glass+solar;
  }else if(kind==14. || kind==20.){
    float reflectivity=.12+.88*base.g;
    result=base*illumination*.39+(env+solar*3.)*(.024+base*.79+.33*fresnel);
    if(kind==14.){
      float barrel=smoothstep(.016,.07,depth);
      float rotor=smoothstep(.09,.095,radius)*(1.-smoothstep(.197,.205,radius))*barrel;
      float rings=sin(radius*827.)*(1.-smoothstep(.001,.007,pixel));
      result*=1.-.56*barrel+.17*rings*rotor;
    }
    result*=.54+.5*reflectivity;
  }else if(kind==16.){
    // A fine twill fades out before it can produce moiré on distant wings.
    vec2 uv=vec2(pos.x+.69*pos.z,pos.y+.72*pos.z-.47*pos.x);
    float weave=sin(535.*uv.x)*sin(535.*uv.y)*(1.-smoothstep(.002,.008,pixel));
    float gloss=smoothstep(.035,.11,tint.g);
    result=base*illumination*(.76+.22*weave)+(env*(.012+.23*fresnel)+solar*.31)*gloss;
  }else if(kind==18. || kind==19.){
    float lens=1.-.21*grazing;
    float diode=smoothstep(.36,.49,abs(fract(pos.x*31.)-.5))*(1.-smoothstep(.004,.019,pixel));
    result=base*lens*(1.22-.38*diode)+env*(.019+.1*fresnel)+solar*.38;
    if(kind==18.) result+=vec3(.064,.002,.001)*base.r;
    ao=1.;
  }else{
    vec3 flakes=base*(.105+.093*upward);
    vec3 coat=(.026+.67*fresnel)+flakes;
    if(cityMode>.5)coat+=(.019+.08*fresnel)*vec3(1.,1.025,1.04);
    result=base*illumination*(1.-.55*fresnel)+env*coat+solar*(.87+.32*base);
    if(kind==15.) result*=.69;
  }
  // Gentle highlight roll-off above middle white, preserving saturated paint.
  result*=ao;
  vec3 excess=max(result-.74,vec3(0.));
  vec3 c=sqrt(max(result-excess+excess/(1.+3.84*excess),vec3(0.)));
  if(wear>.005){
    // The original torn-lacquer field stays attached to the crushed panel.
    vec2 uv=vec2(pos.x+pos.z*.91,pos.y+.08*pos.x);
    float tear=noise(uv*vec2(5.,85.));
    float scuff=noise(uv*vec2(14.,31.));
    float patchiness=.55*tear+.45*scuff;
    float scratch=smoothstep(.71,.84,tear)*smoothstep(.36,.67,scuff);
    float worn=smoothstep(.56,.88,patchiness+.31*wear)*wear;
    vec3 steel=vec3(.16,.18,.21)+vec3(.55,.58,.59)*(scratch+.26*diffuse);
    c=mix(c*(1.-wear*.27),steel,clamp(worn+.31*scratch*wear*wear,0.,1.));
  }
  return c;
}
`;
