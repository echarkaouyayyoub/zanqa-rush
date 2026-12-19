extends RefCounted
## Road-relative simulation shared by local practice and the ENet host.
## Mirrors src/sim.js. Positions and distances stay in double precision until rendering.

const KNOTS := [
	[0, 0, 0], [0, 0, -100], [6, 0, -174], [43, 2, -245], [114, 5, -275],
	[190, 6, -259], [285, 5, -288], [381, 3, -262], [404, 3, -187],
	[337, 4, -132], [268, 6, -121], [228, 9, -48], [256, 10, 14],
	[383, 9, 55], [424, 5, 123], [388, 4, 195], [295, 3, 216],
	[241, 2, 178], [173, 1, 185], [118, 0, 227], [40, 0, 201], [3, 0, 128]
]
const SECTORS := [
	[0.0, "La Corniche"], [0.188, "Les remparts"], [0.402, "Galerie Azur"],
	[0.594, "La médina"], [0.816, "Le port"]
]
const TILE_ROWS := [0.115, 0.245, 0.32, 0.46, 0.533, 0.651, 0.777, 0.906]
const CAR_WIDTH := 1.93
const CAR_LENGTH := 4.0

# Approximate playable vehicle profiles, not manufacturer specifications.
var models := {
	"zr27":{"name":"ZR-27","width":1.93,"length":4.0,"wheelbase":2.66,"top":51.0,"boostTop":68.0,"accel":13.0,"accelFalloff":7.0,"grip":10.8,"longGrip":12.4,"brake":11.5,"drag":.00165,"mass":1450.0},
	"golf":{"name":"Volkswagen Golf","width":1.799,"length":4.268,"wheelbase":2.637,"top":54.0,"boostTop":65.0,"accel":6.9,"accelFalloff":2.45,"grip":9.6,"longGrip":11.3,"brake":10.3,"drag":.00148,"mass":1350.0},
	"m3":{"name":"BMW M3","width":1.780,"length":4.492,"wheelbase":2.731,"top":66.0,"boostTop":76.0,"accel":8.8,"accelFalloff":3.1,"grip":10.9,"longGrip":12.3,"brake":11.4,"drag":.00152,"mass":1570.0},
	"mustang":{"name":"Ford Mustang","width":1.915,"length":4.784,"wheelbase":2.72,"top":64.0,"boostTop":75.0,"accel":8.65,"accelFalloff":3.0,"grip":9.9,"longGrip":11.8,"brake":10.7,"drag":.00168,"mass":1710.0}
}
var map: Dictionary = {}
var _sectors: Array = SECTORS

func _profile(c: Dictionary) -> Dictionary:
	return models.get(c.get("model","zr27"),models.zr27)

func _edge(c: Dictionary) -> float:
	return half-float(_profile(c).width)/2.0-.085

var colors: Array = ["#ff5526", "#00dad0", "#ffd238", "#3869ff", "#cf46ff", "#ecf4ff"]
var laps: int = 2
var half: float = 8.6
var length: float = 0.0
var tiles: Array[Dictionary] = []
var _table: Array[PackedFloat64Array] = []
var _distances := PackedFloat64Array()
var _curves := PackedFloat64Array()


func _clean_route(source: Variant) -> Array:
	if not source is Array or source.size()<3 or source.size()>20000:
		return []
	var route: Array = []
	for q: Variant in source:
		if not q is Array or q.size()!=3:
			return []
		for n: Variant in q:
			if (not n is float and not n is int) or not is_finite(float(n)):
				return []
		if route.is_empty() or sqrt(pow(q[0]-route[-1][0],2.0)+pow(q[2]-route[-1][2],2.0))>.15:
			route.append(q.duplicate())
	if route.size()>2 and sqrt(pow(route[0][0]-route[-1][0],2.0)+pow(route[0][2]-route[-1][2],2.0))<=.15:
		route.pop_back()
	if route.size()<3:
		return []
	var far:=1
	for i in range(2,route.size()):
		if sqrt(pow(route[i][0]-route[0][0],2.0)+pow(route[i][2]-route[0][2],2.0))>sqrt(pow(route[far][0]-route[0][0],2.0)+pow(route[far][2]-route[0][2],2.0)):
			far=i
	var first:=_simplify_route(route.slice(0,far+1))
	var second:=_simplify_route(route.slice(far)+[route[0]])
	var simple:=first.slice(0,first.size()-1)+second.slice(0,second.size()-1)
	return simple if simple.size()>=3 else route

