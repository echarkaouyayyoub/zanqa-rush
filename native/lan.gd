extends Node
## Local ENet racing. Only the host creates and advances simulation state.
## Each instance owns its peer, so loopback tests need no second SceneTree.

signal frame(packet: Dictionary)
signal failed(message: String)

const PORT := 28742
const FORMAT := 6
const LIMIT := 4
const TIMEOUT := 8000
const STEP := 1.0 / 60.0
# Wire order for FORMAT 6. Send the full damage history with every car, even
# when the event that caused it has already been superseded or lost.
const CAR_FIELDS := [
	"id", "name", "color", "model", "bot", "slot", "s", "x", "v", "vx", "turn", "charge",
	"gas", "brake", "boost", "drift", "wall", "hit", "grind", "touching", "yawKick",
	"pose", "stun", "tile", "spark", "finish", "lapTime", "split", "dents", "glass", "origins"
]
const IMPACT_FIELDS := ["id", "at", "kind", "power", "side", "end", "s", "x", "zone", "pane", "fracture"]

var finish_grace := 45.0
var _sim: Object
var _peer: ENetMultiplayerPeer
var _hosting := false
var _players: Array = []
var _race: Dictionary = {}
var _hello: Dictionary = {}
var _pending: Dictionary = {}
var _gone: Array[int] = []
var _inputs: Dictionary = {}
var _last_input: Dictionary = {}
var _last_frame := 0
var _serial := 0
var _round := 0
var _tick := 0


func setup(sim: Object) -> void:
	_sim = sim


func local_ips() -> PackedStringArray:
	var result := PackedStringArray()
	for ip: String in IP.get_local_addresses():
		if ip.contains(".") and not ip.contains(":") and not ip.begins_with("127."):
			result.append(ip)
	return result


func host_room(nickname: String, color: String, model := "zr27") -> void:
	leave()
	_peer = ENetMultiplayerPeer.new()
	if _peer.create_server(PORT, LIMIT - 1) != OK:
		_stop("Création impossible. Vérifie que le port UDP 28742 est libre.")
		return
	_hosting = true
	_peer.peer_connected.connect(_connected)
	_peer.peer_disconnected.connect(_disconnected)
	_add_player("1", nickname, color, model)
	_broadcast(true)


func join_room(ip: String, nickname: String, color: String, model := "zr27") -> void:
	leave()
	var address := ip.strip_edges()
	if not address.is_valid_ip_address():
		failed.emit("Saisis l’adresse IP affichée sur l’appareil hôte.")
		return
	_peer = ENetMultiplayerPeer.new()
	if _peer.create_client(address, PORT) != OK:
		_stop("Impossible de rejoindre l’hôte. Vérifie le Wi-Fi.")
		return
	_hello = {"kind": "join", "version": FORMAT, "name": nickname.left(20), "color": color, "model": model, "map": _sim.map.get("id","legacy") if _sim.map else "legacy"}
	_last_frame = Time.get_ticks_msec()


func start_race() -> void:
	if not _hosting:
		failed.emit("Seul l’hôte peut lancer la course.")
		return
	if _players.size() < 2:
		failed.emit("Attends un autre pilote.")
		return
	if not _race.is_empty() and _race.phase != "finished":
		return
	_round += 1
	_tick = 0
	_inputs.clear()
	_last_input.clear()
	_race = _sim.create(_players.duplicate(true))
	_broadcast(true)


func leave() -> void:
	if _peer != null:
		_peer.close()
		_peer = null
	_hosting = false
	_players = []
	_race = {}
	_hello.clear()
	_pending.clear()
	_gone.clear()
	_last_input.clear()
	_inputs.clear()
	_serial = 0
	_round = 0
	_tick = 0


func _exit_tree() -> void:
	leave()


func _stop(message: String) -> void:
	leave()
	failed.emit(message)


func _connected(id: int) -> void:
	_pending[id] = Time.get_ticks_msec()


func _disconnected(id: int) -> void:
	_gone.append(id)


func _add_player(id: String, nickname: String, requested: String, model := "zr27") -> void:
	var free: Array = Array(_sim.colors).duplicate()
	for player: Dictionary in _players:
		free.erase(player.color)
	var paint: String = requested if free.has(requested) else free[0]
	var label := nickname.replace("\n", " ").replace("\r", " ").replace("\t", " ").strip_edges().left(20)
	if label.is_empty():
		label = "Pilote %d" % (_players.size() + 1)
	_players.append({"id": id, "name": label, "color": paint, "model": model if model in ["golf","m3","mustang","zr27"] else "zr27"})


func _remove_player(id: int) -> void:
	_pending.erase(id)
	var key := str(id)
	for i in range(_players.size()):
		if _players[i].id == key:
			_players.remove_at(i)
			_inputs.erase(key)
			_last_input.erase(key)
			if not _race.is_empty():
				_race.cars = _race.cars.filter(func(car: Dictionary) -> bool: return car.id != key)
			return


