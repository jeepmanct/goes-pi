const $ = s => document.querySelector(s);
const api = async (path, body) => {
  const r = await fetch(path, body === undefined ? {} :
    {method: 'POST', body: JSON.stringify(body), headers: {'Content-Type': 'application/json'}});
  return r.json();
};

// ---- icons (24 px line set) and chart readout
const ICON = {
  weather: '<circle cx="8" cy="8" r="3"/><path d="M8 2v1M2 8h1M3.8 3.8l.7.7M12.2 3.8l-.7.7"/><path d="M9 20h8a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7.2 13.6 3.3 3.3 0 0 0 9 20z"/>',
  forecast: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 11h7M9 15h7M9 7h3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18"/>',
  insights: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  charts: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15"/>',
  gallery: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/>',
  storm: '<path d="M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7a2.5 2.5 0 1 1-2.5 2.5"/>',
  skywarn: '<path d="M13 2 5 14h6l-1 8 9-13h-6z"/>',
  aim: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
  signal: '<path d="M2 12h4l3-8 5 16 3-8h5"/>',
  pi: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  control: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  notify: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 7 9-7"/>',
  images: '<path d="M3 6h6l2 2h10v11H3z"/>',
  more: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  alert: '<path d="M12 3 2 20h20zM12 10v4M12 17v.1"/>',
  ok: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
};
const icon = k => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
const tip = document.createElement('div'); tip.id = 'tip';
const tipX = document.createElement('div'); tipX.id = 'tip-x';
document.body.append(tip, tipX);
const tipHide = () => { tip.style.display = tipX.style.display = 'none'; };
// Remember how a canvas was drawn: redraw it on resize or a light/dark switch, and read values off it on hover or touch.
// info: {x0, x1, top, bottom, t0, t1, series: [{label, color, pts: [[t, v]]}]}
function chartReady(cv, redraw, info) {
  cv._redraw = redraw; cv._info = info;
  if (cv._hooked) return;
  cv._hooked = true;
  cv.addEventListener('pointermove', e => {
    const c = cv._info; if (!c) return tipHide();
    const r = cv.getBoundingClientRect(), want = c.t0 + (e.clientX - r.left - c.x0) / (c.x1 - c.x0) * (c.t1 - c.t0);
    let best = null;
    const near = s => s.pts.reduce((a, p) => p[1] != null && (!a || Math.abs(p[0] - want) < Math.abs(a[0] - want)) ? p : a, null);
    const hits = c.series.map(s => [s, near(s)]).filter(h => h[1]);
    hits.forEach(h => { if (!best || Math.abs(h[1][0] - want) < Math.abs(best - want)) best = h[1][0]; });
    if (best == null) return tipHide();
    tip.replaceChildren(Object.assign(document.createElement('div'), {textContent:
      new Date(best * 1000).toLocaleString([], {weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'})}));
    hits.filter(h => h[1][0] === best).forEach(([s, p]) => {
      const d = document.createElement('div'), k = document.createElement('i'), b = document.createElement('b');
      k.style.background = `var(${s.color})`; b.textContent = +(+p[1]).toFixed(2); d.append(k, (s.label ? s.label + ' ' : ''), b); tip.append(d);
    });
    const px = r.left + c.x0 + (best - c.t0) / (c.t1 - c.t0) * (c.x1 - c.x0);
    tip.style.display = tipX.style.display = 'block';
    tipX.style.cssText += `;left:${px}px;top:${r.top + c.top}px;height:${c.bottom - c.top}px`;
    tip.style.left = Math.max(6, Math.min(px + 12, innerWidth - tip.offsetWidth - 6)) + 'px';
    tip.style.top = Math.max(6, r.top - tip.offsetHeight + c.top - 4) + 'px';
  });
  ['pointerleave', 'pointerup', 'pointercancel'].forEach(n => cv.addEventListener(n, tipHide));
}
addEventListener('scroll', tipHide, {passive: true});
let redrawTimer = null;
const redrawCharts = () => { tipHide(); clearTimeout(redrawTimer); redrawTimer = setTimeout(() =>
  document.querySelectorAll('canvas').forEach(c => { if (c._redraw && c.offsetParent) c._redraw(); }), 150); };
addEventListener('resize', redrawCharts);
matchMedia('(prefers-color-scheme: light)').addEventListener('change', redrawCharts);

// ---- units (US / metric), remembered per browser
const Units = (() => {
  let metric = false;
  try { metric = localStorage.units === 'metric'; } catch {}
  const r0 = v => Math.round(v);
  const u = {
    get metric() { return metric; },
    set(m) { metric = m; try { localStorage.units = m ? 'metric' : 'us'; } catch {} },
    tu: () => metric ? '°C' : '°F', su: () => metric ? 'km/h' : 'mph', pu: () => metric ? 'hPa' : 'inHg', du: () => metric ? 'km' : 'mi',
    t: f => f == null ? f : metric ? Math.round((f - 32) * 50 / 9) / 10 : f,       // temperature, F in
    dt: f => f == null ? f : metric ? Math.round(f * 50 / 9) / 10 : f,             // temperature difference
    wmph: v => v == null ? v : metric ? r0(v * 1.609344) : v,
    wkt: v => v == null ? v : metric ? r0(v * 1.852) : r0(v * 1.150779),
    p: v => v == null ? v : metric ? Math.round(v * 33.8639 * 10) / 10 : v,
    d: v => v == null ? v : metric ? Math.round(v * 1.609344) : v,
    // convert units inside NWS free text
    text(s) {
      if (!metric || !s) return s;
      const F = x => Math.round((x - 32) * 5 / 9);
      return String(s)
        .replace(/(-?\d+)\s*°\s*F\b/g, (m, a) => F(+a) + '°C')
        .replace(/\b(\d+) to (\d+) mph/g, (m, a, b) => r0(a * 1.609344) + ' to ' + r0(b * 1.609344) + ' km/h')
        .replace(/\b(\d+) mph/g, (m, a) => r0(a * 1.609344) + ' km/h')
        .replace(/\b(\d+) kt\b/g, (m, a) => r0(a * 1.852) + ' km/h')
        .replace(/(dew point )(-?\d+)°/g, (m, a, b) => a + F(+b) + '°')
        .replace(/\b(\d+) mi\b/g, (m, a) => r0(a * 1.609344) + ' km')
        .replace(/\b(?:(to|into) |in |near |around )(?:the )?(?:(lower|mid|upper) )?(\d)0s\b/gi, (m, t, w, d) => (t ? t + ' ' : '') + 'around ' + F(+d * 10 + ({lower: 2, mid: 5, upper: 8}[(w || '').toLowerCase()] ?? 5)) + '°C')
        .replace(/\b(high|low|highs|lows)( near| around| of)? (-?\d+)\b(?!\s*°)/gi, (m, a, b, c) => a + (b || '') + ' ' + F(+c) + '°C')
        .replace(/\b(\d+) to (\d+) inch(?:es)?\b/g, (m, a, b) => (a * 2.54).toFixed(0) + ' to ' + (b * 2.54).toFixed(0) + ' cm')
        .replace(/\b(\d+(?:\.\d+)?) (?:inch|inches)\b/g, (m, a) => (a * 2.54).toFixed(0) + ' cm')
        .replace(/\b(\d+) ft\b/g, (m, a) => (a * 0.3048).toFixed(1) + ' m')
        .replace(/(\d+(?:\.\d+)?) inHg/g, (m, a) => (a * 33.8639).toFixed(1) + ' hPa');
    },
  };
  return u;
})();
function unitsRefresh() {
  const b = $('#units-btn'); if (b) b.textContent = Units.metric ? '°C · km/h' : '°F · mph';
  const active = document.querySelector('section.active'); if (active) show(active.id);
  if (typeof loadWeather === 'function' && !active) loadWeather();
}
{
  const b = document.createElement('button'); b.id = 'units-btn'; 
  b.title = 'Switch between US and metric units';
  b.onclick = () => { Units.set(!Units.metric); unitsRefresh(); };
  document.querySelector('header').append(b); b.textContent = Units.metric ? '°C · km/h' : '°F · mph';
}

// ---- tabs
// Wide screens list everything in the sidebar. Phones get the first four in the bottom bar and the rest in the More sheet.
const TABS = [['weather','Weather'],['globe','Views'],['forecast','Forecast'],['insights','Insights'],['storm','Storm'],['charts','Charts'],['gallery','Gallery']];
const BAR = 4;
const MORE = [['skywarn','Skywarn'],['-','Dish'],['aim','Aim'],['signal','Signal'],['control','Receiver'],['-','System'],['pi','Pi'],['notify','Notifications'],['mail','Mail'],['images','Files']];
const moreBtn = document.createElement('button');
const menu = document.createElement('div'); menu.className = 'menu'; menu.id = 'more-menu';
const closeMenu = () => { menu.classList.remove('open'); moreBtn.setAttribute('aria-expanded', 'false'); };
function navItem(id, name, box, cls) {
  if (id === '-') { const h = document.createElement('div'); h.className = 'menu-h'; h.textContent = name; box.append(h); return; }
  const b = document.createElement('button');
  b.innerHTML = icon(id) + '<span></span>'; b.lastChild.textContent = name; b.dataset.tab = id;
  if (cls) b.className = cls;
  b.onclick = () => { closeMenu(); show(id); scrollTo(0, 0); };
  box.append(b);
}
TABS.forEach(([id, name], i) => navItem(id, name, $('#tabs'), i < BAR ? '' : 'sec'));
MORE.forEach(([id, name]) => navItem(id, name, $('#tabs'), 'sec'));
moreBtn.innerHTML = icon('more') + '<span>More</span>'; moreBtn.id = 'more-btn'; moreBtn.setAttribute('aria-expanded', 'false');
$('#tabs').append(moreBtn);
[...TABS.slice(BAR), ...MORE].forEach(([id, name]) => navItem(id, name, menu));
document.body.append(menu);
moreBtn.onclick = e => {
  e.stopPropagation();
  moreBtn.setAttribute('aria-expanded', String(menu.classList.toggle('open')));
};
document.addEventListener('click', closeMenu);
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  closeMenu();
  if ($('#lightbox').style.display === 'flex') $('#lb-close').click();
});
function show(id) {
  document.querySelectorAll('section').forEach(s => s.classList.toggle('active', s.id === id));
  tipHide();
  document.querySelectorAll('nav button[data-tab], .menu button').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === id);
    if (b.dataset.tab === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  const inMore = [...TABS.slice(BAR), ...MORE].find(([k]) => k === id);
  moreBtn.classList.toggle('active', !!inMore);
  moreBtn.lastChild.textContent = inMore ? (id === 'notify' ? 'Notify' : inMore[1]) : 'More';
  try { localStorage.tab = id; } catch {}
  if (id === 'control') loadConfig();
  if (id === 'images') loadDir(curPath);
  if (id === 'gallery') loadGallery(true);
  if (id === 'globe') loadGlobe();
  if (id === 'mail') { loadMail(); loadShare(); }
  if (id === 'forecast') loadForecast();
  if (id === 'weather') loadWeather();
  if (id === 'storm') loadStorm();
  if (id === 'skywarn') loadSkywarn();
  if (id === 'notify') { loadNotify(); loadMail(); }
  if (id === 'aim') renderSky();
  if (id === 'charts') loadCharts();
  if (id === 'signal') loadSignal();
  if (id === 'pi') loadPi();
  if (id === 'insights') loadInsights();
}
let startTab = 'weather';     // always open on Weather; the tab you leave on is no longer restored

// ---- status
let status = {};
const fmtBytes = n => n > 1e9 ? (n/1e9).toFixed(1)+' GB' : n > 1e6 ? (n/1e6).toFixed(1)+' MB' : (n/1e3).toFixed(0)+' KB';
async function pollStatus() {
  try {
    status = await api('/api/status');
    for (const [n, el] of [['goesrecv','#p-recv'],['goesproc','#p-proc']]) {
      const s = status[n];
      $(el).textContent = n + (s.running ? '' : ' off');
      $(el).title = n + (s.running ? ' is running' + (s.external ? ' (started outside the panel)' : '') : ' is stopped');
      $(el).classList.toggle('on', s.running);
      const up = s.uptime == null ? '' : s.uptime >= 3600 ? ` · up ${Math.floor(s.uptime/3600)} h ${Math.floor(s.uptime%3600/60)} min`
        : s.uptime >= 60 ? ` · up ${Math.floor(s.uptime/60)} min` : ` · up ${Math.round(s.uptime)} s`;
      const st = $('#st-' + n);
      st.textContent = s.running ? `● Running${s.external ? ' (started outside the panel)' : ''}${up}` : '○ Stopped';
      st.className = 'pstate ' + (s.running ? 'on' : 'off');
      document.querySelector(`[data-act="${n}/start"]`).disabled = s.running;
      document.querySelector(`[data-act="${n}/stop"]`).disabled = !s.running;
      document.querySelector(`[data-act="${n}/restart"]`).disabled = !s.running;
    }
    if (status.panel) {
      const sec = Math.max(0, Date.now() / 1000 - status.panel.started), st = new Date(status.panel.started * 1000);
      $('#panel-up').textContent = 'Panel started ' + st.toLocaleString([], {weekday: 'short', hour: 'numeric', minute: '2-digit'}) + ' · up ' +
        (sec >= 86400 ? Math.floor(sec / 86400) + ' d ' + Math.floor(sec % 86400 / 3600) + ' h' : sec >= 3600 ? Math.floor(sec / 3600) + ' h ' + Math.floor(sec % 3600 / 60) + ' min' : sec >= 60 ? Math.floor(sec / 60) + ' min' : Math.round(sec) + ' s');
    }
    const run = status.goesrecv.running;
    const t = $('#aim-toggle');
    t.textContent = run ? 'Stop goesrecv' : 'Start goesrecv';
    t.className = 'b ' + (run ? 'stop' : 'go');
  } catch (e) {}
}
document.addEventListener('click', async e => {
  const a = e.target.dataset.act;
  if (!a) return;
  e.target.disabled = true;
  const r = await api('/api/' + a, {});
  $('#ctl-msg').textContent = `${a}: ${r.result || r.error}`;
  await pollStatus();
});
$('#webui-restart').onclick = async e => {
  if (!confirm('Restart the panel? The receiver stops for about a minute and then starts again by itself.')) return;
  const btn = e.target, msg = $('#ctl-msg');
  btn.disabled = true; msg.textContent = 'Restarting the panel…';
  const r = await api('/api/webui/restart', {});
  if (r.error) { msg.textContent = r.error; btn.disabled = false; return; }
  let sawDown = false;
  for (let i = 0; i < 60; i++) {                       // wait up to 2 minutes for it to go down and come back
    await new Promise(res => setTimeout(res, 2000));
    try {
      const x = await fetch('/api/status', {cache: 'no-store'});
      if (x.ok && sawDown) { location.reload(); return; }
      if (!x.ok) sawDown = true;
    } catch { sawDown = true; }
    msg.textContent = sawDown ? 'Waiting for the panel to come back…' : 'Restarting the panel…';
  }
  msg.textContent = 'The panel has not come back yet. Reload this page in a minute.'; btn.disabled = false;
};
$('#aim-toggle').onclick = async () => {
  const run = status.goesrecv && status.goesrecv.running;
  $('#aim-toggle').disabled = true;
  const r = await api('/api/goesrecv/' + (run ? 'stop' : 'start'), {});
  $('#aim-msg').textContent = r.result || r.error;
  $('#aim-toggle').disabled = false;
  pollStatus();
};

// ---- aim
const METRICS = [
  ['ok','Packets OK /s',''], ['drops','Dropped /s',''], ['vit','Viterbi err (avg)','lower = better'],
  ['rs','Reed-Solomon (sum)','0 = clean'], ['freq','Freq offset Hz','near 0 when locked'],
  ['omega','Clock omega','steady ≈ locked'], ['gain','AGC gain','auto, not the tuner setting']
];
$('#metrics').innerHTML = METRICS.map(([k,l,s]) =>
  `<div class="metric"><div class="l">${l}</div><div class="v" id="m-${k}">–</div><div class="s" id="ms-${k}">${s}</div></div>`).join('');
let hist = [], lastT = 0, best = {vit: null, ok: 0};
async function pollStats() {
  try {
    const r = await api('/api/stats?since=' + lastT);
    for (const p of r.points) { hist.push(p); lastT = Math.max(lastT, p.t); }
    hist = hist.slice(-120);
    render();
  } catch (e) {}
}
const f = (v, d=0) => v == null ? '–' : v.toFixed(d);
function render() {
  const last = hist[hist.length - 1];
  const age = last ? Date.now()/1000 - last.t : null;
  const live = last && age < 6 && status.goesrecv && status.goesrecv.running;
  const b = $('#banner');
  if (!live) {
    b.className = 'banner'; b.innerHTML = 'No data<small>Start goesrecv to begin</small>';
  } else if (last.ok > 0 && !last.drops) {
    b.className = 'banner good'; b.innerHTML = `DECODING<small>${f(last.ok)} packets/s, no drops</small>`;
  } else if (last.ok > 0) {
    b.className = 'banner warn'; b.innerHTML = `WEAK / INTERMITTENT<small>${f(last.ok)} ok, ${f(last.drops)} dropped per s – keep adjusting</small>`;
  } else {
    b.className = 'banner bad'; b.innerHTML = `NO PACKETS<small>Not decoding yet – keep sweeping the dish</small>`;
  }
  if (!last) return;
  for (const [k] of METRICS) $('#m-'+k).textContent = f(last[k], k === 'omega' ? 3 : k === 'gain' ? 0 : 0);
  if (live) {
    if (last.ok > 0 && (best.vit == null || last.vit < best.vit)) best.vit = last.vit;
    best.ok = Math.max(best.ok, last.ok);
    $('#ms-vit').textContent = best.vit == null ? 'lower = better' : `best this run: ${f(best.vit)}`;
    $('#ms-ok').textContent = `best this run: ${f(best.ok)}`;
    tone(last);
    clicks(last);
  } else tone(null);
  chart('#c-vit', [{d: hist.map(h => h.vit), c: 'var(--s2)'}]);
  chart('#c-pkt', [{d: hist.map(h => h.ok), c: 'var(--good)'}, {d: hist.map(h => h.drops), c: 'var(--bad)'}]);
  chart('#c-freq', [{d: hist.map(h => h.freq), c: 'var(--s1)'}], true);
}
function chart(sel, series, zero) {
  const cv = $(sel), dpr = devicePixelRatio || 1;
  const w = cv.clientWidth, h = cv.clientHeight;
  cv.width = w * dpr; cv.height = h * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const css = getComputedStyle(document.documentElement);
  const all = series.flatMap(s => s.d).filter(v => v != null);
  if (!all.length) return;
  let lo = Math.min(...all, zero ? 0 : Infinity), hi = Math.max(...all, zero ? 0 : -Infinity);
  if (!zero) lo = Math.min(lo, 0);
  if (hi === lo) hi = lo + 1;
  const y = v => h - 14 - (v - lo) / (hi - lo) * (h - 24);
  g.strokeStyle = css.getPropertyValue('--line'); g.fillStyle = css.getPropertyValue('--muted'); g.font = '11px system-ui, sans-serif';
  g.beginPath(); g.moveTo(0, y(lo)); g.lineTo(w, y(lo)); g.stroke();
  g.fillText(hi.toFixed(0), 2, 10); g.fillText(lo.toFixed(0), 2, h - 2);
  for (const s of series) {
    g.strokeStyle = css.getPropertyValue(s.c.slice(4, -1)); g.lineWidth = 2; g.beginPath();
    let started = false;
    s.d.forEach((v, i) => {
      if (v == null) { started = false; return; }
      const x = i / Math.max(119, s.d.length - 1) * w;
      started ? g.lineTo(x, y(v)) : g.moveTo(x, y(v)); started = true;
    });
    g.stroke();
  }
}

// ---- audio aiming aid: pitch rises as packets decode and viterbi errors fall
let actx, osc, gainNode, soundOn = false;
function audioCtx() {
  if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
  actx.resume();
  return actx;
}
$('#sound').onclick = () => {
  soundOn = !soundOn;
  $('#sound').textContent = soundOn ? 'Sound on' : 'Sound off'; $('#sound').setAttribute('aria-pressed', soundOn);
  if (soundOn && !osc) {
    audioCtx();
    osc = actx.createOscillator(); gainNode = actx.createGain(); gainNode.gain.value = 0;
    osc.connect(gainNode).connect(actx.destination); osc.start();
  }
  if (actx) actx.resume();
  if (!soundOn && gainNode) gainNode.gain.value = 0;
};
// Geiger clicks: one tick per decoded packet, spread randomly over the second; drops are lower thumps
let clicksOn = false, clickBuf = null, lastClickT = 0;
function showClicks() { $('#clicks').textContent = clicksOn ? 'Clicks on' : 'Clicks off'; $('#clicks').setAttribute('aria-pressed', clicksOn); }
showClicks();
$('#clicks').onclick = () => {
  clicksOn = !clicksOn;
  showClicks();
  if (clicksOn) audioCtx();
};
function clickBuffer() {
  if (clickBuf) return clickBuf;
  const n = Math.floor(actx.sampleRate * 0.004);
  clickBuf = actx.createBuffer(1, n, actx.sampleRate);
  const d = clickBuf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n / 5));
  return clickBuf;
}
function clicks(p) {
  if (!clicksOn || !actx || !p || p.t <= lastClickT) return;
  lastClickT = p.t;
  const buf = clickBuffer(), t0 = actx.currentTime + 0.05;
  const burst = (n, rate, vol) => {
    for (let i = 0; i < Math.min(Math.round(n), 150); i++) {
      const src = actx.createBufferSource(), g = actx.createGain();
      src.buffer = buf; src.playbackRate.value = rate; g.gain.value = vol;
      src.connect(g).connect(actx.destination);
      src.start(t0 + Math.random());
    }
  };
  burst(p.ok || 0, 1, 0.5);
  burst(p.drops || 0, 0.25, 0.9);
}
function tone(p) {
  if (!soundOn || !osc) return;
  if (!p) { gainNode.gain.value = 0; return; }
  const vits = hist.map(h => h.vit).filter(v => v != null);
  const lo = Math.min(...vits), hi = Math.max(...vits);
  const q = hi > lo ? 1 - (p.vit - lo) / (hi - lo) : 0.5;      // 0 worst .. 1 best (relative)
  const base = p.ok > 0 ? 500 : 200;                            // decoding = higher register
  osc.frequency.value = base + q * 600;
  gainNode.gain.value = 0.15;
}

$('#gain-up').onclick = () => bump(+1); $('#gain-dn').onclick = () => bump(-1);
async function showTunerGain() {
  const c = await api('/api/config');
  const g = c.fields && c.fields.gain;
  $('#gain-val').textContent = g == null ? '–' : String(g);
}
showTunerGain();
async function bump(d) {
  const cur = Number($('#gain-val').textContent);
  if (isNaN(cur)) return;
  $('#aim-msg').textContent = 'Applying gain…';
  const r = await api('/api/config/fields', {fields: {gain: cur + d}, restart: true});
  $('#aim-msg').textContent = r.result || r.error;
  showTunerGain();
  hist = []; lastT = Date.now() / 1000; best = {vit: null, ok: 0};
}

// ---- config
async function loadConfig() {
  const c = await api('/api/config');
  for (const [k, v] of Object.entries(c.fields)) { const el = $('#f-' + k); if (el && v != null) el.value = String(v); }
  $('#raw-goesrecv').value = c.goesrecv; $('#raw-goesproc').value = c.goesproc;
}
async function saveFields(restart) {
  const fields = {};
  for (const k of ['source','frequency','sample_rate','gain','device_index','bias_tee']) fields[k] = $('#f-' + k).value;
  const r = await api('/api/config/fields', {fields, restart});
  $('#cfg-msg').textContent = r.result || r.error;
  loadConfig();
}
$('#save-fields').onclick = () => saveFields(false);
$('#save-restart').onclick = () => saveFields(true);
document.querySelectorAll('[data-raw]').forEach(b => b.onclick = async () => {
  const w = b.dataset.raw;
  const r = await api('/api/config/raw', {which: w, text: $('#raw-' + w).value});
  $('#cfg-msg').textContent = r.result || r.error;
  alert(r.result || r.error);
});
$('#sdrtest').onclick = async () => {
  const out = $('#sdr-out'); out.style.display = 'block'; out.textContent = 'Checking…';
  const r = await api('/api/sdrtest', {});
  out.textContent = (r.usb.length ? r.usb.join('\n') : 'No RTL-SDR or Airspy found on USB.') +
    (r.rtl_test ? '\n\n' + r.rtl_test : '');
};

// ---- views (regional crops + time-lapse)
let globeFrames = [], globeTimer = null, globeLoadId = 0;
const gUrl = x => '/file/' + x.path.split('/').map(encodeURIComponent).join('/');
const fUrl = x => '/thumb/' + x.path.split('/').map(encodeURIComponent).join('/') + '?w=720';   // light frame for playback
function showGlobe(i) {
  const x = globeFrames[i]; if (!x) return;
  $('#globe-slider').value = i;
  $('#globe-img').src = fUrl(x);
  updateCmp();
  const d = new Date(x.t * 1000);
  $('#globe-time').textContent = d.toLocaleDateString([], {month: 'short', day: 'numeric'}) + ' ' +
    d.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
}
// ---- compare two views of the same time with a slider
let cmpOn = false, cmpFrames = [], cmpLoadId = 0;
const CMP_PAIR = {northeast: 'ct_northeast', eastus: 'wv_eastus', gulf: 'ct_gulf', namer: 'wv_namer', globe: 'wv_globe', stratford: 'ct_stratford', ct_stratford: 'stratford', fog_stratford: 'stratford', nyc: 'northeast',
  samer: 'globe', ct_northeast: 'northeast', ct_eastus: 'eastus', ct_gulf: 'gulf', ct_namer: 'namer', ct_globe: 'globe',
  wv_eastus: 'eastus', wv_namer: 'namer', wv_globe: 'globe', wv_gulf: 'gulf', fog_northeast: 'northeast', fog_eastus: 'eastus',
  fog_nyc: 'nyc', fog_namer: 'namer', fog_gulf: 'gulf', fog_samer: 'samer', storm: 'northeast', sst_stratford: 'stratford', sst_eastus: 'eastus', rad_stratford: 'ct_stratford', rad_northeast: 'ct_northeast'};
function cmpSplit() {
  const v = +$('#cmp-pos').value;
  $('#cmp-img').style.clipPath = `inset(0 0 0 ${v}%)`;
  const l = $('#cmp-line'); l.style.left = `calc(${v}% - 1px)`;
}
function updateCmp() {
  if (!cmpOn) return;
  const x = globeFrames[+$('#globe-slider').value], im = $('#cmp-img');
  if (!x || !cmpFrames.length) { im.style.display = 'none'; $('#cmp-line').style.display = 'none'; return; }
  let best = cmpFrames[0];
  cmpFrames.forEach(f => { if (Math.abs(f.t - x.t) < Math.abs(best.t - x.t)) best = f; });
  const near = Math.abs(best.t - x.t) <= 3600;      // only pair frames from about the same time
  im.style.display = near ? '' : 'none'; $('#cmp-line').style.display = near ? '' : 'none';
  if (near) im.src = fUrl(best);
  $('#globe-msg').textContent = near ? 'Left: ' + $('#globe-region').selectedOptions[0].textContent + '. Right: ' + $('#cmp-region').selectedOptions[0].textContent + '. Drag the slider to compare.'
    : 'No frame from the other view near this time.';
  cmpSplit();
}
async function loadCmp() {
  const id = ++cmpLoadId;
  const d = await api('/api/gallery?region=' + $('#cmp-region').value + '&limit=200');
  if (id !== cmpLoadId) return;
  cmpFrames = d.items || []; updateCmp();
}
$('#globe-cmp').onclick = () => {
  cmpOn = !cmpOn;
  $('#cmp-row').style.display = cmpOn ? '' : 'none'; $('#globe-wrap').classList.toggle('cmp', cmpOn);
  $('#globe-cmp').classList.toggle('ghost', !cmpOn);
  if (cmpOn) {
    const sel = $('#cmp-region');
    if (!sel.options.length) [...$('#globe-region').options].forEach(o => sel.append(new Option(o.textContent, o.value)));
    sel.value = CMP_PAIR[$('#globe-region').value] || 'globe';
    loadCmp();
  } else { $('#cmp-img').style.display = 'none'; $('#cmp-line').style.display = 'none'; loadGlobe(); }
};
$('#cmp-region').onchange = loadCmp;
$('#cmp-pos').oninput = cmpSplit;
function stopGlobe() { clearInterval(globeTimer); globeTimer = null; $('#globe-play').textContent = 'Play'; }
async function loadGlobe() {
  stopGlobe();
  const id = ++globeLoadId;
  const d = await api('/api/gallery?region=' + $('#globe-region').value + '&limit=200');
  if (id !== globeLoadId) return;
  const hrs = +$('#globe-range').value, cut = hrs ? Date.now() / 1000 - hrs * 3600 : 0;
  globeFrames = d.items.filter(x => x.t >= cut).reverse();   // oldest -> newest
  $('#globe-slider').max = Math.max(globeFrames.length - 1, 0);
  $('#globe-msg').textContent = globeFrames.length
    ? `${globeFrames.length} frame${globeFrames.length > 1 ? 's' : ''}. Tap the picture to zoom or save it.`
    : ($('#globe-region').value.startsWith('fog_')
        ? 'No fog images yet. They are only made when part of the region is in darkness and the infrared channels have arrived.'
        : 'No images for this view and time range yet. New ones are built every few minutes as full-disk scans arrive.');
  $('#globe-img').style.display = globeFrames.length ? '' : 'none';
  if (globeFrames.length) showGlobe(globeFrames.length - 1);
}
$('#globe-region').onchange = () => { if ($('#globe-region').value.startsWith('meso')) $('#globe-range').value = '1'; else if ($('#globe-range').value === '1') $('#globe-range').value = '24'; loadGlobe(); if (cmpOn) { $('#cmp-region').value = CMP_PAIR[$('#globe-region').value] || 'globe'; loadCmp(); } };
$('#globe-range').onchange = loadGlobe;
$('#globe-slider').oninput = e => { stopGlobe(); showGlobe(+e.target.value); };
$('#globe-img').onclick = () => { const x = globeFrames[+$('#globe-slider').value]; if (x) lightbox(gUrl(x)); };
$('#globe-play').onclick = async () => {
  if (globeTimer) return stopGlobe();
  if (globeFrames.length < 2) return;
  const id = globeLoadId, btn = $('#globe-play');
  btn.disabled = true;
  let n = 0;                                    // fetch every frame first so playback is smooth
  await Promise.all(globeFrames.map(x => new Promise(res => {
    const im = new Image();
    im.onload = im.onerror = () => { $('#globe-msg').textContent = `Loading ${++n} / ${globeFrames.length}…`; res(); };
    im.src = fUrl(x);
  })));
  btn.disabled = false;
  if (id !== globeLoadId) return;
  $('#globe-msg').textContent = `${globeFrames.length} frames. Tap the picture to zoom or save it.`;
  btn.textContent = 'Pause';
  let i = +$('#globe-slider').value >= globeFrames.length - 1 ? 0 : +$('#globe-slider').value;
  showGlobe(i);
  globeTimer = setInterval(() => { i = (i + 1) % globeFrames.length; showGlobe(i); }, 300);
};

// ---- signal history
function hchart(sel, pts, key, color, fixedLo) {
  const cv = $(sel), dpr = devicePixelRatio || 1;
  const w = cv.clientWidth, h = cv.clientHeight;
  cv.width = w * dpr; cv.height = h * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const css = getComputedStyle(document.documentElement);
  const vals = pts.map(p => p[key]).filter(v => v != null);
  g.font = '11px system-ui, sans-serif';
  if (!vals.length) { cv._info = null; g.fillStyle = css.getPropertyValue('--muted'); g.fillText('No data for this period yet', 8, 20); return; }
  let lo = fixedLo ?? Math.min(...vals), hi = Math.max(...vals);
  if (hi === lo) hi = lo + 1;
  const t0 = pts[0].t, t1 = Math.max(pts[pts.length - 1].t, t0 + 1), gap = Math.max((t1 - t0) / pts.length * 4, 300);
  const x = t => 34 + (t - t0) / (t1 - t0) * (w - 40), y = v => h - 16 - (v - lo) / (hi - lo) * (h - 28);
  g.strokeStyle = css.getPropertyValue('--line'); g.fillStyle = css.getPropertyValue('--muted');
  g.beginPath(); g.moveTo(34, y(lo)); g.lineTo(w, y(lo)); g.stroke();
  g.fillText(hi.toFixed(hi < 10 ? 1 : 0), 2, 12); g.fillText(lo.toFixed(lo < 10 && lo % 1 ? 1 : 0), 2, h - 4);
  const fmt = t => { const d = new Date(t * 1000); return (t1 - t0 > 86400 * 1.5 ? d.toLocaleDateString([], {month: 'short', day: 'numeric'}) + ' ' : '') + d.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}); };
  g.fillText(fmt(t0), 34, h - 3); const lt = fmt(t1); g.fillText(lt, w - g.measureText(lt).width - 2, h - 3);
  chartReady(cv, () => hchart(sel, pts, key, color, fixedLo), {x0: 34, x1: w - 6, top: 12, bottom: h - 16, t0, t1, series: [{label: '', color, pts: pts.map(p => [p.t, p[key]])}]});
  g.strokeStyle = css.getPropertyValue(color); g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath();
  let prev = null;
  for (const p of pts) {
    if (p[key] == null) { prev = null; continue; }
    (prev != null && p.t - prev < gap) ? g.lineTo(x(p.t), y(p[key])) : g.moveTo(x(p.t), y(p[key]));
    prev = p.t;
  }
  g.stroke();
}
async function loadOutages() {
  const r = await api('/api/outages'), box = $('#outage-list'); box.innerHTML = '';
  if (r.error) { box.textContent = r.error; return; }
  if (!r.outages.length) { const p = document.createElement('p'); p.className = 'msg'; p.textContent = 'No outages recorded.'; box.append(p); return; }
  r.outages.forEach(o => {
    const d = document.createElement('div'); d.className = 'mrow'; d.style.display = 'block';
    const h = document.createElement('div'); h.style.fontWeight = '600';
    const a = new Date(o.start * 1000);
    h.textContent = a.toLocaleString([], {weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}) + ' · ' + (o.minutes >= 90 ? (o.minutes / 60).toFixed(1) + ' h' : o.minutes + ' min');
    const w = document.createElement('div'); w.className = 'msg'; w.style.margin = '2px 0 0'; w.textContent = o.why;
    d.append(h, w); box.append(d);
  });
}
async function loadSignal() {
  loadOutages(); loadSweep();
  const d = await api('/api/history?hours=' + $('#sig-range').value);
  hchart('#h-vit', d.points, 'vit', '--s2'); hchart('#h-ok', d.points, 'ok', '--s3', 0); hchart('#h-gain', d.points, 'gain', '--s1');
  const st = d.state || {};
  $('#sig-state').textContent = ({locked: '● Locked', lost: '● No signal', stopped: '○ goesrecv stopped'})[st.signal] || '';
  const sy = (status || {}).system;
  if (sy) {
    const used = sy.disk_total - sy.disk_free, f = used / sy.disk_total;
    $('#disk-fill').style.width = (f * 100).toFixed(0) + '%';
    $('#disk-fill').style.background = f > 0.9 ? 'var(--bad)' : f > 0.75 ? 'var(--warn)' : 'var(--accent)';
    $('#disk-txt').textContent = `${fmtBytes(used)} used of ${fmtBytes(sy.disk_total)} (${fmtBytes(sy.disk_free)} free)`;
  }
  const bits = [];
  if (st.last_restart) bits.push(`Last watchdog restart: ${st.last_restart.name}, ${new Date(st.last_restart.t * 1000).toLocaleString()} (${st.last_restart.why})`);
  if (st.last_alert) bits.push(`Last alert email: ${st.last_alert.subject}, ${new Date(st.last_alert.t * 1000).toLocaleString()}`);
  $('#alert-msg').textContent = bits.join(' · ');
}
$('#sig-range').onchange = loadSignal;
let sweepTimer = null;
async function loadSweep() {
  const r = await api('/api/gainsweep'), running = r.state === 'running';
  $('#sweep-go').style.display = running ? 'none' : ''; $('#sweep-stop').style.display = running ? '' : 'none';
  const out = $('#sweep-out'); out.textContent = '';
  const mm = s => Math.max(0, Math.ceil(s / 60));
  if (running) {
    const left = (r.plan.length - r.step - 1) * (r.settle + r.dwell) + Math.max(0, r.phase_end - Date.now() / 1000);
    $('#sweep-msg').textContent = `Step ${r.step + 1} of ${r.plan.length}: gain ${r.gain}, ${r.phase === 'settling' ? 'settling' : 'measuring'}. About ${mm(left)} min left.`;
  } else $('#sweep-msg').textContent = r.state === 'idle' ? '' : (r.message || '');
  if (r.results && r.results.length) {
    const t = document.createElement('table'); t.style.cssText = 'width:100%;border-collapse:collapse;font-size:14px;margin-top:10px';
    t.innerHTML = '<tr><th>Gain</th><th>Viterbi errors</th><th>Packets/s</th><th>Locked</th><th>RS errors</th></tr>' +
      r.results.map(x => `<tr><td>${x.gain}</td><td>${x.vit ?? 'no lock'}</td><td>${x.ok}</td><td>${Math.round(x.locked * 100)}%</td><td>${x.rs}</td></tr>`).join('');
    out.append(t);
  }
  if (r.recommend) {
    const p = document.createElement('p'); p.className = 'msg'; p.textContent = r.recommend.text; out.append(p);
    if (r.recommend.gain != null && r.state === 'done' && r.recommend.gain !== r.original) {
      const b = document.createElement('button'); b.className = 'b go'; b.textContent = `Apply gain ${r.recommend.gain}`;
      b.onclick = async () => { b.disabled = true; const a = await api('/api/gainsweep/apply', {gain: r.recommend.gain}); $('#sweep-msg').textContent = a.result || a.error; };
      out.append(b);
    }
  }
  clearTimeout(sweepTimer);
  if (running) sweepTimer = setTimeout(() => { if ($('#signal').offsetParent !== null) loadSweep(); }, 5000);
}
$('#sweep-go').onclick = async () => {
  if (!confirm('Run the gain sweep? It takes about 20 minutes, and goesrecv restarts at each step.')) return;
  const a = await api('/api/gainsweep/start', {}); $('#sweep-msg').textContent = a.result || a.error; loadSweep();
};
$('#sweep-stop').onclick = async () => { const a = await api('/api/gainsweep/abort', {}); $('#sweep-msg').textContent = a.result || a.error; loadSweep(); };
async function alertTest(kind, btn) {
  btn.disabled = true; $('#alert-msg').textContent = 'Working…';
  const r = await api('/api/alerts/test', {kind});
  $('#alert-msg').textContent = r.result || r.error;
  btn.disabled = false;
}
$('#alert-test-sig').onclick = e => alertTest('signal', e.target);
$('#alert-test-wx').onclick = e => alertTest('weather', e.target);

