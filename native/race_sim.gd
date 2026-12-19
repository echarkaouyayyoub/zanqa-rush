extends RefCounted
## Road-relative simulation shared by local practice and the ENet host.
## Mirrors src/sim.js. Positions and distances stay in double precision until rendering.

const KNOTS := [
	[0, 0, 0], [0, 0, -100], [6, 0, -174], [43, 2, -245], [114, 5, -275],
	[190, 6, -259], [285, 5, -288], [381, 3, -262], [404, 3, -187],
	[337, 4, -132], [268, 6, -121], [228, 9, -48], [256, 10, 14],
	[383, 9, 55], [424, 5, 123], [388, 4, 195], [295, 3, 216],
	[241, 2, 178], [173, 1, 185], [118, 0, 227], [40, 0, 201], [3, 0, 128]
]
const SECTORS := [
	[0.0, "La Corniche"], [0.188, "Les remparts"], [0.402, "Galerie Azur"],
	[0.594, "La médina"], [0.816, "Le port"]
]
const TILE_ROWS := [0.115, 0.245, 0.32, 0.46, 0.533, 0.651, 0.777, 0.906]
const CAR_WIDTH := 1.93
const CAR_LENGTH := 4.0

var colors: Array = ["#ff5526", "#00dad0", "#ffd238", "#3869ff", "#cf46ff", "#ecf4ff"]
var laps: int = 2
var half: float = 8.6
var length: float = 0.0
var tiles: Array[Dictionary] = []
var _table: Array[PackedFloat64Array] = []
var _distances := PackedFloat64Array()
var _curves := PackedFloat64Array()


func _init() -> void:
	# Sample a closed Catmull-Rom spline, then parameterize it by distance.
	var count := KNOTS.size()
	var prev := PackedFloat64Array()
	for n in range(count * 64 + 1):
		var i := n >> 6
		var t := (n % 64) / 64.0
		var p := PackedFloat64Array()
		var squared := 0.0
		for k in range(3):
			var a: float = KNOTS[posmod(i - 1, count)][k]
			var b: float = KNOTS[i % count][k]
			var c: float = KNOTS[(i + 1) % count][k]
			var d: float = KNOTS[(i + 2) % count][k]
			p.append(b + 0.5 * t * (c - a + t * (
				2 * a - 5 * b + 4 * c - d + t * (3 * b - 3 * c + d - a)
			)))
			if n > 0:
				squared += (p[k] - prev[k]) * (p[k] - prev[k])
		length += sqrt(squared)
		_table.append(p)
		_distances.append(length)
		prev = p
	for i in range(ceili(length)):
		var a := center(i - 15)
		var b := center(i)
		var c := center(i + 15)
		_curves.append(((b[0] - a[0]) * (c[2] - b[2]) - (b[2] - a[2]) * (c[0] - b[0])) / 3375.0)
	for fraction: float in TILE_ROWS:
		var at := fraction * length
		var lane := -4.9 if curve(at + 14.0) > 0.0 else 4.9
		for j in range(5):
			tiles.append({"s": at + j * 8, "x": lane})


func center(s: float) -> PackedFloat64Array:
	s = fposmod(s, length)
	var a := 0
	var b := _table.size() - 1
	while b - a > 1:
		var mid := (b + a) >> 1
		if _distances[mid] <= s:
			a = mid
		else:
			b = mid
	var t := (s - _distances[a]) / (_distances[b] - _distances[a])
	var p := PackedFloat64Array()
	for k in range(3):
		p.append(lerpf(_table[a][k], _table[b][k], t))
	return p


func point(s: float, side: float = 0.0) -> Dictionary:
	var p := center(s)
	var a := center(s - 1)
	var b := center(s + 1)
	var dx := b[0] - a[0]
	var dz := b[2] - a[2]
	var d := sqrt(dx * dx + dz * dz)
	var fx := dx / d
	var fz := dz / d
	# Interpolate positions, not yaw. Angles can jump from -PI to PI on a bend.
	return {
		"x": p[0] - fz * side, "y": p[1], "z": p[2] + fx * side,
		"fx": fx, "fz": fz, "slope": (b[1] - a[1]) / d, "yaw": atan2(-fx, -fz)
	}


func curve(s: float) -> float:
	return _curves[floori(fposmod(s, length))]


