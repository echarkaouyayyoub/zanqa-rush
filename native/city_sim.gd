extends RefCounted
## Same offline street geometry and 60 Hz driving rules as src/city.js.

const CELL := 96.0
const RADIUS := 8.0
const SURFACES={"asphalt":[1.0,0.0,0.0],"paving":[.83,.68,.33],"gravel":[.70,.76,.67],"dirt":[.62,.79,.83],"sand":[.48,.9,1.22],"concrete":[.95,.32,.1]}
var nodes := PackedVector2Array()
var roads: Array[Dictionary] = []
var links: Array = []
var adjacency: Array = []
var routes: Dictionary = {}
var _sim: RefCounted
var grid: Dictionary = {}
var points: Array = []
var bounds := Rect2()
var adapted := false


func _cell(p: Vector2) -> Vector2i:
	return Vector2i(floori(p.x / CELL), floori(p.y / CELL))


func _surface_kind(tag: String) -> String:
	tag=tag.to_lower()
	if tag in ["sett","cobblestone","paving_stones","unhewn_cobblestone","brick"]:
		return "paving"
	if tag in ["gravel","fine_gravel","pebblestone","compacted"]:
		return "gravel"
	if tag in ["dirt","earth","ground","mud","grass","unpaved"]:
		return "dirt"
	if tag=="sand":
		return "sand"
	if tag.begins_with("concrete"):
		return "concrete"
	return "asphalt"

func setup(data: Variant) -> void:
	if not data is Dictionary:
		return
	nodes.clear()
	roads.clear()
	links.clear()
	adjacency.clear()
	grid.clear()
	points.clear()
	routes.clear()
	adapted = str(data.get("id","")).begins_with("el-jadida-city-")
	var coordinates: Dictionary={}
	for xy: Array in data.nodes:
		coordinates[Vector2(xy[0],xy[1])]=nodes.size()
		nodes.append(Vector2(xy[0], xy[1]))
		links.append([])
		adjacency.append([])
	# Match the way's exact pairs, never infer surface from parallel ways.
	var tags: Dictionary={}
	for way: Dictionary in data.get("roads",[]):
		if not way.has("surface"):
			continue
		var kind:=_surface_kind(str(way.surface))
		var ps: Array=way.points
		for k in range(1,ps.size()):
			var i: int=coordinates.get(Vector2(ps[k-1][0],ps[k-1][1]),-1)
			var j: int=coordinates.get(Vector2(ps[k][0],ps[k][1]),-1)
			if i>=0 and j>=0:
				tags[Vector2i(mini(i,j),maxi(i,j))]=kind
	for edge: Array in data.edges:
		var i: int = edge[0]
		var j: int = edge[1]
		var a := nodes[i]
		var b := nodes[j]
		var source_half: float = edge[2]
		var kind: int=edge[3]
		var paved_half: float=maxf(source_half,[2.9,4.75,6.25][kind]) if adapted else source_half
		var shoulder: float=[.4,.65,.75][kind] if adapted else .0
		var half:=paved_half+shoulder
		if i == j or a.distance_to(b) <= .03:
			continue
		var road := {"a":a, "b":b, "sourceHalf":source_half,"pavedHalf":paved_half,"shoulder":shoulder,"half":half, "kind":kind,"surface":_surface_kind(str(edge[4])) if edge.size()>4 else tags.get(Vector2i(mini(i,j),maxi(i,j)),"asphalt"),"i":i,"j":j,"id":roads.size(),"length":a.distance_to(b)}
		adjacency[i].append(roads.size())
		adjacency[j].append(roads.size())
		links[i].append(j)
		links[j].append(i)
		var minimum := a.min(b) - Vector2.ONE * half
		var maximum := a.max(b) + Vector2.ONE * half
		if roads.is_empty():
			bounds = Rect2(minimum, maximum - minimum)
		else:
			bounds = bounds.expand(minimum).expand(maximum)
		var start := _cell(minimum)
		var end := _cell(maximum)
		for x in range(start.x, end.x + 1):
			for z in range(start.y, end.y + 1):
				var tile := Vector2i(x,z)
				if not grid.has(tile):
					grid[tile] = []
				grid[tile].append(roads.size())
		roads.append(road)
	var visited := PackedByteArray()
	visited.resize(nodes.size())
	for i in nodes.size():
		if visited[i] or links[i].is_empty():
			continue
		var component := [i]
		visited[i] = 1
		var cursor := 0
		while cursor < component.size():
			for neighbor: int in links[component[cursor]]:
				if not visited[neighbor]:
					visited[neighbor] = 1
					component.append(neighbor)
			cursor += 1
		if component.size() > points.size():
			points = component


func roads_near(center: Vector2, radius: float) -> Dictionary:
	var start := _cell(center - Vector2.ONE * radius)
	var end := _cell(center + Vector2.ONE * radius)
	var result := {}
	for x in range(start.x, end.x + 1):
		for z in range(start.y, end.y + 1):
			for id: int in grid.get(Vector2i(x,z), []):
				result[id] = true
	return result


func on_road(p: Vector2) -> bool:
	for id: int in grid.get(_cell(p), []):
		var road := roads[id]
		var closest := Geometry2D.get_closest_point_to_segment(p, road.a, road.b)
		if p.distance_squared_to(closest) <= pow(road.half, 2):
			return true
	return false


func _heading(a: Vector2,b: Vector2) -> float:
	return atan2(a.x-b.x,a.y-b.y)

func _forward(h: float) -> Vector2:
	return Vector2(-sin(h),-cos(h))