// ---- Pi stats
const piBar = (pct, color) => { const o = document.createElement('div'); o.style.cssText = 'height:12px;border-radius:6px;background:var(--line);overflow:hidden;flex:1';
  const i = document.createElement('div'); i.style.cssText = `height:100%;width:${Math.min(100, Math.max(0, pct)).toFixed(0)}%;background:${color}`; o.append(i); return o; };
const piColor = (v, warn, bad) => v >= bad ? 'var(--bad)' : v >= warn ? 'var(--warn)' : 'var(--accent)';
function piRow(label, pct, text, color, labelW) {
  const r = document.createElement('div'); r.style.cssText = 'display:flex;align-items:center;gap:10px;margin:6px 0;font-size:14px';
  const l = document.createElement('span'); l.style.cssText = `min-width:${labelW || 72}px;color:var(--muted)`; l.textContent = label;
  const t = document.createElement('span'); t.style.cssText = 'min-width:120px;text-align:right;font-variant-numeric:tabular-nums'; t.textContent = text;
  r.append(l, piBar(pct, color), t); return r;
}
function piTile(label, value, sub, color) {
  const d = document.createElement('div'); d.className = 'metric';
  d.innerHTML = '<div class="l"></div><div class="v"></div><div class="s"></div>';
  d.children[0].textContent = label; d.children[1].textContent = value; d.children[2].textContent = sub || '';
  if (color) d.children[1].style.color = color;
  return d;
}
const fmtRate = b => b > 1e6 ? (b / 1e6).toFixed(1) + ' MB/s' : (b / 1e3).toFixed(1) + ' KB/s';
const fmtUp = s => { const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return (d ? d + 'd ' : '') + h + 'h ' + m + 'm'; };
function piRender(live) {
  if (!live || !live.t) { $('#pi-tiles').textContent = 'Collecting the first sample… try again in a few seconds.'; return; }
  const m = live.mem, memPct = 100 * m.used / m.total, th = live.throttle;
  const bad = th && th.now.length;
  const tiles = $('#pi-tiles'); tiles.replaceChildren(
    piTile('CPU', live.cpu.toFixed(0) + '%', live.freq_mhz ? Math.round(live.freq_mhz) + ' MHz' : '', piColor(live.cpu, 70, 90).replace('var(--accent)', '')),
    piTile('Memory', memPct.toFixed(0) + '%', fmtBytes(m.used) + ' of ' + fmtBytes(m.total), piColor(memPct, 75, 90).replace('var(--accent)', '')),
    piTile('Temperature', live.temp == null ? '–' : live.temp.toFixed(0) + ' °C', live.temp == null ? '' : (live.temp * 9 / 5 + 32).toFixed(0) + ' °F', live.temp == null ? '' : piColor(live.temp, 65, 78).replace('var(--accent)', '')),
    piTile('Load', live.load[0].toFixed(2), `5m ${live.load[1].toFixed(2)} · 15m ${live.load[2].toFixed(2)}`),
    piTile('Uptime', fmtUp(live.uptime), live.procs + ' processes'),
    piTile('Updates', live.updates ? (live.updates.count ? live.updates.count + ' waiting' : 'Up to date') : '–',
      live.updates ? (live.updates.security ? live.updates.security + ' security. ' : '') + (live.updates.lists_age_h > 168 ? 'Package list is ' + Math.round(live.updates.lists_age_h / 24) + ' days old' : 'Per the last package list') : 'not available',
      live.updates && live.updates.security ? 'var(--warn)' : ''),
    piTile('Data drive', live.disk_outlook ? '+' + fmtBytes(live.disk_outlook.per_day) + ' / day' : 'Measuring…',
      live.disk_outlook ? fmtBytes(live.disk_outlook.used) + ' used' + (live.disk_outlook.days_to_cap ? ', about ' + Math.round(live.disk_outlook.days_to_cap) + ' days to the 900 GB cleanup limit' : '') : 'needs a day of samples'),
    piTile('SD card writes', live.sd_written == null ? '–' : fmtBytes(live.sd_written), live.sd_written == null || !live.uptime ? 'since boot' : 'since boot, about ' + fmtBytes(live.sd_written / live.uptime * 86400) + ' a day'),
    piTile('Power / throttle', th ? (bad ? 'Problem' : 'OK') : '–', th ? (bad ? th.now.join(', ') : th.past.length ? 'Earlier: ' + th.past.join(', ') : 'No issues since boot') : 'not available', bad ? 'var(--bad)' : th && !th.past.length ? 'var(--good)' : ''));
  $('#pi-cores').replaceChildren(...live.cores.map((c, i) => piRow('Core ' + i, c, c.toFixed(0) + '%', piColor(c, 70, 90))));
  const cache = Math.min(m.cached, m.total - m.used);
  $('#pi-mem').replaceChildren(
    piRow('RAM used', memPct, `${fmtBytes(m.used)} / ${fmtBytes(m.total)}`, piColor(memPct, 75, 90)),
    piRow('File cache', 100 * cache / m.total, fmtBytes(cache), 'var(--muted)'),
    piRow('Swap', m.swap_total ? 100 * m.swap_used / m.swap_total : 0, m.swap_total ? `${fmtBytes(m.swap_used)} / ${fmtBytes(m.swap_total)}` : 'none', piColor(m.swap_total ? 100 * m.swap_used / m.swap_total : 0, 25, 60)));
  $('#pi-disks').replaceChildren(...live.disks.map(d => piRow(d.mount, 100 * d.used / d.total,
    `${fmtBytes(d.used)} / ${fmtBytes(d.total)}`, piColor(100 * d.used / d.total, 75, 90), 110)));
  $('#pi-net').replaceChildren(...Object.entries(live.net).filter(([n, v]) => live.ips[n] || v.rx_total || v.tx_total).map(([n, v]) => {
    const r = document.createElement('div'); r.style.cssText = 'margin:6px 0;font-size:14px';
    r.textContent = `${n}${live.ips[n] ? ' (' + live.ips[n] + ')' : ''}: ↓ ${fmtRate(v.rx)}  ↑ ${fmtRate(v.tx)}  · total ↓ ${fmtBytes(v.rx_total)} ↑ ${fmtBytes(v.tx_total)}`;
    return r; }));
  const tb = document.createElement('table'); tb.style.cssText = 'width:100%;border-collapse:collapse;font-size:14px';
  tb.innerHTML = '<tr style="color:var(--muted);text-align:left"><th>Process</th><th>PID</th><th style="text-align:right">CPU</th><th style="text-align:right">Memory</th></tr>';
  tb.querySelectorAll('th').forEach(h => h.style.padding = '7px 0 7px 10px');
  for (const p of live.top) { const tr = tb.insertRow(); [p.name, p.pid, p.cpu.toFixed(1) + '%', fmtBytes(p.rss)].forEach((v, i) => { const c = tr.insertCell(); c.textContent = v; c.style.padding = '7px 0 7px 10px'; if (i > 1) c.style.textAlign = 'right'; }); }
  $('#pi-top').replaceChildren(tb);
}
function piSpecs(sp) {
  const rows = [['Model', sp.model], ['SoC', sp.soc], ['Board revision', sp.revision], ['CPU', `${sp.cpu} × ${sp.cores} (${sp.arch})`],
    ['CPU speed', sp.cpu_min_mhz ? `${sp.cpu_min_mhz} – ${sp.cpu_max_mhz} MHz` : ''], ['RAM', fmtBytes(sp.ram)], ['Swap', sp.swap ? fmtBytes(sp.swap) : 'none'],
    ['OS', sp.os], ['Kernel', sp.kernel], ['Firmware', sp.firmware], ['Boot disk', sp.root_device], ['Hostname', sp.hostname], ['Python', sp.python]];
  $('#pi-specs').replaceChildren(...rows.filter(r => r[1]).map(([k, v]) => { const tr = document.createElement('tr');
    const a = document.createElement('td'), b = document.createElement('td'); a.textContent = k; b.textContent = v;
    a.style.cssText = 'color:var(--muted);padding:7px 12px 7px 0;white-space:nowrap'; tr.append(a, b); return tr; }));
}
let piSpecsDone = false, piStorageAt = 0;
async function piLive() {
  try { const d = await api('/api/pi'); piRender(d.live); if (!piSpecsDone && d.specs) { piSpecs(d.specs); piSpecsDone = true; } } catch {}
}
async function piHistory() {
  try {
    const d = await api('/api/pi/history?hours=' + $('#pi-range').value);
    hchart('#ph-cpu', d.points, 'cpu', '--s1', 0); hchart('#ph-mem', d.points, 'mem', '--s3', 0); hchart('#ph-temp', d.points, 'temp', '--s2');
    hchart('#ph-net', d.points.map(p => ({t: p.t, kb: p.rx == null ? null : (p.rx + p.tx) / 1000})), 'kb', '--s1', 0);
    $('#pi-hist-note').textContent = d.points.length ? '' : 'History starts after the first full minute';
  } catch {}
}
async function piData() {
  if (Date.now() - piStorageAt < 600000) return;
  piStorageAt = Date.now(); $('#pi-data').textContent = 'Satellite data: measuring…';
  try { const d = await api('/api/storage'); $('#pi-data').textContent = 'Satellite data (~/goes/data): ' + fmtBytes(d.bytes); } catch { $('#pi-data').textContent = ''; }
}
function loadPi() { piLive(); piHistory(); piData(); }
$('#pi-range').onchange = piHistory;
setInterval(() => { if ($('#pi').classList.contains('active') && !document.hidden) piLive(); }, 3000);
setInterval(() => { if ($('#pi').classList.contains('active') && !document.hidden) piHistory(); }, 60000);

