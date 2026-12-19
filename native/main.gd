extends Node3D
## Shell for local play and ENet. This scene owns input and presentation only.
const BG := Color("0b172b")
const ACCENT := Color("dcff31")
const CYAN := Color("50ffe0")
const INK := Color("091426ed")
var sim := preload("res://race_sim.gd").new()
var city_sim := preload("res://city_sim.gd").new()
var scenery := preload("res://scenery.gd").new()
var lan := preload("res://lan.gd").new()
var audio := preload("res://sound.gd").new()
var ui := CanvasLayer.new()
var page := Control.new()
var race: Dictionary = {}
var room: Dictionary = {}
var previous: Dictionary = {}
var packet_time := 0
var player := "me"
var paint: String = sim.colors[0]
var profile := ConfigFile.new()
var display_font := FontFile.new()
var text_font := FontFile.new()
var muted := false
var screen := ""
var fields := {}
var fingers := {}
var pads := {}
var last_cue := ""
var _levels_changed := false
var levels := {"engine": 1.0, "effects": 1.0, "shake": 0.7}
var boosting := false
var last_tile := -1
var tile_at := -1.0
var notice: Label
var notice_until := 0
var show_touch := false
var inspect_from := ""
var inspect_id := ""
var inspect_angle := 0.0
var target_angle := 0.0
var drag_index := -1
var map_open := false
var last_city_passed := false


func _ready() -> void:
	get_tree().quit_on_go_back = false
	Engine.max_fps = 60
	add_child(ui)
	ui.add_child(page)
	page.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	page.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if not FileAccess.file_exists("res://generated/coast.zrb"):
		OS.alert("Dans le dossier du projet, exécute node tools/bake.mjs puis relance le jeu.", "Décors manquants")
		set_process(false)
		return
	display_font.data = FileAccess.get_file_as_bytes("res://generated/display.bin")
	text_font.data = FileAccess.get_file_as_bytes("res://generated/text.bin")
	profile.load("user://pilot.cfg")
	var saved: String = profile.get_value("driver", "paint", paint)
	if saved in sim.colors:
		paint = saved
	muted = profile.get_value("driver", "silent", false)
	show_touch = DisplayServer.is_touchscreen_available() or OS.has_feature("mobile")
	add_child(scenery)
	add_child(audio)
	add_child(lan)
	lan.setup(sim)
	lan.frame.connect(_network)
	lan.failed.connect(_error)
	for key: String in levels:
		levels[key] = clampf(float(profile.get_value("driver", key, levels[key])), 0.0, 1.0)
	audio.set_levels(levels.engine, levels.effects)
	audio.mute(muted)
	scenery.setup(sim)
	if FileAccess.file_exists("res://generated/city.json"):
		city_sim.setup(JSON.parse_string(FileAccess.get_file_as_string("res://generated/city.json")))
	notice = Label.new()
	ui.add_child(notice)
	notice.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	notice.add_theme_stylebox_override("normal", _style(Color("912e2a")))
	notice.add_theme_font_size_override("font_size", 21)
	notice.hide()
	get_viewport().size_changed.connect(_resize)
	_home()


func _style(c: Color, radius := 10) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = c
	style.set_corner_radius_all(radius)
	return style


func _size() -> Vector2:
	return get_viewport().get_visible_rect().size


func _resize() -> void:
	if screen == "home":
		_home()
	elif screen == "play":
		_hud()
	elif screen == "lobby":
		_lobby()
	elif screen == "pause":
		_pause_menu()
	elif screen == "settings":
		_settings()
	elif screen == "finish":
		_results()
	elif screen == "inspect":
		_inspection_ui()


func _page(next: String) -> void:
	if screen == "settings" and next != "settings" and _levels_changed:
		profile.save("user://pilot.cfg")
		_levels_changed = false
	screen = next
	for c in page.get_children():
		page.remove_child(c)
		c.queue_free()
	fields.clear()
	pads.clear()
	fingers.clear()
	if next != "play":
		audio.stop_engine()


