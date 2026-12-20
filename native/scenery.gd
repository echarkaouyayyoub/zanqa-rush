extends Node3D
## The baked scene contains the same triangles, flat normals, and material IDs
## as the web edition. Run "node tools/bake.mjs" after editing the generators.

const COAST := preload("res://coast.gdshader")
const SHADOW := preload("res://coast_shadow.gdshader")
const SKY := preload("res://coast_sky.gdshader")
const ART := "res://generated/coast.zrb"

var _sim: RefCounted
var _city_sim: RefCounted
var _city_world := false
var _city_showcase: Array = []
var _markers: Array[MeshInstance3D] = []
var _detail: Array[bool] = []
var _level := PackedInt32Array()
var _quality := "high"
const VIS_CELL := 180.0
var _visibility_grid := {}
var _visibility_unbounded := PackedInt32Array()
var _visible_tiles := {}
var _effects := preload("res://effects.gd").new()
var _damage := preload("res://damage.gd").new()
var _mounts := PackedVector3Array()
var _body_pose := Transform3D.IDENTITY
var _camera := Camera3D.new()
var _groups: Array[Node3D] = []
var _locations := PackedFloat32Array()
var _bounds: Array = []
var _models: Array[ArrayMesh] = []
var _asset_bytes := PackedByteArray()
var _model_offsets := PackedInt64Array()
var _model_counts := PackedInt32Array()
var _loaded_tiles := {}
var _paints: Dictionary
var _model_paints: Dictionary
var _specs: Dictionary
var _flames: Dictionary
var _default_paint: int
var _blob: int
var _flame: int
var _cars: Array[Node3D] = []
var _solid := ShaderMaterial.new()
var _shade := ShaderMaterial.new()
# Presentation state only; synchronized simulation heading and axle distance
# remain authoritative. Pausing freezes these damped camera/wheel values.
var _chase := {}
var _wheel_phases := {}


func _read_model(data: PackedFloat32Array, n: int) -> ArrayMesh:
	var vertices := PackedVector3Array()
	var normals := PackedVector3Array()
	var colors := PackedColorArray()
	var road_uv := PackedVector2Array()
	var road_h := PackedVector2Array()
	road_uv.resize(n)
	road_h.resize(n)
	vertices.resize(n)
	normals.resize(n)
	colors.resize(n)
	for i in n:
		var j := i * 10
		vertices[i] = Vector3(data[j], data[j + 1], data[j + 2])
		normals[i] = Vector3(data[j + 3], data[j + 4], data[j + 5])
		colors[i] = Color(data[j + 6], data[j + 7], data[j + 8], data[j + 9] / 255.0)
	# The baked route fields occupy the normal channel of road triangles.
	# Preserve their values in UVs; Godot normalizes the actual normal.
	for i in range(0,n,3):
		var kind := int(data[i*10+9])
		if kind == 1 or (kind >= 25 and kind <= 28) or (kind >= 96 and kind <= 100):
			var normal := (vertices[i+1]-vertices[i]).cross(vertices[i+2]-vertices[i]).normalized()
			for k in range(i,i+3):
				var route := normals[k]
				road_uv[k] = Vector2(route.x,route.y)
				road_h[k] = Vector2(route.z,0.0)
				normals[k] = normal
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_NORMAL] = normals
	arrays[Mesh.ARRAY_COLOR] = colors
	arrays[Mesh.ARRAY_TEX_UV] = road_uv
	arrays[Mesh.ARRAY_TEX_UV2] = road_h
	var result := ArrayMesh.new()
	result.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	result.surface_set_material(0, _shade if data[9] == 6.0 or data[9] == 7.0 else _solid)
	return result


