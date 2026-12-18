"""Exercise the release builder in isolation, without touching local artifacts."""

import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class BuildTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        shutil.copytree(ROOT / "src", self.root / "src")
        for filename in ("build.py", "CHANGELOG.md"):
            shutil.copyfile(ROOT / filename, self.root / filename)
        self.manifest = json.loads((self.root / "src/manifest.json").read_text())
        self.version = self.manifest["version"]
        self.tag = "v" + self.version

    def build(self, *args, error=None):
        result = subprocess.run(
            [sys.executable, "build.py", *args],
            cwd=self.root,
            capture_output=True,
            check=False,
            text=True,
        )
        if error is None:
            self.assertEqual(result.returncode, 0, result.stderr)
        else:
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(error, result.stderr)
            self.assertFalse((self.root / "dist").exists())

    def test_reproducible_package_and_update(self):
        self.build()
        dist = self.root / "dist"
        xpi = dist / f"thunderbird-state-sync-{self.version}.xpi"
        package = xpi.read_bytes()
        updates = (dist / "updates.json").read_bytes()
        with zipfile.ZipFile(xpi) as archive:
            self.assertEqual(json.loads(archive.read("manifest.json")), self.manifest)
            for name in self.manifest["background"]["scripts"]:
                self.assertIn(name, archive.namelist())
            self.assertIn(self.manifest["options_ui"]["page"], archive.namelist())
            for name in self.manifest["icons"].values():
                self.assertIn(name, archive.namelist())
            for path in archive.namelist():
                self.assertEqual(
                    archive.read(path), (self.root / "src" / path).read_bytes()
                )

        gecko = self.manifest["browser_specific_settings"]["gecko"]
        (update,) = json.loads(updates)["addons"][gecko["id"]]["updates"]
        self.assertEqual(update["version"], self.version)
        self.assertEqual(
            update["update_link"],
            f"{self.manifest['homepage_url']}/releases/download/{self.tag}/{xpi.name}",
        )
        self.assertEqual(
            update["update_hash"], "sha256:" + hashlib.sha256(package).hexdigest()
        )
        self.assertEqual(
            update["applications"]["gecko"]["strict_min_version"],
            gecko["strict_min_version"],
        )

        shutil.rmtree(dist)
        self.build(self.tag)
        self.assertEqual(package, xpi.read_bytes())
        self.assertEqual(updates, (dist / "updates.json").read_bytes())

    def test_rejects_mismatched_tag(self):
        self.build("v0.0.0-invalid", error="Expected tag")

    def test_requires_changelog_entry(self):
        (self.root / "CHANGELOG.md").write_text("# Changelog\n")
        self.build(error="Missing CHANGELOG entry")

    def test_rejects_unrelated_update_url(self):
        self.manifest["browser_specific_settings"]["gecko"]["update_url"] = (
            "https://example.invalid/"
        )
        (self.root / "src/manifest.json").write_text(json.dumps(self.manifest))
        self.build(error="Update URL and release repository disagree")


if __name__ == "__main__":
    unittest.main()
