extends SceneTree
## Each production model must survive a complete native scene and damage pass.
var failed := false

func _initialize() -> void:
	_run.call_deferred()

func _check(ok: bool, label: String) -> void:
	if not ok:
		push_error(label)
		failed = true

func _run() -> void:
	var sim := preload("res://race_sim.gd").new()
	var scene := preload("res://scenery.gd").new()
	root.add_child(scene)
	scene.setup(sim)
	var ids := ["zr27","golf","m3","mustang"]
	var players := []
	for i in ids.size():
		players.append({"id":str(i),"name":ids[i],"color":sim.colors[0],"model":ids[i]})
	var cars: Array = sim.create(players).cars
	var stock := []
	var broken := []
	for i in ids.size():
		var id: String = ids[i]
		var car: Dictionary = cars[i]
		car.model=id
		car.steerAngle=.28
		scene._draw_car(i,car,.0)
		var body: MeshInstance3D = scene._cars[i].get_child(0)
		var model_index := int(scene._model_paints[id][sim.colors[0]])
		stock.append(scene._models[model_index])
		_check(body.mesh == stock[i],"Selected body mismatch: "+id)
		_check(body.mesh.surface_get_array_len(0) <= 10000*3,"Stock triangle budget exceeded: "+id)
		var spec: Dictionary = scene._specs[id]
		var mat: ShaderMaterial = body.material_override
		var front: Vector3 = mat.get_shader_parameter("zr_front_wheel")
		var rear: Vector3 = mat.get_shader_parameter("zr_rear_wheel")
		_check(is_equal_approx(rear.z-front.z,float(spec.wheelbase)) and is_equal_approx(front.x*2,float(spec.trackF)),"Wrong axle geometry: "+id)
		var steer: Vector2 = mat.get_shader_parameter("zr_steering")
		_check(is_equal_approx(float(spec.wheelbase)/tan(steer.x)+front.x,float(spec.wheelbase)/tan(steer.y)-front.x),"Ackermann mismatch: "+id)
		car.dents.fill(83)
		car.glass.fill(3)
		car.origins=[2,1,0,2]
		scene._draw_car(i,car,.2)
		broken.append(body.mesh)
		_check(body.mesh != stock[i] and body.mesh.get_aabb().size.is_finite(),"Per-model damage mesh: "+id)
		_check(body.mesh.surface_get_array_len(0)!=stock[i].surface_get_array_len(0),"Fracture replacement missing: "+id)
		scene._draw_car(i,car,.2)
		_check(body.mesh==broken[i],"Duplicate snapshot rebuilt mesh: "+id)
	_check(stock[0]!=stock[1] and stock[1]!=stock[2] and stock[2]!=stock[3],"All models share a paint but have distinct geometry")
	# Returning to the showroom is a clean model-specific copy, not the wreck.
	scene.update_view([],{},sim.colors[0],0.0,0.0,{},"mustang")
	_check(scene._cars[0].get_child(0).mesh==stock[3],"Showroom model selection mismatch")
	scene.queue_free()
	await process_frame
	if not failed:
		print("Models 0.7 OK: silhouettes, axles, steering, glass damage, variant caching, showroom.")
	quit(1 if failed else 0)
