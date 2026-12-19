float zr_shadow_light(vec3 p) {
	vec2 uv = (p.xz+vec2(.83,-.34)*(p.y/.52)+sunProjection.xy)/sunProjection.z;
	if (any(lessThan(uv,vec2(.001)))||any(greaterThan(uv,vec2(.999)))) { return 1.0; }
	float front = (p.y+4.15)*(6.0/255.0);
	return 1.0-smoothstep(front,front+.0065,texture(sunMap,uv).r);
}
