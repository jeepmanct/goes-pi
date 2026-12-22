"""Dish vs weather: repeated radar times must not crash, and minutes without an airport report are not called clear."""
import datetime as dt
import importlib.util
import json
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("insights", ROOT / "insights.py")
ins = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ins)
tmp = Path(tempfile.mkdtemp())
ins.SIGNAL, ins.RADAR_LOG, ins.DISH_DAILY = tmp / "s.jsonl", tmp / "r.jsonl", tmp / "d.json"
now = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=1)).replace(hour=17, minute=0, second=0, microsecond=0).timestamp()
sig = [{"t": now + i * 60, "vit": 100, "ok": 56} for i in range(30)]                       # airport report: clear
sig += [{"t": now + 7200 + i * 60, "vit": 2000, "ok": 0} for i in range(30)]               # outage, no report
ins.SIGNAL.write_text("".join(json.dumps(x) + "\n" for x in sig))
at = dt.datetime.fromtimestamp(now - 86400, dt.timezone.utc).isoformat()
ins.RADAR_LOG.write_text("".join(json.dumps({"t": at, "max10": m}) + "\n" for m in (None, 5)))   # same time twice
ins.wx_kind, ins.obs_sky_pct = lambda d: None, lambda d: 0
day = (dt.datetime.now(ins.LOCAL) - dt.timedelta(days=60)).date().isoformat()
ins.DISH_DAILY.write_text(json.dumps({day: {"cat": {"clear": [500, 1e6, 0]}, "sun": {"sun down": [500, 1e6, 0]}}}))  # old format
out = ins.dish_section([(now, {})], now + 9000)
assert out["categories"] == [{"name": "clear", "minutes": 30, "vit": 100.0, "locked_pct": 100.0, "delta": 0.0}], out
assert sum(p["minutes"] for p in out["per_day"]) == 560 and out["days"] == 1, out
print("ok")
