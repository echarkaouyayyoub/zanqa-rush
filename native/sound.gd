extends Node
## Original PCM bank, synthesized once. Godot's mixer handles resampling, stereo
## position and reflections. Nothing here advances an oscillator on a game tick.

const RATE := 22050
const GEARS := [52.0, 88.0, 126.0, 168.0, 210.0, 260.0] # km/h
const SHIFT_TIME := 0.115
const RIVALS := 3
const GLASS := ["", "crack", "web", "laminate", "shower"]
const NOTES := [329.63, 493.88, 523.25, 659.26, 830.61, 987.77, 1318.51]
const CUES := {"click": 0.14, "count": 0.27, "go": 0.29, "boost": 0.36, "finish": 0.31}
const LOOP_FADE := 192 # overlap in samples, not a fade to silence

var _voices := {}
var _bank := {}
var _buses: Array[StringName] = []
var _pan := {}
var _tunnel := AudioEffectReverb.new()
var _engine_bus: StringName
var _effects_bus: StringName
var _engine_level := 1.0
var _effects_level := 1.0
var _muted := false
var _paused := false
var _unfocused := false
var _running := false
var _gas := false
var _gear := 0
var _rival_gears := [0, 0, 0]
var _cut := 0.0
var _blip := 0.0
var _duck := 0.0
var _blend := 0.0
var _last_time := -INF
var _seen := {}
var _next_hit := [-INF, -INF]


# Each instance owns its submix. Master and any recording effects are untouched.
func _bus(label: String, send: StringName, spatial := false) -> StringName:
	var key := StringName("ZR%s/%s" % [get_instance_id(), label])
	var index := AudioServer.bus_count
	AudioServer.add_bus()
	AudioServer.set_bus_name(index, key)
	AudioServer.set_bus_send(index, send)
	_buses.append(key)
	if spatial:
		_pan[label] = AudioEffectPanner.new()
		AudioServer.add_bus_effect(index, _pan[label])
	return key


func _player(key: String, bus: StringName, source := "") -> void:
	var player := AudioStreamPlayer.new()
	player.stream = _bank[source if source != "" else key]
	player.volume_db = -80.0
	player.bus = bus
	add_child(player)
	_voices[key] = player


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	var output := _bus("race", &"Master")
	_tunnel.predelay_msec = 34.0
	_tunnel.room_size = 0.68
	_tunnel.damping = 0.46
	_tunnel.hipass = 0.22
	_tunnel.dry = 1.0
	_tunnel.wet = 0.0
	var limiter := AudioEffectHardLimiter.new()
	limiter.ceiling_db = -1.5
	limiter.release = 0.12
	AudioServer.add_bus_effect(AudioServer.get_bus_index(output), _tunnel)
	AudioServer.add_bus_effect(AudioServer.get_bus_index(output), limiter)
	_engine_bus = _bus("motors", output)
	_effects_bus = _bus("effects", output)
	set_levels(_engine_level, _effects_level)

	for key: String in ["engine", "intake", "wind", "road", "tyre", "kerb", "scrape", "turbo"]:
		_bank[key] = _synthesize(key, 1.0, true)
	var durations := {"click": 0.08, "count": 0.30, "go": 0.50, "boost": 0.74, "finish": 1.28, "shift": 0.18}
	for key: String in durations:
		_bank[key] = _synthesize(key, durations[key])
	for wall in [false, true]:
		for severe in [false, true]:
			_bank[_crash_key(wall, severe)] = _crash(wall, severe)
	_bank.crack = _glass(1, 0.12)
	_bank.web = _glass(5, 0.21)
	_bank.laminate = _glass(13, 0.35)
	_bank.shower = _glass(42, 0.79, true)

	for key: String in ["engine", "intake", "shift"]:
		_player(key, _engine_bus)
	for key: String in ["wind", "road", "tyre", "turbo"] + CUES.keys():
		_player(key, _effects_bus)
	var side := _bus("edge", _effects_bus, true)
	_player("kerb", side)
	_player("scrape", side)
	for key: String in ["hit", "near_hit"]:
		_player(key, _bus(key, _effects_bus, true), "car")
	for slot in RIVALS + 1:
		var key := "glass%d" % slot
		_player(key, _bus(key, _effects_bus, true), "crack")
	for i in RIVALS:
		var key := "rival%d" % i
		_player(key, _bus(key, _engine_bus, true), "engine")
		var wheels := _bus(key + "_fx", _effects_bus, true)
		_player(key + "_tyre", wheels, "tyre")
		_player(key + "_scrape", wheels, "scrape")


