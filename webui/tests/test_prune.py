"""prune-data.sh on a throwaway folder: what goes, what stays, and that a missing office list deletes no text."""
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

SCRIPT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[2] / "prune-data.sh"


def run(keep_text, **env):
    with tempfile.TemporaryDirectory() as t:
        t = Path(t)
        (t / "data/emwin").mkdir(parents=True)
        for office in ("KOKX", "KWBC", "KSEA"):
            for days in (1, 5, 20):
                for ext in ("TXT", "GIF"):
                    p = t / "data/emwin" / f"A_FXUS61{office}{days:06d}_C_KWIN_20260101000000_000001-1-AFDXXXNY.{ext}"
                    p.write_text("x")
                    os.utime(p, (time.time() - days * 86400 - 60,) * 2)
        (t / "keep").write_text(keep_text)
        subprocess.run(["bash", str(SCRIPT)], check=True, env={
            "PATH": "/usr/bin:/bin", "GOES_DATA": str(t / "data"), "GOES_KEEP": str(t / "keep"), "GOES_LOCK": str(t / "lock"), **env})
        return {(p.name[8:12], int(p.name[12:18]), p.suffix[1:]) for p in (t / "data/emwin").glob("*")}


keep = "# comment KSEA\nKOKX\nKWBC  national\n"
gifs = {(o, 1, "GIF") for o in ("KOKX", "KWBC", "KSEA")}
fresh = {(o, d, "TXT") for o in ("KOKX", "KWBC") for d in (1, 5)} | {("KSEA", 1, "TXT")}
if len(sys.argv) < 2 or "before" not in sys.argv[1]:
    assert run(keep, KEPT_TEXT_DAYS="14") == gifs | fresh | {("KOKX", 20, "TXT")}
    assert len([x for x in run("") if x[2] == "TXT"]) == 9
assert run(keep, KEPT_TEXT_DAYS="0") == gifs | fresh | {("KOKX", 20, "TXT"), ("KWBC", 20, "TXT")}
print("ok")
