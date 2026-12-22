"""Public read-only page: latest GOES views behind an unguessable link.

Started from app.py with start(frames_fn, gif_fn). Listens on 127.0.0.1 only; expose it with
`tailscale funnel`. The token lives in ~/goes/share-token.txt (delete the file and restart to rotate).
Each link has its own token (managed from the panel); visits are counted per link.
Only the whitelisted views below are served, only as JPEG/GIF, and nothing here can write or control anything.
"""
import datetime as dt
import hmac
import json
import re
import secrets
import threading
import time
from urllib.parse import parse_qs
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

TOKEN_FILE = Path.home() / "goes" / "share-token.txt"          # legacy single token (migrated)
LINKS_FILE = Path.home() / "goes" / "share-tokens.json"        # {"links": [{id, name, email, token, created}]}
VISITS_FILE = Path.home() / "goes" / "share-visits.json"       # {id: {total, last, days: {YYYY-MM-DD: n}}}
PORT = 8090
VIEWS = {  # name -> label
    "stratford": "Stratford and the Sound", "nyc": "New York City", "northeast": "Northeast US", "fog_northeast": "Northeast fog (night)",
    "eastus": "East Coast", "namer": "North America", "gulf": "Gulf of Mexico",
    "samer": "South America", "globe": "Full disk globe",
    "wv_namer": "Water vapor, North America", "wv_globe": "Water vapor, full disk",
    "ct_stratford": "Cloud tops, Stratford", "ct_northeast": "Cloud tops, Northeast US",
    "fog_stratford": "Stratford fog (night)", "meso1": "Mesoscale 1 (1-minute)",
    "sst_stratford": "Surface temperature, Stratford and the Sound", "sst_eastus": "Surface temperature, East Coast",
    "rad_stratford": "Radar over clouds, Stratford", "rad_northeast": "Radar over clouds, Northeast US",
}
MESO_MAX = 60       # mesoscale frames are about a minute apart, so the player only gets the newest few
HOURS = 24          # Views player + GIF window
GALLERY_HOURS = 72  # how far back the Gallery goes
THUMBS = Path.home() / "goes" / "webui" / "thumbs" / "share"
_frames_fn = _gif_fn = _forecast_fn = _icon = None
_wx = None            # (local module, products module) for the Weather tab; None turns the tab's data off
_wx_cache = {}
_cache = {}
_lock = threading.Lock()


_links_cache = {"mtime": None, "links": []}
_visits = {}
_visits_dirty = [0.0]


def _read_links():
    try:
        return json.loads(LINKS_FILE.read_text()).get("links", [])
    except (OSError, ValueError):
        return None


def _write_links(links):
    tmp = LINKS_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps({"links": links}, indent=1) + "\n")
    tmp.chmod(0o600)
    tmp.replace(LINKS_FILE)


def links():
    """All links, re-read when the file changes. Creates the first one (migrating the old single token)."""
    with _lock:
        links = _read_links()
        if links is None:
            tok = TOKEN_FILE.read_text().strip() if TOKEN_FILE.exists() else ""
            if len(tok) < 20:
                tok = secrets.token_urlsafe(24)
            links = [{"id": secrets.token_hex(4), "name": "Everyone", "email": "", "token": tok,
                      "created": int(time.time())}]
            _write_links(links)
        return links


def link_for(tok):
    found = None
    for l in links():                       # compare against every token so timing doesn't reveal a match
        if hmac.compare_digest(l["token"], tok):
            found = l
    return found


def _new_id(ls):
    while True:
        i = secrets.token_hex(4)
        if all(l["id"] != i for l in ls):
            return i


def add_link(name, email=""):
    name, email = str(name).strip()[:60], str(email).strip()[:120]
    if not name:
        raise ValueError("give the link a name")
    if email and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise ValueError("that email address doesn't look valid")
    with _lock:
        ls = links_unlocked()
        if len(ls) >= 25:
            raise ValueError("at most 25 links")
        if email and any(l["email"].lower() == email.lower() for l in ls):
            raise ValueError("that email already has a link")
        ls.append({"id": _new_id(ls), "name": name, "email": email, "token": secrets.token_urlsafe(24),
                   "created": int(time.time())})
        _write_links(ls)
    return ls[-1]


def links_unlocked():
    return _read_links() or []


def rotate_link(lid):
    with _lock:
        ls = links_unlocked()
        for l in ls:
            if l["id"] == lid:
                l["token"] = secrets.token_urlsafe(24)
                _write_links(ls)
                return l
    raise ValueError("no such link")


def revoke_link(lid):
    with _lock:
        ls = links_unlocked()
        if len(ls) <= 1 and ls and ls[0]["id"] == lid:
            raise ValueError("keep at least one link (rotate it instead)")
        n = [l for l in ls if l["id"] != lid]
        if len(n) == len(ls):
            raise ValueError("no such link")
        _write_links(n)
        _visits.pop(lid, None)
        _flush_visits(force=True)


def _load_visits():
    try:
        _visits.update(json.loads(VISITS_FILE.read_text()))
    except (OSError, ValueError):
        pass


def _flush_visits(force=False):
    if not force and time.time() - _visits_dirty[0] < 30:
        return
    try:
        tmp = VISITS_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(_visits))
        tmp.replace(VISITS_FILE)
        _visits_dirty[0] = time.time()
    except OSError:
        pass


def count_visit(lid):
    day = dt.date.today().isoformat()
    with _lock:
        v = _visits.setdefault(lid, {"total": 0, "last": 0, "days": {}})
        v["total"] += 1
        v["last"] = int(time.time())
        v["days"][day] = v["days"].get(day, 0) + 1
        for d in sorted(v["days"])[:-60]:
            del v["days"][d]
        _flush_visits()


def summary(base_url=""):
    """For the panel: every link with its URL and visit numbers."""
    wk = (dt.date.today() - dt.timedelta(days=6)).isoformat()
    out = []
    for l in links():
        v = _visits.get(l["id"], {})
        out.append({"id": l["id"], "name": l["name"], "email": l["email"], "created": l["created"],
                    "path": f"/s/{l['token']}/", "total": v.get("total", 0), "last": v.get("last", 0),
                    "week": sum(n for d, n in v.get("days", {}).items() if d >= wk)})
    return out


def frames(view):
    """[(epoch, path)] for the last GALLERY_HOURS hours, oldest first (cached 60 s)."""
    with _lock:
        c = _cache.get(view)
        if c and time.time() - c[0] < 60:
            return c[1]
    now = dt.datetime.now(dt.timezone.utc)
    fr = [(t.timestamp(), p) for t, p in _frames_fn(view) if now - t <= dt.timedelta(hours=GALLERY_HOURS)]
    with _lock:
        _cache[view] = (time.time(), fr)
    return fr