func _right(h: float) -> Vector2:
	return Vector2(cos(h),-sin(h))

func _angle(a: float) -> float:
	return atan2(sin(a),cos(a))

func _position(c: Dictionary) -> Vector2:
	return Vector2(c.cityX,c.cityZ)

func _velocity(c: Dictionary) -> Vector2:
	return Vector2(c.worldVX,c.worldVZ)

func _profile(c: Dictionary) -> Dictionary:
	return _sim.models.get(c.model,_sim.models.zr27)

# A reverse Dijkstra field is shared by every car for progress, with optional
# street bias for AI. The binary heap avoids a linear scan of all city nodes.
func _push(heap: Array, node: int, cost: float) -> void:
	var i := heap.size()
	var entry := [node,cost]
	heap.append(entry)
	while i>0:
		var parent := (i-1)>>1
		if heap[parent][1]<=cost:
			break
		heap[i]=heap[parent]
		i=parent
	heap[i]=entry

func _pop(heap: Array) -> Array:
	var first: Array=heap[0]
	var tail: Array=heap.pop_back()
	if heap.is_empty():
		return first
	var i := 0
	while i*2+1<heap.size():
		var k := i*2+1
		if k+1<heap.size() and heap[k+1][1]<heap[k][1]:
			k+=1
		if heap[k][1]>=tail[1]:
			break
		heap[i]=heap[k]
		i=k
	heap[i]=tail
	return first

func _field(goal: int,bias: int=0,banned: int=-1) -> Dictionary:
	var key := "%s:%s:%s" % [goal,bias,banned]
	if routes.has(key):
		return routes[key]
	var d:=PackedFloat64Array()
	var next:=PackedInt32Array()
	d.resize(nodes.size())
	next.resize(nodes.size())
	d.fill(INF)
	next.fill(-1)
	var heap: Array=[]
	_push(heap,goal,0.0)
	d[goal]=0.0
	while not heap.is_empty():
		var entry:=_pop(heap)
		var u: int=entry[0]
		var at: float=entry[1]
		if at!=d[u]:
			continue
		for id: int in adjacency[u]:
			if id==banned:
				continue
			var r: Dictionary=roads[id]
			var q: int=r.j if r.i==u else r.i
			var weight: float=1.0
			if bias!=0:
				weight+=(.65 if r.half<2.45 else .22 if r.half<3.2 else 0.0)+.22*(.5+.5*sin((id+1)*.817+bias*2.73))
			var cost: float=at+r.length*weight
			if cost+1e-8<d[q]:
				d[q]=cost
				next[q]=u
				_push(heap,q,cost)
	var result: Dictionary={"d":d,"next":next}
	if routes.size()>=22:
		routes.clear()
	routes[key]=result
	return result

func node_path(start: int,end: int,bias: int=0,banned: int=-1) -> Array:
	var field:=_field(end,bias,banned)
	var ids: Array=[start]
	var i:=start
	while i!=end and ids.size()<=nodes.size():
		i=field.next[i]
		if i<0:
			return []
		ids.append(i)
	return ids

func _make_path(ids: Array) -> PackedVector2Array:
	var p:=PackedVector2Array()
	for id: int in ids:
		p.append(nodes[id])
	if p.size()<2:
		return p
	var clean:=PackedVector2Array([p[0]])
	for i in range(1,p.size()-1):
		var a:=clean[-1]
		var b:=p[i]
		var c:=p[i+1]
		var ll:=a.distance_to(b)+b.distance_to(c)
		if ll-a.distance_to(c)<.045 and ll<140:
			continue
		clean.append(b)
	clean.append(p[-1])
	var result:=PackedVector2Array([clean[0]])
	for i in range(1,clean.size()-1):
		var a:=clean[i-1]
		var b:=clean[i]
		var c:=clean[i+1]
		var l:=a.distance_to(b)
		var m:=b.distance_to(c)
		var t:=minf(5.0,minf(.43*l,.43*m))
		var p0:=b.lerp(a,t/l)
		var p2:=b.lerp(c,t/m)
		result.append(p0)
		for j in range(1,7):
			var u:=j/6.0
			var v:=1-u
			result.append(v*v*p0+2*u*v*b+u*u*p2)
	result.append(clean[-1])
	return result

func _support(p: Vector2,radius: float,paved:=false) -> Dictionary:
	var best: float=-INF
	var n:=Vector2.ZERO
	var kind: String="asphalt"
	for id: int in grid.get(_cell(p),[]):
		var road:=roads[id]
		var q:=Geometry2D.get_closest_point_to_segment(p,road.a,road.b)
		var delta:=p-q
		var length:=delta.length()
		var gap: float=(road.pavedHalf if paved else road.half)-radius-length
		if gap>best:
			best=gap
			n=delta.normalized()
			kind=road.surface
	return {"gap":best,"normal":n,"surface":kind}

func footprint(c: Dictionary,p: Vector2,h: float) -> Dictionary:
	var m:=_profile(c)
	var r: float=m.width*.46
	var extent: float=m.length*.5-r
	var f:=_forward(h)
	var worst: Dictionary={"gap":INF,"normal":Vector2.ZERO,"offset":0.0}
	for t: float in [-1.0,-.5,0.0,.5,1.0]:
		var q:=_support(p+t*extent*f,r+.035)
		if q.gap<worst.gap:
			worst=q
			worst.offset=t
	return worst

func _valid(c: Dictionary,p: Vector2,h: float) -> bool:
	return footprint(c,p,h).gap>=-.008

