"""Water temperature calibration: gauge pairing, cloud rejection, and keeping the last values when NOAA is unreachable."""
import importlib.util
import json
import tempfile
import datetime as dt
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("insights", ROOT / "insights.py")
ins = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ins)

tmp = Path(tempfile.mkdtemp())
ins.WATER_CACHE, ins.SST_PAIRS, ins.surface.BIAS_FILE = tmp / "w.json", tmp / "pairs.jsonl", tmp / "bias.json"
now = dt.datetime(2026, 12, 22, 18, tzinfo=dt.timezone.utc).timestamp()
hours = [now - h * 3600 for h in range(24 * 10, -1, -1)]


def scan(t, f, clear=0.8, pts=None):
    at = dt.datetime.fromtimestamp(t, dt.timezone.utc).isoformat()
    return [{"t": at, "view": "sst_stratford", "points": {}, "sound_f": f, "sound_clear": clear},
            {"t": at, "view": "sst_eastus", "points": pts or {}, "clear_home": clear}]


# satellite reads 1.8 F (1 K) low; a cloudy scan and a 17 F cloud edge must not count
scans = [r for t in hours for r in scan(t, 48.2, pts={"Atlantic City": 46.0})]
scans += scan(now, 20.0, clear=0.1) + scan(now, 48.2, pts={"Atlantic City": 17.5})
ins.fetch_water = lambda station, n: [[t, 50.0] for t in hours]
out = ins.sst_section(scans, now)
assert out["offset_k"] == 1.0 and out["typical_error_f"] == 0, out
assert out["latest"]["sound_f"] == 50.0 and out["latest"]["points"] == {"Atlantic City": 47.8}, out["latest"]
assert out["gauge"]["f"] == 50.0


def down(station, n):
    raise OSError("offline")


ins.fetch_water = down
later = now + 4 * 3600
out = ins.sst_section(scans, later)                       # offline for hours: calibration stays, stale gauge is not shown
assert out["offset_k"] == 1.0 and out["gauge"] is None, out
assert ins.gauge_at([[0, 50.0]], 6000) is None
assert json.loads(ins.surface.BIAS_FILE.read_text())["offset_k"] == 1.0
ins.WATER_CACHE.unlink()
out = ins.sst_section(scans, later)                       # no gauge data at all: last offset kept
assert out["offset_k"] == 1.0 and out["pairs"] == 0, out
print("ok")