static func _pack_state(state: Dictionary) -> Dictionary:
	# Omit repeated keys without rounding the race clock or car positions.
	var packed := state.duplicate()
	packed.cars = []
	for car: Dictionary in state.cars:
		var row := []
		for key: String in CAR_FIELDS:
			if key == "pose":
				row.append(PackedFloat32Array([car.pitch, car.roll, car.ride, car.wheelDistance, car.heading, car.steerAngle]))
			else:
				row.append(car[key])
		var impact := []
		if car.impact != null:
			for key: String in IMPACT_FIELDS:
				impact.append(car.impact[key])
		row.append(impact)
		packed.cars.append(row)
	return packed


static func _valid_damage(values: Variant, count: int, limit: int) -> bool:
	if not values is Array or values.size() != count:
		return false
	for value: Variant in values:
		if not value is int or value < 0 or value > limit:
			return false
	return true


static func _unpack_state(state: Dictionary) -> bool:
	if not state.get("cars") is Array or state.cars.is_empty() or state.cars.size() > LIMIT:
		return false
	var cars := []
	for row: Variant in state.cars:
		if not row is Array or row.size() != CAR_FIELDS.size() + 1:
			return false
		var car := {"impact": null}
		for i in CAR_FIELDS.size():
			car[CAR_FIELDS[i]] = row[i]
		# These indices select the vertex fields and precomputed glass meshes.
		if car.model not in ["golf","m3","mustang","zr27"] or not _valid_damage(car.dents,12,100) or not _valid_damage(car.glass,4,3) or not _valid_damage(car.origins,4,2):
			return false
		var pose: Variant = car.pose
		if not pose is PackedFloat32Array or pose.size() != 6:
			return false
		for i in 6:
			if not is_finite(pose[i]):
				return false
			car[["pitch","roll","ride","wheelDistance","heading","steerAngle"][i]] = float(pose[i])
		car.erase("pose")
		if absf(car.pitch) > .066 or absf(car.roll) > .061 or absf(car.ride) > .066001 or car.wheelDistance < 0.0 \
			or absf(car.heading) > 1.050001 or absf(car.steerAngle) > .480001:
			return false
		var impact: Variant = row.back()
		if not impact is Array:
			return false
		if not impact.is_empty():
			if impact.size() != IMPACT_FIELDS.size():
				return false
			car.impact = {}
			for i in IMPACT_FIELDS.size():
				car.impact[IMPACT_FIELDS[i]] = impact[i]
			if not car.impact.zone is int or not car.impact.pane is int or not car.impact.fracture is int:
				return false
			if car.impact.zone < 0 or car.impact.zone > 11 or car.impact.pane < -1 or car.impact.pane > 3:
				return false
			if car.impact.fracture < 0 or car.impact.fracture > 3:
				return false
		cars.append(car)
	state.cars = cars
	return true


func _send(id: int, packet: Dictionary, reliable: bool) -> void:
	var data := var_to_bytes(packet)
	if _hosting:
		# Keep four-car race updates in one datagram.
		data = data.compress(FileAccess.COMPRESSION_DEFLATE)
	_peer.set_target_peer(id)
	if reliable or data.size() > 1200:
		_peer.transfer_mode = MultiplayerPeer.TRANSFER_MODE_RELIABLE
	else:
		_peer.transfer_mode = MultiplayerPeer.TRANSFER_MODE_UNRELIABLE_ORDERED
	_peer.put_packet(data)


func _broadcast(reliable: bool) -> void:
	_serial += 1
	var packet := {
		"kind": "frame", "serial": _serial, "round": _round, "host": "1",
		"players": _players, "state": null if _race.is_empty() else _pack_state(_race)
	}
	for player: Dictionary in _players:
		if player.id != "1":
			packet.id = player.id
			_send(int(player.id), packet, reliable)
	packet.id = "1"
	# UI interpolation must not mutate the host's authoritative state.
	# The local presentation receives exactly the same snapshot fields and
	# visual precision as remote clients. Spring velocities stay on the host.
	if packet.state != null and not _unpack_state(packet.state):
		push_error("Invalid authoritative visual state")
		return
	frame.emit(packet.duplicate(true))


func _accept_controls(id: String, data: Dictionary) -> void:
	var steer: Variant = data.get("steer", 0.0)
	if not (steer is float or steer is int) or not is_finite(float(steer)) or absf(float(steer)) > 1.0:
		return
	var clean := {"steer": float(steer)}
	for key in ["gas", "brake", "nitro", "drift"]:
		var button: Variant = data.get(key, false)
		if not button is bool:
			return
		clean[key] = button
	_inputs[id] = clean
	_last_input[id] = Time.get_ticks_msec()


