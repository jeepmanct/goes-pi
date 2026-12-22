"""weather.gov backup: used only while the satellite feed is silent, no repeats in either direction, retried when mail is down."""
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import watch

tmp = Path(tempfile.mkdtemp())
watch.EMWIN, watch.SEEN, watch.WEB_SEEN = tmp / "emwin", tmp / "seen", tmp / "seen-web"
watch.EMWIN.mkdir()
watch.SEEN.write_text("\n")
cfg = {"on": True, "offices": ["OKX"], "levels": ["W", "A"], "zones": [], "internet": True, "areas": ["CT"]}
watch._wx_cfg = lambda: cfg
watch.notify_settings = lambda: {"enabled": {}}
watch._config = lambda: {}
mail, phone, net = [], [], {"mail": True}


def notify(subject, body, phone=True, **k):
    if not net["mail"]:
        return False
    mail.append((subject[5:-7], body))
    if phone:
        push({}, subject, body)
    return True


def push(c, subject, body):
    phone.append(subject[5:-7])
    return True


watch.notify, watch._push_alert = notify, push
iso = lambda h: time.strftime("%Y-%m-%dT%H:%M:%S+00:00", time.gmtime(time.time() + h * 3600))
feed, calls = [], []


def alert(code, office="KOKX", sent=0, ends=9, kind="Alert", status="Actual"):
    a, ph, sg, num = code.split(".")
    return {"properties": {"status": status, "messageType": kind, "sent": iso(sent), "ends": iso(ends), "expires": iso(1),
                           "headline": code, "description": "d", "instruction": None, "geocode": {"UGC": ["CTZ009"]},
                           "parameters": {"VTEC": [f"/O.{a}.{office}.{ph}.{sg}.{num}.261224T0600Z-261225T0600Z/"]}}}


def bulletin(codes, age_min, n=[0]):
    n[0] += 1
    s = time.strftime("%Y%m%d%H%M%S", time.gmtime(time.time() - age_min * 60))
    f = watch.EMWIN / f"A_WHUS71KOKX{n[0]:06d}_C_KWIN_{s}_{n[0]:06d}-1-MWWOKXNY.TXT"
    f.write_text("".join("/O.{}.KOKX.{}.{}.{}.000000T0000Z-000000T0000Z/\n".format(*c.split(".")) for c in codes.split()))
    return f


def fetch(areas):
    calls.append(areas)
    if feed == ["down"]:
        raise OSError("offline")
    return feed


def web():
    mail.clear(), phone.clear()
    watch.wx_web_check(fetch=fetch)
    return [m[0] for m in mail], list(phone)


routine = bulletin("CON.SC.Y.0111", 1)
feed[:] = [alert("NEW.HW.W.0003")]
assert web() == ([], []) and not calls                                   # satellite fine: the internet is not contacted
routine.unlink()
bulletin("NEW.SR.A.0005", 60 * 5)                                        # last thing received, 5 hours ago
feed[:] = [alert("NEW.SR.A.0005"), alert("NEW.SR.A.0005")]
assert web() == ([], []) and calls == [["CT"]]                           # already had that one by satellite
watch.wx_check()
feed[:] = [alert("NEW.GL.A.0022"), alert("NEW.HW.W.0003"), alert("NEW.HW.W.0003"), alert("CON.TO.W.0007"),
           alert("NEW.FF.W.0001", office="KBOX"), alert("NEW.CF.Y.0002"), alert("NEW.CF.W.0004", kind="Cancel"),
           alert("NEW.CF.W.0005", ends=-1), alert("NEW.CF.W.0006", status="Test")]
assert web()[0] == ["Tornado Warning", "High Wind Warning", "Gale Watch"], mail
assert mail[0][1].startswith("From weather.gov")
assert web() == ([], [])
feed[:] = [alert("EXA.HW.W.0003", sent=1)]
assert web()[0] == ["High Wind Warning (expanded)"] and web() == ([], [])
feed[:] = ["down"]
assert web() == ([], [])
net["mail"] = False
feed[:] = [alert("NEW.CF.W.0008")]
assert web() == ([], ["Coastal Flood Warning"]) and web() == ([], [])    # mail down: phone once
net["mail"] = True
assert web() == (["Coastal Flood Warning"], []) and web() == ([], [])
bulletin("NEW.CF.W.0008", 1)                                             # satellite back: a repeat of a known one, then a new one
mail.clear(); watch.wx_check()
assert mail == [], mail
bulletin("NEW.BZ.W.0001 CON.CF.W.0008", 0)
watch.wx_check()
assert [m[0] for m in mail] == ["Blizzard Warning"], mail
feed[:] = ["down"]
assert web() == ([], [])                                                 # satellite back, internet still down: keeps trying
feed[:] = [alert("NEW.BZ.W.0001"), alert("NEW.WS.W.0002")]
assert web()[0] == ["Winter Storm Warning"]                              # issued during the gap in both; not the one just received
n = len(calls)
assert web() == ([], []) and len(calls) == n                             # then the internet is left alone
print("ok")