// ---- time-lapse video (mp4, seekable) and GIF
$('#globe-vid').onclick = async e => {
  const b = e.target, hrs = +$('#globe-range').value || 72, view = $('#globe-region').value;
  b.disabled = true; $('#globe-msg').textContent = 'Building the video (about 10 seconds)…';
  const u = `/mp4/${view}-${hrs}h.mp4`;
  try {
    const r = await fetch(u, {headers: {Range: 'bytes=0-0'}});
    if (!r.ok && r.status !== 206) { $('#globe-msg').textContent = (await r.json().catch(() => ({}))).error || 'Could not build the video.'; }
    else { lightbox(u); $('#lb-mail').style.display = 'none'; $('#globe-msg').textContent = ''; }
  } catch { $('#globe-msg').textContent = 'Could not build the video.'; }
  b.disabled = false;
};
// ---- time-lapse GIF
$('#globe-gif').onclick = async e => {
  const b = e.target, hrs = +$('#globe-range').value || 72, view = $('#globe-region').value;
  b.disabled = true; $('#globe-msg').textContent = 'Building the animated GIF (can take up to a minute)…';
  const u = `/gif/${view}-${hrs}h.gif`;
  try {
    const r = await fetch(u);
    if (!r.ok) { $('#globe-msg').textContent = (await r.json().catch(() => ({}))).error || 'Could not build the GIF.'; }
    else { await r.blob(); lightbox(u); $('#lb-mail').style.display = 'none'; $('#globe-msg').textContent = ''; }
  } catch { $('#globe-msg').textContent = 'Could not build the GIF.'; }
  b.disabled = false;
};