func _exit_tree() -> void:
	_buses.reverse()
	for bus in _buses:
		var index := AudioServer.get_bus_index(bus)
		if index > 0:
			AudioServer.remove_bus(index)
	_buses.clear()


func _wav(samples: PackedFloat32Array, loop := false, wide := false) -> AudioStreamWAV:
	var frames := samples.size()
	if loop:
		frames -= LOOP_FADE
		for i in LOOP_FADE:
			samples[i] = lerpf(samples[frames + i], samples[i], smoothstep(0.0, LOOP_FADE, i))
	var peak := 0.0001
	for sample: float in samples:
		peak = maxf(peak, absf(sample))
	var gain := 30500.0 / peak
	var pcm := PackedByteArray()
	var stride := 4 if wide else 2
	pcm.resize(frames * stride)
	for i in frames:
		pcm.encode_s16(i * stride, int(gain * samples[i]))
		if wide:
			# Decorrelate the two sides of broadband wind and rolling noise.
			pcm.encode_s16(i * stride + 2, int(gain * samples[(i + 7919) % frames]))
	var wav := AudioStreamWAV.new()
	wav.mix_rate = RATE
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.stereo = wide
	wav.data = pcm
	if loop:
		wav.loop_mode = AudioStreamWAV.LOOP_FORWARD
		wav.loop_end = frames
	return wav