func _simplify_route(points: Array) -> Array:
	# Bounded RDP on each open half of the closed loop.
	var keep: Array[bool]=[]
	keep.resize(points.size())
	keep.fill(false)
	var stack: Array=[[0,points.size()-1]]
	keep[0]=true
	keep[points.size()-1]=true
	while not stack.is_empty():
		var limits: Array=stack.pop_back()
		var lo: int=limits[0]
		var hi: int=limits[1]
		var a: Array=points[lo]
		var c: Array=points[hi]
		var dx: float=c[0]-a[0]
		var dz: float=c[2]-a[2]
		var d2:=dx*dx+dz*dz
		var max_dist:=3.8
		var at:=-1
		for i in range(lo+1,hi):
			var b: Array=points[i]
			var t:=clampf(((b[0]-a[0])*dx+(b[2]-a[2])*dz)/maxf(d2,.000000001),0.0,1.0)
			var dist:=sqrt(pow(b[0]-a[0]-t*dx,2.0)+pow(b[2]-a[2]-t*dz,2.0))
			if dist>max_dist:
				max_dist=dist
				at=i
		if at>=0:
			keep[at]=true
			stack.append([lo,at])
			stack.append([at,hi])
	var result: Array=[]
	for i in range(points.size()):
		if keep[i]:
			result.append(points[i])
	return result

func _corner_angle(p: Array,q: Array,r: Array) -> float:
	return absf(atan2((q[0]-p[0])*(r[2]-q[2])-(q[2]-p[2])*(r[0]-q[0]),(q[0]-p[0])*(r[0]-q[0])+(q[2]-p[2])*(r[2]-q[2])))

func _share(angle: float,other: float) -> float:
	return .62 if angle>.7 and other<=.7 else (.32 if angle<=.7 and other>.7 else .45)

func _prepare_geo_track(knots: Array) -> void:
	var points: Array[PackedFloat64Array]=[]
	var start:=0
	var i:=0
	while i<knots.size():
		var a: Array=knots[posmod(i-1,knots.size())]
		var b: Array=knots[i]
		var c: Array=knots[(i+1)%knots.size()]
		var il:=sqrt(pow(b[0]-a[0],2.0)+pow(b[2]-a[2],2.0))
		var ol:=sqrt(pow(c[0]-b[0],2.0)+pow(c[2]-b[2],2.0))
		var ux: float=(b[0]-a[0])/il
		var uz: float=(b[2]-a[2])/il
		var vx: float=(c[0]-b[0])/ol
		var vz: float=(c[2]-b[2])/ol
		var turn:=atan2(ux*vz-uz*vx,ux*vx+uz*vz)
		var angle:=absf(turn)
		if angle<.008:
			points.append(PackedFloat64Array(b))
			i+=1
			continue
		# Smooth a short transverse median connector with a tangent cubic.
		if i>0 and i<knots.size()-1 and angle>.8 and ol<12.0:
			var next: Array=knots[(i+2)%knots.size()]
			var nl:=sqrt(pow(next[0]-c[0],2.0)+pow(next[2]-c[2],2.0))
			var wx: float=(next[0]-c[0])/nl
			var wz: float=(next[2]-c[2])/nl
			var turn2:=atan2(vx*wz-vz*wx,vx*wx+vz*wz)
			if absf(turn2)>.8 and turn*turn2<0.0 and absf(turn+turn2)<.55:
				var di:=minf(il*.44,24.0)
				var dout:=minf(nl*.44,24.0)
				var p0:=PackedFloat64Array([b[0]-ux*di,lerpf(b[1],a[1],di/il),b[2]-uz*di])
				var p3:=PackedFloat64Array([c[0]+wx*dout,lerpf(c[1],next[1],dout/nl),c[2]+wz*dout])
				var control:=(di+dout+ol)/3.0
				var p1:=PackedFloat64Array([p0[0]+ux*control,p0[1],p0[2]+uz*control])
				var p2:=PackedFloat64Array([p3[0]-wx*control,p3[1],p3[2]-wz*control])
				var samples:=maxi(4,ceili((di+dout+ol)/.65))
				for j in range(samples+1):
					var t:=float(j)/samples
					var u:=1.0-t
					var p:=PackedFloat64Array()
					for k in 3:
						p.append(u*u*u*p0[k]+3*u*u*t*p1[k]+3*u*t*t*p2[k]+t*t*t*p3[k])
					points.append(p)
				i+=2
				continue
		var a0: Array=knots[posmod(i-2,knots.size())]
		var c1: Array=knots[(i+2)%knots.size()]
		var tangent:=tan(angle/2.0)
		var r_limit:=4.0/maxf(.000001,1.0-cos(angle/2.0))
		var d:=minf(minf(il*_share(angle,_corner_angle(a0,a,b)),ol*_share(angle,_corner_angle(b,c,c1))),r_limit*tangent)
		var r:=d/tangent
		if not is_finite(r) or r<.03:
			points.append(PackedFloat64Array(b))
			i+=1
			continue
		var direction:=signf(turn)
		var px: float=b[0]-ux*d
		var pz: float=b[2]-uz*d
		var cx:=px-uz*r*direction
		var cz:=pz+ux*r*direction
		var rx:=px-cx
		var rz:=pz-cz
		var y0:=lerpf(b[1],a[1],d/il)
		var y1:=lerpf(b[1],c[1],d/ol)
		var n:=maxi(2,ceili(angle*r/.65))
		if i==0:
			start=points.size()+floori(float(n)/2.0)
		for j in range(n+1):
			var t:=float(j)/n
			var phi:=turn*t
			var cs:=cos(phi)
			var sn:=sin(phi)
			points.append(PackedFloat64Array([cx+cs*rx-sn*rz,lerpf(y0,y1,t),cz+sn*rx+cs*rz]))
		i+=1
	var prev:=PackedFloat64Array()
	for idx in range(points.size()+1):
		var p:=points[posmod(idx+start,points.size())]
		if not prev.is_empty():
			var d:=sqrt(pow(p[0]-prev[0],2.0)+pow(p[1]-prev[1],2.0)+pow(p[2]-prev[2],2.0))
			if d<.00000001:
				continue
			length+=d
		_table.append(p)
		_distances.append(length)
		prev=p