func _contact_load(c: Dictionary,m: Dictionary,f: Vector2,r: Vector2,dt: float) -> void:
	var p:=_position(c)
	var shoulder:=0.0
	var grip:=0.0
	var roughness:=0.0
	var rolling:=0.0
	var counts: Dictionary={}
	for axle: float in [-.5,.5]:
		for side: float in [-.39,.39]:
			var q:=_support(p+axle*m.wheelbase*f+side*m.width*r,0.0,true)
			var slip:=clampf(-q.gap/.45,0,1) if adapted else 0.0
			var kind: String=q.surface
			var definition: Array=SURFACES[kind]
			shoulder+=slip*.25
			grip+=definition[0]*.25
			roughness+=definition[1]*.25
			rolling+=definition[2]*.25
			counts[kind]=counts.get(kind,0)+1
	var dominant: String=c.roadSurface if counts.has(c.roadSurface) else counts.keys()[0]
	for kind: String in counts:
		if counts[kind]>counts[dominant]:
			dominant=kind
	c.roadSurface=dominant
	var blend:=1-exp(-dt*12)
	c.roadShoulder=lerpf(c.roadShoulder,shoulder,blend)
	c.roadGrip=lerpf(c.roadGrip,grip*(1-.27*shoulder),blend)
	c.roadRoughness=lerpf(c.roadRoughness,maxf(roughness,.55*shoulder),blend)
	c.roughness=c.roadRoughness
	c.roadRolling=lerpf(c.roadRolling,rolling+.85*shoulder,blend)

func _spawn(c: Dictionary,from: int,h: float,bots: int) -> void:
	var f:=_forward(h)
	var r:=_right(h)
	var a:=nodes[from]
	var slot: int=c.slot
	c.cityX=a.x
	c.cityZ=a.y
	c.heading=h
	if bots==0 and _valid(c,a,h):
		return
	var offsets: Array=[0,2,4,6,-3] if slot==0 else [-6*slot,6*slot,-6*slot-4,6*slot+4]
	var lanes: Array=[0,-1.05,1.05] if slot==0 else [1.1 if slot%2 else -1.1,0]
	for s: float in offsets:
		for lane: float in lanes:
			var p:=a+s*f+lane*r
			if _valid(c,p,h):
				c.cityX=p.x
				c.cityZ=p.y
				return
	for j: int in links[from]:
		var b:=nodes[j]
		var yaw:=_heading(a,b)
		for s in range(2+slot*5,int(minf(34,a.distance_to(b))),2):
			var p:=a+s*_forward(yaw)
			if _valid(c,p,yaw):
				c.cityX=p.x
				c.cityZ=p.y
				c.heading=yaw
				return

func _pick(list: Array, random: Callable) -> int:
	var value: float=random.call() if random.is_valid() else randf()
	return list[clampi(floori(value*list.size()),0,list.size()-1)]

func create(sim: RefCounted,paint: String,random:=Callable(),model: String="golf",bots: int=-1,fixed: Dictionary={}) -> Dictionary:
	_sim=sim
	if points.size()<2:
		return {}
	if bots<0:
		bots=3 if points.size()>=12 else 0
	var choices: Array=[]
	for p: int in points:
		if nodes[p].length()>=2500:
			continue
		var dirs: Array=[]
		var long:=false
		for id: int in adjacency[p]:
			var r:=roads[id]
			if r.sourceHalf>=3.5 and r.kind>=1:
				var q: Vector2=r.b if r.i==p else r.a
				dirs.append((q-nodes[p]).normalized())
				long=long or r.length*r.length>=360
		if not long or dirs.size()<2:
			continue
		var straight:=false
		for i in dirs.size():
			for j in range(i+1,dirs.size()):
				if dirs[i].dot(dirs[j])<-.77:
					straight=true
					break
			if straight:
				break
		if straight:
			choices.append(p)
	var open: Array=choices if choices.size()>8 else points
	var first: int=fixed.from if points.has(fixed.get("from",-1)) else _pick(open,random)
	var from:=nodes[first]
	var eligible: Array=[]
	var near: Array=[]
	for p: int in open:
		var dist:=from.distance_to(nodes[p])
		if p==first or dist<30:
			continue
		eligible.append(p)
		if dist>=300 and dist<=1600 and links[p].size()>=2:
			near.append(p)
	var fallback: Array=points.filter(func(p):return p!=first)
	var second: int=fixed.to if fixed.get("to",-1)!=first and points.has(fixed.get("to",-1)) else _pick(near if not near.is_empty() else eligible if not eligible.is_empty() else fallback,random)
	var players: Array=[{"id":"me","name":"Toi","color":paint,"model":model}]
	var colors: Array=sim.colors.filter(func(color):return color!=paint)
	var models: Array=["golf","m3","mustang"]
	var names: Array=["Amine","Yassine","Nora"]
	for i in bots:
		players.append({"id":"b"+str(i),"name":names[i%3],"color":colors[i%colors.size()],"bot":true,"model":models[i%3]})
	var race: Dictionary=sim.create(players)
	race.city={"from":first,"to":second,"passed":false}
	race.cityGrace=0.0
	var initial:=node_path(first,second)
	var next: int=initial[1] if initial.size()>1 else links[first][0]
	var h:=_heading(from,nodes[next])
	for c: Dictionary in race.cars:
		c.merge({"s":0.0,"x":0.0,"cityX":from.x,"cityZ":from.y,"heading":h,"reverse":false,"worldVX":0.0,"worldVZ":0.0,"cityPassed":false,"cityRoute":PackedVector2Array(),"routeIndex":1,"routeStuck":0.0,"routeRecover":0.0,"routePrev":-1,"routeLane":0.0,"routePass":0.0,"routeAttempts":0.0,"routeYield":0.0,"roadShoulder":0.0,"roadSurface":"asphalt","roadGrip":1.0,"roadRoughness":0.0,"roughness":0.0,"roadRolling":0.0,"cityRemaining":INF},true)
		_spawn(c,first,h,bots)
		if c.bot:
			_assign_route(c,first,second,-1,true)
		c.cityRemaining=remaining(race,c)
	for i in range(1,race.cars.size()):
		var c: Dictionary=race.cars[i]
		if not _overlap(race.cars,i,_position(c)):
			continue
		var f:=_forward(h)
		var placed:=false
		for d in range(5,90,5):
			for dir: float in [-1.0,1.0]:
				var p:=from+d*dir*f
				if _valid(c,p,h) and not _overlap(race.cars,i,p):
					c.cityX=p.x
					c.cityZ=p.y
					placed=true
					break
			if placed:
				break
	return race

