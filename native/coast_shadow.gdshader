shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, fog_disabled, shadows_disabled;
varying vec2 sample_pos;
uniform vec2 shadow_dir = vec2(0.0);
uniform float sun_strength = 1.0;
uniform float cityMode = 0.0;
uniform vec3 sunProjection = vec3(72.0,360.0,640.0);
uniform vec3 zr_bounds = vec3(1.08,2.21,0.0);
uniform sampler2D sunMap : filter_nearest, repeat_disable;
varying vec3 zr_world;
#include "res://shadow_field.gdshaderinc"

float rounded_box(vec2 p, vec2 b, float r) {
	vec2 q = abs(p)-b+r;
	return length(max(q,vec2(0.0)))+min(max(q.x,q.y),0.0)-r;
}
void vertex() {
	sample_pos = VERTEX.xz;
	zr_world = (MODEL_MATRIX*vec4(VERTEX,1.0)).xyz;
}
void fragment() {
	float contact = 1.0-smoothstep(-.1,.26,rounded_box(sample_pos-vec2(0.0,zr_bounds.z),zr_bounds.xy,.42));
	float castShadow = 1.0-smoothstep(-.13,.56,rounded_box(sample_pos-vec2(0.0,zr_bounds.z)-shadow_dir*.77,zr_bounds.xy+vec2(.10,.08),.48));
	float sky = zr_shadow_light(zr_world)*sun_strength;
	ALBEDO = OUTPUT_IS_SRGB ? COLOR.rgb : pow(COLOR.rgb,vec3(2.2));
	ALPHA = clamp(mix(.51,.63,cityMode)*contact+.28*sky*castShadow,0.0,.74);
}
