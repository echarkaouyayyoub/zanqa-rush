extends Node3D
## The baked scene contains the same triangles, flat normals, and material IDs
## as the web edition. Run "node tools/bake.mjs" after editing the generators.

const COAST := preload("res://coast.gdshader")
const SHADOW := preload("res://coast_shadow.gdshader")
const SKY := preload("res://coast_sky.gdshader")
const ART := "res://generated/coast.zrb"
const CITY_ART := "res://generated/city.zrb"

var _sim: RefCounted
var _effects := preload("res://effects.gd").new()
var _damage := preload("res://damage.gd").new()
var _mounts := PackedVector3Array()
var _camera := Camera3D.new()
var _groups: Array[Node3D] = []
var _coast := Node3D.new()
var _city: Node3D
var _city_markers: Array[MeshInstance3D] = []
var _locations := PackedFloat32Array()
var _models: Array[ArrayMesh] = []
var _paints: Dictionary
var _default_paint: int
var _blob: int
var _flame: int
var _cars: Array[Node3D] = []
var _solid := ShaderMaterial.new()
var _shade := ShaderMaterial.new()


func _read_model(data: PackedFloat32Array, n: int) -> ArrayMesh:
	var vertices := PackedVector3Array()
	var normals := PackedVector3Array()
	var colors := PackedColorArray()
	vertices.resize(n)
	normals.resize(n)
	colors.resize(n)
	for i in n:
		var j := i * 10
		vertices[i] = Vector3(data[j], data[j + 1], data[j + 2])
		normals[i] = Vector3(data[j + 3], data[j + 4], data[j + 5])
		colors[i] = Color(data[j + 6], data[j + 7], data[j + 8], data[j + 9] / 255.0)
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_NORMAL] = normals
	arrays[Mesh.ARRAY_COLOR] = colors
	var result := ArrayMesh.new()
	result.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	result.surface_set_material(0, _shade if data[9] == 6.0 or data[9] == 7.0 else _solid)
	return result


func _load_assets(path := ART) -> Dictionary:
	var zipped := FileAccess.get_file_as_bytes(path)
	var bytes := zipped.decompress_dynamic(67108864, FileAccess.COMPRESSION_GZIP)
	if bytes.size() < 8 or bytes.slice(0, 4).get_string_from_ascii() != "ZR01":
		return {}
	var cursor := 8 + bytes.decode_u32(4)
	var meta: Dictionary = JSON.parse_string(bytes.slice(8, cursor).get_string_from_utf8())
	var car_indices := PackedInt32Array()
	var flame_index := -1
	if path == ART:
		if not meta.has("anchors") or not _damage.setup(meta, _read_model):
			return {}
		car_indices = PackedInt32Array(meta.paints.values())
		flame_index = int(meta.flame)
	var loaded: Array[ArrayMesh] = []
	for i in int(meta.count):
		if cursor + 4 > bytes.size():
			return {}
		var n := bytes.decode_u32(cursor)
		cursor += 4
		if n <= 0 or n % 3 or cursor + n * 40 > bytes.size():
			return {}
		var data := bytes.slice(cursor, cursor + n * 40).to_float32_array()
		if i == flame_index or i in car_indices:
			_damage.stock(i, data, i == flame_index)
		loaded.append(_read_model(data, n))
		cursor += n * 40
	_models.append_array(loaded)
	return meta


func _instance(parent: Node3D, index: int) -> MeshInstance3D:
	var model := MeshInstance3D.new()
	model.mesh = _models[index]
	model.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(model)
	return model


func setup(sim: RefCounted) -> void:
	_sim = sim
	_solid.shader = COAST
	_shade.shader = SHADOW
	var meta := _load_assets()
	if meta.is_empty():
		push_error("Décor manquant ou invalide. Exécuter node tools/bake.mjs depuis la racine du projet.")
		return
	_paints = meta.paints
	_default_paint = int(_paints.values()[0])
	_blob = int(meta.shadow)
	_flame = int(meta.flame)
	add_child(_coast)
	_instance(_coast, int(meta.world.terrain))
	for entry: Dictionary in meta.world.groups:
		var group := Node3D.new()
		_coast.add_child(group)
		_instance(group, int(entry.model))
		if entry.shade != null:
			_instance(group, int(entry.shade))
		_groups.append(group)
		_locations.append(entry.s)
	var sky_material := ShaderMaterial.new()
	sky_material.shader = SKY
	var sky := Sky.new()
	sky.sky_material = sky_material
	sky.process_mode = Sky.PROCESS_MODE_REALTIME
	var environment := Environment.new()
	environment.background_mode = Environment.BG_SKY
	environment.sky = sky
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_DISABLED
	environment.reflected_light_source = Environment.REFLECTION_SOURCE_DISABLED
	_camera.environment = environment
	add_child(_camera)
	_camera.current = true
	_effects.setup(self, sim, meta.glassOrigins)
	update_view([], {}, _sim.colors[0])