func _overlap(cars: Array,index: int,p: Vector2) -> bool:
	for i in index:
		if _position(cars[i]).distance_to(p)<4.85:
			return true
	return false

func target(city: Dictionary,car: Dictionary={}) -> Vector2:
	return nodes[city.from if car.get("cityPassed",city.passed) else city.to]

func remaining(race: Dictionary,c: Dictionary) -> float:
	if c.finish!=null:
		return 0.0
	var goal: int=race.city.from if c.cityPassed else race.city.to
	var f:=_field(goal)
	var p:=_position(c)
	var best: float=INF
	var closest: float=INF
	for id: int in roads_near(p,12):
		var r:=roads[id]
		var a: Vector2=r.a
		var b: Vector2=r.b
		var d:=b-a
		var t:=clampf((p-a).dot(d)/d.length_squared(),0.0,1.0)
		var gap:=p.distance_to(a+t*d)
		if gap>r.half+.8:
			continue
		var value: float=gap+minf(f.d[r.i]+r.length*t,f.d[r.j]+r.length*(1-t))
		if gap<closest-.4:
			closest=gap
			best=value
		elif gap<=closest+.4:
			best=minf(best,value)
	if not is_finite(best):
		best=p.distance_to(nodes[goal])+5000
	return best+(0.0 if c.cityPassed else _field(race.city.from).d[race.city.to])

func rank(race: Dictionary) -> Array:
	var cars: Array=race.cars.duplicate()
	cars.sort_custom(func(a,b):
		if a.finish!=null or b.finish!=null:
			return (float(a.finish) if a.finish!=null else INF)<(float(b.finish) if b.finish!=null else INF)
		if a.cityRemaining!=b.cityRemaining:
			return a.cityRemaining<b.cityRemaining
		return a.slot<b.slot)
	return cars

func _assign_route(c: Dictionary,start: int,end: int,avoid: int=-1,align:=false) -> void:
	var bias: int=maxi(1,c.slot)
	var ids:=node_path(start,end,bias,avoid)
	if ids.size()<2:
		ids=node_path(start,end,bias)
	if align and ids.size()>=2:
		var f:=_field(end,bias,avoid)
		var choice: int=-1
		var best:=INF
		for id: int in adjacency[start]:
			if id==avoid:
				continue
			var road:=roads[id]
			var next: int=road.j if road.i==start else road.i
			if f.next[next]==start or not is_finite(f.d[next]):
				continue
			var bend:=absf(_angle(_heading(nodes[start],nodes[next])-c.heading))
			var cost: float=f.d[next]+road.length+120*(1-cos(bend))
			if cost<best:
				best=cost
				choice=next
		if choice>=0 and choice!=ids[1]:
			var continuation:=node_path(choice,end,bias,avoid)
			if not continuation.is_empty() and not continuation.has(start):
				ids=[start]+continuation
	c.cityRoute=_make_path(ids)
	c.routeIndex=1
	c.routeStuck=0.0
	c.routeRecover=0.0
	c.routeLane=0.0
	c.routePass=0.0
	c.routeAttempts=0.0
	c.routeYield=0.0
	c.routePrev=ids[-2] if ids.size()>1 else -1

func _nearest_node(p: Vector2) -> int:
	var node: int=-1
	var gap: float=INF
	for id: int in roads_near(p,35):
		var r:=roads[id]
		for k: int in [r.i,r.j]:
			var d:=p.distance_to(nodes[k])
			if d<gap:
				node=k
				gap=d
	return node

func _pass_corridor(race: Dictionary,c: Dictionary,p: Vector2,tgt: Vector2,line_a: Vector2,line_r: Vector2,line_h: float,f: Vector2,lane: float,leader_ahead: float) -> bool:
	var offset:=line_r*lane
	var start:=p+line_r*(lane-(p-line_a).dot(line_r))
	var end:=tgt+offset
	if not _valid(c,start,line_h) or not _valid(c,end,line_h) or not _valid(c,start.lerp(end,.5),line_h):
		return false
	for other: Dictionary in race.cars:
		if other.id==c.id or other.finish!=null:
			continue
		var op:=_position(other)
		var ahead: float=(op-p).dot(f)
		if ahead>-8 and ahead<maxf(26,leader_ahead+7 if is_finite(leader_ahead) else 0.0) and absf((op-line_a).dot(line_r)-lane)<(_profile(c).width+_profile(other).width)*.5+.18:
			return false
	return true

