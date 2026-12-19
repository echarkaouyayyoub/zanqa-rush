extends SceneTree
## Run with godot --headless --path native --script res://tests/test_sim.gd
## Reference times and positions were generated with src/sim.js at 60 Hz.

const RaceSim = preload("res://race_sim.gd")
const DT := 1.0 / 60.0
var sim := RaceSim.new()
var failures := 0


func _check(ok: bool, label: String) -> void:
	if not ok:
		failures += 1
		push_error(label)


func _near(actual: float, expected: float, label: String) -> void:
	_check(absf(actual - expected) < 0.000001, "%s: %.9f vs %.9f" % [label, actual, expected])


func _initialize() -> void:
	_near(sim.length, 1911.3838029770257, "track length")
	_check(sim.tiles.size() == 40 and sim.laps == 2, "layout")
	_check(sim.sector(-0.01) == "Le port" and sim.sector(sim.length) == "La Corniche", "sectors")
	var p := sim.point(-42, 3)
	_near(p.x, 2.5303270356553904, "negative station")
	_near(p.z, sim.point(sim.length - 42, 3).z, "wrapping")
	p = sim.point(550, -4)
	_near(p.x, 323.4081321031559, "offset")
	_near(p.y, 4.266651585481324, "height")
	_near(p.z, -288.62979162460084, "depth")
	_near(p.slope, -0.0214670118862109, "slope")
	_near(p.yaw, -1.7481004242106606, "yaw")
	var previous: float = sim.point(-1).yaw
	for s in range(ceili(sim.length) + 1):
		var yaw: float = sim.point(s).yaw
		_check(absf(angle_difference(previous, yaw)) < 0.1, "discontinuous yaw at %s" % s)
		previous = yaw
	_test_controls()
	_test_tiles_and_contact()
	_test_impacts()
	_test_bots()
	print("RaceSim: %d failures" % failures)
	quit(1 if failures else 0)


func _test_controls() -> void:
	var race := sim.create([{"id": "driver", "name": "A", "color": sim.colors[0]}])
	var car: Dictionary = race.cars[0]
	for i in range(1080):
		sim.step(race, {"driver": {
			"gas": true, "steer": sin(i / 64.0), "nitro": i > 420 and i < 495,
			"drift": i >= 600 and i < 890, "brake": i > 900 and i < 930
		}}, DT)
		if i == 170:
			_check(race.phase == "countdown" and car.v == 0.0, "no early start")
	_near(car.s, 291.81853513590534, "human distance")
	_near(car.x, 1.4168290068125882, "human steering")
	_near(car.v, 24.1991004209801, "human speed")
	_near(car.charge, 77.17333333333318, "nitro and drift")
	_check(car.hit == 4 and car.finish == null, "wall cooldown")


func _test_tiles_and_contact() -> void:
	var race := sim.create([
		{"id": "a", "name": "A", "color": sim.colors[0]},
		{"id": "b", "name": "B", "color": sim.colors[1]}
	])
	race.time = 0.0
	var a: Dictionary = race.cars[0]
	var b: Dictionary = race.cars[1]
	b.x = a.x
	sim.step(race, {}, DT)
	_near(absf(a.x - b.x), 1.93, "side contact")
	a.s = sim.tiles[0].s - 0.1
	a.x = sim.tiles[0].x
	a.v = 24.0
	sim.step(race, {}, DT)
	_check(a.tile == 0 and a.spark > 0, "first tile")
	sim.step(race, {}, DT)
	_near(a.charge, 42.0 + 6.0 + 3.0 * DT * 1.6, "single tile reward")
	a.s = sim.length * 2.0 - 0.1
	race.time = 80.0
	sim.step(race, {}, DT)
	_check(a.finish > 80.0 and a.finish < race.time, "sub-tick timing")
	_check(race.phase == "race" and sim.order([b, a])[0].id == "a", "mixed finish order")


func _test_impacts() -> void:
	var race := sim.create([
		{"id": "a", "name": "A", "color": sim.colors[0]},
		{"id": "b", "name": "B", "color": sim.colors[1]}
	])
	race.time = 0.0
	var a: Dictionary = race.cars[0]
	var b: Dictionary = race.cars[1]
	a.s = sim.length - 2.2
	b.s = 2.0
	a.x = 0.0
	b.x = 0.0
	a.v = 47.0
	b.v = 14.0
	var controls := {"a":{"gas":true,"nitro":true}, "b":{"gas":true}}
	sim.step(race, controls, DT)
	_check(race.impactSeq == 1 and a.impact.id == b.impact.id, "shared contact at lap seam")
	_check(a.impact.end == 1 and b.impact.end == -1 and a.impact.power == 1.0, "front and rear damage")
	_check(a.stun > 0.0 and a.stun <= 0.5 and not a.boost and b.v > 14.0, "temporary loss of power")
	for i in 36:
		sim.step(race, controls, DT)
	_check(a.stun == 0.0 and a.boost and race.impactSeq == 1, "grip recovered")
	a.s = 5.0
	b.s = 205.0
	a.x = 7.5
	a.v = 34.0
	a.vx = 8.0
	a.turn = 1.0
	for i in 100:
		sim.step(race, {"a":{"gas":true,"steer":1}}, DT)
	_check(a.impact.kind == "wall" and a.hit == 2 and a.grind > 0.1, "persistent scrape, single impact")


func _test_bots() -> void:
	var players: Array = []
	for i in range(4):
		players.append({"id": str(i), "name": "AI %d" % i, "color": sim.colors[i], "bot": true})
	var race := sim.create(players)
	var ticks := 0
	while race.phase != "finished" and ticks < 6500:
		sim.step(race, {}, DT)
		ticks += 1
		if ticks == 900:
			_near(race.cars[0].s, 421.96559069668467, "AI distance at 15 seconds")
	_check(ticks == 5976 and race.impactSeq == 4 and race.phase == "finished", "race duration")
	var results := sim.order(race.cars)
	var expected := [89.427903287197, 91.6860458809213, 94.0887009527145, 96.59120638370028]
	for i in range(4):
		_check(results[i].finish != null, "AI %d finished" % i)
		if results[i].finish != null:
			_near(results[i].finish, expected[i], "AI %d time" % i)
	_near(results[0].lapTime, 43.39355207589468, "last lap")
	var time: float = race.time
	sim.step(race, {}, DT)
	_near(race.time, time, "final state must not advance")
