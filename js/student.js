/* AML Quiz — student page: join, Quiz Room, quiz, freeze/pause, result, answer review */
/* =====================================================================
   STUDENT
   ===================================================================== */
const Student = (() => {
  let S = null, tick = null, beat = null, lockAns = false;
  const CIRC = 169.65;
  const moduleDurationMs = () => CONFIG.moduleMinutes * 60 * 1000;
  const moduleForQuestion = index => Math.floor(index / CONFIG.questionCountPerModule);
  function moduleTimeLeft(){
    if (!S) return moduleDurationMs();
    const remaining = Number.isFinite(S.moduleRemainingMs) ? S.moduleRemainingMs : moduleDurationMs();
    return Math.max(0, remaining - (S.moduleStartedAt ? now() - S.moduleStartedAt : 0));
  }
  function pauseModuleClock(){
    if (!S) return;
    S.moduleRemainingMs = moduleTimeLeft();
    S.moduleStartedAt = 0;
  }
  function resumeModuleClock(){
    if (!S || S.finished || S.paused || S.frozen || S.waitingFs || lockAns || $('#o-module').classList.contains('on')) return;
    if (!S.moduleStartedAt) S.moduleStartedAt = now();
  }
  function formatModuleTime(ms){
    const seconds = Math.ceil(Math.max(0, ms) / 1000);
    return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
  }

  /* ---------- quiz rules: standard rules + the instructor's own rules (typed on the dashboard) ---------- */
  let QRULES = {rules: '', n: CONFIG.defaultPerStudent, moduleMinutes: CONFIG.moduleMinutes};
  try { const r = JSON.parse(localStorage.getItem('aml-quiz-rules')); if (r) QRULES = Object.assign(QRULES, r); } catch (e) {}
  function rulesHtml(n, moduleMinutes){
    return [
      '<b>' + n + ' questions</b> across five modules. Each module has <b>' + moduleMinutes + ' minutes</b>.',
      'Every student receives a <b>different set and order</b>.',
      'Choose an option and press <b>Submit</b>. You can revisit earlier questions in the current module.',
      '<b>+1 mark</b> per correct answer. No negative marks.',
      'Stay in <b>full screen</b>. After <b>more than ' + CONFIG.maxLeaves + ' window leaves</b>, the quiz is frozen until unlocked.',
      'Do not copy quiz content or take screenshots. Some browser shortcuts are disabled during the quiz.',
      'Refresh or close the page and reopen with the same details to <b>continue</b>.'
    ].map(t => '<li>' + t + '</li>').join('');
  }
  const extraRules = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 12);
  function renderRules(){
    const n = S && S.settings ? S.settings.total || S.settings.perStudent : QRULES.n;
    const moduleMinutes = S && S.settings ? S.settings.moduleMinutes : QRULES.moduleMinutes;
    const std = rulesHtml(n, moduleMinutes), ex = extraRules(S && S.settings && S.settings.rules != null ? S.settings.rules : QRULES.rules);
    const exHtml = ex.map(t => '<li>' + esc(t) + '</li>').join('');
    $('#o-rules-std').innerHTML = std;
    $('#o-rules-extra').innerHTML = exHtml;
    $('#o-rules-custom').hidden = !ex.length;
  }
  function setRules(r){
    if (!r) return;
    if (typeof r.rules === 'string') QRULES.rules = r.rules;
    if (r.n) QRULES.n = r.n; if (r.moduleMinutes) QRULES.moduleMinutes = r.moduleMinutes;
    if (S && S.settings && typeof r.rules === 'string') S.settings.rules = r.rules;
    renderRules();
  }

  let rulesAgreed = false;
  let pendingJoinPractice = null;

  function openRules(){
    renderRules();
    const dialog = $('#o-rules');
    if (!dialog.open) dialog.showModal();
  }

  function join(practice){
    if ($('#j-btn').disabled) return;
    $('#j-name').value = titleCase($('#j-name').value);
    const name = $('#j-name').value, usn = $('#j-usn').value.trim().toUpperCase().replace(/\s+/g, ''), code = $('#j-code').value.trim();
    const err = $('#j-err'); err.textContent = ''; $('#j-practice').style.display = 'none';
    if (!checkAll(!practice)) return;
    if (!rulesAgreed){ pendingJoinPractice = practice; openRules(); return; }
    fsPending = goFull();                       // Join click = user gesture, so the browser allows full screen
    if (practice){
      return begin({name, usn, code: code || 'PRACTICE', mode: 'practice', settings: {perStudent: CONFIG.defaultPerStudent, moduleMinutes: CONFIG.moduleMinutes, reveal: true, total: CONFIG.defaultPerStudent}});
    }
    const nonce = Math.random();
    $('#j-btn').disabled = true; $('#j-btn').textContent = 'Connecting…';
    let done = false;
    const off = Net.on(m => {
      if (m.t !== 'joined' || m.usn !== usn || m.nonce !== nonce || done) return;
      done = true; off(); resetBtn();
      if (!m.ok){
        err.textContent = m.reason;
        if (KEYS) $('#j-practice').style.display = '';
        return;
      }
      S = {name, usn, code, mode: 'live', settings: m.settings, paused: !!m.paused};
      if (m.phase === 'live') begin(S); else lobby();
    });
    Net.send({t: 'join', code, usn, name, nonce});
    setTimeout(() => { if (done) return; done = true; off(); resetBtn();
      err.textContent = 'No host found for code ' + code + '. Check the code, or ask the instructor whether the session is open.';
      if (KEYS) $('#j-practice').style.display = '';            // practice needs the answer key (offline mode only)
    }, Net.server ? 5000 : 1800);
  }
  /* "ashok  KUMAR" → "Ashok Kumar" (also after hyphen / apostrophe), applied when leaving the field */
  const titleCase = v => v.trim().replace(/\s+/g, ' ').toLowerCase().replace(/(^|[\s'-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  /* ---------- inline field checks ---------- */
  const FIELDS = ['j-name', 'j-usn', 'j-code'];
  const HINT = {'j-name': 'As it should appear in the results', 'j-usn': 'Format: 1CI22AI045', 'j-code': 'Shown on the instructor\'s screen'};
  const RULES = {
    'j-name': v => { v = v.trim().replace(/\s+/g, ' '); if (!v) return 'Enter your full name.'; if (v.length < 3) return 'Name is too short.'; if (!/^[A-Za-z][A-Za-z .'-]*$/.test(v)) return 'Use letters only (spaces and dots allowed).'; return ''; },
    'j-usn': v => { v = v.trim().toUpperCase(); if (!v) return 'Enter your USN.'; if (!CONFIG.usnPattern.test(v)) return 'Invalid USN — format is 1CI22AI045.'; return ''; },
    'j-code': v => /^\d{4}$/.test(v.trim()) ? '' : 'Enter the 4-digit code from the instructor\'s screen.'
  };
  function mark(id, force){
    const el = $('#' + id), f = el.closest('.field'), msg = RULES[id](el.value), show = force || f.dataset.touched;
    f.classList.toggle('ok', !msg);
    f.classList.toggle('bad', !!msg && !!show);
    el.setAttribute('aria-invalid', !!msg && !!show);
    $('#' + id + '-msg').textContent = msg && show ? msg : HINT[id];
    return !msg;
  }
  function checkAll(withCode){
    let first = null;
    FIELDS.forEach(id => { if (id === 'j-code' && !withCode) return; const f = $('#' + id).closest('.field'); f.dataset.touched = 1; f.classList.remove('bad'); void f.offsetWidth; if (!mark(id, true) && !first) first = id; });
    if (first) $('#' + first).focus();
    return !first;
  }
  function resetBtn(){ $('#j-btn').disabled = false; $('#j-btn').textContent = 'Join quiz'; }

  const AV_COLORS = ['#fcd34d', '#86efac', '#fca5a5', '#c4b5fd', '#fdba74', '#93c5fd', '#f9a8d4', '#a7f3d0'];
  const SLOTS = [[18, 34], [82, 22], [80, 70], [28, 80], [9, 58], [91, 47], [52, 94], [88, 92]];
  const initials = n => n.split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const avColor = u => AV_COLORS[hashStr(u) % AV_COLORS.length];

  function lobby(){
    show('s-lobby');
    $('#l-name').textContent = S.name.split(' ')[0]; $('#l-usn').textContent = S.usn;
    $('#l-info').innerHTML = S.settings.total + ' questions · ' + CONFIG.moduleMinutes + ' min per module';
    $('#l-me').textContent = initials(S.name); $('#l-me').style.background = avColor(S.usn);
    $('#l-cta').classList.remove('go'); $('#l-cta-text').textContent = 'Waiting for the instructor to start…';
    renderRules();
    renderRoom();
    startBeat();
  }

  function renderRoom(){
    const r = S.roster || {total: 1, list: []};
    $('#l-count').textContent = Math.max(1, r.total);
    const others = r.list.filter(x => x.u !== S.usn);
    const extra = Math.max(0, r.total - 1 - others.length);
    const shown = others.length > SLOTS.length || extra > 0 ? others.slice(-(SLOTS.length - 1)) : others;
    const hidden = (r.total - 1) - shown.length;
    let html = shown.map((x, i) => '<div class="av" style="left:' + SLOTS[i][0] + '%;top:' + SLOTS[i][1] + '%;animation-delay:' + (i * 0.04) + 's"><div class="face" style="background:' + avColor(x.u) + ';animation-delay:' + (i * 0.45) + 's">' + esc(initials(x.n)) + '</div><span>' + esc(x.n.split(' ')[0]) + '</span></div>').join('');
    if (hidden > 0){ const sl = SLOTS[shown.length]; html += '<div class="av more" style="left:' + sl[0] + '%;top:' + sl[1] + '%"><div class="face">+' + hidden + '</div><span>more</span></div>'; }
    $('#l-others').innerHTML = html;
  }

  function countdown(sec){
    $('#l-cta').classList.add('go');
    const t0 = Date.now();
    const step = () => {
      if (!$('#s-lobby').classList.contains('on')) return;
      const left = sec - Math.floor((Date.now() - t0) / 1000);
      if (left <= 0){
        if ($('#o-rules').open) $('#o-rules').close();
        return begin(S);
      }
      $('#l-cta-text').textContent = 'Starting quiz in ' + left + 's';
      setTimeout(step, 200);
    };
    step();
  }
  function startBeat(){ clearInterval(beat); beat = setInterval(() => S && S.mode === 'live' && Net.send({t: 'beat', code: S.code, usn: S.usn}), CONFIG.heartbeatMs); }

  let fsPending = null;
  const goFull = () => {
    try { const el = document.documentElement; if (document.fullscreenEnabled && !document.fullscreenElement && el.requestFullscreen) return el.requestFullscreen({navigationUI: 'hide'}).catch(() => {}); } catch (e) {}
    return Promise.resolve();
  };
  const needFs = () => document.fullscreenEnabled && !document.fullscreenElement;
  function startWhenFull(){
    Promise.resolve(fsPending).then(() => {
      fsPending = null;
      if (!S || S.finished) return;
      if (needFs()){ S.waitingFs = true; $('#o-fs').classList.add('on'); $('#o-fs-btn').focus(); }      // ask for one click, then start
      else { S.waitingFs = false; renderCurrent(); }
    });
  }
  function setupQuiz(){
    lockAns = false;
    show('s-quiz');
    $('#q-name').textContent = S.name; $('#q-usn').textContent = S.usn + (S.mode === 'practice' ? ' · practice mode' : '');
    $('#q-total').textContent = S.paper.length;
    $('#q-title').textContent = BANK.title.replace(' — ', ' Quiz — ');
    $('#q-text').textContent = ''; $('#q-opts').innerHTML = '';
    watermark();
    startBeat();
  }
  function begin(s){
    S = s; S.settings.moduleMinutes = CONFIG.moduleMinutes; S.paper = buildPaper(S.usn, S.code, S.settings.perStudent); S.idx = 0; S.answers = []; S.tabs = 0; S.finished = false;
    S.curIdx = -1; S.curStart = 0; S.reviewOpen = false;
    S.moduleIndex = -1; S.moduleRemainingMs = moduleDurationMs(); S.moduleStartedAt = 0; S.moduleExpired = false;
    S.settings.total = S.paper.length;
    setupQuiz();
    save();
    startWhenFull();
  }

  /* ---------- identity is shown in the header only; no screen watermark ---------- */
  function watermark(){
    $('#q-wm').style.backgroundImage = 'none';
  }

  /* ---------- save / resume after refresh or crash ---------- */
  const RUN = 'aml-run:';
  const runKey = r => RUN + r.code + ':' + r.usn;
  function save(){
    if (!S || !S.paper) return;
    const d = {name: S.name, usn: S.usn, code: S.code, mode: S.mode, settings: S.settings, paper: S.paper, answers: S.answers, idx: S.idx, submitted: lockAns,
      tabs: S.tabs, frozen: !!S.frozen, curIdx: S.curIdx, curStart: S.curStart, paused: !!S.paused, pauseAt: S.pauseAt || 0,
      moduleIndex: S.moduleIndex, moduleRemainingMs: S.moduleRemainingMs, moduleStartedAt: S.moduleStartedAt || 0, moduleExpired: !!S.moduleExpired,
      finished: !!S.finished, forced: !!S.forced, reviewOpen: !!S.reviewOpen, marks: S.marks || null, awardedScore: S.awardedScore, review: S.review || null, savedAt: Date.now()};
    try { localStorage.setItem(runKey(d), JSON.stringify(d)); sessionStorage.setItem('aml-run', runKey(d)); } catch (e) {}
  }
  function loadRun(k){ try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function forgetRun(r){ try { localStorage.removeItem(runKey(r)); if (sessionStorage.getItem('aml-run') === runKey(r)) sessionStorage.removeItem('aml-run'); } catch (e) {} }
  function pendingRuns(){
    const out = [];
    try {
      const keys = []; for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k && k.startsWith(RUN)) keys.push(k); }
      keys.forEach(k => { const r = loadRun(k); if (!r || Date.now() - r.savedAt > 6 * 3600e3){ localStorage.removeItem(k); return; } if (!r.finished) out.push(r); });
    } catch (e) {}
    return out.sort((a, b) => b.savedAt - a.savedAt);
  }
  let pendingRun = null;
  function offerResume(r, msg){
    pendingRun = r;
    $('#j-resume-who').textContent = r.name + ' · ' + r.usn + ' · question ' + Math.min(r.answers.length + 1, r.paper.length) + ' of ' + r.paper.length;
    $('#j-resume').hidden = false;
    if (msg) $('#j-err').textContent = msg;
  }
  function resumeRun(r){
    const err = $('#j-err');
    if (r.mode === 'practice'){ S = r; return restore(null); }
    err.textContent = 'Reconnecting to your quiz…';
    const nonce = Math.random(); let done = false;
    const off = Net.on(m => {
      if (m.t !== 'joined' || m.usn !== r.usn || m.nonce !== nonce || done) return;
      done = true; off(); err.textContent = ''; $('#j-resume').hidden = true;
      if (!m.ok){
        if (m.ended){ S = r; S.finished = false; return finish(true); }
        forgetRun(r); return err.textContent = m.reason;
      }
      S = r; S.settings = Object.assign({}, r.settings, m.settings, {total: r.paper.length, moduleMinutes: CONFIG.moduleMinutes});
      if (m.phase === 'lobby'){ S.paper = null; return lobby(); }
      restore(m);
    });
    Net.send({t: 'join', code: r.code, usn: r.usn, name: r.name, nonce, resume: true});
    setTimeout(() => { if (done) return; done = true; off(); err.textContent = '';
      offerResume(r, 'Could not reach the instructor\'s session ' + r.code + '. Make sure the host dashboard is open, then press Continue.'); }, Net.server ? 5000 : 1800);
  }
  function restore(m){
    S.finished = false; S.resumePending = false; S.needRender = false; S.waitingFs = false;
    const savedIndex = Math.min(Math.max(0, S.idx || 0), S.paper.length - 1);
    const savedModule = moduleForQuestion(savedIndex);
    if (!Number.isFinite(S.moduleRemainingMs) || S.moduleIndex !== savedModule){
      S.moduleIndex = savedModule; S.moduleRemainingMs = moduleDurationMs(); S.moduleStartedAt = 0; S.moduleExpired = false;
    }
    S.settings.moduleMinutes = CONFIG.moduleMinutes;
    const savedAnswer = S.answers.some(a => a.i === savedIndex);
    const submitted = S.submitted ?? savedAnswer;
    S.idx = savedIndex + Number(submitted);
    const moduleComplete = submitted && isModuleEnd(savedIndex);
    if (moduleComplete) S.idx = savedIndex;
    if (m && m.state){ S.tabs = m.state.tabs | 0; S.frozen = !!m.state.frozen; }
    S.paused = !!(m && m.paused); if (!S.paused) S.pauseAt = 0;
    if (S.mode === 'live') S.answers.forEach(a => Net.send({t: 'ans', code: S.code, usn: S.usn, i: a.i, qid: a.qid, chosen: a.chosen, ms: a.ms}));
    if (S.idx >= S.paper.length) return finish(false);
    setupQuiz(); updWarnbar();
    S.reviewPending = moduleComplete;
    lockAns = moduleComplete;
    save();
    if (S.frozen){ S.needRender = true; showFrozen(); return; }
    startWhenFull();
  }

  /* ---------- pause (host) ---------- */
  function setPaused(on){
    if (!S || !S.paper || S.finished || !!S.paused === on) return;
    S.paused = on;
    if (on){ pauseModuleClock(); S.pauseAt = Date.now(); clearInterval(tick); if ($('#s-quiz').classList.contains('on')) $('#o-pause').classList.add('on'); }
    else {
      if (S.pauseAt && S.curStart) S.curStart += Date.now() - S.pauseAt;
      S.pauseAt = 0; $('#o-pause').classList.remove('on');
      if (!lockAns && !S.waitingFs && !S.frozen && S.curIdx === S.idx && $('#s-quiz').classList.contains('on') && !$('#o-module').classList.contains('on')){ clearInterval(tick); resumeModuleClock(); tick = setInterval(updTimer, 1000); updTimer(); }
      if (S.resumePending && !S.frozen){ S.resumePending = false; next(); }
    }
    save();
  }

  /* ---------- notices from the instructor ---------- */
  let noticeT = 0;
  function notice(text, title){
    $('#notice-title').textContent = title || 'Message from the instructor';
    $('#notice-text').textContent = text;
    const n = $('#notice'); n.classList.remove('on'); void n.offsetWidth; n.classList.add('on');
    clearTimeout(noticeT); noticeT = setTimeout(() => n.classList.remove('on'), 9000);
  }

  /* ---------- answer review (after the host ends the quiz) ---------- */
  function updReviewBtn(){
    const a = $('#r-actions');
    if (!S || !S.paper || !S.settings.reveal || S.settings.review === false){ a.innerHTML = ''; return; }
    if (S.reviewOpen && !KEYS && !S.review){ a.innerHTML = '<button class="btn ghost" disabled>' + icon('book') + 'Loading answer review…</button>'; Net.send({t: 'getresult', code: S.code, usn: S.usn}); return; }
    a.innerHTML = S.reviewOpen ? '<button class="btn" id="r-review">' + icon('book') + 'Review my answers</button>'
      : '<button class="btn ghost" disabled>' + icon('book') + 'Answer review opens when the instructor ends the quiz</button>';
  }
  let rvFilter = 'all';
  function renderReview(){
    const items = S.paper.map((p, i) => {
      const q = QMAP[p.id], a = S.answers.find(x => x.i === i), ch = a ? a.chosen : -1;
      return {i, p, q, ch, st: ch < 0 ? 'skip' : ch === q.a ? 'right' : 'wrong'};
    });
    const cnt = {all: items.length, right: 0, wrong: 0, skip: 0}; items.forEach(x => cnt[x.st]++);
    document.querySelectorAll('#rv-filter button').forEach(b => { b.classList.toggle('on', b.dataset.f === rvFilter); b.querySelector('i').textContent = cnt[b.dataset.f]; });
    const list = items.filter(x => rvFilter === 'all' || x.st === rvFilter);
    $('#rv-list').innerHTML = list.length ? list.map(x => '<div class="rv-item ' + x.st + '"><div class="rv-top"><b>Question ' + (x.i + 1) + '</b><span class="chip">' + BANK.topics[x.q.topic] + '</span><span class="rv-st">' +
      (x.st === 'right' ? 'Correct' : x.st === 'wrong' ? 'Wrong' : 'Unanswered') + '</span></div><div class="rv-q">' + x.q.q + '</div><div class="rv-opts">' +
      x.p.perm.map((oi, k) => '<div class="rv-o' + (oi === x.q.a ? ' ok' : '') + (oi === x.ch && oi !== x.q.a ? ' no' : '') + '"><span class="k">' + 'ABCD'[k] + '</span><span>' + x.q.o[oi] + '</span>' +
        (oi === x.ch ? '<em>your answer</em>' : oi === x.q.a ? '<em>correct</em>' : '') + '</div>').join('') +
      '</div><div class="rv-e">' + icon('bulb') + x.q.e + '</div></div>').join('') : '<div class="empty">Nothing here</div>';
  }
  /* correct answers + explanations arrive from the instructor only after the quiz ends */
  function mergeReview(list){ (list || []).forEach(([id, a, e]) => { if (QMAP[id]){ QMAP[id].a = a; QMAP[id].e = e; } }); }
  function openReview(){ rvFilter = 'all'; renderReview(); show('s-review'); window.scrollTo(0, 0); }

  function isModuleEnd(index){
    return index === S.paper.length - 1 || (index + 1) % CONFIG.questionCountPerModule === 0;
  }

  function renderCurrent(){
    if (!S.reviewPending) return renderQ();
    S.reviewPending = false;
    renderQ(true);
    showModuleReview();
  }

  function renderModuleStrip(){
    const active = Math.floor(S.idx / CONFIG.questionCountPerModule);
    $('#q-modules').innerHTML = ['M1','M2','M3','M4','M5'].map((name, i) =>
      '<span class="module-chip ' + (i === active ? 'active' : i < active ? 'submitted' : 'locked') + '">' + name + '</span>'
    ).join('');
  }

  function renderGrid(){
    const module = Math.floor(S.idx / CONFIG.questionCountPerModule);
    const start = module * CONFIG.questionCountPerModule;
    $('#q-grid-title').textContent = 'Module ' + (module + 1);
    $('#q-nav').innerHTML = Array.from({length: Math.min(CONFIG.questionCountPerModule, S.paper.length - start)}, (_, k) => {
      const i = start + k;
      const a = S.answers.find(x => x.i === i);
      const cls = i === S.idx ? 'current' : a?.chosen >= 0 ? 'answered' : a ? 'skipped' : 'pending';
      return '<button type="button" class="question-grid-item ' + cls + '" data-index="' + i + '" ' + (i === S.idx ? 'aria-current="step" ' : '') + (lockAns || i === S.idx || !a ? 'disabled' : '') + '>' + (k + 1) + '</button>';
    }).join('');
  }

  function renderQ(submitted = false){
    const currentModule = moduleForQuestion(S.idx);
    if (S.moduleIndex !== currentModule){
      S.moduleIndex = currentModule; S.moduleRemainingMs = moduleDurationMs(); S.moduleStartedAt = 0; S.moduleExpired = false;
    }
    const p = S.paper[S.idx], q = QMAP[p.id];
    lockAns = submitted;
    $('#q-num').textContent = S.idx + 1;
    const focused = document.activeElement;
    if (focused?.closest('#s-quiz, #o-module, #o-fs')) $('#q-text').focus({preventScroll: true});
    if ($('#q-text').getBoundingClientRect().top < 0) window.scrollTo(0, 0);
    S.sel = -1; $('#q-submit').disabled = true;
    const pct = Math.round(S.answers.length / S.paper.length * 100);
    $('#q-prog').style.width = pct + '%'; $('#q-pct').textContent = pct + '%';
    renderNav();
    $('#q-topic').textContent = BANK.topics[q.topic];
    document.querySelectorAll('#q-diff i').forEach((d, i) => d.classList.toggle('on', i < q.d));
    $('#q-text').innerHTML = q.q;
    $('#q-opts').innerHTML = p.perm.map((oi, k) => '<button class="opt" aria-pressed="false" data-k="' + k + '"><span class="k">' + 'ABCD'[k] + '</span><span>' + q.o[oi] + '</span></button>').join('');
    $('#q-timeup').classList.remove('on');
    const card = document.querySelector('.qcard'); card.classList.remove('enter'); void card.offsetWidth; card.classList.add('enter');
    $('#q-skip').disabled = submitted;
    if (submitted){
      const chosen = S.answers.find(a => a.i === S.idx)?.chosen;
      if (chosen >= 0){
        const selected = $('#q-opts [data-k="' + p.perm.indexOf(chosen) + '"]');
        selected?.classList.add('sel');
        selected?.setAttribute('aria-pressed', 'true');
      }
      document.querySelectorAll('.opt').forEach(b => { b.disabled = true; });
      $('#q-sec').textContent = formatModuleTime(moduleTimeLeft());
    }
    if (S.curIdx !== S.idx || !S.curStart){ S.curIdx = S.idx; S.curStart = Date.now(); }   // keep the clock on resume
    renderModuleStrip();
    renderGrid();
    $('#q-prev').disabled = submitted || S.idx <= 0 || Math.floor(S.idx / CONFIG.questionCountPerModule) !== Math.floor((S.idx - 1) / CONFIG.questionCountPerModule);
    clearInterval(tick);
    if (S.paused){ S.pauseAt = Math.max(S.pauseAt || 0, S.curStart); $('#o-pause').classList.add('on'); }
    else if (!submitted){ resumeModuleClock(); tick = setInterval(updTimer, 1000); updTimer(); }
    save();
  }

  function updTimer(){
    if (!S || S.finished || S.paused || S.frozen || lockAns) return;
    const total = moduleDurationMs(), left = moduleTimeLeft();
    $('#q-sec').textContent = formatModuleTime(left);
    $('#q-ring').style.strokeDashoffset = CIRC * (1 - left / total);
    $('#q-timer').classList.toggle('low', left <= 60000);
    $('#q-timer').classList.toggle('mid', left > 60000 && left <= total / 2);
    if (left <= 0) expireModule();
  }

  function expireModule(){
    if (!S || S.finished || S.moduleExpired) return;
    clearInterval(tick);
    pauseModuleClock();
    S.moduleRemainingMs = 0;
    S.moduleExpired = true;
    const first = moduleForQuestion(S.idx) * CONFIG.questionCountPerModule;
    const last = Math.min(first + CONFIG.questionCountPerModule - 1, S.paper.length - 1);
    const added = [];
    for (let i = first; i <= last; i++){
      if (S.answers.some(a => a.i === i)) continue;
      const p = S.paper[i], selected = i === S.idx && S.sel >= 0;
      const record = {i, qid: p.id, chosen: selected ? p.perm[S.sel] : -1,
        ms: selected ? Math.max(0, Date.now() - S.curStart) : 0};
      S.answers.push(record); added.push(record);
    }
    if (S.mode === 'live') added.forEach(a => Net.send({t: 'ans', code: S.code, usn: S.usn, i: a.i, qid: a.qid, chosen: a.chosen, ms: a.ms}));
    S.idx = last; S.curIdx = -1; S.curStart = 0; S.sel = -1; lockAns = true;
    save();
    renderQ(true);
    $('#q-timeup').classList.add('on');
    showModuleReview(true);
  }

  function answer(k, timeout){
    if (lockAns || !S || S.finished) return;
    lockAns = true; clearInterval(tick);
    const answerIndex = S.idx, p = S.paper[answerIndex], ms = Math.max(0, Date.now() - S.curStart);
    const chosen = k >= 0 ? p.perm[k] : -1;
    document.querySelectorAll('.opt').forEach(b => { b.disabled = true; if (+b.dataset.k === k) b.classList.add('sel'); });
    $('#q-prev').disabled = true; $('#q-skip').disabled = true; $('#q-submit').disabled = true;
    const existing = S.answers.findIndex(a => a.i === S.idx);
    const record = {i: S.idx, qid: p.id, chosen, ms};
    if (existing >= 0) S.answers[existing] = record; else S.answers.push(record);
    save();
    renderNav();
    if (S.mode === 'live') Net.send({t: 'ans', code: S.code, usn: S.usn, i: S.idx, qid: p.id, chosen, ms});
    setTimeout(() => {
      if (S.finished || S.idx !== answerIndex) return;
      if (isModuleEnd(answerIndex)) showModuleReview();
      else next();
    }, timeout ? 900 : 380);
  }

  function select(k){
    if (lockAns || !S || S.finished) return;
    S.sel = k;
    document.querySelectorAll('.opt').forEach(b => {
      const selected = +b.dataset.k === k;
      b.classList.toggle('sel', selected);
      b.setAttribute('aria-pressed', selected);
    });
    $('#q-submit').disabled = false;
  }

  function renderNav(){
    renderGrid();
  }

  function next(){
    if (S.finished) return;
    if (S.frozen || S.paused){ S.resumePending = true; return; }     // continue after unfreeze / unpause
    S.idx++;
    if (S.idx >= S.paper.length) return finish();
    renderQ();
  }

  let moduleReviewTimer = 0;
  function showModuleReview(expired = false){
    if (!S || S.finished) return;
    pauseModuleClock();
    expired = expired || S.moduleExpired || moduleTimeLeft() <= 0;
    S.moduleExpired = expired;
    const module = Math.floor(S.idx / CONFIG.questionCountPerModule) + 1;
    $('#o-module-title').textContent = expired ? 'Module ' + module + ' time is up' : 'Module ' + module + ' submitted';
    $('#o-module-msg').textContent = expired ? 'Time expired. Any unanswered questions in this module have been recorded as unanswered.' : S.idx === S.paper.length - 1 ? 'All modules are complete.' : 'Continue to Module ' + (module + 1) + '.';
    $('#o-module-undo').hidden = expired;
    save();
    $('#o-module').classList.add('on');
    if (!moduleReviewBlocked()) $('#o-module-next').focus();
    let seconds = 4;
    $('#o-module-count').textContent = seconds;
    clearInterval(moduleReviewTimer);
    moduleReviewTimer = setInterval(() => {
      if (moduleReviewBlocked()) return;
      seconds--;
      $('#o-module-count').textContent = seconds;
      if (seconds <= 0) continueFromModuleReview();
    }, 1000);
  }

  function moduleReviewBlocked(){
    return S.finished || S.paused || S.frozen || $('#o-warn').classList.contains('on');
  }

  function continueFromModuleReview(){
    if (moduleReviewBlocked()) return;
    clearInterval(moduleReviewTimer);
    $('#o-module').classList.remove('on');
    if (S.idx >= S.paper.length - 1) finish(false); else next();
  }

  function undoModuleLastAnswer(){
    if (moduleReviewBlocked() || S.moduleExpired) return;
    clearInterval(moduleReviewTimer);
    $('#o-module').classList.remove('on');
    S.answers = S.answers.filter(a => a.i !== S.idx);
    if (S.mode === 'live') Net.send({t: 'retract', code: S.code, usn: S.usn, i: S.idx, qid: S.paper[S.idx].id});
    S.curIdx = -1;
    S.curStart = 0;
    save();
    renderQ();
  }

  function finish(forced){
    if (S.finished) return;
    S.finished = true; clearInterval(tick); clearInterval(beat); clearInterval(moduleReviewTimer);
    $('#o-module').classList.remove('on');
    if (S.mode === 'live') Net.send({t: 'done', code: S.code, usn: S.usn});
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) {}
    $('#o-warn').classList.remove('on'); $('#o-freeze').classList.remove('on', 'unlocked'); $('#o-fs').classList.remove('on'); $('#o-pause').classList.remove('on');
    S.frozen = false; S.waitingFs = false; S.paused = false; S.forced = !!forced;
    if (forced || S.mode === 'practice') S.reviewOpen = true;
    save();
    renderResult(forced);
  }
  function renderResult(forced){
    show('s-result');
    window.scrollTo(0, 0);
    $('#r-title').textContent = forced ? 'Quiz ended by instructor' : 'Quiz submitted';
    updReviewBtn();
    $('#r-who').textContent = S.name + ' · ' + S.usn;
    if (S.review) mergeReview(S.review);
    if (!KEYS && !S.marks && S.mode === 'live'){              // score is calculated on the instructor's laptop
      if (!S.settings.reveal){ $('#r-body').innerHTML = '<p style="margin-top:20px">Your answers have been recorded.<br><span class="muted">Your score will be shared by the instructor.</span></p>'; return; }
      $('#r-body').innerHTML = '<div class="spinner"></div><p class="muted">Getting your score from the instructor…</p>';
      Net.send({t: 'getresult', code: S.code, usn: S.usn}); return;
    }
    const isRight = a => S.marks && a.i in S.marks ? !!S.marks[a.i] : a.chosen >= 0 && a.chosen === QMAP[a.qid].a;
    const total = S.paper.length, correct = S.answers.filter(isRight).length;
    const score = S.awardedScore ?? correct;
    const skipped = total - S.answers.filter(a => a.chosen >= 0).length, wrong = total - correct - skipped;
    if (!S.settings.reveal){ $('#r-body').innerHTML = '<p style="margin-top:20px">Your answers have been recorded.<br><span class="muted">Your score will be shared by the instructor.</span></p>'; return; }
    const tStat = {}; S.answers.forEach(a => { const q = QMAP[a.qid]; const x = tStat[q.topic] = tStat[q.topic] || {n: 0, c: 0}; x.n++; if (isRight(a)) x.c++; });
    $('#r-body').innerHTML = '<div class="bigscore"><span id="r-num">0</span><span style="font-size:28px">/' + total + '</span></div><div class="muted">' + Math.round(score / total * 100) + '%</div>' +
      '<div class="trio"><div><b style="color:var(--ok)">' + correct + '</b><span class="tiny muted">Correct</span></div><div><b style="color:var(--bad)">' + wrong + '</b><span class="tiny muted">Wrong</span></div><div><b class="muted">' + skipped + '</b><span class="tiny muted">Unanswered</span></div></div>' +
      (!Object.keys(tStat).length ? '' : '<div style="text-align:left"><label>By topic</label>' + Object.entries(tStat).map(([t, x]) => '<div class="topicrow"><span>' + BANK.topics[t] + '</span><div class="mbar"><i style="width:' + (x.c / x.n * 100) + '%"></i></div><b>' + x.c + '/' + x.n + '</b></div>').join('') + '</div>');
    let c0 = 0; const rn = $('#r-num'); const iv = setInterval(() => { rn.textContent = Math.min(score, ++c0); if (c0 >= score) clearInterval(iv); }, Math.max(30, 700 / Math.max(1, score)));
  }

  function onLeave(){
    if (!S || S.finished || S.frozen || S.waitingFs || S.paused || !$('#s-quiz').classList.contains('on')) return;
    if (now() - (S.lastLeave || 0) < 1500) return;   // alt-tab can fire both blur-fullscreen and hidden
    S.lastLeave = now();
    S.tabs++;
    if (S.mode === 'live') Net.send({t: 'tab', code: S.code, usn: S.usn, count: S.tabs});
    const max = CONFIG.maxLeaves;
    save();
    if (S.tabs > max) return freeze();
    $('#o-warn-msg').innerHTML = '<b>Warning ' + S.tabs + ' of ' + max + '.</b> This has been reported to the instructor and the timer keeps running.<br>' +
      (S.tabs === max ? '<b style="color:var(--bad)">Last chance — leave once more and your quiz will be frozen.</b>' : 'After ' + max + ' warnings your quiz will be frozen.');
    $('#o-warn').classList.add('on');
    updWarnbar();
  }
  function updWarnbar(){
    const on = S.tabs > 0 && !S.frozen;
    $('#q-warnbar').innerHTML = on ? icon('alert') + 'Left the quiz window ' + S.tabs + ' / ' + CONFIG.maxLeaves + ' times — one more than ' + CONFIG.maxLeaves + ' freezes your quiz' : '';
    $('#q-warnbar').classList.toggle('on', on);
  }

  /* more than maxLeaves → freeze: answers so far stay locked, current question is closed as unanswered */
  function freeze(){
    S.frozen = true;
    pauseModuleClock();
    clearInterval(tick);
    $('#o-warn').classList.remove('on');
    if (!lockAns) answer(-1, true); else clearInterval(tick);
    save();
    showFrozen();
  }
  function showFrozen(){
    const n = S.answers.filter(a => a.chosen >= 0).length;
    $('#o-freeze').classList.remove('unlocked');
    $('#o-freeze h3').textContent = 'Quiz frozen';
    $('#o-freeze-msg').innerHTML = 'You left the quiz window more than <b>' + CONFIG.maxLeaves + '</b> times.<br>Your <b>' + n + '</b> answer' + (n === 1 ? '' : 's') + ' so far are locked and saved.<br><br>Raise your hand — only the instructor can unfreeze your quiz.';
    const b = $('#o-freeze-btn');
    if (S.mode === 'practice'){ b.disabled = false; b.textContent = 'Continue (practice mode)'; }
    else { b.disabled = true; b.textContent = 'Waiting for the instructor…'; }
    $('#o-freeze').classList.add('on');
    updWarnbar();
  }
  function unfrozen(){
    if (!S || !S.frozen) return;
    S.tabs = 0;
    $('#o-freeze').classList.add('unlocked');
    $('#o-freeze h3').textContent = 'Unlocked by the instructor';
    $('#o-freeze-msg').innerHTML = 'You have <b>' + CONFIG.maxLeaves + '</b> chances again. The quiz continues with the next question.';
    const b = $('#o-freeze-btn'); b.disabled = false; b.textContent = 'Continue quiz';
    save();
  }
  function resume(){
    if (!S || !S.frozen) return;
    if (S.mode === 'practice') S.tabs = 0;
    S.frozen = false;
    $('#o-freeze').classList.remove('on', 'unlocked');
    try { if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); } catch (e) {}
    updWarnbar(); save();
    if (S.resumePending && !S.paused){ S.resumePending = false; next(); }
    else if (S.needRender){ S.needRender = false; startWhenFull(); }
    else if (!S.paused && !lockAns && !$('#o-module').classList.contains('on')){ resumeModuleClock(); clearInterval(tick); tick = setInterval(updTimer, 1000); updTimer(); }
  }

  function init(){
    const quizOverlays = ['#o-fs', '#o-pause', '#o-warn', '#o-freeze', '#o-module'].map($);
    const syncQuizInert = new MutationObserver(() => {
      $('#s-quiz').inert = quizOverlays.some(overlay => overlay.classList.contains('on'));
    });
    quizOverlays.forEach(overlay => syncQuizInert.observe(overlay, {attributes: true, attributeFilter: ['class']}));
    $('#j-module').textContent = BANK.title;
    renderRules();
    if (Net.server) fetch('/api/rules').then(r => r.json()).then(setRules).catch(() => {});
    Net.on(m => { if (m.t === 'rules') setRules(m); });                  // instructor edited the rules
    $('#l-rules-btn').onclick = $('#j-rules-open').onclick = openRules;
    $('#o-rules').addEventListener('cancel', () => { pendingJoinPractice = null; });
    $('#o-rules-ok').onclick = () => {
      const practice = pendingJoinPractice;
      pendingJoinPractice = null;
      rulesAgreed = true;
      $('#o-rules').close();
      $('#j-rules-open').classList.add('agreed');
      $('#j-rules-open span small').textContent = 'Rules accepted';
      if (practice !== null) join(practice);
    };
    $('#j-btn').onclick = () => join(false);
    $('#j-practice-btn').onclick = () => join(true);
    $('#j-code').addEventListener('input', e => e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4));
    $('#j-usn').addEventListener('input', e => { const c = e.target.selectionStart; e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); try { e.target.setSelectionRange(c, c); } catch (x) {} });
    FIELDS.forEach((id, i) => {
      const el = $('#' + id);
      $('#' + id + '-msg').textContent = HINT[id];
      el.addEventListener('input', () => mark(id));
      el.addEventListener('blur', () => { if (id === 'j-name') el.value = titleCase(el.value); if (el.value.trim()) el.closest('.field').dataset.touched = 1; mark(id); });
      el.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        el.closest('.field').dataset.touched = 1;
        if (!mark(id, true)) return;
        if (i < FIELDS.length - 1) $('#' + FIELDS[i + 1]).focus(); else join(false);
      });
    });
    $('#q-opts').addEventListener('click', e => { const b = e.target.closest('.opt'); if (b) select(+b.dataset.k); });
    $('#q-opts').addEventListener('dblclick', e => { const b = e.target.closest('.opt'); if (b){ select(+b.dataset.k); answer(S.sel); } });
    $('#q-skip').onclick = () => answer(-1);
    $('#q-submit').onclick = () => { if (S && S.sel >= 0) answer(S.sel); };
    $('#q-prev').onclick = () => {
      if (!S || lockAns || S.idx <= 0) return;
      if (Math.floor(S.idx / CONFIG.questionCountPerModule) !== Math.floor((S.idx - 1) / CONFIG.questionCountPerModule)) return;
      S.idx--; S.curIdx = -1; S.curStart = 0; lockAns = false; save(); renderQ();
    };
    $('#q-nav').addEventListener('click', e => {
      const button = e.target.closest('[data-index]');
      if (!button || button.disabled || lockAns) return;
      const index = parseInt(button.dataset.index, 10);
      S.idx = index; S.curIdx = -1; S.curStart = 0; save(); renderQ();
    });
    $('#o-module-next').onclick = continueFromModuleReview;
    $('#o-module-undo').onclick = undoModuleLastAnswer;
    document.addEventListener('keydown', e => {
      if (!$('#s-quiz').classList.contains('on') || $('#o-warn').classList.contains('on') || $('#o-freeze').classList.contains('on') || $('#o-fs').classList.contains('on') || $('#o-pause').classList.contains('on')) return;
      if (lockAns || S.waitingFs || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = {'1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3}[e.key.toLowerCase()];
      if (k !== undefined){ e.preventDefault(); select(k); }
      else if (e.key === 'Enter' && S.sel >= 0 && (!e.target.closest('button') || e.target.closest('.opt'))){ e.preventDefault(); answer(S.sel); }
    });
    $('#o-freeze-btn').onclick = resume;
    /* block copy / print / save / view-source / devtools / reload shortcuts during the quiz */
    document.addEventListener('keydown', e => {
      if (!$('#s-quiz').classList.contains('on')) return;
      const k = (e.key || '').toLowerCase(), mod = e.ctrlKey || e.metaKey;
      const bad = e.key === 'F12' || e.key === 'F5' || e.key === 'F7' || e.key === 'ContextMenu' ||
        (mod && ['c', 'v', 'x', 'p', 'u', 's', 'a', 'f', 'r', 'g', 'j', 'h', 'd', 'o', 'e', 'k', 'l'].includes(k)) ||
        (mod && e.shiftKey && ['i', 'j', 'c', 'k', 'delete'].includes(k)) || (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home'));
      if (bad){ e.preventDefault(); e.stopPropagation(); }
    }, true);
    document.addEventListener('keyup', e => {
      if (e.key !== 'PrintScreen' || !S || S.finished || !$('#s-quiz').classList.contains('on')) return;
      try { navigator.clipboard && navigator.clipboard.writeText('').catch(() => {}); } catch (x) {}
      notice('Screenshots are not allowed during the quiz. This has been reported.', 'Screenshot blocked');
      if (S.mode === 'live') Net.send({t: 'flag', code: S.code, usn: S.usn, kind: 'printscreen'});
    });
    ['dragstart', 'drop'].forEach(ev => document.addEventListener(ev, e => { if ($('#s-quiz').classList.contains('on')) e.preventDefault(); }));
    /* review + resume UI */
    $('#r-actions').addEventListener('click', e => { if (e.target.closest('#r-review')) openReview(); });
    $('#rv-back').onclick = () => renderResult(S.forced);
    $('#rv-filter').addEventListener('click', e => { const b = e.target.closest('button'); if (b){ rvFilter = b.dataset.f; renderReview(); window.scrollTo(0, 0); } });
    $('#j-resume-btn').onclick = () => { if (!pendingRun) return; fsPending = goFull(); $('#j-resume').hidden = true; resumeRun(pendingRun); };
    $('#j-resume-x').onclick = () => { if (pendingRun) forgetRun(pendingRun); pendingRun = null; $('#j-resume').hidden = true; $('#j-err').textContent = ''; };
    $('#o-fs-btn').onclick = () => {
      goFull().then(() => { if (!S || !S.waitingFs || needFs()) return; S.waitingFs = false; $('#o-fs').classList.remove('on'); renderCurrent(); });
    };
    $('#o-warn-btn').onclick = () => { $('#o-warn').classList.remove('on'); try { document.documentElement.requestFullscreen().catch(() => {}); } catch (e) {} };
    document.addEventListener('visibilitychange', () => { if (document.hidden) onLeave(); });
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && S && !S.finished && $('#s-quiz').classList.contains('on')) onLeave(); });
    ['copy', 'cut', 'contextmenu', 'selectstart'].forEach(ev => document.addEventListener(ev, e => { if ($('#s-quiz').classList.contains('on')) e.preventDefault(); }));
    window.addEventListener('beforeunload', e => { if (S && !S.finished && ($('#s-quiz').classList.contains('on') || $('#s-lobby').classList.contains('on'))){ e.preventDefault(); e.returnValue = ''; } });
    Net.on(m => {
      if (!S || S.mode !== 'live' || m.code !== S.code) return;
      if (m.t === 'start' && $('#s-lobby').classList.contains('on') && !$('#l-cta').classList.contains('go')){ S.settings = m.settings; countdown(CONFIG.startCountdown); }
      if (m.t === 'unfreeze' && m.usn === S.usn) unfrozen();
      if (m.t === 'pause'){ if (S.paper) setPaused(!!m.on); else S.paused = !!m.on; }
      if (m.t === 'hostbeat' && S.paper && !S.finished && typeof m.paused === 'boolean' && m.paused !== !!S.paused) setPaused(m.paused);
      if (m.t === 'notice' && m.text) notice(m.text);
      if (m.t === 'result' && m.usn === S.usn && S.paper){
        S.marks = Object.fromEntries(m.marks || []);
        S.awardedScore = m.score;
        if (m.review){ S.review = m.review; mergeReview(m.review); S.reviewOpen = true; }
        save();
        if ($('#s-result').classList.contains('on')) renderResult(S.forced);
        else if ($('#s-review').classList.contains('on')) renderReview();
      }
      if (m.t === 'end' && S.finished && !S.reviewOpen){ S.reviewOpen = true; save(); updReviewBtn(); }
      if (m.t === 'end' && !S.finished && S.paper) finish(true);
      if (m.t === 'end' && !S.paper){ S.finished = true; clearInterval(beat); $('#o-rules').close(); show('s-result'); $('#r-title').textContent = 'Quiz ended'; $('#r-body').innerHTML = '<p class="muted" style="margin-top:14px">The instructor ended the session before you started.</p>'; }
      if (m.t === 'roster'){ S.roster = m; if ($('#s-lobby').classList.contains('on')) renderRoom(); }
    });
    /* on load: continue this tab's quiz after a refresh, or offer an unfinished quiz found on this PC */
    if (location.hash !== '#host'){
      let k = null; try { k = sessionStorage.getItem('aml-run'); } catch (e) {}
      const r = k && loadRun(k);
      if (r && r.finished){ S = r; renderResult(r.forced); }
      else if (r && r.paper){ resumeRun(r); }
      else { const pr = pendingRuns()[0]; if (pr) offerResume(pr); }
    }
  }
  return {init};
})();

/* =====================================================================
   ROUTER (student page) — old links to index.html#host go to host.html
   ===================================================================== */
function route(){
  if (location.hash === '#host'){ location.replace('host.html'); return; }
  if (!document.querySelector('#s-quiz.on, #s-lobby.on, #s-result.on, #s-review.on')) show('s-join');
}
window.addEventListener('hashchange', route);

/* ---------- boot ---------- */
Net.connect();
Student.init();
route();
BG.init();

