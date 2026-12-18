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
	_require(game.scenery._models.size() == 86, "Missing meshes")
	game._guide()
	game._connect_menu()
	game._home()
	game.show_touch = true
	game._solo()
	var finger := InputEventScreenTouch.new()
	finger.pressed = true
	finger.position = game.pads.gas.get_center()
	game._input(finger)
	_require(game._controls().gas, "Touch did not accelerate")
	for i in 420:
		game._physics_process(1.0/60.0)
	game._process(0.0)
	_require(game.race.cars[0].s > 60.0, "Driver failed to accelerate")
	_require(game.fields.speed.text != "", "HUD missing speed")
	game._pause_menu()
	var t: float = game.race.time
	game._physics_process(1.0/60.0)
	_require(game.race.time == t, "Solo pause failed")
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
	game._home()
	_require(game.race.is_empty() and game.pads.is_empty(), "Session cleanup failed")
	game.queue_free()
	await create_timer(0.4).timeout
	print("Native scene OK: menu, meshes, fonts, touch, first lap, pause, finish and exit.")
	await process_frame
	quit(1 if failed else 0)