func _load_assets() -> Dictionary:
	var zipped := FileAccess.get_file_as_bytes(ART)
	var bytes := zipped.decompress_dynamic(805306368, FileAccess.COMPRESSION_GZIP)
	if bytes.size() < 8 or bytes.slice(0, 4).get_string_from_ascii() != "ZR01":
		return {}
	var cursor := 8 + bytes.decode_u32(4)
	var meta: Dictionary = JSON.parse_string(bytes.slice(8, cursor).get_string_from_utf8())
	if not meta.has("anchors") or not _damage.setup(meta, _read_model):
		return {}
	var car_indices := PackedInt32Array()
	for palette: Dictionary in meta.modelPaints.values():
		car_indices.append_array(PackedInt32Array(palette.values()))
	var flame_ids := {}
	for id: String in meta.flames:
		flame_ids[int(meta.flames[id])]=id
	_asset_bytes = bytes
	_models.resize(int(meta.count))
	_model_offsets.resize(int(meta.count))
	_model_counts.resize(int(meta.count))
	for i in int(meta.count):
		if cursor + 4 > bytes.size():
			return {}
		var n := bytes.decode_u32(cursor)
		cursor += 4
		if n <= 0 or n % 3 or cursor + n * 40 > bytes.size():
			return {}
		_model_offsets[i] = cursor
		_model_counts[i] = n
		# City tiles can contain millions of triangles. Decode vehicle and
		# damage data eagerly; decode visible world tiles only when needed.
		if flame_ids.has(i) or i in car_indices:
			var data := bytes.slice(cursor,cursor+n*40).to_float32_array()
			_damage.stock(i,data,flame_ids.has(i),flame_ids.get(i,"zr27"))
			_models[i]=_read_model(data,n)
		cursor += n * 40
	return meta


func _model_resource(index: int) -> ArrayMesh:
	if _models[index]==null:
		var cursor: int = _model_offsets[index]
		var n: int = _model_counts[index]
		var data := _asset_bytes.slice(cursor,cursor+n*40).to_float32_array()
		_models[index]=_read_model(data,n)
	return _models[index]


func _instance(parent: Node3D, index: int, defer_mesh := false) -> MeshInstance3D:
	var model := MeshInstance3D.new()
	model.set_meta("zr_mesh_index",index)
	if not defer_mesh:
		model.mesh = _model_resource(index)
	model.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(model)
	return model


func set_quality(mode: String) -> String:
	if mode in ["high","balanced"]:
		_quality = mode
	else:
		_quality = "balanced" if OS.has_feature("mobile") else "high"
	return _quality


func _visibility_cell(p: Vector2) -> Vector2i:
	return Vector2i(floori(p.x/VIS_CELL),floori(p.y/VIS_CELL))


func _index_tile(index: int, bounds: Array) -> void:
	if bounds.size()!=4:
		_visibility_unbounded.append(index)
		return
	var lo := _visibility_cell(Vector2(bounds[0],bounds[1]))
	var hi := _visibility_cell(Vector2(bounds[2],bounds[3]))
	for x in range(lo.x,hi.x+1):
		for z in range(lo.y,hi.y+1):
			var key := Vector2i(x,z)
			if not _visibility_grid.has(key):
				_visibility_grid[key]=[]
			_visibility_grid[key].append(index)


func _tile_candidates(eye: Vector3) -> Dictionary:
	var result := {}
	var lo := _visibility_cell(Vector2(eye.x,eye.z)-Vector2(448,448))
	var hi := _visibility_cell(Vector2(eye.x,eye.z)+Vector2(448,448))
	for x in range(lo.x,hi.x+1):
		for z in range(lo.y,hi.y+1):
			for i: int in _visibility_grid.get(Vector2i(x,z),[]):
				result[i]=true
	for i in _visibility_unbounded:
		result[i]=true
	# Previously loaded groups must be evaluated for unloading even when
	# the camera jumps (restart, menu or route selection).
	for i in _loaded_tiles:
		result[i]=true
	return result


func _detail_range(level: int, visible_now: bool) -> float:
	var ranges := [430.0,140.0,36.0] if _quality=="balanced" else [430.0,185.0,58.0]
	return float(ranges[clampi(level,0,2)]) + (12.0 if level==0 else 8.0) * float(visible_now)


