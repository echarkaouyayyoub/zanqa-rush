extends Control
## Heading-up local navigator over the original street geometry; overview
## remains true north-up. Rebuild roads only when the cached pose changes.

const SEA := Color("102d40")
const LAND := Color("172837")
const ROAD_COLORS := [Color("507080"), Color("819aa8"), Color("dbc794")]
const MARKERS := [Color("d6ff42"), Color("69e6ef")]
var network: RefCounted
var coast: Array = []
var land: Array = []
var player := Vector2.ZERO
var heading := 0.0
var passed := false
var course := {}
var rivals: Array = []
var overview := false
var _center := Vector2.ZERO
var _scale := 1.0
var _rotation := 0.0
var _size_before := Vector2.ZERO
var _overview_before := false
var _roads_layer := Node2D.new()
var _lines: Array = []


func _ready() -> void:
	clip_contents = true
	_roads_layer.show_behind_parent = true
	add_child(_roads_layer)
	_roads_layer.draw.connect(_draw_roads)
	resized.connect(refresh_camera.bind(true))


func update_map(car: Dictionary, city: Dictionary, cars: Array = []) -> void:
	player = Vector2(car.cityX, car.cityZ)
	heading = car.heading
	course = city
	passed = car.get("cityPassed",city.get("passed",false))
	rivals = cars
	refresh_camera()
	queue_redraw()


func refresh_camera(force := false) -> void:
	if network == null or size.x < 20.0 or size.y < 20.0 or not is_node_ready():
		return
	if not force and _overview_before == overview and _size_before == size and (overview or (player.distance_squared_to(_center) < 4.0 and absf(wrapf(heading-_rotation,-PI,PI))<0.025)):
		return
	_overview_before = overview
	_size_before = size
	var bounds: Rect2 = network.bounds
	_center = bounds.get_center() if overview else player
	_rotation = 0.0 if overview else heading
	_scale = minf((size.x-30.0)/maxf(1.0,bounds.size.x),(size.y-30.0)/maxf(1.0,bounds.size.y)) if overview else minf(size.x,size.y)/410.0
	var ids: Variant = range(network.roads.size()) if overview else network.roads_near(_center,maxf(size.x,size.y)/_scale*0.65)
	_lines = [PackedVector2Array(),PackedVector2Array(),PackedVector2Array()]
	for id: int in ids:
		var road: Dictionary = network.roads[id]
		_lines[road.kind].append(_on_map(road.a))
		_lines[road.kind].append(_on_map(road.b))
	_roads_layer.queue_redraw()
	queue_redraw()


func _on_map(p: Vector2) -> Vector2:
	return size*0.5+(p-_center).rotated(_rotation)*_scale


func _draw_roads() -> void:
	_roads_layer.draw_rect(Rect2(Vector2.ZERO,size),SEA)
	if land.is_empty():
		_roads_layer.draw_rect(Rect2(Vector2.ZERO,size),LAND)
	else:
		for shape: Array in land:
			var poly := PackedVector2Array()
			for xy: Array in shape:
				poly.append(_on_map(Vector2(xy[0],xy[1])))
			if poly.size() >= 3:
				_roads_layer.draw_colored_polygon(poly,LAND)
	for shore: Array in coast:
		var line := PackedVector2Array()
		for xy: Array in shore:
			line.append(_on_map(Vector2(xy[0],xy[1])))
		if line.size() >= 2:
			_roads_layer.draw_polyline(line,Color("578c9f"),1.6,true)
	for i in _lines.size():
		if not _lines[i].is_empty():
			var road_width: float = (0.7+float(i)*0.52) if overview else float([6.6,10.8,14.0][i])*_scale
			_roads_layer.draw_multiline(_lines[i],ROAD_COLORS[i],road_width,not overview)


