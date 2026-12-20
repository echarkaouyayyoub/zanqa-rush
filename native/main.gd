extends Node3D
## One urban racing mode. Every pilot is free to choose a different street route.
const BG := Color("101a26")
const ACCENT := Color("d6ff42")
const CYAN := Color("69e6ef")
const MUTED := Color("9db0c0")
const INK := Color("0b1623ee")
const MODEL_IDS := ["golf","m3","mustang"]
const QUALITY_IDS := ["auto","high","balanced"]
const QUALITY_NAMES := ["Automatique","Élevé","Équilibré"]
const RECORD_FIELDS := ["outbound","return","total"]
const MODEL_NAMES := ["Volkswagen Golf GTI VII","BMW M3 E46","Ford Mustang GT"]
var sim := preload("res://race_sim.gd").new(false)
var city_sim := preload("res://city_sim.gd").new()
var scenery := preload("res://scenery.gd").new()
var audio := preload("res://sound.gd").new()
var ui := CanvasLayer.new()
var page := Control.new()
var city_data: Dictionary = {}
var race: Dictionary = {}
var paint: String = sim.colors[0]
var model := "golf"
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
var last_city_passed := false
var goal_ack_until := -1.0
var show_touch := false
var map_open := false
var hud_tick := 0.0
var last_result_phase := ""
var result_saved := false
var start_best: Dictionary = {}
var quality := "auto"
var pad_cache := {}


func _ready() -> void:
	get_tree().quit_on_go_back = false
	Engine.max_fps = 60
	add_child(ui)
	ui.add_child(page)
	page.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	page.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if not FileAccess.file_exists("res://generated/coast.zrb") or not FileAccess.file_exists("res://generated/city.json"):
		_missing_data()
		return
	var data: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://generated/city.json"))
	if not data is Dictionary or not data.has("edges") or data.edges.is_empty():
		_missing_data()
		return
	city_data = data
	city_sim.setup(city_data)
	if city_sim.points.size() < 2:
		_missing_data()
		return
	display_font.data = FileAccess.get_file_as_bytes("res://generated/display.bin")
	text_font.data = FileAccess.get_file_as_bytes("res://generated/text.bin")
	profile.load("user://pilot.cfg")
	var stored_model: String = profile.get_value("driver", "model", "golf")
	if stored_model in MODEL_IDS:
		model = stored_model
	var saved: String = profile.get_value("driver", "paint", paint)
	if saved in sim.colors:
		paint = saved
	muted = profile.get_value("driver", "silent", false)
	show_touch = DisplayServer.is_touchscreen_available() or OS.has_feature("mobile")
	add_child(scenery)
	add_child(audio)
	for key: String in levels:
		levels[key] = clampf(float(profile.get_value("driver", key, levels[key])), 0.0, 1.0)
	audio.set_levels(levels.engine, levels.effects)
	audio.mute(muted)
	scenery.setup(sim, city_sim)
	var stored_quality: Variant = profile.get_value("driver","quality","auto")
	if stored_quality in QUALITY_IDS:
		quality = stored_quality
	scenery.set_quality(quality)
	get_viewport().size_changed.connect(_resize)
	_home()


func _missing_data() -> void:
	screen = "error"
	var missing := Label.new()
	missing.text = "Carte de la ville indisponible.\nExécute node tools/bake.mjs puis relance ZANQA RUSH."
	missing.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	missing.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	missing.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	page.add_child(missing)
	set_process(false)
	set_physics_process(false)


func _style(c: Color, radius := 12, border := Color.TRANSPARENT) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = c
	style.set_corner_radius_all(radius)
	if border.a > 0.0:
		style.border_color = border
		style.set_border_width_all(1)
	return style


func _size() -> Vector2:
	return get_viewport().get_visible_rect().size


func _resize() -> void:
	match screen:
		"home": _home()
		"play": _hud()
		"pause": _pause_menu()
		"settings": _settings()
		"finish": _results()
		"guide": _guide()


