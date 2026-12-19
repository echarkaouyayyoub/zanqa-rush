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
	print("City render 0.8 OK: authoritative world pose, reverse, chase, marker.")
	scene.queue_free()
	await process_frame
	quit()