func load_city() -> bool:
	if _city != null:
		return true
	var start := _models.size()
	var meta := _load_assets(CITY_ART)
	if not meta.has("city"):
		return false
	_city = Node3D.new()
	add_child(_city)
	_instance(_city, start + int(meta.city.terrain))
	for group: Dictionary in meta.city.models:
		_instance(_city, start + int(group.model))
	for index in meta.city.markers:
		_city_markers.append(_instance(_city, start + int(index)))
	_city.hide()
	return true


func _draw_car(slot: int, c: Dictionary, race_time := 0.0) -> Transform3D:
	var model_index := int(_paints.get(c.color, _default_paint))
	if slot == _cars.size():
		var chassis := Node3D.new()
		add_child(chassis)
		_instance(chassis, model_index)
		_instance(chassis, _blob)
		_instance(chassis, _flame)
		_cars.append(chassis)
	var root := _cars[slot]
	var body: MeshInstance3D = root.get_child(0)
	var variant := _damage.variant(c, model_index)
	_mounts = variant.get("mounts", PackedVector3Array())
	var shape: ArrayMesh = variant.get("body", _models[model_index])
	if body.mesh != shape:
		body.mesh = shape
	root.visible = true
	var flame: MeshInstance3D = root.get_child(2)
	var jets: ArrayMesh = variant.get("flame", _models[_flame])
	if flame.mesh != jets:
		flame.mesh = jets
	flame.visible = c.get("boost", false)
	if flame.visible:
		# Scale from the exhaust tips, keeping all four jets attached to the pipes.
		var reach := 1.32 + 0.24 * sin(race_time * 79.0 + c.slot * 1.8)
		if not variant.is_empty():
			reach = 1.0 # Off-centre exhausts pivot at different depths.
		flame.scale.z = reach
		flame.position.z = 2.29 * (1.0 - reach)
	var in_city := c.has("cityX")
	var p: Dictionary = {"x":c.get("cityX"), "y":0.0, "z":c.get("cityZ"), "yaw":c.get("heading"), "slope":0.0} if in_city else _sim.point(c.s, c.x)
	var yaw: float = p.yaw - (0.0 if in_city else c.turn * (0.34 if c.get("drift", false) else 0.09)) - c.vx * 0.009
	yaw += c.get("yawKick", 0.0)
	var rot := Basis(Vector3.UP, yaw) * Basis(Vector3.RIGHT, atan(p.slope))
	root.transform = Transform3D(rot, Vector3(p.x, p.y + 0.043, p.z))
	return root.transform


func _camera_kick(car: Dictionary, road: Dictionary, now: float, shake: float) -> Vector3:
	var kick: Vector3 = Vector3.UP * (0.024 * car.get("grind", 0.0) * sin(now * 73.0))
	var hit = car.get("impact")
	if hit != null:
		var age: float = now - hit.at
		var duration: float = 0.16 + 0.18 * hit.power
		if age >= 0.0 and age < duration:
			var envelope: float = hit.power * pow(1.0 - age / duration, 2)
			var side: float = hit.side if hit.side else 0.35
			var right := Vector3(-road.fz, 0, road.fx)
			var forward := Vector3(road.fx, 0, road.fz)
			kick -= right * (envelope * 0.18 * side * cos(age * 55.0))
			kick.y += envelope * 0.12 * cos(age * 72.0)
			kick -= forward * (envelope * 0.16 * hit.end * cos(age * 31.0))
	return kick * clampf(shake, 0.0, 1.0)


