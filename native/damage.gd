extends RefCounted
## Per-driver variants from sparse displacements and replacement glass baked
## by the same geometry generators as WebGL. Paint resources stay immutable.

var _stock := {}
var _fields := {}
var _windows := {}
var _anchors: Dictionary
var _panes: Dictionary
var _slots := {}
var _flames := {}
var _make_model: Callable

func setup(meta: Dictionary, make_model: Callable) -> bool:
	_make_model = make_model
	var data := FileAccess.get_file_as_bytes("res://generated/damage.zrb")
	var bytes := data.decompress_dynamic(67108864, FileAccess.COMPRESSION_GZIP)
	if bytes.size() < 4 or bytes.slice(0,4).get_string_from_ascii() != "ZRD2":
		return false
	var cursor := 4
	for id: String in meta.rigModels:
		_fields[id] = []
		_windows[id] = []
		for i in 48:
			if cursor+4>bytes.size():
				return false
			var size := bytes.decode_u32(cursor)
			cursor+=4
			if size<=0 or size%(20 if i<12 else 120) or cursor+size>bytes.size():
				return false
			var stream := bytes.slice(cursor,cursor+size).to_float32_array()
			(_fields[id] if i<12 else _windows[id]).append(stream)
			cursor+=size
	_anchors=meta.modelAnchors
	_panes=meta.modelPanes
	return cursor==bytes.size()

func stock(index: int,data: PackedFloat32Array,exhaust: bool,model := "zr27") -> void:
	if exhaust:
		_flames[model]=data
	else:
		_stock[index]=data


func _limit(v: Vector3, low: float = 0.14) -> Vector3:
	return v.clamp(Vector3(-0.30,-low,-0.57), Vector3(0.30,0.22,0.57))

func _mounts(dents: Array,model: String) -> PackedVector3Array:
	var result := PackedVector3Array()
	for samples: Array in _anchors[model]:
		var d := Vector3.ZERO
		for k in 12:
			if dents[k] == 0:
				continue
			var p: Array = samples[k]
			d += Vector3(p[0],p[1],p[2]) * (dents[k] / 100.0)
		result.append(_limit(d))
	return result

func _point(stream: PackedFloat32Array, at: int) -> Vector3:
	return Vector3(stream[at],stream[at+1],stream[at+2])

func _move(stream: PackedFloat32Array, at: int, d: Vector3) -> void:
	stream[at] += d.x
	stream[at+1] += d.y
	stream[at+2] += d.z

func _body(index: int, car: Dictionary, model: String) -> PackedFloat32Array:
	var data: PackedFloat32Array = _stock[index].duplicate()
	var offset := PackedVector3Array()
	var wear := PackedFloat32Array()
	var touched := PackedByteArray()
	offset.resize(data.size()/10)
	wear.resize(offset.size())
	touched.resize(data.size()/30)
	for k in 12:
		if car.dents[k] == 0:
			continue
		var amount: float = car.dents[k] / 100.0
		var field: PackedFloat32Array = _fields[model][k]
		for i in range(0,field.size(),5):
			var vertex := int(field[i])
			touched[vertex/3] = 1
			offset[vertex] += _point(field,i+1) * amount
			wear[vertex] += field[i+4] * amount
	for i in touched.size():
		if not touched[i]:
			continue
		for v in range(i*3,i*3+3):
			var j := v * 10
			_move(data, j, _limit(offset[v], clampf(data[j+1]-0.06,0.0,0.14)))
			data[j+9] = 32 + roundi(63.0 * clampf(wear[v],0.0,1.0))
		var base := i*30
		var a := _point(data,base)
		var normal := (_point(data,base+10)-a).cross(_point(data,base+20)-a).normalized()
		for j in [base+3,base+13,base+23]:
			data[j] = normal.x
			data[j+1] = normal.y
			data[j+2] = normal.z
	# Each pane is a contiguous, disjoint run of triangles. Remove in reverse
	# order and append the chosen variants without changing the indices below.
	for pane in range(3,-1,-1):
		var stage: int = car.glass[pane]
		if stage == 0:
			continue
		var region: Array = _panes[model][pane]
		var rest := data.slice(int(region.back()+1)*30)
		data.resize(int(region.front())*30)
		data.append_array(rest)
		data.append_array(_windows[model][pane*9+(stage-1)*3+car.origins[pane]])
	return data

func variant(car: Dictionary, index: int) -> Dictionary:
	if not car.has("dents") or (car.dents.max() == 0 and car.glass.max() == 0):
		return {}
	var previous: Dictionary = _slots.get(car.slot,{})
	if previous.get("index") == index and previous.dents == car.dents and previous.glass == car.glass and previous.origins == car.origins:
		return previous
	var model: String = car.get("model","zr27")
	if not _fields.has(model):
		model="zr27"
	var mounts := _mounts(car.dents,model)
	var data := _body(index,car,model)
	var jets: PackedFloat32Array = _flames[model].duplicate()
	for i in range(0,jets.size(),10):
		_move(jets,i,mounts[2 if jets[i] < 0 else 3])
	var result := {
		"index":index,"dents":car.dents.duplicate(),"glass":car.glass.duplicate(),
		"origins":car.origins.duplicate(),"mounts":mounts,
		"body":_make_model.call(data,int(data.size()/10)),
		"flame":_make_model.call(jets,int(jets.size()/10))
	}
	_slots[car.slot] = result
	return result
