"""NWS alerts fire once: a new warning alerts, a repeat check does not, and old bulletins never do, even with SEEN lost."""
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import watch

tmp = Path(tempfile.mkdtemp())
watch.EMWIN, watch.SEEN = tmp / "emwin", tmp / "seen"
watch.EMWIN.mkdir()
watch._wx_cfg = lambda: {"on": True, "offices": ["OKX"], "levels": ["W", "A"], "zones": []}
sent = []
watch.notify = lambda subject, body, **k: sent.append(subject) or True
watch.notify_settings = lambda: {"enabled": {}}


def bulletin(head, age_h, phen="GL", kind="MWW", office="OKX", vtec=True):
    stamp = time.strftime("%Y%m%d%H%M%S", time.gmtime(time.time() - age_h * 3600))
    n = f"A_{head}_C_KWIN_{stamp}_000001-1-{kind}{office}NY.TXT"
    (watch.EMWIN / n).write_text(f"/O.NEW.KOKX.{phen}.W.0001.000000T0000Z-000000T0000Z/\n" if vtec else "ROUNDUP\n")
    return n


for i in range(3200):                                     # more routine names than the old 3000 limit, sorted after the warning
    bulletin(f"XXUS41KOKX{i:06d}", 1, kind="RWR", vtec=False)
bulletin("WFUS51KOKX010000", 24 * 20, "TO", "TOR")        # a tornado warning from weeks ago
first = bulletin("WFUS51KOKX020000", 1, "TO", "TOR")
bulletin("WFUS51KBOX020000", 1, "TO", "TOR", "BOX")       # another office
watch.wx_check()
assert sent == ["NWS: Tornado Warning - KOKX"], sent
for _ in range(3):
    watch.wx_check()
assert len(sent) == 1, sent
assert first in watch.SEEN.read_text() and len(watch.SEEN.read_text().split()) == 3201
watch.SEEN.unlink()                                       # list lost, then the normal silent start
watch.wx_check(first_run=True)
watch.wx_check()
assert len(sent) == 1, sent
bulletin("WHUS71KOKX030000", 0)
watch.wx_check()
assert sent[1:] == ["NWS: Gale Warning - KOKX"], sent
print("ok")
