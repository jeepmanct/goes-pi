"""Everything for the next 72 hours on one page: local alerts with start and end, gusts, rain, tides, what is happening
now, storm reports, and a plain-text situation report. Read-only; built from what local.py, tides.py, products.py and
skywarn.py already have. Private panel only."""
import re
import sys
import threading
import time

HOURS = 72
_lock = threading.Lock()
_cache = {"t": 0.0, "data": None}
NAMES = {"FA": "Flood"}        # products.PHEN says "Areal Flood", the bulletins themselves say Flood Watch / Flood Warning


def _m(name):
    return sys.modules["goes_" + name]


def areas():
    """Zone code -> how to name it. County codes are used by tornado, thunderstorm and flash flood warnings."""
    h = _m("local").HOME
    return {h["zone"]: "", h["marine"]: "western Long Island Sound", "CTC001": "Fairfield County"}


def local_events(now=None, rows=None):
    """Alerts in force or coming for the home zones, first to start first. Read segment by segment: one marine bulletin can
    put a Storm Watch on the ocean and a Gale Watch on the Sound."""
    p, now = _m("products"), now or time.time()
    names, live = areas(), {}
    if rows is None:
        office = "K" + _m("local").HOME["office"]
        rows = [r for r in p._rows() if r["t"] > now - 5 * 86400 and r["cat"] in p.VTEC_CATS and r["office"] in (office, office[1:])]
    for r in sorted(rows, key=lambda r: r["t"]):
        try:
            text = p._read(r["name"])
        except OSError:
            continue
        for seg in text.split("$$"):
            hit = p.ugc_zones(seg) & set(names)
            for m in p.VTEC_RE.finditer(seg) if hit else ():
                status, action, office, phen, sig, etn, begin, end = m.groups()
                if status == "T":
                    continue
                for z in hit:
                    key = (z, office, phen, sig, etn)
                    if action in ("CAN", "EXP", "UPG"):
                        live.pop(key, None)
                        continue
                    old = live.get(key, {})
                    live[key] = {"name": f"{NAMES.get(phen) or p.PHEN.get(phen, phen)} {p.SIG.get(sig, sig)}", "level": sig, "phen": phen,
                                 # an event already under way is written with an all-zero start: keep the start seen before
                                 "begin": p._vtec_time(begin) or old.get("begin") or r["t"], "end": p._vtec_time(end),
                                 "area": names[z], "file": r["name"], "t": r["t"]}
    out = [e for e in live.values() if e["end"] is None or e["end"] > now]
    out.sort(key=lambda e: (e["begin"], "WAYS".index(e["level"]), e["name"]))
    merged = {}                                  # the same event on land and water: one line, land first
    for e in sorted(out, key=lambda e: e["area"] != ""):
        merged.setdefault((e["name"], e["begin"], e["end"]), e)
    return [e for e in out if merged[e["name"], e["begin"], e["end"]] is e]


def rain_blocks(points):
    """12-hour rain totals: [{"t0", "t1", "in", "pop"}]."""
    return [{"t0": q["t"] - 12 * 3600, "t1": q["t"], "in": q["qpf_in"], "pop": q["pop"]} for q in points if q.get("qpf_in") is not None]


def outlook_text():
    """What the local office says is coming, from the Hazardous Weather Outlook for the home zone."""
    local, p = _m("local"), _m("products")
    for r in local._newest("HWO", local.HOME["office"], n=3, hours=36):
        try:
            text = p._read(r["name"])
        except OSError:
            continue
        for seg in text.split("$$"):
            if local.HOME["zone"] not in p.ugc_zones(seg):
                continue
            paras = []
            for day in re.findall(r"^\.DAY[^\n]*?\.\.\.[^\n]*\n(.*?)(?=^\.[A-Z]|^&&|\Z)", seg, re.S | re.M):
                for q in re.split(r"\n\s*\n", day):
                    q = " ".join(q.split())
                    if len(q) > 40 and not re.match(r"Please listen|Hazardous weather is not expected|The probability", q):
                        paras.append(q)
            return {"t": r["t"], "paras": paras}
    return None


