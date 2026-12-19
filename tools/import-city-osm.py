#!/usr/bin/env python3
"""Merge official OpenStreetMap API XML extracts, retaining actual OSM junctions.
Usage: python3 tools/import-city-osm.py --bbox WEST SOUTH EAST NORTH input1.osm ...
All vectors use the same local-metre origin as the previous El Jadida scene.
No HTTP is performed by this importer.
"""
from pathlib import Path
import argparse, hashlib, heapq, importlib.util, json, math
import xml.etree.ElementTree as ET

spec=importlib.util.spec_from_file_location("geo",Path(__file__).with_name("import-eljadida.py"))
geo=importlib.util.module_from_spec(spec);spec.loader.exec_module(geo)
DRIVE=geo.DRIVE|{"motorway","motorway_link","road"}
NARROW=geo.WALK|{"bridleway"}
NARROW.discard("steps") # stairs not traversable by production cars
ARTERIAL={"motorway","trunk","primary","secondary","tertiary"}
RESTRICTED={"private","no","customers","permit","delivery"}
def allowed(t):
    h=t.get("highway")
    if h not in DRIVE|NARROW or t.get("area")=="yes" or t.get("access") in RESTRICTED:return False
    if t.get("construction") or t.get("proposed"):return False
    if h not in NARROW and (t.get("motor_vehicle") in RESTRICTED or t.get("motorcar") in RESTRICTED):return False
    # Pedestrian/cycle paths are part of the fictional closed competition, not
    # real-world driving guidance. Respect explicit width and access where known,
    # and omit mapped stairways, corridors, barriers and private roads.
    return True

def widths(t):
    h=t["highway"]
    k=2 if h.removesuffix("_link") in ARTERIAL else 0 if h in NARROW or t.get("service")=="alley" or t.get("surface") in {"gravel","unpaved","dirt","ground","sand","earth","compacted"} else 1
    w=geo.num(t.get("width"))
    if w is None:
        lanes=geo.num(t.get("lanes"))
        w=3.25*lanes if lanes and k!=0 else (4 if k==0 else (7 if k==1 else 11))
    w=max(3.8,min(24,w))
    return round(w/2,2),k

