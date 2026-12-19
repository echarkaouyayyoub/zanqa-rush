extends RefCounted
## Same offline street geometry and 60 Hz driving rules as src/city.js.

const CELL := 96.0
const RADIUS := 8.0
var nodes := PackedVector2Array()
var roads: Array[Dictionary] = []
var links: Array = []
var grid: Dictionary = {}
var points: Array = []
var bounds := Rect2()


func _cell(p: Vector2) -> Vector2i:
	return Vector2i(floori(p.x / CELL), floori(p.y / CELL))


func setup(data: Variant) -> void:
	if not data is Dictionary:
		return
	for xy: Array in data.nodes:
		nodes.append(Vector2(xy[0], xy[1]))
		links.append([])
	for edge: Array in data.edges:
		var i: int = edge[0]
		var j: int = edge[1]
		var a := nodes[i]
		var b := nodes[j]
		var half: float = edge[2]
		var road := {"a":a, "b":b, "half":half, "kind":int(edge[3])}
		links[i].append(j)
		links[j].append(i)
		var minimum := a.min(b) - Vector2.ONE * half
		var maximum := a.max(b) + Vector2.ONE * half
		if roads.is_empty():
			bounds = Rect2(minimum, maximum - minimum)
		else:
			bounds = bounds.expand(minimum).expand(maximum)
		var start := _cell(minimum)
		var end := _cell(maximum)
		for x in range(start.x, end.x + 1):
			for z in range(start.y, end.y + 1):
				var tile := Vector2i(x,z)
				if not grid.has(tile):
					grid[tile] = []
				grid[tile].append(roads.size())
		roads.append(road)
	var visited := PackedByteArray()
	visited.resize(nodes.size())
	for i in nodes.size():
		if visited[i] or links[i].is_empty():
			continue
		var component := [i]
		visited[i] = 1
		var cursor := 0
		while cursor < component.size():
			for neighbor: int in links[component[cursor]]:
				if not visited[neighbor]:
					visited[neighbor] = 1
					component.append(neighbor)
			cursor += 1
		if component.size() > points.size():
			points = component


func roads_near(center: Vector2, radius: float) -> Dictionary:
	var start := _cell(center - Vector2.ONE * radius)
	var end := _cell(center + Vector2.ONE * radius)
	var result := {}
	for x in range(start.x, end.x + 1):
		for z in range(start.y, end.y + 1):
			for id: int in grid.get(Vector2i(x,z), []):
				result[id] = true
	return result


func on_road(p: Vector2) -> bool:
	for id: int in grid.get(_cell(p), []):
		var road := roads[id]
		var closest := Geometry2D.get_closest_point_to_segment(p, road.a, road.b)
		if p.distance_squared_to(closest) <= pow(road.half - 0.55, 2):
			return true
	return false


func _pick(list: Array, random: Callable) -> int:
	var value: float = random.call() if random.is_valid() else randf()
	return list[mini(list.size() - 1, floori(value * list.size()))]


func create(sim: RefCounted, paint: String, random := Callable()) -> Dictionary:
	var first := _pick(points, random)
	var from := nodes[first]
	var nearby: Array = []
	var choices: Array = []
	var fallback: Array = []
	for p: int in points:
		if p == first:
			continue
		var distance := nodes[p].distance_to(from)
		fallback.append(p)
		if distance >= 30.0:
			choices.append(p)
		if distance >= 300.0 and distance <= 1800.0:
			nearby.append(p)
	var second := _pick(nearby if not nearby.is_empty() else choices if not choices.is_empty() else fallback, random)
	var next: int = links[first][0]
	for p: int in links[first]:
		if nodes[p].distance_squared_to(from) > nodes[next].distance_squared_to(from):
			next = p
	var state: Dictionary = sim.create([{"id":"me", "name":"Toi", "color":paint, "bot":false}])
	state.city = {"from":first, "to":second, "passed":false}
	var d := from - nodes[next]
	state.cars[0].merge({"s":0.0, "x":0.0, "cityX":from.x, "cityZ":from.y, "heading":atan2(d.x,d.y), "reverse":false}, true)
	return state


func target(city: Dictionary) -> Vector2:
	return nodes[city.from if city.passed else city.to]


func step(state: Dictionary, input: Dictionary, dt: float) -> void:
	if state.phase == "finished":
		return
	state.time += dt
	if state.time < 0:
		return
	state.phase = "race"
	var c: Dictionary = state.cars[0]
	var steer := clampf(float(input.get("steer", 0.0)), -1.0, 1.0)
	if input.get("gas", false):
		c.reverse = false
	elif input.get("brake", false) and c.v < 0.35:
		c.reverse = true
	c.brake = input.get("brake", false) and not c.reverse
	c.gas = input.get("brake", false) if c.reverse else input.get("gas", false)
	c.drift = input.get("drift", false) and c.v > 10.0 and absf(steer) > 0.25
	c.boost = input.get("nitro", false) and not c.reverse and not c.brake and c.charge > 1.0 and c.v > 6.0
	c.charge = clampf(c.charge + dt * (-32.0 if c.boost else 18.0 if c.drift else 1.6), 0.0, 100.0)
	c.turn += (steer - c.turn) * (1.0 - exp(-dt * 12.0))
	var direction := -1.0 if c.reverse else 1.0
	c.heading -= c.turn * direction * dt * minf(1.0,c.v/2.0) * (2.45 if c.drift else 1.95) / (1.0 + c.v/37.0)
	var thrust := 21.0 if c.boost else 12.0 if c.gas else 0.0
	var drag: float = (28.0 if c.brake else 1.0 if c.gas or c.boost else 5.0) + 0.0048*c.v*c.v
	c.v = clampf(c.v + (thrust - drag)*dt, 0.0, 9.0 if c.reverse else 62.0 if c.boost else maxf(43.0,c.v-9.0*dt))
	var travel: float = c.v * direction * dt
	var p := Vector2(c.cityX,c.cityZ) - Vector2(sin(c.heading),cos(c.heading)) * travel
	if on_road(p):
		c.cityX = p.x
		c.cityZ = p.y
		c.s += absf(travel)
		c.grind = 0.0
	else:
		c.grind = minf(1.0,c.v/15.0)
		c.v *= 0.28
	if Vector2(c.cityX,c.cityZ).distance_to(target(state.city)) > RADIUS:
		return
	if state.city.passed:
		c.merge({"finish":state.time, "v":0.0, "gas":false, "brake":false, "boost":false, "drift":false}, true)
		state.phase = "finished"
	else:
		state.city.passed = true
