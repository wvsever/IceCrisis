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