func _page(next: String) -> void:
	if screen == "settings" and next != "settings" and _levels_changed:
		profile.save("user://pilot.cfg")
		_levels_changed = false
	screen = next
	for c in page.get_children():
		page.remove_child(c)
		c.queue_free()
	fields.clear()
	pad_cache.clear()
	pads.clear()
	fingers.clear()
	if next != "play":
		audio.stop_engine()


func _place(node: Control, rect: Rect2) -> void:
	page.add_child(node)
	node.position = rect.position
	node.size = rect.size
	node.mouse_filter = Control.MOUSE_FILTER_IGNORE


func _panel(rect: Rect2, color := INK, radius := 13) -> Panel:
	var p := Panel.new()
	p.add_theme_stylebox_override("panel", _style(color, radius, Color("c0e8ff19")))
	_place(p, rect)
	return p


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
	label.add_theme_constant_override("shadow_offset_y", 2)
	_place(label, r)
	return label


func _button(value: String, r: Rect2, action: Callable, primary := false, px := 27) -> Button:
	var b := Button.new()
	b.text = value
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_override("font", display_font)
	b.add_theme_font_size_override("font_size", px)
	b.add_theme_stylebox_override("normal", _style(ACCENT if primary else Color("203142ef"), 10, Color("d8edff20")))
	b.add_theme_stylebox_override("hover", _style(Color("e9ff86") if primary else Color("344c60")))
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
	race = {}
	map_open = false
	_page("home")
	var size := _size()
	var x := size.x * 0.062
	var y := maxf(74.0, size.y * 0.5 - 248.0)
	var gradient := Gradient.new()
	gradient.colors = PackedColorArray([Color("081421ff"), Color("0e1e2ce4"), Color("08142100")])
	gradient.offsets = PackedFloat32Array([0.0, 0.46, 1.0])
	var fade := GradientTexture2D.new()
	fade.gradient = gradient
	var veil := TextureRect.new()
	veil.texture = fade
	_place(veil, Rect2(0, 0, size.x * 0.68, size.y))
	_label("EL JADIDA  /  MAROC", Rect2(x,y,395,34), 18, CYAN)
	_label("ZANQA", Rect2(x,y+13,530,144), 136, Color.WHITE, true)
	_label("RUSH", Rect2(x,y+111,460,144), 136, ACCENT, true)
	_label("COURSE EN VILLE", Rect2(x,y+260,420,44), 32, Color.WHITE, true)
	_label("A → B → A   ·   4 pilotes", Rect2(x,y+305,460,38), 20, MUTED)
	_label("Choisis tes rues. Rejoins les deux balises.", Rect2(x,y+342,474,33), 16, MUTED)
	_button("LANCER LA COURSE", Rect2(x,y+393,380,70), _solo, true, 34)
	var control_width := 300.0
	_button("COMMANDES", Rect2(size.x-control_width-42,28,146,50), _guide, false, 24)
	_button("RÉGLAGES", Rect2(size.x-178,28,146,50), _settings, false, 24)
	var left := size.x - 444.0
	var top := size.y - 184.0
	_panel(Rect2(left,top,412,154))
	_label("VOITURE", Rect2(left+17,top+6,360,26),14,CYAN)
	var selector := OptionButton.new()
	selector.focus_mode = Control.FOCUS_NONE
	selector.add_theme_font_override("font",text_font)
	selector.add_theme_font_size_override("font_size",18)
	selector.add_theme_stylebox_override("normal",_style(Color("233546")))
	for i in MODEL_IDS.size():
		selector.add_item(MODEL_NAMES[i],i)
	selector.select(MODEL_IDS.find(model))
	_place(selector,Rect2(left+15,top+35,382,48))
	selector.mouse_filter = Control.MOUSE_FILTER_STOP
	fields.vehicle = selector
	selector.item_selected.connect(func(i: int) -> void:
		model = MODEL_IDS[i]
		_save("model",model)
	)
	for i in sim.colors.size():
		var c: String = sim.colors[i]
		var b := _button("", Rect2(left+17+i*63,top+95,46,46), _paint.bind(c))
		var circle := _style(Color(c), 23)
		if paint == c:
			circle.set_border_width_all(4)
			circle.border_color = Color.WHITE
		for style in ["normal", "pressed", "hover"]:
			b.add_theme_stylebox_override(style,circle)
	_label("© OpenStreetMap contributors · ODbL",Rect2(size.x-394,size.y-26,365,22),12,MUTED)
	_label("ENTRÉE  POUR  JOUER",Rect2(x,size.y-45,410,24),14,MUTED)