func update_view(cars: Array, player: Dictionary, paint: String, race_time := 0.0, shake := 0.7, inspection: Dictionary = {}, city := {}) -> void:
	if _paints.is_empty():
		return
	var size := get_viewport().get_visible_rect().size
	var aspect := size.x / maxf(size.y, 1.0)
	var time := Time.get_ticks_msec() * 0.001
	var length: float = _sim.length
	var progress: float
	var eye: Vector3
	var target: Vector3
	var visible_count := 0
	var in_city := _city != null and not city.is_empty() and inspection.is_empty()
	_coast.visible = not in_city
	if _city != null:
		_city.visible = in_city
	if not inspection.is_empty():
		progress = 54.0
		var car: Dictionary = inspection.car.duplicate()
		car.erase("cityX")
		car.merge({"s":progress, "x":-1.1, "turn":0.0, "vx":0.0, "yawKick":0.0, "boost":false, "drift":false}, true)
		var point: Dictionary = _sim.point(progress, car.x)
		var angle: float = inspection.angle
		var center := Vector3(point.x,point.y,point.z)
		eye = center + Vector3(-sin(angle)*5.25, 2.21, -cos(angle)*5.25)
		_camera.set_perspective(rad_to_deg(2.0*atan(maxf(0.395,0.61/aspect))),0.1,950.0)
		_camera.look_at_from_position(eye,center+Vector3.UP*0.65, Vector3.UP)
		_draw_car(0,car)
		visible_count = 1
	elif player.is_empty():
		_effects.clear()
		progress = 54.0
		var point: Dictionary = _sim.point(progress, -1.1)
		var center := Vector3(point.x, point.y, point.z)
		var angle := -0.77 + 0.095 * sin(time * 0.28)
		eye = center + Vector3(-sin(angle) * 6.55, 1.62 + 0.12 * cos(time * 0.42), -cos(angle) * 6.55)
		target = center + Vector3.UP * 0.84
		# An off-axis frustum leaves room to the left for the main menu.
		var half_width := (0.69 if aspect > 1.05 else 0.422) * 0.1
		var shift := -0.302 * half_width if aspect > 1.05 else 0.0
		_camera.set_frustum(half_width * 2.0 / aspect, Vector2(shift, 0.0), 0.1, 950.0)
		_camera.look_at_from_position(eye, target, Vector3.UP)
		_draw_car(0, {"s": progress, "x": -1.1, "turn": 0.0, "vx": 0.0, "color": paint})
		visible_count = 1
	elif in_city:
		progress = 0.0
		var center := Vector3(player.cityX, 0.0, player.cityZ)
		var forward := Vector3(-sin(player.heading), 0.0, -cos(player.heading))
		_camera.set_perspective(61.0 * (1.2 if aspect < 1.0 else 1.0), 0.1, 950.0)
		_camera.look_at_from_position(center - forward * (7.65 + player.v * 0.012) + Vector3.UP * 3.31,
			center + forward * 9.0 + Vector3.UP * 0.94, Vector3.UP)
		_draw_car(0, player, race_time)
		visible_count = 1
		for i in _city_markers.size():
			_city_markers[i].visible = i == (0 if city.passed else 1)
			_city_markers[i].position = Vector3(city.target.x, 0.0, city.target.y)
	else:
		progress = player.s
		var p: Dictionary = _sim.point(progress, player.x)
		var distance: float = 7.65 + player.v * 0.012
		eye = Vector3(p.x - p.fx * distance + p.fz * player.turn * 0.44,
			p.y + 3.31 - p.slope * distance, p.z - p.fz * distance - p.fx * player.turn * 0.44)
		eye += _camera_kick(player, p, race_time, shake)
		var ahead: Dictionary = _sim.point(progress + 9.0, player.x * 0.86)
		target = Vector3(ahead.x, ahead.y + 0.94, ahead.z)
		var fov := 57.0 + minf(player.v, 60.0) * 0.11 + (5.0 if player.boost else 0.0)
		_camera.set_perspective(fov * (1.2 if aspect < 1.0 else 1.0), 0.1, 950.0)
		_camera.look_at_from_position(eye, target, Vector3.UP)
		_effects.begin_frame(race_time, _camera.transform)
		for car: Dictionary in cars:
			var gap := wrapf(car.s - progress, -length * 0.5, length * 0.5)
			if car.id != player.id and (car.finish != null or gap < -260.0 or gap > 320.0):
				continue
			var pose := _draw_car(visible_count, car, race_time)
			if gap > -24.0 and gap < 135.0:
				_effects.racer(car, pose, _mounts)
			visible_count += 1
		_effects.submit()
	# Suspend the transient road effects while looking at the parked copy.
	_effects._light.visible = inspection.is_empty() and not in_city
	_effects._surface.visible = inspection.is_empty() and not in_city
	for i in range(visible_count, _cars.size()):
		_cars[i].visible = false
	if not in_city:
		for i in _groups.size():
			var delta := wrapf(_locations[i] - progress, -length * 0.5, length * 0.5)
			_groups[i].visible = delta > -290.0 and delta < 350.0
