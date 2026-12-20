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
	# Offline recording is shared with the web build and loops without clicks.
	var bed: AudioStreamWAV = sound._bank.acoustic
	_check(bed.mix_rate == 11025 and bed.loop_end == 9307 and bed.loop_mode == AudioStreamWAV.LOOP_FORWARD, "Offline CC0 texture metadata")
	_check(bed.data.decode_s16(0) == bed.data.decode_s16(bed.data.size()-2), "Mechanical texture seamless")
	for profile in ["golf","m3","mustang"]:
		var cylinders: int = sound.PROFILES[profile].pulses.size()
		_check(cylinders == (4 if profile == "golf" else 6 if profile == "m3" else 8), "Model-specific firing cadence")
		var engine: AudioStreamWAV = sound._bank[profile+"_engine"]
		var induction: AudioStreamWAV = sound._bank[profile+"_intake"]
		_check(engine.loop_end==4410 and engine.data != induction.data, "Separate exhaust and intake waves")
		# Periodic intake has a strong second firing harmonic, eight,
		# twelve or sixteen orders of the four-stroke cycle.
		var energy: Array[float] = [0.0,0.0]
		for i in 2:
			var harmonic := cylinders*2+i
			var re := 0.0
			var im := 0.0
			for j in induction.loop_end:
				var value := float(induction.data.decode_s16(j*2))/32768.0
				var theta := TAU*5.0*harmonic*j/induction.loop_end
				re += value*cos(theta)
				im += value*sin(theta)
			energy[i] = sqrt(re*re+im*im)
		_check(energy[0]>5.0*energy[1], "Intake firing order measured from sample bank")

	sound.reset_race()
	me.merge({"model":"golf","v":47.0/3.6,"gas":true,"brake":false,"grind":0.0,"drift":false,"vx":0.0,"roadShoulder":0.0},true)
	sound.drive(cars,me,0.0,sim.length,false)
	_check(voices.engine.stream == sound._bank.golf_engine and voices.intake.stream == sound._bank.golf_intake and voices.acoustic.playing, "Golf voice and recording layer")
	_check(voices.ambience.playing and not voices.gravel.playing, "Quiet city, tarmac not gravel")
	var before: float = sound._motors.engine.rpm
	me.v = 50.0/3.6
	sound._motor("engine",me,50.0,1.0,1.0,0.016,true)
	var after: float = sound._motors.engine.rpm
	_check(sound._motors.engine.gear == 1 and after < before and after > before*.65, "Shift RPM continuous")
	me.v=48.0/3.6
	for i in 19:
		sound._motor("engine",me,48.0,1.0,1.0,.016,true)
	_check(sound._motors.engine.gear == 1 and sound._motors.engine.rpm < before*.70, "Shift settling and hysteresis")
	_check(voices.engine.stream == sound._bank.golf_engine, "No stream reload on shift")
	me.v = 15.0
	me.vx = 8.0
	me.roadShoulder=.75
	sound.drive(cars,me,.4,sim.length,false)
	_check(voices.gravel.playing and voices.tyre.playing and sound._slip(me)>.7, "City shoulder and lateral slip")
	me.vx=0.0
	_check(is_zero_approx(sound._slip(me)), "Slip ceases at restored lateral grip")
	me.model="m3"
	sound.drive(cars,me,.5,sim.length,false)
	_check(voices.engine.stream==sound._bank.m3_engine, "Six-cylinder stream")
	me.model="mustang"
	sound.drive(cars,me,.6,sim.length,false)
	_check(voices.engine.stream==sound._bank.mustang_engine, "Eight-cylinder stream")
	me.reverse=true
	me.v=4.0
	for i in 4:
		sound._motor("engine",me,14.4,1,1,.15,true)
	_check(sound._motors.engine.gear==0 and sound._motors.engine.rpm<3900.0, "Reverse gear and bounded RPM")
	# Each road class has a distinct, bounded roll/acoustic mix; no PCM
	# switching at a material boundary. Physics roughness changes it smoothly.
	var signatures := {}
	for surface in ["asphalt","paving","gravel","dirt","sand","concrete"]:
		var mat := sound._surface_mix({"roadSurface":surface},0.0,72.0)
		signatures[surface] = mat
		_check(mat.base>0.0 and mat.pitch>0.0 and mat.texture>0.0 and mat.squeal>0.0, "Bounded acoustic surface "+surface)
	_check(signatures.paving.texture>signatures.asphalt.texture*3 and signatures.gravel.particles>signatures.dirt.particles, "Surface-specific chatter and particles")
	_check(signatures.asphalt.squeal>signatures.gravel.squeal and signatures.concrete.pitch>signatures.asphalt.pitch, "Surface-specific slip and pitch")
	_check(sound._surface_mix({"roadSurface":"unknown"},0.0,72.0)==signatures.asphalt, "Unknown surface fallback")
	_check(sound._surface_mix({"roadSurface":"asphalt","roadRoughness":.95},0.0,72.0).texture>signatures.asphalt.texture, "Roughness alters contact tone")
	_check(sound._surface_mix({"roadSurface":"paving"},0.0,0.0).base==0.0, "No rolling at rest")
	var tread: AudioStreamWAV = sound._bank.tread
	_check(tread.loop_mode==AudioStreamWAV.LOOP_FORWARD and tread.stereo and tread.loop_end>0, "Continuous tread loop")
	sound.reset_race()
	me.merge({"cityX":0.0,"cityZ":0.0,"heading":0.0,"worldVX":0.0,"worldVZ":0.0,"v":20.0,"roadSurface":"paving","roadShoulder":0.0},true)
	other.merge({"cityX":9.0,"cityZ":-1.0,"worldVX":-20.0,"worldVZ":0.0,"v":20.0,"roadSurface":"gravel"},true)
	sound.drive(cars,me,0.0,sim.length,false)
	_check(voices.tread.playing and voices.rival0_road.playing and voices.rival0_rush.playing, "Rolling local and spatial crossing rival")
	var close_pitch := sound._doppler(sound._offset(other,me,sim.length),other,me)
	other.cityX=-9.0
	var away_pitch := sound._doppler(sound._offset(other,me,sim.length),other,me)
	_check(close_pitch>1.0 and away_pitch<1.0, "Perpendicular city crossing signed Doppler")
	me.roadSurface="gravel"
	sound.drive(cars,me,.1,sim.length,false)
	_check(voices.tread.stream==tread and voices.tread.playing and voices.gravel.playing, "Continuous stream through material changes")
	sound.stop_engine()
	_check(not voices.tread.playing and not voices.rival0_road.playing, "Retire road layers")
	_check(sound._motors.is_empty() and not voices.acoustic.playing and not voices.gravel.playing and not voices.ambience.playing, "Retire added layers")
	sound.queue_free()
	await create_timer(0.4).timeout
	_check(AudioServer.bus_count == initial, "Cleanup of private mixer buses")
	if not failed:
		print("Sound OK: model firing order, CC0 loop, smooth RPM, six surfaces, tread, radial Doppler, ambience, stereo, impacts, replay and cleanup.")
	quit(1 if failed else 0)
