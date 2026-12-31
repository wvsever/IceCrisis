"""Explicit runtime-bound review landmarks. Bone points are not contact surfaces."""
import math
from scene_contacts import FLOES, number, require, witness

BEAR="polar-bear-cub"
FISH="arctic-fish"
PAWS=("frontLeftPaw","frontRightPaw","rearLeftPaw","rearRightPaw")
ROLES={BEAR:PAWS+("mouth",),FISH:("captureAnchor",)}

def point(p):
    require(isinstance(p,list) and len(p)==3 and all(number(x) for x in p),
            "Invalid landmark point")
    return p

def fixture_mapping(assets):
    # Explicitly arbitrary synthetic bone-local probes, never anatomical truth.
    offsets={BEAR:{role:{"bone":"root","offsetMetres":[x,0.,-.15]}
                   for role,x in zip(PAWS,(-.2,.2,-.3,.3))},
             FISH:{"captureAnchor":{"bone":"tip","offsetMetres":[0.,.1,0.]}}}
    offsets[BEAR]["mouth"]={"bone":"tip","offsetMetres":[0.,.2,0.]}
    rows={a["id"]:a for a in assets}
    return {k:{"revision":rows[k]["revision"],"runtimeSHA256":rows[k]["runtime"][0]["sha256"],
               "points":v} for k,v in offsets.items()}

def validate_mapping(mapping, assets):
    if mapping is None:
        return
    require(isinstance(mapping,dict) and set(mapping)==set(ROLES),"Incomplete landmark asset mapping")
    rows={a["id"]:a for a in assets}
    for asset,roles in ROLES.items():
        m=mapping[asset]
        require(set(m)=={"revision","runtimeSHA256","points"},"Unknown landmark mapping field")
        require(m["revision"]==rows[asset]["revision"] and
                m["runtimeSHA256"]==rows[asset]["runtime"][0]["sha256"],"Stale landmark mapping")
        require(isinstance(m["points"],dict) and set(m["points"])==set(roles),"Incomplete landmark roles")
        for spec in m["points"].values():
            require(set(spec)=={"bone","offsetMetres"},"Unknown landmark point field")
            name=spec["bone"]
            require(isinstance(name,str) and 0<len(name)<=128 and not any(ord(c)<32 for c in name),
                    "Invalid landmark bone")
            require(math.hypot(*point(spec["offsetMetres"]))<=5.,"Landmark offset budget exceeded")

def relative(mouth, fish):
    a,b=point(mouth),point(fish)
    return {"fishMinusMouthMetres":[y-x for x,y in zip(a,b)],"distanceMetres":math.dist(a,b)}

def validate_evidence(row, mapping, synthetic):
    if mapping is None:
        require(row=={"status":"UNSUPPORTED_NO_MAPPING"},"Unmapped anatomical claim")
        return
    require(set(row)=={"status","positionsMetres","pawFloeClearance","mouthToFishSurface","captureAnchorRelation"},
            "Incomplete landmark evidence")
    require(row["status"]==("SYNTHETIC_PROBES" if synthetic else "REVIEWER_MAPPED_UNVERIFIED"),
            "Incorrect landmark evidence status")
    p=row["positionsMetres"]
    require(set(p)==set(ROLES),"Missing landmark asset positions")
    for asset,roles in ROLES.items():
        require(set(p[asset])==set(roles),"Missing landmark role positions")
        for v in p[asset].values():
            point(v)
    mouth=p[BEAR]["mouth"]
    fish=p[FISH]["captureAnchor"]
    require(row["captureAnchorRelation"]==relative(mouth,fish),"Invalid capture anchor relation")
    nearest=row["mouthToFishSurface"]
    require(nearest["sourceVertexMetres"]==mouth and witness(nearest,"distanceMetres")>=0,
            "Incorrect mouth proximity witness")
    require(set(row["pawFloeClearance"])==set(PAWS),"Missing paw clearance")
    for role, by_floe in row["pawFloeClearance"].items():
        require(set(by_floe)==set(FLOES),"Missing paw floe")
        for hit in by_floe.values():
            if hit is not None:
                require(hit["sourceVertexMetres"]==p[BEAR][role],"Incorrect paw witness source")
                witness(hit,"verticalClearanceMetres",True)
