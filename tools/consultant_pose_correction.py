from pathlib import Path
import hashlib, json, sys
import numpy as np
import cv2
from PIL import Image, ImageDraw
from scipy.interpolate import RBFInterpolator

W,H=362,543
XX,YY=np.meshgrid(np.arange(W,dtype=np.float32),np.arange(H,dtype=np.float32))

def rgba_warp(im, src, dst, region):
    # Local inverse deformation in premultiplied RGBA; fixed boundary controls.
    a=np.asarray(im).copy(); x0,y0,x1,y1=region
    boundary=[(x,y) for x in np.linspace(x0,x1,5) for y in (y0,y1)]+[(x,y) for x in (x0,x1) for y in np.linspace(y0,y1,5)[1:-1]]
    s=np.array(src+boundary,float); d=np.array(dst+boundary,float)
    f=RBFInterpolator(d,s-d,kernel='thin_plate_spline',smoothing=0.1)
    gx=XX[y0:y1+1,x0:x1+1]; gy=YY[y0:y1+1,x0:x1+1]
    delta=f(np.c_[gx.ravel(),gy.ravel()]).reshape(gx.shape+(2,)).astype(np.float32)
    blend=np.minimum.reduce([gx-x0,x1-gx,gy-y0,y1-gy]);blend=np.clip(blend/12,0,1);blend=blend*blend*(3-2*blend)
    mx=gx+delta[:,:,0]*blend;my=gy+delta[:,:,1]*blend
    p=a.astype(np.float32)/255; p[:,:,:3]*=p[:,:,3:4]
    q=cv2.remap(p,mx,my,cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT)
    q[:,:,:3]=np.divide(q[:,:,:3],q[:,:,3:4],out=np.zeros_like(q[:,:,:3]),where=q[:,:,3:4]>1e-6)
    new=np.rint(np.clip(q,0,1)*255).astype('uint8')
    moved=(np.abs(mx-gx)+np.abs(my-gy))>0.015
    a[y0:y1+1,x0:x1+1][moved]=new[moved]
    return Image.fromarray(a)

def cut(im,poly):
    m=Image.new('L',(W*4,H*4));ImageDraw.Draw(m).polygon([(x*4,y*4) for x,y in poly],fill=255)
    m=m.resize((W,H),Image.Resampling.LANCZOS)
    a=np.asarray(im).copy();a[:,:,3]=np.rint(a[:,:,3].astype(float)*np.asarray(m)/255).astype('uint8')
    return Image.fromarray(a),m

def erase(im,mask):
    a=np.asarray(im).copy();a[:,:,3]=np.rint(a[:,:,3].astype(float)*(255-np.asarray(mask,dtype=float))/255).astype('uint8');return Image.fromarray(a)

def rotate_limb(im, center, dest, degrees, scale=1):
    mat=cv2.getRotationMatrix2D(center,degrees,scale)
    mat[:,2]+=np.array(dest)-np.array(center)
    p=np.asarray(im).astype(np.float32)/255;p[:,:,:3]*=p[:,:,3:4]
    q=cv2.warpAffine(p,mat,(W,H),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_CONSTANT);q=np.clip(q,0,1)
    q[:,:,:3]=np.divide(q[:,:,:3],q[:,:,3:4],out=np.zeros_like(q[:,:,:3]),where=q[:,:,3:4]>1e-6)
    return Image.fromarray(np.rint(np.clip(q,0,1)*255).astype('uint8'))

def swim_edit(im):
    far,far_mask=cut(im,[(244,285),(256,279),(279,274),(296,279),(350,280),(350,330),(270,330),(246,321),(229,314)])
    base=erase(im,far_mask)
    far=rotate_limb(far,(246,293),(242,292),-108,.90)
    near,near_mask=cut(im,[(143,268),(159,262),(181,266),(197,278),(205,293),(207,310),(227,333),(230,354),(218,375),(174,378),(156,350),(133,340),(127,314),(130,289)])
    _,remove_mask=cut(im,[(156,347),(166,341),(176,324),(201,315),(229,330),(238,380),(169,380),(157,363)])
    base=erase(base,remove_mask)
    out=Image.alpha_composite(far,base)
    near=rotate_limb(near,(158,279),(163,287),52,1.10)
    out=Image.alpha_composite(out,near)
    head,_=cut(im,[(145,226),(185,187),(312,185),(312,270),(286,274),(279,277),(267,280),(248,285),(230,283),(215,278),(194,271),(177,258),(160,251)])
    out=Image.alpha_composite(out,head)
    out=rgba_warp(out,[(43,289),(37,310),(63,301),(42,355),(49,373),(72,347)],[(42,277),(37,297),(63,291),(42,364),(50,382),(72,350)],(0,245,101,411))
    a=np.asarray(out).copy();n,l,stats,_=cv2.connectedComponentsWithStats((a[:,:,3]>0).astype(np.uint8),8)
    largest=1+int(np.argmax(stats[1:,cv2.CC_STAT_AREA]));a[(l!=0)&(l!=largest),:]=0
    return Image.fromarray(a)

