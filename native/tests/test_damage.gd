extends SceneTree
## Verify real meshes, including two competitors that chose the same paint.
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
	var players := []
	for i in 4:
		players.append({"id":str(i),"name":str(i),"color":sim.colors[0]})
	var cars: Array = sim.create(players).cars
	var model := int(scene._paints[sim.colors[0]])
	var base: ArrayMesh = scene._models[model]
	var count := base.surface_get_array_len(0)
	var shapes := []
	for i in 4:
		var c: Dictionary = cars[i]
		c.dents[i*3+1] = 88
		c.glass[i] = 3
		var variant: Dictionary = scene._damage.variant(c,model)
		_check(variant.body != base and variant.body not in shapes, "Driver owns the damage mesh")
		shapes.append(variant.body)
		_check(variant.body.surface_get_array_len(0) > count, "Glass replacement missing")
		_check(variant.body.surface_get_material(0) == scene._solid, "Damaged car uses solid shader")
		_check(variant.body.get_aabb().size.is_finite(), "Non-finite damaged mesh")
		_check((variant.mounts[2].length() > 0.0) == (i == 1), "Exhaust follows tail deformation only")
		_check(scene._damage.variant(c.duplicate(true),model).body == variant.body, "Duplicate packet rebuilt body")
	scene.update_view(cars,cars[0],sim.colors[0],2.0)
	for i in 4:
		_check(scene._cars[i].get_child(0).mesh == shapes[i], "Grid mesh mismatch")
	scene.update_view([],{},sim.colors[0],2.0,0.0,{"car":cars[3],"angle":-1.5})
	_check(scene._cars[0].get_child(0).mesh == shapes[3] and not scene._cars[1].visible, "Rival inspection")
	var all: Dictionary = cars[0]
	all.dents.fill(100)
	all.glass.fill(3)
	all.origins = [2,0,1,1]
	var crumpled: Dictionary = scene._damage.variant(all,model)
	_check(crumpled.body != shapes[0] and crumpled.body.surface_get_array_len(0) > count, "Combined damage")
	_check(crumpled.body.get_aabb().size.is_finite(), "Combined AABB")
	var fresh: Array = sim.create(players).cars
	scene.update_view(fresh,fresh[0],sim.colors[0],-3.0)
	for i in 4:
		_check(scene._cars[i].get_child(0).mesh == base, "Rematch must restore pristine model")
	_check(base.surface_get_array_len(0)==count, "Base geometry changed")
	scene.queue_free()
	await process_frame
	if not failed:
		print("Damage OK: four drivers, same paint, mounts, snapshots, combined damage and rematch.")
	quit(1 if failed else 0)
