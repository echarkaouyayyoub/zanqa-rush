extends Node

# Procedural mono PCM, baked once. The native audio mixer handles looping,
# resampling and voice playback, independent of the renderer's frame rate.
const RATE := 22050
const GEARS := [52.0, 88.0, 126.0, 168.0, 210.0, 260.0]
const NOTES := [329.63, 493.88, 523.25, 659.26, 830.61, 987.77, 1318.51]
var _voices := {}
var _muted := false
var _suspended := false
var _running := false
var _gear := 0
var _cut := 0.0
var _impact_delay := 0.0
var _speed := 0.0
var _gas := false
var _boost := false
var _drift := false

func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	_bake("engine", 1.0, true)
	_bake("wind", 1.0, true)
	_bake("tyre", 1.0, true)
	_bake("click", 0.08)
	_bake("count", 0.30)
	_bake("go", 0.50)
	_bake("boost", 0.74)
	_bake("hit", 0.31)
	_bake("finish", 1.28)

func _bake(key: String, duration: float, loop := false) -> void:
	var pcm := PackedByteArray()
	var frames := int(RATE * duration)
	pcm.resize(frames * 2)
	var random := RandomNumberGenerator.new()
	random.seed = 1583
	var low := 0.0
	for i in frames:
		var t := float(i) / RATE
		var sample := 0.0
		match key:
			"engine":
				var p := TAU * 60.0 * t + 0.06 * sin(TAU * 6.0 * t)
				sample = 0.42 * sin(p) + 0.27 * sin(2.0*p) + 0.14 * sin(3.0*p)
				sample += 0.1 * sin(5.0*p) + 0.13 * sin(TAU * 91.0 * t)
			"wind":
				low = lerpf(low, random.randf_range(-1.0, 1.0), 0.17)
				sample = low
			"tyre":
				sample = 0.35 * sin(TAU * 1190.0 * t + 6.0 * sin(TAU * 19.0 * t))
				sample += 0.20 * sin(TAU * 1531.0 * t) + random.randf_range(-0.4, 0.4)
			"click": sample = 0.4 * sin(TAU * (700.0 - 1350.0*t) * t)
			"count": sample = 0.58 * sin(TAU * 622.0 * t)
			"go": sample = 0.45 * sin(TAU * 1244.0 * t) + 0.32 * sin(TAU * 622.0 * t)
			"hit": sample = 0.58 * sin(TAU * (154.0 - 184.0*t) * t) + random.randf_range(-0.4, 0.4)
			"boost":
				low = lerpf(low, random.randf_range(-1.0, 1.0), 0.24 + t * 0.73)
				sample = 0.8 * low + 0.17 * sin(TAU * (110.0 + 390.0*t) * t)
			"finish":
				for n in NOTES.size():
					var elapsed := t - n * 0.09
					if elapsed >= 0.0:
						sample += 0.40 * sin(TAU * NOTES[n] * elapsed) * exp(-6.4 * elapsed)
		if not loop and key != "finish":
			sample *= minf(1.0, t * 220.0) * exp(-5.2 * t / duration)
		elif key != "engine":
			sample *= minf(1.0, minf(t, duration - t) * 160.0)
		pcm.encode_s16(i * 2, int(clampf(sample, -1.0, 1.0) * 32767.0))
	var wav := AudioStreamWAV.new()
	wav.mix_rate = RATE
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.data = pcm
	if loop:
		wav.loop_mode = AudioStreamWAV.LOOP_FORWARD
		wav.loop_end = frames
	var player := AudioStreamPlayer.new()
	player.stream = wav
	player.volume_db = -80.0 if loop else -9.0
	add_child(player)
	_voices[key] = player

func tick(speed_kmh: float, gas: bool, boost: bool, drift: bool) -> void:
	_speed = clampf(speed_kmh, 0.0, 260.0)
	_gas = gas
	_boost = boost
	_drift = drift
	_running = true
	while _gear < GEARS.size() - 1 and _speed >= GEARS[_gear]:
		_gear += 1
		_cut = 0.115
	while _gear > 0 and _speed < GEARS[_gear - 1] - 10.0:
		_gear -= 1

func _mix(key: String, pitch: float, level: float, blend: float) -> void:
	var player: AudioStreamPlayer = _voices[key]
	if not _running or _muted or _suspended:
		level = 0.0
	if not player.playing:
		if level <= 0.0:
			return
		player.pitch_scale = pitch
		player.play()
	player.pitch_scale = lerpf(player.pitch_scale, pitch, blend)
	var amplitude := lerpf(db_to_linear(player.volume_db), level, blend)
	if amplitude < 0.0004 and level == 0.0:
		player.stop()
		player.volume_db = -80.0
	else:
		player.volume_db = linear_to_db(maxf(amplitude, 0.0001))

func _process(delta: float) -> void:
	_impact_delay = maxf(0.0, _impact_delay - delta)
	_cut = maxf(0.0, _cut - delta)
	var rev: float = _speed / GEARS[_gear]
	var load_factor := 1.2 if _boost else (1.0 if _gas else 0.32)
	if _cut > 0.0:
		load_factor = 0.2
	var blend := 1.0 - exp(-22.0 * delta)
	var hz := 32.0 + 131.0 * rev + 12.0 * load_factor + (9.0 if _drift else 0.0)
	_mix("engine", hz / 60.0, 0.072 + 0.06*rev + 0.11*load_factor, blend)
	_mix("wind", 0.7 + _speed*0.003, 0.13*pow(_speed/250.0, 1.6) + (0.11 if _boost else 0.0), blend)
	_mix("tyre", 0.80 + _speed*0.0015, 0.17 * minf(1.0, _speed/85.0) if _drift else 0.0, blend)

func stop_engine() -> void:
	_running = false
	_cut = 0.0
	_gear = 0

func event(name: String) -> void:
	if _muted or _suspended or name not in ["go", "count", "boost", "finish", "hit", "click"] or not _voices.has(name):
		return
	if name == "hit":
		if _impact_delay > 0.0:
			return
		_impact_delay = 0.22
	_voices[name].play()

func mute(value: bool) -> void:
	_muted = value
	if value:
		for player in _voices.values():
			player.stop()

func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_PAUSED or what == NOTIFICATION_APPLICATION_FOCUS_OUT:
		_suspended = true
		stop_engine()
		for voice: AudioStreamPlayer in _voices.values():
			voice.stop()
	elif what == NOTIFICATION_APPLICATION_RESUMED or what == NOTIFICATION_APPLICATION_FOCUS_IN:
		_suspended = false
