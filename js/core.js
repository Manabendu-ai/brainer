/* AML Quiz — shared: config, helpers, paper builder, transport, dot background, theme switch */
/* =====================================================================
   CONFIG
   ===================================================================== */
const CONFIG = {
  module: 'module1',
  hostPin: 'aml2026',          // default PIN (can be changed from the dashboard key button)
  usnPattern: /^[1-4][A-Z]{2}\d{2}[A-Z]{2}\d{3}$/,   // VTU style e.g. 1CI22AI045 — edit if your college differs
  pinMaxTries: 3, pinLockSeconds: 30,
  maxLeaves: 3,                // student may leave the quiz window this many times; one more = quiz frozen until host unfreezes
  hostIdleMinutes: 10,         // dashboard locks back to the PIN screen after this much inactivity (0 = never)
  defaultPerStudent: 50,
  defaultSeconds: 15,
  questionCountPerModule: 10,
  moduleCount: 5,
  channel: 'aml-quiz-v1',
  offlineAfterMs: 12000,
  heartbeatMs: 4000,
  startCountdown: 5,            // seconds shown in the Quiz Room after the host presses Start
  dotGrid: {                    // background on the student join page + instructor login page only
    enabled: true, shape: 'circle', dotSize: 5, gap: 18, proximity: 140, strength: 0.5, bounce: 0.3,
    tension: 0.4, returnDuration: 1.4, shockRadius: 320, shockStrength: 5, swell: 0.25, stretch: 0.2,
    glow: 0.25, fade: 0.5, mouseInteraction: true, clickShock: true, intro: true,
    colors: {dark: {base: '#2a3a5a', active: '#ffffff'}, light: {base: '#c9d8f2', active: '#2563eb'}},
    colorCycle: true, cycleColors: ['#ef4444', '#eab308', '#22c55e', '#3b82f6'], cycleSeconds: 2   // red → yellow → green → blue
  }
};
const BANK = window.QUIZ_BANKS[CONFIG.module];
const QMAP = Object.fromEntries(BANK.questions.map(q => [q.id, q]));