func _bot_input(race: Dictionary,c: Dictionary,dt: float) -> Dictionary:
	var p:=_position(c)
	var path: PackedVector2Array=c.cityRoute
	var goal: int=race.city.from if c.cityPassed else race.city.to
	if path.size()<2:
		var start:=_nearest_node(p)
		if start>=0:
			_assign_route(c,start,goal)
		return {"brake":true}
	var i:=clampi(c.routeIndex,1,path.size()-1)
	var speed:=_velocity(c).length()
	var reach:=clampf(3+speed*.15,3,7.5)
	while i<path.size()-1:
		var a:=path[i-1]
		var b:=path[i]
		var t:=(p-a).dot(b-a)/maxf(.01,(b-a).length_squared())
		if p.distance_to(b)<=reach or (t>1 and p.distance_to(b)<12):
			i+=1
		else:
			break
	c.routeIndex=i
	var aim:=path[i]
	var look:=clampf(speed*.55+2.4,3.5,16)
	var prev:=path[i-1]
	var edge:=aim-prev
	var t:=clampf((p-prev).dot(edge)/maxf(.0001,edge.length_squared()),0,1)
	var foot:=prev.lerp(aim,t)
	var walked:=foot.distance_to(aim)
	var tgt:=foot.lerp(aim,look/walked) if walked>look else aim
	for j in range(i+1,path.size()):
		if walked>=look:
			break
		var l:=path[j-1].distance_to(path[j])
		if walked+l>=look:
			tgt=path[j-1].lerp(path[j],(look-walked)/maxf(l,.01))
			break
		walked+=l
		tgt=path[j]
	var line_a:=path[i-1]
	var line_h:=_heading(line_a,path[i])
	var line_r:=_right(line_h)
	var f:=_forward(c.heading)
	var rr:=_right(c.heading)
	var leader: Dictionary={}
	var leader_ahead:=INF
	for other: Dictionary in race.cars:
		if other.id==c.id or other.finish!=null:
			continue
		var d:=_position(other)-p
		var ahead:=d.dot(f)
		if ahead>4.5 and ahead<28 and absf(d.dot(rr))<1.95 and absf(_angle(other.heading-c.heading))<.38 and other.v<maxf(speed+1,21) and ahead<leader_ahead:
			leader=other
			leader_ahead=ahead
	c.routePass=maxf(0,c.routePass-dt)
	var lane: float=c.routeLane
	var straight: bool=absf(_angle(line_h-c.heading))<.55 and absf(_angle(line_h-_heading(line_a,tgt)))<.38 and not c.reverse and c.routeRecover<=0 and (i<path.size()-1 or p.distance_to(aim)>35)
	if straight and not leader.is_empty() and c.routePass==0:
		var first: float=-2.05 if (_position(leader)-line_a).dot(line_r)>=0 else 2.05
		for candidate: float in [first,-first]:
			if _pass_corridor(race,c,p,tgt,line_a,line_r,line_h,f,candidate,leader_ahead):
				lane=candidate
				c.routePass=2.8
				break
	if not straight or (lane!=0 and not _pass_corridor(race,c,p,tgt,line_a,line_r,line_h,f,lane,leader_ahead)):
		lane=0
		c.routePass=0.0
	elif lane!=0 and c.routePass==0 and leader.is_empty() and _pass_corridor(race,c,p,tgt,line_a,line_r,line_h,f,0.0,leader_ahead):
		lane=0
	c.routeLane=lane
	if straight:
		var damp:=clampf(_velocity(c).dot(line_r)*.55,-.9,.9)
		tgt+=line_r*(lane-damp)
	var error:=_angle(_heading(p,tgt)-c.heading)
	var target_v:=minf(31-c.slot*1.2,_profile(c).top*.75)
	var along:=p.distance_to(path[i])
	for j in range(i,mini(path.size()-1,i+28)):
		if along>=65:
			break
		var a:=path[j-1]
		var b:=path[j]
		var q:=path[j+1]
		var bend:=absf(_angle(_heading(a,b)-_heading(b,q)))
		var rad:=maxf(2.8,minf(a.distance_to(b),b.distance_to(q))/maxf(.04,2*sin(bend*.5)))
		var v:=sqrt(maxf(2.5,rad)*4.4)
		target_v=minf(target_v,sqrt(v*v+2*5.2*maxf(0,along-3)))
		along+=b.distance_to(q)
	# Speed envelope before reaching the scoring disc leaves time to turn.
	var goal_distance:=p.distance_to(nodes[goal])
	target_v=minf(target_v,sqrt(36+10*maxf(0,goal_distance-RADIUS)))
	target_v=minf(target_v,sqrt(4.2*maxf(2.5,p.distance_to(tgt))/maxf(.1,absf(sin(error))*2)))
	if c.routeRecover>0:
		c.routeRecover=maxf(0,c.routeRecover-dt)
	var want_reverse: bool=absf(error)>1.9 and (c.routeRecover>0 or speed<4 or c.reverse)
	var steer:=clampf(-error*1.6,-1,1)
	if want_reverse:
		steer=clampf(_angle(error+PI)*1.55,-1,1)
		target_v=5.2
	if absf(error)>1 and not want_reverse:
		target_v=minf(target_v,4.2)
	for other: Dictionary in race.cars:
		if other.id==c.id or other.finish!=null:
			continue
		# Observe the direction of travel rather than the chassis direction.
		var direction: float=-1.0 if want_reverse else 1.0
		var delta:=_position(other)-p
		var ahead:=delta.dot(f)*direction
		if ahead>0 and ahead<26 and absf(delta.dot(rr))<1.9:
			var signed:=_velocity(other).dot(f)*direction
			if absf(_angle(c.heading-other.heading))<1.3 or signed< -1:
				target_v=minf(target_v,maxf(0,signed+(ahead-5-speed*.30)*.85))
	c.routeStuck=c.routeStuck+dt if speed<.6 else maxf(0,c.routeStuck-dt*.5)
	# A pair stopped at a junction can yield with a short manoeuvre.
	c.routeYield=maxf(0,c.routeYield-dt)
	if c.routeStuck>2.5+c.slot*.3 and target_v<1 and c.routeYield==0:
		var direction: float=1.0 if want_reverse else -1.0
		var clear:=true
		for other: Dictionary in race.cars:
			if other.id==c.id or other.finish!=null:
				continue
			var delta:=_position(other)-p
			if delta.dot(f)*direction>=0 and delta.length()<=9:
				clear=false
				break
		if clear and _valid(c,p+f*2*direction,c.heading):
			c.routeYield=2.8
			c.routeYieldReverse=not want_reverse
			c.routeStuck=0.0
	if c.routeYield>0:
		if c.routeYieldReverse:
			return {"steer":0,"brake":not c.reverse or speed<3.5,"gas":false,"botBrake":c.reverse and speed>4,"reverse":true}
		return {"steer":0,"gas":c.reverse or speed<3.5,"brake":not c.reverse and speed>4,"botBrake":c.reverse and speed>.4,"reverse":false}
	if c.routeStuck>1.25 and target_v>1:
		c.routeAttempts+=1
		if c.routeAttempts>=3:
			var start:=_nearest_node(p)
			if start>=0 and start!=goal:
				_assign_route(c,start,goal)
			c.routeAttempts=0.0
		c.routeRecover=1.5
		c.routeStuck=0.0
	if speed>6:
		c.routeAttempts=maxf(0,c.routeAttempts-dt*.15)
	if c.routeRecover>0 and not want_reverse:
		want_reverse=true
		steer=clampf(error*1.5,-1,1)
		target_v=3.0
	if want_reverse:
		return {"steer":steer,"brake":speed<target_v if c.reverse else true,"gas":false,"botBrake":c.reverse and speed>target_v+.6,"reverse":true}
	if c.reverse and speed>.4:
		return {"steer":steer,"gas":true,"botBrake":true,"reverse":false}
	return {"steer":steer,"gas":speed<target_v-.28,"brake":speed>target_v+.7,"nitro":speed>16 and target_v>25 and absf(error)<.07 and c.charge>15,"reverse":false}

