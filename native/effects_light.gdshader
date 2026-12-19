shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, fog_disabled, shadows_disabled;

varying flat float streak;

void vertex() {
	streak = INSTANCE_CUSTOM.x;
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float halo = max(0.0, 1.0 - dot(p, p));
	vec3 tint = COLOR.rgb;
	float light = halo * halo;
	if (streak > 0.5) {
		// The hot leading edge points along the particle's velocity.
		float head = smoothstep(0.1, 0.9, UV.x);
		float core = 1.0 - smoothstep(0.0, 0.18 + 0.24 * head, abs(p.y));
		tint = mix(tint, vec3(1.0, 0.98, 0.76), core * head);
		light = (0.55 * halo + core) * smoothstep(0.0, 0.5, UV.x)
			* (1.0 - smoothstep(0.89, 1.0, UV.x));
	}
	ALBEDO = OUTPUT_IS_SRGB ? tint : pow(tint, vec3(2.2));
	ALPHA = min(1.0, light * COLOR.a);
}