func _paint(c: String) -> void:
	paint = c
	_save("paint",c)
	_home()


func _dialog(title: String, height: int) -> Vector2:
	var pos := (_size()-Vector2(560,height))*0.5
	_panel(Rect2(Vector2.ZERO,_size()), Color("030a14b9"), 0)
	_panel(Rect2(pos,Vector2(560,height)),BG,18)
	_label(title,Rect2(pos+Vector2(32,19),Vector2(496,64)),48,Color.WHITE,true)
	return pos+Vector2(32,0)


func _level_row(key: String, title: String, p: Vector2) -> void:
	_label(title,Rect2(p.x,p.y,380,34),21)
	var amount := _label("",Rect2(p.x+390,p.y,100,34),20,CYAN,false,true)
	var slider := HSlider.new()
	slider.step = 5
	slider.value = levels[key]*100.0
	amount.text = "%d %%" % slider.value
	_place(slider,Rect2(p.x,p.y+31,496,43))
	slider.mouse_filter = Control.MOUSE_FILTER_STOP
	slider.value_changed.connect(func(value: float) -> void:
		levels[key] = value/100.0
		amount.text = "%d %%" % value
		audio.set_levels(levels.engine,levels.effects)
		profile.set_value("driver",key,levels[key])
		_levels_changed = true
	)
	fields[key] = slider


func _settings() -> void:
	_page("settings")
	var p := _dialog("RÉGLAGES",558)
	_level_row("engine","Moteurs",p+Vector2(0,88))
	_level_row("effects","Route, pneus et chocs",p+Vector2(0,166))
	_level_row("shake","Secousses de caméra",p+Vector2(0,244))
	_label("Détail graphique",Rect2(p.x,p.y+325,235,37),20)
	var selector := OptionButton.new()
	selector.focus_mode = Control.FOCUS_NONE
	selector.add_theme_font_override("font",text_font)
	selector.add_theme_font_size_override("font_size",18)
	selector.add_theme_stylebox_override("normal",_style(Color("233546")))
	for i in QUALITY_IDS.size():
		selector.add_item(QUALITY_NAMES[i],i)
	selector.select(QUALITY_IDS.find(quality))
	_place(selector,Rect2(p.x+242,p.y+320,254,47))
	selector.mouse_filter = Control.MOUSE_FILTER_STOP
	fields.quality = selector
	selector.item_selected.connect(func(i: int) -> void:
		if i>=0 and i<QUALITY_IDS.size():
			quality = QUALITY_IDS[i]
			scenery.set_quality(quality)
			profile.set_value("driver","quality",quality)
			_levels_changed = true
	)
	_button("ACTIVER LE SON" if muted else "COUPER LE SON",Rect2(p.x,p.y+389,496,53),_mute)
	_button("RETOUR",Rect2(p.x,p.y+462,496,56),_close_settings,true)


func _mute() -> void:
	muted = not muted
	audio.mute(muted)
	_save("silent",muted)
	_settings()


func _close_settings() -> void:
	if race.is_empty():
		_home()
	else:
		_pause_menu()


func _guide() -> void:
	_page("guide")
	var p := _dialog("COMMANDES",488)
	var rows := ["Direction              Q / D ou flèches","Accélérer             Z / W ou ↑","Freiner / reculer   S ou ↓ (à l’arrêt)","Frein à main         Espace","Nitro                      Maj ou N","Carte / Pause        M / Échap"]
	for i in rows.size():
		_label(rows[i],Rect2(p.x,p.y+95+i*37,496,36),20)
	_label("Atteins B, puis reviens à A avant les autres.",Rect2(p.x,p.y+327,496,42),19,CYAN)
	_button("RETOUR",Rect2(p.x,p.y+407,496,56),_home,true)


