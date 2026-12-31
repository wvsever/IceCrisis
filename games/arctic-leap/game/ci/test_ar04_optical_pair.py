import copy
import hashlib
import io
import unittest

from PIL import Image
from ar04_optical_pair import compare


class OpticalPairTest(unittest.TestCase):
    def fixture(self, checkout, value):
        out = io.BytesIO()
        Image.new('RGB', (1920, 1080), (value, value, value)).save(out, format='PNG')
        png = out.getvalue()
        model = 'a' * 64
        files = [dict(path='models/polar-bear-cub.glb', bytes=1, sha256=model),
                 dict(path='models/polar-bear-cub.levels', bytes=1, sha256='b'*64)]
        receipt = dict(checkout=checkout, status='captured',
            settings=dict(model=dict(stage='DEV', sha256=model), backend='webgpu',
                          viewport=dict(width=1920, height=1080), dpr=1),
            runtimeAssets=dict(status='response-bytes-matched', sessions=[dict(files=files)]),
            courseSha256='course', tapeSha256='tape', browser='browser', userAgent='ua', host='host',
            captures=[dict(id='case', bytes=len(png), sha256=hashlib.sha256(png).hexdigest(),
                width=1920, height=1080, tick=0, hud=False, stateSha256='state',
                frame=dict(graphics=dict(backend='webgpu'), context='webgpu',
                           camera={}, desiredCamera={}, aim={}))])
        return receipt, png

    def test_signed_delta(self):
        a, pa = self.fixture('a', 100)
        b, pb = self.fixture('b', 255)
        report = compare(a,b,pa,pb,'case',{'coat':[0,0,2,2]},[])
        self.assertAlmostEqual(report['regions']['coat']['deltaLumaMean'], 155)
        self.assertEqual(report['regions']['coat']['deltaChannel255Fraction'], 1)
        self.assertEqual(report['visualInspection'], 'NOT_ATTESTED')

    def test_unmatched_and_corrupt_rejected(self):
        a, pa = self.fixture('a', 100)
        b, pb = self.fixture('b', 110)
        for mutate in [
            lambda r: r['settings']['model'].update(sha256='c'*64),
            lambda r: r['runtimeAssets']['sessions'][0]['files'][1].update(sha256='c'*64),
            lambda r: r['captures'][0]['frame'].update(context='webgl2'),
            lambda r: r['captures'][0]['frame'].update(camera={'x':1}),
            lambda r: r['captures'][0].update(stateSha256='different'),
            lambda r: r.update(checkout='a'),
        ]:
            c = copy.deepcopy(b)
            mutate(c)
            with self.assertRaises(ValueError):
                compare(a,c,pa,pb,'case',{'coat':[0,0,1,1]},[])
        with self.assertRaises(ValueError):
            compare(a,b,pa,pb+b'x','case',{'coat':[0,0,1,1]},[])


if __name__ == '__main__':
    unittest.main()