func _synthesize(key: String, duration: float, loop := false) -> AudioStreamWAV:
	var samples := PackedFloat32Array()
	samples.resize(int(RATE * duration) + (LOOP_FADE if loop else 0))
	var random := RandomNumberGenerator.new()
	random.seed = key.hash()
	var bass := 0.0
	var mid := 0.0
	var air := 0.0
	for i in samples.size():
		var t := float(i) / RATE
		var noise := random.randf_range(-1.0, 1.0)
		bass = lerpf(bass, noise, 0.031)
		mid = lerpf(mid, noise, 0.21)
		air = lerpf(air, noise, 0.62)
		var sample := 0.0
		match key:
			"engine", "intake":
				# Firing order at 3000 rpm. Half and quarter orders give each of
				# the four pressure pulses a slightly different shape and weight.
				var p := TAU * 100.0 * t + 0.12 * sin(TAU * 7.0 * t) + 0.06 * sin(TAU * 13.0 * t)
				var pulse := 0.9 + 0.18 * sin(p * 0.5) + 0.12 * cos(p * 0.25)
				if key == "engine":
					sample = sin(p) + 0.52 * sin(2.0 * p - 0.8) + 0.29 * sin(3.0 * p + 0.5)
					sample += 0.26 * sin(0.5 * p) + 0.18 * sin(1.5 * p) + 0.18 * sin(5.0 * p)
					sample = tanh(sample * pulse + 0.55 * bass)
				else:
					sample = 0.36 * sin(4.0 * p) + 0.24 * sin(6.0 * p) + 0.19 * sin(9.0 * p)
					sample += 0.16 * sin(7.5 * p + 0.6) + 0.8 * (mid - bass)
					sample *= pulse * (0.76 + 0.35 * cos(p))
			"road":
				sample = 1.9 * bass + 0.38 * mid + 0.12 * air
				sample *= 0.93 + 0.13 * sin(TAU * 13.0 * t) + 0.08 * sin(TAU * 37.0 * t)
			"wind":
				sample = (mid - bass + 0.24 * air) * (0.88 + 0.12 * sin(TAU * 3.0 * t))
			"turbo":
				sample = air - mid + 0.10 * sin(TAU * 1820.0 * t + 0.7 * sin(TAU * 14.0 * t))
			"tyre":
				var squeal := TAU * 995.0 * t + 6.8 * sin(TAU * 13.0 * t) + 0.7 * sin(TAU * 51.0 * t)
				sample = (0.32 + bass) * sin(squeal) + 0.18 * sin(TAU * 1371.0 * t + sin(squeal))
				sample += 0.68 * (air - bass)
			"kerb":
				var since := fmod(t * 12.0, 1.0)
				sample = exp(-6.5 * since) * (sin(TAU * (11.0 - 4.0 * since) * since) + 1.6 * mid)
			"scrape":
				sample = mid + 0.8 * air + 0.18 * sin(TAU * 1750.0 * t + 4.5 * sin(TAU * 23.0 * t))
				sample *= 0.73 + 0.24 * sin(TAU * 31.0 * t) + bass
			"shift":
				sample = 0.47 * sin(TAU * (158.0 - 430.0 * t) * t) + mid + 0.31 * air
				sample += 0.56 * sin(TAU * 94.0 * t) * exp(-85.0 * absf(t - 0.058))
			"click": sample = sin(TAU * (700.0 - 1350.0 * t) * t)
			"count": sample = sin(TAU * 622.0 * t)
			"go": sample = sin(TAU * 1244.0 * t) + 0.7 * sin(TAU * 622.0 * t)
			"boost":
				sample = 1.6 * lerpf(mid, air, t) + 0.26 * sin(TAU * (110.0 + 390.0 * t) * t)
			"finish":
				for n in NOTES.size():
					var elapsed := t - n * 0.09
					if elapsed >= 0.0:
						sample += 0.40 * sin(TAU * NOTES[n] * elapsed) * exp(-6.4 * elapsed)
		if not loop:
			sample *= minf(1.0, minf(t, duration - t) * 220.0)
			if key != "finish":
				sample *= exp(-4.4 * t / duration)
		samples[i] = sample
	return _wav(samples, loop, key == "road" or key == "wind")


func _crash_key(wall: bool, severe: bool) -> String:
	return ("wall" if wall else "car") + ("_heavy" if severe else "")


func _crash(wall: bool, severe: bool) -> AudioStreamWAV:
	var samples := PackedFloat32Array()
	samples.resize(int(RATE * (0.82 if severe else 0.49)))
	var random := RandomNumberGenerator.new()
	random.seed = 541 if wall else 587
	# Suspension bottoms out. The body flexes at a lower frequency than the initial snap.
	var low := 0.0
	for i in samples.size():
		var t := float(i) / RATE
		low = lerpf(low, random.randf_range(-1.0, 1.0), 0.075)
		var phase := TAU * ((52.0 if wall else 65.0) * t + 3.7 * (1.0 - exp(-32.0 * t)))
		samples[i] = (sin(phase) + 0.35 * sin(2.0 * phase) + 1.2 * low) * exp(-13.0 * t)
		if severe and t > 0.095:
			var elapsed := t - 0.095
			var thud := TAU * (41.0 * elapsed + 2.6 * (1.0 - exp(-27.0 * elapsed)))
			samples[i] += 0.74 * sin(thud) * exp(-9.5 * elapsed)
	# Short, dense stone chatter vs. successive buckles and ringing sheet metal.
	for n in (26 if severe else 14):
		var buckle := n >= 14
		var delay := random.randf_range(0.11, 0.40) if buckle else n * (0.011 if wall else 0.016)
		var freq := random.randf_range(285.0, 1120.0)
		var level := 0.72 * exp(-4.5 * delay) if buckle else 1.35 * exp(-10.0 * delay)
		var decay := 25.0 if buckle else (90.0 if wall else 41.0)
		var start := int(delay * RATE)
		for i in mini(samples.size() - start, int(6.0 * RATE / decay)):
			var t := float(i) / RATE
			var noise := random.randf_range(-1.0, 1.0)
			var ring := sin(TAU * freq * t) * (0.15 if wall and not buckle else 0.46)
			samples[start + i] += (ring + noise * exp(-65.0 * t)) * level * exp(-decay * t)
	for i in samples.size():
		samples[i] = tanh(samples[i]) * minf(1.0, i / 14.0)
	return _wav(samples)


