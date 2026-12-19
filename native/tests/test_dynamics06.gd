extends SceneTree
## Independent motion scenarios and JS/GDScript parity references at 60 Hz.
const RaceSim = preload("res://race_sim.gd")
const DT := 1.0/60.0
var sim := RaceSim.new()
var failures := 0

func _check(condition: bool, label: String) -> void:
	if not condition:
		failures += 1
		push_error(label)

func _near(value: float, expected: float, label: String) -> void:
	_check(absf(value-expected)<.000001,"%s %.9f != %.9f"%[label,value,expected])

func _race(v: float) -> Dictionary:
	var race := sim.create([{"id":"a","name":"A","color":sim.colors[0]}])
	race.time=0.0
	var c: Dictionary = race.cars[0]
	c.s=20.0
	c.x=0.0
	c.v=v
	return race

func _ticks(race: Dictionary, input: Dictionary, n: int) -> Dictionary:
	for i in n:
		sim.step(race,{"a":input},DT)
	return race.cars[0]

func _velocity(c: Dictionary) -> PackedFloat64Array:
	var p := sim.point(c.s)
	return PackedFloat64Array([c.v*p.fx-c.vx*p.fz,c.v*p.fz+c.vx*p.fx])

func _stop(steer: float) -> Array:
	var race := _race(100.0/3.6)
	var c: Dictionary = race.cars[0]
	var n := 0
	while sqrt(c.v*c.v+c.vx*c.vx)>.05 and n<400:
		_ticks(race,{"steer":steer,"gas":true,"brake":true},1)
		n+=1
	_check(c.hit==0,"braking test must not strike a wall")
	return [n,c.s-20.0]

func _initialize() -> void:
	var c := _ticks(_race(0.0),{"steer":1.0},60)
	_check(c.steerAngle>.4 and c.steerAngle<=.48,"stationary steering")
	_check(c.heading==0.0 and c.s==20.0 and c.x==0.0 and c.wheelDistance==0.0,"stationary chassis and wheels")
	var r := _race(35.0)
	c=r.cars[0]
	var previous := _velocity(c)
	var peak := 0.0
	for i in 30:
		_ticks(r,{"steer":1.0},1)
		var now := _velocity(c)
		peak=maxf(peak,sqrt(pow(now[0]-previous[0],2.0)+pow(now[1]-previous[1],2.0))/DT)
		previous=now
	_near(peak,11.113161063177845,"combined world acceleration")
	_near(c.heading,.12371233182559785,"steering heading")
	_near(c.steerAngle,.036683543823392305,"front wheel angle")
	_near(c.x,.9904557154785711,"lateral displacement")
	_near(c.vx,4.414751064861451,"lateral speed")
	var heading: float=c.heading
	_ticks(r,{"steer":0.0},1)
	_check(absf(c.heading-heading)<.025,"continuous heading after release")
	_ticks(r,{"steer":0.0},50)
	_check(absf(c.heading)<.05 and absf(c.vx)<1.0,"unwinding heading and lateral velocity")
	var a := _stop(0.0)
	var b := _stop(1.0)
	_check(a[0]==138 and b[0]==148,"straight and hard steering brake time")
	_near(a[1],31.18094897389212,"straight braking distance")
	_near(b[1],34.13881999732207,"hard steering braking distance")
	var normal := _ticks(_race(28.0),{"steer":1.0},45)
	var drift := _ticks(_race(28.0),{"steer":1.0,"drift":true},45)
	_check(absf(atan2(normal.vx,normal.v)-normal.heading)<.04,"normal body slip angle")
	_check(absf(atan2(drift.vx,drift.v)-drift.heading)>.12 and drift.hit==0 and drift.drift,"drift body slip angle")
	c=_ticks(_race(35.0),{},120)
	_near(sqrt(c.v*c.v+c.vx*c.vx),30.2912658287118,"coast speed")
	_near(c.s-20.0,65.08281648183292,"coast distance")
	print("Dynamics06: %d failures"%failures)
	quit(1 if failures else 0)
