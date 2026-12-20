// GLSL ES 3.0. A continuous sky gradient and exponential aerial perspective tie
// the coastal colours together. Material ids avoid a texture download at start.
const skyVert=`#version 300 es
out vec2 ndc;
void main(){
  ndc=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
  gl_Position=vec4(ndc,1.,1.);
}`;
const sceneVert=`#version 300 es
precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec3 norm;
layout(location=2) in vec3 tint;
layout(location=3) in float kind;
uniform mat3 view;
uniform vec3 eye;
uniform vec2 lens;
uniform float shift;
uniform mat3 rot;
uniform vec3 origin;
uniform float wheelSpin;
uniform vec2 steering;
uniform float wheelSpinSplit;
uniform vec3 frontWheel,rearWheel;
uniform mat3 chassis;
uniform vec3 chassisOffset;
out vec3 route;
out float height;
out vec3 P,N,C;
out vec4 body;
flat out float K;
void main(){
  vec3 p=pos, normal=norm;
  if(kind>=13.&&kind<=15.){
    vec3 wheel=pos.z<0.?frontWheel:rearWheel;
    float axle=wheel.z;
    if(kind!=15.){
      float phase=wheelSpin+sign(pos.x)*wheelSpinSplit;
      float co=cos(phase),si=sin(phase);
      mat2 spin=mat2(co,si,-si,co);
      p.yz=spin*(pos.yz-vec2(wheel.y,axle))+vec2(wheel.y,axle);
      normal.yz=spin*norm.yz;
    }
    if(axle<0.){
      vec2 pivot=vec2(sign(pos.x)*wheel.x,axle);
      float angle=pos.x<0.?steering.x:steering.y;
      float co=cos(angle),si=sin(angle);
      mat2 steer=mat2(co,-si,si,co);
      p.xz=steer*(p.xz-pivot)+pivot;
      normal.xz=steer*normal.xz;
    }
  }else{
    p=chassis*p+chassisOffset;
    normal=chassis*normal;
  }
  height=p.y; route=norm;
  P=rot*p+origin; N=rot*normal; C=tint; K=(kind>=32.&&kind<96.)?3.:kind;
  body=vec4(pos,(kind>=32.&&kind<96.)?(kind-32.)/63.:0.);
  vec3 q=(P-eye)*view;
  gl_Position=vec4(q.xy*lens+vec2(shift*q.z,0.),q.z*1.0003-.20,q.z);
}`;
const sceneFrag=`#version 300 es
precision highp float;
in vec3 P,N,C;
in vec4 body;
in vec3 route;
in float height;
flat in float K;
uniform vec3 eye;
uniform float time;
uniform mat3 rot;
uniform vec2 road;
uniform vec2 shadowDir;
uniform vec3 frontWheel,rearWheel,vehicleBounds,sunProjection;
uniform float isRealMap,roadHalf,cityMode;
uniform float braking;
uniform sampler2D sunMap,surfaceMap;
out vec4 color;
${noiseGL}
${cityGL}
${oceanGL}
${finishGL}
float roundedBox(vec2 p,vec2 b,float r){
  vec2 q=abs(p)-b+r;
  return length(max(q,vec2(0.)))+min(max(q.x,q.y),0.)-r;
}
void main(){
  if(K==7.){
    vec2 p=body.xz-vec2(0.,vehicleBounds.z);
    float contact=1.-smoothstep(-.1,.26,roundedBox(p,vehicleBounds.xy,.42));
    float castShadow=1.-smoothstep(-.13,.56,roundedBox(p-shadowDir*.77,vehicleBounds.xy+vec2(.10,.08),.48));
    float sky=dayLight(P,1.)*(1.-inTunnel(road.x));
    color=vec4(C,clamp(mix(.51,.63,cityMode)*contact+.28*sky*castShadow,0.,.74));
    return;
  }
  // Transient geometry carries (u, v, opacity) in the normal attribute.
  // Rubber, smoke and debris use alpha blending. Halos and streaks add light.
  if(K>=8. && K<13.) {
    vec2 uv=N.xy;
    float a=N.z;
    vec3 c=C;
    if(K==8.) {
      a*=(1.-smoothstep(.7,1.,abs(uv.x)))*(.8+.2*noise(P.xz*24.));
      a*=.72+.28*smoothstep(.0,.15,abs(abs(uv.x)-.42));
    } else if(K==9.) {
      float cloud=noise(uv*3.7+P.xz*.4)*.7+noise(uv*8.6)*.3;
      a*=1.-smoothstep(.02,1.,dot(uv,uv)+.55*(cloud-.5));
      c*=.76+.28*cloud+.16*uv.y;
    } else if(K==11.) {
      float radial=max(0.,1.-dot(uv,uv));
      a*=radial*radial;
    } else if(K==12.) {
      float t=.5+.5*uv.y;
      a*=t*(1.-smoothstep(.02,1.,abs(uv.x)));
      c=mix(c,vec3(1.),.56*t*t);
    }
    color=vec4(c,a);
    return;
  }
  vec3 delta=eye-P;
  float d=length(delta);
  vec3 v=normalize(delta);
  bool track=K==1.||(K>=25.&&K<=28.)||(K>=96.&&K<=100.);
  vec3 normal=track?normalize(cross(dFdx(P),dFdy(P))):normalize(N);
  vec3 n=dot(v,normal)>0.?normal:-normal;
  vec3 light=normalize(vec3(-.83,.52,.34));
  float diffuse=max(0.,dot(light,n));
  float sun=dayLight(P,diffuse);
  vec3 c=C;
  if(K==2.){ c=oceanColor(P,v,time); }
  else if(K==3.||(K>=13.&&K<=20.)){
    c=vehicleColor(K,body.xyz,P,C,n,v,sun,inTunnel(road.x),body.w,height,rot,road);
    if(K==18.) c=mix(c,vec3(1.,.10,.035),braking*.58*smoothstep(.16,.55,C.r));
    if(K==19.) c+=vec3(.29,.32,.39)*inTunnel(road.x)*smoothstep(.45,.88,C.b);
  } else if(K==0.||track||(K>=21.&&K<=31.)){
    c=streetColor(K,P,C,n,v,route,sun,diffuse,d);
  } else if(K==4.){ c=C; }
  else if(K==5.){c=C*(1.+.13*sin(time*6.+P.x*.5));}
  else if(K==6.){c=C; color=vec4(c,.31);return;}
  else if(K==7.){c=C; color=vec4(c,.6);return;}
  float fog=1.-exp(-pow(d/(K==2.?650.:340.),1.6));
  vec3 seaMist=vec3(.91,.855,.78);
  color=vec4(mix(c,seaMist,fog),1.);
}`;