func _place(node: Control, rect: Rect2) -> void:
	page.add_child(node)
	node.position = rect.position
	node.size = rect.size
	node.mouse_filter = Control.MOUSE_FILTER_IGNORE


func _panel(rect: Rect2, color := INK) -> void:
	var p := Panel.new()
	p.add_theme_stylebox_override("panel", _style(color, 13))
	_place(p, rect)


func _label(value: String, r: Rect2, px: int, tint := Color.WHITE, display := false, center := false) -> Label:
	var label := Label.new()
	label.text = value
	label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	if center:
		label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.add_theme_font_override("font", display_font if display else text_font)
	label.add_theme_color_override("font_color", tint)
	label.add_theme_font_size_override("font_size", px)
	label.add_theme_color_override("font_shadow_color", Color("08122377"))
	label.add_theme_constant_override("shadow_offset_y", 3)
	_place(label, r)
	return label


func _button(value: String, r: Rect2, action: Callable, primary := false, px := 30) -> Button:
	var b := Button.new()
	b.text = value
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_override("font", display_font)
	b.add_theme_font_size_override("font_size", px)
	b.add_theme_stylebox_override("normal", _style(ACCENT if primary else Color("243653f4")))
	b.add_theme_stylebox_override("hover", _style(Color("ebff8b") if primary else Color("384b69")))
	b.add_theme_stylebox_override("pressed", _style(CYAN))
	for key in ["font_color", "font_hover_color", "font_pressed_color"]:
		b.add_theme_color_override(key, BG if primary or key == "font_pressed_color" else Color.WHITE)
	b.pressed.connect(func() -> void:
		audio.event("click")
		action.call()
	)
	_place(b, r)
	b.mouse_filter = Control.MOUSE_FILTER_STOP
	return b


func _save(key: String, value: Variant) -> void:
	profile.set_value("driver", key, value)
	profile.save("user://pilot.cfg")


func _home() -> void:
	lan.leave()
	room = {}
	race = {}
	previous = {}
	_page("home")
	var size := _size()
	var x := size.x * 0.065
	var y := size.y * 0.5 - 276.0
	var gradient := Gradient.new()
	gradient.colors = PackedColorArray([Color("061121fa"), Color("08142bd5"), Color("070e2000")])
	gradient.offsets = PackedFloat32Array([0.0, 0.39, 1.0])
	var fade := GradientTexture2D.new()
	fade.gradient = gradient
	var veil := TextureRect.new()
	veil.texture = fade
	_place(veil, Rect2(0, 0, size.x * 0.62, size.y))
	_label("EL JADIDA     /     MAROC", Rect2(x, y, 360, 32), 19, CYAN)
	_label("ZANQA", Rect2(x, y+11, 470, 156), 146, Color.WHITE, true)
	_label("RUSH", Rect2(x, y+119, 416, 156), 146, ACCENT, true)
	_label("La Corniche    /    1,91 km    /    2 tours", Rect2(x, y+299, 470, 36), 20)
	var offset := 0.0
	if city_sim.points.size() > 1:
		_button("EL JADIDA  /  VILLE", Rect2(x, y+356, 360, 64), _city_race, true, 34)
		offset = 74.0
	_button("COURSE RAPIDE", Rect2(x, y+356+offset, 360, 68), _solo, offset == 0.0, 34)
	_button("MULTIJOUEUR    /    WI-FI", Rect2(x, y+438+offset, 360, 68), _connect_menu)
	var best := float(profile.get_value("driver", "best", 0.0))
	if best > 0:
		_label("RECORD     "+_time(best), Rect2(x, y+517+offset, 360, 36), 20, CYAN)
	_button("RÉGLAGES", Rect2(size.x-443, 28, 139, 52), _settings, false, 23)
	_button("COMMANDES", Rect2(size.x-291, 28, 144, 52), _guide, false, 23)
	_button("MUET" if muted else "SON", Rect2(size.x-134, 28, 103, 52), _mute, false, 23)
	var left := size.x * 0.68 - 185.0
	_panel(Rect2(left, size.y-105, 370, 80))
	for i in sim.colors.size():
		var c: String = sim.colors[i]
		var b := _button("", Rect2(left+14+i*58, size.y-88, 46, 46), _paint.bind(c))
		var circle := _style(Color(c), 23)
		if paint == c:
			circle.set_border_width_all(4)
			circle.border_color = Color.WHITE
		for style in ["normal", "pressed", "hover"]:
			b.add_theme_stylebox_override(style, circle)


