extends SceneTree
## Verify the scene's actual geometry batches and camera response.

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
	var fx := scene._effects
	var cars: Array = sim.create([
		{"id":"a", "name":"A", "color":sim.colors[0]},
		{"id":"b", "name":"B", "color":sim.colors[1]}
	]).cars
	var me: Dictionary = cars[0]
	var other: Dictionary = cars[1]
	me.v = 30.0
	me.s = 30.0
	other.s = 34.0
	other.v = 25.0
	other.boost = true
	scene.update_view(cars, me, me.color, 0.0)
	_check(fx._light.multimesh.visible_instance_count > 0, "Rival exhaust")
	me.impact = {"id":1, "at":0.2, "s":32.0, "x":0.0, "kind":"car", "side":1, "end":1, "power":0.94}
	other.impact = me.impact
	me.brake = true
	other.boost = false
	scene.update_view(cars, me, me.color, 0.2, 1.0)
	var displaced := scene._camera.position
	var count := fx._particles.size()
	_check(fx._seen.size()==1 and count>30, "Shared collision and debris")
	_check(fx._surface.multimesh.visible_instance_count>0, "Smoke and glass")
	scene.update_view(cars, me, me.color, 0.2, 0.0)
	_check(count==fx._particles.size(), "No repeated particles on pause")
	_check(scene._camera.position.distance_to(displaced)>0.01, "Camera responds to setting")
	_check(scene._camera_kick(me,sim.point(me.s),0.2,0.0)==Vector3.ZERO, "Disabled camera kick")
	for i in 180:
		me.s += 1.0
		other.s += 1.0
		me.grind = 0.9
		other.drift = true
		scene.update_view(cars, me, me.color, 0.2+(i+1)/30.0)
		_check(fx._particles.size()<=fx.MAX_PARTICLES and fx._marks.size()<=fx.MAX_MARKS, "Bounded effects")
	_check(fx._marks.size()>0 and fx._seen.is_empty(), "Tyre tracks and expired contact")
	scene.update_view(cars, me, me.color, -3.0)
	_check(fx._marks.is_empty() and fx._particles.is_empty(), "Rematch clears effects")
	_check(fx._light.multimesh.visible_instance_count==0 and fx._surface.multimesh.visible_instance_count==0, "No stale geometry")
	scene.queue_free()
	await process_frame
	if not failed:
		print("Effects OK: rival, contacts, camera, tyre marks, limits and rematch.")
	quit(1 if failed else 0)