func _glass(count: int, duration: float, shower := false) -> AudioStreamWAV:
	# One sharp snap, a spreading web, or a longer cascade of loose fragments.
	var samples := PackedFloat32Array()
	samples.resize(int(RATE * duration))
	var random := RandomNumberGenerator.new()
	random.seed = 883 + count
	for n in count:
		var loose := shower and n >= 5
		var delay := 0.03 + n * (0.012 if shower else 0.021) * random.randf_range(0.78, 1.0)
		if loose:
			delay = 0.075 + (n - 5 + random.randf()) * 0.014
		var start := int(RATE * delay)
		var hz := random.randf_range(2900.0, 6700.0) if loose else random.randf_range(1600.0, 3800.0)
		var decay := 40.0 if loose else 105.0
		var level := 0.72 * exp(-2.6 * delay) if n else 1.0
		for i in mini(samples.size() - start, int(6.0 * RATE / decay)):
			var t := float(i) / RATE
			var snap := random.randf_range(-1.0, 1.0) * exp(-240.0 * t)
			var ring := sin(TAU * hz * t) * (0.88 if loose else 0.42)
			samples[start + i] += (snap + ring) * level * exp(-decay * t) * minf(1.0, t * 4000.0)
	for i in samples.size():
		samples[i] = tanh(samples[i])
	return _wav(samples)


func set_levels(engine: float, effects: float) -> void:
	_engine_level = clampf(engine, 0.0, 1.0)
	_effects_level = clampf(effects, 0.0, 1.0)
	if not _buses.is_empty():
		AudioServer.set_bus_volume_linear(AudioServer.get_bus_index(_engine_bus), _engine_level)
		AudioServer.set_bus_volume_linear(AudioServer.get_bus_index(_effects_bus), _effects_level)


func _mix(key: String, pitch: float, level: float) -> void:
	var player: AudioStreamPlayer = _voices[key]
	if not player.playing:
		if level <= 0.0004:
			return
		player.pitch_scale = pitch
		player.volume_db = -80.0
		player.play()
	player.pitch_scale = lerpf(player.pitch_scale, pitch, _blend)
	player.volume_linear = lerpf(player.volume_linear, level, _blend)
	if player.volume_linear < 0.0004:
		player.stop()


func _play(key: String, level: float, pitch := 1.0) -> void:
	var player: AudioStreamPlayer = _voices[key]
	player.volume_linear = level
	player.pitch_scale = pitch
	player.play()


func event(name: String) -> void:
	if not (_muted or _paused or _unfocused) and CUES.has(name) and _voices.has(name):
		_play(name, CUES[name])


func _gear_for(speed: float, current: int) -> int:
	while current < GEARS.size() - 1 and speed >= GEARS[current]:
		current += 1
	while current > 0 and speed < GEARS[current - 1] - 10.0:
		current -= 1
	return current


# In the city, x is listener-right and y is listener-forward; legacy tracks
# retain their circuit-relative stereo coordinates.
func _listener_space(world: Vector2, heading: float) -> Vector2:
	return Vector2(world.dot(Vector2(cos(heading),-sin(heading))),world.dot(Vector2(-sin(heading),-cos(heading))))


