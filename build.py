"""Build a reproducible Thunderbird XPI and its self-hosted update manifest."""

import hashlib
import json
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
DIST = ROOT / "dist"
ASSET_TYPES = {".js", ".css", ".html", ".json", ".svg"}


def validate(manifest, args):
    version = manifest["version"]
    if not re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}", version):
        sys.exit("Expected a numeric MAJOR.MINOR.PATCH version")
    if args not in ([], [f"v{version}"]):
        sys.exit(f"Expected tag v{version}")

    changelog = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
    heading = rf"^## v{re.escape(version)}(?: - [0-9]{{4}}-[0-9]{{2}}-[0-9]{{2}})?$"
    if not re.search(heading, changelog, re.MULTILINE):
        sys.exit(f"Missing CHANGELOG entry for v{version}")

    gecko = manifest["browser_specific_settings"]["gecko"]
    if (
        gecko["update_url"]
        != f"{manifest['homepage_url']}/releases/latest/download/updates.json"
    ):
        sys.exit("Update URL and release repository disagree")


def package(output):
    with zipfile.ZipFile(output, "w") as archive:
        for path in sorted(SRC.rglob("*")):
            if not path.is_file() or path.suffix not in ASSET_TYPES:
                continue
            # Fixed ZIP metadata keeps the checksum independent of the checkout.
            info = zipfile.ZipInfo(path.relative_to(SRC).as_posix())
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, path.read_bytes())


def update_manifest(manifest, xpi):
    gecko = manifest["browser_specific_settings"]["gecko"]
    version = manifest["version"]
    home = manifest["homepage_url"]
    update = {
        "version": version,
        "update_link": f"{home}/releases/download/v{version}/{xpi.name}",
        "update_hash": "sha256:" + hashlib.sha256(xpi.read_bytes()).hexdigest(),
        "applications": {"gecko": {"strict_min_version": gecko["strict_min_version"]}},
    }
    return {"addons": {gecko["id"]: {"updates": [update]}}}


def main():
    manifest = json.loads((SRC / "manifest.json").read_text(encoding="utf-8"))
    validate(manifest, sys.argv[1:])
    DIST.mkdir(exist_ok=True)
    xpi = DIST / f"thunderbird-state-sync-{manifest['version']}.xpi"
    package(xpi)
    updates = update_manifest(manifest, xpi)
    (DIST / "updates.json").write_bytes((json.dumps(updates, indent=2) + "\n").encode())
    print(xpi)


if __name__ == "__main__":
    main()