func _hit(state: Dictionary,c: Dictionary,n: Vector2,power: float,kind: String,offset: float=0.0) -> void:
	var longitudinal:=n.dot(_forward(c.heading))
	var lateral:=n.dot(_right(c.heading))
	var end:=signi(int(signf(longitudinal))) if absf(longitudinal)>absf(lateral)*.94 else 0
	var side:=int(signf(lateral)) if end==0 or absf(lateral)>.16 else 0
	c.hit+=1
	c.impact={"id":state.impactSeq,"at":state.time,"kind":kind,"power":power,"side":side,"end":end,"s":c.s,"x":0.0,"cityX":c.cityX,"cityZ":c.cityZ,"heading":c.heading,"pane":-1,"fracture":0}
	_sim._damage(c,offset)
	c.yawKick=clampf(lateral*offset*power*.24,-.25,.25)
	if power>.72:
		c.stun=maxf(c.stun,.28+power*.15)

func _spring(c: Dictionary,key: String,target_v: float,dt: float,limit: float) -> void:
	var vel:=key+"V"
	c[vel]+=((target_v-c[key])*105-c[vel]*15)*dt
	c[key]=clampf(c[key]+c[vel]*dt,-limit,limit)

func _drive(state: Dictionary,c: Dictionary,input: Dictionary,dt: float) -> void:
	var m:=_profile(c)
	var d: Dictionary=_sim.condition(c)
	var steer:=clampf(float(input.get("steer",0)),-1,1)
	var v0:=_velocity(c)
	var old:=_position(c)
	var old_h: float=c.heading
	var speed:=v0.length()
	c.wall=maxf(0,c.wall-dt)
	c.stun=maxf(0,c.stun-dt)
	c.yawKick*=exp(-4*dt)
	c.spark=maxf(0,c.spark-dt)
	var f:=_forward(c.heading)
	var r:=_right(c.heading)
	var u:=v0.dot(f)
	var w:=v0.dot(r)
	_contact_load(c,m,f,r,dt)
	var surface_grip: float=c.roadGrip
	if input.get("gas",false) and speed<.4:
		c.reverse=false
	if input.get("brake",false) and not input.get("gas",false) and speed<.4 and input.get("reverse",true):
		c.reverse=true
	c.brake=input.get("botBrake",false) or (not c.reverse and input.get("brake",false)) or (c.reverse and input.get("gas",false))
	c.gas=not c.brake and (input.get("brake",false) if c.reverse else input.get("gas",false))
	c.drift=input.get("drift",false) and speed>9 and not c.reverse and absf(steer)>.22 and c.stun<=0
	c.boost=input.get("nitro",false) and speed>7 and not c.brake and not c.reverse and c.stun<=0 and c.charge>(0 if c.boost else 2)
	c.charge=clampf(c.charge+dt*(-32.0 if c.boost else 18.0 if c.drift else 1.3),0,100)
	# Rack and yaw-rate derive from the same tyre acceleration budget.
	var response:=lerpf(9,5,clampf(speed/48,0,1))+(3 if absf(steer)<.015 else 0)
	c.turn=lerpf(c.turn,steer*(.25 if c.stun>0 else 1.0),1-exp(-dt*response))
	var grip_y: float=m.grip*d.grip*surface_grip*(.62 if c.drift else 1.0)
	var lat_budget:=grip_y*.85
	var rack:=minf(.62,atan(m.wheelbase*lat_budget/maxf(1,speed*speed)))
	c.steerAngle=clampf(lerpf(c.steerAngle,clampf(c.turn+d.pull*(0.0 if c.reverse else .15),-1,1)*rack,1-exp(-dt*12)),-rack,rack)
	var yaw: float=-u*tan(c.steerAngle)/m.wheelbase
	var yaw_limit:=minf(1.6,lat_budget/maxf(1,speed))
	var ax: float
	if c.brake:
		ax=-signf(u)*m.brake*d.grip
	elif c.gas:
		ax=(-3.4 if c.reverse else m.accel-m.accelFalloff*speed/m.top)*d.power
	elif c.boost:
		ax=16*d.power
	else:
		ax=-signf(u)*.22
	if c.boost:
		ax=maxf(ax,15*d.power)
	var yaw_target:=clampf(yaw,-yaw_limit,yaw_limit)
	var ay:=clampf(-u*yaw_target-w*(1.55 if c.drift else 6.5),-32,32)
	var limit_x: float=m.longGrip*d.grip*surface_grip
	var limit_y: float=grip_y
	var scale:=1/maxf(1,Vector2(ax/limit_x,ay/limit_y).length())
	ax*=scale
	var rolling: float=.18+d.drag+m.drag*speed*speed+c.roadRolling
	var vel:=v0+dt*(f*ax+r*ay*scale-(rolling*v0/speed if speed>.02 else Vector2.ZERO))
	if c.brake and signf(u)*vel.dot(f)<0:
		vel=vel.dot(r)*r
	if not c.gas and not c.boost and vel.length()<.095:
		vel=Vector2.ZERO
	var top: float=(8.0 if c.reverse else m.boostTop if c.boost else m.top)*(1-.21*d.front)
	var cap:=maxf(top,speed-10*dt)
	if vel.length()>cap:
		vel=vel.normalized()*cap
	c.yawRate=clampf(lerpf(c.yawRate,yaw_target*scale,1-exp(-dt*(5.8 if c.drift else 11.5))),-yaw_limit,yaw_limit)
	if speed<.08:
		c.yawRate=0.0
	var h:=_angle(c.heading+c.yawRate*dt)
	var p:=old+vel*dt
	var contact:=footprint(c,p,h)
	c.grind=0.0
	if contact.gap<-.008:
		var n: Vector2=contact.normal
		if not is_finite(contact.gap) or n.length()<.5:
			n=(p-old).normalized()
		var normal:=maxf(0,vel.dot(n))
		if normal>1.2 and c.wall<=0:
			state.impactSeq+=1
			_hit(state,c,n,minf(1,normal/17),"wall",0.0 if absf(n.dot(f))>.75 else contact.offset)
			c.wall=.52
		c.grind=minf(1,(normal+speed*.18)/11)
		vel-=n*normal*1.10
		vel*=.985
		var trial:=old+vel*dt
		var solved:=false
		for t: float in [1.0,.65,.35,0.0]:
			for q: float in [1.0,.5,0.0]:
				var qh:=_angle(old_h+_angle(h-old_h)*q)
				var qp:=old.lerp(trial,t)
				if _valid(c,qp,qh):
					p=qp
					h=qh
					solved=true
					break
			if solved:
				break
		if not solved:
			p=old
			h=old_h
		vel=(p-old)/dt
		c.yawRate=_angle(h-old_h)/dt
	c.cityX=p.x
	c.cityZ=p.y
	c.heading=h
	c.worldVX=vel.x
	c.worldVZ=vel.y
	c.s+=p.distance_to(old)
	var ff:=_forward(h)
	var rr:=_right(h)
	var new_u:=vel.dot(ff)
	c.v=absf(new_u)
	c.vx=vel.dot(rr)
	var ax_body:=clampf((vel-v0).dot(ff)/dt,-22,18)
	var ay_body:=clampf((vel-v0).dot(rr)/dt,-19,19)
	c.wheelDistance+=(new_u+u)*.5*(.91 if c.brake else 1.045 if c.boost else 1.0)*dt
	var bump: float=(.009*sin(c.s*1.7)+.005*sin(c.s*4.12))*clampf(speed/28,0,1)*(1+c.roadRoughness*1.6)
	_spring(c,"pitch",clampf(ax_body*.0039,-.042,.038),dt,.045)
	_spring(c,"roll",clampf(ay_body*.0034,-.042,.042),dt,.045)
	_spring(c,"ride",bump-.0011*(absf(ax_body)+absf(ay_body)),dt,.045)
	c.ride=maxf(c.ride,absf(c.pitch)*2.3+absf(c.roll)*1.08-.115)

