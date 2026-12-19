extends SceneTree
## godot --headless --path native --script res://tests/test_lan.gd

class TestLan extends "res://lan.gd":
	var delayed := {}

	func _send(id: int, packet: Dictionary, reliable: bool) -> void:
		if packet.kind == "input" and packet.round == 2:
			# Bypass client-side filtering. Only valid driving controls may reach the host sim.
			packet.controls = packet.controls.merged({
				"s": 9999999.0, "x": 8.0, "finish": 1.0, "impactSeq": 42,
				"impact": {"id": 42, "kind": "wall", "power": 1.0}, "grind": 1.0,
				"yawKick": 2.0, "stun": 9.0
			})
		if packet.kind == "frame" and packet.round == 2 and not reliable:
			if packet.id == packet.players.back().id and packet.state.time > 0.0 and packet.state.time < 0.2:
				if delayed.is_empty():
					delayed = packet.duplicate(true)
				return # Drop the first impact snapshots for one spectator.
		super._send(id, packet, reliable)


class ShortRace extends "res://race_sim.gd":
	var with_impacts := false
	var spectator_input := {}

	func create(players: Array) -> Dictionary:
		var state := super.create(players)
		state.time = -0.15
		for car: Dictionary in state.cars:
			car.s = laps * length - 3.0
		if with_impacts:
			# The same two contacts as in the HTTP test, leaving the last car clear.
			var finish := laps * length
			state.cars[0].merge({"s": finish - 18.2, "x": -2.0, "v": 50.0}, true)
			state.cars[1].merge({"s": finish - 14.0, "x": -2.0, "v": 6.0}, true)
			state.cars[2].merge({"s": finish - 14.0, "x": half - 1.07, "v": 47.0, "vx": 14.0}, true)
		return state

	func step(state: Dictionary, inputs: Dictionary, dt: float) -> void:
		if with_impacts and inputs.has(state.cars[3].id):
			spectator_input = inputs[state.cars[3].id]
		super.step(state, inputs, dt)


var peers: Array = []
var latest: Array = [{}, {}, {}, {}]
var errors: Array[String] = []
var parked_id := ""


func _initialize() -> void:
	_run.call_deferred()


func _receive(packet: Dictionary, index: int) -> void:
	if not latest[index].is_empty() and packet.serial <= latest[index].serial:
		errors.append("Out-of-order snapshot")
	latest[index] = packet


func _wait_for(condition: Callable, message: String) -> bool:
	var timeout := Time.get_ticks_msec() + 5000
	while not condition.call():
		if Time.get_ticks_msec() > timeout or not errors.is_empty():
			push_error(message + " " + str(errors))
			quit(1)
			return false
		for i in range(peers.size()):
			peers[i].input_controls({"gas": latest[i].get("id") != parked_id, "steer": 0.0})
		await physics_frame
	return true


func _run() -> void:
	var sim := ShortRace.new()
	for i in range(4):
		var node := TestLan.new()
		peers.append(node)
		root.add_child(node)
		node.setup(sim)
		node.frame.connect(_receive.bind(i))
		node.failed.connect(func(msg: String) -> void: errors.append(msg))
		if i == 0:
			node.local_ips()
			node.host_room("Lina", sim.colors[0])
		else:
			node.join_room("127.0.0.1", "Pilote %d" % i, sim.colors[0])
	if not await _wait_for(func() -> bool:
		return latest.all(func(p: Dictionary) -> bool: return p.get("players", []).size() == 4)
	, "Four seats did not connect"):
		return
	var colors := {}
	for player: Dictionary in latest[0].players:
		colors[player.color] = true
	if colors.size() != 4 or latest[0].id != "1" or latest[1].id == "1":
		push_error("Invalid seats or duplicate colors")
		quit(1)
		return
	peers[0].start_race()
	if not await _wait_for(func() -> bool:
		return latest.all(func(p: Dictionary) -> bool: return p.state != null and p.state.phase == "finished")
	, "All four clients should finish"):
		return
	for p: Dictionary in latest:
		for car: Dictionary in p.state.cars:
			if car.finish == null or car.finish < 0.5:
				push_error("Incorrect finish time")
				quit(1)
				return
	parked_id = latest[0].players[3].id
	sim.with_impacts = true
	peers[0].finish_grace = 0.35
	peers[0].start_race()
	if not await _wait_for(func() -> bool:
		return latest.all(func(p: Dictionary) -> bool: return p.round == 2 and p.state.time >= 0.2)
	, "Missing rematch or lost race frames"):
		return
	var delayed: Dictionary = peers[0].delayed
	if delayed.is_empty() or delayed.state.impactSeq != 2:
		push_error("Expected two contacts in the dropped snapshot")
		quit(1)
		return
	var cars: Array = delayed.state.cars
	if cars[0].impact.kind != "car" or cars[0].impact.id != cars[1].impact.id or cars[0].impact.power < 0.7 \
			or cars[0].impact.end != 1 or cars[1].impact.end != -1 or cars[2].impact.kind != "wall" \
			or cars[2].impact.id == cars[0].impact.id or cars[3].impact != null:
		push_error("Incorrect car or wall contact")
		quit(1)
		return
	for p: Dictionary in latest:
		for index in range(cars.size()):
			if p.state.cars[index].impact != cars[index].impact:
				push_error("Contact missing or changed after packet loss")
				quit(1)
				return
	if not await _wait_for(func() -> bool:
		return latest.all(func(p: Dictionary) -> bool: return p.state.phase == "finished")
	, "Idle peer locked race"):
		return
	var idle := {"gas": false, "brake": false, "drift": false, "nitro": false, "steer": 0.0}
	if sim.spectator_input != idle or latest[0].state.cars[3].finish != null:
		push_error("Unexpected controls or finish time for idle peer")
		quit(1)
		return
	sim.with_impacts = false
	peers[0].start_race()
	if not await _wait_for(func() -> bool:
		return latest.all(func(p: Dictionary) -> bool: return p.round == 3)
	, "No rematch after timeout"):
		return
	for i in range(peers.size()):
		if latest[i].id == delayed.id:
			peers[i]._from_host(delayed) # A late previous-round frame must stay ignored.
		for car: Dictionary in latest[i].state.cars:
			if latest[i].state.impactSeq != 0 or car.impact != null or car.stun or car.grind or car.yawKick:
				push_error("An impact leaked into the rematch")
				quit(1)
				return
	peers[3].leave()
	if not await _wait_for(func() -> bool: return latest[1].state.cars.size() == 3, "Player not removed"):
		return
	peers[3].join_room("127.0.0.1", "Ancien", sim.colors[3])
	peers[3]._hello.version = 1
	if not await _wait_for(func() -> bool: return not errors.is_empty(), "Old client was not rejected"):
		return
	if errors.size() != 1 or not errors[0].contains("même version") or latest[0].players.size() != 3:
		push_error("Unexpected response to old client: " + str(errors))
		quit(1)
		return
	errors.clear()
	peers[0].leave()
	var deadline := Time.get_ticks_msec() + 2000
	while errors.size() < 2 and Time.get_ticks_msec() < deadline:
		await physics_frame
	if errors.size() != 2 or not errors[0].contains("Connexion") or not errors[1].contains("Connexion"):
		push_error("Unexpected shutdown status: " + str(errors))
		quit(1)
		return
	for peer in peers:
		peer.leave()
	print("ENet LAN OK: 4 drivers, impacts, lost frames, rematch, leave, version check and shutdown.")
	quit(0)
