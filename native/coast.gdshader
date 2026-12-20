shader_type spatial;
render_mode unshaded, cull_disabled, fog_disabled, shadows_disabled;

varying vec3 point_ws;
varying vec3 normal_ws;
varying vec4 zr_body;
varying vec3 zr_route;
varying float zr_height;
varying vec3 zr_axis_x;
varying vec3 zr_axis_y;
varying vec3 zr_axis_z;
uniform sampler2D sunMap : filter_nearest, repeat_disable;
uniform sampler2D surfaceMap : filter_linear_mipmap, repeat_enable;
uniform vec2 zr_road = vec2(0.0);
uniform float wheelSpin = 0.0;
uniform vec2 zr_steering = vec2(0.0);
uniform float wheelSpinSplit = 0.0;
uniform vec3 zr_front_wheel = vec3(.88,.351,-1.32);
uniform vec3 zr_rear_wheel = vec3(.88,.351,1.32);
uniform vec3 sunProjection = vec3(72.0,360.0,640.0);
uniform float isRealMap = 0.0;
uniform float cityMode = 0.0;
uniform float roadHalf = 8.6;
uniform float zr_braking = 0.0;
uniform mat3 zr_chassis = mat3(1.0);
uniform vec3 zr_chassis_offset = vec3(0.0);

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

#include "res://city.gdshaderinc"
#include "res://finish.gdshaderinc"
#include "res://atlantic.gdshaderinc"

void vertex() {
	float kind = round(COLOR.a*255.0);
	zr_body = vec4(VERTEX,(kind>=32.0 && kind<96.0)?(kind-32.0)/63.0:0.0);
	zr_route = vec3(UV,UV2.x);
	zr_axis_x = MODEL_MATRIX[0].xyz;
	zr_axis_y = MODEL_MATRIX[1].xyz;
	zr_axis_z = MODEL_MATRIX[2].xyz;
	if (kind >= 13.0 && kind <= 15.0) {
		vec3 wheel = VERTEX.z < 0.0 ? zr_front_wheel : zr_rear_wheel;
		float axle = wheel.z;
		if (kind != 15.0) {
			float phase = wheelSpin+sign(VERTEX.x)*wheelSpinSplit;
			float co = cos(phase), si = sin(phase);
			mat2 spin = mat2(vec2(co,si),vec2(-si,co));
			VERTEX.yz = spin*(VERTEX.yz-vec2(wheel.y,axle))+vec2(wheel.y,axle);
			NORMAL.yz = spin*NORMAL.yz;
		}
		if (axle < 0.0) {
			vec2 pivot = vec2(sign(VERTEX.x)*wheel.x,axle);
			float angle = VERTEX.x < 0.0 ? zr_steering.x : zr_steering.y;
			float co = cos(angle), si = sin(angle);
			mat2 steer = mat2(vec2(co,-si),vec2(si,co));
			VERTEX.xz = steer*(VERTEX.xz-pivot)+pivot;
			NORMAL.xz = steer*NORMAL.xz;
		}
	} else {
		VERTEX = zr_chassis*VERTEX+zr_chassis_offset;
		NORMAL = zr_chassis*NORMAL;
	}
	zr_height = VERTEX.y;
	point_ws = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	normal_ws = MODEL_NORMAL_MATRIX * NORMAL;
}

void fragment() {
	vec3 delta = CAMERA_POSITION_WORLD - point_ws;
	float dist = length(delta);
	vec3 v = normalize(delta);
	vec3 normal = normalize(normal_ws);
	vec3 n = dot(v, normal)>0.0 ? normal : -normal;
	vec3 lightDir = normalize(vec3(-.83,.52,.34));
	float diffuse = max(0.0,dot(lightDir,n));
	float sun = dayLight(point_ws,diffuse);
	float kind = round(COLOR.a*255.0);
	if (kind >= 32.0 && kind < 96.0) { kind = 3.0; }
	vec3 tint = COLOR.rgb;
	vec3 c = tint;
	if (kind == 2.0) {
		c = oceanColor(point_ws,v,TIME);
	} else if (kind == 3.0 || (kind >= 13.0 && kind <= 20.0)) {
		c = vehicleColor(kind,zr_body.xyz,point_ws,tint,n,v,sun,inTunnel(zr_road.x),zr_body.w,zr_height,mat3(zr_axis_x,zr_axis_y,zr_axis_z),zr_road);
		if (kind == 18.0) { c=mix(c,vec3(1.0,.10,.035),zr_braking*.58*smoothstep(.16,.55,tint.r)); }
		if (kind == 19.0) { c+=vec3(.29,.32,.39)*inTunnel(zr_road.x)*smoothstep(.45,.88,tint.b); }
	} else if (kind == 0.0 || kind == 1.0 || (kind >= 21.0 && kind <= 31.0) || (kind >= 96.0 && kind <= 100.0)) {
		c = streetColor(kind,point_ws,tint,n,v,zr_route,sun,diffuse,dist);
	} else if (kind == 5.0) {
		c = tint*(1.0+.13*sin(TIME*6.0+point_ws.x*.5));
	}
	float fog = 1.0-exp(-pow(dist/(kind==2.0?650.0:340.0),1.6));
	c = mix(c,vec3(.91,.855,.78),fog);
	ALBEDO = OUTPUT_IS_SRGB ? c : pow(max(c,vec3(0.0)),vec3(2.2));
}
