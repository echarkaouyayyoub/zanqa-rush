extends SceneTree
## godot --headless --path native --script res://tests/test_lan.gd

const Lan := preload("res://lan.gd")


class ShortRace extends "res://race_sim.gd":
	# Use real movement, collisions and timing with a finish line only 3 m away.
	func create(players: Array) -> Dictionary:
		var state := super.create(players)
		state.time = -0.15
		for car: Dictionary in state.cars:
			car.s = laps * length - 3.0
		return state


var peers: Array = []
var latest: Array = [{}, {}, {}, {}]
var errors: Array[String] = []
var parked := false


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
		for peer in peers:
			peer.input_controls({"gas": not (parked and peer == peers[3]), "steer": 0.0})
		await physics_frame
	return true


func _run() -> void:
	var sim := ShortRace.new()
	for i in range(4):
		var node := Lan.new()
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
	peers[0].start_race()
	if not await _wait_for(func() -> bool: return latest[2].round == 2, "Missing rematch"):
		return
	parked = true
	peers[0].finish_grace = 0.3
	if not await _wait_for(func() -> bool: return latest[0].state.phase == "finished", "Idle peer locked race"):
		return
	if latest[0].state.cars[3].finish != null:
		push_error("Idle peer was assigned a finish time")
		quit(1)
		return
	peers[0].start_race()
	if not await _wait_for(func() -> bool: return latest[2].round == 3, "No rematch after timeout"):
		return
	peers[3].leave()
	if not await _wait_for(func() -> bool: return latest[1].state.cars.size() == 3, "Player not removed"):
		return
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
	print("ENet LAN OK: 4 drivers, unique colors, race, ordered frames, rematch, leave and shutdown.")
	quit(0)
