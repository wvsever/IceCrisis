import tempfile
import unittest
from pathlib import Path
from PIL import Image, ImageDraw, features
from optimize_artwork import resize_sheet, target_size, write_formats, safe_path


class OptimizationTests(unittest.TestCase):
    spec = {"columns":2,"rows":2,"frames":["idle","walk","sink",None]}
    bg = [[240,247,250],[18,30,44],[22,92,125]]

    def source(self):
        im = Image.new("RGBA",(725,543))
        draw = ImageDraw.Draw(im)
        for i in range(3):
            x,y = (i%2)*362,(i//2)*271
            draw.ellipse((x+40,y+35,x+300,y+230), fill=(40+i*40,160,230,220))
            draw.rectangle((x+110,y+65,x+170,y+180), fill=(230,220,200,255))
        return im

    def test_grid_and_geometry(self):
        source = self.source()
        result, frames = resize_sheet(source,self.spec,[512,384],48,self.bg,8)
        self.assertEqual(result.size,(512,382))
        self.assertEqual([f["name"] for f in frames],self.spec["frames"])
        self.assertIsNone(result.crop(tuple(frames[3]["rect"])).getbbox())
        self.assertEqual(source.size,(725,543))
        self.assertTrue(all(f["gutter_px"] >= 1 for f in frames[:3]))
        self.assertTrue(all(f["bounds_drift_px"] <= 3 for f in frames[:3]))

    def test_exact_ratio_rounding(self):
        cases = [
            ((725,543), [512,384], (512,382)),
            ((1448,1086), [512,384], (512,384)),
            ((1448,1086), [768,576], (768,576)),
            ((1000,2000), [512,384], (192,384)),
            ((2000,1000), [512,384], (512,256)),
            ((725,543), [2000,2000], (724,542)),
        ]
        for size, limit, expected in cases:
            with self.subTest(size=size, limit=limit):
                self.assertEqual(target_size(size,self.spec,limit),expected)
        for cols,rows in ((4,2),(3,2),(4,3)):
            spec = {"columns":cols,"rows":rows}
            for w,h in ((1448,1086),(1449,1087),(2000,1100),(1450,1901)):
                for cap in ((512,384),(768,576),(1536,1152)):
                    x,y = target_size((w,h),spec,cap)
                    self.assertLessEqual(x,min(w,cap[0]))
                    self.assertLessEqual(y,min(h,cap[1]))
                    self.assertEqual((x%cols,y%rows),(0,0))
                    from fractions import Fraction
                    scale = min(Fraction(1),Fraction(cap[0],w),Fraction(cap[1],h))
                    self.assertEqual((x,y),(int(w*scale)//cols*cols,int(h*scale)//rows*rows))

    def test_no_upscale(self):
        self.assertEqual(target_size((725,543),self.spec,[2000,2000]),(724,542))

    def test_unused_rejected(self):
        im = self.source()
        im.putpixel((700,500),(1,2,3,255))
        with self.assertRaisesRegex(ValueError,"Unused source"):
            resize_sheet(im,self.spec,[512,384],48,self.bg,8)

    def test_missing_frame_rejected(self):
        im = self.source()
        im.paste((0,0,0,0),(0,0,362,271))
        with self.assertRaisesRegex(ValueError,"disappeared"):
            resize_sheet(im,self.spec,[512,384],48,self.bg,8)

    @unittest.skipUnless(features.check("webp"),"WebP unavailable")
    def test_exact_codec_and_repeatability(self):
        im,_=resize_sheet(self.source(),self.spec,[512,384],48,self.bg,8)
        with tempfile.TemporaryDirectory() as d:
            a = write_formats(im,Path(d)/"one")
            b = write_formats(im,Path(d)/"two")
            self.assertEqual(a,b)
            self.assertGreater(a["png"]["bytes"],0)
            self.assertGreater(a["webp"]["bytes"],0)

    def test_safe_paths(self):
        self.assertTrue(safe_path("characters/a.png"))
        for path in ["../a.png","characters/../a.png","/ui/a.png","ui/a.jpg","ui//a.png"]:
            self.assertFalse(safe_path(path))