// ---- gallery
let galOff = 0;
const GAL_N = 60;
async function loadGallery(reset) {
  if (reset) { galOff = 0; $('#gal').innerHTML = ''; }
  const reg = $('#gal-region').value;
  const d = await api(`/api/gallery?offset=${galOff}&limit=${GAL_N}&region=${encodeURIComponent(reg)}`);
  d.items.forEach(x => {
    if (reset && !reg && ![...$('#gal-region').options].some(o => o.value === x.region)) {
      $('#gal-region').add(new Option(x.region, x.region));
    }
    const dt = new Date(x.t * 1000);
    const u = '/file/' + x.path.split('/').map(encodeURIComponent).join('/');
    const el = document.createElement('div'); el.className = 'g';
    el.title = dt.toISOString().replace('T', ' ').slice(0, 19) + ' UTC\n' + x.name;
    el.innerHTML = `<img loading="lazy" src="/thumb/${u.slice(6)}"><div class="cap"><b>${dt.toLocaleDateString([], {month: 'short', day: 'numeric'})} ${dt.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}</b><span>${x.region}${x.chan ? " · ch " + x.chan : ""}</span></div>`;
    el.onclick = () => lightbox(u);
    $('#gal').append(el);
  });
  galOff += d.items.length;
  $('#gal-count').textContent = d.total ? `${galOff} of ${d.total} images` : 'No images yet';
  $('#gal-more').style.display = galOff < d.total ? '' : 'none';
}
$('#gal-more').onclick = () => loadGallery(false);
$('#gal-region').onchange = () => loadGallery(true);

// ---- images
let curPath = '';
async function loadDir(p) {
  curPath = p;
  const d = await api('/api/files?path=' + encodeURIComponent(p));
  const parts = p ? p.split('/') : [];
  $('#crumbs').innerHTML = '<a data-p="">data</a>' + parts.map((s, i) =>
    ` / <a data-p="${parts.slice(0, i + 1).join('/')}">${s}</a>`).join('');
  $('#crumbs').querySelectorAll('a').forEach(a => a.onclick = () => loadDir(a.dataset.p));
  $('#dirs').innerHTML = '';
  d.dirs.forEach(x => {
    const el = document.createElement('div'); el.className = 'dir';
    el.innerHTML = `<span>${icon('images')}${x.name}</span><span class="m">${new Date(x.mtime*1000).toLocaleString()}</span>`;
    el.onclick = () => loadDir(x.path); $('#dirs').append(el);
  });
  $('#files').innerHTML = '';
  d.files.slice(0, 200).forEach(x => {
    const el = document.createElement('div'); el.className = 'file';
    const u = '/file/' + x.path.split('/').map(encodeURIComponent).join('/');
    el.innerHTML = (x.image ? `<img loading="lazy" src="/thumb/${u.slice(6)}">` : '') +
      `<div>${x.name}<div class="m">${fmtBytes(x.size)} · ${new Date(x.mtime*1000).toLocaleTimeString()}</div></div>`;
    el.onclick = () => x.image ? lightbox(u) : textViewer(u);
    $('#files').append(el);
  });
  if (d.files.length > 200) $('#files').insertAdjacentHTML('beforeend', `<p class="msg">Showing 200 of ${d.files.length}.</p>`);
  $('#zip').href = '/zip?path=' + encodeURIComponent(p);
  api('/api/storage').then(s => $('#storage').textContent = 'Total stored: ' + fmtBytes(s.bytes));
}
let lbUrl = '';
function lightbox(u) {
  lbUrl = u;
  const vid = u.endsWith('.mp4');
  $('#lb-vid').pause(); $('#lb-vid').style.display = vid ? '' : 'none';
  if (vid) { $('#lb-vid').src = u; $('#lb-vid').play().catch(() => {}); }
  $('#lb-txt').style.display = 'none'; $('#lb-wrap').style.display = ''; $('#lb-hint').style.display = '';
  $('#lb-form').style.display = 'none'; $('#lb-mail').style.display = ''; $('#lb-save').style.display = '';
  $('#lb-img').classList.remove('zoom'); $('#lb-img').src = vid ? '' : u;
  if (vid) { $('#lb-wrap').style.display = 'none'; $('#lb-hint').style.display = 'none'; }
  $('#lightbox').style.display = 'flex';
}
async function textViewer(u) {
  lbUrl = u;
  $('#lb-form').style.display = 'none'; $('#lb-mail').style.display = 'none';
  $('#lb-wrap').style.display = 'none'; $('#lb-hint').style.display = 'none';
  $('#lb-txt').style.display = 'block'; $('#lb-txt').textContent = 'Loading…';
  $('#lightbox').style.display = 'flex';
  try { $('#lb-txt').textContent = await (await fetch(u)).text(); }
  catch { $('#lb-txt').textContent = 'Could not load file.'; }
}
$('#lb-img').onclick = () => $('#lb-img').classList.toggle('zoom');
$('#lb-save').onclick = async () => {
  const b = $('#lb-save'); b.disabled = true;
  try {
    const blob = await (await fetch(lbUrl)).blob();
    const name = decodeURIComponent(lbUrl.split('/').pop());
    const f = new File([blob], name, {type: blob.type});
    if (navigator.canShare && navigator.canShare({files: [f]})) await navigator.share({files: [f]});
    else $('#lb-hint').textContent = 'Sharing needs HTTPS (open the ts.net address). Or touch and hold the image to save it.';
  } catch (e) { /* share sheet dismissed */ }
  b.disabled = false;
};
// picture by email, from the viewer
const lbRel = () => decodeURIComponent(lbUrl.replace(/^\/file\//, ''));
function lbMailClose() {
  $('#lb-form').style.display = 'none'; $('#lb-wrap').style.display = ''; $('#lb-hint').style.display = '';
}
$('#lb-mail').onclick = async () => {
  $('#lbm-msg').textContent = ''; $('#lbm-cap').textContent = 'Loading…';
  $('#lb-wrap').style.display = 'none'; $('#lb-hint').style.display = 'none'; $('#lb-form').style.display = 'block';
  const [d, m] = await Promise.all([api('/api/mail/describe?path=' + encodeURIComponent(lbRel())), api('/api/mail')]);
  if (d.error) { $('#lbm-cap').textContent = d.error; return; }
  $('#lbm-cap').textContent = d.label + ' · ' + d.when;
  $('#lbm-list').innerHTML = '';
  (m.recipients || []).forEach(a => {
    const l = document.createElement('label'), c = document.createElement('input');
    c.type = 'checkbox'; c.checked = true; c.value = a;
    l.append(c, a); $('#lbm-list').append(l);
  });
  $('#lbm-send').disabled = false;
};
$('#lbm-cancel').onclick = lbMailClose;
$('#lbm-send').onclick = async () => {
  const to = [...$('#lbm-list').querySelectorAll('input:checked')].map(c => c.value);
  const other = $('#lbm-other').value.trim(); if (other) to.push(other);
  if (!to.length) { $('#lbm-msg').textContent = 'Choose at least one recipient.'; return; }
  $('#lbm-send').disabled = true; $('#lbm-msg').textContent = 'Sending…';
  const r = await api('/api/mail/image', {path: lbRel(), to, note: $('#lbm-note').value});
  if (r.error) { $('#lbm-msg').textContent = r.error; $('#lbm-send').disabled = false; return; }
  $('#lbm-msg').textContent = r.result; $('#lbm-other').value = ''; $('#lbm-note').value = '';
  setTimeout(lbMailClose, 1400);
};
$('#lb-close').onclick = () => { $('#lb-vid').pause(); $('#lightbox').style.display = 'none'; };

// ---- mail
const mailNote = t => { $('#m-msg').textContent = t || ''; };
function renderMail(d) {
  $('#m-from').innerHTML = '';
  $('#m-from').append('Sends from ', Object.assign(document.createElement('b'), {textContent: d.sender}),
    d.password_ok ? '' : '  -  password file missing, nothing will send');
  $('#m-next').textContent = 'Next email: ' + d.next_send + (d.last_sent ? '  (last sent ' + d.last_sent + ')' : '  (none sent automatically yet)');
  if (document.activeElement !== $('#m-time')) $('#m-time').value = d.send_time;
  $('#m-list').innerHTML = '';
  d.recipients.forEach(addr => {
    const row = document.createElement('div'); row.className = 'mrow';
    const a = document.createElement('span'); a.className = 'addr'; a.textContent = addr + (addr === d.recipients[0] ? '  \u2605 primary' : '');
    const t = document.createElement('button'); t.className = 'b ghost'; t.textContent = 'Send test';
    t.onclick = async () => {
      t.disabled = true; mailNote('Sending test to ' + addr + '…');
      const r = await api('/api/mail/test', {to: addr});
      mailNote(r.result || r.error); t.disabled = false;
    };
    const x = document.createElement('button'); x.className = 'b stop'; x.textContent = 'Remove';
    x.disabled = d.recipients.length < 2;
    x.onclick = async () => {
      if (!confirm('Remove ' + addr + ' from the list?' + (addr === d.recipients[0] ? ' It is the primary address, so alert emails would go to the next one.' : ''))) return;
      const r = await api('/api/mail/recipients', {remove: addr});
      if (r.error) mailNote(r.error); else { renderMail(r); mailNote('Removed ' + addr); }
    };
    row.append(a, t, x); $('#m-list').append(row);
  });
  $('#m-add-btn').disabled = d.recipients.length >= d.max;
}
async function loadMail() { mailNote(''); try { renderMail(await api('/api/mail')); } catch (e) { mailNote('Could not load mail settings.'); } }
$('#m-add-btn').onclick = async () => {
  const v = $('#m-add').value.trim(); if (!v) return;
  const r = await api('/api/mail/recipients', {add: v});
  if (r.error) return mailNote(r.error);
  $('#m-add').value = ''; renderMail(r); mailNote('Added ' + v + '. Use "Send test" to check it arrives.');
};
$('#m-add').onkeydown = e => { if (e.key === 'Enter') $('#m-add-btn').click(); };
$('#m-time-save').onclick = async () => {
  const r = await api('/api/mail/time', {send_time: $('#m-time').value});
  if (r.error) return mailNote(r.error);
  renderMail(r); mailNote('Send time saved.');
};

// ---- share links, push, forecast
const shNote = t => { $('#sh-msg').textContent = t || ''; };
let shData = null;
function renderShare(d) {
  shData = d;
  $('#sh-info').textContent = d.public_url ? 'Public address: ' + d.public_url : 'No public_url in mail.conf yet - links will not work from outside.';
  $('#pt-topic').value = d.topic || '';
  $('#sh-list').innerHTML = '';
  d.links.forEach(l => {
    const url = d.public_url + l.path;
    const row = document.createElement('div'); row.className = 'mrow';
    const a = document.createElement('span'); a.className = 'addr';
    const b = document.createElement('b'); b.textContent = l.name;
    const sub = document.createElement('div'); sub.className = 'msg';
    sub.textContent = (l.email ? l.email + ' · ' : '') + l.total + ' opens, ' + l.week + ' in 7 days' +
      (l.last ? ', last ' + new Date(l.last * 1000).toLocaleString() : ', never opened');
    a.append(b, sub);
    const cp = document.createElement('button'); cp.className = 'b ghost'; cp.textContent = 'Copy link';
    cp.onclick = async () => {
      try { await navigator.clipboard.writeText(url); shNote('Copied the link for ' + l.name + '.'); }
      catch { prompt('Copy this link:', url); }
    };
    const rn = document.createElement('button'); rn.className = 'b ghost'; rn.textContent = 'New link';
    rn.onclick = async () => {
      if (!confirm('Cancel the old link for ' + l.name + ' and make a new one?')) return;
      const r = await api('/api/share/rotate', {id: l.id});
      if (r.error) shNote(r.error); else { renderShare(r); shNote('New link made for ' + l.name + '. The old one no longer works.'); }
    };
    const x = document.createElement('button'); x.className = 'b stop'; x.textContent = 'Remove';
    x.disabled = d.links.length < 2;
    x.onclick = async () => {
      if (!confirm('Remove the link for ' + l.name + '? It will stop working.')) return;
      const r = await api('/api/share/revoke', {id: l.id});
      if (r.error) shNote(r.error); else { renderShare(r); shNote('Removed.'); }
    };
    row.append(a, cp, rn, x); $('#sh-list').append(row);
  });
}
async function loadShare() { shNote(''); try { renderShare(await api('/api/share')); } catch (e) { shNote('Could not load share links.'); } }
$('#sh-add').onclick = async () => {
  const r = await api('/api/share/add', {name: $('#sh-name').value, email: $('#sh-email').value});
  if (r.error) return shNote(r.error);
  $('#sh-name').value = ''; $('#sh-email').value = ''; renderShare(r); shNote('Link added. Use "Copy link" to send it.');
};
const ptNote = t => { $('#pt-msg').textContent = t || ''; };
$('#pt-gen').onclick = () => {
  const a = new Uint8Array(8); crypto.getRandomValues(a);
  $('#pt-topic').value = 'goes-' + [...a].map(n => (n % 36).toString(36)).join('');
};
$('#pt-save').onclick = async () => {
  const r = await api('/api/push/topic', {topic: $('#pt-topic').value});
  if (r.error) return ptNote(r.error);
  renderShare(r); ptNote(r.topic ? 'Saved. Subscribe to "' + r.topic + '" in the ntfy app, then send a test.' : 'Push turned off.');
};
$('#pt-test').onclick = e => alertTest('push', e.target).then(() => { ptNote($('#alert-msg').textContent); });
async function loadForecast() {
  $('#fc-msg').textContent = 'Loading…';
  const r = await api('/api/forecast');
  const out = $('#fc-out'); out.innerHTML = '';
  $('#fc-msg').textContent = r.offices.length
    ? 'National Weather Service forecast discussions as received over the satellite. The offices come from afd_offices in mail.conf.'
    : 'No forecast discussions have arrived in the last 48 hours.';
  r.offices.forEach(o => {
    const h = document.createElement('h2'); h.textContent = o.office; out.append(h);
    const i = document.createElement('div'); i.className = 'msg';
    i.textContent = o.issued + (o.age_h > 12 ? '  ·  ' + Math.round(o.age_h) + ' h old' : ''); out.append(i);
    o.sections.forEach(s => {
      const t = document.createElement('div'); t.style.cssText = 'font-weight:600;margin-top:12px'; t.textContent = s.head; out.append(t);
      s.paras.forEach(p => { const e = document.createElement('p'); e.style.margin = '4px 0'; e.textContent = p; out.append(e); });
    });
  });
}

// ---- small multi-line time chart (forecast and history charts)
function lineChart(sel, series, o = {}) {
  const cv = $(sel), dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (!w) return;
  cv.width = w * dpr; cv.height = h * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const css = getComputedStyle(document.documentElement), col = c => css.getPropertyValue(c).trim() || c;
  const all = series.flatMap(s => s.pts.filter(p => p[1] != null));
  g.font = '11px system-ui, sans-serif'; g.fillStyle = col('--muted');
  if (!all.length) { cv._info = null; g.fillText('No data yet', 8, 20); return; }
  const t0 = Math.min(...all.map(p => p[0])), t1 = Math.max(...all.map(p => p[0]), t0 + 1);
  let lo = o.lo ?? Math.min(...all.map(p => p[1])), hi = o.hi ?? Math.max(...all.map(p => p[1]));
  if (o.lo == null) lo = Math.floor(lo - (hi - lo) * 0.08 - 0.001); if (o.hi == null) hi = Math.ceil(hi + 0.001);
  if (hi === lo) hi = lo + 1;
  const L = 36, T = 16, B = 16, x = t => L + (t - t0) / (t1 - t0) * (w - L - 6), y = v => h - B - (v - lo) / (hi - lo) * (h - B - T);
  g.strokeStyle = col('--line'); g.lineWidth = 1;
  for (let i = 0; i <= 2; i++) { const v = lo + (hi - lo) * i / 2; g.beginPath(); g.moveTo(L, y(v)); g.lineTo(w, y(v)); g.stroke();
    g.fillStyle = col('--muted'); g.fillText((o.dec ? v.toFixed(o.dec) : Math.round(v)) + '', 2, y(v) + 4); }
  const span = t1 - t0, fmt = t => { const d = new Date(t * 1000); return (span > 86400 * 1.2 ? d.toLocaleDateString([], {weekday: 'short'}) + ' ' : '') + d.toLocaleTimeString([], {hour: 'numeric'}); };
  g.fillStyle = col('--muted'); g.fillText(fmt(t0), L, h - 3); const lt = fmt(t1); g.fillText(lt, w - g.measureText(lt).width - 4, h - 3);
  const now = Date.now() / 1000;
  if (o.now && now > t0 && now < t1) { g.strokeStyle = col('--muted'); g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x(now), T); g.lineTo(x(now), h - B); g.stroke(); g.setLineDash([]); }
  chartReady(cv, () => lineChart(sel, series, o), {x0: L, x1: w - 6, top: T, bottom: h - B, t0, t1, series});
  g.lineJoin = 'round';
  let lx = L;
  series.forEach(s => {
    g.strokeStyle = col(s.color); g.fillStyle = col(s.color); g.lineWidth = 2; g.beginPath();
    let prev = null;
    s.pts.forEach(p => { if (p[1] == null) { prev = null; return; } prev == null || p[0] - prev > (o.gap || 1e9) ? g.moveTo(x(p[0]), y(p[1])) : g.lineTo(x(p[0]), y(p[1])); prev = p[0]; });
    g.stroke(); g.fillRect(lx, 6, 10, 3); g.fillStyle = col('--text'); g.fillText(s.label, lx + 14, 11); lx += g.measureText(s.label).width + 30;
  });
}
const wxHr = t => new Date(t * 1000).toLocaleTimeString([], {hour: 'numeric'});
async function loadPointForecast() {
  const r = await api('/api/pointforecast');
  if (r.error || !r.points || !r.points.length) { $('#pf-card').style.display = 'none'; return; }
  $('#pf-card').style.display = '';
  $('#pf-title').textContent = 'Forecast for ' + r.name.replace(/-/g, ', ');
  $('#pf-note').textContent = 'National Weather Service point forecast, ' + r.issued + '. Every 3 hours for the first days, then every 6.';
  const pts = r.points;
  lineChart('#pf-temp', [{label: 'Temp ' + Units.tu(), color: '--s2', pts: pts.map(p => [p.t, Units.t(p.temp)])}, {label: 'Dew point', color: '--s1', pts: pts.map(p => [p.t, Units.t(p.dew)])}], {now: true});
  lineChart('#pf-wind', [{label: 'Wind ' + Units.su(), color: '--s3', pts: pts.map(p => [p.t, Units.wmph(p.wind_mph)])}], {now: true, lo: 0});
  const tb = $('#pf-table'); tb.innerHTML = '';
  const day = new Intl.DateTimeFormat([], {weekday: 'short'});
  pts.filter(p => p.step_h === 3).slice(0, 10).forEach(p => {
    const d = document.createElement('div');
    const cell = (tag, text, cls) => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; d.append(e); };
    const wind = Units.wmph(p.wind_mph);
    cell('div', day.format(new Date(p.t * 1000)) + ' ' + wxHr(p.t));
    cell('b', p.temp == null ? '–' : Units.t(p.temp) + '°');
    cell('div', p.sky || '–');
    cell('div', wind == null ? '–' : [p.wind_dir, wind, Units.su()].filter(x => x != null && x !== '').join(' '));
    cell('div', p.pop != null ? 'Rain ' + p.pop + '%' : '', p.pop >= 30 ? 'wet' : '');
    tb.append(d);
  });
}
async function loadWeatherHistory() {
  const r = await api('/api/weather/history?hours=' + $('#wh-hours').value);
  if (r.error) return;
  const p = r.points, T = (k, f = v => v) => p.map(x => [x.t, f(x[k])]), gap = 3 * 3600;
  $('#wh-tend').textContent = r.tendency ? `Pressure ${r.tendency.text} (${r.tendency.change_inhg > 0 ? '+' : ''}${Units.metric ? (r.tendency.change_inhg * 33.8639).toFixed(1) : r.tendency.change_inhg.toFixed(2)} ${Units.pu()} in 3 hours)` : '';
  lineChart('#wh-temp', [{label: 'Temp ' + Units.tu(), color: '--s2', pts: T('temp', Units.t)}, {label: 'Dew point', color: '--s1', pts: T('dew', Units.t)}], {gap});
  lineChart('#wh-press', [{label: 'Pressure ' + Units.pu(), color: '--s1', pts: T('press', Units.p)}], {gap, dec: Units.metric ? 0 : 2});
  lineChart('#wh-wind', [{label: 'Wind ' + Units.su(), color: '--s3', pts: T('wind', Units.wkt)}, {label: 'Gust', color: '--s2', pts: T('gust', Units.wkt)}], {gap, lo: 0});
}
$('#wh-hours').onchange = loadWeatherHistory;

