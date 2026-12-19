extends SceneTree
const RaceSim = preload("res://race_sim.gd")
const DT := 1.0 / 60.0
var sim := RaceSim.new()
var failures := 0


func check(ok: bool, message: String) -> void:
	if not ok:
		failures += 1
		push_error(message)


func race(positions: Array) -> Dictionary:
	var players := []
	for i in positions.size():
		players.append({"id": str(i), "name": str(i), "color": sim.colors[i]})
	var result := sim.create(players)
	result.time = 0.0
	for i in positions.size():
		result.cars[i].merge(positions[i], true)
	return result


func tick(r: Dictionary) -> void:
	sim.step(r, {}, DT)


func gap(a: Dictionary, b: Dictionary) -> float:
	return absf(fposmod(b.s - a.s + sim.length * 0.5, sim.length) - sim.length * 0.5)


func check_pairs(r: Dictionary) -> void:
	for i in r.cars.size():
		var a: Dictionary = r.cars[i]
		for j in range(i + 1, r.cars.size()):
			var b: Dictionary = r.cars[j]
			check(gap(a, b) >= 4.0 - 0.0000001 or absf(a.x - b.x) >= 1.93 - 0.0000001,
					"remaining overlap: %d,%d (%.10f,%.10f)" % [i, j, gap(a, b), absf(a.x - b.x)])
		check(absf(a.x) <= sim.half - 1.05 + 0.000000001, "wall bounds")


func _initialize() -> void:
	var r := race([{"s":20.0,"x":0.0,"v":20.0},{"s":23.8,"x":0.0,"v":20.0}])
	for i in 60:
		tick(r)
		check_pairs(r)
	check(gap(r.cars[0], r.cars[1]) >= 4.0 - 0.0000001, "co-mobile cars fully separate")
	check(r.impactSeq == 0, "no invented impact in co-moving overlap")
	for car: Dictionary in r.cars:
		check(car.dents.count(0) == 12, "no fake damage")
	for scenario in 3:
		var positions := []
		for i in 4:
			positions.append({"s":20.0 + 3.8 * i,"x":0.0,"v":20.0} if scenario == 0 else
					({"s":20.0,"x":sim.half-1.05,"v":0.0} if scenario == 1 else {"s":20.0+0.5*i,"x":0.0,"v":0.0}))
		r = race(positions)
		tick(r)
		check_pairs(r)
		check(r.impactSeq == 0, "no projection-induced damage in stack")
	r = race([{"s":sim.length-1.9,"x":0.0,"v":0.0},{"s":1.9,"x":0.0,"v":0.0}])
	tick(r)
	check_pairs(r)
	check(r.cars[0].s < sim.length and r.cars[1].s >= 0.0 and r.cars[0].split == 0.0, "lap seam safe")
	var tile: Dictionary = sim.tiles[0]
	r = race([{"s":tile.s+0.01,"x":tile.x,"v":0.0},{"s":tile.s+3.81,"x":tile.x,"v":0.0}])
	tick(r)
	check_pairs(r)
	for car: Dictionary in r.cars:
		check(car.s >= tile.s and car.s < sim.tiles[1].s and car.tile == -1 and car.split == 0.0, "tile marker safe")
	check(r.impactSeq == 0, "marker projection is not an impact")
	var initial := [{"s":40.0,"x":0.0,"v":34.0},{"s":44.01,"x":0.0,"v":12.0}]
	r = race(initial)
	var alone := [race([initial[0]]), race([initial[1]])]
	for solo: Dictionary in alone:
		tick(solo)
	tick(r)
	check_pairs(r)
	check(r.impactSeq == 1, "one physical centred impact")
	var a: Dictionary = r.cars[0]
	var b: Dictionary = r.cars[1]
	var c: Dictionary = alone[0].cars[0]
	var d: Dictionary = alone[1].cars[0]
	for component in ["v", "vx"]:
		check(absf(a[component]+b[component]-c[component]-d[component]) < 0.0000001, "conserved momentum "+component)
	check(a.v*a.v+b.v*b.v+a.vx*a.vx+b.vx*b.vx < c.v*c.v+d.v*d.v+c.vx*c.vx+d.vx*d.vx, "impact dissipates kinetic energy")
	check(a.v < c.v and b.v > d.v, "rear impulse")
	check(absf(a.yawKick)<0.000000001 and absf(b.yawKick)<0.000000001, "centred impact has no fake yaw")
	for i in 12:
		tick(r)
		check_pairs(r)
	check(r.impactSeq == 1, "single event while recovering from collision")
	var packed := []
	for offset in [0.05,2.5,5.0,7.5]:
		packed.append({"s":tile.s+offset,"x":tile.x,"v":0.0})
	r = race(packed)
	tick(r)
	check_pairs(r)
	for car: Dictionary in r.cars:
		check(car.s >= tile.s and car.s < sim.tiles[1].s and car.tile == -1, "packed marker interval safe")
		check(absf(car.x-tile.x) <= 1.93+0.0000001, "bounded sideways escape")
	check(r.impactSeq == 0, "packed projection no fake impact")
	r = race([{"s":366.0,"x":0.0,"v":25.0,"vx":4.5,"heading":.18},
		{"s":369.8,"x":0.0,"v":25.0,"vx":4.5,"heading":.18}])
	tick(r)
	check_pairs(r)
	for car: Dictionary in r.cars:
		check(is_finite(car.heading) and absf(car.heading)>.1, "nonzero heading on curve")
	check(r.impactSeq == 0, "safe curved projection")
	initial = [{"s":60.0,"x":-1.0,"v":28.0,"vx":10.0,"heading":.10},
		{"s":61.2,"x":1.0,"v":27.0,"vx":-10.0,"heading":-.10}]
	r = race(initial)
	alone = [race([initial[0]]),race([initial[1]])]
	for solo: Dictionary in alone:
		tick(solo)
	tick(r)
	check_pairs(r)
	check(r.impactSeq == 1, "single offset sideswipe")
	for i in 2:
		var delta: float = r.cars[i].yawRate-alone[i].cars[0].yawRate
		check(delta<-.1 and delta >= -.75-.0000001 and r.cars[i].impact.end==0, "bounded offset yaw")
	check(r.cars[0].vx < 0.0 and r.cars[1].vx > 0.0, "lateral rebound")
	r.cars[1].s += 18.0
	tick(r)
	for i in 2:
		r.cars[i].merge(initial[i],true)
		r.cars[i].merge({"yawRate":0.0,"steerAngle":0.0},true)
	tick(r)
	check_pairs(r)
	check(r.impactSeq == 2, "recontact after separation")
	print("Contact projection and momentum: %d failures" % failures)
	quit(1 if failures else 0)