func _mute() -> void:
	muted = not muted
	audio.mute(muted)
	_save("silent", muted)
	if screen == "settings":
		_settings()
	else:
		_home()


func _paint(c: String) -> void:
	paint = c
	_save("paint", c)
	_home()


func _dialog(title: String, height: int) -> Vector2:
	var pos := (_size() - Vector2(552, height)) * 0.5
	_panel(Rect2(Vector2.ZERO, _size()), Color("0309138c"))
	_panel(Rect2(pos, Vector2(552, height)), BG)
	_label(title, Rect2(pos + Vector2(32, 18), Vector2(488, 70)), 53, ACCENT, true)
	return pos + Vector2(32, 0)


func _level_row(key: String, title: String, p: Vector2) -> void:
	_label(title, Rect2(p.x, p.y, 380, 34), 22)
	var amount := _label("", Rect2(p.x+390, p.y, 98, 34), 22, CYAN, false, true)
	var slider := HSlider.new()
	slider.step = 5
	slider.value = levels[key] * 100.0
	amount.text = "%d %%" % slider.value
	_place(slider, Rect2(p.x, p.y+31, 488, 48))
	slider.mouse_filter = Control.MOUSE_FILTER_STOP
	slider.value_changed.connect(func(value: float) -> void:
		levels[key] = value / 100.0
		amount.text = "%d %%" % value
		audio.set_levels(levels.engine, levels.effects)
		profile.set_value("driver", key, levels[key])
		_levels_changed = true
	)
	fields[key] = slider


func _settings() -> void:
	_page("settings")
	var p := _dialog("SON ET EFFETS", 512)
	_level_row("engine", "Moteurs", p + Vector2(0, 91))
	_level_row("effects", "Route, pneus et chocs", p + Vector2(0, 175))
	_level_row("shake", "Secousses de caméra", p + Vector2(0, 259))
	_button("ACTIVER LE SON" if muted else "COUPER LE SON", Rect2(p.x,p.y+350,488,58),_mute)
	_button("RETOUR", Rect2(p.x,p.y+424,488,58), _close_settings, true)


func _close_settings() -> void:
	if race.is_empty():
		_home()
	else:
		_pause_menu()


func _guide() -> void:
	_page("guide")
	var p := _dialog("COMMANDES", 474)
	var rows := ["Tourner        Q / D, A / D ou flèches", "Accélérer     Z, W ou haut", "Freiner         S ou bas", "Déraper       Espace + direction", "Nitro             Maj ou N", "Menu           Échap"]
	for i in rows.size():
		_label(rows[i], Rect2(p.x,p.y+96+i*37,485,36), 21)
	_label("Vise les losanges turquoise pour la nitro.", Rect2(p.x,p.y+330,485,38), 21, CYAN)
	_button("RETOUR", Rect2(p.x,p.y+389,488,58), _home, true)


func _field(placeholder: String, value: String, rect: Rect2) -> LineEdit:
	var field := LineEdit.new()
	field.placeholder_text = placeholder
	field.text = value
	field.max_length = 32
	field.add_theme_font_size_override("font_size", 23)
	_place(field, rect)
	field.mouse_filter = Control.MOUSE_FILTER_STOP
	return field


