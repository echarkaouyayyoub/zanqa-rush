extends SceneTree
## Exercise the real urban race shell and input controls, without saving
## settings or mutating the player's record file.
func _initialize() -> void:
	_run.call_deferred()


var failed := false
func _require(value: bool, context: String) -> void:
	if not value:
		push_error(context)
		failed = true


func _click(game: Node, title: String) -> bool:
	for node in game.page.get_children():
		if node is Button and node.text == title:
			node.pressed.emit()
			return true
	return false


func _key(game: Node, value: int) -> void:
	var event := InputEventKey.new()
	event.keycode = value
	event.pressed = true
	game._input(event)


func _run() -> void:
	var game := preload("res://main.tscn").instantiate()
	root.add_child(game)
	await process_frame
	_require(game.screen == "home", "Home scene")
	_require(game.city_data.nodes.size()>12000 and game.city_sim.points.size()>12000, "Real El Jadida street network was not loaded")
	_require(game.fields.vehicle.item_count == 3, "Real vehicle selection")
	_require(game.display_font.has_char(90), "Missing display glyph")
	_require(game.text_font.has_char(65), "Missing text glyph")
	_require(game.scenery.get_child_count() > 8, "City scene geometry is missing")
	game._settings()
	_require(game.fields.engine is HSlider and game.fields.effects is HSlider, "Mixer controls")
	_require(game.fields.quality is OptionButton and game.fields.quality.item_count == 3,"Graphics quality controls")
	var saved_quality: String = game.quality
	game.fields.quality.item_selected.emit(2)
	_require(game.quality == "balanced","Quality changes immediately")
	game.quality = saved_quality
	game.scenery.set_quality(saved_quality)
	game.profile.set_value("driver","quality",saved_quality)
	# Avoid saving test-only profile values.
	game._levels_changed = false
	game._close_settings()
	_require(game.screen == "home", "Closed settings to home")
	game._guide()
	_require(game.screen == "guide", "Driving commands")
	game._home()
	game.show_touch = true
	_require(_click(game,"LANCER LA COURSE"), "Single urban race button")
	_require(game.screen == "play", "Urban race signal")
	_require(game.race.cars.size() == 4 and game.race.city.from != game.race.city.to, "Four cars and distinct A/B points")
	var initial_course: Dictionary = game.race.city.duplicate()
	var initial_key: String = game._record_key()
	_require(initial_key.begins_with("city010_") and initial_key.ends_with(game.model), "Record keyed by version, course and vehicle")
	var first: Dictionary = game._updated_record(null,{"cityPassed":true,"split":40.0,"finish":100.0})
	var second: Dictionary = game._updated_record(first,{"cityPassed":true,"split":60.0,"finish":90.0})
	_require(first.outbound==40.0 and first["return"]==60.0 and first.total==100.0, "Initial complete record")
	_require(second.outbound==40.0 and second["return"]==30.0 and second.total==90.0, "Independent leg and total minima")
	_require(second.outbound+second["return"] != second.total,"Do not add independent leg minima")
	_require(game._updated_record(second,{"cityPassed":true,"split":20.0,"finish":null})==second,"DNF cannot update records")
	_require(game._record_legs({"cityPassed":true,"split":INF,"finish":10.0}).is_empty(),"Invalid split rejected")
	# In-memory faster record prevents writing a fixture to the user's profile.
	game.profile.set_value("driver",initial_key,{"outbound":0.01,"return":0.01,"total":0.02})
	var initial := Vector2(game.race.cars[0].cityX,game.race.cars[0].cityZ)
	_require(game.city_sim.on_road(initial), "Player must spawn on a city street")
	var finger := InputEventScreenTouch.new()
	finger.pressed = true
	finger.position = game.pads.gas.get_center()
	game._input(finger)
	_require(game._controls().gas, "Touch did not accelerate")
	var other := InputEventScreenTouch.new()
	other.index = 1
	other.pressed = true
	other.position = game.pads.left.get_center()
	game._input(other)
	_require(game._controls().gas and game._controls().steer < 0, "Two-finger controls")
	var drag := InputEventScreenDrag.new()
	drag.index = finger.index
	drag.position = game.pads.brake.get_center()
	game._input(drag)
	_require(game._controls().brake and not game._controls().gas, "Slide from gas to brake")
	other.pressed = false
	game._input(other)
	game._input(finger)
	_require(game._controls().steer == 0 and game._controls().gas, "Release one finger")
	for i in 235:
		game._physics_process(1.0/60.0)
	game._process(0.0)
	var me: Dictionary = game.race.cars[0]
	_require(initial.distance_to(Vector2(me.cityX,me.cityZ)) > 0.5, "Driver failed to move on the real road")
	_require(game.fields.speed.text != "" and game.fields.rank.text.ends_with("/4"), "HUD speed and rank")
	var map: Control = game.fields.minimap
	_require(not map.overview and map.size.x<300.0, "Local navigator")
	_key(game, KEY_M)
	_require(game.map_open and map.overview and map.size.x>500.0, "Open full network map")
	_key(game, KEY_ESCAPE)
	_require(not game.map_open and game.screen=="play", "Escape closes map first")
	game._notification(Node.NOTIFICATION_APPLICATION_FOCUS_OUT)
	_require(game.fingers.is_empty() and game.screen=="pause", "Focus loss pauses race and releases touch")
	game.audio._notification(Node.NOTIFICATION_APPLICATION_PAUSED)
	for voice in game.audio._voices.values():
		_require(not voice.playing, "Playing in background")
	game.audio._notification(Node.NOTIFICATION_APPLICATION_RESUMED)
	var t: float = game.race.time
	game._physics_process(1.0/60.0)
	_require(game.race.time == t, "Pause freezes city race")
	game._settings()
	game._physics_process(1.0/60.0)
	_require(game.race.time == t and game.fields.shake is HSlider, "Pause during settings")
	game._notification(Node.NOTIFICATION_WM_GO_BACK_REQUEST)
	_require(game.screen == "pause", "Android back preserves race")
	_require(_click(game,"RECOMMENCER LE PARCOURS"), "Restart same route action")
	_require(game.race.city.from==initial_course.from and game.race.city.to==initial_course.to and game.race.time<0.0, "Same A/B pair on reprise")
	_require(game._record_key()==initial_key, "Same course record on restart")
	me = game.race.cars[0]
	var goal: Vector2 = game.city_sim.target(game.race.city,me)
	var b: Vector2 = game.city_sim.nodes[game.race.city.to]
	_require(goal.is_equal_approx(b), "First objective is B")
	# The physics suite tests full autonomous and manual traversal. Here place
	# a stationary driver on each real checkpoint to exercise HUD/results.
	game.race.time = 1.0
	me.cityX = b.x
	me.cityZ = b.y
	me.v = 0.0
	me.worldVX = 0.0
	me.worldVZ = 0.0
	game._physics_process(1.0/60.0)
	game._process(0.0)
	_require(me.get("cityPassed",false) and me.finish==null and game.screen=="play", "B validates but does not finish")
	_require(game.fields.leg.text.begins_with("RETOUR A"), "Return-leg HUD")
	var a: Vector2 = game.city_sim.nodes[game.race.city.from]
	_require(game.city_sim.target(game.race.city,me).is_equal_approx(a), "Active marker switches to A")
	_require(game.fields.hint.text.begins_with("B VALIDÉ") and game.fields.hint.text.contains("ALLER"), "B split displayed")
	me.cityX = a.x
	me.cityZ = a.y
	game._physics_process(1.0/60.0)
	game._process(0.0)
	_require(me.finish!=null and game.screen=="finish" and game.fields.rows.size()==4, "Complete A-B-A displays result table")
	_require(game.fields.outbound_time.text.begins_with("ALLER") and game.fields.return_time.text.begins_with("RETOUR"),"Completed leg timings displayed")
	_require(_click(game,"REVANCHE"), "Replay same course")
	_require(game.screen=="play" and game.race.city.from==initial_course.from and game.race.city.to==initial_course.to, "Replay retained points")
	game._pause_menu()
	_require(_click(game,"NOUVEAUX POINTS"), "New random course")
	_require(game.screen=="play" and game.race.city.from!=game.race.city.to, "New connected route")
	game._home()
	_require(game.race.is_empty() and game.pads.is_empty(), "Session cleanup failed")
	game.queue_free()
	await create_timer(0.4).timeout
	if not failed:
		print("Native urban scene OK: single mode, map, HUD, touch, A-B-A, result, rematch, pause and exit.")
	await process_frame
	quit(1 if failed else 0)