func _draw() -> void:
	if network == null or course.is_empty():
		return
	var interior := Rect2(Vector2.ZERO,size).grow(-13.0)
	var font := ThemeDB.fallback_font
	for car: Dictionary in rivals:
		if car.get("id","") == "me" or car.get("finish") != null or not car.has("cityX"):
			continue
		var pos := _on_map(Vector2(car.cityX,car.cityZ))
		if interior.has_point(pos):
			draw_circle(pos,4.2,Color("071620"),true,-1,true)
			draw_circle(pos,3.0,Color(car.get("color","ffffff")),true,-1,true)

	for i in 2:
		var node: Vector2 = network.nodes[course.from if i == 0 else course.to]
		var current: bool = (i == 0) == passed
		var pos := _on_map(node)
		if not interior.has_point(pos):
			if not current:
				continue
			# Intersect the bearing ray with the map edge rather than clamping
			# x and y independently. The marker still points toward the goal.
			var here := _on_map(player)
			var d := pos-here
			var tx := (interior.end.x-here.x)/d.x if d.x>0.0001 else ((interior.position.x-here.x)/d.x if d.x<-.0001 else INF)
			var ty := (interior.end.y-here.y)/d.y if d.y>0.0001 else ((interior.position.y-here.y)/d.y if d.y<-.0001 else INF)
			pos = here+d*clampf(minf(tx,ty),0.0,1.0)
			var n := d.normalized()
			draw_line(pos-n*19.0,pos-n*5.0,MARKERS[i],2.0,true)
		draw_circle(pos,12.0 if current else 8.5,Color("071620"),true,-1,true)
		if current:
			draw_arc(pos,11.5,0.0,TAU,32,MARKERS[i],1.3,true)
		draw_circle(pos,9.0 if current else 7.0,MARKERS[i],true,-1,true)
		var label := "A" if i == 0 else "B"
		var width := font.get_string_size(label,HORIZONTAL_ALIGNMENT_LEFT,-1,12).x
		draw_string(font,pos+Vector2(-width*0.5,4),label,HORIZONTAL_ALIGNMENT_LEFT,-1,12,Color("102034"))

	var here := _on_map(player)
	var arrow := PackedVector2Array()
	# Forward in the world is (-sin(yaw), -cos(yaw)).
	draw_circle(here,11.0,Color("071620bd"),true,-1,true)
	for p in [Vector2(0,-10),Vector2(5.6,6.6),Vector2(0,3.9),Vector2(-5.6,6.6)]:
		arrow.append(here+p.rotated(_rotation-heading))
	draw_colored_polygon(arrow,Color.WHITE)
	var scale_m := 1000.0 if overview else 100.0
	var scale_width := scale_m*_scale
	var origin := Vector2(9,size.y-12)
	draw_line(origin,origin+Vector2(scale_width,0),Color("aec5d5"),1.5,true)
	draw_line(origin+Vector2(0,-3),origin+Vector2(0,3),Color("aec5d5"),1.5,true)
	draw_line(origin+Vector2(scale_width,-3),origin+Vector2(scale_width,3),Color("aec5d5"),1.5,true)
	draw_string(font,origin+Vector2(0,-7),"1 km" if overview else "100 m",HORIZONTAL_ALIGNMENT_LEFT,-1,11,Color("aec5d5"))
	var compass := Vector2(size.x-17,17)
	draw_circle(compass,13.0,Color("071620c8"),true,-1,true)
	var north := Vector2(0,-9).rotated(_rotation)
	draw_line(compass,compass+north,Color("e2eff5"),2.0,true)
	draw_line(compass+north,compass+Vector2(-3,-4).rotated(_rotation),Color("e2eff5"),1.5,true)
	draw_line(compass+north,compass+Vector2(3,-4).rotated(_rotation),Color("e2eff5"),1.5,true)
	draw_string(font,compass+Vector2(-3,9),"N",HORIZONTAL_ALIGNMENT_LEFT,-1,9,Color("aec5d5"))
	draw_rect(Rect2(Vector2.ZERO,size),Color("819aa86a"),false,1.0)