func _init(real_map: bool=false) -> void:
	var geo_knots: Array=[]
	if real_map and FileAccess.file_exists("res://generated/map.json"):
		var candidate: Variant=JSON.parse_string(FileAccess.get_file_as_string("res://generated/map.json"))
		if candidate is Dictionary:
			geo_knots=_clean_route(candidate.get("route",[]))
			if not geo_knots.is_empty():
				map=candidate
	if not map.is_empty():
		var configured_half: Variant=map.get("half",5.5)
		if configured_half is float or configured_half is int:
			half=clampf(float(configured_half),4.5,7.0)
		else:
			half=5.5
		var geo_sectors: Array=[]
		if map.get("sectors",[]) is Array:
			for item: Variant in map.get("sectors",[]):
				if item is Dictionary and item.get("name") is String and (item.get("fraction") is int or item.get("fraction") is float) and float(item.fraction)>=0.0 and float(item.fraction)<1.0:
					geo_sectors.append([float(item.fraction),item.name])
		geo_sectors.sort_custom(func(a: Array,b: Array) -> bool:return a[0]<b[0])
		if geo_sectors.is_empty() or geo_sectors[0][0]>0.0:
			geo_sectors.push_front([0.0,"El Jadida"])
		_sectors=geo_sectors
		_prepare_geo_track(geo_knots)
	else:
		_prepare_legacy_track()
	for i in range(ceili(length)):
		if not map.is_empty():
			_curves.append(_local_curve(i))
		else:
			var a := center(i - 15)
			var b := center(i)
			var c := center(i + 15)
			_curves.append(((b[0] - a[0]) * (c[2] - b[2]) - (b[2] - a[2]) * (c[0] - b[0])) / 3375.0)
	for fraction: float in TILE_ROWS:
		var at := fraction * length
		var lane := (-1.0 if curve(at+14.0)>0.0 else 1.0)*(half-2.0 if not map.is_empty() else 4.9)
		for j in range(5):
			tiles.append({"s": at + j * 8, "x": lane})

func _prepare_legacy_track() -> void:
	# Sample a closed Catmull-Rom spline, then parameterize it by distance.
	var count := KNOTS.size()
	var prev := PackedFloat64Array()
	for n in range(count * 64 + 1):
		var i := n >> 6
		var t := (n % 64) / 64.0
		var p := PackedFloat64Array()
		var squared := 0.0
		for k in range(3):
			var a: float = KNOTS[posmod(i - 1, count)][k]
			var b: float = KNOTS[i % count][k]
			var c: float = KNOTS[(i + 1) % count][k]
			var d: float = KNOTS[(i + 2) % count][k]
			p.append(b + 0.5 * t * (c - a + t * (
				2 * a - 5 * b + 4 * c - d + t * (3 * b - 3 * c + d - a)
			)))
			if n > 0:
				squared += (p[k] - prev[k]) * (p[k] - prev[k])
		length += sqrt(squared)
		_table.append(p)
		_distances.append(length)
		prev = p


func _local_curve(s: float) -> float:
	var k:=-(fposmod(point(s+2.0).yaw-point(s-2.0).yaw+PI,TAU)-PI)/4.0
	return 0.0 if absf(k)<.00000001 else k


func center(s: float) -> PackedFloat64Array:
	s = fposmod(s, length)
	var a := 0
	var b := _table.size() - 1
	while b - a > 1:
		var mid := (b + a) >> 1
		if _distances[mid] <= s:
			a = mid
		else:
			b = mid
	var t := (s - _distances[a]) / (_distances[b] - _distances[a])
	var p := PackedFloat64Array()
	for k in range(3):
		p.append(lerpf(_table[a][k], _table[b][k], t))
	return p