def thumb(p, width=360):
    from PIL import Image
    THUMBS.mkdir(parents=True, exist_ok=True)
    out = THUMBS / f"{p.stem}_{width}.jpg"
    if not out.exists():
        with Image.open(p) as src:
            src.draft("RGB", (width * 2, width * 4))
            im = src.convert("RGB")
        im.thumbnail((width, width * 2))
        tmp = out.with_suffix(".tmp")
        im.save(tmp, "JPEG", quality=78)
        tmp.replace(out)
    return out


HOW = """
<h2>The short version</h2>
<p>A weather satellite 36,000 km above the equator photographs the Earth every few minutes, sends the pictures
down to a NOAA ground station, and NOAA sends selected pictures back up to the satellite, which rebroadcasts them
to anyone with a dish. This page shows what a small dish in the Northeast US picked up from that rebroadcast, plus the National Weather Service radar, forecasts and bulletins that ride along in it.</p>
<div class="flow"><span>GOES-19 satellite</span><i>&rarr;</i><span>NOAA ground station</span><i>&rarr;</i><span>back up to GOES-19</span><i>&rarr;</i>
<span>home dish</span><i>&rarr;</i><span>Raspberry Pi</span><i>&rarr;</i><span>this page</span></div>

<h2>1. The satellite takes the pictures</h2>
<p>GOES-19 (GOES East) sits in geostationary orbit at 75&deg;W, about 35,786 km up, over the equator. At that height one
orbit takes exactly a day, so it stays over the same spot and watches the Americas and the Atlantic constantly.
Its main camera, the Advanced Baseline Imager (ABI), sees 16 colours of light (visible and infrared) and scans the
whole visible disk of the Earth roughly every 10 minutes. Infrared channels also work at night, because they
measure heat rather than reflected sunlight: cold cloud tops look bright, warm ground looks dark.</p>

<h2>2. Down to the ground station</h2>
<p>The raw instrument data (far more than a home dish could receive) is sent down by radio in the X-band to NOAA&rsquo;s
Command and Data Acquisition Station at Wallops Island, Virginia, with a backup site in West Virginia. From there it
goes by fibre to NOAA&rsquo;s satellite operations centre in Suitland, Maryland.</p>

<h2>3. Processing on the ground</h2>
<p>At NOAA the raw data is calibrated, corrected for the satellite&rsquo;s position and turned into finished image products.
Some of it goes out to scientists and forecasters as the high-rate &ldquo;GOES Rebroadcast&rdquo;. A smaller, friendlier
selection is cut into small chunks, compressed and packaged for the low-rate broadcast that hobbyists can receive.
Weather bulletins from the National Weather Service (forecast discussions, warnings and more) are packaged into the
same stream.</p>

<h2>4. Back up to the satellite</h2>
<p>NOAA sends those packages up to GOES-19, and the satellite re-transmits them to the whole hemisphere on
1694.1 MHz (L-band) as <b>HRIT</b> (High Rate Information Transmission, about 400 kbit/s) and <b>EMWIN</b> (the Emergency
Managers Weather Information Network). This is a one-way broadcast: anyone with the right antenna can listen, and listening
costs nothing and leaves no trace. Only some channels are included, which is why you see infrared and one visible
channel here but not a full-colour picture.</p>

<h2>5. The home station</h2>
<ol>
<li><b>Dish.</b> A parabolic dish collects the very faint signal (about a billionth of a billionth of a watt) and focuses it on a feed.</li>
<li><b>Filter and amplifier.</b> A SAWbird+ GOES module right behind the feed filters out cell and Wi-Fi noise and boosts the
signal before it gets lost in cable noise.</li>
<li><b>Software-defined radio.</b> A USB RTL-SDR stick digitises the radio signal into numbers.</li>
<li><b>Raspberry Pi.</b> A program called <i>goesrecv</i> demodulates the digital signal and fixes transmission errors with
two error-correcting codes (Viterbi and Reed-Solomon). A second program, <i>goesproc</i>, reassembles the chunks into complete
images and weather text files.</li>
<li><b>Map making.</b> A script projects the satellite&rsquo;s view onto a map, draws coastlines and borders, and crops regional
views such as New York and the Northeast. The &ldquo;fog&rdquo; view compares two infrared channels at night, where fog and low cloud show up in aqua.
The &ldquo;cloud tops&rdquo; views colour the infrared channel by cloud-top temperature, so the coldest, highest storm tops stand out in red and magenta.
The &ldquo;mesoscale&rdquo; view is a small box the satellite aims at active weather and refreshes about once a minute; its location changes as the weather moves.
The &ldquo;surface temperature&rdquo; views estimate how warm the ground and water are by comparing two infrared channels, wherever the sky is clear (gray is cloud); the water numbers are checked against NOAA water temperature gauges at Bridgeport and New Haven and are good to about 3&deg;F.
The &ldquo;radar over clouds&rdquo; views lay the National Weather Service radar, which also arrives in the satellite broadcast, over the infrared picture.
The colour pictures are synthesised from the visible and infrared channels, so greens and blues are an approximation, not a photo.</li>
<li><b>Number crunching.</b> The <i>Insights</i> tab is worked out from the same data: the Sound&rsquo;s water temperature from the infrared channels (checked against NOAA water temperature gauges at Bridgeport and New Haven), cloud cover over Stratford compared with the Bridgeport airport reports, and a running scorecard of how close the National Weather Service point forecasts come to what the airport then measures.</li>
</ol>

<h2>6. Getting it to you</h2>
<p>A small web server on the Pi serves these read-only pages through an encrypted Tailscale tunnel, so the Pi never has to open
a port on the home router. The link you used is private to the people it was sent to. Nothing you do here can control the
station, and only the pictures and summary numbers shown here are exposed.</p>

<h2>Good to know</h2>
<ul>
<li>Times are shown in your device&rsquo;s local time. Pictures lag the actual scene by roughly 15&ndash;30 minutes because of
the trip up, down and around.</li>
<li>The Insights numbers are estimates, not measurements: water temperature from space is good to about 3&deg;F, and cloud cover seen from above will not always match what an observer on the ground sees. Scores start from the day the station began keeping them, so they firm up over time.</li>
<li>Gaps happen: rain or snow on the dish, a power or internet blip, or the satellite&rsquo;s own schedule can drop images.</li>
<li>Imagery &copy; NOAA/NESDIS (public domain), received and processed at home. Forecast text is from the National Weather Service.</li>
</ul>
"""