func _offset(source: Dictionary, me: Dictionary, length: float) -> Vector2:
	if source.has("cityX") and me.has("cityX"):
		return _listener_space(Vector2(source.cityX-me.cityX,source.cityZ-me.cityZ),me.heading)
	return Vector2(source.x - me.x, wrapf(source.s - me.s, -0.5 * length, 0.5 * length))


func _pan_for(offset: Vector2) -> float:
	return 0.84 * offset.x / sqrt(3.0 + offset.x * offset.x + 0.16 * offset.y * offset.y)


func _doppler(offset: Vector2, source: Dictionary, me: Dictionary) -> float:
	var relative := Vector2(me.get("vx", 0.0) - source.get("vx", 0.0), me.v - source.v)
	if source.has("cityX") and me.has("cityX"):
		var world := Vector2(me.get("worldVX",0.0)-source.get("worldVX",0.0),me.get("worldVZ",0.0)-source.get("worldVZ",0.0))
		relative = _listener_space(world,me.heading)
	var closing := offset.dot(relative) / maxf(3.5, offset.length())
	return clampf(343.0 / (343.0 - closing), 0.85, 1.17)


func _falloff(distance: float) -> float:
	return (1.0 - smoothstep(38.0, 74.0, distance)) / (1.0 + distance * 0.08)


func _glass_sound(car: Dictionary, me: Dictionary, length: float) -> void:
	var hit: Dictionary = car.impact
	var pane: int = hit.get("pane", -1)
	var fracture: int = hit.get("fracture", 0)
	if fracture < 1 or fracture > 3 or pane < 0 or pane > 3:
		return
	# Laminated windshields retain the fragments, even at maximum damage.
	var cue := 4 if fracture == 3 and pane != 0 else fracture
	var origin := int(hit.get("zone", 1)) % 3 - 1
	var pan := -0.78 if pane == 2 else (0.78 if pane == 3 else origin * 0.4)
	var level := 0.14 + 0.065 * cue
	var pitch := (0.84 if pane == 0 else (0.94 if pane == 1 else 1.0)) + (int(hit.id) % 5) * 0.015
	if car.id != me.id:
		var offset := _offset(car, me, length)
		offset.x += pan
		offset.y += 1 if pane == 0 else (-1 if pane == 1 else -origin)
		var gain := 0.72 * _falloff(offset.length())
		if gain < 0.015:
			return
		level *= gain
		pan = _pan_for(offset)
		pitch *= _doppler(offset, car, me)
	var key := "glass%d" % car.slot
	_pan[key].pan = pan
	_voices[key].stream = _bank[GLASS[cue]]
	_play(key, level, pitch)


func _impact(car: Dictionary, me: Dictionary, time: float, length: float) -> void:
	if car.get("impact") == null:
		return
	var hit: Dictionary = car.impact
	if hit.at > time or time - hit.at > 0.25:
		return
	# One body impact per incident and one fracture per participant. Consume
	# muted and distant contacts too, so repeated snapshots can't replay them.
	var seen: int = _seen.get(hit.id, 0)
	var bit := 1 << int(car.slot)
	if seen & bit:
		return
	_seen[hit.id] = seen | bit
	if _seen.size() > 32:
		_seen.erase(_seen.keys().front())
	if _muted or _paused or _unfocused or _effects_level == 0.0:
		return
	_glass_sound(car, me, length)
	if seen:
		return
	var local: bool = car.id == me.id
	var lane := 0 if local else 1
	if time < _next_hit[lane]:
		return
	var power := clampf(hit.power, 0.0, 1.0)
	var key := "hit" if local else "near_hit"
	var pan: float = hit.side * (0.62 if hit.end == 0 else 0.40)
	var level := 0.20 + power * 0.60
	var pitch := 1.20 - power * 0.36 + (int(hit.id) % 5 - 2) * 0.022
	if not local:
		var offset := _offset(car if me.has("cityX") and not hit.has("cityX") else hit, me, length)
		level *= 0.72 * _falloff(offset.length())
		if level < 0.012:
			return
		pan = _pan_for(offset)
		pitch *= _doppler(offset, car, me)
	else:
		_duck = power * 0.62
		if hit.end < 0:
			pitch *= 0.92
	_next_hit[lane] = time + 0.15
	_pan[key].pan = pan
	_voices[key].stream = _bank[_crash_key(hit.kind == "wall", power >= 0.70)]
	_play(key, level, pitch)