def boundary_land(segment,bounds):
    """Close an oriented mainland coastline along the land-side rectangular boundary."""
    x0,z0,x1,z1=bounds; W=x1-x0; H=z1-z0; per=2*(W+H)
    def project_edge(p):
        x,z=p
        candidates=[(abs(x-x0),(x0,min(z1,max(z0,z))),min(H,max(0,z-z0))),
                    (abs(z-z1),(min(x1,max(x0,x)),z1),H+min(W,max(0,x-x0))),
                    (abs(x-x1),(x1,min(z1,max(z0,z))),H+W+min(H,max(0,z1-z))),
                    (abs(z-z0),(min(x1,max(x0,x)),z0),2*H+W+min(W,max(0,x1-x)))]
        return min(candidates,key=lambda r:r[0])[1:]
    a,sa=project_edge(segment[0]);b,sb=project_edge(segment[-1])
    if max(math.dist(a,segment[0]),math.dist(b,segment[-1]))>100:
        # Incomplete coastline: do not fabricate a long closing shore.
        return None
    end=sa+(per if sa<=sb else 0)
    corners=[(0,(x0,z0)),(H,(x0,z1)),(H+W,(x1,z1)),(2*H+W,(x1,z0)),(per,(x0,z0))]
    boundary=[(u+k*per,p) for k in (0,1) for u,p in corners if sb<u+k*per<end]
    ring=[a]+segment+[b]+[p for _,p in sorted(boundary)]; out=[]
    for p in ring:
        if not out or math.dist(p,out[-1])>.03:out.append(p)
    if len(out)>2 and math.dist(out[-1],out[0])<.03:out.pop()
    return out

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("paths",nargs="+",type=Path)
    p.add_argument("--bbox",type=float,nargs=4,default=[-8.56,33.19,-8.445,33.278])
    p.add_argument("--date",default="2026-12-19")
    p.add_argument("--output",type=Path,default=Path(__file__).resolve().parents[1]/"data/city.geo.json")
    args=p.parse_args()
    x0,z0=geo.project((args.bbox[0],args.bbox[3]));x1,z1=geo.project((args.bbox[2],args.bbox[1]))
    bounds=[x0,z0,x1,z1]
    nodes={}; ntags={}; ways={}; provenance=[]
    for path in sorted(args.paths):
        root=ET.parse(path).getroot()
        rb=root.find("bounds")
        bbox=[float(rb.get(k)) for k in ("minlon","minlat","maxlon","maxlat")] if rb is not None else None
        provenance.append({"bbox":bbox,"sha256":hashlib.sha256(path.read_bytes()).hexdigest(),
            "url":"https://api.openstreetmap.org/api/0.6/map?bbox="+",".join(map(str,bbox)) if bbox else None})
        for n in root.findall("node"):
            i=int(n.get("id"));nodes[i]=geo.project((float(n.get("lon")),float(n.get("lat"))))
            if n.find("tag") is not None:ntags[i]=geo.parse_tags(n)
        for w in root.findall("way"):
            ways[int(w.get("id"))]=(geo.parse_tags(w),[int(n.get("ref")) for n in w.findall("nd")])
        print(f"Read {path.name}: {len(nodes):,} unique nodes, {len(ways):,} ways",flush=True)
    graph_nodes=[]; index={}; edges=[]; edge_index={}; roads=[];buildings=[];landmarks=[];walls=[];surfaces=[];way_ids=[]
    def inside(p):return x0<=p[0]<=x1 and z0<=p[1]<=z1
    def vertex(key,p):
        if key not in index:
            index[key]=len(graph_nodes);graph_nodes.append(geo.rounded(p))
        return index[key]
    def getpoints(ids):
        return [nodes[i] for i in ids] if all(i in nodes for i in ids) else []
    def geom(ids):
        if ids[0]!=ids[-1]:return []
        q=getpoints(ids)
        if not q or min(v[0] for v in q)>x1 or max(v[0] for v in q)<x0 or min(v[1] for v in q)>z1 or max(v[1] for v in q)<z0:return []
        return geo.clip_ring(q,bounds)
    def marker(t):
        if "historic" in t and geo.label(t):return "historic"
        if t.get("industrial")=="port":return "port"
        if t.get("natural")=="beach" and geo.label(t): return "beach"
        if t.get("amenity")=="place_of_worship" and geo.label(t): return "mosque"
        if t.get("tourism") in {"attraction","museum","viewpoint"} and geo.label(t):return "tourism"
        return None
    for way,(t,ids) in sorted(ways.items()):
        if len(ids)<2:continue
        if allowed(t) and all(i in nodes for i in ids):
            half,kind=widths(t);parts=[];part=[];first=len(edges)
            for j,(a,b) in enumerate(zip(ids,ids[1:])):
                clipped=geo.clipped_line(nodes[a],nodes[b],bounds)
                if not clipped:
                    if len(part)>1:parts.append(part)
                    part=[];continue
                u,v=clipped
                if math.dist(u,v)<.05:continue
                iu=vertex(a if inside(nodes[a]) else (way,j,0),u)
                iv=vertex(b if inside(nodes[b]) else (way,j,1),v)
                if iu==iv or graph_nodes[iu]==graph_nodes[iv]:continue
                key=(min(iu,iv),max(iu,iv));existing=edge_index.get(key)
                if existing is None:
                    edge_index[key]=len(edges);edges.append([iu,iv,half,kind])
                elif edges[existing][2]<half:
                    edges[existing][2:]=[half,kind]
                if part and part[-1]!=iu:
                    if len(part)>1:parts.append(part)
                    part=[]
                if not part:part.append(iu)
                part.append(iv)
            if len(part)>1:parts.append(part)
            if parts:
                way_ids.append(way)
                for n,part in enumerate(parts):
                    road={"id":way,"name":geo.label(t),"highway":t["highway"],"width":2*half,"kind":kind,"points":[graph_nodes[i] for i in part]}
                    if n:road["part"]=n
                    if t.get("surface"):road["surface"]=t["surface"]
                    roads.append(road)
        if t.get("barrier")=="city_wall" or t.get("historic") in {"citywalls","city_wall"}:
            for n,line in enumerate(geo.clip_line(getpoints(ids),bounds)):
                wall={"id":way,"name":geo.label(t),"type":t.get("historic",t.get("barrier","city_wall")),"points":[geo.rounded(q) for q in geo.simplify(line,.3)]}
                if n:wall["part"]=n
                h=geo.num(t.get("height"))
                if h and 1<h<40:wall["height"]=h
                walls.append(wall)
        st=t.get("natural") if t.get("natural") in {"beach","sand","grassland","scrub","wood","water"} else t.get("leisure") if t.get("leisure") in {"park","garden","pitch"} else t.get("landuse") if t.get("landuse") in {"grass","recreation_ground","forest","farmland","orchard","cemetery"} else None
        if st:
            ring=geom(ids)
            if len(ring)>2 and abs(geo.area(ring))>10:
                surfaces.append({"id":way,"type":st,"name":geo.label(t),"points":[geo.rounded(q) for q in ring]})
        if t.get("building") not in (None,"no"):
            ring=geom(ids)
            if len(ring)>2 and abs(geo.area(ring))>4:
                b={"id":way,"points":[geo.rounded(q) for q in ring]}
                if geo.label(t):b["name"]=geo.label(t)
                if t["building"]!="yes":b["type"]=t["building"]
                levels=geo.num(t.get("building:levels"));height=geo.num(t.get("height"))
                if levels and 0<levels<50:b["levels"]=levels
                if height and 1<height<200:b["height"]=height
                buildings.append(b)
        k=marker(t)
        if k:
            q=getpoints(ids[:-1] if ids[0]==ids[-1] else ids)
            if q:
                c=[sum(v[i] for v in q)/len(q) for i in (0,1)]
                if inside(c):landmarks.append({"id":way,"name":geo.label(t),"type":k,"point":geo.rounded(c)})
    for node,t in sorted(ntags.items()):
        k=marker(t)
        if k and inside(nodes[node]) and not any(l["name"]==geo.label(t) and math.dist(l["point"],nodes[node])<60 for l in landmarks):
            landmarks.append({"id":node,"name":geo.label(t),"type":k,"point":geo.rounded(nodes[node])})
    coast=[];land=[];incomplete=0
    for chain in geo.stitch_coast(ways,nodes):
        for section in geo.clip_line(chain,bounds):
            coast.append([geo.rounded(v) for v in geo.simplify(section,.6)])
            if math.dist(section[0],section[-1])<.03: l=section[:-1]
            else:l=boundary_land(section,bounds)
            if l and len(l)>2:land.append([geo.rounded(v) for v in l])
            else:incomplete+=1
    if not land:raise ValueError("No complete coast / land geometry. Use a complete coastal extract.")
    links=[[] for _ in graph_nodes]
    for a,b,_,_ in edges:links[a].append(b);links[b].append(a)
    seen=set();components=[]
    for i,neighbors in enumerate(links):
        if i in seen or not neighbors:continue
        queue=[i];seen.add(i)
        for s in queue:
            for v in links[s]:
                if v not in seen:seen.add(v);queue.append(v)
        components.append(len(queue))
    sources={"type":"OpenStreetMap API XML, merged by original OSM node and way ID","url":"https://api.openstreetmap.org/api/0.6/map","bbox":args.bbox,"date":args.date,"license":"ODbL 1.0","licenseUrl":"https://www.openstreetmap.org/copyright","tiles":provenance,"projection":"Local equirectangular in metres, X east, Z south. Flat terrain."}
    payload=dict(origin=geo.ORIGIN,bounds=[round(v,2) for v in bounds],nodes=graph_nodes,edges=edges,roads=roads,ways=way_ids,buildings=buildings,landmarks=landmarks,coast=coast,land=land,walls=walls,surfaces=surfaces,attribution=geo.ATTRIBUTION,source=sources,stats={"components":len(components),"largestComponent":max(components,default=0),"coastFragmentsIncomplete":incomplete})
    encoded=json.dumps(payload,ensure_ascii=False,separators=(",",":"))
    payload["id"]="el-jadida-city-"+hashlib.sha256(encoded.encode()).hexdigest()[:12]
    args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps(payload,ensure_ascii=False,separators=(",",":"))+"\n")
    print(json.dumps({"id":payload["id"],"roads":len(roads),"edges":len(edges),"nodes":len(graph_nodes),"buildings":len(buildings),"land":len(land),"coast":len(coast),"surfaces":len(surfaces),"stats":payload["stats"],"bytes":args.output.stat().st_size},ensure_ascii=False),flush=True)
if __name__=="__main__":main()
