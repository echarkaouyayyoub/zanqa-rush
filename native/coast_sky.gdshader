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

void sky() {
	vec3 ray = normalize(EYEDIR);
	float h = max(0.0, ray.y);
	vec3 c = mix(vec3(1.0, .835, .662), vec3(.38, .795, .895), smoothstep(0.0, .24, h));
	c = mix(c, vec3(.05, .36, .74), smoothstep(.12, .74, h));
	vec2 uv = ray.xz / (h + .02) * vec2(.78, 1.95) + vec2(TIME * .012, 0.0);
	float clouds = clouds_at(uv) * .6 + .27 * clouds_at(uv * 2.3) + .13 * clouds_at(uv * 5.0);
	c = mix(c, vec3(1.0, .963, .887), smoothstep(.565, .7, clouds) * .87 * smoothstep(.025, .16, h));
	float glow = max(0.0, dot(ray, normalize(vec3(-.62, .23, .75))));
	c += vec3(.5, .32, .12) * pow(glow, 18.0) + vec3(.55, .55, .48) * smoothstep(.9986, .9989, glow);
	COLOR = c;
}
