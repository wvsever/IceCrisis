import hashlib
from pathlib import Path
import subprocess
import tempfile
import unittest

from blender_archive import acquire,SOURCES

class BlenderArchiveTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.output=Path(self.tmp.name)/"blender.tar.xz"
        self.data=b"synthetic archive bytes"
        self.digest=hashlib.sha256(self.data).hexdigest()

    def test_primary_failure_falls_back_to_verified_official_mirror(self):
        calls=[]
        def fetch(url,path):
            calls.append(url)
            if len(calls)==1:
                path.write_bytes(b"partial")
                raise subprocess.CalledProcessError(22,["curl"])
            path.write_bytes(self.data)
        self.assertEqual(acquire("4.5.14",self.digest,self.output,fetch),SOURCES[1])
        self.assertEqual(self.output.read_bytes(),self.data)
        self.assertEqual(len(calls),2)

    def test_checksum_mismatch_never_publishes_or_silently_falls_back(self):
        calls=[]
        def fetch(url,path):
            calls.append(url)
            path.write_bytes(b"invalid")
        with self.assertRaisesRegex(ValueError,"checksum mismatch"):
            acquire("4.5.14",self.digest,self.output,fetch)
        self.assertFalse(self.output.exists())
        self.assertEqual(len(calls),1)

    def test_all_sources_fail_without_publishing_partial_bytes(self):
        calls=[]
        def fetch(url,path):
            calls.append(url)
            path.write_bytes(b"partial")
            raise subprocess.TimeoutExpired(["curl"],1)
        with self.assertRaisesRegex(RuntimeError,"sources unavailable"):
            acquire("4.5.14",self.digest,self.output,fetch)
        self.assertFalse(self.output.exists())
        self.assertEqual(len(calls),len(SOURCES))

    def test_existing_archive_is_always_verified(self):
        self.output.write_bytes(b"invalid")
        with self.assertRaisesRegex(ValueError,"checksum mismatch"):
            acquire("4.5.14",self.digest,self.output)
        self.output.write_bytes(self.data)
        self.assertEqual(acquire("4.5.14",self.digest,self.output),"verified-existing")

    def test_default_branch_cache_matches_all_consumers(self):
        # The cache contains only the original compressed, checksum-pinned archive.
        # Keep the warming workflow and every consumer's cache key/path aligned.
        import re
        workflows = Path(__file__).resolve().parents[3] / ".github" / "workflows"
        warm = (workflows / "arctic-leap-blender-cache.yml").read_text()
        version = re.findall(r"^\s*BLENDER_VERSION: '([^']+)'$", warm, re.M)
        digest = re.findall(r"^\s*BLENDER_SHA256: '([^']+)'$", warm, re.M)
        self.assertEqual(len(version), 1)
        self.assertEqual(len(digest), 1)
        self.assertRegex(version[0], r"^4\.5\.[0-9]+$")
        self.assertRegex(digest[0], r"^[a-f0-9]{64}$")
        key = "key: arctic-blender-linux-x64-${{ env.BLENDER_VERSION }}-${{ env.BLENDER_SHA256 }}"
        path = "path: ${{ runner.temp }}/blender-${{ env.BLENDER_VERSION }}-linux-x64.tar.xz"
        self.assertEqual(warm.count(key), 2)
        self.assertEqual(warm.count(path), 2)
        self.assertIn("branches: [main]", warm)
        self.assertIn("if: github.ref == 'refs/heads/main'", warm)
        self.assertNotIn("pull_request", warm)
        self.assertLess(warm.index("python3 games/arctic-leap/factory/blender_archive.py"),
                        warm.index("uses: actions/cache/save@v4"))
        for name in ("producer", "visual", "source-verification", "scene-preview"):
            with self.subTest(workflow=name):
                consumer = (workflows / ("arctic-leap-" + name + ".yml")).read_text()
                self.assertEqual(set(re.findall(r"^\s*BLENDER_VERSION: '([^']+)'$", consumer, re.M)), set(version))
                self.assertEqual(set(re.findall(r"^\s*BLENDER_SHA256: '([^']+)'$", consumer, re.M)), set(digest))
                self.assertIn(key, consumer)
                self.assertIn(path, consumer)
                self.assertIn("blender_archive.py", consumer)