func _slip(car: Dictionary) -> float:
	var skid := maxf(float(car.drift), minf(1.0, absf(car.get("yawKick", 0.0)) * 3.0))
	if car.has("cityX"):
		skid = maxf(skid,minf(1.0,absf(car.get("vx",0.0))/maxf(2.0,car.v)*2.2))
	return maxf(skid, 0.52 if car.get("brake", false) else 0.0) * smoothstep(1.5, 18.0, car.v)


func _engine_ratio(car: Dictionary) -> float:
	# Procedural loop, model-specific firing cadence; no original car recordings.
	match car.get("model","zr27"):
		"m3": return 1.5
		"mustang": return 2.0
	return 1.0


func _rival(index: int, car: Dictionary, me: Dictionary, offset: Vector2) -> void:
	var key := "rival%d" % index
	var pan := lerpf(_pan[key].pan, _pan_for(offset), _blend)
	_pan[key].pan = pan
	_pan[key + "_fx"].pan = pan
	var speed := clampf(car.v * 3.6, 0.0, 260.0)
	_rival_gears[index] = _gear_for(speed, _rival_gears[index])
	var rev: float = speed / GEARS[_rival_gears[index]]
	var load_factor := 1.2 if car.boost else (1.0 if car.get("gas", false) else 0.27)
	var gain := _falloff(offset.length()) * (1.0 - _duck)
	var doppler := _doppler(offset, car, me)
	var pitch: float = (0.32 + 1.69 * rev + 0.12 * load_factor) * (0.91 + car.slot * 0.06)
	_mix(key, pitch * doppler * _engine_ratio(car), gain * (0.065 + 0.07 * rev + 0.085 * load_factor))
	_mix(key + "_tyre", doppler * (0.81 + speed * 0.0012), gain * 0.17 * _slip(car))
	_mix(key + "_scrape", doppler * (0.70 + speed * 0.002), gain * 0.24 * car.get("grind", 0.0))


