extends SceneTree
## Deterministic checks of the actual camera and material uniforms on a slope.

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
	var car: Dictionary = sim.create([{"id":"a","name":"A","color":sim.colors[0]}]).cars[0]
	var station := 0.0
	for k in range(0,ceili(sim.length),5):
		if absf(sim.point(k).slope)>absf(sim.point(station).slope):
			station = k
	car.merge({"s":station,"x":0.0,"v":20.0,"vx":-4.0,"heading":.32,"steerAngle":.24,"turn":-.9},true)
	var pose: Transform3D = scene._draw_car(0,car,0.0)
	var wheel_mat: ShaderMaterial = scene._cars[0].get_child(0).material_override
	var steering: Vector2 = wheel_mat.get_shader_parameter("zr_steering")
	var road: Dictionary = sim.point(station)
	var normal := Vector3(-road.fx*road.slope,1,-road.fz*road.slope).normalized()
	_check(pose.basis.y.dot(normal)>.99999 and absf(pose.basis.x.dot(normal))<.00001,"A rotated car stays on the graded road plane")
	_check((-pose.basis.z).dot(Vector3(-road.fz,0,road.fx))>.3,"Physical heading controls visible yaw")
	_check(steering.y<steering.x and steering.x<0.0,"Right/inside wheel turns tighter")
	_check(absf(2.64/tan(steering.x)+.88-(2.64/tan(steering.y)-.88))<.0001,"Ackermann angles meet at rear turning centre")
	car.steerAngle = -.24
	scene._draw_car(0,car,.1)
	steering = wheel_mat.get_shader_parameter("zr_steering")
	_check(steering.x>steering.y and steering.y>0.0,"Left/inside wheel turns tighter")
	# A right-turning car rolls its left/outer wheel further.
	scene._wheel_phases.clear()
	car.merge({"s":30.0,"x":0.0,"heading":0.0,"vx":0.0,"wheelDistance":0.0},true)
	scene._draw_car(0,car,0.0)
	car.heading=.1
	car.wheelDistance=.7
	scene._draw_car(0,car,.05)
	var split: float = wheel_mat.get_shader_parameter("wheelSpinSplit")
	_check(absf(split-.1*.88/.35)<.0001,"Differential wheel rotation")
	car.v = 0.0
	car.heading = .2
	scene._draw_car(0,car,.1)
	_check(is_equal_approx(wheel_mat.get_shader_parameter("wheelSpinSplit"),split),"Stationary wheels retain phase")
	scene.update_view([],{},car.color,.1,0,{"car":car,"angle":0.0})
	_check(wheel_mat.get_shader_parameter("wheelSpinSplit")==0.0 and wheel_mat.get_shader_parameter("zr_steering")==Vector2.ZERO,"Inspection parks the wheels")

	car.merge({"v":30.0,"vx":0.0,"heading":0.0,"boost":false},true)
	scene.update_view([car],car,car.color,0.0,0)
	var initial: Vector3 = scene._camera.position
	car.merge({"vx":9.0,"heading":.38,"boost":true},true)
	scene.update_view([car],car,car.color,1.0/60.0,0)
	var first: Vector3 = scene._camera.position
	var fov: float = scene._camera.fov
	_check(initial.distance_to(first)>.03 and initial.distance_to(first)<.35,"Chase camera accelerates smoothly")
	for i in range(2,19):
		scene.update_view([car],car,car.color,i/60.0,0)
	var after: Vector3 = scene._camera.position
	_check(initial.distance_to(after)>1.5 and scene._camera.fov>fov,"Chase camera catches up and FOV widens")
	scene.update_view([car],car,car.color,.3,0)
	_check(scene._camera.position.is_equal_approx(after),"Paused camera remains still")
	car.merge({"vx":0.0,"heading":0.0,"boost":false},true)
	scene.update_view([car],car,car.color,-3.0,0)
	_check(scene._camera.position.is_equal_approx(initial),"New race clears camera inertia")

	car.merge({"heading":.38,"vx":-4.0,"brake":false,"drift":false},true)
	scene.update_view([car],car,car.color,0.0,0)
	_check(scene._effects._particles.size()>0,"Physical sideslip emits tyre smoke")
	car.s+=1.7
	car.x-=.25
	scene.update_view([car],car,car.color,.07,0)
	_check(scene._effects._marks.size()>0,"Physical sideslip leaves tyre marks")
	scene.queue_free()
	await process_frame
	if not failed:
		print("Animation 0.6 OK: graded plane, Ackermann steering, differential wheel phase, damped camera.")
	quit(1 if failed else 0)
