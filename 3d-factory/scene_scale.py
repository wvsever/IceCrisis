"""Compare canonical glTF Y-up model bounds to Blender Z-up imported rest bounds."""
import math

def require_scale(canonical, imported):
    if not (isinstance(canonical,(list,tuple)) and isinstance(imported,(list,tuple))
            and len(canonical)==len(imported)==3
            and all(isinstance(x,(int,float)) and not isinstance(x,bool) and math.isfinite(x) and x>0
                    for x in list(canonical)+list(imported))):
        raise ValueError("Invalid scale evidence")
    expected = [canonical[0],canonical[2],canonical[1]]
    # Absolute floor covers float precision for small assets, relative tolerance
    # covers normal import roundoff; a real mismatch requires independent review.
    if any(abs(a-b)>max(.0001,.01*a) for a,b in zip(expected,imported)):
        raise ValueError("Imported bind/rest dimensions disagree with canonical model: expected "+str(expected)+", measured "+str(list(imported)))
    return expected
