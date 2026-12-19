extends RefCounted
## Two shared quad batches for the entire grid. World-space effects follow the
## race clock, so a paused game or a repeated network packet cannot emit twice.

const Sound := preload("res://sound.gd")
const MAX_PARTICLES := 224
const MAX_MARKS := 224
const MARK_LIFE := 3.0
const HIT_WINDOW := 0.36
enum Kind { SPARK, SHARD, GLASS, SMOKE, FLASH }


class Batch extends MultiMeshInstance3D:
	var count := 0

	func _init(parent: Node3D, shader: Shader, priority: int, capacity: int) -> void:
		var material := ShaderMaterial.new()
		material.shader = shader
		material.render_priority = priority
		var plane := QuadMesh.new()
		plane.material = material
		multimesh = MultiMesh.new()
		multimesh.transform_format = MultiMesh.TRANSFORM_3D
		multimesh.use_colors = true
		multimesh.use_custom_data = true
		multimesh.mesh = plane
		multimesh.instance_count = capacity
		multimesh.visible_instance_count = 0
		cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		parent.add_child(self)

	func quad(center: Vector3, x: Vector3, y: Vector3, tint: Color, profile := 0.0) -> void:
		if count >= multimesh.instance_count:
			return
		var axes := Basis(x, y, x.cross(y).normalized())
		multimesh.set_instance_transform(count, Transform3D(axes, center))
		multimesh.set_instance_color(count, tint)
		multimesh.set_instance_custom_data(count, Color(profile, 0.0, 0.0))
		count += 1

	func submit() -> void:
		multimesh.visible_instance_count = count
		count = 0


class Emitter:
	var last := -INF
	var gas := false
	var gear := 0
	var pop_until := -INF
	var next_fume := 0.0
	var next_grind := 0.0
	var next_tyre := 0.0
	var next_smoke := 0.0
	var rear := Vector3.INF
	var axle := Vector3.ZERO


class Particle:
	var kind: Kind
	var at: float
	var life: float
	var origin: Vector3
	var velocity: Vector3
	var size: float
	var tint: Color
	var bounce: float
	var road_speed: float

	# Ballistic motion relative to the graded road, with one damped bounce.
	func chip_position(age: float) -> Vector3:
		var fall := minf(age, bounce)
		var after := age - fall
		var travel := fall + after * 0.5
		var center := origin + velocity * travel
		center.y = origin.y + road_speed * travel + fall * (velocity.y - 9.0 * fall)
		center.y += maxf(0.0, after * ((18.0 * fall - velocity.y) * 0.33 - 9.0 * after))
		return center


class Mark:
	var at: float
	var center: Vector3
	var along: Vector3
	var across: Vector3


var _light: Batch
var _surface: Batch
var _sim: RefCounted
var _glass_origins := PackedVector3Array()
var _model_glass := {}
var _model_specs := {}
var _now := -INF
var _view: Transform3D
var _random := RandomNumberGenerator.new()
var _emitters: Dictionary[int, Emitter] = {}
var _seen := {}
var _particles: Array[Particle] = []
var _marks: Array[Mark] = []


func setup(parent: Node3D,sim: RefCounted,glass_origins: Array,model_glass: Dictionary={},specs: Dictionary={}) -> void:
	_sim = sim
	for point: Array in glass_origins:
		_glass_origins.append(Vector3(point[0],point[1],point[2]))
	for id: String in model_glass:
		var points := PackedVector3Array()
		for point: Array in model_glass[id]:
			points.append(Vector3(point[0],point[1],point[2]))
		_model_glass[id]=points
	_model_specs=specs
	_surface = Batch.new(parent, preload("res://effects_surface.gdshader"), 1, MAX_MARKS + MAX_PARTICLES)
	_light = Batch.new(parent, preload("res://effects_light.gdshader"), 2, MAX_PARTICLES + 64)


func clear() -> void:
	if _now == -INF:
		return
	_now = -INF
	_random.seed = 2701
	_particles.clear()
	_marks.clear()
	_seen.clear()
	_emitters.clear()
	_surface.submit()
	_light.submit()


