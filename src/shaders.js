// GLSL ES 3.0. A continuous sky gradient and exponential aerial perspective tie
// the coastal colours together. Material ids avoid a texture download at start.
const skyVert=`#version 300 es
out vec2 ndc;
void main(){
  ndc=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
  gl_Position=vec4(ndc,1.,1.);
}`;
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
const skyFrag=`#version 300 es
precision highp float;
uniform mat3 view;
uniform vec2 lens;
uniform float time;
uniform float shift;
in vec2 ndc;
out vec4 color;
${noiseGL}
void main(){
  vec3 ray=normalize(view*vec3((ndc-vec2(shift,0))/lens,1.));
  float h=max(0.,ray.y);
  vec3 sky=mix(vec3(1.,.835,.662),vec3(.38,.795,.895),smoothstep(0.,.24,h));
  sky=mix(sky,vec3(.05,.36,.74),smoothstep(.12,.74,h));
  vec2 uv=(ray.xz)/(h+.02)*vec2(.78,1.95)+vec2(time*.012,0.);
  float clouds=noise(uv)*.6+.27*noise(uv*2.3)+.13*noise(uv*5.);
  sky=mix(sky,vec3(1.,.963,.887),smoothstep(.565,.7,clouds)*.87*smoothstep(.025,.16,h));
  float glow=max(0.,dot(ray,normalize(vec3(-.62,.23,.75))));
  sky+=vec3(.5,.32,.12)*pow(glow,18.)+vec3(.55,.55,.48)*smoothstep(.9986,.9989,glow);
  color=vec4(sky,1.);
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
out vec3 P,N,C;
out vec4 body;
flat out float K;
void main(){
  P=rot*pos+origin; N=rot*norm; C=tint; K=kind>=32.?3.:kind;
  body=vec4(pos,max(0.,kind-32.)/63.);
  vec3 q=(P-eye)*view;
  gl_Position=vec4(q.xy*lens+vec2(shift*q.z,0.),q.z*1.0003-.20,q.z);
}`;
const sceneFrag=`#version 300 es
precision highp float;
in vec3 P,N,C;
in vec4 body;
flat in float K;
uniform vec3 eye;
uniform float time;
out vec4 color;
${noiseGL}
void main(){
  // Transient geometry carries (u, v, opacity) in the normal attribute.
  // Rubber, smoke and debris use alpha blending. Halos and streaks add light.
  if(K>=8.) {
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
  vec3 n=dot(v,N)>0.?N:-N;
  vec3 light=normalize(vec3(-.54,.83,.35));
  float diffuse=max(0.,dot(light,n));
  vec3 c=C*(vec3(.68,.715,.81)+vec3(.47,.398,.28)*diffuse);
  if(K==1.){ // tarmac
    float grain=hash(floor(P.xz*60.));
    float wear=.027*(noise(P.xz*vec2(1.6,.095))-.5)+.034*(noise(P.xz*.31)-.5);
    c=C+wear+(.093*(grain-.5))/(1.+d*.075);
    c+=vec3(.12,.13,.14)*pow(1.-abs(dot(n,v)),6.);
  } else if(K==2.){ // Atlantic
    vec2 p=P.xz*vec2(.45,1.9);
    float f=noise(p+time*.52)*.67+noise(p*1.8-time*.42)*.33;
    c=mix(vec3(.02,.50,.68),vec3(.14,.87,.84),f);
    c+=.33*smoothstep(.67,.75,f);
  } else if(K==3.){ // lacquer and glass
    vec3 r=reflect(-v,n);
    float edge=pow(1.-abs(dot(v,n)),3.);
    c=C*(.69+.50*diffuse+.13*n.y)+.06*vec3(.83,.87,1.)*max(0.,r.y);
    c+=vec3(.12,.18,.23)*edge+vec3(.24,.25,.26)*pow(max(0.,dot(r,light)),16.);
    c+=.08*smoothstep(.065,.08,r.y)*(1.-smoothstep(.08,.19,r.y));
    if(C.r>.95 && C.b>.67) c+=.11;
    c*=.84+.16*smoothstep(.08,.52,P.y-floor(P.y/50.)*50.);
    if(body.w>.005){
      // Local coordinates keep paint transfer and torn lacquer fixed to the dent.
      vec2 uv=vec2(body.x+body.z*.91,body.y+.08*body.x);
      float tear=noise(uv*vec2(5.,85.));
      float scuff=noise(uv*vec2(14.,31.));
      float patchiness=.55*tear+.45*scuff;
      float scratch=smoothstep(.71,.84,tear)*smoothstep(.36,.67,scuff);
      float worn=smoothstep(.56,.88,patchiness+.31*body.w)*body.w;
      vec3 steel=vec3(.16,.18,.21)+vec3(.55,.58,.59)*(scratch+.26*diffuse);
      c=mix(c*(1.-body.w*.27),steel,clamp(worn+.31*scratch*body.w*body.w,0.,1.));
    }
  } else if(K==4.){ c=C; }
  else if(K==5.){c=C*(1.+.13*sin(time*6.+P.x*.5));}
  else if(K==6.){c=C; color=vec4(c,.31);return;}
  else if(K==7.){c=C; color=vec4(c,.6);return;}
  float fog=1.-exp(-pow(d/(K==2.?360.:194.),1.7));
  vec3 seaMist=vec3(.975,.84,.704);
  color=vec4(mix(c,seaMist,fog),1.);
}`;
