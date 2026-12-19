shader_type spatial;
render_mode unshaded, cull_disabled, fog_disabled, shadows_disabled;

varying vec3 point_ws;
varying vec3 normal_ws;
varying vec4 body;

float grain_at(vec2 cell) {
	vec3 p = fract(cell.xyx * vec3(.1031, .1030, .0973));
	p += dot(p, p.yzx + 33.33);
	return fract((p.x + p.y) * p.z);
}

float waves(vec2 uv) {
	vec2 p = floor(uv);
	vec2 t = fract(uv);
	t = t * t * (3.0 - 2.0 * t);
	return mix(mix(grain_at(p), grain_at(p + vec2(1.0, 0.0)), t.x),
		mix(grain_at(p + vec2(0.0, 1.0)), grain_at(p + vec2(1.0)), t.x), t.y);
}

void vertex() {
	body = vec4(VERTEX,max(0.0,round(COLOR.a*255.0)-32.0)/63.0);
	point_ws = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	normal_ws = MODEL_NORMAL_MATRIX * NORMAL;
}

void fragment() {
	vec3 delta = CAMERA_POSITION_WORLD - point_ws;
	float dist = length(delta);
	vec3 v = normalize(delta);
	vec3 n = dot(v, normal_ws) > 0.0 ? normal_ws : -normal_ws;
	vec3 sun = normalize(vec3(-.54, .83, .35));
	float diffuse = max(0.0, dot(sun, n));
	vec3 tint = COLOR.rgb;
	int kind = int(round(COLOR.a * 255.0));
	vec3 c = tint * (vec3(.68, .715, .81) + vec3(.47, .398, .28) * diffuse);
	if (kind == 1) {
		float grain = grain_at(floor(point_ws.xz * 60.0));
		float wear = .027 * (waves(point_ws.xz * vec2(1.6, .095)) - .5)
			+ .034 * (waves(point_ws.xz * .31) - .5);
		c = tint + wear + (.093 * (grain - .5)) / (1.0 + dist * .075);
		c += vec3(.12, .13, .14) * pow(max(0.0, 1.0 - abs(dot(n, v))), 6.0);
	} else if (kind == 2) {
		vec2 p = point_ws.xz * vec2(.45, 1.9);
		float f = waves(p + TIME * .52) * .67 + waves(p * 1.8 - TIME * .42) * .33;
		c = mix(vec3(.02, .50, .68), vec3(.14, .87, .84), f);
		c += .33 * smoothstep(.67, .75, f);
	} else if (kind == 3 || kind >= 32) {
		vec3 r = reflect(-v, n);
		float edge = pow(max(0.0, 1.0 - abs(dot(v, n))), 3.0);
		c = tint * (.69 + .50 * diffuse + .13 * n.y) + .06 * vec3(.83, .87, 1.0) * max(0.0, r.y);
		c += vec3(.12, .18, .23) * edge + vec3(.24, .25, .26) * pow(max(0.0, dot(r, sun)), 16.0);
		c += .08 * smoothstep(.065, .08, r.y) * (1.0 - smoothstep(.08, .19, r.y));
		if (tint.r > .95 && tint.b > .67) { c += .11; }
		c *= .84 + .16 * smoothstep(.08, .52, mod(point_ws.y, 50.0));
		if(body.w>.005){
			// Local coordinates keep paint transfer and torn lacquer fixed to the dent.
			vec2 uv=vec2(body.x+body.z*.91,body.y+.08*body.x);
			float tear=waves(uv*vec2(5.,85.));
			float scuff=waves(uv*vec2(14.,31.));
			float patchiness=.55*tear+.45*scuff;
			float scratch=smoothstep(.71,.84,tear)*smoothstep(.36,.67,scuff);
			float worn=smoothstep(.56,.88,patchiness+.31*body.w)*body.w;
			vec3 steel=vec3(.16,.18,.21)+vec3(.55,.58,.59)*(scratch+.26*diffuse);
			c=mix(c*(1.-body.w*.27),steel,clamp(worn+.31*scratch*body.w*body.w,0.,1.));
		}
	} else if (kind == 4) {
		c = tint;
	} else if (kind == 5) {
		c = tint * (1.0 + .13 * sin(TIME * 6.0 + point_ws.x * .5));
	}
	float fog = 1.0 - exp(-pow(dist / (kind == 2 ? 360.0 : 194.0), 1.7));
	c = mix(c, vec3(.975, .84, .704), fog);
	ALBEDO = OUTPUT_IS_SRGB ? c : pow(max(c, vec3(0.0)), vec3(2.2));
}