PAGE = """<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow">
<link rel="manifest" href="%BASE%manifest.webmanifest"><link rel="apple-touch-icon" href="%BASE%icon.png">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="GOES">
<link rel="icon" href="%BASE%icon.png"><meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0b1220"><meta name="theme-color" media="(prefers-color-scheme: light)" content="#eef2f8"><title>GOES-19 Satellite</title><style>
:root{color-scheme:dark;--bg:#0b1220;--card:#121b2c;--raise:#1a2538;--line:#26334a;--fg:#e8edf6;--mut:#97a5bc;--acc:#6ab0ff;--on:#06182e;--good:#45d68f;--warn:#ffb84d;--bad:#ff7f7f;--s1:#338ced;--bar:60px;--sb:env(safe-area-inset-bottom,0px);--st:env(safe-area-inset-top,0px)}
@media(prefers-color-scheme:light){:root{color-scheme:light;--bg:#eef2f8;--card:#fff;--raise:#f1f5fb;--line:#d7dfeb;--fg:#111a2b;--mut:#566178;--acc:#1463c2;--on:#fff;--good:#0b7a48;--warn:#935600;--bad:#c42b2b;--s1:#257de0}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
button,select,input{font:inherit}:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
svg{width:20px;height:20px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
header{position:sticky;top:0;z-index:5;background:var(--bg);border-bottom:1px solid var(--line);padding:var(--st) 16px 0}
#hd{display:flex;align-items:center;gap:8px;height:56px;max-width:1148px;margin:0 auto}
h1{display:flex;align-items:center;gap:9px;font-size:18px;letter-spacing:-.01em;white-space:nowrap;margin:0 auto 0 0}h1 img{width:28px;height:28px;border-radius:7px}
#un,#th{background:var(--raise);border:1px solid var(--line);color:var(--fg);border-radius:99px;padding:5px 12px;font-size:13px;white-space:nowrap;cursor:pointer}
#th.on{border-color:var(--acc);background:color-mix(in srgb,var(--acc) 18%,transparent)}
main{max-width:1180px;margin:0 auto;padding:16px 16px calc(var(--bar) + var(--sb) + 24px)}
#tabs{position:fixed;z-index:6;left:0;right:0;bottom:0;display:flex;background:var(--card);border-top:1px solid var(--line);padding:0 4px var(--sb)}
#tabs button{flex:1 1 0;min-width:0;height:var(--bar);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;border:0;background:none;color:var(--mut);font-size:12px;padding:0;cursor:pointer}
#tabs .on{color:var(--acc);font-weight:600}
@media(min-width:900px){main{padding-bottom:48px}#tabs{position:static;border:0;background:none;padding:0;gap:4px;margin:0 12px 0 20px}h1{margin-right:0}#un{margin-left:auto}
#tabs button{flex:none;flex-direction:row;gap:8px;height:38px;padding:0 13px;font-size:15px;border-radius:9px}#tabs button:hover{color:var(--fg)}#tabs .on{background:color-mix(in srgb,var(--acc) 15%,transparent);color:var(--fg)}#tabs .on svg{color:var(--acc)}}
p{color:var(--mut);margin:0 0 12px;font-size:14px;text-wrap:pretty}p:empty{display:none}.iss{color:var(--mut);font-size:13px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px;margin-bottom:14px;min-width:0}.card>:last-child{margin-bottom:0}
.card h2{font-size:16px;line-height:1.35;margin:0 0 8px;letter-spacing:-.005em}
select,button.b,a.b{min-height:44px;padding:9px 16px;border-radius:9px;border:1px solid var(--line);background:var(--raise);color:var(--fg);font-size:15px;font-weight:600;text-decoration:none;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
select{appearance:none;font-weight:400;font-size:16px;padding:9px 34px 9px 12px;max-width:100%;text-overflow:ellipsis;background-repeat:no-repeat;background-position:right 12px center;background-size:12px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12' fill='none' stroke='%238796ae' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m2 4 4 4 4-4'/%3E%3C/svg%3E")}
#v,#gv{width:100%;margin-bottom:14px}@media(min-width:600px){#v,#gv{width:auto;min-width:320px}}
button.pri{background:var(--acc);color:var(--on);border-color:transparent}button:disabled{opacity:.5}
input[type=range]{accent-color:var(--acc);flex:1 1 160px;min-width:0;min-height:32px;margin:0;cursor:pointer}
.stage{padding:0;overflow:hidden}.stage .in{padding:12px 16px 16px}#im{width:100%;display:block;background:#000;cursor:zoom-in;max-height:calc(100vh - 300px);object-fit:contain}
#bar,#cbar{display:flex;gap:10px;align-items:center;flex-wrap:wrap}#t{font-variant-numeric:tabular-nums;white-space:nowrap;font-size:14px}#m{margin:8px 0 0}
#ci{width:100%;display:block;border-radius:9px;margin:12px 0 8px;background:#fff}#csl{width:100%}#cm{margin:6px 0 0}
#grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;margin-bottom:14px}@media(min-width:900px){#grid{grid-template-columns:repeat(auto-fill,minmax(200px,1fr))}}
#grid div{cursor:pointer;background:var(--card);border:1px solid var(--line);border-radius:9px;overflow:hidden;font-size:13px;line-height:1.4}#grid div:hover{border-color:var(--acc)}
#grid img{width:100%;display:block;aspect-ratio:1;object-fit:cover;background:#000}#grid span{display:block;padding:8px 10px;color:var(--mut)}#grid b{color:var(--fg)}
#lb{position:fixed;inset:0;background:#050910f2;z-index:9;overflow:auto;text-align:center;padding:calc(var(--st) + 12px) 12px 12px}
#lb img{max-width:100%;max-height:82vh;border-radius:6px;cursor:zoom-in}#lb img.zoom{max-width:none;max-height:none;width:250vw;cursor:zoom-out}#lb div{position:sticky;left:0;top:0;margin-bottom:12px;display:flex;gap:10px;justify-content:center}
#stale{padding:12px 16px;border-radius:14px;margin-bottom:14px;font-size:15px;border:1px solid color-mix(in srgb,var(--warn) 45%,transparent);background:color-mix(in srgb,var(--warn) 12%,var(--card))}
.al{--c:var(--good);display:flex;gap:12px;padding:13px 16px;border-radius:14px;margin-bottom:14px;color:var(--c);font-weight:650;font-size:17px;border:1px solid color-mix(in srgb,var(--c) 45%,transparent);background:color-mix(in srgb,var(--c) 12%,var(--card))}.al svg{margin-top:2px}.al.bad{--c:var(--warn)}.al.war{--c:var(--bad)}
.al ul{list-style:none;margin:6px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:4px 22px;color:var(--fg);font-size:15px;font-weight:400}
.hero{padding:0;overflow:hidden;display:grid;grid-template-columns:minmax(0,1fr)}.hero .ht{padding:20px}.hero h2{color:var(--mut);margin:0}.now{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 14px;margin:2px 0 14px}
.now b{font-size:68px;line-height:1.05;font-weight:300;letter-spacing:-.04em}.now span{font-size:21px;font-weight:600}.now span::first-letter{text-transform:uppercase}
dl{display:grid;grid-template-columns:1fr 1fr;gap:12px 18px;margin:0 0 14px}dt{font-size:13px;color:var(--mut)}dd{margin:0;font-size:17px;font-weight:600}
.hero button{position:relative;border:0;padding:0;background:#000;cursor:pointer;min-height:200px;aspect-ratio:16/9}.hero button img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:left center}
.hero button span{position:absolute;right:10px;bottom:10px;padding:5px 11px;border-radius:99px;background:#0b1220d9;color:#fff;font-size:13px}
@media(min-width:760px){.hero:has(button){grid-template-columns:minmax(260px,2fr) 3fr}.hero button{aspect-ratio:auto;min-height:310px}}
.cols{display:grid;grid-template-columns:minmax(0,1fr);gap:0 14px;align-items:start}@media(min-width:1000px){.cols{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
.p{padding:8px 0;border-top:1px solid var(--line);font-size:15px;text-wrap:pretty}.p b{display:block}.p.hl{color:var(--warn);font-weight:600}.iss+.p{margin-top:8px}
pre{background:var(--raise);border-radius:9px;padding:12px;overflow:auto;font-size:12.5px;margin:8px 0 0}
#fc .card,#how{max-width:calc(72ch + 34px)}#fc h3{font-size:15px;margin:16px 0 2px}#fc .card p{color:var(--fg);font-size:15px;margin:5px 0}
.g{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:0 0 12px}.m{background:var(--raise);border-radius:9px;padding:13px 14px}.m b{font-size:25px;line-height:1.25;letter-spacing:-.02em;display:block}
#ins .card>img{width:100%;display:block;border-radius:9px;background:#000;margin-bottom:8px}#ins .big{color:var(--fg);font-size:16px}
.tw{overflow-x:auto;margin-bottom:8px}table{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}td,th{padding:7px 10px 7px 0;text-align:right}td:first-child,th:first-child{text-align:left}th{color:var(--mut);font-size:13px}tr+tr td{border-top:1px solid var(--line)}
.br{display:flex;align-items:center;gap:8px;font-size:13px;margin:3px 0}.br span:first-child{width:56px;color:var(--mut)}.br span:last-child{width:44px;text-align:right}.br i{flex:1;background:var(--raise);border-radius:4px;height:10px}.br u{display:block;height:10px;border-radius:4px;background:var(--s1)}
#how h2{font-size:18px;margin:22px 0 4px}#how h2:first-child{margin-top:0}#how p,#how li{color:var(--fg);font-size:15px;margin:6px 0}#how ol,#how ul{padding-left:22px}
.flow{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:13px;margin:12px 0}.flow span{background:var(--raise);border:1px solid var(--line);border-radius:9px;padding:5px 10px}.flow i{color:var(--mut);font-style:normal}
@media(max-width:430px){header{padding-inline:12px}h1{font-size:16px;gap:7px}#un,#th{padding:5px 10px;font-size:12px}}
@media(max-width:600px){#bar input{order:-2;flex:1 1 55%}#t{order:-1}#bar .b{flex:1}}
</style></head><body><header><div id="hd"><h1><img src="%BASE%icon.png" alt="">GOES-19</h1><nav id="tabs" aria-label="Sections"><button id="tv" class="on"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18"/></svg><span>Views</span></button><button id="tw"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="8" r="3"/><path d="M8 2v1M2 8h1M3.8 3.8l.7.7M12.2 3.8l-.7.7"/><path d="M9 20h8a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7.2 13.6 3.3 3.3 0 0 0 9 20z"/></svg><span>Weather</span></button><button id="tf"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M9 11h7M9 15h7M9 7h3"/></svg><span>Forecast</span></button><button id="ti"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/></svg><span>Insights</span></button><button id="tg"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/></svg><span>Gallery</span></button></nav><button id="un" title="Switch between US and metric units"></button><button id="th">How it works</button></div></header>
<main><div id="stale" style="display:none"></div>
<div id="views"><p>Live images from a home-built satellite receiver, updated every few minutes. Showing the last 24 hours.<span id="lu"></span></p>
<select id="v" aria-label="View">%OPTS%</select>
<div class="card stage"><img id="im" alt="GOES-19 view"><div class="in"><div id="bar"><button class="b pri" id="play">Play</button>
<a class="b" id="gif" download>Save GIF</a><input type="range" id="s" aria-label="Frame" min="0" max="0" value="0"><span id="t"></span></div>
<p id="m"></p></div></div></div>
<div id="gal" style="display:none"><select id="gv" aria-label="View"><option value="">All views</option>%OPTS%</select>
<div id="grid"></div><p id="gm"></p><button class="b" id="more" style="display:none">Load more</button></div>
<div id="fc" style="display:none"><p id="fm">Loading…</p><div id="ft"></div></div>
<div id="wx" style="display:none"><div id="wxt"></div><p id="wxm">Loading…</p>
<div class="card"><h2>Radar and weather maps</h2><div id="cbar"><select id="cs" aria-label="Map"></select><button class="b" id="cp">Pause</button></div>
<img id="ci" alt="NWS weather map" style="display:none"><input type="range" id="csl" aria-label="Frame" min="0" max="0" value="0" style="display:none">
<p id="cm"></p></div></div>
<div id="ins" style="display:none"><p id="insm">Loading…</p><div id="inst"></div></div>
<div class="card" id="how" style="display:none">%HOW%</div>
<div id="lb" style="display:none"><div><a class="b pri" id="lbs">Save</a><button class="b" id="lbc">Close</button></div><img id="lbi" alt="Full-size picture"></div></main><script>
const V=%VJSON%,ALERT='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 20h20zM12 10v4M12 17v.1"/></svg>',OK='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>';
const $=q=>document.querySelector(q),B='%BASE%';let F=[],T=null;
function show(i){const f=F[i];if(!f)return;$('#s').value=i;$('#im').src=B+'img/'+$('#v').value+'/'+f[1];
const d=new Date(f[0]*1000);$('#t').textContent=d.toLocaleDateString([],{month:'short',day:'numeric'})+' '+d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}
function stop(){clearInterval(T);T=null;$('#play').textContent='Play'}
async function load(){stop();const v=$('#v').value;$('#gif').href=B+'gif/'+v+'.gif';
const r=await fetch(B+'api/'+v);F=(await r.json()).frames;$('#s').max=Math.max(F.length-1,0);
$('#m').textContent=F.length?F.length+' frames. Tap the picture to open it full size.':'No images for this view yet.';
$('#im').style.display=F.length?'':'none';if(F.length)show(F.length-1)}
$('#v').onchange=load;$('#s').oninput=e=>{stop();show(+e.target.value)};
const big=u=>{$('#lbi').className='';$('#lbi').src=u;$('#lbs').href=u+'?dl=1';$('#lb').style.display='';$('#lb').scrollTo(0,0)};
$('#im').onclick=()=>big($('#im').src);$('#lbi').onclick=()=>$('#lbi').classList.toggle('zoom');
$('#play').onclick=async()=>{if(T)return stop();if(F.length<2)return;$('#play').disabled=true;
await Promise.all(F.map(f=>new Promise(r=>{const i=new Image();i.onload=i.onerror=r;i.src=B+'img/'+$('#v').value+'/'+f[1]})));
$('#play').disabled=false;$('#play').textContent='Pause';let i=+$('#s').value>=F.length-1?0:+$('#s').value;show(i);
T=setInterval(()=>{i=(i+1)%F.length;show(i)},300)};
let curTab=0;
const fmt=t=>{const d=new Date(t*1000);return d.toLocaleDateString([],{month:'short',day:'numeric'})+' '+d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})};
const cards=h=>h.split('<h2>').slice(1).map(x=>'<section class="card"><h2>'+x+'</section>').join('');
function tab(n){if(n!=curTab)scrollTo(0,0);curTab=n;const ids=['views','gal','how','fc','wx','ins'],btn=['tv','tg','th','tf','tw','ti'];
ids.forEach((id,i)=>{$('#'+id).style.display=i==n?'':'none';$('#'+btn[i]).className=i==n?'on':''});
if(n)stop();if(n!=4)stopC();if(n==3)forecast();if(n==1&&!$('#grid').children.length)gal(true);if(n==4)weather();if(n==5)insights()}
$('#tv').onclick=()=>tab(0);$('#tg').onclick=()=>tab(1);$('#th').onclick=()=>tab(2);$('#tf').onclick=()=>tab(3);$('#tw').onclick=()=>tab(4);$('#ti').onclick=()=>tab(5);
const U=(()=>{let m=false;try{m=localStorage.units==='metric'}catch(e){}const r=Math.round,F=x=>r((x-32)*5/9);return{
get m(){return m},set(v){m=v;try{localStorage.units=v?'metric':'us'}catch(e){}},tu:()=>m?'°C':'°F',su:()=>m?'km/h':'mph',
t:(f,d)=>f==null?f:m?+((f-32)*5/9).toFixed(d==null?0:d):f,dt:f=>f==null?f:m?+(f*5/9).toFixed(1):f,w:v=>v==null?v:m?r(v*1.609344):v,
txt(s){if(!m||!s)return s;return String(s).replace(/(-?\\d+)\\s*°\\s*F\\b/g,(_,a)=>F(+a)+'°C').replace(/\\b(\\d+) to (\\d+) mph/g,(_,a,b)=>r(a*1.609344)+' to '+r(b*1.609344)+' km/h')
.replace(/\\b(\\d+) mph/g,(_,a)=>r(a*1.609344)+' km/h').replace(/\\b(\\d+) kt\\b/g,(_,a)=>r(a*1.852)+' km/h').replace(/(dew point )(-?\\d+)°/g,(_,a,b)=>a+F(+b)+'°')
.replace(/\\b(?:(to|into) |in |near |around )(?:the )?(?:(lower|mid|upper) )?(\\d)0s\\b/gi,(_,t,w,d)=>(t?t+' ':'')+'around '+F(+d*10+({lower:2,mid:5,upper:8}[(w||'').toLowerCase()]??5))+'°C').replace(/\\b(high|low|highs|lows)( near| around| of)? (-?\\d+)\\b(?!\\s*°)/gi,(_,a,b,c)=>a+(b||'')+' '+F(+c)+'°C').replace(/\\b(\\d+) to (\\d+) inch(?:es)?\\b/g,(_,a,b)=>(a*2.54).toFixed(0)+' to '+(b*2.54).toFixed(0)+' cm').replace(/\\b(\\d+(?:\\.\\d+)?) inch(?:es)?\\b/g,(_,a)=>(a*2.54).toFixed(0)+' cm').replace(/\\b(\\d+) ft\\b/g,(_,a)=>(a*0.3048).toFixed(1)+' m').replace(/(\\d+(?:\\.\\d+)?) inHg/g,(_,a)=>(a*33.8639).toFixed(1)+' hPa')}}})();
function unitBtn(){$('#un').textContent=U.m?'°C · km/h':'°F · mph'}unitBtn();
$('#un').onclick=()=>{U.set(!U.m);unitBtn();fdone=idone=wdone=0;tab(curTab)};
let fdone=0;
async function forecast(){if(fdone&&Date.now()-fdone<120000)return;fdone=Date.now();
const r=await(await fetch(B+'api/forecast')).json();const h=r.offices.map(o=>'<h2>'+esc(o.office)+'</h2><div class="iss">'+esc(o.issued)+(o.age_h>12?' &middot; '+Math.round(o.age_h)+' h old':'')+'</div>'+
o.sections.map(s=>'<h3>'+esc(s.head)+'</h3>'+s.paras.map(p=>'<p>'+esc(U.txt(p))+'</p>').join('')).join('')).join('');
$('#ft').innerHTML=cards(h);$('#fm').textContent=r.offices.length?'The National Weather Service area forecast discussions, as received by the satellite broadcast. Written by forecasters for a technical audience.':'No forecast discussions have arrived yet.'}
let idone=0;
async function insights(){if(idone&&Date.now()-idone<120000)return;idone=Date.now();
let r;try{r=await(await fetch(B+'api/insights')).json()}catch(e){$('#insm').textContent='Not available right now.';return}
if(!r.updated){$('#insm').textContent='Nothing to show yet.';return}
const ago=t=>{const m=Math.round((Date.now()-Date.parse(t))/60000);return m<90?m+' min ago':Math.round(m/60)+' h ago'};
const tile=(l,v,s)=>'<div class="m"><span class="iss">'+esc(l)+'</span><b>'+esc(v)+'</b><span class="iss">'+esc(s||'')+'</span></div>';
const bars=a=>a.map(x=>'<div class="br"><span>'+esc(x[0])+'</span><i><u style="width:'+Math.max(1,Math.min(100,x[1]))+'%"></u></i><span>'+esc(x[1])+'%</span></div>').join('');
const tbl=(hd,rows)=>'<div class="tw"><table><tr>'+hd.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr>'+rows.map(q=>'<tr>'+q.map(c=>'<td>'+(c==null?'&ndash;':esc(c))+'</td>').join('')+'</tr>').join('')+'</table></div>';
const pic=async v=>{try{const f=(await(await fetch(B+'api/'+v)).json()).frames;return f.length?'<img src="'+B+'img/'+v+'/'+f[f.length-1][1]+'" alt="">':''}catch(e){return ''}};
const [p1,p2]=await Promise.all([pic('sst_stratford'),pic('rad_stratford')]);
const s=r.sst||{},d=r.radar||{},c=r.clouds||{},f=r.forecast||{};let h='';
h+='<h2>Water temperature, from the satellite</h2>';
const soundNote=(s.latest&&s.latest.t&&(Date.now()-Date.parse(s.latest.t))>5400000)?' · last clear reading '+new Date(s.latest.t).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'';
if(s.latest)h+='<div class="g">'+tile('Long Island Sound',U.t(s.latest.sound_f,1).toFixed(U.m?1:0)+U.tu(),s.sound_24h?'last 24 h: '+U.t(s.sound_24h.min,1).toFixed(U.m?1:0)+'–'+U.t(s.sound_24h.max,1).toFixed(U.m?1:0)+U.tu()+soundNote:soundNote)+
 Object.entries(s.latest.points||{}).map(([k,v])=>tile(k,U.t(v,1).toFixed(U.m?1:0)+U.tu())).join('')+'</div>';
h+=p1+'<p class="iss">Estimated from two infrared channels where the sky is clear; gray is cloud. Pixels along the coast mix land and water, so open water is the most reliable. '+
 (s.gauge?'NOAA gauges at Bridgeport and New Haven read '+U.t(s.gauge.f,1)+U.tu()+'. ':'')+(s.pairs&&s.typical_error_f!=null?'Calibrated on '+s.pairs+' comparisons with those gauges in the last 30 days; the typical daily difference is '+U.dt(s.typical_error_f)+U.tu()+'. ':'')+'Expect single readings to be within about '+(U.m?'1.7°C':'3°F')+'.</p>';
h+='<h2>Radar near Stratford</h2>';
const lt=d.latest;h+='<div class="g">'+tile('Right now',lt&&lt.max25!=null?Math.round(lt.max25)+' dBZ':'Dry',lt&&lt.max25!=null?'strongest echo within 25 km':'no echo within 25 km')+
 tile('Last 24 hours',d.wet_frames_24h?Math.round(d.max_dbz_24h)+' dBZ':'Dry',d.wet_frames_24h?d.wet_frames_24h+' of '+d.frames_24h+' radar frames showed rain':(d.frames_24h||0)+' radar frames, no rain')+'</div>'+p2;
h+='<h2>Cloud cover over Stratford</h2>';
if(c.scans){h+='<div class="g">'+tile('Now',c.latest.cloud+'%',ago(c.latest.t))+tile('Average',c.mean_cloud+'%',c.days.length+' day(s) so far')+
 tile('Agrees with airport',c.agreement.pct==null?'–':c.agreement.pct+'%',c.agreement.n+' comparisons')+'</div>'+
 '<div class="iss">By day</div>'+bars(c.days.slice(-14).map(x=>[x.date.slice(5),x.cloud]))+'<div class="iss" style="margin-top:8px">By hour of day (Eastern)</div>'+bars(c.by_hour.map(x=>[x.hour+':00',x.cloud]))}
else h+='<p class="iss">Still collecting.</p>';
h+='<h2>How good is the forecast?</h2>';
if(f.buckets&&f.buckets.length){if(f.headline)h+='<p class="big">Temperature forecasts for the next 24 hours have been off by <b>'+U.dt(f.headline.temp_mae_f)+U.tu()+'</b> on average ('+f.headline.n+' checks this week).</p>';
 h+=tbl(['Looking ahead','Checks','Temp error '+U.tu(),'Wind error '+U.su()],f.buckets.map(b=>[b.label,b.n,U.dt(b.temp_mae),U.w(b.wind_mae)]))+
 '<p class="iss">Each point forecast from the National Weather Service is saved when issued and compared with the Bridgeport airport report for the time it was meant for.</p>'}
else h+='<p class="iss">Still collecting.</p>';
$('#inst').innerHTML=cards(h);$('#insm').textContent='Worked out from this station’s own data. Updated '+ago(r.updated)+'.'}
let wdone=0,CH=[],CT=null,cinit=false;
function wblock(title,note,rows){return '<h2>'+esc(title)+'</h2>'+(note?'<div class="iss">'+esc(note)+'</div>':'')+rows.map(r=>(r[1]===undefined?'<div class="p hl">'+esc(r[0]):'<div class="p"><b>'+esc(r[0])+'</b> '+esc(r[1]))+'</div>').join('')}
async function weather(){if(wdone&&Date.now()-wdone<120000){return}wdone=Date.now();
let r;try{r=await(await fetch(B+'api/weather')).json()}catch(e){$('#wxm').textContent='Weather data is not available right now.';return}
if(r.error){$('#wxm').textContent='Weather data is not available right now.';return}
const al=r.alerts||[];const top='<div class="al'+(al.length?(al.some(a=>a.level==='W')?' war':' bad'):'')+'">'+(al.length?ALERT:OK)+'<div>'+(al.length?al.length+' alert'+(al.length>1?'s':'')+' for Stratford<ul>'+al.map(a=>'<li><b>'+esc(a.name)+'</b>'+(a.ends?' until '+fmt(a.ends):'')+'</li>').join('')+'</ul>':'No alerts for Fairfield County or the western Sound')+'</div></div>';
const n=r.now;let hero='',h='';if(n){const fact=(k,v)=>'<div><dt>'+k+'</dt><dd>'+esc(v)+'</dd></div>',kt=v=>Math.round(v*(U.m?1.852:1.150779)),
pt=['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
let pic='';try{const f=(await(await fetch(B+'api/northeast')).json()).frames;if(f.length){const l=f[f.length-1];pic='<button id="hp" aria-label="Open the Northeast satellite view"><img alt="" src="'+B+'img/northeast/'+l[1]+'"><span>Satellite, '+fmt(l[0])+'</span></button>'}}catch(e){}
hero='<div class="card hero"><div class="ht"><h2>'+esc(r.place)+'</h2><div class="now">'+(n.temp_f!=null?'<b>'+U.t(n.temp_f)+'&deg;</b>':'')+'<span>'+esc(n.wx.length?n.wx[0]:(n.sky.length?n.sky[n.sky.length-1].cover:''))+'</span></div><dl>'+
(n.wind_kt!=null?fact('Wind',n.wind_kt===0?'Calm':(typeof n.wind_dir==='number'?pt[Math.round(n.wind_dir/22.5)%16]+' ':'')+kt(n.wind_kt)+' '+U.su()+(n.gust_kt?', gusts '+kt(n.gust_kt):'')):'')+
(n.dew_f!=null?fact('Dew point',U.t(n.dew_f)+U.tu()):'')+(n.pressure_inhg?fact('Pressure',U.m?(n.pressure_inhg*33.8639).toFixed(1)+' hPa':n.pressure_inhg.toFixed(2)+' inHg'):'')+
(n.vis_mi!=null?fact('Visibility',U.m?Math.round(n.vis_mi*1.609344)+' km':n.vis_mi+' mi'):'')+'</dl><div class="iss">Bridgeport airport, '+fmt(n.t)+'</div></div>'+pic+'</div>'}
let left='';
if(r.forecast)left+=wblock(r.forecast.name+' forecast',r.forecast.issued,r.forecast.periods.slice(0,6).map(x=>x.map(U.txt)));
if(r.marine)h+=wblock('Long Island Sound (west of New Haven)',r.marine.issued,(r.marine.headlines||[]).map(x=>[U.txt(x)]).concat(r.marine.periods.slice(0,5).map(x=>x.map(U.txt))));
if(r.taf)h+='<h2>Airport forecast (TAF) for Bridgeport</h2><div class="iss">'+fmt(r.taf.t)+'</div><pre>'+esc(r.taf.text)+'</pre>';
const sp=r.space;if(sp&&(sp.alert||sp.sunspot!=null)){const rows=[];if(sp.alert)rows.push([sp.alert.text+',',fmt(sp.alert.t)+(sp.alert.aurora?'. '+sp.alert.aurora:'')]);
if(sp.sunspot!=null)rows.push(['Sunspot number',sp.sunspot+' · 10.7 cm flux '+sp.flux]);h+=wblock('Space weather','Aurora is only likely in Connecticut at a K-index of 7 or more.',rows)}
$('#wxt').innerHTML=top+hero+'<div class="cols"><div>'+cards(left)+'</div><div>'+cards(h)+'</div></div>';
if($('#hp'))$('#hp').onclick=()=>{$('#v').value='northeast';load();tab(0)};$('#wxm').textContent='Current conditions and forecasts from the National Weather Service, as received over the satellite.';
if(!cinit){cinit=true;try{const c=await(await fetch(B+'api/charts')).json();
$('#cs').innerHTML=c.groups.map(g=>'<optgroup label="'+esc(g.group)+'">'+g.items.map(i=>'<option value="'+esc(i.code)+'">'+esc(i.label)+'</option>').join('')+'</optgroup>').join('');
const rad=[...$('#cs').options].find(o=>o.value=='RADNTHES');if(rad)$('#cs').value='RADNTHES';chart()}catch(e){}}}
function stopC(){clearInterval(CT);CT=null;$('#cp').textContent='Play'}
function cshow(i){const f=CH[i];if(!f)return;$('#ci').src=B+'chart/'+encodeURIComponent(f.name);$('#csl').value=i;
const m=Math.round((Date.now()/1000-f.t)/60);$('#cm').textContent=fmt(f.t)+' ('+(m<90?m+' min':Math.round(m/60)+' h')+' old)'+(CH.length>1?' \u00b7 frame '+(i+1)+' of '+CH.length:'')+'. Issued time; the feed repeats older maps.'}
async function chart(){stopC();const r=await(await fetch(B+'api/chart?code='+encodeURIComponent($('#cs').value)+'&n=12')).json();CH=r.frames||[];
$('#ci').style.display=CH.length?'':'none';$('#csl').style.display=CH.length>1?'':'none';$('#cp').style.display=CH.length>1?'':'none';
if(!CH.length){$('#cm').textContent='Nothing received yet.';return}$('#csl').max=CH.length-1;CH.forEach(f=>{const i=new Image();i.src=B+'chart/'+encodeURIComponent(f.name)});
cshow(CH.length-1);if(CH.length>1){$('#cp').textContent='Pause';let i=CH.length-1;CT=setInterval(()=>{i=(i+1)%CH.length;cshow(i)},700)}}
$('#cs').onchange=chart;$('#csl').oninput=e=>{stopC();cshow(+e.target.value)};
$('#cp').onclick=()=>{if(CT)return stopC();let i=+$('#csl').value;CT=setInterval(()=>{i=(i+1)%CH.length;cshow(i)},700);$('#cp').textContent='Pause'};
const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function stale(){try{const r=await(await fetch(B+'api/status')).json();const m=Math.round((r.now-r.last)/60);const b=$('#stale');
if(!r.last){b.style.display='';b.textContent='No images have arrived yet.';return}
if(m>=120){b.style.display='';b.textContent='The newest picture is '+(m>=1440?Math.round(m/1440)+' day(s)':Math.round(m/60)+' hours')+' old. The receiver may be offline, so these may not be current.'}
else b.style.display='none';$('#lu').textContent=' Newest picture: '+(m<2?'just now':m<90?m+' min ago':Math.round(m/60)+' hours ago')+'.'}catch(e){}}
stale();setInterval(stale,300000);
let go=0;
async function gal(reset){if(reset){go=0;$('#grid').innerHTML=''}
const r=await(await fetch(B+'api/gallery?view='+$('#gv').value+'&offset='+go)).json();
for(const [t,v,n] of r.items){const d=document.createElement('div');
d.innerHTML='<img loading="lazy" src="'+B+'thumb/'+v+'/'+n+'"><span><b>'+fmt(t)+'</b><br>'+V[v]+'</span>';
d.onclick=()=>big(B+'img/'+v+'/'+n);$('#grid').appendChild(d)}
go+=r.items.length;$('#more').style.display=go<r.total?'':'none';
$('#gm').textContent=r.total?'':'No images yet.'}
$('#gv').onchange=()=>gal(true);$('#more').onclick=()=>gal(false);$('#lbc').onclick=()=>{$('#lb').style.display='none';$('#lbi').src=''};
document.onkeydown=e=>{if(e.key==='Escape')$('#lbc').click();
if($('#views').style.display!=='none'&&$('#lb').style.display==='none'&&(e.key==='ArrowLeft'||e.key==='ArrowRight')&&F.length){stop();show(Math.min(F.length-1,Math.max(0,+$('#s').value+(e.key==='ArrowRight'?1:-1))))}
if(e.key===' '&&$('#views').style.display!=='none'&&e.target===document.body){e.preventDefault();$('#play').click()}};
load();</script></body></html>"""