func _solo() -> void:
	var old: Dictionary = race.get("city",{})
	var state := city_sim.create(sim,paint,Callable(),model,3)
	for attempt in 2:
		if old.is_empty() or old.from != state.city.from or old.to != state.city.to:
			break
		state = city_sim.create(sim,paint,Callable(),model,3)
	_begin(state)


func _retry() -> void:
	var course: Dictionary = race.city.duplicate()
	_begin(city_sim.create(sim,paint,Callable(),model,3,course))


func _begin(state: Dictionary) -> void:
	race = state
	audio.reset_race()
	boosting = false
	last_cue = ""
	last_city_passed = false
	goal_ack_until = -1.0
	map_open = false
	hud_tick = 0.0
	last_result_phase = ""
	result_saved = false
	start_best = _normalise_record(profile.get_value("driver",_record_key(),{}))
	_hud()


func _hud() -> void:
	_page("play")
	var size := _size()
	_panel(Rect2(24,24,318,84))
	fields.rank = _label("",Rect2(40,26,94,76),52,ACCENT,true,true)
	fields.leg = _label("OBJECTIF  /  B",Rect2(143,33,183,28),16,CYAN)
	fields.sector = _label("",Rect2(143,61,183,34),17)
	_panel(Rect2(size.x-300,24,196,64))
	fields.time = _label("00:00.000",Rect2(size.x-294,23,184,67),38,Color.WHITE,true,true)
	_button("II",Rect2(size.x-91,24,66,64),_pause_menu)
	fields.signal_text = _label("",Rect2(0,size.y*0.22,size.x,141),108,ACCENT,true,true)
	fields.hint = _label("",Rect2(0,size.y*0.15,size.x,48),21,CYAN,false,true)

	var bottom := size.y - (133.0 if show_touch else 32.0)
	_panel(Rect2(size.x-248,bottom-137,222,137))
	fields.speed = _label("",Rect2(size.x-234,bottom-137,140,74),62,Color.WHITE,true,true)
	fields.unit = _label("KM/H",Rect2(size.x-100,bottom-104,72,36),22,CYAN,true,true)
	_label("NITRO",Rect2(size.x-231,bottom-58,180,27),15,CYAN)
	_panel(Rect2(size.x-231,bottom-27,188,12),Color("344756"),4)
	var gauge := ColorRect.new()
	gauge.color = CYAN
	_place(gauge,Rect2(size.x-231,bottom-27,188,12))
	fields.gauge = gauge

	if show_touch:
		var actions := ["left","right","drift","nitro","brake","gas"]
		var labels := ["‹","›","DRIFT","NITRO","FREIN","GAZ"]
		var gap := 10.0
		var width := minf(114.0,(size.x-120.0)/6.0)
		for i in actions.size():
			var x := 25.0+i*(width+gap) if i < 2 else size.x-25.0-(6-i)*width-(5-i)*gap
			var rect := Rect2(x,size.y-109,width,90)
			pads[actions[i]] = rect
			fields["pad_"+actions[i]] = _panel(rect,ACCENT if i==5 else INK)
			_label(labels[i],rect,32 if i<=1 else 26,BG if i==5 else Color.WHITE,true,true)
	else:
		_label("Z / S  GAZ & FREIN     Q / D  DIRECTION     ESPACE  DRIFT     MAJ  NITRO",Rect2(263,size.y-41,size.x-528,26),14,MUTED,false,true)

	var mini := preload("res://city_map.gd").new()
	mini.network = city_sim
	mini.coast = city_data.get("coast",[])
	mini.land = city_data.get("land",[])
	_place(mini,Rect2(26,bottom-222,226,202))
	fields.minimap = mini
	fields.map_caption = _label("",Rect2(28,bottom-247,245,23),13,CYAN)
	fields.osm = _label("© OpenStreetMap contributors",Rect2(28,bottom-19,245,20),11,MUTED)
	fields.map_button = _button("M  CARTE",Rect2(263,bottom-64,112,46),_toggle_map,false,20)
	_layout_map()
	_update_hud(race.cars[0],true)


