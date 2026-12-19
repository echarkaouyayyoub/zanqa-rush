extends Control
## Local route and neighboring real streets; no network imagery.
var _sim: Object
var _path := PackedVector2Array()
var _roads: Array[PackedVector2Array] = []
var _cars: Array = []
var _me := {}
var _mid := Vector2.ZERO
var _scale := 1.0


func setup(sim: Object) -> void:
	_sim = sim
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	var raw := PackedVector2Array()
	for i in 601:
		var p: PackedFloat64Array = sim.center(sim.length * i / 600.0)
		raw.append(Vector2(p[0],p[2]))
	var bounds := Rect2(raw[0],Vector2.ZERO)
	for p: Vector2 in raw:
		bounds = bounds.expand(p)
	bounds = bounds.grow(95.0)
	_mid = bounds.get_center()
	_scale = 156.0 / maxf(bounds.size.x,bounds.size.y)
	for p: Vector2 in raw:
		_path.append(_at(p))
	for road: Dictionary in sim.map.roads:
		var line := PackedVector2Array()
		var near := false
		for pt: Array in road.points:
			var p := Vector2(float(pt[0]),float(pt[1]))
			if bounds.has_point(p):
				near = true
			line.append(_at(p))
		if near and line.size()>1:
			_roads.append(line)
	clip_contents = true


func _at(p: Vector2) -> Vector2:
	return Vector2(90,90)+(p-_mid)*_scale


func update_cars(cars: Array, me: Dictionary) -> void:
	_cars = cars
	_me = me
	queue_redraw()


func _draw() -> void:
	if _path.is_empty():
		return
	draw_rect(Rect2(0,0,180,180),Color("071627c9"))
	for line: PackedVector2Array in _roads:
		draw_polyline(line,Color("6f869660"),1.0,true)
	draw_polyline(_path,Color("071020"),6.0,true)
	draw_polyline(_path,Color("e0e6f1"),2.0,true)
	for c: Dictionary in _cars:
		if c.id == _me.get("id"): continue
		var p: PackedFloat64Array = _sim.center(c.s)
		draw_circle(_at(Vector2(p[0],p[2])),3.2,Color(c.color),true,-1.0,true)
	if not _me.is_empty():
		var p: PackedFloat64Array = _sim.center(_me.s)
		draw_circle(_at(Vector2(p[0],p[2])),5.0,Color.WHITE,true,-1.0,true)
		draw_circle(_at(Vector2(p[0],p[2])),3.5,Color(_me.color),true,-1.0,true)