// ---- weather products (EMWIN text bulletins)
let wxOffset = 0, wxReady = false, wxMine = [];
const wxFmt = t => new Date(t * 1000).toLocaleString([], {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'});
async function loadWeather() {
  // these do not need the bulletin index below, which can take several seconds after a restart
  loadHeroPic(); loadLocal(); loadWinter(); loadTropical(); loadTides(); loadSunset(); loadPointForecast(); loadWeatherHistory();
  if (!wxReady) {
    const s = await api('/api/products/summary');
    if (s.error) { $('#wx-msg').textContent = s.error; return; }
    wxMine = s.mine;
    s.categories.forEach(c => { const o = document.createElement('option'); o.value = c.code; o.textContent = `${c.label} (${c.n})`; $('#wx-cat').append(o); });
    s.offices.forEach(c => { const o = document.createElement('option'); o.value = c; o.textContent = c; $('#wx-office').append(o); });
    wxReady = true;
    $('#wx-cat').value = 'AFD'; $('#wx-office').value = wxMine[0] || '';
    wxSearch(true, 5);
  }
  loadWxAlerts();
}
async function loadWxAlerts() {
  const r = await api('/api/alerts/active');
  const box = $('#wx-alerts'); box.innerHTML = '';
  if (r.error) return;
  const loc = r.local || [], wide = r.alerts.length;
  const c = document.createElement('div');
  c.className = 'banner alerts ' + (loc.length ? (loc.some(a => a.level === 'W') ? 'bad' : 'warn') : 'good');
  c.innerHTML = icon(loc.length ? 'alert' : 'ok');
  const tx = document.createElement('div'), sm = document.createElement('small');
  tx.append(loc.length ? loc.length + ' alert' + (loc.length > 1 ? 's' : '') + ' for Stratford' : 'No alerts for Stratford');
  if (loc.length) {
    const ul = document.createElement('ul');
    loc.forEach(a => { const li = document.createElement('li'), b = document.createElement('b'); b.textContent = a.name; li.append(b, a.ends ? ' until ' + wxFmt(a.ends) : ''); ul.append(li); });
    tx.append(ul);
  }
  sm.textContent = (loc.length ? '' : 'Nothing in force for Fairfield County or the western Sound. ')
    + (wide ? wide + (loc.length ? ' more' : '') + ' in the wider region (' + wxMine.join(', ') + ').' : '');
  if (sm.textContent) tx.append(sm);
  if (loc.length) {
    const b = document.createElement('button'); b.className = 'b ghost mt10'; b.textContent = 'Open the storm page';
    b.onclick = () => { show('storm'); scrollTo(0, 0); }; tx.append(b);
  }
  c.append(tx); box.append(c);
}
function locBlock(title, rows, note, kv) {
  const d = document.createElement('div'); d.className = 'blk' + (kv ? ' kv' : '');
  if (title) { const h = document.createElement('div'); h.className = 'h'; h.textContent = title; d.append(h); }
  if (note) { const n = document.createElement('div'); n.className = 'msg'; n.textContent = note; d.append(n); }
  rows.forEach(([a, b]) => {
    const r = document.createElement('div'); r.className = 'p';
    if (b === undefined) { r.textContent = a; r.classList.add('head'); }
    else { const s = document.createElement('b'), t = document.createElement('span'); s.textContent = a + ' '; t.textContent = b; r.append(s, t); }
    d.append(r);
  });
  return d;
}
function locCard(title, inner, folded) {
  const c = document.createElement(folded ? 'details' : 'div'), h = document.createElement(folded ? 'summary' : 'h2');
  c.className = 'card'; h.textContent = title; c.append(h, inner); return c;
}
// newest Northeast picture; reads one day folder, because the gallery call walks every stored image
async function loadHeroPic() {
  const box = $('#loc-pic');
  try {
    const days = await api('/api/files?path=goes19/northeast');
    for (const day of (days.dirs || []).slice(0, 2)) {
      const f = ((await api('/api/files?path=' + encodeURIComponent(day.path))).files || []).find(x => x.image);
      if (!f) continue;
      const m = f.name.match(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)/);
      const t = m ? Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5]) / 1000 : f.mtime;
      box.children[0].src = '/thumb/' + f.path.split('/').map(encodeURIComponent).join('/') + '?w=720';
      box.children[1].textContent = 'Satellite, ' + wxFmt(t);
      box.classList.add('on'); return;
    }
  } catch {}
  box.classList.remove('on');
}
$('#loc-pic').onclick = () => { $('#globe-region').value = 'northeast'; show('globe'); scrollTo(0, 0); };
async function loadLocal() {
  const r = await api('/api/local'); const body = $('#loc-body'); body.innerHTML = '';
  if (r.error) { $('#loc-now').textContent = r.error; return; }
  $('#loc-title').textContent = r.place;
  const n = r.now;
  const now = $('#loc-now'), facts = $('#loc-facts'); now.replaceChildren(); facts.replaceChildren();
  const add = (box, tag, text) => { const e = document.createElement(tag); e.textContent = text; box.append(e); };
  if (n) {
    if (n.temp_f != null) add(now, 'b', Units.t(n.temp_f) + '°');
    add(now, 'span', n.wx.length ? n.wx[0] : (n.sky.length ? n.sky[n.sky.length - 1].cover : ''));
    const fact = (k, v) => { const d = document.createElement('div'); add(d, 'dt', k); add(d, 'dd', v); facts.append(d); };
    const pt = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
    if (n.wind_kt != null) fact('Wind', n.wind_kt === 0 ? 'Calm' : (typeof n.wind_dir === 'number' ? pt[Math.round(n.wind_dir / 22.5) % 16] + ' ' : '') + Units.wkt(n.wind_kt) + ' ' + Units.su() + (n.gust_kt ? ', gusts ' + Units.wkt(n.gust_kt) : ''));
    if (n.dew_f != null) fact('Dew point', Units.t(n.dew_f) + Units.tu());
    if (n.pressure_inhg) fact('Pressure', (Units.metric ? Units.p(n.pressure_inhg).toFixed(1) : n.pressure_inhg.toFixed(2)) + ' ' + Units.pu());
    if (n.vis_mi != null) fact('Visibility', Units.d(n.vis_mi) + ' ' + Units.du());
  } else add(now, 'span', 'No recent observation');
  $('#loc-now2').textContent = n ? 'Bridgeport airport (KBDR), ' + wxFmt(n.t) : '';
  if (r.forecast) body.append(locCard(r.forecast.name + ' forecast', locBlock('', r.forecast.periods.slice(0, 6).map(x => x.map(Units.text)), 'Issued ' + r.forecast.issued)));
  if (r.marine) body.append(locCard('Long Island Sound (west of New Haven)', locBlock('', (r.marine.headlines || []).map(h => [Units.text(h)]).concat(r.marine.periods.slice(0, 5).map(x => x.map(Units.text))), 'Issued ' + r.marine.issued)));
  if (r.taf) { const d = locBlock('', [], wxFmt(r.taf.t)); const pre = document.createElement('pre'); pre.textContent = r.taf.text; d.append(pre); body.append(locCard('Airport forecast (TAF) for Bridgeport', d, true)); }
  const sp = r.space;
  if (sp && (sp.alert || sp.sunspot != null)) {
    const rows = [];
    if (sp.alert) rows.push([sp.alert.text + ',', wxFmt(sp.alert.t) + (sp.alert.aurora ? '. ' + sp.alert.aurora : '')]);
    if (sp.sunspot != null) rows.push(['Sunspot number', sp.sunspot + ' · 10.7 cm flux ' + sp.flux]);
    body.append(locCard('Space weather', locBlock('', rows, 'Aurora is only likely in Connecticut at a K-index of 7 or more.'), !sp.alert));
  }
}
// quiet winter/tropics cards sit lower on the Weather tab; they move to the top when there is something to act on
function placeCard(card, active) {
  if (active) $('#loc-card').before(card); else $('#wx-col').append(card);
}
async function loadTropical() {
  const card = $('#trop-card'), r = await api('/api/tropical');
  if (!r || !r.headline || (!r.season && !r.storms.length)) { card.style.display = 'none'; return; }
  card.style.display = '';
  const head = $('#trop-head'); head.textContent = r.headline;
  placeCard(card, r.storms.length > 0);
  head.style.color = `var(--${r.storms.length ? 'bad' : (r.outlook && r.outlook.areas.length ? 'warn' : 'good')})`;
  const body = $('#trop-body'); body.innerHTML = '';
  r.storms.forEach(s => body.append(locBlock(s.title + ' · advisory ' + s.number, Object.entries(s.keys).map(([k, v]) => [k, Units.text(v)]), wxFmt(s.t))));
  ((r.outlook || {}).areas || []).forEach(a => body.append(locBlock('Area to watch', [[a.text, '']].concat(
    a.two_day != null ? [['Chance in 2 days', a.two_day + '%']] : [], a.seven_day != null ? [['Chance in 7 days', a.seven_day + '%']] : []))));
  if (r.outlook) { const m = document.createElement('div'); m.className = 'msg'; m.textContent = 'National Hurricane Center outlook issued ' + r.outlook.issued + '. Season: June 1 to November 30; this card hides itself outside it unless a storm is active.'; body.append(m); }
}
async function loadWinter() {
  const card = $('#winter-card'), r = await api('/api/winter');
  if (!r || !r.stage || (!r.season && r.stage !== 'alert')) { card.style.display = 'none'; return; }
  card.style.display = '';
  const lvl = {alert: 'bad', likely: 'warn', watch: 'warn', none: 'good'}[r.stage];
  placeCard(card, r.stage !== 'none');
  const head = $('#winter-head'); head.textContent = r.headline;
  head.style.color = `var(--${lvl})`;
  const body = $('#winter-body'); body.innerHTML = '';
  const rows = [];
  r.alerts.forEach(a => rows.push([a.name, a.ends ? 'until ' + wxFmt(a.ends) : '']));
  const inch = v => Units.metric ? Math.round(v * 2.54) + ' cm' : v + ' in';
  r.snow.forEach(s => rows.push(['Snow ' + new Date(s.t * 1000).toLocaleString([], {weekday: 'short', hour: 'numeric'}) + ' (12 h)', s.lo === s.hi ? inch(s.hi) : inch(s.lo) + ' to ' + inch(s.hi)]));
  if (rows.length) body.append(locBlock('Right now', rows));
  if (r.signals.length) body.append(locBlock('What forecasters are saying', r.signals.map(x => [x.src + (x.issued ? ' · ' + x.issued : ''), Units.text(x.text)]),
    'From the New York office, which covers all of Connecticut’s coast, Long Island and northern New Jersey.'));
  if (r.stage === 'none') { const m = document.createElement('div'); m.className = 'msg'; m.textContent = 'Checks the NWS alerts, the Bridgeport snow forecast and the forecasters’ discussion every 5 minutes. You get a phone push when it changes.'; body.append(m); }
}
async function loadSunset() {
  const card = $('#sunset-card'), r = await api('/api/sunset');
  if (!r || r.error || r.score == null || r.minutes_to > 360) { card.style.display = 'none'; return; }
  card.style.display = '';
  const clk = t => new Date(t * 1000).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'});
  $('#sunset-now').textContent = `${r.label} · ${r.score}/100`;
  $('#sunset-why').textContent = `Sunset ${clk(r.sunset)}, best light ${clk(r.best_from)} to ${clk(r.best_to)}. ` + r.why.charAt(0).toUpperCase() + r.why.slice(1) + '.';
}
async function loadTides() {
  const card = $('#tide-card'), r = await api('/api/tides');
  if (!r || r.error || !r.predicted) { card.style.display = 'none'; return; }
  card.style.display = '';
  const ft = v => Units.metric ? (v * 0.3048).toFixed(2) + ' m' : v.toFixed(1) + ' ft';
  const clock = t => new Date(t * 1000).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'});
  const day = t => new Date(t * 1000).toLocaleDateString([], {weekday: 'short'});
  const nowS = Date.now() / 1000, next = r.hilo.find(h => h.t > nowS), prev = r.hilo.filter(h => h.t <= nowS).pop();
  const lv = r.level && r.level.ft != null ? r.level.ft : null;
  const dir = next ? (next.type === 'H' ? 'Rising' : 'Falling') : '';
  $('#tide-now').textContent = (lv != null ? ft(lv) + ' above low-water datum' : 'Tide') + (dir ? ' · ' + dir : '');
  const bits = [];
  if (next) bits.push('Next ' + (next.type === 'H' ? 'high' : 'low') + ' ' + clock(next.t) + ' (' + ft(next.v) + ')');
  if (r.surge_ft != null) bits.push((r.surge_ft >= 0 ? '+' : '−') + ft(Math.abs(r.surge_ft)) + ' vs. predicted');
  if (r.water_temp_f != null) bits.push('water ' + Units.t(r.water_temp_f) + Units.tu());
  if (r.wind) bits.push('wind ' + r.wind.dir + ' ' + Units.wmph(Math.round(r.wind.mph)) + (r.wind.gust_mph ? ' gust ' + Units.wmph(Math.round(r.wind.gust_mph)) : '') + ' ' + Units.su());
  $('#tide-now2').textContent = 'Bridgeport harbor · ' + bits.join(' · ') + (r.stale ? ' · (data may be out of date)' : '');
  // chart: observed vs predicted, -12 h to +36 h
  const t0 = nowS - 12 * 3600, t1 = nowS + 36 * 3600, W = $('#tide-chart').clientWidth || 600, H = 170, L = 34, B = 18;
  const pts = r.predicted.filter(p => p[0] >= t0 && p[0] <= t1 && p[1] != null);
  const wl = r.flood && r.flood.watch, lo = Math.min(...pts.map(p => p[1]), -1), hi = Math.max(...pts.map(p => p[1]), 9, wl ? wl + 0.7 : 0);
  const X = t => L + (t - t0) / (t1 - t0) * (W - L - 4), Y = v => 6 + (hi - v) / (hi - lo) * (H - B - 6);
  const path = a => a.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join('');
  const obs = r.observed.filter(p => p[0] >= t0);
  const ticks = [];
  for (let d = Math.ceil(t0 / 21600) * 21600; d < t1; d += 21600) { const h = new Date(d * 1000).getHours(); if (h % 6 === 0) ticks.push(d); }
  const cs = getComputedStyle(document.documentElement), fg = cs.getPropertyValue('--muted').trim() || '#888', ac = cs.getPropertyValue('--accent').trim() || '#2a7ae2';
  $('#tide-chart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;margin-top:8px" role="img" aria-label="Tide height forecast">
    <line x1="${L}" x2="${W - 4}" y1="${Y(0)}" y2="${Y(0)}" stroke="${fg}" stroke-opacity=".3" stroke-dasharray="3 3"/>
    <text x="${L - 4}" y="${Y(0) + 4}" font-size="11" text-anchor="end" fill="${fg}">0</text>
    <text x="${L - 4}" y="${Y(Math.round(hi - 1)) + 4}" font-size="11" text-anchor="end" fill="${fg}">${Units.metric ? (Math.round(hi - 1) * .3048).toFixed(1) : Math.round(hi - 1)}</text>
    ${ticks.map(d => `<text x="${X(d)}" y="${H - 4}" font-size="11" text-anchor="middle" fill="${fg}">${new Date(d * 1000).getHours() === 0 ? day(d) : clock(d).replace(':00', '')}</text>`).join('')}
    ${wl ? `<line x1="${L}" x2="${W - 4}" y1="${Y(wl)}" y2="${Y(wl)}" stroke="var(--warn)" stroke-width="1.5" stroke-dasharray="5 3"/><text x="${W - 6}" y="${Y(wl) - 3}" font-size="11" text-anchor="end" fill="var(--warn)">flood statements start here</text>` : ''}
    <path d="${path(pts)}" fill="none" stroke="${ac}" stroke-width="2"/>
    <path d="${path(obs)}" fill="none" stroke="${fg}" stroke-width="1.5" stroke-opacity=".8"/>
    <line x1="${X(nowS)}" x2="${X(nowS)}" y1="4" y2="${H - B}" stroke="${fg}" stroke-opacity=".5"/>
  </svg><div class="msg">Blue: predicted tide. Grey: measured so far. Dashed: where the NWS began issuing coastal flood statements at Bridgeport (8.5 ft).</div>`;
  const h = $('#tide-hilo'); h.innerHTML = '';
  const est = Object.fromEntries((r.highs || []).map(x => [x.t, x]));
  h.append(locBlock('High and low tides', r.hilo.filter(x => x.t > nowS - 1800).slice(0, 8).map(x => {
    const e = est[x.t], extra = e && e.category ? ' → about ' + ft(e.estimated) + ', flooding possible (' + e.category + ')' : e && Math.abs(e.estimated - x.v) >= 0.3 ? ' → about ' + ft(e.estimated) : '';
    return [(x.type === 'H' ? 'High ' : 'Low ') + day(x.t) + ' ' + clock(x.t), ft(x.v) + extra];
  }), 'The “about” figure adds the water’s current offset from the prediction (storm surge), fading over a day. It is an estimate.', true));
}
async function wxSearch(reset, first = 40) {
  if (reset) { wxOffset = 0; $('#wx-list').innerHTML = ''; }
  const size = reset ? first : 10;      // forecast discussions open with 5; Load more adds 10
  const p = new URLSearchParams({cat: $('#wx-cat').value, office: $('#wx-office').value, q: $('#wx-q').value,
    hours: $('#wx-hours').value, limit: size, offset: wxOffset, warnings: wxWarnOnly ? 1 : 0});
  $('#wx-msg').textContent = 'Searching…';
  const r = await api('/api/products?' + p);
  if (r.error) { $('#wx-msg').textContent = r.error; return; }
  r.items.forEach(it => {
    const d = document.createElement('div'); d.className = 'mrow'; d.style.cssText = 'cursor:pointer;display:block';
    const h = document.createElement('div'); h.style.fontWeight = '600'; h.textContent = `${it.label} · ${it.office}`;
    const m = document.createElement('div'); m.className = 'msg'; m.style.margin = '2px 0';
    m.textContent = wxFmt(it.t) + (it.title ? '  ·  ' + it.title : '');
    const pre = document.createElement('pre'); pre.style.display = 'none';
    d.append(h, m, pre);
    d.onclick = async () => {
      if (pre.style.display === 'none') {
        if (!pre.textContent) { const t = await api('/api/product?name=' + encodeURIComponent(it.name)); pre.textContent = t.text || t.error; }
        pre.style.display = '';
      } else pre.style.display = 'none';
    };
    $('#wx-list').append(d);
  });
  wxOffset += r.items.length;
  $('#wx-more').style.display = r.more ? '' : 'none';
  $('#wx-msg').textContent = $('#wx-list').children.length ? '' : 'Nothing matches in that time window.';
}
let wxWarnOnly = false;
$('#wx-go').onclick = () => { wxWarnOnly = false; wxSearch(true); };
$('#wx-more').onclick = () => wxSearch(false);
$('#wx-q').onkeydown = e => { if (e.key === 'Enter') { wxWarnOnly = false; wxSearch(true); } };
$('#wx-mine').onclick = () => { wxWarnOnly = false; $('#wx-cat').value = ''; $('#wx-office').value = wxMine[0] || ''; $('#wx-q').value = ''; wxSearch(true); };
$('#wx-warn').onclick = () => { wxWarnOnly = true; $('#wx-cat').value = ''; $('#wx-office').value = ''; wxSearch(true); };
$('#wx-afd').onclick = () => { wxWarnOnly = false; $('#wx-cat').value = 'AFD'; $('#wx-office').value = wxMine[0] || ''; wxSearch(true, 5); };

// ---- sky: sun, moon and where the dish points (Stratford, CT)
const SKY = {lat: null, lon: null, satLon: -75.0, tz: 'America/New_York'};   // lat/lon come from /api/site (site.json on the Pi)
api('/api/site').then(s => { SKY.lat = Math.round(s.lat * 100) / 100; SKY.lon = Math.round(s.lon * 100) / 100; if ($('#aim').classList.contains('active')) renderSky(); });
const rad = Math.PI / 180;
function sunPos(ms) {
  const n = ms / 86400000 + 2440587.5 - 2451545.0;
  const L = 280.460 + 0.9856474 * n, g = (357.528 + 0.9856003 * n) * rad;
  const lam = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad, eps = (23.439 - 0.0000004 * n) * rad;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)), dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  const H = ((280.46061837 + 360.98564736629 * n + SKY.lon) * rad) - ra, p = SKY.lat * rad;
  const el = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(p) - Math.tan(dec) * Math.cos(p)) + Math.PI;
  return {el: el / rad, az: (az / rad + 360) % 360};
}
function dishDir() {
  const d = (SKY.satLon - SKY.lon) * rad, p = SKY.lat * rad, c = Math.cos(p) * Math.cos(d), k = 6378.14 / 42164.17;
  return {el: Math.atan((c - k) / Math.sqrt(1 - c * c)) / rad, az: (180 + Math.atan(Math.tan(d) / Math.sin(p)) / rad + 360) % 360};
}
function angSep(a, b) {
  const x = a.el * rad, y = b.el * rad, d = (a.az - b.az) * rad;
  return Math.acos(Math.min(1, Math.max(-1, Math.sin(x) * Math.sin(y) + Math.cos(x) * Math.cos(y) * Math.cos(d)))) / rad;
}
function nextCross(from, rising) {
  let prev = sunPos(from).el + 0.833;
  for (let t = from + 120000; t < from + 27 * 3600000; t += 120000) {
    const v = sunPos(t).el + 0.833;
    if (rising ? (prev < 0 && v >= 0) : (prev >= 0 && v < 0)) return t;
    prev = v;
  }
  return null;
}
function moonInfo(ms) {
  const age = (((ms / 86400000 + 2440587.5) - 2451550.1) % 29.530588853 + 29.530588853) % 29.530588853;
  const illum = (1 - Math.cos(2 * Math.PI * age / 29.530588853)) / 2;
  const names = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
  return {name: names[Math.round(age / 29.530588853 * 8) % 8], illum: Math.round(illum * 100)};
}
function renderSky() {
  if (SKY.lat == null) return;
  const box = $('#sky'); if (!box) return;
  const now = Date.now(), sun = sunPos(now), dish = dishDir(), sep = angSep(sun, dishDir());
  const tm = t => t ? new Date(t).toLocaleTimeString([], {timeZone: SKY.tz, hour: 'numeric', minute: '2-digit'}) : '–';
  const rise = nextCross(now, true), set = nextCross(now, false), moon = moonInfo(now);
  const warn = sep < 4 && sun.el > 0;
  box.textContent = '';
  const line = t => { const d = document.createElement('div'); d.textContent = t; box.append(d); return d; };
  line(`Dish target: azimuth ${dish.az.toFixed(1)}°, elevation ${dish.el.toFixed(1)}°`);
  line(`Sun now: azimuth ${sun.az.toFixed(0)}°, ${sun.el > 0 ? 'elevation ' + sun.el.toFixed(0) + '°' : 'below the horizon'}`);
  const sp = line(sun.el > 0 ? `Sun is ${sep.toFixed(1)}° from the dish direction` + (warn ? ' – sun interference, expect signal dropouts' : '') : 'Sun is down');
  if (warn) sp.style.color = 'var(--warn)';
  line(`Sunrise ${tm(rise)}, sunset ${tm(set)}`);
  line(`Moon: ${moon.name}, ${moon.illum}% lit`);
}
setInterval(() => { if ($('#aim').classList.contains('active')) renderSky(); }, 30000);

// ---- storm: the next 72 hours on one page
// Four stacked panels on one time axis. Same left and right margins everywhere, so a time lines up from top to bottom.
let stData = null;
function stPanel(id, title, h, body, o = {}) {
  const box = $(id), W = box.clientWidth, L = 34, R = 6, T = 24, B = o.axis ? 18 : 4, d = stData, H = T + h + B;
  if (!W) return;
  const X = t => L + (Math.max(d.t, Math.min(d.until, t)) - d.t) / (d.until - d.t) * (W - L - R);
  let grid = '';
  const m = new Date(d.t * 1000); m.setMinutes(0, 0, 0);
  for (let k = 0; k < 76; k++) {
    m.setHours(m.getHours() + 1); const t = m / 1000, hr = m.getHours();
    if (t > d.until || hr % 12) continue;
    grid += `<line x1="${X(t)}" x2="${X(t)}" y1="${T}" y2="${T + h}" stroke="var(--line)" ${hr ? 'stroke-dasharray="2 4"' : ''}/>`;
    if (o.axis && X(t) > L + 12 && X(t) < W - 20) grid += `<text x="${X(t)}" y="${H - 4}" text-anchor="middle">${hr ? 'noon' : m.toLocaleDateString([], {weekday: 'short'})}</text>`;
  }
  const y = o.max == null ? null : v => T + h - (v - (o.min || 0)) / (o.max - (o.min || 0)) * h;
  if (y) (o.ticks || [o.max]).forEach(v => { grid += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 5}" y="${y(v) + 4}" text-anchor="end">${v}</text>`; });
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img"><text class="t" x="0" y="13"></text>${grid}${body(X, y, T, W - R)}</svg>`;
  box.querySelector('.t').textContent = title; box.querySelector('svg').setAttribute('aria-label', title);
  if (o.series) chartReady(box, null, {x0: L, x1: W - R, top: T, bottom: T + h, t0: d.t, t1: d.until, series: o.series});
}
const stPath = (pts, X, y) => { let up = true; return pts.map(p => { if (p[1] == null) { up = true; return ''; } const s = (up ? 'M' : 'L') + X(p[0]).toFixed(1) + ',' + y(p[1]).toFixed(1); up = false; return s; }).join(''); };
const stWhen = t => { const x = new Date(t * 1000); return x.toLocaleDateString([], {weekday: 'short'}) + ' ' + x.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'}).replace(/:00(?=\s*[AP]\.?M)/i, ''); };
const stStep = (max, n, steps) => steps.find(s => max / s <= n) || steps[steps.length - 1];
function drawStorm() {
  const d = stData; if (!d) return;
  const esc = s => String(s).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';'), RH = 40;
  stPanel('#st-bars', d.alerts.length ? 'Alerts' : d.alerts_ok ? 'Alerts: none for Stratford or the western Sound' : 'Alerts: could not be read', d.alerts.length * RH, (X, y, T, right) => d.alerts.map((a, i) => {
    const c = a.level === 'W' ? 'var(--bad)' : a.level === 'A' ? 'var(--warn)' : 'var(--accent)', x0 = X(a.begin), x1 = X(a.end || d.until), y0 = T + i * RH;
    const label = a.name + (a.area ? ' (' + (a.area.includes('Sound') ? 'Sound' : a.area) + ')' : '') + ', ' + (a.begin <= d.t ? 'now' : stWhen(a.begin)) + (a.end ? ' to ' + stWhen(a.end) : '');
    const end = x0 + label.length * 6.4 > right;
    return `<text x="${end ? right : x0}" y="${y0 + 14}" text-anchor="${end ? 'end' : 'start'}" style="fill:var(--text)">${esc(label)}</text><rect x="${x0}" y="${y0 + 20}" width="${Math.max(4, x1 - x0)}" height="10" rx="4" fill="${c}"/>`;
  }).join(''));
  const w = d.points.filter(p => p.t >= d.t - 5400).map(p => [p.t, Units.wmph(p.wind_mph), Units.wmph(p.gust_mph)]), wind = w.map(p => [p[0], p[1]]), gust = w.map(p => [p[0], p[2]]);
  const wm = Math.max(20, ...w.flatMap(p => [p[1] || 0, p[2] || 0])), ws = stStep(wm, 4, [10, 20, 25, 40]), wt = Math.ceil(wm * 1.12 / ws);
  stPanel('#st-wind', 'Wind, ' + Units.su(), 130, (X, y, T, right) => {
    const top = gust.reduce((a, p) => p[1] != null && (!a || p[1] > a[1]) ? p : a, null);
    const dots = gust.filter(p => p[1] != null && p[0] >= d.t).map(p => `<circle cx="${X(p[0])}" cy="${y(p[1])}" r="3" fill="var(--s2)"/>`).join('');
    return `<path d="${stPath(wind, X, y)}" fill="none" stroke="var(--s3)" stroke-width="2"/><path d="${stPath(gust, X, y)}" fill="none" stroke="var(--s2)" stroke-width="2"/>${dots}`
      + (top ? `<text x="${X(top[0])}" y="${y(top[1]) - 8}" text-anchor="middle" style="fill:var(--text);font-weight:650">${top[1]}</text>` : '')
      + `<rect x="${right - 128}" y="8" width="10" height="3" fill="var(--s3)"/><text x="${right - 114}" y="13">Steady</text><rect x="${right - 62}" y="8" width="10" height="3" fill="var(--s2)"/><text x="${right - 48}" y="13">Gusts</text>`;
  }, {max: wt * ws, ticks: Array.from({length: wt + 1}, (_, i) => i * ws), series: [{label: 'Steady', color: '--s3', pts: wind}, {label: 'Gusts', color: '--s2', pts: gust}]});
  const inch = v => Units.metric ? Math.round(v * 25.4) : v, ru = Units.metric ? 'mm' : 'inches';
  const rm = Math.max(Units.metric ? 10 : 0.5, ...d.rain.map(b => inch(b.in))), rs = stStep(rm, 3, Units.metric ? [5, 10, 25, 50, 100] : [0.25, 0.5, 1, 2, 4]), rt = Math.ceil(rm / rs);
  stPanel('#st-rain', `Rain in each 12 hours, ${ru}`, 80, (X, y) => d.rain.map(b => {
    const x0 = X(b.t0) + 1, x1 = X(b.t1) - 1, v = inch(b.in);
    return (v ? `<rect x="${x0}" y="${y(v)}" width="${Math.max(1, x1 - x0)}" height="${y(0) - y(v)}" rx="3" fill="var(--s1)"/>` : '')
      + (x1 - x0 > 24 ? `<text x="${(x0 + x1) / 2}" y="${y(v) - 4}" text-anchor="middle" style="fill:var(--text)">${v}</text>` : '');
  }).join(''), {max: rt * rs * 1.2, ticks: Array.from({length: rt + 1}, (_, i) => +(i * rs).toFixed(2))});
  const q = d.water, ft = v => v == null ? v : Units.metric ? +(v * 0.3048).toFixed(2) : +v.toFixed(1);
  $('#st-tide').style.display = q ? '' : 'none';
  if (q) {
    const pre = q.predicted.filter(p => p[0] >= d.t && p[0] <= d.until).map(p => [p[0], ft(p[1])]), fl = ft(q.flood.nws_minor), hi = Units.metric ? 4 : 12;
    stPanel('#st-tide', `Tide at Bridgeport, ${Units.metric ? 'm' : 'ft'} (without storm surge)`, 110, (X, y, T, right) =>
      `<path d="${stPath(pre, X, y)}" fill="none" stroke="var(--s1)" stroke-width="2"/><line x1="34" x2="${right}" y1="${y(fl)}" y2="${y(fl)}" stroke="var(--warn)" stroke-width="1.5" stroke-dasharray="5 3"/><text x="${right}" y="${y(fl) - 5}" text-anchor="end" style="fill:var(--warn)">minor flooding ${fl}</text>`
      + q.highs.filter(h => X(h.t) > 48 && X(h.t) < right - 14).map(h => `<text x="${X(h.t)}" y="${y(ft(h.predicted)) - 6}" text-anchor="middle" style="fill:var(--text)">${ft(h.predicted).toFixed(Units.metric ? 2 : 1)}</text>`).join(''),
      {axis: true, min: Units.metric ? -0.5 : -1.5, max: hi + (Units.metric ? 0.3 : 1), ticks: Units.metric ? [0, 2, 4] : [0, 4, 8, 12], series: [{label: 'Predicted', color: '--s1', pts: pre}]});
  }
}
const stNames = al => {       // warnings first, at most three by name
  const n = [...new Set([...al].sort((a, b) => 'WAYS'.indexOf(a.level) - 'WAYS'.indexOf(b.level)).map(a => a.name))];
  return n.slice(0, 3).join(', ') + (n.length > 3 ? ` and ${n.length - 3} more` : '');
};
let stTimer = null;
const stRedraw = () => { clearTimeout(stTimer); stTimer = setTimeout(() => { if ($('#storm').classList.contains('active')) drawStorm(); }, 150); };
addEventListener('resize', stRedraw);
async function loadStorm() {
  let d;
  try { d = await api('/api/storm'); } catch { d = {error: 'Could not load the storm page.'}; }
  if (d.error) { if (!stData) $('#st-banner').textContent = d.error; $('#st-feed').textContent = stData ? 'Could not refresh. Showing data from ' + wxFmt(stData.t) + '.' : ''; return; }
  stData = d;
  const b = $('#st-banner'), W = d.alerts.some(a => a.level === 'W'), A = d.alerts.some(a => a.level === 'A'), k = d.peak;
  b.className = 'banner ' + (W ? 'bad' : A || !d.alerts_ok ? 'warn' : d.alerts.length ? '' : 'good');
  b.textContent = !d.alerts_ok ? 'Alerts could not be read' : d.alerts.length ? stNames(d.alerts) : 'No alerts for Stratford';
  const gust = k && k.gust_mph, sm = document.createElement('small');
  sm.textContent = [gust ? `Gusts to ${Units.wmph(gust)} ${Units.su()} around ${stWhen(k.t)}` : k && k.wind_mph != null ? `Wind to ${Units.wmph(k.wind_mph)} ${Units.su()} around ${stWhen(k.t)}, no gusts forecast` : '',
    d.rain.length ? `${Units.metric ? Math.round(d.rain_in * 25.4) + ' mm' : (d.rain_in + 1e-6).toFixed(1) + ' in'} of rain by ${stWhen(d.rain[d.rain.length - 1].t1)}` : ''].filter(Boolean).join(' · ');
  b.append(sm);
  $('#st-feed').textContent = d.feed_min == null || d.feed_min > 15 ? 'No bulletins have arrived over the satellite' + (d.feed_min == null ? '' : ' for ' + (d.feed_min < 120 ? d.feed_min + ' minutes' : Math.round(d.feed_min / 60) + ' hours')) + '. The alerts and forecast here may be out of date.' : '';
  const n = d.now, q = d.water, ft = v => Units.metric ? (v * 0.3048).toFixed(2) + ' m' : v.toFixed(1) + ' ft', nh = q && q.highs[0], box = $('#st-now'); box.innerHTML = '';
  const tile = (l, v, s) => { const e = document.createElement('div'); e.className = 'metric'; [['l', l], ['v', v], ['s', s]].forEach(([c, t]) => { const x = document.createElement('div'); x.className = c; x.textContent = t || ''; e.append(x); }); box.append(e); };
  const plan = d.points.reduce((a, p) => p.wind_mph != null && (!a || Math.abs(p.t - d.t) < Math.abs(a.t - d.t)) ? p : a, null);
  const planned = plan && Math.abs(plan.t - d.t) < 7200 ? `Forecast for now: ${Units.wmph(plan.gust_mph || plan.wind_mph)}${plan.gust_mph ? ' gusts' : ''}` : '';
  tile('Wind at the harbor', n.wind_mph == null ? '–' : `${n.wind_dir || ''} ${Units.wmph(Math.round(n.wind_mph))} ${Units.su()}`, [n.gust_mph ? 'gusts ' + Units.wmph(Math.round(n.gust_mph)) : '', planned].filter(Boolean).join(' · '));
  tile('Pressure at the airport', n.pressure_inhg ? (Units.metric ? Units.p(n.pressure_inhg).toFixed(0) : n.pressure_inhg.toFixed(2)) + ' ' + Units.pu() : '–', [n.tendency && n.tendency.text, n.metar_t && stWhen(n.metar_t)].filter(Boolean).join(' · '));
  tile('Water level', q && q.level_ft != null ? ft(q.level_ft) : '–', q && q.surge_ft != null ? `${ft(Math.abs(q.surge_ft))} ${q.surge_ft >= 0 ? 'above' : 'below'} prediction` : '');
  tile('Next high tide', nh ? ft(nh.estimated) : '–', nh ? stWhen(nh.t) + ' · floods from ' + ft(q.flood.nws_minor) : '');
  const last = d.points.filter(p => p.wind_mph != null).pop();
  $('#st-note').textContent = d.forecast ? `Forecast for ${d.forecast.name}, issued ${d.forecast.issued}.` + (last ? ` The NWS gives wind through ${stWhen(last.t)}; it isn't shown after that.` : '') + ' The tide line is the normal tide. Wind can push the water well above it, so go by any coastal flood alert.' : 'No forecast bulletin has been received.';
  drawStorm();
  const o = $('#st-out'), ps = (d.outlook && d.outlook.paras) || []; o.innerHTML = '';
  $('#st-out-card').style.display = d.outlook ? '' : 'none';
  if (d.outlook) { if (!ps.length) skLine(o, 'No hazardous weather expected.'); ps.forEach(x => skLine(o, Units.text(x))); const s = skLine(o, 'Hazardous Weather Outlook, ' + wxFmt(d.outlook.t)); s.className = 'msg'; }
  $('#st-rep-h').textContent = `Storm reports, last 24 h within ${Units.d(d.report_miles)} ${Units.metric ? 'km' : 'miles'}`;
  const rp = $('#st-rep'); rp.innerHTML = '';
  if (!d.reports.length) skLine(rp, 'None received.');
  d.reports.slice(0, 25).forEach(x => skLine(rp, `${x.where}, ${x.state} · ${Units.d(x.miles)} ${Units.du()}${x.remarks && x.remarks !== '&&' ? ' · ' + Units.text(x.remarks) : ''}`, `${wxFmt(x.t)} ${x.event}${x.mag ? ' ' + x.mag : ''}`));
  $('#st-text').textContent = d.text;
}
$('#st-copy').onclick = async () => {
  const b = $('#st-copy'), pre = $('#st-text'); let ok = false;
  try { await navigator.clipboard.writeText(pre.textContent); ok = true; } catch {       // plain http has no clipboard API
    const r = document.createRange(); r.selectNodeContents(pre); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    try { ok = document.execCommand('copy'); } catch {}
    if (ok) s.removeAllRanges();
  }
  b.textContent = ok ? 'Copied' : 'Text selected: copy it'; setTimeout(() => { b.textContent = 'Copy'; }, 2500);
};