func begin_frame(now: float, view: Transform3D) -> void:
	if now < _now:
		clear()
	_now = now
	_view = view
	for id in _seen.keys():
		if now - _seen[id].at > HIT_WINDOW:
			_seen.erase(id)


func _emit(kind: Kind, at: float, origin: Vector3, velocity: Vector3, life: float, size: float, tint: Color) -> Particle:
	var p: Particle = _particles.pop_front() if _particles.size() >= MAX_PARTICLES else Particle.new()
	p.kind = kind
	p.at = at
	p.origin = origin
	p.velocity = velocity
	p.life = life
	p.size = size
	p.tint = tint
	_particles.append(p)
	return p


func _point(car: Dictionary) -> Dictionary:
	if car.has("cityX"):
		var yaw: float = car.get("heading",0.0)
		return {"x":car.cityX,"y":0.0,"z":car.cityZ,"yaw":yaw,"fx":-sin(yaw),"fz":-cos(yaw),"slope":0.0}
	return _sim.point(car.s,car.x)


func _sparks(at: float, contact: Dictionary, speed: float, wall: float, power: float, grind := false) -> void:
	var origin := Vector3(contact.x, contact.y + 0.44, contact.z)
	var forward := Vector3(contact.fx, contact.slope, contact.fz)
	var right := Vector3(-contact.fz, 0, contact.fx)
	var count := roundi(1 + power * 3) if grind else roundi(7 + power * 27)
	var force := 0.4 + 0.6 * power
	if not grind:
		_emit(Kind.FLASH, at, origin, forward * speed * 0.65, 0.13, 2.8 * force, Color(1, 0.55, 0.14))
	var shards := roundi(14 * power) if power >= 0.70 and not grind else 0
	for i in count + shards:
		# A wall deflects the spray inwards. Metal against metal fans out to both sides.
		var lane := -wall * _random.randf_range(0.3, 7.5) if wall else _random.randf_range(-11, 11)
		var along := speed * 0.73 - _random.randf_range(2, 14) * force
		var v := forward * along + right * lane * force
		v.y += _random.randf_range(0.8, 10.0) * force
		if i < count:
			var amber := Color(1.0, _random.randf_range(0.28, 0.74), 0.035)
			_emit(Kind.SPARK, at, origin, v, _random.randf_range(0.19, 0.54) * force, _random.randf_range(0.055, 0.12), amber)
		else:
			var tint := Color("77818e") if i % 2 else Color("1c2332")
			_emit(Kind.SHARD, at, origin, v * 0.86, _random.randf_range(0.53, 0.92), _random.randf_range(0.09, 0.24), tint)


func _glass(car: Dictionary, pose: Transform3D, hit: Dictionary, age: float) -> void:
	# Baked crack centres include the slope and taper of each pane. Rewind the
	# car's travel for a late network frame, then let the chips move freely.
	var pane: int = hit.pane
	var index: int = pane * 3 + car.origins[pane]
	var road: Dictionary = _point(car)
	var forward := Vector3(road.fx, 0.0, road.fz)
	var lateral := Vector3(-road.fz,0.0,road.fx)*float(car.get("vx",0.0))
	var travel := Vector3(road.fx,road.slope,road.fz)*float(car.v)+lateral
	var origins: PackedVector3Array = _model_glass.get(car.get("model","zr27"),_glass_origins)
	var origin: Vector3 = pose * origins[index] - travel*age
	var ground: float = road.y + 0.055 + (origin - pose.origin).dot(forward) * road.slope
	var normal: Vector3 = pose.basis * [Vector3.FORWARD, Vector3.BACK, Vector3.LEFT, Vector3.RIGHT][pane]
	var tangent := normal.cross(Vector3.UP)
	# The laminate holds a ruined windscreen together. Only the tempered
	# windows release a full shower, and only on the final fracture.
	var broken: bool = pane != 0 and hit.fracture == 3
	var force: float = 0.45 + 0.55 * hit.power
	var count := roundi((30 if broken else hit.fracture * 3) * force)
	for i in count:
		var launch := normal * _random.randf_range(1.1, 7.2) + tangent * _random.randf_range(-5.0, 5.0)
		var v: Vector3 = forward * (car.v * _random.randf_range(0.66, 0.98)) + lateral + launch * force
		v.y = _random.randf_range(0.9, 4.5) * force
		var size := _random.randf_range(0.05, 0.145) * (1.0 if broken else 0.62)
		var tint := Color("defaff") if i % 2 else Color("7eccee")
		var chip := _emit(Kind.GLASS, hit.at, origin, v, _random.randf_range(0.67, 0.99), size, tint)
		chip.road_speed = forward.dot(v) * road.slope
		chip.bounce = (v.y + sqrt(v.y * v.y + 36.0 * (origin.y - ground))) / 18.0


