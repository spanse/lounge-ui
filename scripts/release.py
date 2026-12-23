#!/usr/bin/env python3
"""Packs the build in dist/ for Jellyfin's plugin catalogue and adds it to manifest.json.

Run scripts/build.sh first. Upload the zip it names to the GitHub release v<version>, then push manifest.json.
"""
import hashlib
import json
import re
import zipfile
from datetime import datetime, timezone
from pathlib import Path

REPO = "https://github.com/spanse/lounge-ui"
ROOT = Path(__file__).resolve().parent.parent

meta = json.loads((ROOT / "plugin/meta.json").read_text())
version = meta["version"]
project = (ROOT / "plugin/Jellyfin.Plugin.Lounge.csproj").read_text()
if f"<Version>{version}</Version>" not in project:
    raise SystemExit("meta.json and the .csproj have different versions.")

notes = re.search(rf"^## {re.escape(version)}\n(.*?)(?=^## |\Z)", (ROOT / "CHANGELOG.md").read_text(), re.S | re.M)
if not notes:
    raise SystemExit(f"CHANGELOG.md has nothing about {version}.")

# Jellyfin unpacks the zip into a folder of its own, so the files sit at the top of it.
build = ROOT / f"dist/Lounge_{version}"
package = ROOT / f"dist/lounge_{version}.zip"
with zipfile.ZipFile(package, "w", zipfile.ZIP_DEFLATED) as out:
    for file in sorted(f for f in build.rglob("*") if f.is_file()):
        out.write(file, file.relative_to(build).as_posix())

entry = {
    "version": version,
    "changelog": notes[1].strip(),
    "targetAbi": meta["targetAbi"],
    "sourceUrl": f"{REPO}/releases/download/v{version}/{package.name}",
    "checksum": hashlib.md5(package.read_bytes()).hexdigest(),  # the only kind Jellyfin checks
    "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
}
path = ROOT / "manifest.json"
old = json.loads(path.read_text())[0]["versions"] if path.exists() else []
listed = {k: meta[k] for k in ("guid", "name", "overview", "description", "owner", "category")}
listed["imageUrl"] = f"{REPO.replace('github.com', 'raw.githubusercontent.com')}/main/docs/icon.png"
listed["versions"] = [entry] + [v for v in old if v["version"] != version]
path.write_text(json.dumps([listed], indent=2, ensure_ascii=False) + "\n")
print(package.relative_to(ROOT), entry["checksum"])