// ---- skywarn: spotter status, CT warnings, storm reports, outlook, tropical
function skLine(box, text, bold, cls) {
  const d = document.createElement('div'); d.style.margin = '5px 0'; if (cls) d.className = cls;
  if (bold) { const b = document.createElement('b'); b.textContent = bold + ' '; d.append(b); }
  d.append(document.createTextNode(text)); box.append(d); return d;
}
async function loadSkywarn() {
  const r = await api('/api/skywarn');
  if (r.error) { $('#sk-banner').textContent = r.error; return; }
  const lv = r.spotter.level, b = $('#sk-banner');
  b.className = 'banner ' + (lv === 'requested' ? 'bad' : lv === 'possible' ? 'warn' : lv === 'none' ? 'good' : '');
  const names = {none: 'Spotter activation not expected', possible: 'Spotter activation possible', requested: 'Spotters requested', unknown: 'Spotter status unknown'};
  b.innerHTML = ''; b.append(names[lv] || lv);
  const sm = document.createElement('small'); sm.textContent = r.spotter.offices.map(o => `${o.office}: ${o.level}`).join(' · ') || 'No outlook received yet'; b.append(sm);
  const al = $('#sk-alerts'); al.innerHTML = '';
  if (!r.alerts.length) skLine(al, 'Nothing in force for any Connecticut zone.');
  r.alerts.forEach(a => {
    const d = skLine(al, `${a.counties.join(', ') || 'Connecticut'}${a.ends ? ', until ' + wxFmt(a.ends) : ''} (${a.office})`, a.name + (a.stratford ? ' – includes Stratford' : ''));
    if (a.level === 'W') d.style.color = 'var(--bad)'; else if (a.level === 'A') d.style.color = 'var(--warn)';
  });
  const sp = $('#sk-spot'); sp.innerHTML = '';
  if (!r.spotter.offices.length) skLine(sp, 'No Hazardous Weather Outlook received in the last 36 hours.');
  r.spotter.offices.forEach(o => {
    skLine(sp, o.statement || 'No spotter statement in the outlook.', `${o.office} (${wxFmt(o.t)})`);
    if (o.day1) { const x = skLine(sp, o.day1); x.className = 'msg'; }
  });
  $('#sk-rep-h').textContent = `Local storm reports within ${Units.d(r.radius_miles)} ${Units.metric ? 'kilometers' : 'miles'}`;
  const rp = $('#sk-rep'); rp.innerHTML = '';
  if (!r.reports.length) skLine(rp, 'No reports in the last 48 hours.');
  r.reports.forEach(x => skLine(rp, `${x.where}, ${x.county} ${x.state} · ${Units.d(x.miles)} ${Units.du()} · ${x.source}${x.remarks ? ' · ' + Units.text(x.remarks) : ''}`,
    `${wxFmt(x.t)} ${x.event}${x.mag ? ' ' + x.mag : ''}`));
  const ot = $('#sk-out'); ot.innerHTML = '';
  if (!r.outlook.length) skLine(ot, 'No outlook received yet.');
  r.outlook.forEach(o => {
    skLine(ot, o.headline || 'No severe thunderstorm areas forecast.', `Day ${o.day} (${o.valid || wxFmt(o.t)})`);
    if (o.relevant.length) o.relevant.forEach(p => { const x = skLine(ot, p); x.className = 'msg'; });
    else { const x = skLine(ot, 'Connecticut and New England are not mentioned.'); x.className = 'msg'; }
  });
  const tp = $('#sk-trop'); tp.innerHTML = '';
  const t = r.tropical;
  skLine(tp, t.outlook || 'No tropical outlook received yet.', 'Atlantic outlook' + (t.outlook_t ? ' (' + wxFmt(t.outlook_t) + ')' : ''));
  if (t.storm) skLine(tp, `${t.storm.name} near ${t.storm.lat}, ${t.storm.lon}`, 'Active storm');
  if (t.coastal.length) t.coastal.forEach(a => skLine(tp, `${a.name}${a.ends ? ' until ' + wxFmt(a.ends) : ''}`, 'Coastal alert for Stratford:'));
  else skLine(tp, 'No coastal or marine alerts for Stratford or the western Sound.');
}

