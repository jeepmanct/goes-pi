"""Storm page: alerts are read zone by zone and follow updates, and the report survives missing sources."""
import calendar
import sys
import time
import types
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import products
import stormpage

HOME = {"name": "Testville", "zone": "CTZ009", "marine": "ANZ335", "office": "OKX"}
fail = lambda *a, **k: (_ for _ in ()).throw(OSError("offline"))
local = types.SimpleNamespace(HOME=HOME, point_forecast=fail, metars=fail, weather_history=fail, _newest=fail)
sys.modules.update(goes_products=products, goes_local=local, goes_tides=types.SimpleNamespace(tides=fail),
                   goes_skywarn=types.SimpleNamespace(storm_reports=fail, spotter_status=fail, RADIUS_KM=200))
T = lambda s: calendar.timegm(time.strptime(s, "%y%m%dT%H%MZ"))
now = T("261222T1500Z")
texts = {}
products._read = lambda n: texts[n]


def bulletin(t, *segments):
    n = f"b{len(texts)}"
    texts[n] = "\n$$\n".join(f"{ugc}-230000-\n" + "\n".join(f"/{c}/" for c in codes) for ugc, codes in segments)
    rows.append({"name": n, "t": T(t)})


def show(at=now):
    return [(e["name"], e["area"], e["begin"], e["end"]) for e in stormpage.local_events(at, rows)]


rows = []
bulletin("261222T0656Z", ("ANZ350", ["O.NEW.KOKX.SR.A.0005.261224T0600Z-261225T0600Z"]),
         ("ANZ331-335", ["O.CON.KOKX.SC.Y.0111.000000T0000Z-261222T1100Z", "O.NEW.KOKX.GL.A.0022.261224T0600Z-261225T0600Z"]))
bulletin("261222T0631Z", ("CTZ005>012", ["O.NEW.KOKX.FA.A.0011.261224T0300Z-261225T1200Z"]))
gale = ("Gale Watch", "western Long Island Sound", T("261224T0600Z"), T("261225T0600Z"))
flood = ("Flood Watch", "", T("261224T0300Z"), T("261225T1200Z"))
assert show() == [flood, gale], show()                      # not the ocean's Storm Watch, not the advisory that ended
bulletin("261223T0800Z", ("ANZ335", ["O.UPG.KOKX.GL.A.0022.261224T0600Z-261225T0600Z", "O.NEW.KOKX.GL.W.0030.261224T0300Z-261225T0600Z"]))
bulletin("261223T0900Z", ("CTZ009", ["O.NEW.KOKX.HW.W.0003.261224T1200Z-261225T0000Z", "T.NEW.KOKX.TO.W.0009.261224T1200Z-261225T0000Z"]))
assert [e[0] for e in show()] == ["Gale Warning", "Flood Watch", "High Wind Warning"], show()      # same start: the warning first
bulletin("261224T1300Z", ("CTZ009", ["O.CON.KOKX.HW.W.0003.000000T0000Z-261225T0200Z", "O.CAN.KOKX.FA.A.0011.261224T0300Z-261225T1200Z"]))
late = {e[0]: e for e in show(T("261224T1400Z"))}
assert "Flood Watch" not in late
assert late["High Wind Warning"][2:] == (T("261224T1200Z"), T("261225T0200Z")), late      # under way: start kept, end extended

blocks = stormpage.rain_blocks([{"t": 100000, "qpf_in": 0.43, "pop": 100}, {"t": 110800, "qpf_in": None, "pop": None}])
assert blocks == [{"t0": 100000 - 43200, "t1": 100000, "in": 0.43, "pop": 100}]
d = stormpage.build(now, feed_age=lambda: 3600)             # every other source is down
assert "CAUTION: no new bulletins" in d["text"] and "SITUATION REPORT - Testville" in d["text"] and d["water"] is None, d["text"]
stormpage.local_events = lambda now: []
assert "- None in the bulletins received" in stormpage.build(now)["text"]
stormpage.local_events = fail                                # unreadable alerts must never be reported as "none"
text = stormpage.build(now)["text"]
assert "COULD NOT BE READ" in text and "None in the bulletins" not in text, text
print("ok")