# SAT body contact and mass-dependent impulse; keep both street footprints.
func _pair(state: Dictionary,a: Dictionary,b: Dictionary) -> void:
	var pa:=_position(a)
	var pb:=_position(b)
	var delta:=pb-pa
	var ma:=_profile(a)
	var mb:=_profile(b)
	var bit: int=1<<int(b.slot)
	if delta.length()>6.2:
		a.touching&=~bit
		return
	var af:=_forward(a.heading)
	var ar:=_right(a.heading)
	var bf:=_forward(b.heading)
	var br:=_right(b.heading)
	var depth: float=INF
	var n:=Vector2.ZERO
	for axis: Vector2 in [af,ar,bf,br]:
		var radius_a: float=absf(af.dot(axis))*(ma.length*.5-.08)+absf(ar.dot(axis))*(ma.width*.5-.03)
		var radius_b: float=absf(bf.dot(axis))*(mb.length*.5-.08)+absf(br.dot(axis))*(mb.width*.5-.03)
		var side:=delta.dot(axis)
		var over:=radius_a+radius_b-absf(side)
		if over<=0:
			if over<-.18:
				a.touching&=~bit
			return
		if over<depth:
			depth=over
			n=axis*(1 if side>=0 else -1)
	var close:=(_velocity(a)-_velocity(b)).dot(n)
	if close>1.1 and not (a.touching&bit):
		var power:=minf(1,close/23)
		state.impactSeq+=1
		_hit(state,a,n,power,"car",clampf(delta.dot(ar)/ma.width,-1,1))
		_hit(state,b,-n,power,"car",clampf(-delta.dot(br)/mb.width,-1,1))
		a.touching|=bit
	if close>0:
		var impulse: float=close*1.16/(1/ma.mass+1/mb.mass)
		var va: Vector2=_velocity(a)-impulse/ma.mass*n
		var vb: Vector2=_velocity(b)+impulse/mb.mass*n
		a.worldVX=va.x
		a.worldVZ=va.y
		b.worldVX=vb.x
		b.worldVZ=vb.y
	var part: float=mb.mass/(ma.mass+mb.mass)
	for row: Array in [[a,-1,part],[b,1,1-part]]:
		var c: Dictionary=row[0]
		var p: Vector2=_position(c)+n*row[1]*depth*row[2]
		if _valid(c,p,c.heading):
			c.cityX=p.x
			c.cityZ=p.y
		c.v=absf(_velocity(c).dot(_forward(c.heading)))
		c.vx=_velocity(c).dot(_right(c.heading))