def cell(im,n):
    x=n%4*W;y=n//4*H;return im.crop((x,y,x+W,y+H))
def put(im,n,f):im.paste(f,(n%4*W,n//4*H))
def main(src,out):
    out.mkdir(parents=True,exist_ok=True)
    source_hashes={'a':'026beb80099ccde12026ecf34e2baa0c4f499481188e7368999337403fe0936b','b':'7d4075aab46dbc3f5d7b885531369c1201b38dc9326d88c6281b995b0781020a'}
    for s,h in source_hashes.items():
        assert hashlib.sha256((src/f'consultant-{s}.png').read_bytes()).hexdigest()==h
    a=Image.open(src/'consultant-a.png').convert('RGBA');b=Image.open(src/'consultant-b.png').convert('RGBA')
    f=cell(a,1)
    f=rgba_warp(f,[(111,495),(91,501),(134,506),(169,506),(119,464)],[(109,478),(92,488),(135,496),(169,506),(118,459)],(62,413,191,540))
    f=rgba_warp(f,[(251,509),(266,492),(298,450),(314,454),(248,449)],[(251,509),(273,496),(302,472),(317,477),(249,451)],(200,414,350,540));put(a,1,f)
    f=cell(a,4)
    f=rgba_warp(f,[(46,485),(39,506),(62,512),(97,512),(57,450)],[(46,471),(40,490),(62,499),(97,512),(58,449)],(8,411,134,540))
    f=rgba_warp(f,[(259,513),(276,493),(320,448),(335,451),(253,443)],[(258,511),(279,498),(320,468),(332,473),(253,446)],(202,410,361,540));put(a,4,f)
    f=cell(a,3);f=rgba_warp(f,[(129,430),(138,451),(155,457),(155,408)],[(127,416),(136,437),(155,443),(154,402)],(99,380,176,475));put(a,3,f)
    f=cell(a,6);f=rgba_warp(f,[(107,431),(120,448),(132,465),(143,419)],[(105,415),(119,433),(133,451),(142,413)],(84,381,159,483));put(a,6,f)
    put(b,5,swim_edit(cell(b,5)))
    report={'source_sha256':source_hashes,'method':'localized source-pixel articulation, not a full redraw','scale':'96 and 48 px cell simulations, not runtime','sheets':{}}
    for key,im in [('a',a),('b',b)]:
        path=out/f'consultant-{key}.png';im.save(path)
        # Match independently inspected local full-resolution RGBA result, not a compressed thumbnail.
        expected={'a':'2446eb8f3505cf39c32b6d68db20466e0bcd305be9f3d7dfad3b9979a8622ed3','b':'abfd7185529e90f6a9f5798925f7400b604d20a814310aadf74559b7544cffd5'}[key]
        actual=hashlib.sha256(im.tobytes()).hexdigest()
        assert actual==expected,(key,actual,expected)
        original=Image.open(src/f'consultant-{key}.png')
        rows=[]
        for i in range(8):
            f=cell(im,i);bb=f.getchannel('A').getbbox();margin=min(bb[0],bb[1],W-bb[2],H-bb[3]);assert margin>=20
            changed=f.tobytes()!=cell(original,i).tobytes();assert changed==(i in ([1,3,4,6] if key=='a' else [5]))
            rows.append({'frame':i,'bbox':bb,'margin':margin,'changed':changed})
        data=path.read_bytes()
        report['sheets'][key]={'sha256':hashlib.sha256(data).hexdigest(),'git_blob':hashlib.sha1(f'blob {len(data)}\0'.encode()+data).hexdigest(),'rgba_sha256':actual,'frames':rows}
    for label,seq in [('walk',[cell(a,i) for i in range(1,7)]),('swim',[cell(b,i) for i in (4,5)]),('complete',[cell(a,i) for i in range(8)]+[cell(b,i) for i in range(8)])]:
        for h in (96,48):
            images=[]
            for f in seq:
                x=f.resize((round(W*h/H),h),Image.Resampling.LANCZOS);bg=Image.new('RGBA',x.size,'#8399ad');bg.alpha_composite(x);images.append(bg.convert('RGB'))
            images[0].save(out/f'{label}-{h}.gif',save_all=True,append_images=images[1:],duration=140 if label=='walk' else 240,loop=0,disposal=2)
    (out/'pose-correction.json').write_text(json.dumps(report,indent=2)+'\n')
if __name__=='__main__':main(Path(sys.argv[1]),Path(sys.argv[2]))
