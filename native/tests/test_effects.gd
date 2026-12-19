extends SceneTree
## Verify the scene's actual geometry batches and camera response.

const Effects := preload("res://effects.gd")
var failed := false

func _initialize() -> void:
	_run.call_deferred()

func _check(ok: bool, label: String) -> void:
	if not ok:
		push_error(label)
		failed = true


func _glass(fx: Effects, a: Dictionary, b: Dictionary) -> void:
	fx.clear()
	var left := Transform3D(Basis.IDENTITY, Vector3(-2, 0.043, 0))
	var right := Transform3D(Basis(Vector3.UP, PI * 0.5), Vector3(2, 0.043, 0))
	a.impact = {"id":2, "at":0.0, "kind":"car", "s":0.0, "x":0.0, "power":1.0, "side":1, "pane":0, "fracture":3}
	b.impact = a.impact.duplicate()
	b.impact.pane = 2
	a.origins[0] = 0
	b.origins[2] = 2
	for c: Dictionary in [a, b]:
		c.s = 0.0
		c.v = 0.0
		c.grind = 0.0
		c.drift = false
		c.brake = false
	var count := 0
	for i in 2:
		fx.begin_frame(0.0, Transform3D.IDENTITY)
		fx.racer(a, left)
		fx.racer(b, right)
		fx.submit()
		if i:
			_check(fx._particles.size() == count, "Repeated snapshot emits no more glass")
		count = fx._particles.size()
	var screen := 0
	var side := 0
	var sparks := 0
	for p in fx._particles:
		if p.kind == Effects.Kind.SPARK:
			sparks += 1
		if p.kind != Effects.Kind.GLASS:
			continue
		if p.origin.is_equal_approx(left * fx._glass_origins[0]):
			screen += 1
		elif p.origin.is_equal_approx(right * fx._glass_origins[8]):
			side += 1
		else:
			_check(false, "Chips must originate from a fractured pane")
		var ground := p.chip_position(p.bounce)
		_check(absf(ground.y - 0.055) < 0.0001 and p.chip_position(p.bounce + 0.05).y > ground.y, "Glass bounces at road level")
	_check(screen > 0 and side > 2 * screen, "Tempered glass releases more debris than the laminate")
	_check(sparks == 34, "One shared spark burst")
	fx.begin_frame(1.1, Transform3D.IDENTITY)
	a.impact.merge({"id":3, "at":1.1, "fracture":0, "pane":-1}, true)
	fx.racer(a, left)
	fx.submit()
	for p in fx._particles:
		_check(p.kind != Effects.Kind.GLASS, "No glass on unchanged panes")


func _mounts(fx: Effects, car: Dictionary) -> void:
	fx.clear()
	car.impact = null
	car.brake = true
	car.dents[3] = 66
	car.dents[5] = 65
	var offset := Vector3(0, 0.04, -0.29)
	var mounts := PackedVector3Array([Vector3.ZERO, offset, offset, offset])
	fx.begin_frame(0.0, Transform3D.IDENTITY)
	fx.racer(car, Transform3D.IDENTITY, mounts)
	fx.submit()
	_check(fx._light.multimesh.visible_instance_count == 3, "Only the surviving brake light glows")
	car.brake = false
	car.gas = true
	fx.begin_frame(0.1, Transform3D.IDENTITY)
	fx.racer(car, Transform3D.IDENTITY, mounts)
	fx.submit()
	_check(fx._particles.size() == 1 and is_equal_approx(fx._particles[0].origin.z, 2.38 + offset.z), "Exhaust follows rear crush")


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
	_check(fx._surface.multimesh.visible_instance_count>0, "Smoke and metal fragments")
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
	_glass(fx, me, other)
	_mounts(fx, me)
	scene.queue_free()
	await process_frame
	if not failed:
		print("Effects OK: rival, contacts, camera, tyre marks, limits and rematch.")
	quit(1 if failed else 0)