// ---- notifications: switches, times, history
async function loadNotify() {
  const r = await api('/api/notify');
  if (r.error) { $('#nt-msg').textContent = r.error; return; }
  const box = $('#nt-list'); box.innerHTML = '';
  r.categories.forEach(c => {
    const row = document.createElement('label'); row.className = 'sw';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.dataset.cat = c.id; cb.checked = !!r.settings.enabled[c.id];
    const t = document.createElement('div'); const b = document.createElement('div'); b.style.fontWeight = '600'; b.textContent = c.label;
    const d = document.createElement('div'); d.className = 'msg'; d.style.margin = '0'; d.textContent = c.desc; t.append(b, d); row.append(cb, t); box.append(row);
  });
  $('#nt-health').value = r.settings.health_time; $('#nt-image').value = r.settings.image_time;
  const lg = $('#nt-log'); lg.innerHTML = '';
  if (!r.log.length) { const p = document.createElement('p'); p.className = 'msg'; p.textContent = 'Nothing sent yet. Alerts appear here as they happen.'; lg.append(p); }
  const label = Object.fromEntries(r.categories.map(c => [c.id, c.label]));
  r.log.forEach(x => {
    const d = document.createElement('div'); d.className = 'mrow'; d.style.display = 'block';
    const h = document.createElement('div'); h.style.fontWeight = '600'; h.textContent = x.title;
    const m = document.createElement('div'); m.className = 'msg'; m.style.margin = '2px 0';
    m.textContent = new Date(x.t * 1000).toLocaleString([], {weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}) +
      ' · ' + (label[x.cat] || x.cat) + ' · ' + (x.sent ? 'sent' : 'not sent' + (x.note ? ' (' + x.note + ')' : ''));
    d.append(h, m);
    if (x.body) { const b = document.createElement('div'); b.style.cssText = 'font-size:14px;white-space:pre-wrap'; b.textContent = x.body.slice(0, 300); d.append(b); }
    lg.append(d);
  });
}
$('#nt-save').onclick = async () => {
  const enabled = {}; document.querySelectorAll('#nt-list input[data-cat]').forEach(c => enabled[c.dataset.cat] = c.checked);
  const r = await api('/api/notify/settings', {enabled, health_time: $('#nt-health').value, image_time: $('#nt-image').value});
  $('#nt-msg').textContent = r.error ? r.error : 'Saved.';
};
$('#nt-test').onclick = async e => {
  e.target.disabled = true; $('#nt-msg').textContent = 'Sending…';
  const r = await api('/api/notify/test', {}); $('#nt-msg').textContent = r.result || r.error; e.target.disabled = false; loadNotify();
};