func sector(s: float) -> String:
	var fraction := fposmod(s, length) / length
	for i in range(SECTORS.size() - 1, 0, -1):
		if SECTORS[i][0] <= fraction:
			return SECTORS[i][1]
	return SECTORS[0][1]


func create(players: Array) -> Dictionary:
	var cars: Array = []
	for i in range(players.size()):
		var p: Dictionary = players[i]
		cars.append({
			"id": p.id, "name": p.name, "color": p.color, "bot": p.get("bot", false),
			"slot": i, "s": -8.0 - 6.0 * (i >> 1), "x": 2.35 if i % 2 else -2.35,
			"v": 0.0, "vx": 0.0, "turn": 0.0, "charge": 42.0,
			"gas": false, "brake": false, "boost": false, "drift": false,
			"wall": 0.0, "hit": 0, "grind": 0.0, "impact": null, "touching": 0,
			"dents": [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
			"glass": [0, 0, 0, 0], "origins": [1, 1, 1, 1],
			"yawKick": 0.0, "stun": 0.0, "tile": -1, "spark": 0.0,
			"finish": null, "lapTime": 0.0, "split": 0.0
		})
	return {"time": -3.0, "phase": "countdown", "impactSeq": 0, "cars": cars}


func _bot_input(c: Dictionary) -> Dictionary:
	var bend := curve(c.s + 17.0)
	var target := clampf(bend * 130.0, -3.5, 3.5) + 1.75 * sin(c.s / 49.0 + c.slot * 2)
	var correction: float = (target - c.x) * 0.27 - 0.079 * c.vx + clampf(bend * 17, -0.56, 0.56)
	var top: float = 47.8 - c.slot * 1.4 - 270.0 * absf(bend)
	return {
		"steer": clampf(correction, -1.0, 1.0), "gas": c.v < top, "brake": false,
		"nitro": absf(bend) < 0.005 and c.charge > 14 and c.v > 33, "drift": false
	}


func _damage(c: Dictionary, offset: float) -> void:
	# Front, rear, left, right. Sample each face left to right or nose to tail.
	var hit: Dictionary = c.impact
	var pane := 0 if hit.end > 0 else (1 if hit.end < 0 else (2 if hit.side < 0 else 3))
	var focus := 1.0 + clampf(offset * 1.25, -1.0, 1.0)
	var origin := 0 if focus < 0.5 else (2 if focus > 1.5 else 1)
	hit.zone = pane * 3 + origin
	# Only closing speed loads the panel. Small taps stay elastic and successive
	# strikes can crush only the remaining depth, with falloff away from contact.
	var energy: float = hit.power * hit.power
	if energy <= 0.03:
		return
	var previous: int = c.dents[hit.zone]
	for i in range(3):
		var zone := pane * 3 + i
		var weight := maxf(0.0, 1.0 - 0.75 * (i - focus) * (i - focus))
		c.dents[zone] += roundi((100 - c.dents[zone]) * weight * (energy - 0.03) / 0.97)
	# A buckled frame loads nearby glass sooner. The bumpers give the end
	# panes more protection. Only a new fracture produces an event.
	var stress := energy * (1.0 + previous * 0.005) - (0.08 if pane < 2 else 0.0)
	var stage := 3 if stress >= 0.60 else (2 if stress >= 0.46 else (1 if stress >= 0.30 else 0))
	if stage > c.glass[pane]:
		c.glass[pane] = stage
		c.origins[pane] = origin
		hit.fracture = stage
		hit.pane = pane


func _impact(state: Dictionary, c: Dictionary, kind: String, power: float,
		side: int, end: int, s: float, x: float, kick: int, offset: float) -> void:
	c.hit += 1
	c.impact = {
		"id": state.impactSeq, "at": state.time, "kind": kind, "power": power,
		"side": side, "end": end, "s": s, "x": x, "pane": -1, "fracture": 0
	}
	_damage(c, offset)
	# Positive yaw points left. Leave the brake available while the tyres regain grip.
	c.yawKick = kick * (0.22 + 0.6 * power) * power
	if power >= 0.7:
		c.stun = maxf(c.stun, power - 0.5)
		c.boost = false
		c.drift = false


func _wall(state: Dictionary, c: Dictionary, dt: float) -> void:
	var side := int(signf(c.x))
	var normal: float = side * c.vx
	if normal > 1.0 and c.wall == 0.0 and c.grind == 0.0:
		var power := minf(1.0, normal / 16.0)
		# Match the incoming body angle. A parallel slide catches the door,
		# turning into the wall catches the nose, countersteering can catch the tail.
		var yaw: float = c.turn * (0.34 if c.drift else 0.09) + c.vx * 0.009 - c.yawKick
		var offset := clampf(-side * yaw * 5.0, -0.8, 0.8)
		state.impactSeq += 1
		_impact(state, c, "wall", power, side, 0, c.s - offset * CAR_LENGTH / 2, side * half, side, offset)
		c.wall = 0.42
		c.v *= 1.0 - power * (0.14 + 0.36 * power)
		c.vx = -side * normal * 0.45
	else:
		# A sustained scrape costs speed continuously, without firing new impacts.
		c.grind = minf(1.0, c.v / 32.0)
		c.v *= maxf(0.0, 1.0 - 0.32 * dt)
		c.vx = 0.0


func _drive(state: Dictionary, c: Dictionary, controls: Dictionary, dt: float) -> void:
	var old: float = c.s
	var k := curve(old + 3.0)
	var steer := clampf(controls.get("steer", 0.0), -1.0, 1.0)
	c.gas = controls.get("gas", false)
	c.brake = controls.get("brake", false)
	c.stun = maxf(0.0, c.stun - dt)
	c.yawKick *= exp(-dt * 4.0)
	if absf(c.yawKick) < 0.001:
		c.yawKick = 0.0
	var ready: bool = c.stun == 0.0
	c.turn = lerpf(c.turn, steer if ready else steer * 0.25, 1 - exp(-dt * 9))
	c.wall = maxf(0, c.wall - dt)
	c.spark = maxf(0, c.spark - dt)
	c.drift = ready and controls.get("drift", false) and absf(c.turn) > 0.27 and c.v > 15
	c.boost = ready and controls.get("nitro", false) and c.charge > (0 if c.boost else 2) and c.v > 7 and not c.brake
	var charging := -32.0 if c.boost else (20.0 if c.drift else 1.6)
	c.charge = clampf(c.charge + dt * charging, 0, 100)
	var gas: bool = c.gas and ready
	var acc := 22.0 if c.boost else (13.0 - 7.0 * minf(c.v / 51.0, 1.0) if gas else 0.0)
	var drag := 31.0 if c.brake else (1.2 if gas or c.boost else 6.0)
	drag += 0.00165 * c.v * c.v + (4.0 if c.drift else 0.0) + absf(k) * c.v * c.v * 0.095
	var cap := 68.0 if c.boost else maxf(51.0, c.v - 10.0 * dt)
	c.v = clampf(c.v + (acc - drag) * dt, 0.0, cap)
	var lateral: float = c.turn * (18 if c.drift else 13) - clampf(k * c.v * c.v * 0.17, -15, 15)
	lateral *= minf(1.0, c.v / 16.0)
	c.vx = lerpf(c.vx, lateral, 1 - exp(-dt * (3.1 if c.drift else 6.5)))
	var edge := half - 1.05
	var next: float = c.x + c.vx * dt
	c.x = clampf(next, -edge, edge)
	var travel := dt * (1 - 0.042 * absf(c.turn)) * clampf(1 + k * c.x * 0.55, 0.93, 1.07)
	if next != c.x:
		# Split the step at the wall so sparks stay where contact actually began.
		var before := travel * clampf(1.0 - absf((next - c.x) / (c.vx * dt)), 0.0, 1.0)
		c.s += c.v * before
		if c.s < laps * length:
			_wall(state, c, dt)
		c.s += c.v * (travel - before)
	else:
		c.grind = 0.0
		c.s += c.v * travel
	var lap := floori(c.s / length)
	for i in range(tiles.size()):
		var tile := tiles[i]
		var at: float = tile.s + lap * length
		if old < at and at <= c.s and absf(c.x - tile.x) < 1.5:
			c.tile = lap * tiles.size() + i
			c.charge = minf(100.0, c.charge + 6.0)
			c.spark = 0.34
	# Interpolate the crossing time so tight finishes don't tie at the fixed timestep.
	if lap > 0 and lap > floori(old / length):
		var crossed: float = state.time - dt * (c.s - lap * length) / (c.s - old)
		c.lapTime = crossed - c.split
		c.split = crossed
		if lap >= laps:
			c.finish = crossed
			c.gas = false
			c.brake = false
			c.boost = false
			c.drift = false
			c.v = 0.0
			c.vx = 0.0
			c.grind = 0.0
			c.yawKick = 0.0
			c.stun = 0.0
			c.wall = 0.0


func _contact(state: Dictionary, a: Dictionary, b: Dictionary, dt: float) -> void:
	# A lapped car still occupies the same road. Slots survive a peer leaving.
	var ds := fposmod(b.s - a.s + length / 2, length) - length / 2
	var dx: float = b.x - a.x
	var gap_s := absf(ds) - CAR_LENGTH
	var gap_x := absf(dx) - CAR_WIDTH
	var bit: int = 1 << b.slot
	if gap_s > 0.3 or gap_x > 0.3:
		a.touching &= ~bit
	if gap_s >= 0.0 or gap_x >= 0.0:
		return
	# Use the incoming trajectories to distinguish a fast corner hit from a sideswipe.
	var dir := 1 if dx > 0.0 else -1
	var along: float = signf(ds) * (a.v - b.v)
	var across: float = dir * (a.vx - b.vx)
	var end := int(signf(ds)) if gap_s + dt * along > gap_x + dt * across else 0
	var side := 0 if end != 0 and absf(dx) < 0.12 else dir
	var closing := along if end != 0 else across
	var power := 0.0
	if closing > 1.0 and (a.touching & bit) == 0:
		a.touching |= bit
		power = minf(1.0, closing / (28.0 if end != 0 else 21.0))
		var kick := side if side != 0 else -end
		var rewind := minf(dt, -(gap_s if end != 0 else gap_x) / closing)
		var s: float = a.s + ds / 2 - (a.v + b.v) * rewind / 2
		var x: float = (a.x + b.x - (a.vx + b.vx) * rewind) / 2
		# Rewind both centres to first touch. Their midpoint gives mirrored local
		# offsets in half-widths or half-lengths, even across the timing line.
		var offset: float = (dx + (a.vx - b.vx) * rewind) / CAR_WIDTH if end != 0 \
				else -(ds + (a.v - b.v) * rewind) / CAR_LENGTH
		state.impactSeq += 1
		_impact(state, a, "car", power, side, end, s, x, kick, offset)
		_impact(state, b, "car", power, -side, -end, s, x, -kick, -offset)
		if end != 0:
			a.vx -= kick * power * 5.0
			b.vx += kick * power * 5.0
	if end != 0:
		# Transfer momentum without shifting either car across a tile or finish line.
		var impulse := end * maxf(0.0, closing) * 0.58
		a.v -= impulse
		b.v += impulse
	else:
		var limit := half - 1.05 - CAR_WIDTH / 2
		var mid := clampf((a.x + b.x) / 2, -limit, limit)
		a.x = mid - dir * CAR_WIDTH / 2
		b.x = mid + dir * CAR_WIDTH / 2
		var impulse := dir * maxf(0.0, closing) * 0.66
		a.vx -= impulse
		b.vx += impulse
	if power > 0.0:
		var retain := 1.0 - (0.12 if end != 0 else 0.24) * power * power
		a.v *= retain
		b.v *= retain


func step(state: Dictionary, inputs: Dictionary, dt: float) -> void:
	if state.phase == "finished":
		return
	state.time += dt
	if state.time < 0.0:
		return
	state.phase = "race"
	var cars: Array = state.cars
	var finished := true
	for car: Dictionary in cars:
		if car.finish == null:
			var controls: Dictionary = _bot_input(car) if car.bot else inputs.get(car.id, {})
			_drive(state, car, controls, dt)
		if car.finish == null:
			finished = false
	for i in range(cars.size()):
		var a: Dictionary = cars[i]
		if a.finish != null:
			continue
		for j in range(i + 1, cars.size()):
			var b: Dictionary = cars[j]
			if b.finish == null:
				_contact(state, a, b, dt)
	if finished:
		state.phase = "finished"


func order(cars: Array) -> Array:
	var result := cars.duplicate()
	result.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		var ta: float = INF if a.finish == null else a.finish
		var tb: float = INF if b.finish == null else b.finish
		return ta < tb if ta != tb else a.s > b.s
	)
	return result