func _connect_menu() -> void:
	_page("connect")
	var p := _dialog("ENTRE AMIS", 524)
	var nickname := _field("Pseudo", profile.get_value("driver", "name", ""), Rect2(p.x,p.y+105,488,57))
	_button("CRÉER UN SALON", Rect2(p.x,p.y+175,488,60), _open.bind(true), true)
	var address := _field("IP de l’hôte", profile.get_value("driver", "ip", ""), Rect2(p.x,p.y+280,488,57))
	address.virtual_keyboard_type = LineEdit.KEYBOARD_TYPE_NUMBER_DECIMAL
	fields = {"nickname": nickname, "address": address}
	_button("REJOINDRE", Rect2(p.x,p.y+350,488,60), _open.bind(false))
	_button("RETOUR", Rect2(p.x,p.y+427,488,56), _home)


func _open(host: bool) -> void:
	var nickname: String = fields.nickname.text.strip_edges().left(20)
	var ip: String = fields.address.text.strip_edges()
	_save("name", nickname)
	if host:
		lan.host_room(nickname, paint)
	else:
		_save("ip", ip)
		_page("joining")
		var p := _dialog("CONNEXION…", 197)
		_button("ANNULER", Rect2(p.x,p.y+103,488,61), _home)
		lan.join_room(ip, nickname, paint)


func _error(message: String) -> void:
	_home()
	notice.text = message
	notice.size = Vector2(920, 56)
	notice.position = Vector2((_size().x-920)*0.5, _size().y-64)
	notice_until = Time.get_ticks_msec()+4000
	notice.show()


func _lobby() -> void:
	_page("lobby")
	var p := _dialog("SALON WI-FI", 530)
	var host: bool = room.id == room.host
	var ip := "IP de l’hôte     " + "   /   ".join(lan.local_ips()) if host else "En attente du départ…"
	_label(ip, Rect2(p.x,p.y+87,480,60), 20, CYAN)
	for i in room.players.size():
		var driver: Dictionary = room.players[i]
		_label(str(i+1)+"     "+driver.name+("   • Hôte" if i == 0 else ""), Rect2(p.x,p.y+159+i*46,480,42), 23, Color(driver.color))
	if host and room.players.size() >= 2:
		_button("LANCER LA COURSE", Rect2(p.x,p.y+362,488,61), lan.start_race, true)
	elif host:
		_label("Partage ton adresse IP avec tes amis.", Rect2(p.x,p.y+368,488,42), 20)
	_button("QUITTER LE SALON", Rect2(p.x,p.y+439,488,56), _home)


func _network(packet: Dictionary) -> void:
	var same_round: bool = not room.is_empty() and packet.round == room.round
	room = packet
	if packet.state == null:
		race = {}
		_lobby()
		return
	if race.is_empty() or not same_round:
		_begin(packet.state, packet.id)
	else:
		previous = race
		race = packet.state
		packet_time = Time.get_ticks_msec()
		if race.phase == "finished" and screen != "inspect" and not fields.has("replay"):
			_results()


func _solo() -> void:
	var players := [{"id":"me", "name":"Toi", "color":paint, "bot":false}]
	var other := sim.colors.duplicate()
	other.erase(paint)
	for i in 3:
		players.append({"id":str(i), "name":["Inès", "Amine", "Yanis"][i], "color":other[i], "bot":true})
	_begin(sim.create(players), "me")


func _city_race() -> void:
	if not scenery.load_city():
		_error("Décor de la ville manquant. Exécute node tools/bake.mjs puis relance le jeu.")
		return
	_begin(city_sim.create(sim, paint), "me")


func _restart() -> void:
	if race.has("city"):
		_city_race()
	else:
		_solo()


func _begin(state: Dictionary, id: String) -> void:
	player = id
	race = state
	previous = {}
	audio.reset_race()
	boosting = false
	last_cue = ""
	last_tile = -1
	tile_at = -1.0
	map_open = false
	last_city_passed = false
	_hud()


