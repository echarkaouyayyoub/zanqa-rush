extends SceneTree
## Exercise the live engine, including audio buses, without an output device.

var failed := false

func _initialize() -> void:
	_run.call_deferred()

func _check(ok: bool, label: String) -> void:
	if not ok:
		push_error(label)
		failed = true

func _run() -> void:
	var initial := AudioServer.bus_count
	var sound := preload("res://sound.gd").new()
	root.add_child(sound)
	await process_frame
	var sim := preload("res://race_sim.gd").new()
	var cars: Array = sim.create([
		{"id":"a", "name":"A", "color":sim.colors[0]},
		{"id":"b", "name":"B", "color":sim.colors[1]}
	]).cars
	var me: Dictionary = cars[0]
	var other: Dictionary = cars[1]
	var voices: Dictionary = sound._voices
	var count := voices.size()
	me.s = sim.length - 2.0
	me.v = 12.0
	me.gas = true
	other.s = 3.0
	other.v = 35.0
	other.drift = true
	other.grind = 1.0
	sound.drive(cars, me, 0.0, sim.length)
	_check(voices.engine.playing and voices.road.playing, "Engine and tarmac")
	_check(voices.rival0.playing and sound._pan.rival0.pan > 0.0, "Panned rival across the seam")
	_check(voices.rival0_tyre.playing and voices.rival0_scrape.playing, "Rival wheels")
	_check(sound._gear_for(53, 0) == 1 and sound._gear_for(49, 1) == 1 and sound._gear_for(41, 1) == 0, "Gear hysteresis")
	me.v = 32.0
	me.s = 800.0
	me.x = -7.55
	me.grind = 0.6
	me.brake = true
	sound.drive(cars, me, 0.1, sim.length)
	_check(voices.kerb.playing and voices.scrape.playing and voices.tyre.playing, "Kerb and braking")
	_check(sound._tunnel.wet > 0.0 and sound._pan.edge.pan < 0.0, "Gallery and left barrier")
	other.s = me.s + 4.0
	me.impact = {"id":1, "at":0.2, "s":802.0, "x":-6.5, "kind":"car", "side":1, "end":1, "power":0.88}
	other.impact = me.impact
	sound.drive([other,me], me, 0.2, sim.length)
	_check(voices.hit.playing and voices.hit.stream == sound._bank.car_glass, "Crash timbre")
	_check(not voices.near_hit.playing and sound._seen.size() == 1, "One shared event")
	voices.hit.stop()
	sound.drive(cars, me, 0.4, sim.length)
	_check(not voices.hit.playing, "Repeated snapshot did not retrigger")
	other.impact = {"id":2, "at":0.5, "s":804.0, "x":7.5, "kind":"wall", "side":1, "end":0, "power":0.47}
	sound.drive(cars, me, 0.5, sim.length)
	_check(voices.near_hit.stream == sound._bank.wall and voices.near_hit.playing, "Nearby rival wall tap")
	sound.mute(true)
	_check(voices.values().all(func(v: AudioStreamPlayer) -> bool: return not v.playing), "Mute")
	other.impact.id = 3
	other.impact.at = 0.7
	sound.drive(cars, me, 0.7, sim.length)
	sound.mute(false)
	sound.drive(cars, me, 0.8, sim.length)
	_check(not voices.near_hit.playing, "Unmute skips silent events")
	sound.set_levels(0.0, 0.4)
	_check(is_zero_approx(AudioServer.get_bus_volume_linear(AudioServer.get_bus_index(sound._engine_bus))), "Motor level")
	_check(is_equal_approx(AudioServer.get_bus_volume_linear(AudioServer.get_bus_index(sound._effects_bus)), 0.4), "Effect level")
	for i in 5:
		sound.reset_race()
		_check(sound._seen.is_empty() and sound._voices.size() == count, "Rematch cleanup")
		sound.drive(cars, me, -2.0, sim.length)
		sound.stop_engine()
	sound.queue_free()
	await create_timer(0.4).timeout
	_check(AudioServer.bus_count == initial, "Cleanup of private mixer buses")
	if not failed:
		print("Sound OK: stereo, gear shifts, road, crashes, mute, replay and cleanup.")
	quit(1 if failed else 0)
