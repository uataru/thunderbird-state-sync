"""Build a reproducible Thunderbird XPI and its self-hosted update manifest."""

import hashlib
import json
from pathlib import Path
import re
import sys
import zipfile

root = Path(__file__).resolve().parent
src = root / "src"
manifest = json.loads((src / "manifest.json").read_text(encoding="utf-8"))
version = manifest["version"]
gecko = manifest["browser_specific_settings"]["gecko"]
home = manifest["homepage_url"]
if not re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}", version):
    sys.exit("Expected a numeric MAJOR.MINOR.PATCH version")
if sys.argv[1:] not in ([], ["v" + version]):
    sys.exit(f"Expected tag v{version}")
changelog = (root / "CHANGELOG.md").read_text(encoding="utf-8")
heading = rf"^## v{re.escape(version)}(?: - [0-9]{{4}}-[0-9]{{2}}-[0-9]{{2}})?$"
if not re.search(heading, changelog, re.MULTILINE):
    sys.exit(f"Missing CHANGELOG entry for v{version}")
if gecko["update_url"] != f"{home}/releases/latest/download/updates.json":
    sys.exit("Update URL and release repository disagree")

dist = root / "dist"
dist.mkdir(exist_ok=True)
output = dist / f"thunderbird-state-sync-{version}.xpi"
with zipfile.ZipFile(output, "w") as archive:
    for path in sorted(src.rglob("*")):
        if path.is_file() and path.suffix in {".js", ".css", ".html", ".json", ".svg"}:
            info = zipfile.ZipInfo(path.relative_to(src).as_posix())
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, path.read_bytes())

update = {
    "version": version,
    "update_link": f"{home}/releases/download/v{version}/{output.name}",
    "update_hash": "sha256:" + hashlib.sha256(output.read_bytes()).hexdigest(),
    "applications": {"gecko": {"strict_min_version": gecko["strict_min_version"]}},
}
updates = {"addons": {gecko["id"]: {"updates": [update]}}}
(dist / "updates.json").write_bytes((json.dumps(updates, indent=2) + "\n").encode())
print(output)
