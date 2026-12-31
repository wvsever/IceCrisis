"""Conservative indexed shell eligibility, not proof of an embedded solid."""
import math
import time
import resource

def inspect_shell(faces, excluded_objects, contact_faces, eps):
    started=time.perf_counter()
    vertices,edges,links={}, {}, {}
    seen=set()
    duplicate=inconsistent=invalid_indices=0
    for face in faces:
        ids,points=face[4],face[5]
        if len(set(ids))!=3:
            invalid_indices+=1
            continue
        key=tuple(sorted(ids))
        if key in seen:
            duplicate+=1
        seen.add(key)
        for v,point in zip(ids,points):
            if v in vertices and vertices[v]!=point:
                inconsistent+=1
            vertices[v]=point
        for i,j in zip(ids,ids[1:]+ids[:1]):
            key=(min(i,j),max(i,j))
            c,d=edges.get(key,(0,0))
            edges[key]=(c+1,d+(1 if i<j else -1))
        for i,v in enumerate(ids):
            a,b=ids[(i+1)%3],ids[(i+2)%3]
            graph=links.setdefault(v,{})
            graph.setdefault(a,[]).append(b)
            graph.setdefault(b,[]).append(a)
    bad_links=0
    examples=[]
    for v,graph in links.items():
        valid=all(len(n)==2 and len(set(n))==2 for n in graph.values())
        if valid:
            visited=set()
            stack=[next(iter(graph))]
            while stack:
                node=stack.pop()
                if node in visited:
                    continue
                visited.add(node)
                stack.extend(n for n in graph[node] if n not in visited)
            valid=len(visited)==len(graph)
        if not valid:
            bad_links+=1
            if len(examples)<12:
                examples.append(v)
    boundary=sum(c==1 for c,d in edges.values())
    nonmanifold=sum(c>2 for c,d in edges.values())
    orientation=sum(c==2 and d!=0 for c,d in edges.values())
    excluded=any(f[2] in excluded_objects for f in faces)
    affected=sum((f[2],f[3]) in contact_faces for f in faces)
    reasons=[]
    for condition,reason in (
        (len(faces)<4,"too-few-faces"),(invalid_indices,"repeated-face-index"),
        (duplicate,"duplicate-indexed-face"),(inconsistent,"inconsistent-indexed-position"),
        (boundary,"open-boundary"),(nonmanifold,"nonmanifold-edge"),
        (orientation,"inconsistent-edge-orientation"),(bad_links,"nonmanifold-vertex-link"),
        (excluded,"object-has-excluded-degenerate-face"),(affected,"observed-or-possible-self-contact")):
        if condition:
            reasons.append(reason)
    volume=None
    if faces and not reasons:
        origin=faces[0][5][0]
        def term(face):
            a,b,c=(tuple(x-y for x,y in zip(p,origin)) for p in face[5])
            return (a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6
        volume=math.fsum(term(f) for f in faces)
        if not math.isfinite(volume) or abs(volume)<=eps**3:
            reasons.append("zero-or-unresolved-signed-volume")
    return {"eligible":not reasons,"reasons":reasons,"faceCount":len(faces),"vertexCount":len(vertices),
            "edgeCount":len(edges),"boundaryEdges":boundary,"nonmanifoldEdges":nonmanifold,
            "inconsistentOrientationEdges":orientation,"nonmanifoldVertexLinks":bad_links,
            "nonmanifoldVertexExamples":examples,"duplicateIndexedFaces":duplicate,
            "inconsistentIndexedPositions":inconsistent,"repeatedFaceIndices":invalid_indices,
            "objectHasExcludedDegenerateFace":excluded,"selfContactAffectedFaces":affected,
            "signedVolumeCubicMetres":volume,"elapsedSeconds":time.perf_counter()-started,
            "processPeakRssKiB":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
            "interpretation":"Indexed vertex-link and edge checks plus sampled-pose contact exclusions; not complete embedded-solid certification."}