func _hud() -> void:
	_page("play")
	var size := _size()
	_panel(Rect2(30,26,286,82))
	fields.rank = _label("", Rect2(49,28,90,72),52,ACCENT,true)
	fields.lap = _label("", Rect2(141,34,166,29),17,CYAN)
	fields.sector = _label("", Rect2(141,65,170,31),20)
	_panel(Rect2(size.x-316,26,202,63))
	fields.time = _label("", Rect2(size.x-316,24,202,63),38,Color.WHITE,true,true)
	_button("II", Rect2(size.x-101,26,68,64), _pause_menu)
	fields.signal_text = _label("", Rect2(0,size.y*0.21,size.x,156),116,ACCENT,true,true)
	fields.hint = _label("", Rect2(0,size.y*0.17,size.x,48),23,Color.WHITE,false,true)
	var y := size.y-(271 if show_touch else 166)
	_panel(Rect2(size.x-248,y,217,134))
	fields.speed = _label("", Rect2(size.x-234,y+4,190,78),56,Color.WHITE,true,true)
	_panel(Rect2(size.x-231,y+82,180,14), Color("364561"))
	var gauge := ColorRect.new()
	gauge.color = CYAN
	_place(gauge, Rect2(size.x-231,y+82,180,14))
	fields.gauge = gauge
	_label("N I T R O", Rect2(size.x-230,y+99,180,27),15,CYAN,false,true)
	if show_touch:
		var actions := ["left","right","drift","nitro","brake","gas"]
		for i in actions.size():
			var x := 26.0+i*137.0 if i < 2 else size.x-548.0+(i-2)*132
			var rect := Rect2(x,size.y-124,119,106)
			pads[actions[i]] = rect
			_panel(rect, ACCENT if i==5 else INK)
			_label(["<",">","DRIFT","NITRO","FREIN","GAZ"][i],rect,33,BG if i==5 else Color.WHITE,true,true)
	else:
		_panel(Rect2(32,size.y-87,670,55))
		_label("Z / S   Gaz et frein       Q / D   Direction       Espace   Drift       Maj   Nitro", Rect2(50,size.y-87,650,55),18)
	if race.has("city"):
		var map := preload("res://city_map.gd").new()
		map.network = city_sim
		map.overview = map_open
		var dimension := minf(size.x*0.76,size.y*0.74) if map_open else 164.0
		var origin := (size-Vector2.ONE*dimension)*0.5 if map_open else Vector2(31,size.y-(310.0 if show_touch else 275.0))
		var viewport := Control.new()
		viewport.clip_contents = true
		_place(viewport, Rect2(origin,Vector2.ONE*dimension))
		viewport.add_child(map)
		map.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		map.mouse_filter = Control.MOUSE_FILTER_IGNORE
		fields.city_map = map
		_label("© OpenStreetMap · ODbL", Rect2(31,111,240,28), 14)
		_button("M", Rect2(249,114,66,44), _toggle_city_map, map_open, 24)


func _toggle_city_map() -> void:
	map_open = not map_open
	_hud()


func _pause_menu() -> void:
	lan.input_controls({})
	_page("pause")
	var p := _dialog("PAUSE" if room.is_empty() else "COURSE EN COURS", 505)
	if not room.is_empty():
		_label("La partie continue pour les autres pilotes.",Rect2(p.x,p.y+106,488,54),20)
	else:
		_button("NOUVEAUX POINTS" if race.has("city") else "RECOMMENCER", Rect2(p.x,p.y+105,488,60),_restart)
	_button("REPRENDRE", Rect2(p.x,p.y+180,488,60),_hud,true)
	_button("SON ET EFFETS", Rect2(p.x,p.y+255,488,60),_settings)
	_button("VOIR LES DÉGÂTS", Rect2(p.x,p.y+330,488,60),_inspect)
	_button("QUITTER LA COURSE", Rect2(p.x,p.y+405,488,60),_home)


func _time(t: float) -> String:
	var ms := maxi(0, roundi(t*1000))
	return "%02d:%02d.%03d" % [floori(ms/60000.0),floori(ms/1000.0)%60,ms%1000]