func setup(sim: RefCounted, city_sim: RefCounted = null) -> void:
	_sim = sim
	_city_sim = city_sim
	set_quality("auto")
	_solid.shader = COAST
	_shade.shader = SHADOW
	var depth := FileAccess.get_file_as_bytes("res://generated/sun.bin")
	var surface := FileAccess.get_file_as_bytes("res://generated/surface.bin")
	var shadow_size := roundi(sqrt(float(depth.size())))
	if shadow_size in [2048,4096] and depth.size() == shadow_size*shadow_size and surface.size() == 512*512*4:
		var depth_image := Image.create_from_data(shadow_size,shadow_size,false,Image.FORMAT_R8,depth)
		# Retain a small GPU budget on mobile while desktop keeps finer shadows.
		if OS.has_feature("mobile") and shadow_size > 2048:
			depth_image.resize(2048,2048,Image.INTERPOLATE_NEAREST)
		var surface_image := Image.create_from_data(512,512,false,Image.FORMAT_RGBA8,surface)
		surface_image.generate_mipmaps()
		var sun_tex := ImageTexture.create_from_image(depth_image)
		_solid.set_shader_parameter("sunMap",sun_tex)
		_shade.set_shader_parameter("sunMap",sun_tex)
		_solid.set_shader_parameter("surfaceMap",ImageTexture.create_from_image(surface_image))
	else:
		push_error("Textures du décor manquantes; exécuter node tools/bake.mjs.")
		return
	var meta := _load_assets()
	if meta.is_empty():
		push_error("Décor manquant ou invalide. Exécuter node tools/bake.mjs depuis la racine du projet.")
		return
	_paints = meta.paints
	_model_paints=meta.modelPaints
	_specs=meta.specs
	_flames=meta.flames
	_default_paint = int(_paints.values()[0])
	_blob = int(meta.shadow)
	_flame = int(meta.flame)
	var projection: Array = meta.get("sunProjection",[72,360,640])
	var sun_projection := Vector3(projection[0],projection[1],projection[2])
	_solid.set_shader_parameter("sunProjection",sun_projection)
	_city_world = meta.world.has("markers")
	_city_showcase = meta.world.get("showcase",[])
	_solid.set_shader_parameter("cityMode",1.0 if _city_world else 0.0)
	_solid.set_shader_parameter("isRealMap",1.0 if _city_world or not _sim.map.is_empty() else 0.0)
	_solid.set_shader_parameter("roadHalf",_sim.half)
	_shade.set_shader_parameter("sunProjection",sun_projection)
	_shade.set_shader_parameter("cityMode",1.0 if _city_world else 0.0)
	_instance(self, int(meta.world.terrain))
	for entry: Dictionary in meta.world.groups:
		var group := Node3D.new()
		add_child(group)
		_instance(group, int(entry.model), _city_world)
		if entry.shade != null:
			_instance(group, int(entry.shade), _city_world)
		_groups.append(group)
		_locations.append(entry.s)
		var bounds: Array = entry.get("bounds",[])
		if bounds.size()==6:
			bounds = [bounds[0],bounds[2],bounds[3],bounds[5]]
		_bounds.append(bounds)
		_detail.append(entry.get("detail",false))
		_level.append(int(entry.get("level",1 if _detail[-1] else 0)))
		if _city_world:
			group.visible=false
			_index_tile(_groups.size()-1,bounds)
	for marker in meta.world.get("markers",[]):
		var instance := _instance(self,int(marker))
		instance.visible = false
		_markers.append(instance)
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
	_effects.setup(self,sim,meta.glassOrigins,meta.modelGlassOrigins,_specs)
	update_view([], {}, _sim.colors[0])


func _point(c: Dictionary) -> Dictionary:
	if c.has("cityX"):
		var yaw: float = c.get("heading",0.0)
		return {"x":c.cityX,"y":0.0,"z":c.cityZ,"yaw":yaw,"fx":-sin(yaw),"fz":-cos(yaw),"slope":0.0}
	return _sim.point(c.s,c.x)


func _parked(paint: String, model: String) -> Dictionary:
	var car := {"s":54.0,"x":-1.1,"turn":0.0,"vx":0.0,"color":paint,"model":model,"parked":true}
	if _city_world:
		var v := _city_showcase
		if v.size()<3 and _city_sim != null and not _city_sim.roads.is_empty():
			var r: Dictionary = _city_sim.roads[0]
			var p: Vector2 = (r.a+r.b)*.5
			var d: Vector2 = r.a-r.b
			v = [p.x,p.y,atan2(d.x,d.y)]
		if v.size()>=3:
			car.merge({"s":0.0,"x":0.0,"cityX":v[0],"cityZ":v[1],"heading":v[2]},true)
	return car


func _body_heading(c: Dictionary) -> float:
	return c.get("heading", c.turn * (0.34 if c.get("drift", false) else 0.09) + c.vx * 0.009)


func _front_steering(angle: float,spec: Dictionary) -> Vector2:
	var t := tan(clampf(angle,-.65,.65))
	# Ackermann geometry for the 2.64m wheelbase and 1.76m track.
	var offset: float = spec.trackF*.5*t/spec.wheelbase
	return Vector2(atan(t/(1.0-offset)),atan(t/(1.0+offset)))