func _layout_map() -> void:
	if not fields.has("minimap"):
		return
	var size := _size()
	var bottom := size.y-(133.0 if show_touch else 32.0)
	var mini: Control = fields.minimap
	var map_box: Rect2
	if map_open:
		var w := minf(size.x-100.0,942.0)
		var h := minf(size.y-228.0 if show_touch else size.y-190.0,590.0)
		map_box = Rect2((size.x-w)*0.5,118.0,w,h)
	else:
		map_box = Rect2(26,bottom-222,226,202)
	mini.overview = map_open
	mini.position = map_box.position
	mini.size = map_box.size
	mini.refresh_camera()
	fields.map_caption.position = map_box.position-Vector2(0,23)
	fields.map_caption.text = "RÉSEAU ROUTIER  ·  M POUR FERMER" if map_open else "CAP DU PILOTE  ·  CARTE LOCALE"
	fields.osm.position = Vector2(map_box.position.x,map_box.end.y+1)
	fields.map_button.position = Vector2(map_box.end.x-133,map_box.position.y+10) if map_open else Vector2(263,bottom-64)
	fields.map_button.size = Vector2(124,40) if map_open else Vector2(112,46)
	fields.map_button.text = "FERMER  M" if map_open else "M  CARTE"


func _toggle_map() -> void:
	if screen != "play":
		return
	map_open = not map_open
	_layout_map()


func _pause_menu() -> void:
	_page("pause")
	var p := _dialog("PAUSE",444)
	_button("REPRENDRE",Rect2(p.x,p.y+103,496,62),_hud,true,32)
	_button("RECOMMENCER LE PARCOURS",Rect2(p.x,p.y+176,496,54),_retry)
	_button("NOUVEAUX POINTS",Rect2(p.x,p.y+241,496,54),_solo)
	_button("SON, IMAGE ET EFFETS",Rect2(p.x,p.y+306,496,52),_settings)
	_button("QUITTER LA COURSE",Rect2(p.x,p.y+370,496,50),_home)


func _time(t: float) -> String:
	var ms := maxi(0,roundi(t*1000))
	return "%02d:%02d.%03d" % [floori(ms/60000.0),floori(ms/1000.0)%60,ms%1000]


func _distance(m: float) -> String:
	return "%.2f km" % (m/1000.0) if m >= 1000.0 else "%d m" % roundi(maxf(0,m))


func _record_key() -> String:
	if race.is_empty():
		return ""
	return "city010_%s_%d_%d_%s" % [str(city_data.get("id","map08")),int(race.city.from),int(race.city.to),model]


# Leg records are independent minima. The best outward and return legs may
# belong to different races; the total record is always an observed finish.
func _valid_record_time(value: Variant) -> bool:
	return (value is float or value is int) and is_finite(float(value)) and float(value)>0.0


func _normalise_record(value: Variant) -> Dictionary:
	var record := {}
	for key: String in RECORD_FIELDS:
		var candidate: Variant = value.get(key) if value is Dictionary else null
		record[key] = float(candidate) if _valid_record_time(candidate) else null
	return record


func _record_legs(car: Dictionary) -> Dictionary:
	var outbound: Variant = car.get("split")
	var total: Variant = car.get("finish")
	if not car.get("cityPassed",false) or not _valid_record_time(outbound) or not _valid_record_time(total) or total<=outbound:
		return {}
	return {"outbound":float(outbound),"return":float(total)-float(outbound),"total":float(total)}


func _updated_record(old: Variant, car: Dictionary) -> Dictionary:
	var best := _normalise_record(old)
	var current := _record_legs(car)
	if current.is_empty():
		return best
	for key: String in RECORD_FIELDS:
		best[key] = minf(float(best[key]),current[key]) if best[key]!=null else current[key]
	return best


func _delta_text(value: Variant, best: Variant) -> String:
	if not _valid_record_time(value) or not _valid_record_time(best):
		return ""
	var delta := float(value)-float(best)
	return "  ·  %s%.2f s" % ["−" if delta<0.0 else "+",absf(delta)]