func _contacts(car: Dictionary, pose: Transform3D, e: Emitter) -> void:
	var grind: float = car.get("grind", 0.0)
	if grind > 0.0 and _now >= e.next_grind:
		e.next_grind = _now + 0.035
		var side := float(car.get("impact",{}).get("side",1.0)) if car.has("cityX") and car.get("impact")!=null else signf(car.x)
		_sparks(_now, _point(car) if car.has("cityX") else _sim.point(car.s, _sim.half * side), car.v, side, grind * 0.68, true)
	var hit = car.get("impact")
	if hit == null or hit.at > _now:
		return
	var age: float = _now - hit.at
	if age <= HIT_WINDOW:
		if not _seen.has(hit.id):
			_seen[hit.id] = {"at": hit.at, "glass": 0}
			var wall: float = hit.side if hit.kind == "wall" else 0.0
			_sparks(hit.at, _point(hit), car.v, wall, hit.power)
		# One metal contact, but either or both cars can lose glass.
		var slot := 1 << int(car.slot)
		if hit.get("fracture", 0) > 0 and hit.get("pane", -1) >= 0 and not (_seen[hit.id].glass & slot):
			_seen[hit.id].glass |= slot
			_glass(car, pose, hit, age)
	if hit.power >= 0.7 and age < 1.5 and _now >= e.next_smoke:
		e.next_smoke = _now + 0.068
		var hood := pose * Vector3(hit.side * 0.57, 0.86, -1.39)
		var v: Vector3 = -pose.basis.z * car.v * 0.45 + Vector3.UP * _random.randf_range(1.35, 2.8)
		_emit(Kind.SMOKE, _now, hood, v, 0.85, 2.2, Color(0.17, 0.18, 0.21, 0.58 * (1.0 - age / 1.5)))


func _tyres(car: Dictionary, pose: Transform3D, e: Emitter) -> void:
	var sideslip := absf(atan2(car.vx,maxf(2.0,car.v)))>.16 if car.has("cityX") else car.has("heading") and absf(car.heading-atan2(car.vx,maxf(2.0,car.v)))>.16
	if car.v <= 8.0 or not (car.drift or car.get("brake", false) or car.get("stun", 0.0) > 0.0 or sideslip):
		e.rear = Vector3.INF
		return
	var spec: Dictionary = _model_specs.get(car.get("model","zr27"),{})
	var rear := pose*Vector3(0.0,-.008,float(spec.get("wheelbase",2.64))*.5)
	var axle := pose.basis.x*float(spec.get("trackR",1.76))*.5
	var tread: float = spec.get("tread",.24)
	var distance := e.rear.distance_to(rear)
	if distance > 0.75:
		if distance < 7.0:
			for side: float in [-1.0, 1.0]:
				if _marks.size() >= MAX_MARKS:
					_marks.pop_front()
				var mark := Mark.new()
				var a := e.rear + e.axle * side
				var b := rear + axle * side
				mark.at = _now
				mark.center = (a + b) * 0.5
				mark.along = (b - a) * 1.025
				mark.across = mark.along.cross(Vector3.UP).normalized()*tread
				_marks.append(mark)
		e.rear = rear
		e.axle = axle
	if _now >= e.next_tyre:
		e.next_tyre = _now + 0.055
		var road: Dictionary = _point(car)
		var travel := Vector3(car.worldVX,0.0,car.worldVZ) if car.has("worldVX") else Vector3(road.fx*car.v-road.fz*car.vx,road.slope*car.v,road.fz*car.v+road.fx*car.vx)
		for side: float in [-1.0,1.0]:
			var v: Vector3 = travel*.49 + Vector3.UP*1.05 + axle*side*_random.randf_range(0.6,1.9)
			_emit(Kind.SMOKE,_now,rear+axle*side+Vector3.UP*.2,v,.62,1.72,Color(.8,.84,.9,.41))