func _results() -> void:
	var first := screen != "finish" and not (screen == "inspect" and inspect_from == "finish")
	_page("finish")
	if first:
		audio.event("finish")
	if race.has("city"):
		var p := _dialog("RETOUR VALIDÉ", 424)
		_label("Point B validé · Retour au point A", Rect2(p.x,p.y+99,490,48),20,CYAN)
		_label("CHRONO   "+_time(race.cars[0].finish), Rect2(p.x,p.y+148,488,64),34,Color.WHITE,true)
		_button("NOUVEAUX POINTS", Rect2(p.x,p.y+239,488,62), _city_race,true)
		_button("MENU PRINCIPAL", Rect2(p.x,p.y+322,488,62), _home)
		fields.replay = true
		return
	var order: Array = sim.order(race.cars)
	var p := _dialog("VICTOIRE !" if order[0].id == player and order[0].finish != null else "ARRIVÉE", 586)
	for i in order.size():
		var car: Dictionary = order[i]
		var pending := "Hors délai" if race.phase == "finished" else "En piste"
		var label := pending if car.finish == null else _time(car.finish)
		_label(str(i+1)+"     "+car.name,Rect2(p.x,p.y+107+i*47,325,44),22,Color(car.color))
		_label(label,Rect2(p.x+337,p.y+107+i*47,160,44),25,Color.WHITE,true)
		if car.id == player and car.finish != null:
			var best := float(profile.get_value("driver","best",0))
			if best == 0 or car.finish < best:
				_save("best", car.finish)
	_label("Record personnel    "+_time(profile.get_value("driver","best",0)),Rect2(p.x,p.y+291,480,47),21,CYAN)
	if room.is_empty():
		_button("REVANCHE",Rect2(p.x,p.y+354,488,60),_solo,true)
	elif race.phase=="finished" and room.host==player and room.players.size()>1:
		_button("REVANCHE",Rect2(p.x,p.y+354,488,60),lan.start_race,true)
	else:
		_label("En attente des autres pilotes…", Rect2(p.x,p.y+354,488,60),21)
	if race.phase == "finished":
		fields.replay = true
	_button("VOIR LES DÉGÂTS",Rect2(p.x,p.y+428,488,58),_inspect)
	_button("MENU PRINCIPAL",Rect2(p.x,p.y+500,488,58),_home)


func _inspect() -> void:
	inspect_from = screen
	inspect_id = player
	_select_driver(0)
	_inspection_ui()


func _select_driver(step: int) -> void:
	var i: int = race.cars.find_custom(func(c: Dictionary) -> bool: return c.id == inspect_id)
	var car: Dictionary = race.cars[posmod(maxi(i,0)+step,race.cars.size())]
	inspect_id = car.id
	var zone: int = car.dents.find(car.dents.max())
	inspect_angle = [0.83,0.47,-0.83,2.32,2.65,-2.32,1.08,1.57,2.05,-1.08,-1.57,-2.05][zone]
	target_angle = inspect_angle


func _close_inspection() -> void:
	if inspect_from == "finish" or race.phase == "finished":
		_results()
	else:
		_pause_menu()


func _inspection_ui() -> void:
	_page("inspect")
	drag_index = -1
	var size := _size()
	var middle := size.x * 0.5
	_panel(Rect2(35,27,516,90))
	_label("ÉTAT DE LA VOITURE",Rect2(55,35,458,31),16,CYAN)
	fields.damage = _label("",Rect2(55,66,490,40),21)
	_button("RETOUR",Rect2(size.x-192,27,156,60),_close_inspection)
	_button("<",Rect2(35,size.y*0.5-39,70,78),func() -> void: target_angle -= PI*0.25)
	_button(">",Rect2(size.x-105,size.y*0.5-39,70,78),func() -> void: target_angle += PI*0.25)
	_panel(Rect2(middle-234,size.y-118,468,91))
	fields.driver_count = _label("",Rect2(middle-150,size.y-109,300,25),16,CYAN,false,true)
	fields.driver_name = _label("",Rect2(middle-150,size.y-83,300,42),26,Color.WHITE,false,true)
	fields.driver_name.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	_button("<",Rect2(middle-222,size.y-105,62,65),_select_driver.bind(-1))
	_button(">",Rect2(middle+160,size.y-105,62,65),_select_driver.bind(1))


