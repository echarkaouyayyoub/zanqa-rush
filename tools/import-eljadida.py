#!/usr/bin/env python3
"""Extract reproducible, ODbL-licensed El Jadida map geometry from an OSM .osm XML file.

Stdlib only. Run with:
  python3 tools/import-eljadida.py /path/to/eljadida.osm
Optional output path and preview PNG (matplotlib required only for preview).
"""
import argparse
import hashlib
import json
import math
import re
import xml.etree.ElementTree as ET
from pathlib import Path

SOURCE_BBOX = [-8.516, 33.245, -8.483, 33.266]
SOURCE_URL = "https://api.openstreetmap.org/api/0.6/map?bbox=" + ",".join(map(str,SOURCE_BBOX))
ATTRIBUTION = "© OpenStreetMap contributors"
ORIGIN = [-8.4996542, 33.2496777]  # OSM node 6805666584, on Avenue Mohammed VI
# Operator-selected closed circuit: exact slices of OSM ways. Direction is the
# intended direction of play; each slice respects the mapped way's oneway tag.
ROUTE = [
    (546214539, 6805666584, 5267140761),
    (104176884, 5267140761, 5269021527),
    (727857370, 5269021527, 6820859356),
    (1059660403, 6820859356, 5514939034),
    (104176395, 5514939034, 1202076880),
    (1059661059, 1202076880, 1202070970),
    (1059661058, 1202070970, 1202077957),
    (1097410568, 1202077957, 5272808312),
    (104177209, 5272808312, 11204456993),
    (104177454, 11204456993, 1541301856),
    (104177362, 1541301856, 1202078941),
    (104177051, 1202078941, 1541301855),
    (597392741, 1541301855, 1538591936),
    (407494958, 1538591936, 1538591929),
    (546214539, 1538591929, 6805666584),
]
# Named landmarks are explicitly tagged in the OSM source. No fabricated
# coordinates or buildings are added by this import.
DRIVE = {"trunk", "trunk_link", "primary", "primary_link", "secondary", "secondary_link",
         "tertiary", "tertiary_link", "residential", "unclassified", "living_street", "service"}
WALK = {"footway", "pedestrian", "path", "steps", "cycleway", "track"}
ROAD_WIDTHS = {
    "trunk": 12, "primary": 11, "secondary": 10, "tertiary": 9,
    "residential": 7, "unclassified": 6.4, "living_street": 4.5, "service": 4,
    "footway": 1.8, "pedestrian": 3.5, "path": 1.3, "steps": 1.6, "cycleway": 2.4, "track": 3.5,
}
M_PER_DEG = 111195.0802335329
X_PER_DEG = M_PER_DEG * math.cos(math.radians(ORIGIN[1]))
# Cropped central El Jadida and Atlantic harbor. Source itself covers a larger
# area; the southern border below remains inside its downloaded bbox.
CROP = [-8.512,33.2455,-8.491,33.2601]

def project(p):
    lon, lat = p
    return ((lon - ORIGIN[0])*X_PER_DEG, (ORIGIN[1]-lat)*M_PER_DEG)

def rounded(p):
    return [round(v,2) for v in p]

def label(t):
    return t.get("name:fr") or t.get("name") or ""

def parse_tags(element):
    return {t.get("k"): t.get("v") for t in element.findall("tag")}

def num(value):
    if not value:
        return None
    m = re.match(r"^\s*(\d+(?:\.\d+)?)\s*(?:m)?\s*$",value)
    return float(m.group(1)) if m else None

def width_for(t):
    h=t.get("highway")
    measured=num(t.get("width"))
    if measured is not None and 0.6<=measured<=35:
        return measured
    lanes=num(t.get("lanes"))
    if lanes and h in DRIVE:
        return round(max(3.0,min(lanes*3.25,25)),1)
    return ROAD_WIDTHS.get(h.removesuffix("_link"),5)