func drive(cars: Array, me: Dictionary, race_time: float, length: float, legacy := true) -> void:
	if race_time < _last_time:
		return
	_last_time = race_time
	# Render time smooths gain even between consecutive 20 Hz LAN snapshots.
	var dt := get_process_delta_time()
	if dt <= 0.0:
		dt = 1.0 / 60.0
	_blend = 1.0 - exp(-21.0 * dt)
	_duck = maxf(0.0, _duck - dt * 2.1)
	_impact(me, me, race_time, length)
	for car: Dictionary in cars:
		if car.id != me.id:
			_impact(car, me, race_time, length)
	if _muted or _paused or _unfocused:
		return

	var s := fposmod(me.s, maxf(length,1.0)) if legacy else 0.0
	var gallery := smoothstep(765.0, 779.0, s) * (1.0 - smoothstep(926.0, 940.0, s)) if legacy else 0.0
	_tunnel.wet = lerpf(_tunnel.wet, 0.40 * gallery, _blend)
	var speed := clampf(me.v * 3.6, 0.0, 260.0)
	var gas: bool = me.get("gas", false) or me.boost
	var previous := _gear
	_gear = _gear_for(speed, _gear)
	_cut = maxf(0.0, _cut - dt)
	_blip = maxf(0.0, _blip - dt)
	if _running and _gear > previous:
		_cut = SHIFT_TIME
		if gas:
			_play("shift", 0.25, 0.90 + 0.04 * _gear)
	elif _running and _gear < previous:
		_blip = 0.13
	if _running and _gas and not gas and me.v > 22.0 and not _voices.shift.playing:
		_play("shift", 0.16, 1.30)
	_running = true
	_gas = gas

	var rev: float = speed / GEARS[_gear]
	var load_factor := 1.22 if me.boost else (1.0 if gas else 0.17)
	if _cut > 0.0 or me.get("stun", 0.0) > 0.0:
		load_factor = 0.07
	var pitch := 0.31 + 1.69 * rev + 0.14 * load_factor + 1.1 * _blip + (0.12 if me.drift else 0.0)
	var body := 1.0 - _duck
	_mix("engine", pitch * _engine_ratio(me), body * (0.105 + 0.085 * rev + 0.13 * load_factor))
	_mix("intake", pitch * sqrt(_engine_ratio(me)), body * (0.035 + 0.16 * load_factor) * (0.55 + 0.71 * rev))
	var roll := speed / 250.0
	_mix("wind", 0.73 + 0.54 * roll, body * (0.24 * pow(roll, 1.6) + (0.07 if me.boost else 0.0)))
	_mix("road", 0.51 + 0.98 * roll, body * 0.22 * sqrt(roll))
	_mix("turbo", 0.73 + 0.55 * roll, 0.18 if me.boost else 0.0)
	_mix("tyre", (0.86 if me.drift else 0.68) + 0.39 * roll, 0.28 * _slip(me))
	var side := signf(me.x)
	if not legacy:
		var hit: Variant = me.get("impact")
		side = float(hit.side) if hit != null and race_time-hit.at < 0.4 else 0.0
	_pan.edge.pan = lerpf(_pan.edge.pan,0.61*side,_blend)
	var kerb := smoothstep(6.88,7.48,absf(me.x))*smoothstep(2.0,15.0,me.v) if legacy else 0.0
	# Twelve bumps per PCM loop, one bump per red/white slab in the scenery.
	_mix("kerb", maxf(0.30, me.v * 640.0 / (12.0 * maxf(length,1.0))), 0.28 * kerb)
	_mix("scrape", 0.68 + 0.58 * roll, 0.38 * me.get("grind", 0.0))

	var audible := 0
	for car: Dictionary in cars:
		if car.id == me.id or car.finish != null:
			continue
		var offset := _offset(car, me, length)
		if offset.length_squared() >= 74.0 * 74.0:
			continue
		# Stable slots survive a peer disconnect and array reordering.
		var index := posmod(car.slot - me.slot, RIVALS + 1) - 1
		if index >= 0:
			audible |= 1 << index
			_rival(index, car, me, offset)
	for i in RIVALS:
		if audible & (1 << i) == 0:
			var key := "rival%d" % i
			_mix(key, 1.0, 0.0)
			_mix(key + "_tyre", 1.0, 0.0)
			_mix(key + "_scrape", 1.0, 0.0)


func stop_engine() -> void:
	_running = false
	_gas = false
	_cut = 0.0
	_blip = 0.0
	_duck = 0.0
	_gear = 0
	_rival_gears.fill(0)
	_tunnel.wet = 0.0
	for key: String in _voices:
		if key != "click" and key != "finish":
			_voices[key].stop()


func reset_race() -> void:
	stop_engine()
	_seen.clear()
	_last_time = -INF
	_next_hit.fill(-INF)
	for panner: AudioEffectPanner in _pan.values():
		panner.pan = 0.0
	if _voices.has("finish"):
		_voices.finish.stop()


func _silence() -> void:
	stop_engine()
	for player: AudioStreamPlayer in _voices.values():
		player.stop()


func mute(value: bool) -> void:
	_muted = value
	if value:
		_silence()


func _notification(what: int) -> void:
	match what:
		NOTIFICATION_APPLICATION_PAUSED: _paused = true
		NOTIFICATION_APPLICATION_RESUMED: _paused = false
		NOTIFICATION_APPLICATION_FOCUS_OUT: _unfocused = true
		NOTIFICATION_APPLICATION_FOCUS_IN: _unfocused = false
		_: return
	if _paused or _unfocused:
		_silence()