func _results() -> void:
	var first := screen != "finish"
	_page("finish")
	if first:
		audio.event("finish")
	var order: Array = city_sim.rank(race)
	var me: Dictionary = race.cars[0]
	var title := "VICTOIRE" if not order.is_empty() and order[0].id == me.id and me.finish != null else "ARRIVÉE"
	if me.finish == null:
		title = "COURSE TERMINÉE"
	var p := _dialog(title,626)
	var subtitle := "A → B → A  ·  COURSE EN VILLE"
	if me.finish != null:
		subtitle += "  ·  "+_time(me.finish)
	_label(subtitle,Rect2(p.x,p.y+84,496,36),16,CYAN)
	_label("POSITION   PILOTE",Rect2(p.x,p.y+132,325,24),13,MUTED)
	_label("TEMPS",Rect2(p.x+340,p.y+132,150,24),13,MUTED,true,true)
	var rows := []
	for i in order.size():
		var name := _label("",Rect2(p.x,p.y+165+i*46,323,43),21)
		var timer := _label("",Rect2(p.x+340,p.y+165+i*46,150,43),24,Color.WHITE,true,true)
		rows.append({"name":name,"time":timer})
	fields.rows = rows
	_update_results()
	var legs := _record_legs(me)
	if not legs.is_empty() and not result_saved:
		var improved := _updated_record(start_best,me)
		if improved != start_best:
			_save(_record_key(),improved)
		result_saved = true
	var best: Variant = start_best.get("total")
	fields.record = _label("Record de ce parcours  "+(_time(best) if best != null else "—"),Rect2(p.x,p.y+350,496,30),17,MUTED)
	if not legs.is_empty():
		var current_best: float = minf(legs.total,float(best)) if best!=null else legs.total
		fields.record.text = "Record de ce parcours  "+_time(current_best)
		_label("ÉTAPES · ÉCART AU MEILLEUR PERSONNEL",Rect2(p.x,p.y+380,496,23),12,MUTED)
		fields.outbound_time = _label("ALLER A → B      "+_time(legs.outbound)+_delta_text(legs.outbound,start_best.get("outbound")),Rect2(p.x,p.y+407,496,29),17,CYAN)
		fields.return_time = _label("RETOUR B → A   "+_time(legs["return"])+_delta_text(legs["return"],start_best.get("return")),Rect2(p.x,p.y+438,496,29),17,CYAN)
	_button("REVANCHE",Rect2(p.x,p.y+479,496,58),_retry,true,32)
	_button("NOUVEAUX POINTS",Rect2(p.x,p.y+548,244,56),_solo)
	_button("MENU PRINCIPAL",Rect2(p.x+256,p.y+548,240,56),_home)
	last_result_phase = race.phase


func _update_results() -> void:
	if not fields.has("rows"):
		return
	var order: Array = city_sim.rank(race)
	for i in order.size():
		var car: Dictionary = order[i]
		var row: Dictionary = fields.rows[i]
		row.name.text = "%d   %s" % [i+1,car.name]
		row.name.modulate = ACCENT if car.id == "me" else Color(car.color)
		row.time.text = _time(car.finish) if car.finish != null else ("Hors délai" if race.phase == "finished" else "En piste")


func _input(e: InputEvent) -> void:
	if e is InputEventKey and e.pressed and not e.echo:
		if e.keycode == KEY_ESCAPE:
			match screen:
				"play":
					if map_open:
						_toggle_map()
					else:
						_pause_menu()
				"pause": _hud()
				"settings": _close_settings()
				_: _home()
		elif e.keycode == KEY_ENTER and screen == "home":
			_solo()
		elif e.keycode == KEY_M and screen == "play":
			_toggle_map()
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
		"steer":float(right)-float(left),
		"gas":"gas" in pressed or Input.is_key_pressed(KEY_UP) or Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_Z),
		"brake":"brake" in pressed or Input.is_key_pressed(KEY_DOWN) or Input.is_key_pressed(KEY_S),
		"drift":"drift" in pressed or Input.is_key_pressed(KEY_SPACE),
		"nitro":"nitro" in pressed or Input.is_key_pressed(KEY_SHIFT) or Input.is_key_pressed(KEY_N)
	}