/* =====================================================================
   UTILITIES
   ===================================================================== */
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const stripHtml = h => { const d = document.createElement('div'); d.innerHTML = h; return d.textContent; };
const now = () => Date.now();
const clock = t => t ? new Date(t).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'}) : '';
function hashStr(s){ let h = 2166136261; for (let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function mulberry32(a){ return function(){ a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function shuffle(arr, rnd){ for (let i = arr.length - 1; i > 0; i--){ const j = Math.floor(rnd() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }
function show(id){ document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id)); try { BG.screen(id); } catch (e) {} }

/* Build a student's paper: shuffle questions inside each module and shuffle options.
   Module order stays M1 through M5; the result is deterministic per USN and session code. */
function buildPaper(usn, code, n){
  const rnd = mulberry32(hashStr(usn.toUpperCase() + '|' + code + '|' + BANK.id));
  const modules = ['M1', 'M2', 'M3', 'M4', 'M5'];
  const picked = [];
  modules.forEach(module => {
    const questions = BANK.questions.filter(q => q.id.startsWith(module + '-'));
    const limit = Math.min(CONFIG.questionCountPerModule, questions.length);
    picked.push(...shuffle(questions.slice(), rnd).slice(0, limit));
  });
  const total = Math.min(n || picked.length, picked.length);
  return picked.slice(0, total).map(q => ({id: q.id, perm: shuffle([0, 1, 2, 3], rnd)}));
}

/* =====================================================================
   TRANSPORT  (swap this object for a WebSocket/HTTP client when the
   LAN server is added — the rest of the app only uses send/on)
   ===================================================================== */
/* =====================================================================
   ICONS — simple line icons (SVG), used instead of emoji so they look the same on every PC
   HTML:  <i data-icon="play"></i>     JS:  icon('play')
   ===================================================================== */
const ICONS = {
  play: '<path d="M6 4l14 8-14 8z"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 19h16"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>',
  flask: '<path d="M9 3h6M10 3v6l-5.5 9.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3M7 15h10"/>',
  refresh: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"/>',
  key: '<circle cx="8" cy="15" r="4.5"/><path d="M11.2 11.8L20 3M16 7l3 3M18.5 4.5l2 2"/>',
  megaphone: '<path d="M3 10v4l13 5V5zM16 9a3 3 0 0 1 0 6M7 15l1.5 5h3l-1-4"/>',
  list: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v2h6V3M9 10h6M9 14h6M9 18h4"/>',
  pin: '<path d="M12 21v-6M8 4h8l-1.5 6 3 3v2h-11v-2l3-3z"/>',
  alert: '<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17.5h.01"/>',
  snow: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17l17.4-10M9 4l3 2.5L15 4M9 20l3-2.5 3 2.5"/>',
  unlock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.7-1.5"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  expand: '<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>',
  pencil: '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>',
  chart: '<path d="M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  book: '<path d="M3 5a2 2 0 0 1 2-2h6v18H5a2 2 0 0 0-2 2zM21 5a2 2 0 0 0-2-2h-6v18h6a2 2 0 0 1 2 2z"/>',
  bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  resume: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l5.5-3.5z"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>'
};
function icon(n, cls){ return '<svg class="i' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[n] || '') + '</svg>'; }
document.querySelectorAll('[data-icon]').forEach(el => {
  if (el.tagName === 'I' && !el.className) el.outerHTML = icon(el.dataset.icon);     // bare <i data-icon> → the svg itself
  else el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));                 // containers (tiles, round badges) keep their box
});

const Net = (() => {
  const handlers = new Set();
  const emit = m => handlers.forEach(h => { try { h(m); } catch (e) { console.error(e); } });

  /* ---- LAN server mode (page opened from server.py): POST to send, Server-Sent Events to receive ---- */
  if (window.AML_SERVER){
    const role = document.body.dataset.role === 'host' ? 'host' : 'student';
    let es = null, up = false, busy = false; const q = [];
    const setUp = v => { up = v; document.body.classList.toggle('net-down', !v); if (v) flush(); };
    function flush(){
      if (busy || !up || !q.length) return;
      busy = true;
      fetch('/api/send', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(q[0]), credentials: 'same-origin'})
        .then(r => { if (r.status >= 500) throw new Error('server'); q.shift(); busy = false; flush(); })   // 4xx = rejected → drop
        .catch(() => { busy = false; setTimeout(flush, 1000); });                                          // offline → retry, keep order
    }
    return {
      available: true, server: true,
      send(msg){ if (msg.t === 'beat' && q.some(m => m.t === 'beat')) return; q.push(msg); if (q.length > 5000) q.shift(); flush(); },
      on(h){ handlers.add(h); return () => handlers.delete(h); },
      connect(since){
        if (es) return;
        es = new EventSource('/api/events?role=' + role + (since != null ? '&since=' + since : ''));
        es.onopen = () => setUp(true);
        es.onerror = () => setUp(false);            // EventSource reconnects by itself and resends Last-Event-ID
        es.onmessage = e => { try { emit(JSON.parse(e.data)); } catch (x) {} };
      },
      get online(){ return up; }
    };
  }

  /* ---- offline demo mode (double-clicked file / Live Server): tabs of one browser ---- */
  let ch = null;
  try { ch = new BroadcastChannel(CONFIG.channel); ch.onmessage = e => emit(e.data); } catch (e) {}
  return {
    available: !!ch, server: false,
    send(msg){ if (ch) ch.postMessage(msg); },
    on(h){ handlers.add(h); return () => handlers.delete(h); },
    connect(){}, online: true
  };
})();
/* answer key present in this browser? (false on students' PCs in server mode) */
const KEYS = BANK.questions.every(q => typeof q.a === 'number');

/* =====================================================================
   DOT GRID BACKGROUND (WebGL2, bg-dotgrid.js)
   - shown only on the student join page and the instructor login page
   - never reacts while the pointer is over a box (.card), the top bar, etc.
   - look & feel: edit CONFIG.dotGrid above; sleeps when nothing moves
   ===================================================================== */
const BG = (() => {
  const D = CONFIG.dotGrid, cv = $('#bg-dots');
  const IGNORE = '.card, .hbar, .banner, .theme-toggle';
  const ON_SCREENS = ['s-join', 's-hostlogin'];
  let g = null;
  try { localStorage.removeItem('aml-quiz-bg'); } catch (e) {}          // settings from the old Customize panel are no longer used
  const theme = () => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  const effective = () => { const c = D.colors[theme()]; return Object.assign({}, D, {baseColor: c.base, activeColor: c.active, ignore: IGNORE}); };
  const apply = () => { if (g) g.set(effective()); };
  function screen(id){ if (g) g.pause(!ON_SCREENS.includes(id)); }
  function init(){
    if (!D.enabled){ cv.style.display = 'none'; return; }
    try { g = window.DotGridBG ? DotGridBG.create(cv, effective()) : null; } catch (e) { g = null; }
    if (!g || !g.ok){ cv.style.display = 'none'; g = null; }          // no WebGL2 → plain background
    new MutationObserver(apply).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
    const cur = document.querySelector('.screen.on'); screen(cur ? cur.id : 's-join');
  }
  return {init, screen};
})();

/* =====================================================================
   THEME — the application uses the light theme only
   ===================================================================== */
(function(){
  document.documentElement.dataset.theme = 'light';
  try { localStorage.setItem('aml-quiz-theme', 'light'); } catch (e) {}
})();