def _try(f):
    try:
        return f()
    except Exception as e:                       # one missing source must not blank the page during a storm
        print("storm page:", getattr(f, "__name__", "source"), type(e).__name__, e, flush=True)
        return None


def _when(t, now=None):
    lt = time.localtime(t)
    hour = time.strftime("%-I:%M %p", lt).replace(":00", "")
    return hour if time.localtime(now or time.time())[:3] == lt[:3] else time.strftime("%a ", lt) + hour


def report(d):
    """Situation report as plain text, to read on the air or paste into a message."""
    now, L = d["t"], []
    L += [f"SITUATION REPORT - {d['place']}", time.strftime("%a %b %-d %Y, %-I:%M %p %Z", time.localtime(now)), "", "ALERTS"]
    if d["feed_min"] is None or d["feed_min"] > 15:
        L.append("- CAUTION: no new bulletins are being received, so this list may be out of date")
    for a in d["alerts"]:
        span = ("now" if a["begin"] <= now else "from " + _when(a["begin"], now)) + (" until " + _when(a["end"], now) if a["end"] else " until further notice")
        L.append(f"- {a['name']}{' (' + a['area'] + ')' if a['area'] else ''}: {span}")
    if not d["alerts_ok"]:
        L.append("- COULD NOT BE READ: alerts may be in force, check weather.gov")
    elif not d["alerts"]:
        L.append("- None in the bulletins received")
    k = d["peak"]
    if d["forecast"]:
        L += ["", f"FORECAST for {d['forecast']['name']} (NWS, {_when(d['forecast']['t'], now)})"]
        if k and k["gust_mph"]:
            L.append(f"- Peak gusts about {k['gust_mph']} mph from the {k['wind_dir'] or '?'}, around {_when(k['t'], now)}")
        elif k and k["wind_mph"] is not None:
            L.append(f"- Strongest wind about {k['wind_mph']} mph, around {_when(k['t'], now)}; no gusts forecast")
        if d["rain"]:
            L.append(f"- Rain: {d['rain_in'] + 1e-6:.1f} in. through {_when(d['rain'][-1]['t1'], now)}")
    if d["outlook"] and d["outlook"]["paras"]:
        L += ["", f"NWS OUTLOOK ({_when(d['outlook']['t'], now)})"] + ["- " + q for q in d["outlook"]["paras"]]
    n, w = d["now"], d["water"]
    if w and w["highs"]:
        L += ["", "HIGH TIDES at Bridgeport (predicted tide plus today's offset, NOT storm surge)"]
        L += [f"- {_when(h['t'], now)}: about {h['estimated']:.1f} ft" for h in w["highs"]]
        L.append(f"- NWS minor flooding begins at {w['flood']['nws_minor']:.1f} ft")
    L += ["", "NOW"]
    if n.get("wind_mph") is not None:
        L.append(f"- Wind {n['wind_dir'] or ''} {n['wind_mph']:.0f} mph".replace("  ", " ") + (f", gusts {n['gust_mph']:.0f}" if n.get("gust_mph") else "") + " (Bridgeport harbor)")
    if n.get("pressure_inhg"):
        L.append(f"- Pressure {n['pressure_inhg']:.2f} in" + (f", {n['tendency']['text']}" if n.get("tendency") else "") + f" (airport, {_when(n['metar_t'], now)})")
    if w and w["level_ft"] is not None:
        L.append(f"- Water {w['level_ft']:.1f} ft, {abs(w['surge_ft'] or 0):.1f} ft {'above' if (w['surge_ft'] or 0) >= 0 else 'below'} prediction")
    if d["spotter"]:
        L.append("- SKYWARN: " + {"requested": "spotters requested", "possible": "activation may be needed", "none": "activation not expected"}.get(d["spotter"], "status unknown"))
    L += ["", f"STORM REPORTS, last 24 h within {d['report_miles']} miles"]
    L += [f"- {_when(x['t'], now)} {x['event']}{' ' + x['mag'] if x['mag'] else ''}, {x['where']} {x['state']}, {x['miles']} mi" for x in d["reports"][:8]] or ["- None received"]
    L += ["", "From NWS bulletins and NOAA gauges. Not an official warning source."]
    return "\n".join(L)


