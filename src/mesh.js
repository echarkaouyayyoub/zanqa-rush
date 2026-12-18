// Static, non-indexed, faceted geometry. Local -Z points along the road.
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>mul(a,1/(Math.hypot(...a)||1));
const worldUp=[0,1,0];
const basis=(yaw=0,slope=0)=>{
  const s=Math.sin(yaw),c=Math.cos(yaw),r=[c,0,-s],back=unit([s,-slope,c]);
  return [...r,...cross(back,r),...back];
};
const transform=(p,b,o)=>[0,1,2].map(i=>o[i]+p[0]*b[i]+p[1]*b[i+3]+p[2]*b[i+6]);
const xyz=(p,h=0)=>[p.x,p.y+h,p.z];
const rgbMap=new Map();
function rgb(hex) {
  if(!rgbMap.has(hex)){
    const c=parseInt(hex.slice(1),16);
    rgbMap.set(hex,[(c>>16)/255,((c>>8)&255)/255,(c&255)/255]);
  }
  return rgbMap.get(hex);
}
class Mesh {
  constructor(kind=0) {this.data=[];this.kind=kind;}
  place(pos,rot=0,pitch=0) {this.b=pos?basis(rot,pitch):null;this.o=pos;return this;}
  tri(a,b,c,color) {
    if(this.b) {
      a=transform(a,this.b,this.o);b=transform(b,this.b,this.o);c=transform(c,this.b,this.o);
    }
    const n=unit(cross(sub(b,a),sub(c,a))),r=rgb(color);
    for(const p of [a,b,c])this.data.push(p[0],p[1],p[2],n[0],n[1],n[2],r[0],r[1],r[2],this.kind);
  }
  quad(a,b,c,d,color){this.tri(a,b,c,color);this.tri(c,d,a,color);}
  box(x,y,z,w,h,d,color,yaw=0) {
    const b=basis(yaw),o=[x,y,z],p=[];
    for(let i=0;i<8;i++)p.push(transform([(i&1?.5:-.5)*w,(i&2?.5:-.5)*h,(i&4?.5:-.5)*d],b,o));
    for(const [a,c,e,f] of [[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]])
      this.quad(p[a],p[c],p[e],p[f],color);
  }
  tube(a,b,r,col,n=8) {
    const axis=unit(sub(b,a)),u=unit(cross(axis,Math.abs(axis[1])>.96?[1,0,0]:worldUp)),v=cross(axis,u);
    let last=mul(u,r);
    for(let i=1;i<=n;i++){
      const t=Math.PI*2*i/n,w=add(mul(u,r*Math.cos(t)),mul(v,r*Math.sin(t)));
      this.quad(add(a,last),add(b,last),add(b,w),add(a,w),col);
      this.tri(a,add(a,last),add(a,w),col);this.tri(b,add(b,w),add(b,last),col);
      last=w;
    }
  }
  cyl(x,y,z,r,h,c,n=12){this.tube([x,y-h/2,z],[x,y+h/2,z],r,c,n);}
}