def clipped_line(a,b,bounds):
    """Liang–Barsky segment/bbox clipping."""
    x,z=a; dx=b[0]-x; dz=b[1]-z
    xmin,zmin,xmax,zmax=bounds
    low,high=0.,1.
    for p,q in ((-dx,x-xmin),(dx,xmax-x),(-dz,z-zmin),(dz,zmax-z)):
        if abs(p)<1e-10:
            if q<0:return None
        else:
            r=q/p
            if p<0:low=max(low,r)
            else:high=min(high,r)
            if low>high:return None
    return ((x+low*dx,z+low*dz),(x+high*dx,z+high*dz))

def clip_line(points,bounds):
    parts=[]; line=[]
    for p,q in zip(points,points[1:]):
        l=clipped_line(p,q,bounds)
        if l is None:
            if len(line)>1:parts.append(line)
            line=[]
            continue
        a,b=l
        if math.dist(a,b)<1e-6:continue
        if line and math.dist(a,line[-1])>1e-5:
            if len(line)>1:parts.append(line)
            line=[]
        if not line:line=[a]
        line.append(b)
    if len(line)>1:parts.append(line)
    return parts

def dist_segment(p,a,b):
    vx,vz=b[0]-a[0],b[1]-a[1]
    d=vx*vx+vz*vz
    t=max(0.,min(1.,((p[0]-a[0])*vx+(p[1]-a[1])*vz)/d)) if d>1e-10 else 0.
    return math.hypot(p[0]-a[0]-t*vx,p[1]-a[1]-t*vz)

def simplify(points,tol=.55):
    if len(points)<3:return list(points)
    distances=[dist_segment(p,points[0],points[-1]) for p in points[1:-1]]
    m=max(distances)
    if m<=tol:return [points[0],points[-1]]
    j=distances.index(m)+1
    return simplify(points[:j+1],tol)[:-1]+simplify(points[j:],tol)

def area(p):
    return .5*sum(a[0]*b[1]-a[1]*b[0] for a,b in zip(p,p[1:]+p[:1]))

def clip_poly(poly,bounds):
    """Sutherland–Hodgman clipping against axis-aligned rectangular crop."""
    xmin,zmin,xmax,zmax=bounds
    for axis,side,value in [(0,1,xmin),(0,-1,xmax),(1,1,zmin),(1,-1,zmax)]:
        if not poly:return []
        new=[]
        def inside(p):return side*(p[axis]-value)>=-1e-9
        def intersection(a,b):
            t=(value-a[axis])/(b[axis]-a[axis])
            return (a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]))
        a=poly[-1]
        for b in poly:
            ia,ib=inside(a),inside(b)
            if ia!=ib:new.append(intersection(a,b))
            if ib:new.append(b)
            a=b
        poly=new
    return poly

def clip_ring(p,bounds):
    if p[0]==p[-1]:p=p[:-1]
    p=clip_poly(p,bounds)
    if len(p)<3:return []
    # Simplify closed rings by splitting across most distant vertex; avoid
    # accidentally collapsing narrow footprint features near the first point.
    k=max(range(1,len(p)),key=lambda i:math.dist(p[0],p[i]))
    s=simplify(p[:k+1],.34)[:-1]+simplify(p[k:]+[p[0]],.34)[:-1]
    if len(s)<3:return p
    return s

def stitch_coast(ways,xy):
    chains=[]
    # The OSM coastline direction places land on the left in geographic
    # coordinates (right of directed line in our X-east/Z-south coordinates).
    source=[ids for t,ids in ways.values() if t.get("natural")=="coastline" and all(n in xy for n in ids)]
    while source:
        chain=source.pop(0)
        changed=True
        while changed:
            changed=False
            for i,ids in enumerate(source):
                if chain[-1]==ids[0]:
                    chain=chain+ids[1:]
                elif chain[0]==ids[-1]:
                    chain=ids[:-1]+chain
                else:continue
                source.pop(i);changed=True;break
        chains.append([xy[n] for n in chain])
    return chains

