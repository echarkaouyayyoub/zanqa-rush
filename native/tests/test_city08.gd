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
	_near(c.cityX,1.1157182261,.003,"Turn X")
	_near(c.cityZ,-9.0739537457,.003,"Turn Z")
	_near(c.heading,-.2153529239,.0001,"Turn heading")
	_check(c.steerAngle>.025 and c.roll>.004,"Visible steering and roll")
	# The center point may be on a roadway while the body extends beyond it.
	_check(city.on_road(Vector2(7.2,-100)),"Center on roadway")
	_check(city.footprint(c,Vector2(7.2,-100),0.0).gap<0,"Oriented body outside roadway")
	# Identical 60 Hz steering step/release, from city to highway speed.
	city.setup({"nodes":[[0,0],[0,-5000],[0,5000]],"edges":[[0,1,150,2],[0,2,150,2]]})
	var peaks: Array[float]=[]
	for speed: float in [100.0/3.6,45.0,60.0]:
		var hi:=city.create(sim,sim.colors[0],Callable(),"m3",0,{"from":0,"to":1})
		hi.time=0.0
		var hc: Dictionary=hi.cars[0]
		hc.merge({"v":speed,"worldVX":0.0,"worldVZ":-speed},true)
		var peak:=0.0
		for i in range(90):
			var v:=Vector2(hc.worldVX,hc.worldVZ).length()
			city.step(hi,{"steer":1 if i<30 else 0},DT)
			peak=maxf(peak,absf(hc.yawRate))
			_check(absf(hc.yawRate)*v<=sim.models.m3.grip*.85+.0001,"Rack/rate obeys grip budget")
		_check(hc.cityX>0 and hc.heading<0,"Right key moves car east on north-up map")
		_check(absf(hc.yawRate)<.001 and absf(hc.steerAngle)<.001 and hc.hit==0,"Settled released steering")
		peaks.append(rad_to_deg(peak))
	_check(peaks[0]<20 and peaks[2]<9 and peaks[2]<peaks[0]*.5,"Yaw decreases as speed grows")
	print("Peak yaw (deg/s): ",peaks)
	# Real-data adaptation leaves source widths immutable and permits two cars.
	city.setup({"id":"el-jadida-city-fixture","nodes":[[0,0],[0,-1000],[0,1000],[30,0],[30,-1000],[60,0],[60,-1000]],"edges":[[0,1,1.9,0],[0,2,1.9,0],[3,4,3.5,1],[5,6,4,2]]})
	_near(city.roads[0].sourceHalf,1.9,.0001,"Original OSM width")
	_near(city.roads[0].pavedHalf,2.9,.0001,"Narrow street pavement")
	_near(city.roads[0].half,3.3,.0001,"Traversable shoulder")
	_near(city.roads[2].half,5.4,.0001,"Secondary street")
	_near(city.roads[3].half,7,.0001,"Main avenue")
	var overtake:=city.create(sim,sim.colors[0],Callable(),"golf",1,{"from":0,"to":1})
	overtake.time=0.0
	var leader: Dictionary=overtake.cars[0]
	var bot: Dictionary=overtake.cars[1]
	leader.merge({"cityX":0.0,"cityZ":-50.0,"v":8.0,"worldVX":0.0,"worldVZ":-8.0,"heading":0.0},true)
	bot.merge({"cityX":0.0,"cityZ":-27.0,"v":15.0,"worldVX":0.0,"worldVZ":-15.0,"heading":0.0},true)
	var passed:=false
	for i in range(600):
		city.step(overtake,{"gas":leader.v<8},DT)
		_check(city.footprint(leader,Vector2(leader.cityX,leader.cityZ),leader.heading).gap>=-.008 and city.footprint(bot,Vector2(bot.cityX,bot.cityZ),bot.heading).gap>=-.008,"Entire body remains inside the wider shoulder")
		if bot.cityZ<leader.cityZ-8:
			passed=true
			break
	_check(passed and bot.hit+leader.hit==0,"Collision-free AI overtake on narrow adapted street")
	_check(city.footprint(c,Vector2(2.4,-100),0.0).gap>=0,"Shoulder is traversable")
	_check(city.on_road(Vector2(3.15,-100)) and not city.on_road(Vector2(3.31,-100)),"Only outer limit is physical")
	var coasting: Array[Dictionary]=[]
	for x: float in [0.0,2.4]:
		var coast:=city.create(sim,sim.colors[0],Callable(),"golf",0,{"from":0,"to":1})
		coast.time=0.0
		var cc: Dictionary=coast.cars[0]
		cc.merge({"cityX":x,"cityZ":-100.0,"heading":0.0,"v":20.0,"worldVX":0.0,"worldVZ":-20.0},true)
		for _i in range(60):
			city.step(coast,{},DT)
		_check(cc.hit==0,"Legal shoulder coasting")
		coasting.append(cc)
	_check(coasting[0].roadShoulder==0 and coasting[1].roadShoulder>.1 and coasting[1].v<coasting[0].v-.15,"Progressive shoulder drag and load")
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
	# Surface metadata, front/rear tyres on separate materials and rolling drag.
	city.setup({"nodes":[[0,0],[0,-500],[0,-1000],[50,0],[50,-500]],"edges":[[0,1,5,1],[1,2,5,1],[3,4,5,1]],"roads":[{"points":[[0,-500],[0,-1000]],"surface":"sett"},{"points":[[50,0],[50,-500]],"surface":"gravel"}]})
	_check(city.roads[0].surface=="asphalt" and city.roads[1].surface=="paving" and city.roads[2].surface=="gravel","Surface labels match exact graph edges")
	var seam:=city.create(sim,sim.colors[0],func():return 0.0,"golf",0,{"from":0,"to":2})
	seam.time=0.0
	var sc: Dictionary=seam.cars[0]
	sc.merge({"cityZ":-500.0,"cityX":0.0,"heading":0.0},true)
	for _i in range(60):
		city.step(seam,{},DT)
	_check(sc.roadGrip>.83 and sc.roadGrip<1.0 and sc.roadRoughness>.2 and sc.roadRoughness<.5,"Four-tyre contact blends materials")
	var surface_samples: Array[Dictionary]=[]
	var labels: Array[String]=["asphalt","paving_stones","gravel","ground","sand","concrete:plates"]
	var expected: Array[String]=["asphalt","paving","gravel","dirt","sand","concrete"]
	for i in labels.size():
		city.setup({"nodes":[[0,0],[0,-1000]],"edges":[[0,1,6,1,labels[i]]]})
		var sample:=city.create(sim,sim.colors[0],func():return 0.0,"golf",0,{"from":0,"to":1})
		sample.time=0.0
		var cc: Dictionary=sample.cars[0]
		cc.merge({"cityZ":-100.0,"heading":0.0,"v":20.0,"worldVX":0.0,"worldVZ":-20.0},true)
		for _i in range(60):
			city.step(sample,{},DT)
		_check(cc.roadSurface==expected[i],"Normalized OSM surface "+expected[i])
		surface_samples.append(cc)
	_check(surface_samples[0].v>surface_samples[2].v and surface_samples[2].v>surface_samples[4].v,"Distinct rolling resistance")
	_check(surface_samples[0].roadGrip>surface_samples[1].roadGrip and surface_samples[1].roadGrip>surface_samples[4].roadGrip,"Distinct tyre grip")
	# A parallel road may intersect the disc visually but not the graph.
	city.setup({"nodes":[[0,0],[0,-100],[6,-100],[6,0]],"edges":[[0,1,2.7,1],[0,3,3,1],[3,2,2.7,1]]})
	var adjacent:=city.create(sim,sim.colors[0],func():return 0.0,"golf",0,{"from":0,"to":1})
	adjacent.time=0.0
	var ac: Dictionary=adjacent.cars[0]
	ac.merge({"cityX":6.0,"cityZ":-99.0,"heading":0.0},true)
	city.step(adjacent,{},DT)
	_check(not ac.cityPassed,"Parallel road is not a checkpoint")
	ac.merge({"cityX":0.0,"cityZ":-94.0,"heading":0.0},true)
	city.step(adjacent,{},DT)
	_check(ac.cityPassed,"Connected checkpoint approach")
	# A bot begins braking well before entering B's scoring disc.
	city.setup({"nodes":[[0,0],[0,-200],[0,-400],[100,-200],[100,0]],"edges":[[0,1,8,2],[1,2,8,2],[1,3,8,2],[3,4,8,2],[4,0,8,2]]})
	var approach:=city.create(sim,sim.colors[0],func():return 0.0,"golf",1,{"from":0,"to":1})
	approach.time=0.0
	approach.cars[0].finish=0.0
	var bc: Dictionary=approach.cars[1]
	bc.merge({"cityX":0.0,"cityZ":-158.0,"heading":0.0,"v":20.0,"worldVX":0.0,"worldVZ":-20.0},true)
	for _i in range(900):
		if bc.cityPassed:
			break
		city.step(approach,{},DT)
		approach.cityGrace=0.0
	_check(bc.cityPassed and bc.v<9.0 and bc.hit==0,"AI slows for B without contact")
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
	var reverse_junction:=city.create(sim,sim.colors[0],func():return 0.42,"m3",3,{"from":32288,"to":12760})
	reverse_junction.time=0.0
	reverse_junction.cars[0].finish=0.0
	for _i in range(36000):
		city.step(reverse_junction,{},DT)
		reverse_junction.cityGrace=0.0
		if reverse_junction.cars.all(func(k):return k.finish!=null):
			break
	for rival: Dictionary in reverse_junction.cars.slice(1):
		print("Reverse junction AI ",rival.name," finish=",rival.finish," hits=",rival.hit)
		_check(rival.finish!=null and rival.cityPassed,"AI escapes reverse junction "+rival.name)
	print("City08: %d failures"%failures)
	quit(1 if failures else 0)