func _differential(c: Dictionary, yaw: float, race_time: float) -> float:
	var key: Variant = c.get("id",c.get("slot"))
	var spec: Dictionary = _specs.get(c.get("model","zr27"),_specs.zr27)
	var distance: float = c.get("wheelDistance",c.s)
	var previous: Dictionary = _wheel_phases.get(key,{})
	var phase := 0.0
	if not previous.is_empty() and race_time >= previous.time and race_time - previous.time < 0.5 and absf(distance-previous.distance)<35.0:
		var travel := absf(distance - previous.distance)
		var turn := wrapf(yaw - previous.yaw,-PI,PI)
		phase = fmod(previous.phase - clampf(turn*(spec.trackF+spec.trackR)*.25,-travel,travel)/spec.radius,TAU)
	_wheel_phases[key] = {"distance":distance,"time":race_time,"yaw":yaw,"phase":phase}
	return phase


func _draw_car(slot: int, c: Dictionary, race_time := 0.0) -> Transform3D:
	var id: String = c.get("model","zr27")
	if not _model_paints.has(id):
		id="zr27"
	var palette: Dictionary = _model_paints[id]
	var spec: Dictionary = _specs[id]
	var model_index := int(palette.get(c.color,palette.values()[0]))
	var flame_index := int(_flames[id])
	if slot == _cars.size():
		var chassis := Node3D.new()
		add_child(chassis)
		var panel := _instance(chassis, model_index)
		panel.material_override = _solid.duplicate()
		var shade_node := _instance(chassis, _blob)
		shade_node.material_override = _shade.duplicate()
		_instance(chassis, flame_index)
		_cars.append(chassis)
	var root := _cars[slot]
	var body: MeshInstance3D = root.get_child(0)
	var material: ShaderMaterial = body.material_override
	material.set_shader_parameter("zr_road",Vector2(wrapf(c.s,0.0,_sim.length),c.x))
	var parked: bool = c.get("parked",not c.has("v"))
	material.set_shader_parameter("wheelSpin",fmod(-c.get("wheelDistance",c.s)/spec.radius,TAU) if not parked else 0.0)
	material.set_shader_parameter("zr_front_wheel",Vector3(spec.trackF*.5,spec.radius+.001,-spec.wheelbase*.5))
	material.set_shader_parameter("zr_rear_wheel",Vector3(spec.trackR*.5,spec.radius+.001,spec.wheelbase*.5))
	material.set_shader_parameter("zr_braking",1.0 if c.get("brake",false) and not parked else 0.0)
	var steer: float = c.get("steerAngle",c.turn*(.32-.20*clampf(c.get("v",0.0)/54.0,0.0,1.0)))
	material.set_shader_parameter("zr_steering",_front_steering(-steer if not parked else 0.0,spec))
	var chassis := Basis(Vector3.BACK,c.get("roll",0.0))*Basis(Vector3.RIGHT,c.get("pitch",0.0)) if not parked else Basis.IDENTITY
	var pivot := Vector3(0,spec.radius+.001,0)
	var offset := pivot+Vector3(0,c.get("ride",0.0) if not parked else 0.0,0)-chassis*pivot
	material.set_shader_parameter("zr_chassis",chassis)
	material.set_shader_parameter("zr_chassis_offset",offset)
	var variant := _damage.variant(c, model_index)
	_mounts = variant.get("mounts", PackedVector3Array())
	var shape: ArrayMesh = variant.get("body", _models[model_index])
	if body.mesh != shape:
		body.mesh = shape
	root.visible = true
	var flame: MeshInstance3D = root.get_child(2)
	var jets: ArrayMesh = variant.get("flame", _models[flame_index])
	if flame.mesh != jets:
		flame.mesh = jets
	flame.visible = c.get("boost", false)
	var reach := 1.0
	if flame.visible:
		# Scale from the exhaust tips, keeping all four jets attached to the pipes.
		reach = 1.32 + 0.24 * sin(race_time * 79.0 + c.slot * 1.8)
		if not variant.is_empty():
			reach = 1.0 # Off-centre exhausts pivot at different depths.
		flame.transform = Transform3D(chassis,offset)*Transform3D(Basis.from_scale(Vector3(1,1,reach)),Vector3(0,0,float(spec.pipes[0][2])*(1.0-reach)))
	var p: Dictionary = _point(c)
	var heading := _body_heading(c) if not parked and not c.has("cityX") else 0.0
	var yaw_offset := -heading + float(c.get("yawKick",0.0)) if not parked else 0.0
	# Yaw around the local road normal, so tyres remain on the same plane
	# even when sliding across a gradient.
	var rot := Basis(Vector3.UP,p.yaw) * Basis(Vector3.RIGHT,atan(p.slope)) * Basis(Vector3.UP,yaw_offset)
	material.set_shader_parameter("wheelSpinSplit",_differential(c,p.yaw-heading,race_time) if not parked else 0.0)
	root.transform = Transform3D(rot, Vector3(p.x, p.y + 0.043, p.z))
	_body_pose = root.transform*Transform3D(chassis,offset)
	var shadow_mat: ShaderMaterial = root.get_child(1).material_override
	var local_sun := rot.inverse()*Vector3(.83/.52,0,-.34/.52)
	shadow_mat.set_shader_parameter("shadow_dir",Vector2(local_sun.x,local_sun.z))
	var station := wrapf(c.s,0.0,_sim.length)
	shadow_mat.set_shader_parameter("zr_bounds",Vector3(spec.width*.5+.05,spec.length*.5,(spec.front+spec.rear)*.5))
	shadow_mat.set_shader_parameter("sun_strength",0.0 if not c.has("cityX") and _sim.map.is_empty() and station>=765.0 and station<=942.0 else 1.0)
	return root.transform



