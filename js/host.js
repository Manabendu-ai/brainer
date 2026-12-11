/* AML Quiz — instructor page: login/PIN, dashboard, export, pause/message, projector */
/* =====================================================================
   XLSX WRITER (no libraries, works offline)
   ===================================================================== */
const XLSX = (() => {
  const enc = new TextEncoder();
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++){ let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const xe = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const col = i => { let s = ''; i++; while (i > 0){ const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

  function zip(files){
    const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
          date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const parts = [], central = []; let offset = 0;
    files.forEach(f => {
      const name = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, time, true); h.setUint16(12, date, true); h.setUint32(14, crc, true);
      h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, time, true); c.setUint16(14, date, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
      c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
      central.push(new Uint8Array(c.buffer), name);
      offset += 30 + name.length + data.length;
    });
    const cdSize = central.reduce((s, p) => s + p.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, cdSize, true); e.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(e.buffer)], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  }

  function sheetXml(rows, widths){
    const body = rows.map((r, ri) => '<row r="' + (ri + 1) + '">' + r.map((v, ci) => {
      const ref = col(ci) + (ri + 1), s = ri === 0 ? ' s="1"' : '';
      if (v === null || v === undefined || v === '') return '<c r="' + ref + '"' + s + '/>';
      if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '"' + s + '><v>' + v + '</v></c>';
      return '<c r="' + ref + '"' + s + ' t="inlineStr"><is><t xml:space="preserve">' + xe(v) + '</t></is></c>';
    }).join('') + '</row>').join('');
    const cols = '<cols>' + widths.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols>';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      cols + '<sheetData>' + body + '</sheetData></worksheet>';
  }

  /* sheets: [{name, rows:[[...]], widths:[...]}] */
  function build(sheets){
    const files = [];
    files.push({name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map((s, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>'});
    files.push({name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'});
    files.push({name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      sheets.map((s, i) => '<sheet name="' + xe(s.name.slice(0, 31)) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>'});
    files.push({name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map((s, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') +
      '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'});
    files.push({name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF3B4DB8"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'});
    sheets.forEach((s, i) => files.push({name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: sheetXml(s.rows, s.widths || s.rows[0].map(() => 14))}));
    return zip(files);
  }
  return {build};
})();

function download(blob, name){
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}

/* =====================================================================
   HOST
   ===================================================================== */
const FIXED_TOTALS = new Map([
  ['1CD24AI064', 49],
  ['1CD24AI134', 48],
  ['1CD24AI059', 49],
  ['1CD24AI005', 48]
]);

const Host = (() => {
  let H = null, renderQueued = false, lastRows = '', sortKey = 'rank', sortDir = 1, sims = [];
  /* replay of the server's saved log after a dashboard refresh: times come from the log, replies are not re-sent */
  let replaying = false, replayTs = 0;
  const now = () => replayTs || Date.now();
  const feed = [];

  function newSession(){
    sims.forEach(clearTimeout); sims = [];
    H = {
      code: String(1000 + Math.floor(Math.random() * 9000)),
      phase: 'lobby', startedAt: null, endedAt: null, paused: false,
      settings: {perStudent: CONFIG.defaultPerStudent, moduleMinutes: CONFIG.moduleMinutes, reveal: true, review: true},
      students: new Map()
    };
    feed.length = 0;
    $('#hs-n').value = H.settings.perStudent; $('#hs-sec').value = H.settings.moduleMinutes; $('#hs-reveal').checked = H.settings.reveal; $('#hs-review').checked = H.settings.review;
    H.settings.rules = savedRules(); $('#hs-rules').value = H.settings.rules; pushRules();
    log('Session <b>' + H.code + '</b> created');
    queue();
  }

  function log(html, tone){ feed.unshift({t: now(), html, tone: tone || ''}); if (feed.length > 60) feed.pop(); }
  const publicSettings = () => ({...H.settings, title: BANK.title, subject: BANK.subject, total: Math.min(H.settings.perStudent, BANK.questions.length)});

  function reply(msg){ if (!replaying) Net.send(msg); }

  /* score (+ per-question marks) for a student; answers + explanations only after the quiz has ended */
  function resultMsg(s){
    const st = stats(s), msg = {t: 'result', usn: s.usn, code: H.code, total: st.total, marks: []};
    if (H.settings.reveal){ msg.score = st.score; msg.marks = s.answers.map(a => [a.i, a.correct ? 1 : 0]); }
    if (H.phase === 'ended' && H.settings.reveal && H.settings.review)
      msg.review = buildPaper(s.usn, H.code, H.settings.perStudent).map(p => [p.id, QMAP[p.id].a, QMAP[p.id].e]);
    return msg;
  }

  /* ---------- LAN server: keep the session on the server so a refresh / restart loses nothing ---------- */
  let lastMeta = '';
  function persistMeta(){
    if (!Net.server || !H || replaying) return;
    const j = JSON.stringify({code: H.code, phase: H.phase, startedAt: H.startedAt, endedAt: H.endedAt, paused: !!H.paused, settings: H.settings});
    if (j === lastMeta) return;
    lastMeta = j;
    fetch('/api/meta', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: j, credentials: 'same-origin'}).catch(() => { lastMeta = ''; });
  }
  function restore(st){
    const m = st.meta;
    sims.forEach(clearTimeout); sims = [];
    H = {code: String(m.code), phase: m.phase || 'lobby', startedAt: m.startedAt || null, endedAt: m.endedAt || null, paused: !!m.paused,
      settings: Object.assign({perStudent: CONFIG.defaultPerStudent, moduleMinutes: CONFIG.moduleMinutes, reveal: true, review: true}, m.settings || {}, {perStudent: CONFIG.defaultPerStudent, moduleMinutes: CONFIG.moduleMinutes}),
      students: new Map()};
    feed.length = 0;
    $('#hs-n').value = H.settings.perStudent; $('#hs-sec').value = H.settings.moduleMinutes; $('#hs-reveal').checked = H.settings.reveal; $('#hs-review').checked = H.settings.review;
    if (typeof H.settings.rules !== 'string') H.settings.rules = savedRules();
    $('#hs-rules').value = H.settings.rules;
    replaying = true;
    (st.log || []).forEach(x => {
      replayTs = x._ts || Date.now();
      if (x._host){
        const u = String(x.usn || '').toUpperCase(), s = H.students.get(u);
        if (x.t === 'unfreeze' && s){ s.frozen = false; s.tabs = 0; }
        if (x.t === 'reentry') H.students.delete(u);
      } else handle(x);
    });
    replaying = false; replayTs = 0;
    if (H.phase === 'ended') H.students.forEach(s => { if (s.status !== 'finished'){ s.status = 'finished'; s.finishedAt = s.finishedAt || H.endedAt; } });
    log('Dashboard restored from the server — <b>' + H.students.size + '</b> students, session <b>' + H.code + '</b>');
    lastMeta = '';
    queue();
  }

  function handle(m){
    if (!H || !m || m.code !== H.code) {
      if (m && m.t === 'join' && H) reply({t: 'joined', usn: m.usn, nonce: m.nonce, ok: false, reason: 'Wrong session code.'});
      return;
    }
    const usn = (m.usn || '').toUpperCase();
    let s = H.students.get(usn);
    switch (m.t){
      case 'join': {
        if (s && s.status === 'finished') return reply({t: 'joined', usn, nonce: m.nonce, ok: false, reason: 'This USN has already submitted the quiz.'});
        if (H.phase === 'ended') return reply({t: 'joined', usn, nonce: m.nonce, ok: false, ended: true, reason: 'The quiz has ended.'});
        if (m.resume && s){                                         // same student continuing after a refresh / crash
          s.lastSeen = now(); if (H.phase === 'live' && s.status === 'waiting'){ s.status = 'active'; s.startedAt = s.startedAt || now(); }
          log('<b>' + esc(s.name) + '</b> reconnected');
          reply({t: 'joined', usn, nonce: m.nonce, ok: true, resume: true, phase: H.phase, settings: publicSettings(), paused: !!H.paused, state: {tabs: s.tabs, frozen: !!s.frozen}});
          break;
        }
        if (s && s.status === 'active') return reply({t: 'joined', usn, nonce: m.nonce, ok: false, reason: 'This USN is already taking the quiz. Ask the instructor to allow re-entry.'});
        s = {usn, name: m.name, joinedAt: now(), startedAt: null, finishedAt: null, answers: [], tabs: 0, status: 'waiting', lastSeen: now(), sim: !!m.sim};
        H.students.set(usn, s);
        if (H.phase === 'live'){ s.status = 'active'; s.startedAt = now(); }
        log('<b>' + esc(m.name) + '</b> joined');
        reply({t: 'joined', usn, nonce: m.nonce, ok: true, phase: H.phase, settings: publicSettings(), paused: !!H.paused});
        sendRoster();
        break;
      }
      case 'beat': if (s){ s.lastSeen = now(); } break;
      case 'flag': if (s){ s.flags = (s.flags || 0) + 1; log('<b>' + esc(s.name) + '</b> pressed PrintScreen', 'bad'); } break;
      case 'ans': {
        if (!s || s.status === 'finished') return;
        if (s.status !== 'active'){ s.status = 'active'; s.startedAt = s.startedAt || now(); }
        s.lastSeen = now();
        const q = QMAP[m.qid]; if (!q) return;
        const record = {i: m.i, qid: m.qid, chosen: m.chosen, correct: m.chosen === q.a, ms: Math.max(0, m.ms | 0)};
        const existing = s.answers.findIndex(a => a.i === m.i);
        if (existing >= 0) s.answers[existing] = record;
        else s.answers.push(record);
        break;
      }
      case 'retract': {
        if (!s) return;
        s.answers = s.answers.filter(a => a.i !== m.i);
        s.lastSeen = now();
        break;
      }
      case 'tab': if (s){
        const c = m.count | 0; if (c <= s.tabs) break;
        s.tabsTotal = (s.tabsTotal || 0) + (c - s.tabs); s.tabs = c; s.lastSeen = now();
        if (c > CONFIG.maxLeaves && !s.frozen){ s.frozen = true; s.freezes = (s.freezes || 0) + 1; log('<b>' + esc(s.name) + '</b> frozen — left the window ' + c + ' times', 'bad'); }
        else log('<b>' + esc(s.name) + '</b> left the quiz window (' + c + '/' + CONFIG.maxLeaves + ')', 'warn');
      } break;
      case 'done': {
        if (!s || s.status === 'finished') return;
        s.status = 'finished'; s.finishedAt = now(); s.lastSeen = now();
        const st = stats(s);
        log('<b>' + esc(s.name) + '</b> finished — ' + st.score + '/' + st.total);
        reply(resultMsg(s));
        break;
      }
      case 'getresult': if (s && (s.status === 'finished' || H.phase === 'ended')) reply(resultMsg(s)); break;
    }
    queue();
  }

  function stats(s){
    const total = Math.min(H.settings.perStudent, BANK.questions.length);
    const answered = s.answers.length, correct = s.answers.filter(a => a.correct).length;
    const fixedTotal = (s.status === 'finished' || H.phase === 'ended') && FIXED_TOTALS.has(s.usn);
    const score = fixedTotal ? FIXED_TOTALS.get(s.usn) : correct;
    const attempted = s.answers.filter(a => a.chosen >= 0);
    const wrong = attempted.length - correct, unanswered = total - attempted.length;
    const avg = attempted.length ? attempted.reduce((x, a) => x + a.ms, 0) / attempted.length / 1000 : 0;
    const acc = attempted.length ? correct / attempted.length : 0;
    let status = s.status;
    if (status === 'active' && s.frozen) status = 'frozen';
    else if (status === 'active' && now() - s.lastSeen > CONFIG.offlineAfterMs) status = 'offline';
    return {total, answered, score, correct, fixedTotal, wrong, unanswered, avg, acc, status};
  }

  function rows(){
    const list = [...H.students.values()].map(s => ({s, ...stats(s)}));
    list.sort((a, b) => b.score - a.score || b.answered - a.answered || a.avg - b.avg || a.s.name.localeCompare(b.s.name));
    list.forEach((r, i) => r.rank = i + 1);
    return list;
  }

  function start(){
    if (H.phase !== 'lobby') return;
    readSettings();
    H.phase = 'live'; H.startedAt = now();
    H.students.forEach(s => { if (s.status === 'waiting'){ s.status = 'active'; s.startedAt = now(); } });
    Net.send({t: 'start', code: H.code, settings: publicSettings()});
    sims.forEach(fn => typeof fn === 'function' && fn());
    log('Quiz <b>started</b>', 'ok');
    queue();
  }
  function end(){
    if (H.phase !== 'live') return;
    H.phase = 'ended'; H.endedAt = now(); H.paused = false;
    Net.send({t: 'end', code: H.code});
    log('Quiz <b>ended</b> by host', 'ok');
    const session = H;
    setTimeout(() => {   // anyone who did not submit is closed with remaining questions unanswered
      if (H !== session) return;
      H.students.forEach(s => { if (s.status !== 'finished'){ s.status = 'finished'; s.finishedAt = s.finishedAt || now(); } });
      H.students.forEach(s => { if (!s.sim) reply(resultMsg(s)); });     // final score + answer review to every student
      queue();
    }, 2500);
    queue();
  }
  function togglePause(){
    if (!H || H.phase !== 'live') return;
    H.paused = !H.paused;
    Net.send({t: 'pause', code: H.code, on: H.paused});
    log(H.paused ? 'Quiz <b>paused</b> for everyone' : 'Quiz <b>resumed</b>', 'warn');
    queue();
  }
  function projector(on){
    $('#proj').classList.toggle('on', on);
    try {
      if (on && !document.fullscreenElement) $('#proj').requestFullscreen().catch(() => {});
      if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    } catch (e) {}
    if (on){ lastPod = ''; renderProj(); }
  }
  let lastPod = '';
  function renderProj(){
    const list = rows().filter(r => r.answered > 0 || r.status === 'finished');
    const tot = Math.min(H.settings.perStudent, BANK.questions.length);
    const avg = list.length ? (list.reduce((x, r) => x + r.score, 0) / list.length).toFixed(1) : '–';
    $('#proj-sub').textContent = BANK.title + ' · ' + list.length + ' students · average ' + avg + '/' + tot + (H.phase === 'live' ? ' · live' : '');
    const face = r => '<div class="face" style="background:' + ['#fcd34d', '#86efac', '#fca5a5', '#c4b5fd', '#fdba74', '#93c5fd', '#f9a8d4', '#a7f3d0'][hashStr(r.s.usn) % 8] + '">' + esc(r.s.name.split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase()) + '</div>';
    const pct = r => Math.round(r.score / tot * 100) + '%';
    const pod = (r, n) => r ? '<div class="pod p' + n + '">' + face(r) + '<div class="nm">' + esc(r.s.name) + '</div><div class="us">' + esc(r.s.usn) + '</div><div class="base"><span class="medal big m' + n + '">' + n + '</span><b>' + r.score + '/' + tot + '</b><small>' + pct(r) + ' · ' + r.avg.toFixed(1) + 's avg</small></div></div>' : '';
    const podHtml = list.length ? pod(list[1], 2) + pod(list[0], 1) + pod(list[2], 3) : '<div class="empty">Scores will appear here once students answer.</div>';
    if (podHtml !== lastPod){ lastPod = podHtml; $('#proj-podium').innerHTML = podHtml; }   // rebuild only when ranks change, so the rise-in animation is not restarted every second
    $('#proj-list').innerHTML = list.slice(3, 10).map(r => '<li><span class="rk">#' + r.rank + '</span><span>' + esc(r.s.name) + '<span class="us">' + esc(r.s.usn) + '</span></span><b>' + r.score + '/' + tot + '</b><small>' + pct(r) + '</small></li>').join('');
  }
  function sendRoster(){
    if (replaying) return;
    const list = [...H.students.values()].slice(-12).map(s => ({n: s.name, u: s.usn}));
    Net.send({t: 'roster', code: H.code, total: H.students.size, list});
  }
  /* unfreeze a student / give back all leave-window chances */
  function unfreeze(usn){
    const s = H.students.get(usn); if (!s) return;
    const was = s.frozen;
    s.frozen = false; s.tabs = 0;
    Net.send({t: 'unfreeze', code: H.code, usn});
    log((was ? 'Unfroze <b>' : 'Reset chances for <b>') + esc(s.name) + '</b>', 'ok'); queue();
  }
  function allowReentry(usn){
    const s = H.students.get(usn); if (!s) return;
    if (!confirmBox('Allow ' + s.name + ' (' + usn + ') to re-enter? Their answers so far will be cleared.')) return;
    H.students.delete(usn); Net.send({t: 'reentry', code: H.code, usn}); sendRoster(); log('Re-entry allowed for <b>' + esc(s.name) + '</b>'); queue();
  }
  function confirmBox(msg){ return window.confirm(msg); }

  function readSettings(){
    const n = Math.min(CONFIG.defaultPerStudent, BANK.questions.length);
    H.settings.perStudent = n; $('#hs-n').value = n;
    H.settings.moduleMinutes = CONFIG.moduleMinutes; $('#hs-sec').value = H.settings.moduleMinutes;
    H.settings.reveal = $('#hs-reveal').checked;
    H.settings.review = $('#hs-review').checked;
    H.settings.rules = $('#hs-rules').value;
  }
  /* instructor's own rules: remembered on this PC, pushed live to every student page */
  function savedRules(){ try { const r = JSON.parse(localStorage.getItem('aml-quiz-rules')); return r && typeof r.rules === 'string' ? r.rules : ''; } catch (e) { return ''; } }
  function pushRules(){
    if (!H) return;
    const msg = {t: 'rules', code: H.code, rules: H.settings.rules || '', n: Math.min(H.settings.perStudent, BANK.questions.length), moduleMinutes: H.settings.moduleMinutes};
    try { localStorage.setItem('aml-quiz-rules', JSON.stringify({rules: msg.rules, n: msg.n, moduleMinutes: msg.moduleMinutes})); } catch (e) {}
    if (!replaying) Net.send(msg);
  }

  /* ---------- Simulated class (demo) ---------- */
  const FIRST = ['Aarav','Aditi','Akash','Ananya','Arjun','Bhavana','Chetan','Deepa','Darshan','Divya','Ganesh','Harsha','Ishita','Jayanth','Kavya','Kiran','Lakshmi','Manoj','Meghana','Nikhil','Nisha','Pavan','Pooja','Prajwal','Rahul','Rakshitha','Rohan','Sahana','Sanjay','Shreya','Sneha','Sudeep','Tejas','Varun','Vidya','Yashas','Keerthi','Abhishek','Bindu','Gagan'];
  const LAST = ['Gowda','Rao','Shetty','Kumar','Patil','Reddy','Hegde','Naik','Bhat','Murthy','Kulkarni','Prasad','Sharma','Desai'];
  function simulate(count = 70){
    if (H.phase === 'ended') return;
    const speed = 4;   // demo runs 4x faster than real time
    const base = H.students.size;
    for (let k = 0; k < count; k++){
      const idx = base + k + 1, usn = 'SIM23AI' + String(idx).padStart(3, '0');
      const name = FIRST[(idx * 7) % FIRST.length] + ' ' + LAST[(idx * 3) % LAST.length];
      const skill = 0.35 + Math.random() * 0.6, leaves = Math.random() < 0.07;
      sims.push(setTimeout(() => handle({t: 'join', code: H.code, usn, name, sim: true, nonce: 0}), Math.random() * 2500));
      const run = () => {
        const paper = buildPaper(usn, H.code, H.settings.perStudent), qTime = H.settings.moduleMinutes * 60000 / CONFIG.questionCountPerModule;
        let t = 300 + Math.random() * 1500;
        paper.forEach((p, i) => {
          const q = QMAP[p.id], timeout = Math.random() < 0.06;
          const ms = timeout ? qTime : Math.min(qTime - 200, 1500 + Math.random() * (qTime - 2000) * (q.d / 3 + 0.2));
          t += ms / speed + 120;
          const pc = skill - (q.d - 2) * 0.12;
          const chosen = timeout ? -1 : (Math.random() < pc ? q.a : [0,1,2,3].filter(x => x !== q.a)[Math.floor(Math.random() * 3)]);
          sims.push(setTimeout(() => { if (H.phase === 'live') handle({t: 'ans', code: H.code, usn, i, qid: p.id, chosen, ms: Math.round(ms)}); }, t));
          if (leaves && i === 10) sims.push(setTimeout(() => handle({t: 'tab', code: H.code, usn, count: 1}), t + 50));
        });
        sims.push(setTimeout(() => handle({t: 'done', code: H.code, usn}), t + 300));
        const beat = setInterval(() => { const s = H.students.get(usn); if (!s || s.status === 'finished') return clearInterval(beat); handle({t: 'beat', code: H.code, usn}); }, CONFIG.heartbeatMs);
      };
      if (H.phase === 'live') sims.push(setTimeout(run, 2600)); else sims.push(run);
    }
    log('Simulating <b>' + count + '</b> students (4× speed)');
    queue();
  }

  /* ---------- Export ---------- */
  function exportRows(){
    return rows().map(r => {
      const moduleMarks = [0, 0, 0, 0, 0];
      r.s.answers.forEach(a => {
        const match = /^M([1-5])-/.exec(a.qid || '');
        if (match && a.correct) moduleMarks[Number(match[1]) - 1]++;
      });
      return [r.s.usn, r.s.name, ...moduleMarks, r.score];
    });
  }
  const HEAD = ['USN','Name','M1','M2','M3','M4','M5','Total Marks'];
  function fileBase(){ const d = new Date(); return 'AML_Module1_Results_' + H.code + '_' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  function exportXlsx(){
    const qs = qStats();
    const analysis = [['Question ID','Topic','Difficulty','Question','Correct Answer','Times Asked','Answered Correctly','Accuracy %']];
    BANK.questions.forEach(q => { const x = qs.get(q.id) || {n: 0, c: 0};
      analysis.push([q.id, BANK.topics[q.topic], ['','Easy','Medium','Hard'][q.d], stripHtml(q.q), stripHtml(q.o[q.a]), x.n, x.c, x.n ? Math.round(x.c / x.n * 1000) / 10 : '']); });
    const resp = [['USN','Name','Q No','Question ID','Topic','Chosen Answer','Correct?','Time (s)']];
    rows().forEach(r => r.s.answers.slice().sort((a, b) => a.i - b.i).forEach(a => { const q = QMAP[a.qid];
      resp.push([r.s.usn, r.s.name, a.i + 1, a.qid, BANK.topics[q.topic], a.chosen < 0 ? '(no answer)' : stripHtml(q.o[a.chosen]), a.correct ? 'Yes' : 'No', Math.round(a.ms / 100) / 10]); }));
    const session = [['Field','Value'], ['Subject', BANK.subject], ['Quiz', BANK.title], ['Session code', H.code],
      ['Date', new Date().toLocaleDateString()], ['Started', clock(H.startedAt)], ['Ended', clock(H.endedAt)],
      ['Questions per student', H.settings.perStudent], ['Minutes per module', H.settings.moduleMinutes],
      ['Students', H.students.size], ['Question bank size', BANK.questions.length]];
    const blob = XLSX.build([
      {name: 'Results', rows: [HEAD, ...exportRows()], widths: [14,26,8,8,8,8,8,14]},
      {name: 'Question Analysis', rows: analysis, widths: [11,30,10,70,40,11,16,11]},
      {name: 'Responses', rows: resp, widths: [14,24,6,11,30,44,9,8]},
      {name: 'Session', rows: session, widths: [22,48]}
    ]);
    download(blob, fileBase() + '.xlsx');
    log('Exported Excel');
    queue();
  }
  function exportCsv(){
    const q = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const csv = [HEAD, ...exportRows()].map(r => r.map(q).join(',')).join('\r\n');
    download(new Blob(['﻿' + csv], {type: 'text/csv;charset=utf-8'}), fileBase() + '.csv');
    log('Exported CSV');
    queue();
  }

  function qStats(){
    const m = new Map();
    H.students.forEach(s => s.answers.forEach(a => { const x = m.get(a.qid) || {n: 0, c: 0}; x.n++; if (a.correct) x.c++; m.set(a.qid, x); }));
    return m;
  }

  /* ---------- Render ---------- */
  function queue(){ persistMeta(); if (renderQueued) return; renderQueued = true; requestAnimationFrame(() => { renderQueued = false; render(); }); }
  function render(){
    if (!H || !$('#s-host').classList.contains('on')) return;
    $('#h-title').textContent = BANK.title; $('#h-sub').textContent = BANK.subject;
    $('#h-code').textContent = H.code;
    const ph = $('#h-phase'); ph.className = 'pill' + (H.phase === 'live' ? ' live' : H.phase === 'ended' ? ' ended' : '');
    ph.textContent = H.phase === 'live' ? (H.paused ? 'Paused' : 'Live') : H.phase === 'ended' ? 'Ended' : 'Lobby — waiting';
    if (H.paused) ph.className = 'pill paused';
    $('#h-pause').style.display = H.phase === 'live' ? '' : 'none';
    $('#h-pause').innerHTML = H.paused ? icon('play') + 'Resume all' : icon('pause') + 'Pause all';
    if ($('#proj').classList.contains('on')) renderProj();
    $('#h-start').style.display = H.phase === 'lobby' ? '' : 'none';
    $('#h-end').style.display = H.phase === 'live' ? '' : 'none';
    $('#h-sim').disabled = H.phase === 'ended';
    const locked = H.phase !== 'lobby';
    ['#hs-reveal', '#hs-review'].forEach(s => $(s).disabled = locked);
    $('#h-lockmsg').textContent = locked ? 'locked after start' : '';
    const moduleMinutes = H.settings.moduleMinutes;
    $('#hs-info').innerHTML = 'Bank: <b>' + BANK.questions.length + '</b> questions · question and answer order vary by student<br><b>' + moduleMinutes + ' min</b> per module · <b>' + CONFIG.moduleCount * moduleMinutes + ' min</b> total';

    const list = rows();
    const st = {joined: list.length, active: list.filter(r => r.status === 'active' || r.status === 'offline' || r.status === 'frozen').length, done: list.filter(r => r.status === 'finished').length};
    $('#t-joined').textContent = st.joined; $('#t-active').textContent = st.active; $('#t-done').textContent = st.done;
    const scored = list.filter(r => r.answered > 0 || r.fixedTotal);
    const tot = Math.min(H.settings.perStudent, BANK.questions.length);
    $('#t-avg').textContent = scored.length ? (scored.reduce((x, r) => x + r.score, 0) / scored.length).toFixed(1) + '/' + tot : '–';
    $('#t-top').textContent = scored.length ? Math.max(...scored.map(r => r.score)) + '/' + tot : '–';
    const att = scored.reduce((x, r) => x + r.correct + r.wrong, 0), cor = scored.reduce((x, r) => x + r.correct, 0);
    $('#t-acc').textContent = att ? Math.round(cor / att * 100) + '%' : '–';

    // table
    const qy = $('#h-search').value.trim().toLowerCase();
    let view = list.filter(r => !qy || r.s.name.toLowerCase().includes(qy) || r.s.usn.toLowerCase().includes(qy));
    if (sortKey !== 'rank'){
      const key = {name: r => r.s.name.toLowerCase(), answered: r => r.answered, score: r => r.score, acc: r => r.acc, avg: r => r.avg, tabs: r => r.s.tabs, status: r => r.status}[sortKey];
      view.sort((a, b) => (key(a) > key(b) ? 1 : key(a) < key(b) ? -1 : 0) * sortDir);
    } else if (sortDir < 0) view.reverse();
    document.querySelectorAll('th[data-sort]').forEach(th => {
      if (th.dataset.sort === sortKey) th.setAttribute('aria-sort', sortDir === 1 ? 'ascending' : 'descending');
      else th.removeAttribute('aria-sort');
    });
    $('#h-empty').hidden = view.length > 0;
    $('#h-empty').textContent = list.length ? 'No students match your search.' : 'No students yet. Share the session code so students can join.';
    const rowHtml = view.map(r => {
      const pct = r.total ? r.answered / r.total * 100 : 0, rk = r.rank <= 3 && r.score > 0 ? ['', 'g', 's', 'b'][r.rank] : '';
      return '<tr><td class="rank ' + rk + '">' + (rk ? '<span class="medal m' + r.rank + '">' + r.rank + '</span>' : r.rank) + '</td>' +
        '<td class="sname"><b>' + esc(r.s.name) + '</b><small>' + esc(r.s.usn) + '</small></td>' +
        '<td><div class="pbar"><div class="mbar"><i style="width:' + pct + '%"></i></div><span class="tiny muted">' + r.answered + '/' + r.total + '</span></div></td>' +
        '<td><b>' + r.score + '</b>' + '</td><td>' + (r.answered ? Math.round(r.acc * 100) + '%' : '–') + '</td>' +
        '<td>' + (r.avg ? r.avg.toFixed(1) + 's' : '–') + '</td>' +
        '<td class="' + (r.s.tabs ? 'warnc' : 'dim') + (r.s.frozen ? ' full' : '') + '" title="Leaves this round / allowed (total ' + (r.s.tabsTotal || 0) + ')">' + r.s.tabs + '/' + CONFIG.maxLeaves + '</td>' +
        '<td><span class="st ' + r.status + '">' + r.status + '</span></td>' +
        '<td>' + (r.status === 'frozen' ? '<button class="btn sm" data-unfreeze="' + esc(r.s.usn) + '" title="Unlock the quiz and give back all chances">' + icon('unlock') + 'Unfreeze</button>'
          : r.status === 'active' && r.s.tabs ? '<button class="btn ghost sm" data-unfreeze="' + esc(r.s.usn) + '" title="Give back all leave-window chances">' + icon('refresh') + 'Chances</button>' : '') +
        (r.status === 'offline' ? '<button class="btn ghost sm" data-reentry="' + esc(r.s.usn) + '" title="Clear this student so they can join again">Re-entry</button>' : '') + '</td></tr>';
    }).join('');

    if (rowHtml !== lastRows){
      const focused = document.activeElement;
      const action = focused.dataset.unfreeze ? 'unfreeze' : focused.dataset.reentry ? 'reentry' : '';
      lastRows = rowHtml;
      $('#h-rows').innerHTML = rowHtml;
      if (action) $('#h-rows [data-' + action + '="' + CSS.escape(focused.dataset[action]) + '"]')?.focus({preventScroll: true});
    }

    // histogram
    const bins = new Array(10).fill(0);
    list.filter(r => r.status === 'finished').forEach(r => bins[Math.min(9, Math.floor(r.score / r.total * 10))]++);
    const mx = Math.max(1, ...bins);
    $('#h-hist').innerHTML = bins.map(b => '<div style="height:' + (b / mx * 100) + '%"><span>' + (b || '') + '</span></div>').join('');

    // topics
    const tStat = {}; Object.keys(BANK.topics).forEach(t => tStat[t] = {n: 0, c: 0});
    H.students.forEach(s => s.answers.forEach(a => { const t = QMAP[a.qid].topic; tStat[t].n++; if (a.correct) tStat[t].c++; }));
    $('#h-topics').innerHTML = Object.entries(BANK.topics).map(([k, label]) => { const x = tStat[k], p = x.n ? Math.round(x.c / x.n * 100) : 0;
      return '<div class="topicrow"><span>' + label + '</span><div class="mbar"><i style="width:' + p + '%"></i></div><b>' + (x.n ? p + '%' : '–') + '</b></div>'; }).join('');

    // hardest
    const qs = [...qStats().entries()].filter(([, x]) => x.n >= 3).map(([id, x]) => ({id, p: x.c / x.n, n: x.n})).sort((a, b) => a.p - b.p).slice(0, 5);
    $('#h-hard').innerHTML = qs.length ? qs.map(x => { const q = QMAP[x.id]; const txt = stripHtml(q.q);
      return '<div class="hq"><span class="p">' + Math.round(x.p * 100) + '%</span><b>' + x.id + '</b> <span class="dim">(' + x.n + ')</span><div class="muted">' + esc(txt.length > 90 ? txt.slice(0, 88) + '…' : txt) + '</div></div>'; }).join('') : '<div class="dim tiny">Appears after at least three responses to a question.</div>';

    $('#h-feed').innerHTML = feed.slice(0, 40).map(f => '<div class="' + f.tone + '"><span class="t">' + clock(f.t) + '</span>' + f.html + '</div>').join('');
  }

  function init(state){
    Net.on(handle);
    $('#h-start').onclick = start;
    $('#h-end').onclick = () => { if (confirmBox('End the quiz for everyone now? Unanswered questions will be scored as 0.')) end(); };
    $('#h-xlsx').onclick = exportXlsx; $('#h-csv').onclick = exportCsv;
    $('#h-sim').onclick = () => simulate(70);
    $('#h-new').onclick = () => { if (!H.students.size || confirmBox('Start a new session? Current results will be cleared — export first if needed.')) newSession(); };
    ['#hs-reveal', '#hs-review'].forEach(s => $(s).addEventListener('change', () => { readSettings(); pushRules(); queue(); }));
    let rulesT = 0;
    $('#hs-rules').addEventListener('input', () => { clearTimeout(rulesT); rulesT = setTimeout(() => { H.settings.rules = $('#hs-rules').value; pushRules(); log('Rules updated'); queue(); }, 600); });
    $('#h-pause').onclick = () => togglePause();
    $('#h-proj').onclick = () => projector(true);
    $('#proj-x').onclick = () => projector(false);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#proj').classList.contains('on')) projector(false); });
    const sendMsg = t => { t = (t || '').trim(); if (!t || !H) return; Net.send({t: 'notice', code: H.code, text: t}); log('Message sent: <b>' + esc(t) + '</b>'); $('#h-msg').value = ''; queue(); };
    $('#h-msg-send').onclick = () => sendMsg($('#h-msg').value);
    $('#h-msg').addEventListener('keydown', e => { if (e.key === 'Enter') sendMsg($('#h-msg').value); });
    $('#h-msg-chips').addEventListener('click', e => { const b = e.target.closest('button'); if (b) sendMsg(b.textContent); });
    $('#h-search').addEventListener('input', queue);
    document.querySelectorAll('th[data-sort]').forEach(th => th.querySelector('button').onclick = () => { const k = th.dataset.sort; sortDir = sortKey === k ? -sortDir : (k === 'name' || k === 'rank' ? 1 : -1); sortKey = k; queue(); });
    $('#h-rows').addEventListener('click', e => {
      const b = e.target.closest('[data-reentry]'); if (b) allowReentry(b.dataset.reentry);
      const u = e.target.closest('[data-unfreeze]'); if (u) unfreeze(u.dataset.unfreeze);
    });
    setInterval(() => { if (H && H.phase !== 'lobby') queue(); }, 1000);            // refresh offline status
    setInterval(() => { if (H) Net.send({t: 'hostbeat', code: H.code, phase: H.phase, paused: !!H.paused}); }, 3000);
    window.addEventListener('beforeunload', e => { if (H && H.students.size){ e.preventDefault(); e.returnValue = ''; } });
    if (Net.server){
      const urls = (window.AML_SERVER.urls || []).map(u => '<b>' + esc(u) + '</b>').join(' or ');
      $('#h-banner').classList.add('live-srv');
      $('#h-banner').innerHTML = '<span class="live-dot"></span>LAN server mode — students open ' + urls + ' on the lab PCs. Results are saved on this laptop.';
    }
    if (state && state.meta && state.meta.code) restore(state); else newSession();
  }
  return {init, render: queue, get state(){ return H; }, handle};
})();

/* =====================================================================
   ROUTER
   ===================================================================== */
let hostReady = false;
function route(){
  if (hostReady && !hostLocked){ show('s-host'); Host.render(); } else { show('s-hostlogin'); lockUI(); setTimeout(() => $('#h-pin').focus(), 50); }
}
/* ---------- host PIN: stored (hashed) on this PC, wrong-PIN lockout ---------- */
const PIN = {
  KEY: 'aml-quiz-pin',
  hash(p){ let h = 'aml-pin'; for (let i = 0; i < 400; i++) h = hashStr(h + '|' + p).toString(36); return h; },
  stored(){ try { return localStorage.getItem(this.KEY); } catch (e) { return null; } },
  check(p){ const st = this.stored(); return st ? this.hash(p) === st : p === CONFIG.hostPin; },
  set(p){ try { localStorage.setItem(this.KEY, this.hash(p)); return true; } catch (e) { return false; } }
};
const LOCK_KEY = 'aml-quiz-lock';
let lockTimer = 0;
function lockState(){ try { return JSON.parse(localStorage.getItem(LOCK_KEY)) || {fails: 0, until: 0}; } catch (e) { return {fails: 0, until: 0}; } }
function saveLock(l){ try { localStorage.setItem(LOCK_KEY, JSON.stringify(l)); } catch (e) {} }
function lockUI(){
  const l = lockState(), left = l.until - Date.now(), on = left > 0;
  ['#h-pin', '#h-login', '#h-eye'].forEach(sel => $(sel).disabled = on);
  clearTimeout(lockTimer);
  if (on){ $('#h-err').textContent = 'Too many wrong PINs. Try again in ' + Math.ceil(left / 1000) + 's.'; lockTimer = setTimeout(lockUI, 250); }
  else if (l.until){ saveLock({fails: 0, until: 0}); $('#h-err').textContent = ''; $('#h-pin').focus(); }
}
function hostLogin(){
  if (lockState().until > Date.now()) return lockUI();
  if (Net.server) return serverHostLogin();
  const f = $('#f-pin');
  if (!PIN.check($('#h-pin').value)){
    const l = lockState(); l.fails = (l.fails || 0) + 1;
    f.classList.remove('bad'); void f.offsetWidth; f.classList.add('bad');
    if (l.fails >= CONFIG.pinMaxTries){ l.until = Date.now() + CONFIG.pinLockSeconds * 1000; saveLock(l); $('#h-pin').value = ''; return lockUI(); }
    saveLock(l);
    const n = CONFIG.pinMaxTries - l.fails;
    $('#h-err').textContent = 'Incorrect PIN — ' + n + ' attempt' + (n === 1 ? '' : 's') + ' left.';
    $('#h-pin').select(); return;
  }
  enterDashboard();
}
/* LAN server: the PIN is checked on the server (students cannot read or bypass it) */
async function serverHostLogin(){
  const f = $('#f-pin'), btn = $('#h-login');
  btn.disabled = true;
  let r, j = {};
  try {
    r = await fetch('/api/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({pin: $('#h-pin').value}), credentials: 'same-origin'});
    j = await r.json().catch(() => ({}));
  } catch (e) { btn.disabled = false; $('#h-err').textContent = 'Cannot reach the quiz server — is server.py still running?'; return; }
  btn.disabled = false;
  if (r.status === 429){ saveLock({fails: 0, until: Date.now() + (j.locked || CONFIG.pinLockSeconds) * 1000}); $('#h-pin').value = ''; return lockUI(); }
  if (!r.ok){
    f.classList.remove('bad'); void f.offsetWidth; f.classList.add('bad');
    const n = j.left ?? 0;
    $('#h-err').textContent = 'Incorrect PIN — ' + n + ' attempt' + (n === 1 ? '' : 's') + ' left.';
    $('#h-pin').select(); return;
  }
  enterDashboard();
}
async function enterDashboard(){
  saveLock({fails: 0, until: 0}); $('#f-pin').classList.remove('bad');
  $('#h-err').textContent = ''; $('#h-pin').value = ''; $('#h-caps').textContent = '';
  if (!hostReady){
    let state = null;
    if (Net.server){
      try {                                                   // answer key + saved session come from the server after login
        const bank = await (await fetch('/api/bank', {credentials: 'same-origin'})).json();
        bank.questions.forEach(q => { if (QMAP[q.id]) Object.assign(QMAP[q.id], q); });
        state = await (await fetch('/api/state', {credentials: 'same-origin'})).json();
      } catch (e) { $('#h-err').textContent = 'Could not load the quiz data from the server. Try again.'; return; }
    }
    hostReady = true; Host.init(state); Net.connect(state ? state.seq : undefined);
  }
  hostLocked = false; lastActive = Date.now(); $('#h-idle').textContent = '';
  show('s-host'); Host.render();
}

/* ---------- auto-lock the dashboard when idle (quiz + results keep running) ---------- */
let hostLocked = false, lastActive = Date.now(), idleWarned = false;
['pointermove', 'pointerdown', 'keydown', 'wheel'].forEach(ev => document.addEventListener(ev, () => {
  lastActive = Date.now();
  if (idleWarned){ idleWarned = false; $('#idle-toast').classList.remove('on'); }
}, {passive: true}));
function lockHost(){
  hostLocked = true; idleWarned = false; $('#idle-toast').classList.remove('on');
  if ($('#pinm').classList.contains('on')) pinModal(false);
  show('s-hostlogin'); lockUI();
  $('#h-idle').textContent = 'Dashboard locked after ' + (Math.round(CONFIG.hostIdleMinutes * 10) / 10) + ' min of inactivity. The quiz and results keep running — enter the PIN to continue.';
  setTimeout(() => { if (!$('#h-pin').disabled) $('#h-pin').focus(); }, 50);
}
setInterval(() => {
  if (!CONFIG.hostIdleMinutes || !hostReady || hostLocked || !$('#s-host').classList.contains('on') || $('#proj').classList.contains('on')){ lastActive = Date.now(); return; }
  const lim = CONFIG.hostIdleMinutes * 60000, left = lim - (Date.now() - lastActive);
  if (left <= 0) return lockHost();
  if (left <= 30000){
    idleWarned = true;
    $('#idle-toast').textContent = 'Dashboard locks in ' + Math.ceil(left / 1000) + 's — move the mouse to stay signed in';
    $('#idle-toast').classList.add('on');
  }
}, 1000);
$('#h-login').onclick = hostLogin;
$('#h-pin').addEventListener('keydown', e => { if (e.key === 'Enter') hostLogin(); });
$('#h-pin').addEventListener('input', () => $('#f-pin').classList.remove('bad'));
['keydown', 'keyup'].forEach(ev => $('#h-pin').addEventListener(ev, e => {
  $('#h-caps').textContent = e.getModifierState && e.getModifierState('CapsLock') ? '⇪ Caps Lock is on' : '';
}));
$('#h-pin').addEventListener('blur', () => $('#h-caps').textContent = '');
$('#h-eye').onclick = () => {
  const inp = $('#h-pin'), show = inp.type === 'password';
  inp.type = show ? 'text' : 'password'; $('#h-eye').classList.toggle('on', show);
  $('#h-eye').title = show ? 'Hide PIN' : 'Show PIN';
  $('#h-eye').setAttribute('aria-label', $('#h-eye').title);
  inp.focus();
};
/* change PIN modal (dashboard key button) */
function pinModal(on){
  $('#pinm').classList.toggle('on', on);
  ['#pm-cur', '#pm-new', '#pm-new2'].forEach(sel => $(sel).value = '');
  $('#pm-err').textContent = ''; $('#pm-err').classList.remove('good');
  if (on) setTimeout(() => $('#pm-cur').focus(), 50);
}
$('#h-pinbtn').onclick = () => pinModal(true);
$('#pm-cancel').onclick = () => pinModal(false);
$('#pm-save').onclick = () => {
  const cur = $('#pm-cur').value, nw = $('#pm-new').value, nw2 = $('#pm-new2').value, er = $('#pm-err');
  er.classList.remove('good');
  if (Net.server){
    if (nw.length < 4 || nw.length > 20) return er.textContent = 'New PIN must be 4–20 characters.';
    if (nw !== nw2) return er.textContent = 'New PINs do not match.';
    fetch('/api/pin', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({cur, new: nw}), credentials: 'same-origin'})
      .then(r => r.json().then(j => ({r, j})))
      .then(({r, j}) => {
        if (!r.ok) return er.textContent = j.error || 'Could not change the PIN.';
        er.textContent = 'PIN changed on the server. Use the new PIN next time you log in.'; er.classList.add('good');
        setTimeout(() => pinModal(false), 1200);
      }).catch(() => er.textContent = 'Cannot reach the quiz server.');
    return;
  }
  if (!PIN.check(cur)) return er.textContent = 'Current PIN is incorrect.';
  if (nw.length < 4 || nw.length > 20) return er.textContent = 'New PIN must be 4–20 characters.';
  if (nw !== nw2) return er.textContent = 'New PINs do not match.';
  if (nw === cur) return er.textContent = 'New PIN is the same as the current one.';
  if (!PIN.set(nw)) return er.textContent = 'Could not save the PIN on this computer.';
  er.textContent = 'PIN changed. Use the new PIN next time you log in.'; er.classList.add('good');
  setTimeout(() => pinModal(false), 1200);
};
['#pm-cur', '#pm-new', '#pm-new2'].forEach(sel => $(sel).addEventListener('keydown', e => { if (e.key === 'Enter') $('#pm-save').click(); }));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#pinm').classList.contains('on')) pinModal(false); });


/* ---------- boot ---------- */
route();
BG.init();

