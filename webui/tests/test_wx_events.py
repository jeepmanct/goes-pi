"""Alert titles from real OKX bulletins: every event is named, warnings first, and an upgraded watch says it is a warning."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import watch

CASES = [
    ("CON.SC.Y.0111 NEW.SR.A.0005 NEW.GL.A.0022", "Storm Watch, Gale Watch"),
    ("UPG.GL.A.0019 NEW.GL.W.0024", "Gale Warning (was a watch)"),
    ("UPG.HW.A.0001 NEW.HW.W.0002 CON.WI.Y.0004", "High Wind Warning (was a watch)"),
    ("UPG.GL.A.0020 NEW.GL.W.0025 NEW.SR.W.0004 UPG.SR.A.0004", "Gale Warning (was a watch), Storm Warning (was a watch)"),
    ("NEW.GL.W.0021 UPG.SR.A.0003 NEW.SR.W.0003", "Gale Warning, Storm Warning (was a watch)"),
    ("UPG.CF.A.0003 EXB.CF.Y.0015 CON.CF.W.0003 CON.CF.A.0003", "Coastal Flood Warning (was a watch)"),    # already in force
    ("CAN.GL.A.0017 UPG.GL.A.0017 NEW.GL.W.0020", "Gale Warning (was a watch)"),
    ("NEW.CF.W.0003 EXT.CF.A.0003 CON.CF.Y.0014", "Coastal Flood Warning"),
    ("EXA.GL.W.0019 EXT.GL.W.0019", "Gale Warning (expanded)"),
    ("NEW.MA.W.0103", "Special Marine Warning"),
    ("NEW.SR.A.0001 NEW.GL.W.0001", "Gale Warning, Storm Watch"),                  # warnings first
    ("UPG.GL.A.0001 NEW.SR.W.0001", "Storm Warning"),                              # gale watch became a storm warning
    ("UPG.GL.A.0001", "Gale Watch (upgraded)"),
    ("CON.GL.W.0001 EXP.SR.W.0003 NEW.SC.Y.0104", None),
]
for codes, want in CASES:
    txt = "\n".join("/O.{}.KOKX.{}/".format(c[:3], c[4:] + ".261224T0600Z-261225T0600Z") for c in codes.split())
    got = watch.wx_events(txt, ["W", "A"])
    assert (got and got[0]) == want, (codes, got)
print("ok")