def preview(data,path):
    import matplotlib.pyplot as plt
    from matplotlib.collections import PolyCollection,LineCollection
    fig,ax=plt.subplots(figsize=(10,8),layout="constrained")
    ax.set_facecolor("#abcdd8")
    ax.add_collection(PolyCollection(data["land"],facecolors="#e7dfcb",edgecolors="#718988",linewidths=.8))
    ax.add_collection(PolyCollection([b["points"] for b in data["buildings"]],facecolors="#b4a89b",edgecolors="none"))
    ax.add_collection(LineCollection([r["points"] for r in data["roads"]],colors="#faf5ed",linewidths=.75))
    p=[(a,c) for a,b,c in data["route"]]
    ax.plot(*zip(*(p+[p[0]])),c="#c44825",lw=3.0)
    ax.scatter(*p[0],c="#194b6b",edgecolors="white",s=60,zorder=4)
    for l in data["landmarks"]:
        if not any(k in l["name"] for k in ["Ville portugaise","Port d'El Jadida","Plage Deauville","Plage L'Moune","Palais du Gouverneur"]):continue
        ax.scatter(*l["point"],s=9,c="#1d3c4d",zorder=5)
        ax.annotate(l["name"],l["point"],xytext=(6,6),textcoords="offset points",fontsize=8)
    xmin,zmin,xmax,zmax=data["bounds"]
    ax.set(xlim=(xmin,xmax),ylim=(zmax,zmin),aspect="equal",xlabel="Est (m)",ylabel="Sud (m)",title="El Jadida | circuit urbain ZANQA RUSH")
    ax.text(.01,.01,data["attribution"],transform=ax.transAxes,size=8)
    fig.savefig(path,dpi=120)
    plt.close(fig)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input",type=Path)
    parser.add_argument("-o","--output",type=Path,default=Path(__file__).resolve().parents[1]/"data/eljadida.geo.json")
    parser.add_argument("--preview",type=Path)
    parser.add_argument("--date",default="2026-12-19",help="Retrieval date of source snapshot")
    args=parser.parse_args()
    root=ET.parse(args.input).getroot()
    nodes={int(n.get("id")):(float(n.get("lon")),float(n.get("lat"))) for n in root.findall("node")}
    node_tags={int(n.get("id")):parse_tags(n) for n in root.findall("node") if n.find("tag") is not None}
    xy={n:project(p) for n,p in nodes.items()}
    ways={int(w.get("id")):(parse_tags(w),[int(n.get("ref")) for n in w.findall("nd")]) for w in root.findall("way")}
    first=project((CROP[0],CROP[3]));last=project((CROP[2],CROP[1]))
    bounds=(*first,*last)
    route_nodes=[]; route_segments=[]; total=0
    for way,start,end in ROUTE:
        t,ids=ways[way]
        a,b=ids.index(start),ids.index(end)
        assert t.get("highway") in DRIVE and t.get("highway")!="service",(way,t)
        assert t.get("access") not in {"private","no"} and t.get("motor_vehicle") not in {"private","no"},(way,t)
        assert not (a>b and t.get("oneway") in {"yes","true","1"}) and not (a<b and t.get("oneway")=="-1"),(way,t)
        p=ids[a:b+1] if a<b else ids[b:a+1][::-1]
        distance=sum(math.dist(xy[a],xy[b]) for a,b in zip(p,p[1:]))
        if route_nodes:assert route_nodes[-1]==p[0],(way,start)
        route_segments.append(dict(id=way,name=label(t),highway=t["highway"],width=width_for(t),startNode=start,endNode=end,startM=round(total,2),length=round(distance,2)))
        route_nodes.extend(p if not route_nodes else p[1:])
        total+=distance
    assert route_nodes[-1]==route_nodes[0]
    route_nodes=route_nodes[:-1]  # closure implicit
    assert len(set(route_nodes))==len(route_nodes)
    route=[xy[n] for n in route_nodes]
    # Check node-via turn restrictions in this extract. This is not intended
    # to serve as a navigation engine or certify suitability for road traffic.
    transitions={(a["id"],b["id"],a["endNode"]) for a,b in zip(route_segments,route_segments[1:]+route_segments[:1]) if a["id"]!=b["id"]}
    for relation in root.findall("relation"):
        t=parse_tags(relation)
        if t.get("type")!="restriction":continue
        members={m.get("role"):(m.get("type"),int(m.get("ref"))) for m in relation.findall("member")}
        if not {"from","to","via"}.issubset(members) or members["via"][0]!="node":continue
        a,b,v=(members[k][1] for k in ("from","to","via"))
        restriction=t.get("restriction:motorcar",t.get("restriction",""))
        for f,to,via in transitions:
            if f==a and via==v:
                assert not ((restriction.startswith("no_") and to==b) or (restriction.startswith("only_") and to!=b)), ("Restricted turn",relation.get("id"))
    sectors=[]
    for w in route_segments:
        w["fraction"]=round(w["startM"]/total,6)
        if w["id"] not in {546214539,1059660403,1097410568,104177209,104177454,597392741}:continue
        if w["id"]==546214539 and sectors:continue
        name=w["name"] or "Centre-ville"
        sectors.append({"fraction":w["fraction"],"name":name})

    roads=[];buildings=[];landmarks=[];walls=[];surfaces=[]
    def feature_points(ids):
        # API includes referenced way nodes in the extract. Reject incomplete
        # ways rather than bridging missing geography.
        if any(n not in xy for n in ids):return []
        return [xy[n] for n in ids]
    def in_bounds(p):
        return bounds[0]<=p[0]<=bounds[2] and bounds[1]<=p[1]<=bounds[3]
    def landmark(t):
        if "historic" in t and label(t):return "historic"
        if t.get("industrial")=="port":return "port"
        if t.get("natural")=="beach" and label(t):return "beach"
        if t.get("amenity")=="place_of_worship" and label(t):return "mosque"
        if t.get("tourism") in {"attraction","museum","viewpoint"} and label(t):return "tourism"
        return None
    for way,(t,ids) in ways.items():
        if not ids:continue
        if t.get("highway") in DRIVE|WALK:
            p=feature_points(ids)
            for i,line in enumerate(clip_line(p,bounds)):
                if len(line)<2:continue
                s=simplify(line,.35)
                if len(s)<2:continue
                road=dict(id=way,name=label(t),highway=t["highway"],width=width_for(t),points=[rounded(q) for q in s])
                if i:road["part"]=i
                if t.get("oneway") in {"yes","1","true"}:road["oneway"]=True
                elif t.get("oneway")=="-1":road["oneway"]=-1
                if t.get("surface"):road["surface"]=t["surface"]
                roads.append(road)
        if t.get("barrier")=="city_wall" or t.get("historic") in {"citywalls","city_wall"}:
            for i,line in enumerate(clip_line(feature_points(ids),bounds)):
                wall=dict(id=way,name=label(t),type=t.get("historic",t.get("barrier","city_wall")),points=[rounded(q) for q in simplify(line,.28)])
                if i:wall["part"]=i
                height=num(t.get("height"))
                if height and 1<height<40:wall["height"]=height
                walls.append(wall)
        surface_type=t.get("natural") if t.get("natural") in {"beach","sand","grassland","scrub"} else t.get("leisure") if t.get("leisure") in {"park","garden","pitch"} else t.get("landuse") if t.get("landuse") in {"grass","recreation_ground","forest"} else None
        if surface_type and ids[0]==ids[-1]:
            p=feature_points(ids)
            if p:
                ring=clip_ring(p,bounds)
                if len(ring)>2 and abs(area(ring))>10:
                    surfaces.append(dict(id=way,type=surface_type,name=label(t),points=[rounded(q) for q in ring]))
        if t.get("building") not in (None,"no") and ids[0]==ids[-1]:
            p=feature_points(ids)
            if not p:continue
            if max(q[0] for q in p)<bounds[0] or min(q[0] for q in p)>bounds[2] or max(q[1] for q in p)<bounds[1] or min(q[1] for q in p)>bounds[3]:continue
            s=clip_ring(p,bounds)
            if len(s)<3 or abs(area(s))<4:continue
            building=dict(id=way,points=[rounded(q) for q in s])
            if label(t):building["name"]=label(t)
            if t["building"]!="yes":building["type"]=t["building"]
            if t.get("building:levels"):
                n=num(t["building:levels"])
                if n is not None and 0<n<50:building["levels"]=n
            if t.get("height"):
                n=num(t["height"])
                if n is not None and 1<n<200:building["height"]=n
            buildings.append(building)
        kind=landmark(t)
        if kind:
            p=feature_points(ids[:-1] if ids[0]==ids[-1] else ids)
            if p:
                c=(sum(a[0] for a in p)/len(p),sum(a[1] for a in p)/len(p))
                if in_bounds(c):landmarks.append(dict(id=way,name=label(t),type=kind,point=rounded(c)))
    for n,t in node_tags.items():
        kind=landmark(t)
        if kind and in_bounds(xy[n]):
            if any(l["name"]==label(t) and math.dist(l["point"],xy[n])<60 for l in landmarks):continue
            landmarks.append(dict(id=n,name=label(t),type=kind,point=rounded(xy[n])))
    # Preserve the main coastline orientation and then close it along the
    # south outside the crop. Clipped land polygon is independent of the sea.
    chains=stitch_coast(ways,xy)
    coast=[];land=[]
    for chain in chains:
        for segment in clip_line(chain,bounds):
            coast.append([rounded(p) for p in simplify(segment,.65)])
        if chain[0]==chain[-1]:
            p=clip_poly(chain[:-1],bounds)
        else:
            # Here the mainland coastline begins east of the crop and ends to
            # the west. Use the known mainland (south) side to close it.
            assert chain[0][0]>bounds[2] and chain[-1][0]<bounds[0], "Unexpected coastline fragment: update crop or source"
            south=bounds[3]+1000
            p=clip_poly(chain+[(chain[-1][0],south),(chain[0][0],south)],bounds)
        if len(p)>2:land.append([rounded(q) for q in p])
    assert land,"No land polygon; source coastline incomplete"
    dataset={
        "origin":ORIGIN,
        "route":[[round(x,2),0,round(z,2)] for x,z in route],
        "routeGeo":[list(nodes[n]) for n in route_nodes],
        "routeNodeIds":route_nodes,
        "routeLengthM":round(total,2),
        "routeSegments":route_segments,
        "roads":roads,
        "buildings":buildings,
        "coast":coast,
        "land":land,
        "landmarks":landmarks,
        "walls":walls,
        "surfaces":surfaces,
        "sectors":sectors,
        "bounds":[round(i,2) for i in bounds],
        "attribution":ATTRIBUTION,
        "source":dict(url=SOURCE_URL,date=args.date,license="ODbL 1.0",licenseUrl="https://www.openstreetmap.org/copyright",sha256=hashlib.sha256(args.input.read_bytes()).hexdigest(),bbox=SOURCE_BBOX,projection="Local equirectangular, metres: X east, Z south; no surveyed elevation."),
    }
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(dataset,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    print(f"Route {total:.2f}m, {len(route)} nodes, {len(roads)} roads, {len(buildings)} buildings, {len(coast)} coastline parts, {len(land)} land polygons, {len(landmarks)} landmarks, {len(walls)} walls, {len(surfaces)} surfaces; {args.output.stat().st_size:,} bytes")
    if args.preview:preview(dataset,args.preview)

if __name__=="__main__":
    main()