func _crossing(a: Vector2,b: Vector2,goal: Vector2) -> float:
	var v:=b-a
	var offset:=a-goal
	var aa:=v.length_squared()
	var bb:=2*v.dot(offset)
	var cc:=offset.length_squared()-RADIUS*RADIUS
	if cc<=0:
		return 0.0
	if aa<1e-9:
		return -1.0
	var disc:=bb*bb-4*aa*cc
	if disc<0:
		return -1.0
	var t:=(-bb-sqrt(disc))/(2*aa)
	return t if t>=0 and t<=1 else -1.0

func _checkpoint_street(p: Vector2,goal: int) -> bool:
	var field:=_field(goal)
	var nearest:=INF
	var best:=INF
	for id: int in roads_near(p,RADIUS+3):
		var road:=roads[id]
		var closest:=Geometry2D.get_closest_point_to_segment(p,road.a,road.b)
		var offset:=p.distance_to(closest)
		if offset>road.half or offset>nearest+.35:
			continue
		var route:=minf(field.d[road.i]+closest.distance_to(road.a),field.d[road.j]+closest.distance_to(road.b))
		if offset<nearest-.35:
			nearest=offset
			best=route
		else:
			nearest=minf(nearest,offset)
			best=minf(best,route)
	return best<=RADIUS+2

func step(state: Dictionary,input: Dictionary,dt: float) -> void:
	if state.phase=="finished":
		return
	state.time+=dt
	if state.time<0:
		return
	state.phase="race"
	var previous: PackedVector2Array=[]
	for c: Dictionary in state.cars:
		previous.append(_position(c))
		if c.finish==null:
			var controls: Dictionary=_bot_input(state,c,dt) if c.bot else input.get(c.id,input)
			_drive(state,c,controls,dt)
	for i in state.cars.size():
		for j in range(i+1,state.cars.size()):
			if state.cars[i].finish==null and state.cars[j].finish==null:
				_pair(state,state.cars[i],state.cars[j])
	for i in state.cars.size():
		var c: Dictionary=state.cars[i]
		if c.finish!=null:
			continue
		var cross:=_crossing(previous[i],_position(c),target(state.city,c))
		if cross>=0 and _checkpoint_street(previous[i].lerp(_position(c),cross),state.city.from if c.cityPassed else state.city.to):
			if c.cityPassed:
				c.merge({"finish":state.time-dt+dt*cross,"v":0.0,"vx":0.0,"worldVX":0.0,"worldVZ":0.0,"gas":false,"brake":false,"boost":false,"drift":false},true)
			else:
				c.cityPassed=true
				c.split=state.time-dt+dt*cross
				if c.bot:
					var ban: int=-1
					for id: int in adjacency[state.city.to]:
						var road:=roads[id]
						if road.i==c.routePrev or road.j==c.routePrev:
							ban=id
							break
					_assign_route(c,state.city.to,state.city.from,ban,true)
		if roundi(state.time/dt)%12==0 or cross>=0:
			c.cityRemaining=remaining(state,c)
	state.city.passed=state.cars[0].cityPassed
	if state.cars[0].finish!=null:
		state.cityGrace+=dt
		if state.cityGrace>=240:
			state.phase="finished"
	if state.cars.all(func(c):return c.finish!=null) or state.time>900:
		state.phase="finished"