class Handler(BaseHTTPRequestHandler):
    server_version = "goes-share"

    def log_message(self, *a):
        pass

    def reply(self, code, body=b"", ctype="text/plain", extra=None):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def wx_data(self):
        """Weather tab data, cached for two minutes so many viewers cost one scan."""
        hit = _wx_cache.get("w")
        if hit and time.time() - hit[0] < 120:
            return hit[1]
        d = _wx[0].summary()
        d = {k: d[k] for k in ("place", "now", "taf", "forecast", "marine", "space")} | {"alerts": d["alerts"]}
        _wx_cache["w"] = (time.time(), d)
        return d

    def do_GET(self):
        try:
            path, _, query = self.path.partition("?")
            q = parse_qs(query)
            m = re.fullmatch(r"/s/([A-Za-z0-9_-]{20,64})/(.*)", path)
            lk = link_for(m.group(1)) if m else None
            if not lk:
                return self.reply(404, b"not found")
            rest, base = m.group(2), f"/s/{m.group(1)}/"
            if rest == "manifest.webmanifest":
                man = {"name": "GOES-19 Satellite", "short_name": "GOES", "start_url": base, "scope": base,
                       "display": "standalone", "background_color": "#0b1220", "theme_color": "#0b1220",
                       "icons": [{"src": base + "icon.png", "sizes": "512x512", "type": "image/png"}]}
                return self.reply(200, json.dumps(man).encode(), "application/manifest+json")
            if rest == "icon.png" and _icon and _icon.exists():
                return self.reply(200, _icon.read_bytes(), "image/png", {"Cache-Control": "max-age=86400"})
            if rest == "api/status":
                last = max([fr[-1][0] for v in VIEWS for fr in [frames(v)] if fr] or [0])
                return self.reply(200, json.dumps({"last": round(last), "now": round(time.time())}).encode(),
                                  "application/json", {"Cache-Control": "no-cache"})
            if rest == "api/forecast":
                data = _forecast_fn() if _forecast_fn else []
                return self.reply(200, json.dumps({"offices": data}).encode(), "application/json",
                                  {"Cache-Control": "max-age=120"})
            if rest == "api/insights":
                return self.reply(200, json.dumps(insights_public()).encode(), "application/json", {"Cache-Control": "max-age=120"})
            if rest == "api/weather" and _wx:
                return self.reply(200, json.dumps(self.wx_data()).encode(), "application/json", {"Cache-Control": "max-age=60"})
            if rest == "api/charts" and _wx:
                return self.reply(200, json.dumps({"groups": _wx[1].charts()}).encode(), "application/json",
                                  {"Cache-Control": "max-age=60"})
            if rest == "api/chart" and _wx:
                try:
                    fr = _wx[1].chart_frames(q.get("code", [""])[0], int(q.get("n", ["12"])[0]))
                except ValueError:
                    return self.reply(404, b"not found")
                return self.reply(200, json.dumps({"frames": fr}).encode(), "application/json", {"Cache-Control": "max-age=60"})
            m = re.fullmatch(r"chart/([A-Za-z0-9_.-]+\.(GIF|PNG|JPG))", rest)
            if m and _wx:
                p = _wx[1].chart_file(m.group(1))
                if p:
                    ctype = {"GIF": "image/gif", "PNG": "image/png", "JPG": "image/jpeg"}[m.group(2)]
                    return self.reply(200, p.read_bytes(), ctype, {"Cache-Control": "max-age=3600"})
                return self.reply(404, b"not found")
            if rest == "":
                count_visit(lk["id"])
                opts = "".join(f'<option value="{k}">{v}</option>' for k, v in VIEWS.items())
                page = PAGE.replace("%OPTS%", opts).replace("%BASE%", base).replace("%VJSON%", json.dumps(VIEWS)).replace("%HOW%", HOW).encode()
                return self.reply(200, page, "text/html; charset=utf-8", {"Cache-Control": "no-cache"})
            m = re.fullmatch(r"api/([a-z0-9_]+)", rest)
            if m and m.group(1) in VIEWS:
                cut = time.time() - HOURS * 3600
                fr = [[round(t), p.name] for t, p in frames(m.group(1)) if t >= cut]
                if m.group(1).startswith("meso"):
                    fr = fr[-MESO_MAX:]
                return self.reply(200, json.dumps({"frames": fr}).encode(), "application/json",
                                  {"Cache-Control": "max-age=30"})
            if rest == "api/gallery":
                view = q.get("view", [""])[0]
                off = max(int(q.get("offset", ["0"])[0]), 0)
                allf = [(t, v, p.name) for v in ([view] if view in VIEWS else VIEWS) for t, p in frames(v)]
                allf.sort(reverse=True)
                return self.reply(200, json.dumps({"total": len(allf), "items": [[round(t), v, n] for t, v, n in allf[off:off + 48]]}).encode(),
                                  "application/json", {"Cache-Control": "max-age=30"})
            m = re.fullmatch(r"(img|thumb)/([a-z0-9_]+)/([A-Za-z0-9_.-]+\.jpg)", rest)
            if m and m.group(2) in VIEWS:
                for _t, p in frames(m.group(2)):
                    if p.name == m.group(3):
                        extra = {"Cache-Control": "max-age=86400, immutable"}
                        if "dl=1" in query:
                            extra["Content-Disposition"] = f'attachment; filename="{p.name}"'
                        src = thumb(p) if m.group(1) == "thumb" else p
                        return self.reply(200, src.read_bytes(), "image/jpeg", extra)
            m = re.fullmatch(r"gif/([a-z0-9_]+)\.gif", rest)
            if m and m.group(1) in VIEWS:
                try:
                    p = _gif_fn(m.group(1), HOURS)
                except ValueError as e:
                    return self.reply(404, str(e).encode())
                return self.reply(200, Path(p).read_bytes(), "image/gif",
                                  {"Content-Disposition": f'attachment; filename="goes19-{m.group(1)}.gif"'})
            self.reply(404, b"not found")
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as e:
            print("share error:", e, flush=True)
            try:
                self.reply(500, b"error")
            except OSError:
                pass


INSIGHTS_FILE = Path.home() / "goes" / "insights.json"


def insights_public():
    """The parts of insights.json that are fine to show on the share page (nothing about the receiver itself)."""
    try:
        d = json.loads(INSIGHTS_FILE.read_text())
    except (OSError, ValueError):
        return {}
    keep = {"sst": ("latest", "sound_24h", "pairs", "typical_error_f", "gauge"),
            "radar": ("latest", "frames_24h", "wet_frames_24h", "max_dbz_24h"),
            "clouds": ("scans", "latest", "days", "by_hour", "agreement", "mean_cloud"),
            "forecast": ("headline", "buckets")}
    out = {"updated": d.get("updated")}
    for sec, keys in keep.items():
        if isinstance(d.get(sec), dict):
            out[sec] = {k: d[sec][k] for k in keys if k in d[sec]}
    return out


def start(frames_fn, gif_fn, forecast_fn=None, icon=None, wx=None):
    global _frames_fn, _gif_fn, _forecast_fn, _icon, _wx
    _frames_fn, _gif_fn, _forecast_fn, _icon, _wx = frames_fn, gif_fn, forecast_fn, icon, wx
    links()
    _load_visits()
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    print(f"share page on 127.0.0.1:{PORT}", flush=True)
