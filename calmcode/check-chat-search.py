"""Regression check for the Windows PaintKeep crash when opening chat search."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("binary", type=Path)
    desktop = Path(__file__).resolve().parents[1] / "packages/desktop"
    cli.add_argument("--fixture", type=Path, default=desktop / "apps/desktop/assets/fixture.json")
    args = cli.parse_args()
    events = []
    for i in range(10):
        events.extend([
            {"t": round(.24 + i * .67, 2), "type": "tap", "key": "nav-search"},
            {"t": round(.64 + i * .67, 2), "type": "key", "name": "Escape"},
        ])
    events.append({"t": 7, "type": "tap", "key": "nav-search"})
    with tempfile.TemporaryDirectory(prefix="calm-search-") as tmp:
        base = Path(tmp)
        env = os.environ.copy()
        for key in ("APPDATA", "LOCALAPPDATA", "XDG_DATA_HOME", "XDG_STATE_HOME", "XDG_CONFIG_HOME"):
            folder = base / key
            folder.mkdir()
            env[key] = str(folder)
        script = base / "events.json"
        script.write_text(json.dumps({"events": events}), encoding="utf8")
        tree = base / "tree.json"
        result = subprocess.run([
            str(args.binary.resolve()), "--offline", "--fixture", str(args.fixture.resolve()),
            "--language", "ru", "--size", "1440x880", "--theme", "dark", "--scale", "1",
            "--script", str(script), "--at", "7.7", "--snap", str(base / "frame.png"),
            "--tree", str(tree),
        ], cwd=desktop, env=env, timeout=100, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        if result.returncode:
            raise RuntimeError(result.stdout.decode("utf8", errors="replace")[-1800:])
        keys = {el.get("key") for el in json.loads(tree.read_text("utf8"))["elements"]}
        if not {"switcher-input", "switcher-results"} <= keys:
            raise RuntimeError("Chat search did not display its input and results")
        print("Chat search survived repeated open/close and rendered the results.")


if __name__ == "__main__":
    main()
