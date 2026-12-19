extends SceneTree
## Open city A-B-A, vehicle dynamics and real network parity.
const RaceSim=preload("res://race_sim.gd")
const CitySim=preload("res://city_sim.gd")
const DT=1.0/60.0
var failures:=0

func _check(ok: bool,label: String) -> void:
	if not ok:
		failures+=1
		push_error(label)

func _near(actual: float,expected: float,tolerance: float,label: String) -> void:
	_check(absf(actual-expected)<=tolerance,"%s: %.8f != %.8f (+/- %.3f)"%[label,actual,expected,tolerance])

func _initialize() -> void:
	var sim:=RaceSim.new()
	var city:=CitySim.new()
	city.setup({"nodes":[[0,0],[0,-2000],[0,2000]],"edges":[[0,1,8,2],[0,2,8,2]]})
	var models:=["golf","m3","mustang","zr27"]
	var ticks_expected:=[297,222,228,163]
	var d_expected:=[74.135188,54.529469,56.221488,41.102446]
	var brakes_expected:=[152,138,146,137]
	var brake_dist:=[34.802024,31.516936,33.269379,31.246255]
	for i in models.size():
		var state:=city.create(sim,sim.colors[0],func():return 0.0,models[i],0,{"from":0,"to":1})
		state.time=0.0
		var c: Dictionary=state.cars[0]
		var n:=0
		while c.v<100.0/3.6 and n<600:
			city.step(state,{"gas":true},DT)
			n+=1
		_check(n==ticks_expected[i],"Acceleration tick count "+models[i])
		_near(c.s,d_expected[i],.015,"Acceleration distance "+models[i])
		_check(c.pitch>.005 and c.wheelDistance>30.0,"Acceleration load and wheel movement")
		var before: float=c.s
		n=0
		while c.v>.36 and n<1000:
			city.step(state,{"brake":true},DT)
			n+=1
		_check(n==brakes_expected[i],"Brake tick count "+models[i])
		_near(c.s-before,brake_dist[i],.015,"Brake distance "+models[i])
		_check(not c.reverse and c.pitch<-.03,"Weight transfer and no reverse at speed")
		for _k in range(150):
			city.step(state,{"brake":true},DT)
		_check(c.reverse and c.worldVZ>1.0,"Reverse after stopping")
	var turn:=city.create(sim,sim.colors[0],Callable(),"golf",0,{"from":0,"to":1})
	turn.time=0.0
	for _i in range(100):
		city.step(turn,{"gas":true,"steer":.16},DT)
	var c: Dictionary=turn.cars[0]
	_near(c.cityX,1.1879442984,.003,"Turn X")
	_near(c.cityZ,-9.0580429381,.003,"Turn Z")
	_near(c.heading,-.2574320403,.0001,"Turn heading")
	_check(c.steerAngle>.05 and c.roll>.005,"Visible steering and roll")
	# The center point may be on a roadway while the body extends beyond it.
	_check(city.on_road(Vector2(7.2,-100)),"Center on roadway")
	_check(city.footprint(c,Vector2(7.2,-100),0.0).gap<0,"Oriented body outside roadway")
	# The original controlled A-B-A course must complete without a forced spline.
	city.setup({"nodes":[[0,0],[0,-430],[120,-430],[500,500],[500,650]],"edges":[[0,1,3,1],[1,2,1.9,0],[3,4,5,2]]})
	var state:=city.create(sim,sim.colors[0],func():return 0.0,"golf",0)
	var car: Dictionary=state.cars[0]
	for i in range(2000):
		if state.city.passed:
			break
		city.step(state,{"gas":true},DT)
	_check(state.city.passed and car.finish==null,"B checkpoint first")
	for i in range(5000):
		if state.phase=="finished":
			break
		city.step(state,{"brake":true},DT)
	_check(state.phase=="finished" and car.finish!=null,"Return A completes a city race")
	# Full OSM graph and real competitive opponents. Human is marked completed
	# only to test each AI independently, with no stationary player obstruction.
	var data: Dictionary=JSON.parse_string(FileAccess.get_file_as_string("res://generated/city.json"))
	city.setup(data)
	_check(city.nodes.size()>50000 and city.points.size()>50000,"Full real network graph")
	var race:=city.create(sim,sim.colors[0],func():return 0.42,"m3",3,{"from":11014,"to":11974})
	race.time=0.0
	race.cars[0].finish=0.0
	for i in range(39000):
		city.step(race,{},DT)
		race.cityGrace=0.0
		if race.cars.all(func(k):return k.finish!=null):
			break
		if i%60==0:
			for k: Dictionary in race.cars:
				if k.finish==null:
					_check(city.footprint(k,Vector2(k.cityX,k.cityZ),k.heading).gap>=-.02,"Legal AI road envelope")
	for rival: Dictionary in race.cars.slice(1):
		print("AI ",rival.name," finish=",rival.finish," hits=",rival.hit)
		_check(rival.finish!=null and rival.cityPassed,"AI A-B-A "+rival.name)
	print("City08: %d failures"%failures)
	quit(1 if failures else 0)
