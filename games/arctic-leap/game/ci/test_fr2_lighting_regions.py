import hashlib
import io
import unittest
from PIL import Image
from fr2_lighting_regions import measure


class LightingRegionsTest(unittest.TestCase):
    def setUp(self):
        image = Image.new('RGBA', (2, 1))
        image.putdata([(100, 100, 100, 255), (200, 200, 200, 255)])
        stream = io.BytesIO()
        image.save(stream, format='PNG')
        self.png = stream.getvalue()
        self.receipt = dict(status='captured', checkout='fixture',
            settings=dict(viewport=dict(width=2, height=1), model=dict(stage='fixture')),
            captures=[dict(id='case', bytes=len(self.png), sha256=hashlib.sha256(self.png).hexdigest(),
                width=2, height=1, tick=0, stateSha256='fixture', frame=dict(graphics=dict(backend='webgpu')))])

    def test_signed_contrast(self):
        result = measure(self.receipt, 'case', self.png,
                         {'a':[0,0,1,1], 'b':[1,0,2,1]}, [['a','b']])
        self.assertAlmostEqual(result['contrasts'][0]['signedLumaCodeDifference'], -100)
        self.assertEqual(result['regions']['a']['count'], 1)
        self.assertEqual(result['visualInspection'], 'NOT_ATTESTED')

    def test_invalid_inputs(self):
        for regions, pairs in [({'a':[-1,0,1,1]}, []), ({'a':[0,0,0,1]}, []),
                               ({'a':[True,0,1,1]}, []), ({'a':[0,0,1,1]}, [['a','b']])]:
            with self.assertRaises(ValueError):
                measure(self.receipt, 'case', self.png, regions, pairs)
        with self.assertRaises(ValueError):
            measure(self.receipt, 'case', self.png+b'x', {'a':[0,0,1,1]}, [])
        with self.assertRaises(ValueError):
            measure(self.receipt, 'missing', self.png, {'a':[0,0,1,1]}, [])
        self.receipt['captures'][0]['width'] = 1
        with self.assertRaises(ValueError):
            measure(self.receipt, 'case', self.png, {'a':[0,0,1,1]}, [])


if __name__ == '__main__':
    unittest.main()