func _engine(car: Dictionary, pose: Transform3D, e: Emitter, mounts: PackedVector3Array, ground: Transform3D) -> void:
	var speed: float = car.v * 3.6
	var gear := e.gear
	while e.gear < Sound.GEARS.size() - 1 and speed >= Sound.GEARS[e.gear]:
		e.gear += 1
	while e.gear > 0 and speed < Sound.GEARS[e.gear - 1] - 10.0:
		e.gear -= 1
	var gas: bool = car.get("gas", false) and not car.get("brake",false) and car.get("stun", 0.0) <= 0.0
	var lift: bool = e.gas and not gas and car.v > 22.0
	if e.last != -INF and (lift or (e.gear > gear and (gas or car.boost))):
		e.pop_until = _now + Sound.SHIFT_TIME
	e.gas = gas
	var pop := maxf(0.0, (e.pop_until - _now) / Sound.SHIFT_TIME)
	var pulse := 0.8 + 0.2 * sin(79.0 * _now + car.slot * 1.8)
	var b := pose.basis
	var model: String = car.get("model","zr27")
	var spec: Dictionary = _model_specs.get(model,{})
	var head: Array = spec.get("head",[.72,.51,-2.2])
	var tail: Array = spec.get("tail",[.645,.675,2.23])
	var pipes: Array = spec.get("pipes",[[.562,.28,2.29],[.729,.28,2.29]])
	var avg := Vector3.ZERO
	for p: Array in pipes:
		avg += Vector3(p[0],p[1],p[2])/pipes.size()
	if model=="zr27":
		avg=Vector3(.645,.28,2.31)
	for i in 2:
		var side := i * 2.0 - 1.0
		var exhaust := mounts[2 + i] if not mounts.is_empty() else Vector3.ZERO
		var pipe := pose * (Vector3(avg.x*side,avg.y,avg.z) + exhaust)
		var station := fposmod(car.s,_sim.length)
		if not car.has("cityX") and _sim.map.is_empty() and station>765.0 and station<942.0 and (not car.has("dents") or car.dents[2*i]<=65):
			var white := Color(.85,.92,1,.55)
			_light.quad(pose*Vector3(side*head[0],head[1],head[2]),b.x*.58,b.y*.36,white)
			_light.quad(ground*Vector3(side*head[0],.024,head[2]-5.2),ground.basis.x*2.52,ground.basis.z*11.0,Color(.85,.92,1,.27))
		if car.get("brake", false) and (not car.has("dents") or car.dents[3 + i * 2] <= 65):
			var light := mounts[i] if not mounts.is_empty() else Vector3.ZERO
			var lamp := pose * (Vector3(tail[0]*side,tail[1],tail[2]) + light)
			_light.quad(lamp, b.x * 0.99, b.y * 0.36, Color(1, 0.045, 0.025, 0.85))
			_light.quad(lamp, b.x * 0.52, b.y * 0.08, Color(1, 0.59, 0.42))
			_light.quad(ground*Vector3(tail[0]*side+light.x,.024,tail[2]+.46+light.z), ground.basis.x * 1.3, ground.basis.z * 1.85, Color(1, 0.04, 0.01, 0.29))
		if car.boost:
			var blue := Color(0.05, 0.77, 1, 0.67 * pulse)
			_light.quad(pipe + b.z * 0.61, b.x * 0.61, b.z * 2.1, blue)
			_light.quad(ground*Vector3(avg.x*side+exhaust.x,.024,avg.z+.51+exhaust.z), ground.basis.x * 1.66, ground.basis.z * 3.8, Color(0.07, 0.66, 1, 0.37))
			_light.quad(pipe, b.x * 0.69, b.y * 0.53, blue)
		if gas or pop > 0.0:
			for outlet: Array in pipes:
				var tip := pose*(Vector3(outlet[0]*side,outlet[1],outlet[2])+exhaust)
				var orange := Color(1, 0.29, 0.05, (0.25 + 0.65 * pop) * pulse)
				_light.quad(tip, b.x * 0.17, b.y * 0.17, orange)
				if pop > 0.0:
					var jet := b.z * (0.32 + 0.55 * pop * pulse)
					_light.quad(tip + jet * 0.5, -jet, b.x * 0.29, orange, 1.0)
	if gas and not car.boost and car.v < 15.0 and _now >= e.next_fume:
		e.next_fume = _now + 0.11
		var i := _random.randi_range(0, 1)
		var offset := mounts[2 + i] if not mounts.is_empty() else Vector3.ZERO
		var origin := pose * (Vector3(avg.x if i else -avg.x,avg.y,avg.z+.07) + offset)
		_emit(Kind.SMOKE, _now, origin, b.z * 3.4 + Vector3.UP * 0.6, 0.33, 0.81, Color(0.73, 0.79, 0.88, 0.18))


