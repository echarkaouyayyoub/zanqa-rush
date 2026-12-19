extends Control

const INK := Color("101d2b")
const ROAD_COLORS := [Color("697d92"), Color("9aaebf"), Color("e5d4ab")]
const MARKERS := [Color("dcff31"), Color("50ffe0")]
var network: RefCounted
var player := Vector2.ZERO
var heading := 0.0
var course := {}
var overview := false
var _full_lines: Array = []


func update_map(car: Dictionary, city: Dictionary) -> void:
	player = Vector2(car.cityX, car.cityZ)
	heading = car.heading
	course = city
	queue_redraw()


func _lines(ids: Variant, center: Vector2, scale: float) -> Array:
	var lines := [PackedVector2Array(), PackedVector2Array(), PackedVector2Array()]
	for id: int in ids:
		var road: Dictionary = network.roads[id]
		lines[road.kind].append(size*0.5 + (road.a-center)*scale)
		lines[road.kind].append(size*0.5 + (road.b-center)*scale)
	return lines


func _draw() -> void:
	if network == null or course.is_empty():
		return
	draw_rect(Rect2(Vector2.ZERO,size), INK)
	var bounds: Rect2 = network.bounds
	var center := bounds.get_center() if overview else player
	var scale := (minf(size.x,size.y)-30.0)/maxf(bounds.size.x,bounds.size.y) if overview else size.x/470.0
	var lines: Array
	if overview:
		if _full_lines.is_empty():
			_full_lines = _lines(range(network.roads.size()), center, scale)
		lines = _full_lines
	else:
		lines = _lines(network.roads_near(center, 275.0), center, scale)
	for i in lines.size():
		if not lines[i].is_empty():
			draw_multiline(lines[i], ROAD_COLORS[i], (1.0 if overview else 1.25)+float(i)*0.45, true)
	var font := ThemeDB.fallback_font
	for i in 2:
		var node: Vector2 = network.nodes[course.from if i == 0 else course.to]
		var current: bool = (i == 0) == course.passed
		var p := size*0.5 + (node-center)*scale
		if not current and not Rect2(Vector2.ZERO,size).grow(-10.0).has_point(p):
			continue
		p = p.clamp(Vector2(11,11),size-Vector2(11,11))
		draw_circle(p, 10.0 if current else 7.0, MARKERS[i], true, -1.0, true)
		var label := "A" if i == 0 else "B"
		var width := font.get_string_size(label,HORIZONTAL_ALIGNMENT_LEFT,-1,12).x
		draw_string(font,p+Vector2(-width*0.5,4),label,HORIZONTAL_ALIGNMENT_LEFT,-1,12,INK)
	var here := size*0.5 + (player-center)*scale
	var arrow := PackedVector2Array()
	for p in [Vector2(0,-9), Vector2(5,6), Vector2(0,3), Vector2(-5,6)]:
		arrow.append(here+p.rotated(-heading))
	draw_colored_polygon(arrow,Color.WHITE)
