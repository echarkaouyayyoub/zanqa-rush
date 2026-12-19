shader_type sky;

float grain_at(vec2 cell) {
	vec3 p = fract(cell.xyx * vec3(.1031, .1030, .0973));
	p += dot(p, p.yzx + 33.33);
	return fract((p.x + p.y) * p.z);
}

float clouds_at(vec2 uv) {
	vec2 p = floor(uv);
	vec2 t = fract(uv);
	t = t * t * (3.0 - 2.0 * t);
	return mix(mix(grain_at(p), grain_at(p + vec2(1.0, 0.0)), t.x),
		mix(grain_at(p + vec2(0.0, 1.0)), grain_at(p + vec2(1.0)), t.x), t.y);
}

// Rotate between scales to avoid a visible lattice through successive octaves.
vec2 skyOctave(vec2 p){
	return vec2(1.71*p.x+1.29*p.y,1.71*p.y-1.29*p.x);
}
vec3 coastalSky(vec3 ray,float t,bool haze_only){
	vec3 sun=normalize(vec3(-.83,.52,.34));
	float h=max(0.0,ray.y);
	float facing=max(0.0,dot(sun,ray));
	// A thin warm band of sea mist under the much deeper blue air column.
	vec3 c=vec3(.092,.376,.675)+vec3(.54,.463,.305)*exp(-3.3*h)
		     +vec3(.308,.016,-.22)*exp(-12.0*h);
	if(h<=0.0 || haze_only) return c;
	c+=vec3(.326,.181,.044)*pow(facing,5.0)*smoothstep(0.0,.18,h);
	vec2 drift=vec2(-.006,.0015)*t;
	// High shear stretches this thin veil along the prevailing wind.
	vec2 high=ray.xz/(h+.16)+.45*drift;
	float shear=clouds_at(high*2.5);
	vec2 cirrus=vec2(high.x+.27*high.y,high.y*6.0+shear*1.5);
	float veil=.48*clouds_at(cirrus*1.8)+.30*clouds_at(cirrus*5.0)+.22*clouds_at(cirrus*11.0);
	c=mix(c,vec3(1.0,.947,.881),.36*smoothstep(.48,.85,veil)*shear*smoothstep(.07,.33,h));
	// Broken banks of lower clouds. Increase the projection height near the
	// horizon so the distant silhouettes disappear before they become subpixel.
	vec2 ground=ray.xz/(h+.19);
	vec2 p=ground*1.22+drift+vec2(12.27,7.9);
	vec2 q=skyOctave(p);
	vec2 r=skyOctave(q);
	vec2 s=skyOctave(r);
	vec2 u=skyOctave(s);
	float coarse=.44*clouds_at(p)+.24*clouds_at(q);
	float mid=clouds_at(r);
	float fine=.091*clouds_at(s)+.055*clouds_at(u)+.034*clouds_at(skyOctave(u));
	float detail=.14*mid+fine;
	float density=coarse+detail;
	float cover=smoothstep(.504,.595,density-.13*h)*smoothstep(.015,.125,h);
	if(cover>.001){
		// Sample the bank towards the light for a cool underside and a warm rim.
		vec2 offset=(sun.xz-ground*sun.y)*.18;
		float shade=.44*clouds_at(p+offset)+.24*clouds_at(q+skyOctave(offset));
		float light=clamp(.57+4.2*(coarse-shade)+1.75*(.595-density)+2.9*(fine-.09)+.27*(mid-.5),0.0,1.0);
		vec3 cloud=mix(vec3(.621,.69,.78),vec3(1.048,.99,.92),light);
		cloud+=vec3(.085,.052,.016)*pow(facing,4.0);
		c=mix(c,cloud,.95*cover);
	}
	// Broad forward scattering, a tighter aureole and the solar disc.
	float radius=length(ray-sun);
	c+=smoothstep(0.0,.06,h)*(1.0-.65*cover)*(vec3(.72,.435,.146)*exp(-6.4*radius)
		 +vec3(.9,.71,.56)*exp(-34.0*radius)+vec3(1.0-smoothstep(.007,.009,radius)));
	return c;
}

void sky() {
	// Ambient and reflection probes are disabled on the coast. Skip the
	// cloud octaves when Godot refreshes the unused environment cubemap.
	COLOR = coastalSky(normalize(EYEDIR), TIME, AT_CUBEMAP_PASS);
}
