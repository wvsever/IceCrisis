"""Synthetic tests: no source artwork edits or artistic acceptance assertions."""
import unittest
from PIL import Image, ImageDraw
from artwork_qa import alpha_metrics, cell_bounds, preview

class ArtworkQATests(unittest.TestCase):
    def test_odd_grid_covers_image(self):
        cells=[cell_bounds(11,7,3,2,i) for i in range(6)]
        self.assertEqual(cells[0],(0,0,3,3))
        self.assertEqual(cells[-1],(7,3,11,7))
        self.assertEqual(sum((r-l)*(b-t) for l,t,r,b in cells),77)

    def test_edge_antialiasing_is_not_interior(self):
        im=Image.new("RGBA",(24,24))
        d=ImageDraw.Draw(im)
        d.rectangle((4,4,19,19),fill=(255,255,255,128))
        d.rectangle((5,5,18,18),fill=(255,255,255,255))
        m=alpha_metrics(im)
        self.assertLess(m["opaque_pct"],100)
        self.assertEqual(m["interior_below_250_pct"],0)
        self.assertEqual(m["clear_margin_px"],4)

    def test_translucent_core_and_disconnected_pixel(self):
        im=Image.new("RGBA",(24,24))
        d=ImageDraw.Draw(im)
        d.rectangle((4,4,19,19),fill=(255,255,255,200))
        im.putpixel((1,1),(255,255,255,255))
        m=alpha_metrics(im)
        self.assertEqual(m["interior_below_250_pct"],100)
        self.assertEqual(m["component_count"],2)
        self.assertEqual(m["single_pixel_components"],1)
        self.assertEqual(m["clear_margin_px"],1)

    def test_empty_alpha_with_hidden_rgb(self):
        m=alpha_metrics(Image.new("RGBA",(10,10),(255,0,0,0)))
        self.assertEqual(m["nonzero"],0)
        self.assertEqual(m["hidden_rgb_pixels"],100)
        self.assertIsNone(m["bbox"])

    def test_preview_preserves_cell_origin_and_alpha(self):
        im=Image.new("RGBA",(12,20))
        im.putpixel((1,17),(255,0,0,255))
        p=preview(im,20,(0,0,0))
        self.assertEqual(p.size,(12,20))
        self.assertEqual(p.getpixel((1,17)),(255,0,0))
        self.assertEqual(p.getpixel((6,10)),(0,0,0))

if __name__=="__main__":
    unittest.main()
