"""Bounded deterministic atlas sampling for integrated scene review, not simulation."""
import math

EFFECTS=("foam","snow-particles","splash")
CONTROL_SAMPLE="05-swim-01"

def atlas(layout,width,height):
    if (not isinstance(layout,dict) or set(layout)!={"columns","rows","frames","fps"}):
        raise ValueError("Invalid effect layout")
    c,r,n,fps=(layout[k] for k in ("columns","rows","frames","fps"))
    if (any(type(x) is not int or x<=0 for x in (c,r,n,width,height))
            or c*r!=n or n>64 or max(width,height)>4096 or width%c or height%r
            or type(fps) not in (int,float) or not math.isfinite(fps)
            or not (fps==0 if n==1 else 1<=fps<=60)):
        raise ValueError("Invalid atlas geometry or rate")
    return width//c,height//r

def frame_at(layout,seconds,loop):
    if not math.isfinite(seconds) or seconds<0:
        raise ValueError("Invalid review time")
    n=layout["frames"]
    i=math.floor(seconds*layout["fps"])
    return i%n if loop else min(i,n-1)

def uv_rect(layout,width,height,index):
    cw,ch=atlas(layout,width,height)
    if type(index) is not int or not 0<=index<layout["frames"]:
        raise ValueError("Invalid effect frame")
    x=(index%layout["columns"])*cw
    y=(index//layout["columns"])*ch
    # PNG rows start at the top; Blender UV origin is bottom left.
    # Inset to pixel centers to prevent neighboring atlas cell bleed.
    return [(x+.5)/width,1-(y+ch-.5)/height,
            (x+cw-.5)/width,1-(y+.5)/height]

def schedule(sample,layouts):
    """Prescribed review clock and locations, not event detection."""
    x,y,_=sample["bearPlacement"]
    t=sample["reviewTimeSeconds"]
    result=[]
    def add(asset,seconds,loop,location,width,mode):
        result.append(dict(asset=asset,frame=frame_at(layouts[asset],seconds,loop),
                           positionMetres=location,widthMetres=width,orientation=mode))
    add("foam",t,True,[x+.55,y-.85,.025],.85,"horizontal")
    add("snow-particles",t,True,[x+.65,y-.7,1.5],.55,"camera-facing")
    add("snow-particles",t+.17,True,[x-.75,y-.6,1.7],.4,"camera-facing")
    if sample["bearClip"] in ("swim","climb"):
        add("splash",sample["bearPhase"],False,[x-.35,y-.65,.4],.75,"camera-facing")
    return result
