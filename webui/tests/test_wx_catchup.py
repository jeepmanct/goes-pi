"""Alerts survive a panel restart and an internet outage: unsent ones are retried, sent ones are not repeated."""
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
enabled = {}
watch.notify_settings = lambda: {"enabled": enabled}
watch._config = lambda: {}
mail, phone, net = [], [], {"mail": True, "phone": True}


def notify(subject, body, phone=True, **k):
    if not enabled.get("nws", True) or not net["mail"]:
        return False
    mail.append((subject, body))
    if phone:
        push({}, subject, body)
    return True


def push(cfg, subject, body):
    if net["phone"]:
        phone.append(subject)
    return net["phone"]


watch.notify, watch._push_alert = notify, push
num = [0]


def bulletin(phen, sig="W", age_min=1, ends_min=600):
    num[0] += 1
    f = lambda m, t: time.strftime(t, time.gmtime(time.time() + m * 60))
    n = f"A_WHUS71KOKX{num[0]:06d}_C_KWIN_{f(-age_min, '%Y%m%d%H%M%S')}_{num[0]:06d}-1-MWWOKXNY.TXT"
    (watch.EMWIN / n).write_text(f"/O.NEW.KOKX.{phen}.{sig}.{num[0]:04d}.000000T0000Z-{f(ends_min, '%y%m%dT%H%MZ')}/\n")


def check():
    mail.clear(), phone.clear()
    watch.wx_check(first_run=not watch.SEEN.exists())       # what _wx_loop does after a start
    return [m[0][5:-7] for m in mail], [p[5:-7] for p in phone]


bulletin("CF")
assert check() == ([], []) and watch.SEEN.exists()                      # brand new install: record only
bulletin("GL", age_min=20); bulletin("TO", age_min=60, ends_min=-15); bulletin("HW", age_min=60 * 7)
assert check() == (["Gale Warning"], ["Gale Warning"])                  # after a restart: the live one, not the expired or old ones
assert mail[0][1].startswith("Late alert: this bulletin arrived at ")
assert check() == ([], [])

net.update(mail=False, phone=False)                                     # internet down
bulletin("SR", "A"); bulletin("SR")
assert check() == ([], []) and check() == ([], [])
net["phone"] = True                                                     # phone push back first: once each, warning first
assert check() == ([], ["Storm Warning", "Storm Watch"]) and check() == ([], [])
net["mail"] = True                                                      # mail back: emails go out, no second push
assert check() == (["Storm Warning", "Storm Watch"], []) and check() == ([], [])

watch._wx_sent[:] = [time.monotonic()] * watch.WX_MAX_PER_HOUR          # hourly limit reached: kept, not dropped
bulletin("FF")
assert check() == ([], [])
watch._wx_sent.clear()
assert check() == (["Flash Flood Warning"], ["Flash Flood Warning"])
enabled["nws"] = False                                                  # switched off in the panel: not saved up for later
bulletin("FL")
assert check() == ([], [])
enabled.clear()
assert check() == ([], [])
print("ok")
