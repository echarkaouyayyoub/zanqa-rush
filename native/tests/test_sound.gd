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
	me.impact = {"id":1, "at":0.2, "s":802.0, "x":-6.5, "kind":"car", "side":-1, "end":1,
		"power":0.88, "pane":0, "zone":0, "fracture":3}
	other.impact = me.impact.merged({"side":1, "end":-1, "pane":1, "zone":5}, true)
	sound.drive([other,me], me, 0.2, sim.length)
	_check(voices.hit.playing and voices.hit.stream == sound._bank.car_heavy, "Heavy metal")
	_check(not voices.near_hit.playing and sound._seen.size() == 1, "One shared body impact")
	_check(voices.glass0.playing and voices.glass0.stream == sound._bank.laminate, "Retained windshield")
	_check(voices.glass1.playing and voices.glass1.stream == sound._bank.shower, "Loose rear glass")
	_check(sound._pan.glass0.pan < 0.0 and sound._pan.glass1.pan > 0.0, "Independent pane positioning")
	_check(voices.glass0.volume_linear > voices.glass1.volume_linear, "Rival attenuation")
	_check(sound._bank.laminate.get_length() < 0.4 and sound._bank.shower.get_length() > 0.6,
		"Only the shower has a long tail")
	voices.hit.stop()
	voices.glass0.stop()
	voices.glass1.stop()
	sound.drive(cars, me, 0.4, sim.length)
	_check(not voices.hit.playing and not voices.glass0.playing and not voices.glass1.playing,
		"Repeated snapshot did not retrigger metal or glass")
	other.impact = {"id":2, "at":0.5, "s":804.0, "x":7.5, "kind":"wall", "side":1, "end":0, "power":0.47}
	sound.drive(cars, me, 0.5, sim.length)
	_check(voices.near_hit.stream == sound._bank.wall and voices.near_hit.playing, "Nearby rival wall tap")
	sound.mute(true)
	_check(voices.values().all(func(v: AudioStreamPlayer) -> bool: return not v.playing), "Mute")
	other.impact.id = 3
	other.impact.at = 0.7
	other.impact.pane = 3
	other.impact.fracture = 3
	sound.drive(cars, me, 0.7, sim.length)
	sound.mute(false)
	sound.drive(cars, me, 0.8, sim.length)
	_check(not voices.near_hit.playing and not voices.glass1.playing, "Unmute skips silent events")
	me.impact = me.impact.merged({"id":4, "at":0.9, "pane":-1, "fracture":0}, true)
	sound.drive(cars, me, 0.9, sim.length)
	_check(voices.hit.playing and voices.hit.stream == sound._bank.car_heavy and not voices.glass0.playing,
		"Hard hit on already broken pane still plays metal")
	other.impact = me.impact.merged({"end":-1, "zone":5, "pane":1, "fracture":3}, true)
	sound.drive(cars, me, 0.95, sim.length)
	_check(not voices.near_hit.playing and voices.glass1.playing, "Rival-only fracture in a later packet")
	me.impact = {"id":5, "at":1.1, "s":800.0, "x":-8.6, "kind":"wall", "side":-1, "end":0,
		"power":0.6, "pane":2, "zone":7, "fracture":1}
	sound.drive(cars, me, 1.1, sim.length)
	_check(voices.glass0.stream == sound._bank.crack and sound._pan.glass0.pan < -0.6, "Left window snap")
	me.impact = me.impact.merged({"id":6, "at":1.2, "power":0.7, "fracture":2}, true)
	sound.drive(cars, me, 1.2, sim.length)
	_check(voices.glass0.stream == sound._bank.web, "Spreading crack during metal cooldown")
	me.impact = me.impact.merged({"id":7, "at":1.4, "side":1, "zone":10, "pane":3, "fracture":3}, true)
	sound.drive(cars, me, 1.4, sim.length)
	_check(voices.glass0.stream == sound._bank.shower and sound._pan.glass0.pan > 0.6, "Right window shower")
	sound._notification(Node.NOTIFICATION_APPLICATION_FOCUS_OUT)
	me.impact = me.impact.merged({"id":8, "at":1.5}, true)
	sound.drive(cars, me, 1.5, sim.length)
	sound._notification(Node.NOTIFICATION_APPLICATION_FOCUS_IN)
	sound.drive(cars, me, 1.6, sim.length)
	_check(not voices.glass0.playing and not voices.glass1.playing, "Focus stops and consumes fractures")
	sound.set_levels(1.0, 0.0)
	me.impact = me.impact.merged({"id":9, "at":1.7}, true)
	sound.drive(cars, me, 1.7, sim.length)
	sound.set_levels(0.0, 0.4)
	sound.drive(cars, me, 1.8, sim.length)
	_check(not voices.glass0.playing and not voices.hit.playing, "Disabled effects skip impacts")
	_check(is_zero_approx(AudioServer.get_bus_volume_linear(AudioServer.get_bus_index(sound._engine_bus))), "Motor level")
	_check(is_equal_approx(AudioServer.get_bus_volume_linear(AudioServer.get_bus_index(sound._effects_bus)), 0.4), "Effect level")
	for i in 5:
		sound.reset_race()
		_check(sound._seen.is_empty() and sound._voices.size() == count, "Rematch cleanup")
		sound.drive(cars, me, -2.0, sim.length)
		sound.drive(cars, me, 1.7, sim.length)
		_check(voices.glass0.playing, "Rematch reuses impact ids")
		sound.stop_engine()
		_check(not voices.glass0.playing, "Glass stops with the race")
	# City panning, attenuation and Doppler are world-relative, never wrapped
	# around the obsolete circuit or tied to a local lane coordinate.
	sound.reset_race()
	sound.set_levels(1.0,1.0)
	me.merge({"cityX":0.0,"cityZ":0.0,"heading":0.0,"worldVX":0.0,"worldVZ":-20.0,"v":20.0,"impact":null},true)
	other.merge({"cityX":10.0,"cityZ":-12.0,"worldVX":0.0,"worldVZ":0.0,"impact":null},true)
	var world_offset := sound._offset(other,me,sim.length)
	_check(world_offset.is_equal_approx(Vector2(10,12)), "City listener right and forward")
	_check(sound._doppler(world_offset,other,me)>1.0, "City closing speed raises pitch")
	me.heading = PI/2
	_check(sound._offset(other,me,sim.length).is_equal_approx(Vector2(12,-10)), "City panning respects driver's heading")
	sound.drive(cars,me,0.0,sim.length,false)
	_check(voices.rival0.playing and sound._pan.rival0.pan>0.0 and not voices.kerb.playing and is_zero_approx(sound._tunnel.wet), "Only physical city sounds in the mix")
	sound.reset_race()
	other.cityX = 180.0
	sound.drive(cars,me,0.0,sim.length,false)
	_check(not voices.rival0.playing, "Far city rival is inaudible independent of track coordinates")
	sound.queue_free()
	await create_timer(0.4).timeout
	_check(AudioServer.bus_count == initial, "Cleanup of private mixer buses")
	if not failed:
		print("Sound OK: stereo, gear shifts, road, crashes, mute, replay and cleanup.")
	quit(1 if failed else 0)