func racer(car: Dictionary, pose: Transform3D, mounts := PackedVector3Array(), body_pose: Variant = null) -> void:
	if car.finish != null or _now < 0.0:
		return
	var slot: int = car.slot
	if not _emitters.has(slot) or _now - _emitters[slot].last > 0.3:
		_emitters[slot] = Emitter.new()
	var e := _emitters[slot]
	var body: Transform3D = pose if body_pose == null else body_pose
	_contacts(car, body, e)
	_tyres(car, pose, e)
	_engine(car, body, e, mounts, pose)
	e.last = _now


func submit() -> void:
	while not _marks.is_empty() and _now - _marks.front().at >= MARK_LIFE:
		_marks.pop_front()
	for mark in _marks:
		var alpha := 0.68 * minf(1.0, MARK_LIFE - (_now - mark.at))
		_surface.quad(mark.center, mark.along, mark.across, Color(0.022, 0.027, 0.044, alpha), 1.0)
	for i in range(_particles.size() - 1, -1, -1):
		var p := _particles[i]
		var age := _now - p.at
		if age >= p.life:
			_particles.remove_at(i)
			continue
		var t := age / p.life
		var center := p.origin + p.velocity * age
		var tint := p.tint
		tint.a *= 1.0 - t * t
		match p.kind:
			Kind.FLASH:
				var width := p.size * (1.0 - t)
				_light.quad(center, _view.basis.x * width, _view.basis.y * width * 0.67, tint)
			Kind.SMOKE:
				var width := p.size * (0.31 + 0.89 * sqrt(t))
				_surface.quad(center, _view.basis.x * width, _view.basis.y * width, tint)
			Kind.GLASS:
				center = p.chip_position(age)
				var spin := Basis(Vector3(0.36, 0.8, 0.48).normalized(), age * 25.0 + p.size * 143.0)
				var glint := smoothstep(0.88, 1.0, absf(spin.z.dot(_view.basis.z)))
				if glint > 0.0:
					_light.quad(center, _view.basis.x * 0.32, _view.basis.y * 0.16, Color(0.82, 0.96, 1, glint * tint.a))
				tint.a *= 0.57 + 0.43 * glint
				_surface.quad(center, spin.x * p.size, spin.y * p.size * 0.8, tint, 0.5)
			Kind.SHARD, Kind.SPARK:
				# Ballistic arc in the local road plane, then settle on the tarmac.
				center.y = maxf(p.origin.y - 0.39, center.y - 12.0 * age * age)
				if p.kind == Kind.SHARD:
					tint.a = minf(1.0, 4.0 * (1.0 - t))
					var spin := Basis(Vector3(0.36, 0.8, 0.48).normalized(), age * 21.0 + p.size * 93.0)
					_surface.quad(center, spin.x * p.size, spin.y * p.size * 0.72, tint, 0.5)
				else:
					var ray := p.velocity - Vector3.UP * (24.0 * age)
					var along := ray.limit_length(30.0) * 0.032
					var across := ray.cross(_view.origin - center).normalized() * p.size
					_light.quad(center - along * 0.35, along, across, tint, 1.0)
	_surface.submit()
	_light.submit()