func point(s: float, side: float = 0.0) -> Dictionary:
	var p := center(s)
	var a := center(s - 1)
	var b := center(s + 1)
	var dx := b[0] - a[0]
	var dz := b[2] - a[2]
	var d := sqrt(dx * dx + dz * dz)
	var fx := dx / d
	var fz := dz / d
	# Interpolate positions, not yaw. Angles can jump from -PI to PI on a bend.
	return {
		"x": p[0] - fz * side, "y": p[1], "z": p[2] + fx * side,
		"fx": fx, "fz": fz, "slope": (b[1] - a[1]) / d, "yaw": atan2(-fx, -fz)
	}


func curve(s: float) -> float:
	return _curves[floori(fposmod(s, length))]


func sector(s: float) -> String:
	var fraction := fposmod(s, length) / length
	for i in range(_sectors.size() - 1, 0, -1):
		if _sectors[i][0] <= fraction:
			return _sectors[i][1]
	return _sectors[0][1]


func create(players: Array) -> Dictionary:
	var cars: Array = []
	for i in range(players.size()):
		var p: Dictionary = players[i]
		cars.append({
			"id": p.id, "name": p.name, "color": p.color, "bot": p.get("bot", false),
			"model":p.get("model","zr27") if models.has(p.get("model","zr27")) else "zr27",
			"slot": i, "s": -8.0 - 6.0 * (i >> 1), "x": (1.0 if i%2 else -1.0)*(minf(2.35,half*.37) if not map.is_empty() else 2.35),
			"v": 0.0, "vx": 0.0, "turn": 0.0, "heading":0.0, "steerAngle":0.0, "yawRate":0.0, "charge": 42.0,
			"pitch":0.0,"roll":0.0,"ride":0.0,"pitchV":0.0,"rollV":0.0,"rideV":0.0,"wheelDistance":0.0,
			"gas": false, "brake": false, "boost": false, "drift": false,
			"wall": 0.0, "hit": 0, "grind": 0.0, "impact": null, "touching": 0,
			"dents": [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
			"glass": [0, 0, 0, 0], "origins": [1, 1, 1, 1],
			"yawKick": 0.0, "stun": 0.0, "tile": -1, "spark": 0.0,
			"finish": null, "lapTime": 0.0, "split": 0.0
		})
	return {"time": -3.0, "phase": "countdown", "impactSeq": 0, "cars": cars}


func _bot_input(c: Dictionary,cars: Array) -> Dictionary:
	# Preview the next turn and brake before it, with a different pace per driver.
	var speed := sqrt(c.v*c.v+c.vx*c.vx)
	var car:=_profile(c)
	var top: float = minf(48.0-c.slot*1.35,car.top-3.0)
	var peak := 0.0
	for d in range(8,86,7):
		var k := absf(curve(c.s+d))
		peak = maxf(peak,k)
		var limit := sqrt((8.2-c.slot*.28)*(car.grip/10.8)*(.74 if not map.is_empty() else 1.0)/maxf(.0001,k))
		top = minf(top,sqrt(limit*limit+2*5.7*maxf(0.0,d-12.0)))
	var target: float = (1.0 if c.slot%2 else -1.0)*(minf(1.9,half*.33) if not map.is_empty() else 2.15)+(.28 if not map.is_empty() else .65)*sin(c.s/80.0+c.slot*1.9)
	target-=clampf(curve(c.s+minf(14.0,speed*.4+4.0))*6.0,-.8,.8) if not map.is_empty() else 0.0
	if not map.is_empty():
		for other: Dictionary in cars:
			if other.id==c.id or other.finish!=null:
				continue
			var gap:=fposmod(other.s-c.s+length/2.0,length)-length/2.0
			var other_profile:=_profile(other)
			if gap<=0.0 or gap>36.0 or absf(other.x-c.x)>(car.width+other_profile.width)/2.0+.55:
				continue
			var safe: float=(car.length+other_profile.length)/2.0+1.6+speed*.42
			top=minf(top,maxf(0.0,other.v+(gap-safe)*.8))
	var correction: float = (target-c.x)*.44-c.vx*.18-c.heading*.6
	return {"steer":clampf(correction,-1.0,1.0),"gas":speed<top-.4,"brake":speed>top+1.0,
		"nitro":peak<.004 and c.charge>14 and speed>30 and speed<top-4 and absf(c.x-target)<2,"drift":false}


func _damage(c: Dictionary, offset: float) -> void:
	# Front, rear, left, right. Sample each face left to right or nose to tail.
	var hit: Dictionary = c.impact
	var pane := 0 if hit.end > 0 else (1 if hit.end < 0 else (2 if hit.side < 0 else 3))
	var focus := 1.0 + clampf(offset * 1.25, -1.0, 1.0)
	var origin := 0 if focus < 0.5 else (2 if focus > 1.5 else 1)
	hit.zone = pane * 3 + origin
	# Only closing speed loads the panel. Small taps stay elastic and successive
	# strikes can crush only the remaining depth, with falloff away from contact.
	var energy: float = hit.power * hit.power
	if energy <= 0.03:
		return
	var previous: int = c.dents[hit.zone]
	for i in range(3):
		var zone := pane * 3 + i
		var weight := maxf(0.0, 1.0 - 0.75 * (i - focus) * (i - focus))
		c.dents[zone] += roundi((100 - c.dents[zone]) * weight * (energy - 0.03) / 0.97)
	# A buckled frame loads nearby glass sooner. The bumpers give the end
	# panes more protection. Only a new fracture produces an event.
	var stress := energy * (1.0 + previous * 0.005) - (0.08 if pane < 2 else 0.0)
	var stage := 3 if stress >= 0.60 else (2 if stress >= 0.46 else (1 if stress >= 0.30 else 0))
	if stage > c.glass[pane]:
		c.glass[pane] = stage
		c.origins[pane] = origin
		hit.fracture = stage
		hit.pane = pane


func _impact(state: Dictionary, c: Dictionary, kind: String, power: float,
		side: int, end: int, s: float, x: float, kick: int, offset: float) -> void:
	c.hit += 1
	c.impact = {
		"id": state.impactSeq, "at": state.time, "kind": kind, "power": power,
		"side": side, "end": end, "s": s, "x": x, "pane": -1, "fracture": 0
	}
	_damage(c, offset)
	# Positive yaw points left. Leave the brake available while the tyres regain grip.
	c.yawKick = kick * (0.22 + 0.6 * power) * power
	if power >= 0.7:
		c.stun = maxf(c.stun, power - 0.5)
		c.boost = false
		c.drift = false


func _wall(state: Dictionary, c: Dictionary, dt: float) -> void:
	var side := int(signf(c.x))
	var normal: float = side * c.vx
	if normal > 1.0 and c.wall == 0.0 and c.grind == 0.0:
		var power := minf(1.0, normal / 16.0)
		# Match the incoming body angle. A parallel slide catches the door,
		# turning into the wall catches the nose, countersteering can catch the tail.
		var yaw: float = c.heading-c.yawKick
		var offset := clampf(-side * yaw * 5.0, -0.8, 0.8)
		state.impactSeq += 1
		_impact(state, c, "wall", power, side, 0, c.s - offset * _profile(c).length / 2, side * half, side, offset)
		c.wall = 0.42
		c.v *= 1.0 - power * (0.14 + 0.36 * power)
		c.vx = -side * normal * .18
		c.yawRate = clampf(c.yawRate+side*offset*power*1.25,-1.8,1.8)
	else:
		# A sustained scrape costs speed continuously, without firing new impacts.
		c.grind = minf(1.0, c.v / 32.0)
		c.v *= maxf(0.0, 1.0 - 0.32 * dt)
		c.vx = 0.0


func _severity(depth: float) -> float:
	return clampf((depth-35.0)/65.0,0.0,1.0)


func condition(c: Dictionary) -> Dictionary:
	var d: Array = c.dents
	var front := _severity(d.slice(0,3).max())
	var rear := _severity(d.slice(3,6).max())
	var left := _severity(maxf(d.slice(6,9).max(),d[0]))
	var right := _severity(maxf(d.slice(9,12).max(),d[2]))
	return {"power":1.0-.32*front,"grip":1.0-.24*maxf(left,right),"drag":.85*rear+.55*maxf(left,right),
		"pull":.18*(right-left),"front":front,"rear":rear,"left":left,"right":right}


func _spring(c: Dictionary, key: String, target: float, dt: float, limit: float) -> void:
	var rate := key+"V"
	c[rate] += ((target-c[key])*105.0-c[rate]*15.0)*dt
	c[key] = clampf(c[key]+c[rate]*dt,-limit,limit)


func _suspension(c: Dictionary, before: Array, dt: float) -> void:
	if c.finish != null:
		for k in ["pitch","roll","ride","pitchV","rollV","rideV"]:
			c[k] = 0.0
		return
	var hc := cos(c.heading)
	var hs := sin(c.heading)
	var frame_rate: float = curve(c.s)*c.v/clampf(1.0-curve(c.s)*c.x,.74,1.26)
	var longitudinal: float = (c.v-before[0])/dt-frame_rate*c.vx
	var lateral: float = (c.vx-before[1])/dt+frame_rate*c.v
	var ax := clampf(longitudinal*hc+lateral*hs,-22.0,18.0)
	var ay := clampf(lateral*hc-longitudinal*hs,-19.0,19.0)
	var speed := (maxf(0.0,before[0]*hc+before[1]*hs)+maxf(0.0,c.v*hc+c.vx*hs))*.5
	var slip := .09 if c.brake else (-.045 if c.boost else (.12 if c.drift else 0.0))
	c.wheelDistance += speed*(1.0-slip)*dt
	var bump := (.013*sin(c.s*1.7)+.007*sin(c.s*4.12))*clampf(c.v/28.0,0.0,1.0)
	_spring(c,"pitch",clampf(ax*.0039,-.042,.038),dt,.045)
	_spring(c,"roll",clampf(ay*.0034,-.042,.042),dt,.045)
	_spring(c,"ride",bump-.0011*(absf(ax)+absf(ay)),dt,.045)
	c.ride = maxf(c.ride,absf(c.pitch)*2.3+absf(c.roll)*1.08-.115)


func _drive(state: Dictionary, c: Dictionary, controls: Dictionary, dt: float) -> void:
	var old: float = c.s
	var k := curve(old + 3.0)
	var steer := clampf(controls.get("steer", 0.0), -1.0, 1.0)
	c.brake = controls.get("brake", false)
	c.gas = controls.get("gas", false) and not c.brake
	c.stun = maxf(0.0, c.stun - dt)
	c.yawKick *= exp(-dt * 4.0)
	if absf(c.yawKick) < 0.001:
		c.yawKick = 0.0
	var ready: bool = c.stun == 0.0
	c.turn = lerpf(c.turn, steer if ready else steer * 0.25, 1 - exp(-dt * 9))
	# Release the wall latch only after meaningful separation.
	if absf(c.x)<_edge(c)-.35 or c.impact==null or c.impact.kind!="wall" or signf(c.x)!=c.impact.side:
		c.wall = maxf(0.0,c.wall-dt)
	c.spark = maxf(0, c.spark - dt)
	c.drift = ready and controls.get("drift", false) and absf(c.turn) > 0.27 and c.v > 15
	c.boost = ready and controls.get("nitro", false) and c.charge > (0 if c.boost else 2) and c.v > 7 and not c.brake
	var charging := -32.0 if c.boost else (20.0 if c.drift else 1.6)
	c.charge = clampf(c.charge + dt * charging, 0, 100)
	var gas: bool = c.gas and ready
	var damage := condition(c)
	var car := _profile(c)
	var speed := sqrt(c.v*c.v+c.vx*c.vx)
	var gradient: float = point(old).slope
	# Road-relative components rotate beneath the chassis. Tyre forces are
	# integrated in its own axes, then projected into the new road frame.
	var k_local := -(fposmod(point(old+2).yaw-point(old-2).yaw+PI,TAU)-PI)/4.0
	var frame_rate: float = k_local*c.v/clampf(1.0-k_local*c.x,.55 if not map.is_empty() else .74,1.45 if not map.is_empty() else 1.26)
	var h: float = c.heading
	var hc := cos(h)
	var hs := sin(h)
	var u: float = c.v*hc+c.vx*hs
	var w: float = -c.v*hs+c.vx*hc
	var heading_limit := .55 if c.drift else clampf(.38-speed*.004,.15,.38)
	var target_heading := clampf((c.turn+damage.pull)*heading_limit,-.65,.65)
	var steer_limit := clampf(.48/(1.0+pow(speed/14.0,1.6)),.055,.48)
	var request_yaw: float = k*maxf(0.0,c.v)/(clampf(1.0-k*c.x,.55,1.45) if not map.is_empty() else 1.0)+(target_heading-h)*3.2
	var desired_steer := clampf(atan(car.wheelbase*request_yaw/maxf(2.5,u)),-steer_limit,steer_limit)
	c.steerAngle = lerpf(c.steerAngle,desired_steer,1.0-exp(-dt*10.5))
	var raw_yaw := clampf(maxf(0.0,u)*tan(c.steerAngle)/car.wheelbase,-1.8,1.8)
	var request_x: float = -car.brake*damage.grip if c.brake else (22.0 if c.boost else (car.accel-car.accelFalloff*minf(speed/car.top,1.0) if gas else -.45))*damage.power
	var request_y := clampf(maxf(0.0,u)*raw_yaw-w*(1.6 if c.drift else 5.2),-35.0,35.0)
	# A single friction ellipse budgets longitudinal and lateral forces.
	var limit_x: float = car.longGrip*damage.grip
	var limit_y: float = (6.6*car.grip/10.8 if c.drift else car.grip)*damage.grip
	var use := sqrt(pow(request_x/limit_x,2.0)+pow(request_y/limit_y,2.0))
	var scale := 1.0/maxf(1.0,use)
	var ax := request_x*scale
	var ay := request_y*scale
	if not gas and not c.boost and u<=0.0:
		ax = 0.0
	var rolling: float = .15+damage.drag+(1.05 if gas or c.boost else 0.0)+(.55 if c.drift else 0.0)
	var drag: float = rolling+car.drag*speed*speed
	var nx: float = ax*hc-ay*hs-(drag*c.v/speed if speed>.01 else 0.0)-9.81*gradient
	var ny: float = ax*hs+ay*hc-(drag*c.vx/speed if speed>.01 else 0.0)
	var dv: float = c.v+nx*dt
	var dx: float = c.vx+ny*dt
	var fc := cos(frame_rate*dt)
	var fs := sin(frame_rate*dt)
	c.v = maxf(0.0,dv*fc+dx*fs)
	c.vx = dx*fc-dv*fs
	var top: float = (car.boostTop if c.boost else car.top)*(1.0-.21*damage.front)
	var next_speed := sqrt(c.v*c.v+c.vx*c.vx)
	var speed_limit := maxf(top,speed-10.0*dt)
	if next_speed>speed_limit:
		c.v *= speed_limit/next_speed
		c.vx *= speed_limit/next_speed
	if not gas and not c.boost and sqrt(c.v*c.v+c.vx*c.vx)<.075:
		c.v = 0.0
		c.vx = 0.0
	var yaw_target := raw_yaw*(lerpf(scale,1.0,.5) if c.drift else scale)
	c.yawRate = lerpf(c.yawRate,yaw_target,1.0-exp(-dt*(6.0 if c.drift else 12.0)))
	# Stationary tyres can steer, but not rotate the car on the spot.
	if speed<.075:
		c.yawRate = 0.0
	c.heading = clampf(h+(c.yawRate-frame_rate)*dt,-1.05,1.05)
	var edge := _edge(c)
	var next: float = c.x+c.vx*dt
	c.x = clampf(next,-edge,edge)
	var travel := dt/clampf(1.0-k_local*c.x,.55 if not map.is_empty() else .74,1.45 if not map.is_empty() else 1.26)
	if next != c.x:
		# Split the step at the wall so sparks stay where contact actually began.
		var before := travel * clampf(1.0 - absf((next - c.x) / (c.vx * dt)), 0.0, 1.0)
		c.s += c.v * before
		if c.s < laps * length:
			_wall(state, c, dt)
		c.s += c.v * (travel - before)
	else:
		c.grind = 0.0
		c.s += c.v * travel
	var lap := floori(c.s / length)
	for i in range(tiles.size()):
		var tile := tiles[i]
		var at: float = tile.s + lap * length
		if old < at and at <= c.s and absf(c.x - tile.x) < 1.5:
			c.tile = lap * tiles.size() + i
			c.charge = minf(100.0, c.charge + 6.0)
			c.spark = 0.34
	# Interpolate the crossing time so tight finishes don't tie at the fixed timestep.
	if lap > 0 and lap > floori(old / length):
		var crossed: float = state.time - dt * (c.s - lap * length) / (c.s - old)
		c.lapTime = crossed - c.split
		c.split = crossed
		if lap >= laps:
			c.finish = crossed
			c.gas = false
			c.brake = false
			c.boost = false
			c.drift = false
			c.v = 0.0
			c.vx = 0.0
			c.grind = 0.0
			c.yawKick = 0.0
			c.stun = 0.0
			c.wall = 0.0
			c.heading = 0.0
			c.steerAngle = 0.0
			c.yawRate = 0.0


func _contact(state: Dictionary, a: Dictionary, b: Dictionary, dt: float, solve := false, hint: Variant = null) -> Variant:
	# A lapped car occupies the same road. Slots survive a peer leaving.
	var ds := fposmod(b.s - a.s + length / 2, length) - length / 2
	var dx: float = b.x - a.x
	var ma:=_profile(a)
	var mb:=_profile(b)
	var car_length: float=(ma.length+mb.length)/2.0
	var car_width: float=(ma.width+mb.width)/2.0
	var gap_s := absf(ds) - car_length
	var gap_x := absf(dx) - car_width
	var bit: int = 1 << b.slot
	if not solve and (gap_s > 0.3 or gap_x > 0.3):
		a.touching &= ~bit
	if gap_s >= 0.0 or gap_x >= 0.0:
		return false if solve else null
	var dir := 1 if dx > 0.0 else -1
	if solve:
		# Projection does not create impacts or energy. Use the first contact
		# normal on the first pass, then minimum penetration for stacks.
		var end: int = hint if hint != null else (int(signf(ds)) if gap_s > gap_x else 0)
		if end != 0 and ds * end > 0.0:
			# Stay within the markers the driving pass already committed.
			var room := func(c: Dictionary, direction: int) -> float:
				var lap := floori(c.s / length)
				var lo := lap * length
				var hi := (lap + 1) * length
				for tile: Dictionary in tiles:
					var at: float = tile.s + lap * length
					if at <= c.s:
						lo = maxf(lo, at)
					else:
						hi = minf(hi, at)
				return maxf(0.0, c.s - lo if direction < 0 else hi - c.s - 0.00000001)
			var depth := -gap_s + 0.000000001
			var ra: float = room.call(a, -end)
			var rb: float = room.call(b, end)
			if ra + rb >= depth:
				var move := clampf(depth * 0.5, maxf(0.0, depth - rb), ra)
				a.s -= end * move
				b.s += end * (depth - move)
				return true
			# Ignore a sub-micrometre marker-constrained residual.
			if depth<0.0000001:
				return false
		# Side escape if longitudinal progress is marker-constrained.
		var width := car_width + 0.000000001
		var lo:=maxf(-_edge(a)+dir*width/2.0,-_edge(b)-dir*width/2.0)
		var hi:=minf(_edge(a)+dir*width/2.0,_edge(b)-dir*width/2.0)
		var mid := clampf((a.x + b.x) / 2, lo, hi)
		a.x = mid - dir * width / 2
		b.x = mid + dir * width / 2
		return true
	# Use incoming trajectories to distinguish first corner contact from a sideswipe.
	var along: float = signf(ds) * (a.v - b.v)
	var across: float = dir * (a.vx - b.vx)
	var end := int(signf(ds)) if gap_s + dt * along > gap_x + dt * across else 0
	var side := 0 if end != 0 and absf(dx) < 0.12 else dir
	var closing := along if end != 0 else across
	var power := 0.0
	var normal := maxf(0.0, closing) * (0.53 if absf(closing) > 19.0 else 0.56)
	var mass_a: float=2.0*mb.mass/(ma.mass+mb.mass)
	var mass_b: float=2.0*ma.mass/(ma.mass+mb.mass)
	if closing > 1.0 and (a.touching & bit) == 0:
		a.touching |= bit
		power = minf(1.0, closing / (28.0 if end != 0 else 21.0))
		var rewind := minf(dt, -(gap_s if end != 0 else gap_x) / closing)
		var s: float = a.s + ds / 2 - (a.v + b.v) * rewind / 2
		var x: float = (a.x + b.x - (a.vx + b.vx) * rewind) / 2
		var offset: float = (dx + (a.vx - b.vx) * rewind) / car_width if end != 0 \
				else -(ds + (a.v - b.v) * rewind) / car_length
		state.impactSeq += 1
		_impact(state, a, "car", power, side, end, s, x, 0, offset)
		_impact(state, b, "car", power, -side, -end, s, x, 0, -offset)
		# Off-centre impulse creates bounded angular momentum; centred
		# contacts don't invent yaw. Equal mass/inertia approximation.
		var lever := (clampf(offset,-1.0,1.0)*car_width/2.0 if side!=0 else 0.0) if end!=0 else \
			(0.0 if absf(offset)<.03 else -clampf(offset,-1.0,1.0)*car_length/2.0)
		var angular := clampf((end*.22 if end!=0 else -dir*.12)*normal*lever,-.75,.75)
		a.yawRate = clampf(a.yawRate+angular*mass_a,-1.8,1.8)
		b.yawRate = clampf(b.yawRate+angular*mass_b,-1.8,1.8)
		# Small transient on top of the physical yaw rate.
		a.yawKick = -angular*.15
		b.yawKick = -angular*.15
	# Low-restitution equal-mass impulse and bounded tangential friction.
	if end != 0:
		var impulse := end * normal
		a.v -= impulse*mass_a
		b.v += impulse*mass_b
		var friction := clampf((a.vx - b.vx) * 0.08, -normal * 0.2, normal * 0.2)
		a.vx -= friction*mass_a
		b.vx += friction*mass_b
	else:
		var impulse := dir * normal
		a.vx -= impulse*mass_a
		b.vx += impulse*mass_b
		var friction := clampf((a.v - b.v) * 0.08, -normal * 0.2, normal * 0.2)
		a.v -= friction*mass_a
		b.v += friction*mass_b
	return end


func step(state: Dictionary, inputs: Dictionary, dt: float) -> void:
	if state.phase == "finished":
		return
	state.time += dt
	if state.time < 0.0:
		return
	state.phase = "race"
	var cars: Array = state.cars
	var before := []
	for car: Dictionary in cars:
		before.append([car.v,car.vx])
	var finished := true
	for car: Dictionary in cars:
		if car.finish == null:
			var controls: Dictionary = _bot_input(car,cars) if car.bot else inputs.get(car.id, {})
			_drive(state, car, controls, dt)
		if car.finish == null:
			finished = false
	var pairs := []
	for i in range(cars.size()):
		var a: Dictionary = cars[i]
		if a.finish != null:
			continue
		for j in range(i + 1, cars.size()):
			var b: Dictionary = cars[j]
			if b.finish == null:
				pairs.append([a, b, _contact(state, a, b, dt)])
	# All impulses used unprojected centres. Additional position-only passes
	# resolve three/four-car chains without multiplying impact events.
	for pass_idx in range(80):
		var moved := false
		for pair: Array in pairs:
			var changed: bool = _contact(state, pair[0], pair[1], dt, true, pair[2] if pass_idx == 0 else null)
			moved = changed or moved
		if not moved:
			break
	for i in cars.size():
		_suspension(cars[i],before[i],dt)
	if finished:
		state.phase = "finished"


func order(cars: Array) -> Array:
	var result := cars.duplicate()
	result.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		var ta: float = INF if a.finish == null else a.finish
		var tb: float = INF if b.finish == null else b.finish
		return ta < tb if ta != tb else a.s > b.s
	)
	return result
