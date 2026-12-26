from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
import hashlib, subprocess, shutil, json

root=Path("build-consultant")
out=root/"output"
out.mkdir(exist_ok=True)
src=Path("candidates/characters")
a=src/"consultant-a.png"
b=src/"consultant-b.png"
def blob(p):
    data=p.read_bytes()
    return hashlib.sha1(f"blob {len(data)}\0".encode()+data).hexdigest()
assert blob(a)=="391269dad9a7fc9f9fb1548d24b2f2ab924a913f"
assert blob(b)=="56b0aa8d663bcb477cbbcc7a4902f5a05a47209a"
for i,sha in enumerate(["446413ecd569d06bc5d3361c2336f4d88c0179f7","1866f212ead4b39dfeee5f36a05a93bdbac6b6e1"]):
    assert blob(root/f"swim{i}.png")==sha
A=Image.open(a)
B=Image.open(b)
assert A.mode==B.mode=="RGBA" and A.size==B.size==(1448,1086)
# Use an interior region of the knitted scarf on A's idle pose.
sample=A.crop((228,196,244,246)).convert("RGB").convert("YCbCr")
from statistics import median
cb,cr=[median([p[k] for p in sample.getdata()]) for k in (1,2)]
print("Reference scarf chroma", cb,cr,flush=True)
# Tight, manually traced masks of scarf loops and tails on the six untouched poses.
polys={
0:[[(119,139),(132,121),(146,123),(166,148),(190,164),(223,173),(247,175),(250,190),(240,207),(217,216),(195,210),(171,198),(146,181),(127,161)],
[(197,209),(226,211),(233,243),(244,282),(254,324),(248,333),(202,334),(199,307)]],
1:[[(470,167),(485,153),(497,157),(516,177),(544,191),(570,200),(600,201),(601,218),(589,233),(566,242),(540,239),(511,226),(489,208),(474,185)],
[(550,237),(582,237),(589,261),(599,293),(614,332),(608,344),(565,343),(559,324)]],
2:[[(796,163),(810,147),(825,148),(850,163),(873,171),(898,176),(937,173),(946,186),(944,202),(931,216),(904,219),(874,217),(840,207),(817,191),(802,179)],
[(910,216),(939,209),(950,239),(966,272),(983,306),(988,318),(975,328),(951,329),(935,303),(924,266)]],
3:[[(1203,114),(1216,103),(1230,109),(1247,128),(1267,137),(1292,142),(1320,138),(1326,153),(1315,168),(1298,177),(1273,176),(1248,166),(1225,149),(1208,131)],
[(1280,174),(1317,169),(1327,193),(1336,229),(1339,247),(1327,257),(1285,257),(1287,232)]],
6:[[(837,717),(851,703),(869,707),(892,717),(918,722),(946,715),(962,721),(970,738),(957,752),(934,760),(904,761),(875,754),(850,742)],
[(945,754),(966,749),(984,767),(1008,790),(1026,812),(1015,835),(998,842),(982,831),(967,809),(953,785)]],
7:[[(1193,814),(1196,803),(1207,797),(1219,795),(1227,808),(1237,824),(1253,835),(1272,840),(1290,835),(1302,845),(1291,860),(1277,871),(1257,869),(1235,855),(1218,839),(1203,829)],
[(1250,825),(1265,803),(1286,790),(1304,792),(1320,799),(1330,811),(1320,818),(1307,815),(1297,825),(1289,840),(1287,857),(1290,870),(1273,869),(1259,850)]]
}
# Preserve all original pixels outside traced scarf masks and the original alpha.
def recolor(image, mask, target_cb, target_cr):
    rgb=image.convert("RGB")
    yc=rgb.convert("YCbCr")
    y,u,v=yc.split()
    # Blend chroma, retaining lightness and knit detail.
    u2=Image.composite(Image.new("L",image.size,round(target_cb)),u,mask)
    v2=Image.composite(Image.new("L",image.size,round(target_cr)),v,mask)
    changed=Image.merge("YCbCr",(y,u2,v2)).convert("RGB")
    # Keep untouched pixels byte-exact outside the mask.
    result=Image.composite(changed,rgb,mask).convert("RGBA")
    result.putalpha(image.getchannel("A"))
    return result
mask=Image.new("L",B.size)
d=ImageDraw.Draw(mask)
for group in polys.values():
    for poly in group:
        d.polygon(poly,fill=255)
mask=mask.filter(ImageFilter.GaussianBlur(0.7))
B2=recolor(B,mask,cb,cr)
cw,ch=496,543
C=Image.new("RGBA",(4*cw,2*ch))
for i in range(8):
    col,row=i%4,i//4
    if i in (4,5):
        S=Image.open(root/f"swim{i-4}.png").convert("RGBA")
        # New scarf is much warmer; adjust only the high-brown scarf pixels in its upper-center region.
        sm=Image.new("L",S.size)
        pix=S.load(); mp=sm.load()
        for y in range(min(125,S.height)):
            for x in range(105,min(310,S.width)):
                r,g,b,al=pix[x,y]
                if al and r-g>=12 and g-b>=7 and r<180:
                    mp[x,y]=255
        S=recolor(S,sm.filter(ImageFilter.GaussianBlur(.6)),cb,cr)
        C.paste(S,(col*cw+(cw-S.width)//2,row*ch+291-S.height//2))
    else:
        cell=B2.crop((col*362,row*543,(col+1)*362,(row+1)*543))
        C.paste(cell,(col*cw+(cw-362)//2,row*ch))
C.save(out/"consultant-b.png")
shutil.copyfile(a,out/"consultant-a.png")
assert blob(out/"consultant-a.png")==blob(a)
p=subprocess.run(["python","tools/artwork_findings.py",str(out/"consultant-a.png"),str(out/"consultant-b.png"),"--out",str(out/"look")],text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
print(p.stdout,flush=True)
(out/"findings.txt").write_text(p.stdout)
assert p.returncode==0 and "WARNING " not in p.stdout, "Artwork findings present"
# Verify exact retained alpha and untouched pixels outside mask for protected cells.
for i in (0,1,2,3,6,7):
    col,row=i%4,i//4
    box=(col*362,row*543,(col+1)*362,(row+1)*543)
    old=B.crop(box); new=C.crop((col*cw+67,row*ch,col*cw+67+362,(row+1)*ch))
    assert old.getchannel("A").tobytes()==new.getchannel("A").tobytes()
    for before,after,m in zip(old.getdata(),new.getdata(),mask.crop(box).getdata()):
        if not m: assert before==after
receipt={p.name:{"git_blob_sha":blob(p),"sha256":hashlib.sha256(p.read_bytes()).hexdigest(),"bytes":p.stat().st_size} for p in [out/"consultant-a.png",out/"consultant-b.png"]}
(out/"receipt.json").write_text(json.dumps(receipt,indent=2))
print(receipt)
