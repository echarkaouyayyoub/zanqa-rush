// Evaluate the wave height and both analytic partials from four samples.
// Keep a mean normal when a projected pixel covers multiple wave crests.
vec3 swellAt(vec2 uv,float footprint){
	if(footprint>1.65) return vec3(0.0);
	vec2 cell=floor(uv);
	vec2 f=fract(uv);
	vec2 w=f*f*(3.0-2.0*f);
	float a=grain_at(cell);
	float b=grain_at(cell+vec2(1.0,0.0));
	float c=grain_at(cell+vec2(0.0,1.0));
	float d=grain_at(cell+vec2(1.0));
	vec2 gradient=6.0*f*(1.0-f)*vec2(mix(b-a,d-c,w.y),mix(c-a,d-b,w.x));
	float height=mix(mix(a,b,w.x),mix(c,d,w.x),w.y)-.5;
	return vec3(gradient,height)*(1.0-smoothstep(.45,1.65,footprint));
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
	float swell=a.z+b.z+.26*sin(48.0*v.x+time)+.13*sin(217.0*v.z-time);
	vec2 uvX=vec2(v.x*174.0+time*.33, v.y*465.0-time*.56+swell);
	vec2 uvZ=vec2(v.z*153.0-time*.21, v.y*473.0-time*.67-swell);
	float ripples=mix(waves(uvX),waves(uvZ),.16+.68*smoothstep(.42,.82,abs(v.x)))-.5;
	float attenuation=(1.0-smoothstep(.73,1.65,fwidth(v.y)*465.0))*smoothstep(0.0,.078,v.y);
	slope+=v.xz*ripples*.153*attenuation*smoothstep(.05,.33,length(dx));
	vec3 n=normalize(vec3(-slope.x,1.0,-slope.y));
	vec3 sun=normalize(vec3(-.83,.52,.34));
	// The central section of the sea wall is straight. The two ends bend inland.
	float bend=max(0.0,abs(p.y+15.0)-125.0);
	float coast=mix(-16.5+.00365*bend*bend-p.x,50.0,isRealMap);
	float shallow=1.0-smoothstep(2.0,47.0,coast);
	vec3 water=mix(vec3(.014,.225,.327),vec3(.025,.427,.475),shallow);
	water+=vec3(.014,.087,.099)*(a.z+.5*b.z);
	vec3 r=reflect(-v,n);
	vec3 reflected=mix(vec3(.604,.714,.781),vec3(.214,.483,.735),smoothstep(.04,.65,r.y));
	reflected+=vec3(.22,.128,.04)*pow(max(0.0,dot(r,sun)),6.0);
	float fresnel=.023+.62*pow(1.0-clamp(dot(v,n),0.0,1.0),5.0);
	vec3 color=mix(water,reflected,fresnel);
	// Widen the glints and conserve their energy at distance.
	vec3 halfVector=normalize(v+sun);
	float width=.0035+.052*smoothstep(.08,2.8,length(dx));
	vec3 error=n-halfVector;
	color+=vec3(1.0,.85,.63)*(.013/width)*exp(-dot(error,error)/width);
	if(coast<12.0){
		float surge=sin(1.26*coast+time*1.62+1.7*b.z+.8*a.z);
		float foam=.4*surge+.28+.41*c.z+1.27*d.z;
		color=mix(color,vec3(.92,.955,.928),.85*smoothstep(.43,.89,foam)*(1.0-smoothstep(.4,9.0,coast)));
	}
	float whitecap=smoothstep(.32,.48,.58*a.z+.42*b.z+.52*c.z+.15*d.z);
	return mix(color,vec3(.872,.935,.945),.83*whitecap);
}
