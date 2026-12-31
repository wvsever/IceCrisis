"""Prescribed translation-only capture review, not a gameplay catch decision."""
import math
from scene_contacts import require, number
from scene_landmarks import BEAR, FISH, point
from scene_sequence import bounds

SAMPLES=("03-catch-01","03-catch-02","04-land-00","04-land-01","04-land-02")
TOLERANCE_METRES=1e-5

def scheduled(sample, mapped):
    return mapped and sample["name"] in SAMPLES

def translation(mouth, anchor):
    return [a-b for a,b in zip(point(mouth),point(anchor))]

def shifted(p, delta):
    return [a+b for a,b in zip(point(p),point(delta))]

def near(a,b):
    return math.dist(point(a),point(b))<=TOLERANCE_METRES

def validate_capture(frame, mapped):
    evidence=frame.get("captureReview")
    if not scheduled(frame,mapped):
        require(evidence is None,"Unexpected capture review")
        return
    require(isinstance(evidence,dict) and set(evidence)=={
        "status","file","sha256","renderSeconds","appliedTranslationMetres",
        "attachedAnchorMetres","attachedFishBounds","freeAnchorDistanceMetres",
        "attachmentResidualMetres"},"Incomplete capture review")
    require(evidence["status"]=="PRESCRIBED_TRANSLATION_ONLY" and
            evidence["file"]==frame["name"]+"-attached.png","Incorrect capture evidence identity")
    positions=frame["landmarkDiagnostics"]["positionsMetres"]
    mouth,anchor=positions[BEAR]["mouth"],positions[FISH]["captureAnchor"]
    delta=point(evidence["appliedTranslationMetres"])
    attached=point(evidence["attachedAnchorMetres"])
    require(near(delta,translation(mouth,anchor)),"Incorrect capture translation")
    require(near(attached,shifted(anchor,delta)) and near(attached,mouth),
            "Incorrect attached anchor")
    for key,expected in (("freeAnchorDistanceMetres",math.dist(mouth,anchor)),
                         ("attachmentResidualMetres",math.dist(mouth,attached))):
        value=evidence[key]
        require(number(value) and value>=0 and math.isclose(value,expected,rel_tol=0,abs_tol=TOLERANCE_METRES),
                "Incorrect capture distance")
    free=bounds(frame["fishBounds"])
    actual=bounds(evidence["attachedFishBounds"])
    for a,b in zip(free,actual):
        require(near(list(b),shifted(list(a),delta)),"Incorrect translated fish bounds")
    require(number(evidence["renderSeconds"]) and evidence["renderSeconds"]>=0,
            "Invalid capture render time")
