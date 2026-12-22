"""Run: python3 tests/test_pfm.py. Parses a saved PFM block that leaves its first hour, already past, blank (Oct 2026)."""
import pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import local

fx = pathlib.Path(__file__).with_name("pfm_short_row.txt")
local._text = lambda name: fx.read_text()
local._newest = lambda *a, **k: [{"name": "x", "t": 0}]
local._products = lambda: type("P", (), {"ugc_zones": staticmethod(lambda b: ["CTZ009"])})()
pf = local.point_forecast(keep_past=True)
assert pf and pf["points"], "no points"
p3 = [p for p in pf["points"] if p["step_h"] == 3]
assert len(p3) == 22, len(p3)
assert p3[0]["temp"] is None and p3[0]["wind_mph"] is None, p3[0]              # 5 AM column is blank
assert p3[1]["temp"] == 43 and p3[1]["wind_mph"] == 6 and p3[1]["wind_dir"] == "NE", p3[1]
assert p3[21]["temp"] == 55 and p3[21]["wind_mph"] == 10, p3[21]
assert p3[5]["qpf_in"] == 0 and p3[5]["gust_mph"] is None, p3[5]
p6 = [p for p in pf["points"] if p["step_h"] == 6]
assert [p["wind_dir"] for p in p6[:4]] == [None, "NW", None, "NW"], [p["wind_dir"] for p in p6[:4]]

# characters lost in reception (real lines, Oct-Nov 2026): hours or temperatures run together, the rest of the line one column left
hdr = "EDT 3hrly     05 08 11 14 17 20 23 02 05 08 11 14 17 20 23 02 05 08 11 14 17 20"
row = ["Temp          39 40 57 62 61 53 4946 43 43 59 66 65 57 54 50 47 46 55 58 57 47"]
want = "39 40 57 62 61 53 49 46 43 43 59 66 65 57 54 50 47 46 55 58 57 47".split()
assert local._row_tokens(row, "Temp", 22, hdr) == want, local._row_tokens(row, "Temp", 22, hdr)
whole = fx.read_text()
good = [(p["t"], p["temp"], p["wind_mph"], p["pop"]) for p in pf["points"]]
hour_lines = [ln for ln in whole.splitlines() if "hrly" in ln and ln[:1] == "E"]
for ln in hour_lines:
    cut = ln.rstrip()
    k = cut.rindex(" ")                                      # the last two hours lose the space between them
    local._text = lambda name: whole.replace(ln, cut[:k] + cut[k + 1:])
    got = [(p["t"], p["temp"], p["wind_mph"], p["pop"]) for p in local.point_forecast(keep_past=True)["points"]]
    assert got == good, [x for x in zip(got, good) if x[0] != x[1]][:3]
# rain chances of the 6-hourly section, whose days are set further apart
hdr6 = "EST 6hrly     01 07 13 19   01 07 13 19   01 07 13 19   01 07 13 19"
assert local._slots_by_header("                  0     5      20    40      40    30      80    40", hdr6, 16) == dict(zip(range(1, 16, 2), "0 5 20 40 40 30 80 40".split()))
print("ok")