def build(now=None, feed_age=None):
    local, tides, sky = _m("local"), _m("tides"), _m("skywarn")
    now = now or time.time()
    until = now + HOURS * 3600
    pf = _try(local.point_forecast)
    pts = [p for p in (pf or {}).get("points", []) if p["t"] <= until]
    rain = [b for b in rain_blocks((pf or {}).get("points", [])) if b["t1"] > now and b["t0"] < until]
    ahead = [p for p in pts if p["t"] > now - 1.5 * 3600]
    top = max(ahead, key=lambda p: (p.get("gust_mph") or 0, p["wind_mph"] or 0), default=None)
    td = _try(tides.tides) or {}
    if td.get("error") or not td.get("predicted"):
        td = {}
    obs = (_try(lambda: local.metars(6)) or [None])[0] or {}
    hist = _try(lambda: local.weather_history(24)) or {}
    wind = td.get("wind") or {}
    alerts = _try(lambda: local_events(now))
    rep = _try(lambda: sky.storm_reports(24)) or []
    spot = _try(sky.spotter_status) or []
    levels = [o["level"] for o in spot if o["office"] == local.HOME["office"]]
    age = _try(feed_age) if feed_age else None
    fresh = td.get("fetched", 0) > now - 3600
    d = {"t": now, "until": until, "place": local.HOME["name"], "alerts": alerts or [], "alerts_ok": alerts is not None,
         "feed_min": None if age is None else round(age / 60),
         "forecast": {"name": pf["name"].replace("-", ", "), "issued": pf["issued"], "t": pf["t"]} if pf else None,
         "points": pts, "peak": top and {k: top.get(k) for k in ("t", "wind_mph", "gust_mph", "wind_dir")},
         "rain": rain, "rain_in": round(sum(b["in"] for b in rain), 2),
         "water": {"level_ft": (td.get("level") or {}).get("ft"), "level_t": (td.get("level") or {}).get("t"), "surge_ft": td.get("surge_ft"),
                   "highs": [h for h in tides.surge_and_highs(td["predicted"], td["observed"], td["hilo"], now, HOURS)[1] if h["t"] > now], "hilo": [h for h in td["hilo"] if h["t"] > now],
                   "flood": td["flood"], "predicted": [p for p in td["predicted"] if p[0] > now - 6 * 3600],
                   "observed": [p for p in td["observed"] if p[0] > now - 6 * 3600], "fresh": fresh} if td else None,
         "now": {"wind_mph": wind.get("mph") if fresh else None, "gust_mph": wind.get("gust_mph") if fresh else None, "wind_dir": wind.get("dir"),
                 "pressure_inhg": obs.get("pressure_inhg"), "temp_f": obs.get("temp_f"), "summary": obs.get("summary"), "metar_t": obs.get("t"),
                 "tendency": hist.get("tendency")},
         "press": [[q["t"], q["press"]] for q in hist.get("points", []) if q.get("press")],
         "reports": sorted(rep, key=lambda x: x["miles"]), "report_miles": round(sky.RADIUS_KM * 0.621), "spotter": levels[0] if levels else None,
         "outlook": _try(outlook_text)}
    d["text"] = report(d)
    return d


def page(feed_age=None):
    """build(), at most once a minute however many screens have the page open."""
    with _lock:
        if time.time() - _cache["t"] > 55 or _cache["data"] is None:
            _cache["data"], _cache["t"] = build(feed_age=feed_age), time.time()
        return _cache["data"]
