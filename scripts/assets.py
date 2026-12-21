"""Fetch pinned CC0 source meshes, verify before use, then bake animation."""

import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
cache = root / "Local" / "mint"
cache.mkdir(parents=True, exist_ok=True)
(root / "assets").mkdir(exist_ok=True)


def valid(path, version):
    return (
        path.is_file()
        and "sha256:" + hashlib.sha256(path.read_bytes()).hexdigest() == version
    )


def fetch(dep):
    base, name = dep["source"].rsplit("/", 1)
    source = cache / (name + ".glb")
    if not valid(source, dep["version"]):
        part = source.with_suffix(".part")
        subprocess.run(
            [
                "curl",
                "--fail",
                "--location",
                "--proto",
                "=https",
                "--retry",
                "2",
                "--connect-timeout",
                "12",
                "--max-time",
                "120",
                "--output",
                str(part),
                f"{base}/download/{source.name}",
            ],
            check=True,
        )
        if not valid(part, dep["version"]):
            raise ValueError(f"Unexpected mesh for {name}. Check the upstream version.")
        part.replace(source)
    if dep.get("rig") == "static":
        shutil.copyfile(source, root / dep["files"][0])


for model in json.loads((root / "requirements.json").read_text())["dependencies"]:
    if model["license"] == "CC0-1.0":
        fetch(model)
for script in ("rig_heroes.py", "rig_legion.py"):
    subprocess.run(
        [sys.executable, str(root / "scripts" / script), str(cache)], check=True
    )