## Interior spring-arm sweep on the same legal space as the car. A camera
## endpoint on another road must not be reached through an intervening facade.
func _city_camera_sweep(pos: Vector2, angle: float, desired: float) -> float:
	if _city_sim == null:
		return desired
	var back := Vector2(sin(angle), cos(angle))
	var safe := 0.0
	var distance := 0.35
	while distance <= desired + 0.001:
		if not _city_sim.on_road(pos+back*distance):
			return safe
		safe = distance
		distance += 0.35
	if _city_sim.on_road(pos+back*desired):
		return desired
	return safe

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
			kick += forward * (envelope * 0.16 * hit.end * cos(age * 31.0))
	return kick * clampf(shake, 0.0, 1.0)


func update_view(cars: Array, player: Dictionary, paint: String, race_time := 0.0, shake := 0.7, inspection: Dictionary = {}, showcase_model := "zr27", course: Dictionary = {}) -> void:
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
	if player.is_empty() or not inspection.is_empty():
		_chase.clear()
		_wheel_phases.clear()
	if not inspection.is_empty():
		progress = 54.0
		var car: Dictionary = inspection.car.duplicate()
		car.merge({"s":progress, "x":-1.1, "turn":0.0, "vx":0.0, "yawKick":0.0, "boost":false, "drift":false,"parked":true}, true)
		if _city_world:
			car.merge(_parked(paint,showcase_model),true)
		var point: Dictionary = _point(car)
		var angle: float = inspection.angle+float(point.yaw if car.has("cityX") else 0.0)
		var center := Vector3(point.x,point.y,point.z)
		eye = center + Vector3(-sin(angle)*5.25, 2.21, -cos(angle)*5.25)
		_camera.set_perspective(rad_to_deg(2.0*atan(maxf(0.395,0.61/aspect))),0.1,950.0)
		target = center+Vector3.UP*0.65
		_camera.look_at_from_position(eye,target, Vector3.UP)
		_draw_car(0,car)
		visible_count = 1
	elif player.is_empty():
		_effects.clear()
		progress = 54.0
		var parked := _parked(paint,showcase_model)
		var point := _point(parked)
		var center := Vector3(point.x, point.y, point.z)
		var angle := (-0.40+0.075*sin(time*.28)+float(point.yaw)) if parked.has("cityX") else -0.77+0.095*sin(time*.28)
		eye = center + Vector3(-sin(angle) * 6.55, 1.62 + 0.12 * cos(time * 0.42), -cos(angle) * 6.55)
		target = center + Vector3.UP * 0.84
		# An off-axis frustum leaves room to the left for the main menu.
		var half_width := (0.69 if aspect > 1.05 else 0.422) * 0.1
		var shift := -0.302 * half_width if aspect > 1.05 else 0.0
		_camera.set_frustum(half_width * 2.0 / aspect, Vector2(shift, 0.0), 0.1, 950.0)
		_camera.look_at_from_position(eye, target, Vector3.UP)
		_draw_car(0, parked)
		visible_count = 1
	elif player.has("cityX"):
		progress = 0.0
		var p := _point(player)
		var drift := 0.0 if player.get("reverse",false) else clampf(atan2(player.vx,maxf(3.0,player.v)),-.42,.42)
		var angle: float = p.yaw-drift*.22
		var desired_fov := 59.0+minf(player.v,66.0)*.14
		var desired_distance: float = 7.4+player.v*.023
		var elapsed: float = race_time-_chase.get("time",race_time)
		var position := Vector2(p.x,p.z)
		if _chase.is_empty() or _chase.get("id")!=player.id or elapsed<0.0 or elapsed>.5 or position.distance_to(_chase.get("position",position))>36.0:
			_chase = {"id":player.id,"angle":angle,"fov":desired_fov,"distance":desired_distance,"arm":desired_distance,"time":race_time,"position":position}
			_wheel_phases.clear()
		else:
			_chase.angle = lerp_angle(_chase.angle,angle,1.0-exp(-elapsed*7.8))
			_chase.fov = lerpf(_chase.fov,desired_fov,1.0-exp(-elapsed*4.5))
			_chase.distance = lerpf(_chase.distance,desired_distance,1.0-exp(-elapsed*4.5))
			_chase.time = race_time
			_chase.position = position
		_chase.angle = p.yaw+clampf(wrapf(float(_chase.angle)-p.yaw,-PI,PI),-.42,.42)
		var safe := _city_camera_sweep(position,_chase.angle,_chase.distance)
		if safe < 3.2:
			var behind := _city_camera_sweep(position,p.yaw,_chase.distance)
			if behind > safe:
				_chase.angle = p.yaw
				safe = behind
		_chase.arm = minf(safe,float(_chase.get("arm",_chase.distance))+maxf(0.0,elapsed)*8.0)
		var distance := maxf(.7,_chase.arm)
		var back := Vector2(sin(_chase.angle),cos(_chase.angle))
		var rise := minf(2.25,(_chase.distance-distance)*.38)
		eye = Vector3(p.x+back.x*distance,p.y+2.82+rise,p.z+back.y*distance)+_camera_kick(player,p,race_time,shake)
		var look := 8.4+minf(player.v,65.0)*.065
		target = Vector3(p.x+p.fx*look,p.y+1.05,p.z+p.fz*look)
		_camera.set_perspective(float(_chase.fov)*(1.15 if aspect<1.0 else 1.0),0.1,950.0)
		_camera.look_at_from_position(eye,target,Vector3.UP)
		_effects.begin_frame(race_time,_camera.transform)
		for car: Dictionary in cars:
			if not car.has("cityX"):
				continue
			var gap := position.distance_to(Vector2(car.cityX,car.cityZ))
			if car.id!=player.id and (car.finish != null or gap>320.0):
				continue
			var pose := _draw_car(visible_count,car,race_time)
			if gap<135.0:
				_effects.racer(car,pose,_mounts,_body_pose)
			visible_count+=1
		_effects.submit()
	else:
		progress = player.s
		var p: Dictionary = _sim.point(progress, player.x)
		# Follow the velocity more than the nose to keep counter-steering and
		# slides legible. Damping uses race time, so paused frames remain still.
		var motion_angle := atan2(player.vx,maxf(2.0,player.v))
		var angle := clampf(.62*motion_angle+.38*_body_heading(player),-.36,.36)
		var desired_fov := 57.0 + minf(player.v,60.0)*.11 + (5.0 if player.boost else 0.0)
		var desired_distance: float = 7.65 + player.v*.012
		var elapsed: float = race_time - _chase.get("time",race_time)
		if _chase.is_empty() or _chase.get("id")!=player.id or elapsed<0.0 or elapsed>.5 or absf(progress-_chase.s)>36.0:
			_chase = {"id":player.id,"angle":angle,"fov":desired_fov,"distance":desired_distance,"time":race_time,"s":progress}
			_wheel_phases.clear()
		else:
			_chase.angle = lerpf(_chase.angle,angle,1.0-exp(-elapsed*5.3))
			_chase.fov = lerpf(_chase.fov,desired_fov,1.0-exp(-elapsed*4.5))
			_chase.distance = lerpf(_chase.distance,desired_distance,1.0-exp(-elapsed*4.5))
			_chase.time = race_time
			_chase.s = progress
		var along: float = cos(_chase.angle)*_chase.distance
		var across := clampf(player.x-sin(_chase.angle)*_chase.distance,-_sim.half+.4,_sim.half-.4)-float(player.x)
		eye = Vector3(p.x-p.fx*along-p.fz*across,p.y+3.31-p.slope*along,p.z-p.fz*along+p.fx*across)
		eye += _camera_kick(player,p,race_time,shake)
		var look := 9.0 + minf(player.v,60.0)*.075
		var lane := clampf(player.x*.86+sin(_chase.angle)*look*.32,-_sim.half+1.0,_sim.half-1.0)
		var ahead: Dictionary = _sim.point(progress+look,lane)
		target = Vector3(ahead.x,ahead.y+.94,ahead.z)
		var fov: float = _chase.fov
		_camera.set_perspective(fov * (1.2 if aspect < 1.0 else 1.0), 0.1, 950.0)
		_camera.look_at_from_position(eye, target, Vector3.UP)
		_effects.begin_frame(race_time, _camera.transform)
		for car: Dictionary in cars:
			var gap := wrapf(car.s - progress, -length * 0.5, length * 0.5)
			if car.id != player.id and (car.finish != null or gap < -260.0 or gap > 320.0):
				continue
			var pose := _draw_car(visible_count, car, race_time)
			if gap > -24.0 and gap < 135.0:
				_effects.racer(car, pose, _mounts, _body_pose)
			visible_count += 1
		_effects.submit()
	# Suspend the transient road effects while looking at the parked copy.
	_effects._light.visible = inspection.is_empty()
	_effects._surface.visible = inspection.is_empty()
	for i in range(visible_count, _cars.size()):
		_cars[i].visible = false
	for i in _markers.size():
		var marker := _markers[i]
		marker.visible = not player.is_empty() and _city_sim!=null and course.has("from") and course.has("to")
		if marker.visible:
			var node: Vector2 = _city_sim.nodes[int(course.from if i==0 else course.to)]
			marker.position = Vector3(node.x,0.0,node.y)
			marker.visible = marker.position.distance_to(eye)<470.0
	var forward := (target-eye).normalized()
	var candidates: Variant = _tile_candidates(eye) if _city_world else range(_groups.size())
	var now_visible := {}
	for i: int in candidates:
		var bounds: Array = _bounds[i]
		if (_city_world or not _sim.map.is_empty()) and bounds.size()==4:
			var dx := maxf(0.0,maxf(float(bounds[0])-eye.x,eye.x-float(bounds[2])))
			var dz := maxf(0.0,maxf(float(bounds[1])-eye.z,eye.z-float(bounds[3])))
			var center := Vector2((float(bounds[0])+float(bounds[2]))*.5-eye.x,(float(bounds[1])+float(bounds[3]))*.5-eye.z)
			var radius := Vector2(float(bounds[2])-float(bounds[0]),float(bounds[3])-float(bounds[1])).length()*.5
			var render_range := _detail_range(_level[i],_visible_tiles.has(i)) if _city_world else 350.0
			var dist_sq := dx*dx+dz*dz
			var horizontal := Vector2(forward.x,forward.z)
			var ahead := center.dot(horizontal)
			_groups[i].visible = dist_sq<render_range*render_range and ahead>=-radius-16.0
			if _city_world and _groups[i].visible and not player.is_empty() and inspection.is_empty():
				var right := Vector2(_camera.basis.x.x,_camera.basis.x.z).normalized()
				var depth := ahead/maxf(horizontal.length(),0.001)
				var side := absf(center.dot(right))
				if side-radius > maxf(0.0,depth+radius)*tan(deg_to_rad(_camera.fov)*0.5)*aspect+18.0:
					_groups[i].visible = false
			if _city_world and _groups[i].visible:
				now_visible[i]=true
			if _city_world and _groups[i].visible and not _loaded_tiles.has(i):
				for model: MeshInstance3D in _groups[i].get_children():
					model.mesh = _model_resource(int(model.get_meta("zr_mesh_index")))
				_loaded_tiles[i]=true
			elif _city_world and dist_sq>(render_range+100.0)*(render_range+100.0) and _loaded_tiles.has(i):
				for model: MeshInstance3D in _groups[i].get_children():
					model.mesh=null
					_models[int(model.get_meta("zr_mesh_index"))]=null
				_loaded_tiles.erase(i)
		else:
			var delta := wrapf(_locations[i]-progress,-length*.5,length*.5)
			_groups[i].visible=delta>-290.0 and delta<350.0
	_visible_tiles=now_visible
