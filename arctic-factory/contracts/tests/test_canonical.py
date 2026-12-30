import json
import math
import random
import shutil
import struct
import subprocess
import unittest

from af_contracts import canonical
from af_contracts.errors import ContractError

from .support import CONTRACTS

VECTORS = json.loads((CONTRACTS / "vectors" / "canonical.json").read_text(encoding="utf-8"))


class Vectors(unittest.TestCase):
    def test_positive(self):
        for vector in VECTORS["positive"]:
            with self.subTest(vector["name"]):
                data = canonical.serialize(canonical.parse(vector["input"]))
                self.assertEqual(data.decode("utf-8"), vector["canonical"])
                self.assertEqual(canonical.sha256_hex(data), vector["sha256"])
                self.assertEqual(canonical.serialize(canonical.parse(data)), data)

    def test_negative(self):
        for vector in VECTORS["negative"]:
            with self.subTest(vector["name"]):
                data = bytes.fromhex(vector["inputHex"]) if "inputHex" in vector else vector["input"].encode("utf-8")
                with self.assertRaises(ContractError) as caught:
                    canonical.parse(data)
                self.assertIn(vector["reason"], str(caught.exception))

    def test_identity(self):
        for vector in VECTORS["identity"]:
            with self.subTest(vector["name"]):
                document = canonical.parse(vector["input"])
                self.assertEqual(canonical.content_sha256(document), vector["contentSha256"])
                self.assertEqual(canonical.revision_of(document), vector["revision"])


class PythonValues(unittest.TestCase):
    def test_values_json_cannot_express(self):
        for value in (math.nan, math.inf, -math.inf, {1: "a"}, {"a": {1, 2}}, b"bytes", object()):
            with self.subTest(repr(value)), self.assertRaises(ContractError):
                canonical.serialize(value)

    def test_extreme_nesting(self):
        with self.assertRaisesRegex(ContractError, "nested"):
            canonical.parse("[" * 200000 + "]" * 200000)

    def test_descriptor_must_be_an_object(self):
        with self.assertRaisesRegex(ContractError, "must be an object"):
            canonical.content_sha256([])

    def test_cyclic_value(self):
        value = []
        value.append(value)
        with self.assertRaisesRegex(ContractError, "nested"):
            canonical.serialize(value)


class NumbersAgainstNode(unittest.TestCase):
    def test_format_matches_json_stringify(self):
        node = shutil.which("node")
        if node is None:
            self.skipTest("node is not installed; number formatting was NOT cross-checked")
        generator = random.Random(1)
        numbers = [1e-5, 1e-6, 1.5e-6, 9.999e-7, 1e-7, 5e-324, 2.5, 0.1 + 0.2, 1 / 3, 4503599627370495.5, 100.25, 1.0, -0.0, 2.0**53 - 1]
        for _ in range(10000):
            numbers.append(struct.unpack("<d", generator.randbytes(8))[0])
            numbers.append(generator.uniform(-1, 1) * 10 ** generator.randint(-12, 15))
        numbers = [n for n in numbers if math.isfinite(n) and not (n.is_integer() and abs(n) > canonical.MAX_SAFE_INTEGER)]
        self.assertGreater(len(numbers), 10000)
        script = (
            "const b=require('fs').readFileSync(0);const o=[];"
            "for(let i=0;i<b.length;i+=8)o.push(JSON.stringify(b.readDoubleLE(i)));"
            "process.stdout.write(o.join('\\n'))"
        )
        result = subprocess.run([node, "-e", script], input=struct.pack(f"<{len(numbers)}d", *numbers), capture_output=True, check=True)
        self.assertEqual([canonical.format_number(n) for n in numbers], result.stdout.decode().split("\n"))


if __name__ == "__main__":
    unittest.main()
