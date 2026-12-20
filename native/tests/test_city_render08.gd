extends SceneTree
## Verify identical city placement, signed wheels, marker and tile visibility
## against the baked production assets (not the old closed coastal route).
func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var sim := preload("res://race_sim.gd").new(false)
	var city := preload("res://city_sim.gd").new()
	var data: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://generated/city.json"))
	city.setup(data)
	var scene := preload("res://scenery.gd").new()
	root.add_child(scene)
	scene.setup(sim,city)
	if scene.set_quality("high")!="high" or not is_equal_approx(scene._detail_range(2,false),58.0) or not is_equal_approx(scene._detail_range(2,true),66.0):
		push_error("High LOD or exit hysteresis mismatch.");quit(1);return
	if scene.set_quality("balanced")!="balanced" or not is_equal_approx(scene._detail_range(1,false),140.0) or not is_equal_approx(scene._detail_range(2,false),36.0):
		push_error("Balanced LOD ranges mismatch.");quit(1);return
	if scene._level.size()!=scene._groups.size() or not 2 in scene._level or scene._visibility_grid.is_empty():
		push_error("Missing baked detail levels or spatial index.");quit(1);return
	scene.set_quality("auto")
	var c: Dictionary = sim.create([{"id":"p","name":"Pilote","color":sim.colors[0],"model":"golf"}]).cars[0]
	var index: int = city.points[0]
	var pos: Vector2 = city.nodes[index]
	var next: int = city.links[index][0]
	var back: Vector2 = pos-city.nodes[next]
	c.merge({"cityX":pos.x,"cityZ":pos.y,"heading":atan2(back.x,back.y),"v":12.0,"reverse":false,"wheelDistance":0.0},true)
	var course := {"from":index,"to":next,"passed":false}
	scene.update_view([c],c,c.color,0.0,0.0,{},"golf",course)
	var body: Node3D = scene._cars[0]
	var mat: ShaderMaterial = body.get_child(0).material_override
	if not scene._city_world or body.position.distance_to(Vector3(pos.x,.043,pos.y))>.002 or not is_equal_approx(body.rotation.y,c.heading):
		push_error("City pose not authoritative.");quit(1);return
	if not scene._markers[0].visible or scene._markers[0].position.distance_to(Vector3(pos.x,0,pos.y))>.01:
		push_error("City marker not positioned.");quit(1);return
	var before := scene._camera.position
	c.wheelDistance=-1.0;c.reverse=true;c.heading=wrapf(c.heading+.3,-PI,PI)
	scene.update_view([c],c,c.color,.08,0.0,{},"golf",course)
	if float(mat.get_shader_parameter("wheelSpin"))<=0.0 or scene._camera.position.distance_to(before)>5.0:
		push_error("Reverse wheel or chase damping mismatch.");quit(1);return
	# Abrupt headings test the worst case, not a plausible physics movement.
	# Camera is always behind the chassis, view right matches vehicle right.
	for heading: float in [0.0,PI/2.0,PI,-PI+.01,-PI/2.0,0.0]:
		c.heading=heading
		c.reverse=not c.reverse
		scene.update_view([c],c,c.color,float(scene._chase.time)+.05,0.0,{},"golf",course)
		var displacement := scene._camera.position-Vector3(c.cityX,0,c.cityZ)
		var back_proj := displacement.dot(Vector3(sin(heading),0,cos(heading)))
		var right := scene._camera.basis.x.dot(Vector3(cos(heading),0,-sin(heading)))
		if back_proj<.4 or right<.75:
			push_error("Camera inversion in city: %f / %f" % [back_proj,right]);quit(1);return
	var map := preload("res://city_map.gd").new()
	map.network=city;root.add_child(map);map.size=Vector2(220,220)
	for heading: float in [0.0,PI/2.0,PI,-PI/2.0]:
		c.heading=heading;map.update_map(c,course,[c]);map.refresh_camera(true)
		var ahead := pos+Vector2(-sin(heading),-cos(heading))*80
		var right := pos+Vector2(cos(heading),-sin(heading))*40
		var a: Vector2=map._on_map(ahead)-map._on_map(pos)
		var r: Vector2=map._on_map(right)-map._on_map(pos)
		if absf(a.x)>.005 or a.y>=0 or r.x<=0 or absf(r.y)>.005:
			push_error("Navigation heading or right axis inverted");quit(1);return
	map.overview=true;map.refresh_camera(true)
	var north: Vector2=map._on_map(pos+Vector2(0,-50))-map._on_map(pos)
	if absf(north.x)>.005 or north.y>=0:
		push_error("Overview not north-up");quit(1);return
	map.queue_free()
	print("City render 0.10 OK: detail tiers, quality profiles, world pose, reverse, shortest-arc chase, marker and heading-up local map.")
	scene.queue_free()
	await process_frame
	quit()