func _show_damage(dt: float) -> void:
	var i: int = race.cars.find_custom(func(c: Dictionary) -> bool: return c.id == inspect_id)
	if i < 0: # The selected peer left during a LAN session.
		_select_driver(0)
		i = 0
	var car: Dictionary = race.cars[i]
	var worst: int = car.dents.max()
	var glass: int = car.glass.size()-car.glass.count(0)
	var status := "Tôle enfoncée" if worst > 60 else ("Carrosserie marquée" if worst > 0 else "Carrosserie intacte")
	if glass > 0:
		status += " · 1 vitrage touché" if glass == 1 else " · %d vitrages touchés" % glass
	fields.damage.text = status
	fields.driver_count.text = "PILOTE  %d / %d" % [i+1,race.cars.size()]
	fields.driver_name.text = car.name
	fields.driver_name.modulate = Color(car.color)
	inspect_angle = lerpf(inspect_angle, target_angle, 1.0-exp(-dt*13.0))
	scenery.update_view([],{},paint,race.time,0.0,{"car":car,"angle":inspect_angle})


func _input(e: InputEvent) -> void:
	if screen == "inspect":
		if e is InputEventKey and e.pressed:
			match e.keycode:
				KEY_LEFT: target_angle -= PI*0.25
				KEY_RIGHT: target_angle += PI*0.25
				KEY_UP: _select_driver(-1)
				KEY_DOWN: _select_driver(1)
				KEY_ESCAPE: _close_inspection()
		elif e is InputEventScreenTouch:
			drag_index = e.index if e.pressed else -1
		elif e is InputEventScreenDrag and drag_index == e.index:
			target_angle += e.relative.x*6.0/_size().x
		elif e is InputEventMouseMotion and e.button_mask & MOUSE_BUTTON_MASK_LEFT and drag_index < 0:
			target_angle += e.relative.x*6.0/_size().x
		return
	if e is InputEventKey and e.pressed and not e.echo:
		if e.keycode == KEY_ESCAPE:
			if screen == "play" and map_open:
				_toggle_city_map()
			elif screen == "play":
				_pause_menu()
			elif screen == "pause":
				_hud()
			elif screen == "settings":
				_close_settings()
			else:
				_home()
		elif e.keycode == KEY_ENTER and screen == "home":
			_solo()
		elif e.keycode == KEY_M and screen == "play" and race.has("city"):
			_toggle_city_map()
	if (e is InputEventScreenTouch or e is InputEventScreenDrag) and screen == "play":
		fingers.erase(e.index)
		if e is InputEventScreenDrag or e.pressed:
			for key: String in pads:
				if pads[key].has_point(e.position):
					fingers[e.index] = key


func _controls() -> Dictionary:
	var pressed := fingers.values()
	var left := "left" in pressed or Input.is_key_pressed(KEY_LEFT) or Input.is_key_pressed(KEY_Q) or Input.is_key_pressed(KEY_A)
	var right := "right" in pressed or Input.is_key_pressed(KEY_RIGHT) or Input.is_key_pressed(KEY_D)
	return {
		"steer": float(right) - float(left),
		"gas": "gas" in pressed or Input.is_key_pressed(KEY_UP) or Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_Z),
		"brake": "brake" in pressed or Input.is_key_pressed(KEY_DOWN) or Input.is_key_pressed(KEY_S),
		"drift": "drift" in pressed or Input.is_key_pressed(KEY_SPACE),
		"nitro": "nitro" in pressed or Input.is_key_pressed(KEY_SHIFT) or Input.is_key_pressed(KEY_N)
	}


func _physics_process(_dt: float) -> void:
	var on_podium := screen == "finish" or (screen == "inspect" and inspect_from == "finish")
	if on_podium and room.is_empty() and race.phase != "finished":
		sim.step(race, {}, 1.0/60.0)
		if race.phase == "finished" and screen == "finish":
			_results()
		return
	if screen != "play":
		return
	var controls := _controls()
	if race.has("city"):
		city_sim.step(race, controls, 1.0/60.0)
	elif room.is_empty():
		sim.step(race, {player: controls}, 1.0/60.0)
	else:
		lan.input_controls(controls)


