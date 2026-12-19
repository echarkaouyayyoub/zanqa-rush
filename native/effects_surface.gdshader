shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, fog_disabled, shadows_disabled;

varying flat float profile;

void vertex() {
	profile = INSTANCE_CUSTOM.x;
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	vec3 tint = COLOR.rgb;
	float opacity = COLOR.a;
	if (profile > 0.75) {
		// Two grooves and a feathered outer edge across the tread.
		opacity *= 1.0 - smoothstep(0.72, 1.0, abs(p.y));
		opacity *= 0.62 + 0.38 * smoothstep(0.0, 0.12, abs(abs(p.y) - 0.38));
	} else if (profile > 0.25) {
		// Asymmetric shard. Tumbling changes the light caught by its facets.
		opacity *= 1.0 - step(UV.x, abs(p.y + 0.25 * p.x));
		tint *= 0.45 + 0.55 * abs(NORMAL.z);
	} else {
		// Three soft lobes form a puff without a noise texture.
		float r = dot(p, p);
		vec2 q = p - vec2(0.32, -0.28);
		float edge = min(r, 0.18 + 2.4 * dot(q, q));
		q = p + vec2(0.34, 0.22);
		edge = min(edge, 0.11 + 2.3 * dot(q, q));
		opacity *= 1.0 - smoothstep(0.0, 0.92, edge);
		tint *= 0.94 - 0.12 * p.y;
	}
	ALBEDO = OUTPUT_IS_SRGB ? tint : pow(tint, vec3(2.2));
	ALPHA = opacity;
}