// ---- charts (EMWIN graphics: radar, warnings map, fronts...)
let chFrames = [], chTimer = null, chReady = false;
const chAge = t => { const m = Math.round((Date.now() / 1000 - t) / 60); return m < 90 ? m + ' min ago' : (m / 60).toFixed(1) + ' h ago'; };
async function loadCharts() {
  if (!chReady) {
    const r = await api('/api/charts');
    if (r.error) { $('#ch-msg').textContent = r.error; return; }
    r.groups.forEach(g => {
      const og = document.createElement('optgroup'); og.label = g.group;
      g.items.forEach(i => { const o = document.createElement('option'); o.value = i.code; o.textContent = i.label; og.append(o); });
      $('#ch-sel').append(og);
    });
    chReady = true;
  }
  chLoad();
}
async function chLoad() {
  clearInterval(chTimer); chTimer = null;
  const code = $('#ch-sel').value; if (!code) return;
  $('#ch-msg').textContent = 'Loading…';
  const r = await api(`/api/chart?code=${encodeURIComponent(code)}&n=${$('#ch-n').value}`);
  if (r.error || !r.frames.length) { $('#ch-msg').textContent = r.error || 'Nothing received yet.'; return; }
  chFrames = r.frames;
  chFrames.forEach(f => { const i = new Image(); i.src = '/file/emwin/' + encodeURIComponent(f.name); });
  const sl = $('#ch-slider'); sl.max = chFrames.length - 1; sl.value = chFrames.length - 1;
  sl.style.display = chFrames.length > 1 ? '' : 'none'; $('#ch-play').style.display = chFrames.length > 1 ? '' : 'none';
  chShow(chFrames.length - 1);
  if (chFrames.length > 1) { $('#ch-play').textContent = 'Pause'; chTimer = setInterval(chStep, 700); }
}
function chShow(i) {
  const f = chFrames[i]; if (!f) return;
  $('#ch-img').src = '/file/emwin/' + encodeURIComponent(f.name);
  $('#ch-slider').value = i;
  $('#ch-msg').textContent = new Date(f.t * 1000).toLocaleString([], {weekday: 'short', hour: 'numeric', minute: '2-digit'}) + '  ·  ' + chAge(f.t) + (chFrames.length > 1 ? `  ·  frame ${i + 1} of ${chFrames.length}` : '');
}
function chStep() { chShow((+$('#ch-slider').value + 1) % chFrames.length); }
$('#ch-sel').onchange = chLoad; $('#ch-n').onchange = chLoad;
$('#ch-slider').oninput = e => { clearInterval(chTimer); chTimer = null; $('#ch-play').textContent = 'Play'; chShow(+e.target.value); };
$('#ch-play').onclick = () => {
  if (chTimer) { clearInterval(chTimer); chTimer = null; $('#ch-play').textContent = 'Play'; }
  else { chTimer = setInterval(chStep, 700); $('#ch-play').textContent = 'Pause'; }
};

// ---- logs
if (navigator.standalone || matchMedia('(display-mode: standalone)').matches) {
  $('#zip').style.display = 'none'; $('#zip-note').style.display = '';
}
show(startTab);
// background polls pause while the page is hidden and catch up when it comes back
const whenVisible = fn => () => { if (!document.hidden) fn(); };
pollStatus(); setInterval(whenVisible(pollStatus), 3000);
setInterval(whenVisible(pollStats), 2000);
setInterval(whenVisible(() => { if ($('#storm').classList.contains('active')) loadStorm(); }), 120000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { pollStatus(); pollStats(); } });

// ---- insights: numbers worked out from the satellite, radar, forecasts and signal log
const insT = (rows, head) => '<div class="tw"><table><tr>' +
  head.map((h, i) => `<th style="padding:7px 10px 7px 0;${i ? 'text-align:right' : ''}">${h}</th>`).join('') + '</tr>' +
  rows.map(r => '<tr>' + r.map((c, i) => `<td style="padding:7px 10px 7px 0;${i ? 'text-align:right' : ''}">${c == null ? '–' : c}</td>`).join('') + '</tr>').join('') + '</table></div>';
const insBars = (items, max, fmt) => items.map(([l, v]) => `<div style="display:flex;align-items:center;gap:8px;margin:3px 0;font-size:13px"><span style="width:70px;color:var(--muted)">${l}</span>` +
  `<span style="flex:1;background:var(--raise);border-radius:4px;height:10px"><span style="display:block;height:10px;border-radius:4px;background:var(--accent);width:${Math.max(1, Math.min(100, 100 * v / max))}%"></span></span><span style="width:60px;text-align:right">${fmt(v)}</span></div>`).join('');
const insAgo = iso => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 90 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; };
const insImg = (p, cap) => p ? `<a href="/file/${p}" target="_self"><img src="/thumb/${p}?w=720" style="width:100%;border-radius:8px;display:block" loading="lazy"></a><div class="msg">${cap}</div>` : '<p class="msg">No picture yet.</p>';
async function loadInsights() {
  let d; try { d = await api('/api/insights'); } catch { return; }
  if (!d.updated) { $('#ins-note').textContent = 'Nothing yet. The first numbers appear within 15 minutes.'; return; }
  $('#ins-note').textContent = 'Updated ' + insAgo(d.updated) + '. Everything here comes from data this Pi already receives.';
  const c = [], im = d.images || {};
  const s = d.sst || {}, r = d.radar || {}, cl = d.clouds || {}, f = d.forecast || {}, di = d.dish || {};
  // water temperature
  let h = '<div class="card"><h2>Water temperature (from the satellite)</h2>';
  const soundOld = s.latest && s.latest.t && (Date.now() - Date.parse(s.latest.t)) > 90 * 60000;
  const soundNote = soundOld ? ' · last clear reading ' + new Date(s.latest.t).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}) : '';
  if (s.latest) h += `<div class="grid"><div class="metric"><div class="l">Long Island Sound</div><div class="v">${Units.t(s.latest.sound_f).toFixed(Units.metric ? 1 : 0)} ${Units.tu()}</div><div class="s">${s.sound_24h ? 'last 24 h: ' + Units.t(s.sound_24h.min).toFixed(Units.metric ? 1 : 0) + '–' + Units.t(s.sound_24h.max).toFixed(Units.metric ? 1 : 0) + ' ' + Units.tu() : ''}${soundNote}</div></div>` +
    Object.entries(s.latest.points || {}).map(([k, v]) => `<div class="metric"><div class="l">${k}</div><div class="v">${Units.t(v).toFixed(Units.metric ? 1 : 0)} ${Units.tu()}</div></div>`).join('') + '</div>';
  h += insImg(im.sst_stratford, 'Clear-sky surface temperature; gray is cloud. Coastal pixels mix land and water, so trust open water most. Full set in Views.');
  h += '<p class="msg">' + (s.gauge ? 'NOAA gauges at Bridgeport and New Haven read ' + Units.t(s.gauge.f) + ' ' + Units.tu() + '. ' : '') +
    (s.pairs && s.typical_error_f != null ? `Calibrated on ${s.pairs} comparisons with those gauges over ${s.days} day(s): correction ${s.offset_k > 0 ? '+' : ''}${s.offset_k} K, typical daily difference ${Units.dt(s.typical_error_f)} ${Units.tu()}.` : 'No recent gauge comparisons.') +
    ' Expect single readings to be within about ' + (Units.metric ? '1.7 °C' : '3 °F') + '.</p></div>';
  c.push(h);
  // radar
  h = '<div class="card"><h2>Radar near Stratford</h2><div class="grid">';
  const lt = r.latest;
  h += `<div class="metric"><div class="l">Right now</div><div class="v">${lt && lt.max25 != null ? lt.max25.toFixed(0) + ' dBZ' : 'Dry'}</div><div class="s">${lt && lt.max25 != null ? 'strongest echo within 25 km' : 'no echo within 25 km'}</div></div>` +
    `<div class="metric"><div class="l">Last 24 hours</div><div class="v">${r.wet_frames_24h ? r.max_dbz_24h.toFixed(0) + ' dBZ' : 'Dry'}</div><div class="s">${r.wet_frames_24h ? r.wet_frames_24h + ' of ' + r.frames_24h + ' radar frames showed rain' : r.frames_24h + ' radar frames, no rain'}</div></div></div>`;
  h += insImg(im.rad_stratford, 'NWS radar over the satellite infrared picture. Radar comes from the EMWIN feed; no internet needed.') + '</div>';
  c.push(h);
  // clouds
  h = '<div class="card"><h2>Cloud cover over Stratford</h2>';
  if (cl.scans) {
    h += `<div class="grid"><div class="metric"><div class="l">Now</div><div class="v">${cl.latest.cloud}%</div><div class="s">${insAgo(cl.latest.t)}</div></div>` +
      `<div class="metric"><div class="l">Average</div><div class="v">${cl.mean_cloud}%</div><div class="s">${cl.days.length} day(s), ${cl.clear_days} clear, ${cl.cloudy_days} cloudy</div></div>` +
      `<div class="metric"><div class="l">Agrees with airport</div><div class="v">${cl.agreement.pct == null ? '–' : cl.agreement.pct + '%'}</div><div class="s">${cl.agreement.n} comparisons with KBDR</div></div></div>`;
    h += '<h2 class="sub">By day</h2>' + insBars(cl.days.slice(-14).map(x => [x.date.slice(5), x.cloud]), 100, v => v + '%');
    h += '<h2 class="sub">By hour of day (local)</h2>' + insBars(cl.by_hour.map(x => [x.hour + ':00', x.cloud]), 100, v => v + '%');
    h += '<p class="msg">The satellite also sees high thin cloud that the airport sensor cannot, so some disagreement is normal. History began ' + new Date(cl.first).toLocaleDateString() + '.</p>';
  } else h += '<p class="msg">Collecting.</p>';
  c.push(h + '</div>');
  // forecast
  h = '<div class="card"><h2>How good is the forecast?</h2>';
  if (f.buckets && f.buckets.length) {
    h += (f.headline ? `<p style="margin:0 0 8px">Temperature forecasts for the next 24 hours have been off by <b>${Units.dt(f.headline.temp_mae_f)} ${Units.tu()}</b> on average (${f.headline.n} checks this week).</p>` : '') +
      insT(f.buckets.map(b => [b.label, b.n, Units.dt(b.temp_mae), Units.dt(b.temp_bias), Units.dt(b.persistence_mae), Units.wmph(b.wind_mae), b.sky_mae == null ? null : b.sky_mae + '%']),
        ['Looking ahead', 'Checks', 'Temp error ' + Units.tu(), 'Temp bias ' + Units.tu(), '"Same as now" ' + Units.tu(), 'Wind error ' + Units.su(), 'Cloud error']);
    const bs = f.buckets.filter(b => b.temp_mae != null), mx = Math.max(...bs.map(b => Math.max(b.temp_mae, b.persistence_mae || 0)), 1), bw = 560 / Math.max(bs.length, 1);
    h += `<svg viewBox="0 0 600 150" style="width:100%;height:auto;margin-top:10px" role="img" aria-label="Forecast error by lead time">` + bs.map((b, i) => {
      const x = 20 + i * bw, hh = v => 100 * v / mx;
      return `<rect x="${x + bw * .12}" y="${110 - hh(b.temp_mae)}" width="${bw * .34}" height="${hh(b.temp_mae)}" fill="var(--accent)"/>` +
        (b.persistence_mae != null ? `<rect x="${x + bw * .5}" y="${110 - hh(b.persistence_mae)}" width="${bw * .34}" height="${hh(b.persistence_mae)}" fill="var(--muted)" fill-opacity=".6"/>` : '') +
        `<text x="${x + bw * .3}" y="${106 - hh(b.temp_mae)}" font-size="10" text-anchor="middle" fill="var(--text)">${Units.dt(b.temp_mae)}</text>` +
        `<text x="${x + bw / 2}" y="128" font-size="11" text-anchor="middle" fill="var(--muted)">${b.label}</text>`;
    }).join('') + `</svg><div class="msg">Blue: NWS forecast error. Grey: error if you assumed the temperature never changes. Shorter bars are better.</div>`;
    h += `<p class="msg">Each point forecast is saved when NWS Upton issues it and compared with the Bridgeport airport report at the time it was meant for. "Same as now" is the error you would get by assuming the temperature never changes. ${f.scored} checks from ${f.issued} forecasts.` +
      (f.pop && f.pop.rain_rate >= 5 ? ` Rain chances: ${f.pop.n} checks, score ${f.pop.brier} against ${f.pop.climatology_brier} for always guessing the average (lower is better).` : '') + '</p>';
  } else h += '<p class="msg">Collecting.</p>';
  c.push(h + '</div>');
  // dish
  h = '<div class="card"><h2>Dish signal vs weather and sun</h2>';
  if (di.categories && di.categories.length) {
    h += `<p class="msg" style="margin-top:0">${di.minutes} minutes over ${di.days} day(s). Viterbi errors: lower is better.</p>` +
      insT(di.categories.map(x => [x.name, x.minutes, x.vit, x.delta == null ? null : (x.delta > 0 ? '+' : '') + x.delta, x.locked_pct + '%']), ['Weather', 'Minutes', 'Errors', 'vs clear', 'Locked']);
    if (di.categories.length < 2) h += '<p class="msg">Only clear weather so far. Rain, snow and cloudy days will fill in the comparison.</p>';
    h += '<h2 class="sub">Sun near the dish</h2>' + insT(di.sun.map(x => [x.name, x.minutes, x.vit, x.locked_pct + '%']), ['Sun from dish axis', 'Minutes', 'Errors', 'Locked']);
    h += '<p class="msg">The sun is a strong radio noise source. If errors rise when it is within a few degrees of the dish axis, that is the cause, not the weather.</p>';
  } else h += '<p class="msg">Collecting.</p>';
  c.push(h + '</div>');
  $('#ins-body').innerHTML = c.join('');
}
setInterval(() => { if ($('#insights').classList.contains('active') && !document.hidden) loadInsights(); }, 120000);
