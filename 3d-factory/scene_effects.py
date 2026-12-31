"""Bounded deterministic atlas sampling for integrated scene review, not simulation."""
import math

from scene_sequence import STAGES

EFFECTS=("foam","snow-particles","splash")
# The prescribed path puts the bear in the water at the end of the swim stage;
# the splash starts shortly before that sample and is large when it is taken.
CONTROL_SAMPLE="05-swim-02"
WATER_ENTRY=STAGES.index("swim")+.65
FOAM_WIDTH=2.4
SPLASH_WIDTH=2.0
SNOW_CARDS=28
CARDS={"foam":1,"snow-particles":SNOW_CARDS,"splash":1}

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
    add("foam",t,True,[x+.1,y-.2,.025],FOAM_WIDTH,"horizontal")
    # Snow is a drift of small separate particles. Irrational strides scatter
    # the cards evenly without random state; every card falls and wraps.
    for i in range(SNOW_CARDS):
        u,v,w=((i+.5)*k%1 for k in (.7548776662,.5698402910,.3819660113))
        add("snow-particles",t+i*.37,True,
            [x+(u-.5)*5,y-2+v*3.5,.4+(w*2.6-t*.6)%2.6],.07+.07*((i*.618034)%1),"camera-facing")
    since=t-WATER_ENTRY
    layout=layouts["splash"]
    if 0<=since<layout["frames"]/layout["fps"]:
        # Just behind the bear, which stays visible, with the card centre raised
        # so its lower part stays above the water.
        add("splash",since,False,[x,y+.3,SPLASH_WIDTH*.42],SPLASH_WIDTH,"camera-facing")
    return result