func _physics_process(_dt: float) -> void:
	if race.is_empty() or race.phase == "finished":
		return
	if screen == "finish":
		city_sim.step(race,{},1.0/60.0)
	elif screen == "play":
		city_sim.step(race,_controls(),1.0/60.0)


func _process(delta: float) -> void:
	if race.is_empty():
		scenery.update_view([],{},paint,0.0,1.0,{},model)
		return
	var me: Dictionary = race.cars[0]
	scenery.update_view(race.cars,me,paint,race.time,levels.shake,{},model,race.city)
	hud_tick = maxf(0,hud_tick-delta)
	if screen == "finish":
		if hud_tick <= 0 or race.phase != last_result_phase:
			_update_results()
			hud_tick = 0.15
			last_result_phase = race.phase
		return
	if screen != "play":
		return
	if me.finish != null or race.phase == "finished":
		_results()
		return
	var cue := str(ceili(-race.time)) if race.time < 0 else ("YALLAH !" if race.time < 0.75 else "")
	if cue != last_cue and not cue.is_empty():
		audio.event("count" if race.time < 0 else "go")
	last_cue = cue
	if boosting != me.boost and me.boost:
		audio.event("boost")
	boosting = me.boost
	if not last_city_passed and me.get("cityPassed",false):
		goal_ack_until = race.time+2.5
		audio.event("go")
	last_city_passed = me.get("cityPassed",false)
	audio.drive(race.cars,me,race.time,sim.length,false)
	fields.signal_text.text = cue
	var hint := ""
	if race.time >= 0 and race.time < 3.0:
		hint = "Choisis tes rues jusqu’à la balise B."
	if goal_ack_until > race.time:
		hint = "BALISE B VALIDÉE  —  RETOUR À A"
		if _valid_record_time(me.get("split")):
			hint = "B VALIDÉ  ·  ALLER "+_time(me.split)+_delta_text(me.split,start_best.get("outbound"))
	var hit: Variant = me.get("impact")
	var heavy: bool = hit != null and hit.power >= 0.7 and race.time-hit.at < 0.65
	if heavy:
		hint = "CHOC VIOLENT"
	fields.hint.text = hint
	fields.hint.modulate = Color("ff9b85") if heavy else CYAN
	_update_hud(me,hud_tick<=0)
	if hud_tick <= 0:
		hud_tick = 0.12


func _update_hud(me: Dictionary, refresh_rank: bool) -> void:
	fields.speed.text = "%d" % roundi(float(me.v)*3.6)
	fields.unit.text = "KM/H R" if me.get("reverse",false) else "KM/H"
	fields.time.text = _time(race.time)
	fields.gauge.size.x = clampf(me.charge/100.0,0,1)*188.0
	var passed: bool = me.get("cityPassed",false)
	var target: Vector2 = city_sim.target(race.city,me)
	var dist := Vector2(me.cityX,me.cityZ).distance_to(target)
	fields.leg.text = "RETOUR A  /  2 DE 2" if passed else "VERS B  /  1 DE 2"
	fields.sector.text = _distance(float(me.get("cityRemaining",dist)))+" restants"
	if refresh_rank:
		var order: Array = city_sim.rank(race)
		var rank := order.find_custom(func(c: Dictionary) -> bool: return c.id == me.id)+1
		fields.rank.text = "%d/%d" % [rank,race.cars.size()]
	fields.minimap.update_map(me,race.city,race.cars)
	for key: String in pads:
		var active := key in fingers.values()
		if pad_cache.get(key,null) == active:
			continue
		pad_cache[key] = active
		fields["pad_"+key].add_theme_stylebox_override("panel",_style(CYAN if active else (ACCENT if key == "gas" else INK),13,Color("c0e8ff19")))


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
			"play":
				if map_open:
					_toggle_map()
				else:
					_pause_menu()
			"pause": _hud()
			"settings": _close_settings()
			_: _home()