func input_controls(controls: Dictionary) -> void:
	if _peer == null:
		return
	_accept_controls("1", controls)


func _from_client(sender: int, packet: Dictionary) -> void:
	if _pending.has(sender):
		if packet.get("kind") != "join" or packet.get("version") != FORMAT or packet.get("map") != (_sim.map.get("id","legacy") if _sim.map else "legacy"):
			_send(sender, {"kind": "error", "message": "Versions incompatibles. Utilise la même version du jeu que l’hôte."}, true)
			return
		if not _race.is_empty() and _race.phase != "finished":
			_send(sender, {"kind": "error", "message": "Course en cours. Attends l’arrivée."}, true)
			return
		if not packet.get("name") is String or not packet.get("color") is String or packet.get("model") not in ["golf","m3","mustang","zr27"] or _players.size() >= LIMIT:
			return
		_pending.erase(sender)
		_race = {}
		_add_player(str(sender), packet.name, packet.color, packet.model)
		_broadcast(true)
		return
	if packet.get("kind") != "input" or packet.get("round") != _round:
		return
	var key := str(sender)
	if Time.get_ticks_msec() - int(_last_input.get(key, -1000)) < 12:
		return
	if packet.get("controls") is Dictionary and _players.any(func(p: Dictionary) -> bool: return p.id == key):
		_accept_controls(key, packet.controls)


func _from_host(packet: Dictionary) -> void:
	if packet.get("kind") == "error":
		_stop(str(packet.get("message", "Salon indisponible.")).left(100))
		return
	if packet.get("kind") != "frame" or packet.get("id") != str(_peer.get_unique_id()):
		return
	if not packet.get("serial") is int or packet.serial <= _serial or not packet.get("round") is int:
		return
	if not packet.get("players") is Array or packet.get("host") != "1":
		return
	if packet.get("state") != null and (not packet.state is Dictionary or not _unpack_state(packet.state)):
		return
	# Reliable lobby/results frames may cross an older unreliable race frame.
	_serial = packet.serial
	_round = packet.round
	_last_frame = Time.get_ticks_msec()
	frame.emit(packet)


func _poll() -> void:
	_peer.poll()
	if _peer.get_connection_status() == MultiplayerPeer.CONNECTION_DISCONNECTED:
		_stop("Connexion interrompue. Vérifie le Wi-Fi et rejoins le salon.")
		return
	if not _gone.is_empty():
		for id: int in _gone:
			_remove_player(id)
		_gone.clear()
		_broadcast(true)
		if _peer == null:
			return
	for i in range(mini(_peer.get_available_packet_count(), 64)):
		var sender := _peer.get_packet_peer()
		var raw := _peer.get_packet()
		if raw.is_empty() or raw.size() > (1024 if _hosting else 32768):
			continue
		if not _hosting:
			if sender != 1:
				continue
			raw = raw.decompress_dynamic(32768, FileAccess.COMPRESSION_DEFLATE)
			if raw.is_empty():
				continue
		# No object decoding. Use the transport sender ID, never a client-chosen car ID.
		var data: Variant = bytes_to_var(raw)
		if not data is Dictionary:
			continue
		if _hosting:
			_from_client(sender, data)
		elif sender == 1:
			_from_host(data)
		if _peer == null:
			return


func _physics_process(_delta: float) -> void:
	if _peer == null:
		return
	_poll()
	if _peer == null:
		return
	var now := Time.get_ticks_msec()
	_tick += 1
	for id: String in _last_input.keys():
		if now - int(_last_input[id]) > 450:
			_inputs.erase(id)
	if not _hosting:
		if now - _last_frame > TIMEOUT:
			_stop("L’hôte ne répond pas. Vérifie son IP, le Wi-Fi et les places libres.")
			return
		if _peer.get_connection_status() != MultiplayerPeer.CONNECTION_CONNECTED:
			return
		if not _hello.is_empty():
			_send(1, _hello, true)
			_hello.clear()
		elif _round > 0 and _tick % 2 == 0 and _inputs.has("1"):
			_send(1, {"kind": "input", "round": _round, "controls": _inputs["1"]}, false)
		return
	for id: int in _pending.keys():
		if now - int(_pending[id]) > TIMEOUT:
			_pending.erase(id)
			_peer.disconnect_peer(id)
	if _race.is_empty() or _race.phase == "finished":
		if _tick % 120 == 0:
			_broadcast(true)
		return
	_sim.step(_race, _inputs, STEP)
	# Keep a parked or backgrounded peer from locking all players out of rematches.
	if not _race.has("deadline") and _race.cars.any(func(c: Dictionary) -> bool: return c.finish != null):
		_race.deadline = _race.time + finish_grace
	if _race.has("deadline") and _race.time >= _race.deadline:
		_race.phase = "finished"
	if _race.phase == "finished" or _tick % 3 == 0:
		_broadcast(_race.phase == "finished")
