extends SceneTree
## Exercise the actual game scene without manipulating the player's saved records.
func _initialize() -> void:
	_run.call_deferred()

var failed := false
func _require(value: bool, context: String) -> void:
	if not value:
		push_error(context)
		failed = true

func _run() -> void:
	var game := preload("res://main.tscn").instantiate()
	root.add_child(game)
	await process_frame
	_require(game.screen == "home", "Home scene")
	_require(game.display_font.has_char(90), "Missing display glyph")
	_require(game.text_font.has_char(65), "Missing text glyph")
	_require(game.scenery._models.size() == 86, "Missing Corniche meshes")
	game._settings()
	_require(game.fields.engine is HSlider and game.fields.effects is HSlider, "Mixer controls")
	game._close_settings()
	_require(game.screen == "home", "Closed settings to home")
	game._guide()
	game._connect_menu()
	game._home()
	game.show_touch = true
	for button in game.page.get_children():
		if button is Button and button.text == "COURSE RAPIDE":
			button.pressed.emit()
			break
	_require(game.screen == "play", "Quick race signal")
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
	for i in 420:
		game._physics_process(1.0/60.0)
	game._process(0.0)
	_require(game.race.cars[0].s > 60.0, "Driver failed to accelerate")
	_require(game.fields.speed.text != "", "HUD missing speed")
	game._notification(Node.NOTIFICATION_APPLICATION_FOCUS_OUT)
	_require(game.fingers.is_empty(), "Focus loss left a touch stuck")
	game.audio._notification(Node.NOTIFICATION_APPLICATION_PAUSED)
	for voice in game.audio._voices.values():
		_require(not voice.playing, "Playing in background")
	game.audio._notification(Node.NOTIFICATION_APPLICATION_RESUMED)
	var t: float = game.race.time
	game._physics_process(1.0/60.0)
	_require(game.race.time == t, "Solo pause failed")
	game._settings()
	game._physics_process(1.0/60.0)
	_require(game.race.time == t and game.fields.shake is HSlider, "Pause during settings")
	game._notification(Node.NOTIFICATION_WM_GO_BACK_REQUEST)
	_require(game.screen == "pause", "Android back must preserve the race")
	game._inspect()
	game._process(0.016)
	_require(game.screen == "inspect" and game.fields.driver_name.text == "Toi", "Inspect the local driver")
	game._select_driver(1)
	game._physics_process(1.0/60.0)
	game._process(0.016)
	_require(game.race.time == t and game.fields.driver_name.text == "Inès", "Inspect competitor while paused")
	game._notification(Node.NOTIFICATION_WM_GO_BACK_REQUEST)
	_require(game.screen == "pause", "Android back from inspection")
	game._hud()
	for p in game.race.cars:
		p.bot = true
	# Test all the scenery and the results screen, with a sentinel record.
	game.profile.set_value("driver", "best", 0.01)
	for i in 9000:
		game._physics_process(1.0/60.0)
		if i % 10 == 0:
			game._process(0.0)
		if game.screen == "finish":
			break
	_require(game.screen == "finish", "Race failed to finish")
	for i in 9000:
		if game.race.phase == "finished":
			break
		game._physics_process(1.0/60.0)
	_require(game.race.phase == "finished", "AI stalled on podium")
	game._inspect()
	game._process(0.016)
	game._close_inspection()
	_require(game.screen == "finish", "Inspection returns to podium")
	game._home()
	_require(game.race.is_empty() and game.pads.is_empty(), "Session cleanup failed")
	_city_simulation(game.sim)
	if game.city_sim.points.size() > 1:
		for button in game.page.get_children():
			if button is Button and button.text == "EL JADIDA  /  VILLE":
				button.pressed.emit()
				break
		_require(game.screen == "play" and game.race.has("city"), "City mode button")
		if game.race.has("city"):
			game._process(0.0)
			_require(game.scenery._city.visible and not game.scenery._coast.visible, "City scenery")
			_require(game.fields.rank.text == "B", "Initial checkpoint")
			game._toggle_city_map()
			game._process(0.0)
			_require(game.fields.city_map.overview, "Full city map")
			game._home()
			game._process(0.0)
			_require(game.scenery._coast.visible and not game.scenery._city.visible, "Return from city mode")
	game.queue_free()
	await create_timer(0.4).timeout
	print("Native scene OK: menu, meshes, fonts, touch, first lap, pause, finish and exit.")
	await process_frame
	quit(1 if failed else 0)


func _city_simulation(sim: RefCounted) -> void:
	var city := preload("res://city_sim.gd").new()
	city.setup({"nodes":[[0,0],[0,-430],[120,-430],[500,500],[500,650]],
		"edges":[[0,1,3.0,1],[1,2,1.9,0],[3,4,5.0,2]]})
	var race := city.create(sim, sim.colors[0], func() -> float: return 0.0)
	var car: Dictionary = race.cars[0]
	_require(race.city.from == 0 and race.city.to == 1, "Connected checkpoints")
	_require(city.on_road(Vector2(30,-430)) and not city.on_road(Vector2(30,-427)), "Narrow street width")
	city.step(race, {"gas":true}, 1.0/60.0)
	_require(car.cityZ == 0.0 and car.finish == null, "City countdown")
	for i in 2000:
		if race.city.passed:
			break
		city.step(race, {"gas":true}, 1.0/60.0)
	_require(race.city.passed and car.finish == null, "City pass before finish")
	for i in 5000:
		if race.phase == "finished":
			break
		city.step(race, {"brake":true}, 1.0/60.0)
	_require(race.phase == "finished" and absf(car.cityZ) <= 8.0, "City return to start")