func _process(_delta: float) -> void:
	if notice != null and notice.visible and Time.get_ticks_msec() > notice_until:
		notice.hide()
	if race.is_empty():
		scenery.update_view([], {}, paint)
		return
	if screen == "inspect":
		_show_damage(_delta)
		return
	var cars: Array = race.cars
	var view_time: float = race.time
	if not previous.is_empty() and race.phase == "race":
		var t := clampf((Time.get_ticks_msec()-packet_time)/50.0,0.0,1.0)
		view_time = lerpf(previous.time, race.time, t)
		cars = race.cars.duplicate(true)
		for car: Dictionary in cars:
			for old: Dictionary in previous.cars:
				if old.id == car.id and car.finish == null:
					for k in ["s","x","turn","vx","yawKick"]:
						car[k] = lerpf(old[k],car[k],t)
	var me: Dictionary = {}
	for c: Dictionary in cars:
		if c.id == player:
			me = c
	if me.is_empty():
		return
	var city: Dictionary = race.get("city",{})
	var viewing_city := not city.is_empty()
	if viewing_city:
		city = city.duplicate()
		city.target = city_sim.target(city)
	scenery.update_view(cars, me, paint, view_time, levels.shake, {}, city)
	if screen != "play":
		return
	if me.finish != null:
		_results()
		return
	var cue := str(ceili(-race.time)) if race.time < 0 else ("YALLAH !" if race.time < 0.85 else "")
	if cue != last_cue and not cue.is_empty():
		audio.event("count" if race.time < 0 else "go")
	last_cue = cue
	if boosting != me.boost and me.boost:
		audio.event("boost")
	boosting = me.boost
	if me.tile != last_tile:
		tile_at = race.time + 1
		last_tile = me.tile
	audio.drive(cars, me, view_time, sim.length)
	fields.signal_text.text = cue
	fields.hint.text = "ZELLIGE    +6 NITRO" if race.time >= 0 and tile_at > race.time else ("Vise les losanges turquoise !" if race.time > 2 and race.time < 6 else "")
	var heavy: bool = me.impact != null and me.impact.power >= 0.7 and race.time - me.impact.at < 0.65
	if heavy:
		fields.hint.text = "CHOC VIOLENT"
	fields.hint.modulate = Color("ffbe83") if heavy else CYAN
	fields.speed.text = "%d KM/H" % roundi(me.v*3.6)
	fields.time.text = _time(race.time)
	fields.gauge.size.x = me.charge * 1.8
	if viewing_city:
		if city.passed and not last_city_passed:
			audio.event("lap")
			last_city_passed = true
		fields.hint.text = "Frein maintenu pour reculer" if race.time > 2 and race.time < 6 else ""
		fields.sector.text = "%d m" % roundi(Vector2(me.cityX,me.cityZ).distance_to(city.target))
		fields.lap.text = "Retour au départ" if city.passed else "Point de passage"
		fields.rank.text = "A" if city.passed else "B"
		fields.city_map.update_map(me, city)
		return
	fields.sector.text = sim.sector(maxf(0,me.s))
	fields.lap.text = "TOUR   %d / 2" % (2 if me.s >= sim.length else 1)
	fields.rank.text = "%d/%d" % [sim.order(cars).find(me)+1,cars.size()]


func _notification(what: int) -> void:
	if not is_node_ready():
		return
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT or what == NOTIFICATION_APPLICATION_PAUSED:
		fingers.clear()
		if screen == "play":
			_pause_menu()
	elif what == NOTIFICATION_WM_GO_BACK_REQUEST:
		match screen:
			"home": get_tree().quit()
			"play": _pause_menu()
			"pause": _hud()
			"settings": _close_settings()
			"inspect": _close_inspection()
			_: _home()
