extends SceneTree
## Geographic circuit, profiles and cross-runtime 60 Hz reference scenarios.
const RaceSim = preload("res://race_sim.gd")
const DT := 1.0/60.0
var failures := 0

func _check(ok: bool,label: String) -> void:
	if not ok:
		failures+=1
		push_error(label)

func _near(actual: float,expected: float,label: String,tolerance: float=.000001) -> void:
	_check(absf(actual-expected)<tolerance,"%s: %.9f != %.9f"%[label,actual,expected])

func _players(roster: Array,bot:=false) -> Array:
	var out: Array=[]
	for model in roster:
		out.append({"id":str(out.size()),"name":model,"color":"#123456","model":model,"bot":bot})
	return out

func _initialize() -> void:
	var sim := RaceSim.new(true)
	_check(not sim.map.is_empty(),"geographic OSM map is loaded")
	_near(sim.length,2634.509438918881,"geographic circuit length")
	_near(sim.half,5.5,"road half width")
	_check(sim.sector(0.0)=="Avenue Mohammed VI","geographic sector name")
	var k_max:=0.0
	var prev: float=sim.point(-1.0).yaw
	for at in range(ceili(sim.length)):
		var root: Dictionary=sim.point(at)
		_check(is_finite(root.x) and is_finite(root.z),"finite track sample %d"%at)
		_check(absf(angle_difference(prev,root.yaw))<.18,"smooth yaw at station %d"%at)
		k_max=maxf(k_max,absf(sim.curve(at)))
		prev=root.yaw
	_near(k_max,.1392349912953239,"maximum geographic curvature")
	_check(1.0/k_max>sim.half+1.4,"usable inner curve radius")
	_check(sim.tiles.size()==40 and sim.tiles[0].x==-3.5 and sim.tiles[5].x==3.5 and sim.tiles[20].x==3.5,"identical straight tile placement")
	var legacy:=RaceSim.new()
	var profiles:=["golf","m3","mustang"]
	var lengths:=[4.268,4.492,4.784]
	var widths:=[1.799,1.780,1.915]
	var wb:=[2.637,2.731,2.72]
	var acceleration_ticks:=[364,258,266]
	var acceleration_distances:=[92.20254703551976,64.07569962044538,66.33545009276978]
	for i in profiles.size():
		var model: Dictionary=legacy.models[profiles[i]]
		_near(model.length,lengths[i],"model length")
		_near(model.width,widths[i],"model width")
		_near(model.wheelbase,wb[i],"model wheelbase")
		var r:=legacy.create(_players([profiles[i]]))
		r.time=0.0
		var c: Dictionary=r.cars[0]
		c.s=20.0
		c.x=0.0
		var ticks:=0
		while sqrt(c.v*c.v+c.vx*c.vx)<100.0/3.6 and ticks<1000:
			legacy.step(r,{"0":{"gas":true}},DT)
			ticks+=1
		_check(ticks==acceleration_ticks[i],"cross-runtime acceleration ticks "+profiles[i])
		_near(c.s-20.0,acceleration_distances[i],"cross-runtime acceleration distance "+profiles[i])
	var r:=legacy.create(_players(["golf","mustang"]))
	r.time=0.0
	r.cars[0].s=20.0
	r.cars[1].s=24.4
	r.cars[0].x=0.0
	r.cars[1].x=0.0
	legacy.step(r,{},DT)
	_near(r.cars[1].s-r.cars[0].s,(4.268+4.784)/2.0,"different collision lengths")
	_check(r.impactSeq==0,"resting contact projection without impact")
	var unknown:=legacy.create(_players(["invalid"]))
	_check(unknown.cars[0].model=="zr27","invalid model falls back safely")
	var mixed:=sim.create(_players(["golf","m3","mustang","zr27"],true))
	var count:=0
	while mixed.phase!="finished" and count<16000:
		sim.step(mixed,{},DT)
		count+=1
	_check(mixed.phase=="finished" and count==13386,"all four mixed-model bots finish")
	_check(mixed.impactSeq==2,"mixed-model AI avoids rear contacts")
	var finish_times:=[218.6968880373832,205.3928974916755,220.09357063458404,210.2376930701058]
	for i in finish_times.size():
		_near(mixed.cars[i].finish,finish_times[i],"geographic JS/Godot finish %.0f"%i,.0001)
	print("Geo07: %d failures"%failures)
	quit(1 if failures else 0)
