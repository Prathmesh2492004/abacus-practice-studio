/* =========================================================
   Abacus Practice Studio – main application
   ========================================================= */
(function () {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const app = $('#app');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------------- Storage ---------------- */
  const Store = {
    get(k, d) { try { const v = localStorage.getItem('abacus.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('abacus.' + k, JSON.stringify(v)); } catch (e) { /* storage full / blocked */ } },
  };
  const DEFAULT_PROFILE = { name: '', goal: 50, sound: true, keypad: true, autoNext: true };
  const profile = Object.assign({}, DEFAULT_PROFILE, Store.get('profile', {}));
  const saveProfile = () => Store.set('profile', profile);
  const getHistory = () => Store.get('history', []);
  function addHistory(rec) {
    const h = getHistory();
    h.push(rec);
    if (h.length > 2000) h.splice(0, h.length - 2000);
    Store.set('history', h);
  }

  /* ---------------- Sound ---------------- */
  let actx;
  function beep(freq = 660, dur = 0.12, type = 'sine', vol = 0.15) {
    if (!profile.sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type; o.frequency.value = freq;
      o.connect(g); g.connect(actx.destination);
      const t = actx.currentTime;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.start(t); o.stop(t + dur);
    } catch (e) { /* audio not available */ }
  }
  const sndOk = () => { beep(880, 0.1); setTimeout(() => beep(1320, 0.12), 90); };
  const sndBad = () => beep(200, 0.25, 'square', 0.06);

  /* ---------------- Speech (listening sums) ---------------- */
  const hasSpeech = 'speechSynthesis' in window;
  function pickVoice() {
    if (!hasSpeech) return null;
    const vs = speechSynthesis.getVoices();
    return vs.find((v) => v.lang === 'en-IN') || vs.find((v) => v.lang === 'en-GB') || vs.find((v) => v.lang === 'en-US') || vs.find((v) => /^en/.test(v.lang)) || null;
  }
  if (hasSpeech) speechSynthesis.getVoices();
  function speak(text, rate) {
    return new Promise((res) => {
      if (!hasSpeech) return res();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = rate || 1;
      const v = pickVoice();
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-IN';
      let done = false;
      const fin = () => { if (!done) { done = true; res(); } };
      u.onend = fin; u.onerror = fin;
      setTimeout(fin, 2500 + (text.length * 130) / (rate || 1)); // safety net if onend never fires
      speechSynthesis.speak(u);
    });
  }

  /* ---------------- Route lifecycle ---------------- */
  let cleanups = [];
  let runToken = 0;
  const onLeave = (fn) => cleanups.push(fn);
  function runCleanups() { cleanups.forEach((f) => { try { f(); } catch (e) { /* ignore */ } }); cleanups = []; }
  const sleep = (ms, tok) => new Promise((res) => setTimeout(() => res(tok === runToken), ms));

  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2200);
  }

  /* ---------------- Formatting / stats ---------------- */
  const pad2 = (n) => String(n).padStart(2, '0');
  const fmtClock = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${pad2(s % 60)}`; };
  function fmtDur(ms) {
    const s = Math.round(ms / 1000);
    if (s < 60) return s + 's';
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ${s % 60}s`;
    return `${Math.floor(m / 60)}h ${m % 60}m`;
  }
  const dayKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
  const fmtDate = (ts) => new Date(ts).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const stars = (acc) => (acc >= 90 ? '⭐⭐⭐' : acc >= 70 ? '⭐⭐☆' : acc >= 40 ? '⭐☆☆' : '☆☆☆');
  const PRAISE = ['Great job! 🎉', 'Correct! ⭐', 'Super! 🚀', 'Excellent! 👏', 'Well done! ✅', 'Brilliant! 🌟'];

  function getStats() {
    const h = getHistory();
    const today = dayKey(Date.now());
    let total = 0, correct = 0, time = 0, todayCount = 0, exams = 0;
    const days = new Set();
    h.forEach((r) => {
      total += r.total; correct += r.correct; time += r.timeMs;
      const k = dayKey(r.date);
      days.add(k);
      if (k === today) todayCount += r.total;
      if (r.exam) exams++;
    });
    let streak = 0;
    const d = new Date();
    if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
    while (days.has(dayKey(d))) { streak++; d.setDate(d.getDate() - 1); }
    return { total, correct, time, todayCount, streak, exams, sessions: h.length, acc: total ? Math.round((correct / total) * 100) : 0 };
  }

  /* ---------------- Module definitions ---------------- */
  const F = {
    num: (k, label, min, max, def, hint) => ({ k, label, type: 'num', min, max, def, hint }),
    sel: (k, label, options, def) => ({ k, label, type: 'select', options, def }),
    bool: (k, label, def) => ({ k, label, type: 'bool', def }),
  };
  const COUNT = F.num('count', 'Number of sums', 1, 200, 20);
  const TIME = F.num('time', 'Time limit (minutes)', 0, 60, 0, '0 = no time limit');
  const SPEEDS = [[0.25, '0.25 s (lightning)'], [0.4, '0.4 s'], [0.5, '0.5 s'], [0.6, '0.6 s'], [0.7, '0.7 s'], [0.8, '0.8 s'], [1, '1 s'], [1.2, '1.2 s'], [1.5, '1.5 s'], [2, '2 s'], [3, '3 s (slow)']];
  const LEVEL_OPTS = Gen.LEVELS.map((L) => [L.n, L.name]);

  const MODULES = [
    {
      id: 'addsub', title: 'Addition & Subtraction', short: '±', color: '#4f46e5',
      desc: 'Vertical list sums, just like the exam sheet.',
      fields: [F.num('minDigits', 'Min digits', 1, 9, 1), F.num('maxDigits', 'Max digits', 1, 9, 2), F.num('rows', 'Rows (numbers per sum)', 2, 30, 5), F.bool('subtract', 'Include subtraction', true), COUNT, TIME],
      gen: (s) => Gen.listSum(s), fromLevel: (L) => ({ ...L.add, subtract: true }),
    },
    {
      id: 'formula', title: 'Abacus Formulas', short: '5·10', color: '#0891b2',
      desc: 'Small friends, big friends and mix family drills.',
      fields: [F.sel('family', 'Formula family', [['direct', 'Direct (no formula)'], ['small', 'Small friends (5 complements)'], ['big', 'Big friends (10 complements)'], ['mix', 'Mix family (5 + 10)']], 'small'), F.sel('op', 'Operations', [['add', 'Addition only'], ['mix', 'Addition & subtraction']], 'mix'), F.num('rows', 'Rows', 2, 15, 5), COUNT, TIME],
      gen: (s) => Gen.formulaSum(s),
      tip: 'Small friends: 1+4, 2+3. Big friends: 1+9, 2+8, 3+7, 4+6, 5+5. See the Abacus → Formulas tab for the full chart.',
    },
    {
      id: 'multiply', title: 'Multiplication', short: '×', color: '#16a34a',
      desc: 'From 2×1 up to 5×4 digit multiplication.',
      fields: [F.num('a', 'Digits in first number', 1, 7, 2), F.num('b', 'Digits in second number', 1, 5, 1), COUNT, TIME],
      gen: (s) => Gen.multiply(s), fromLevel: (L) => (L.mul ? { a: L.mul[0][0], b: L.mul[0][1] } : null),
    },
    {
      id: 'divide', title: 'Division', short: '÷', color: '#dc2626',
      desc: 'Exact division with no remainders.',
      fields: [F.num('a', 'Digits in dividend', 2, 9, 3), F.num('b', 'Digits in divisor', 1, 5, 1), COUNT, TIME],
      gen: (s) => Gen.divide(s), fromLevel: (L) => (L.div ? { a: L.div[0][0], b: L.div[0][1] } : null),
    },
    {
      id: 'decimal', title: 'Decimal Sums', short: '.5', color: '#9333ea',
      desc: 'Add and subtract numbers with decimals.',
      fields: [F.num('decimals', 'Decimal places', 1, 4, 2), F.num('minDigits', 'Min whole-number digits', 1, 6, 1), F.num('maxDigits', 'Max whole-number digits', 1, 6, 2), F.num('rows', 'Rows', 2, 20, 5), F.bool('subtract', 'Include subtraction', true), COUNT, TIME],
      gen: (s) => Gen.listSum(s), fromLevel: (L) => (L.dec ? { ...L.dec, decimals: L.dec.places, subtract: true } : null),
    },
    {
      id: 'decmul', title: 'Decimal Multiplication', short: '.×', color: '#7c3aed',
      desc: 'Multiply decimal numbers by a single digit.',
      fields: [F.num('a', 'Whole-number digits', 1, 4, 2), F.num('places', 'Decimal places', 1, 3, 1), COUNT, TIME],
      gen: (s) => Gen.decimalMul(s),
    },
    {
      id: 'tables', title: 'Times Tables', short: '×T', color: '#ca8a04',
      desc: 'Quick-fire multiplication tables.',
      fields: [F.num('from', 'From table', 1, 99, 2), F.num('to', 'To table', 1, 99, 10), F.sel('upto', 'Multiply up to', [[10, '× 10'], [12, '× 12'], [20, '× 20']], 10), COUNT, TIME],
      gen: (s) => Gen.tables(s),
    },
    {
      id: 'powers', title: 'Squares & Roots', short: 'x²', color: '#db2777',
      desc: 'Squares, square roots, cubes and cube roots.',
      fields: [F.sel('type', 'Type', [['square', 'Squares'], ['sqrt', 'Square roots'], ['cube', 'Cubes'], ['cbrt', 'Cube roots'], ['mix', 'Mixed']], 'square'), F.num('digits', 'Digits', 1, 4, 2), COUNT, TIME],
      gen: (s) => Gen.powers(s), fromLevel: (L) => L.pow || null,
    },
    {
      id: 'flash', title: 'Flash Anzan', short: '⚡', color: '#f97316',
      desc: 'Numbers flash one by one – add them in your mind.',
      fields: [F.num('minDigits', 'Min digits', 1, 6, 1), F.num('maxDigits', 'Max digits', 1, 6, 1), F.num('rows', 'Numbers per round', 2, 30, 5), F.sel('speed', 'Speed (time per number)', SPEEDS, 1), F.bool('subtract', 'Include subtraction', false), F.bool('voice', '🎤 Answer by speaking (hands-free)', false), F.num('count', 'Rounds', 1, 50, 10)],
      gen: (s) => ({ ...Gen.listSum(s), kind: 'flash' }), fromLevel: (L) => L.flash,
      tip: 'Visualise the abacus in your mind and move the beads for each number.',
    },
    {
      id: 'listening', title: 'Listening Sums', short: '🔊', color: '#0d9488',
      desc: 'Numbers are read aloud – listen and calculate.',
      fields: [F.num('minDigits', 'Min digits', 1, 6, 1), F.num('maxDigits', 'Max digits', 1, 6, 2), F.num('rows', 'Numbers per sum', 2, 20, 5), F.sel('rate', 'Reading speed', [[0.7, 'Slow'], [1, 'Normal'], [1.3, 'Fast'], [1.6, 'Very fast'], [2, 'Super fast (2×)'], [2.5, 'Lightning (2.5×)'], [3, 'Champion (3×)'], [4, 'Maximum (4×)']], 1), F.bool('subtract', 'Include subtraction', true), F.bool('replay', 'Allow replay', true), F.bool('voice', '🎤 Answer by speaking (hands-free)', false), F.num('count', 'Sums', 1, 50, 10)],
      gen: (s) => ({ ...Gen.listSum(s), kind: 'listen' }), fromLevel: (L) => ({ ...L.add, rows: Math.min(L.add.rows, 8) }),
      tip: 'Turn your volume up. Works best in Chrome or Edge. With “Answer by speaking” on, just say the answer after “that is” – no typing needed (needs microphone permission and internet). Some voices have a top speed, so 3× and 4× may sound the same.',
    },
    {
      id: 'mixed', title: 'Mixed Level Practice', short: '★', color: '#475569',
      desc: 'Every sum type of your level, shuffled together.',
      fields: [F.sel('level', 'Level', LEVEL_OPTS, 1), COUNT, TIME],
      gen: (s) => Gen.mixedForLevel(s.level),
    },
  ];
  const modById = (id) => MODULES.find((m) => m.id === id);

  /* ---------------- Form helpers ---------------- */
  function fieldsHTML(fields, vals) {
    return '<div class="form-grid">' + fields.map((f) => {
      const v = vals[f.k] ?? f.def;
      if (f.type === 'bool') return `<label class="toggle"><input type="checkbox" data-k="${f.k}" ${v ? 'checked' : ''}> ${esc(f.label)}</label>`;
      if (f.type === 'select') return `<div class="field"><label>${esc(f.label)}</label><select data-k="${f.k}">${f.options.map(([ov, ol]) => `<option value="${ov}" ${String(ov) === String(v) ? 'selected' : ''}>${esc(ol)}</option>`).join('')}</select></div>`;
      return `<div class="field"><label>${esc(f.label)}</label><input type="number" data-k="${f.k}" min="${f.min}" max="${f.max}" value="${v}">${f.hint ? `<div class="hint">${esc(f.hint)}</div>` : ''}</div>`;
    }).join('') + '</div>';
  }
  function readFields(root, fields) {
    const o = {};
    fields.forEach((f) => {
      const inp = root.querySelector(`[data-k="${f.k}"]`);
      if (!inp) return;
      if (f.type === 'bool') o[f.k] = inp.checked;
      else if (f.type === 'num') { let n = parseFloat(inp.value); if (isNaN(n)) n = f.def; o[f.k] = Math.min(f.max, Math.max(f.min, Math.round(n))); }
      else { const s = inp.value; o[f.k] = s !== '' && !isNaN(+s) ? +s : s; }
    });
    if (o.minDigits && o.maxDigits && o.maxDigits < o.minDigits) o.maxDigits = o.minDigits;
    return o;
  }
  function setFields(root, vals) {
    for (const k in vals) {
      const inp = root.querySelector(`[data-k="${k}"]`);
      if (!inp) continue;
      if (inp.type === 'checkbox') inp.checked = !!vals[k]; else inp.value = vals[k];
    }
  }
  const defaults = (fields) => Object.fromEntries(fields.map((f) => [f.k, f.def]));

  /* ---------------- Question rendering ---------------- */
  function listHTML(q) {
    const dense = q.items.length > 8;
    return `<div class="list-sum${dense ? ' dense' : ''}">${q.items.map((it) => `<div class="${it.neg ? 'neg' : ''}">${it.neg ? '−' : ''}${esc(it.n)}</div>`).join('')}<div class="rule"></div></div>`;
  }
  function renderStatic(q, body) {
    body.innerHTML = q.kind === 'inline' ? `<div class="inline-sum">${esc(q.text)} = ?</div>` : listHTML(q);
  }
  function keypadHTML() {
    const k = (v, cls = '') => `<button type="button" data-key="${v}" class="${cls}">${v === 'back' ? '⌫' : v === 'enter' ? '↵' : v}</button>`;
    return `<div class="keypad">${k(7)}${k(8)}${k(9)}${k('back', 'k-del')}${k(4)}${k(5)}${k(6)}${k('enter', 'k-enter')}${k(1)}${k(2)}${k(3)}${k('C', 'k-del')}${k(0)}${k('.')}</div>`;
  }
  function bindKeypad(root, input, onEnter) {
    $$('.keypad button', root).forEach((b) => b.addEventListener('click', () => {
      const v = b.dataset.key;
      if (v === 'enter') return onEnter();
      if (input.disabled) return;
      if (v === 'back') input.value = input.value.slice(0, -1);
      else if (v === 'C') input.value = '';
      else input.value += v;
      input.dispatchEvent(new Event('input'));
    }));
  }

  /* =========================================================
     HOME
     ========================================================= */
  function renderHome() {
    const st = getStats();
    const goalPct = Math.min(100, Math.round((st.todayCount / Math.max(1, profile.goal)) * 100));
    const name = profile.name ? esc(profile.name) : 'Champion';
    app.innerHTML = `
      <div class="card hero">
        <div>
          <h1>Hello, ${name}! 👋</h1>
          <p class="muted">${st.todayCount >= profile.goal ? 'Daily goal reached – amazing work! 🏆' : 'Practise a little every day to become an abacus master.'}</p>
          <div class="small">Today's goal: <b>${st.todayCount} / ${profile.goal}</b> sums</div>
          <div class="goal-bar"><div style="width:${goalPct}%"></div></div>
          ${profile.name ? '' : `<div class="row" style="margin-top:.9rem"><input type="text" id="nameIn" placeholder="What's your name?" style="max-width:220px"><button class="btn btn-accent btn-sm" id="nameSave">Save</button></div>`}
        </div>
        <div class="hero-stats">
          <div class="hero-stat"><b>🔥 ${st.streak}</b>day streak</div>
          <div class="hero-stat"><b>${st.total}</b>sums solved</div>
          <div class="hero-stat"><b>${st.acc}%</b>accuracy</div>
        </div>
      </div>

      <div class="section-title">Practice</div>
      <div class="grid grid-3">
        ${MODULES.map((m) => `
          <a class="module-card" href="#/practice/${m.id}" style="--mc:${m.color}">
            <div class="module-icon">${m.short}</div>
            <h3>${esc(m.title)}</h3>
            <p>${esc(m.desc)}</p>
          </a>`).join('')}
      </div>

      <div class="section-title">More</div>
      <div class="grid grid-3">
        <a class="module-card" href="#/abacus" style="--mc:#b45309"><div class="module-icon">🧮</div><h3>Virtual Abacus</h3><p>Play with beads, read & set numbers, learn formulas.</p></a>
        <a class="module-card" href="#/exam" style="--mc:#be123c"><div class="module-icon">📝</div><h3>Mock Exam</h3><p>Timed exam paper for Levels 1–10 with full results.</p></a>
        <a class="module-card" href="#/worksheet" style="--mc:#0369a1"><div class="module-icon">🖨️</div><h3>Printable Worksheets</h3><p>Generate paper practice sheets with answer keys.</p></a>
        <a class="module-card" href="#/progress" style="--mc:#15803d"><div class="module-icon">📈</div><h3>My Progress</h3><p>Accuracy, speed, streaks and history.</p></a>
      </div>`;
    const save = $('#nameSave');
    if (save) {
      const doSave = () => { const v = $('#nameIn').value.trim(); if (v) { profile.name = v; saveProfile(); renderHome(); } };
      save.addEventListener('click', doSave);
      $('#nameIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') doSave(); });
    }
  }

  /* =========================================================
     PRACTICE – setup
     ========================================================= */
  function renderPracticeSetup([id]) {
    const mod = modById(id);
    if (!mod) { location.hash = '#/home'; return; }
    const saved = Store.get('settings.' + mod.id, {});
    const vals = { ...defaults(mod.fields), ...saved };
    app.innerHTML = `
      <div class="row" style="margin-bottom:1rem"><a href="#/home" class="btn btn-ghost btn-sm">← Back</a></div>
      <div class="card">
        <div class="row" style="margin-bottom:1rem">
          <div class="module-icon" style="--mc:${mod.color};background:${mod.color}">${mod.short}</div>
          <div><h1 style="margin:0">${esc(mod.title)}</h1><div class="muted">${esc(mod.desc)}</div></div>
        </div>
        ${mod.fromLevel ? `<div class="field" style="max-width:300px;margin-bottom:1.2rem"><label>Quick preset by level</label><select id="lvlPreset"><option value="">— choose a level —</option>${LEVEL_OPTS.map(([n, t]) => `<option value="${n}">${t}</option>`).join('')}</select></div>` : ''}
        <div id="form">${fieldsHTML(mod.fields, vals)}</div>
        ${mod.tip ? `<p class="muted small" style="margin-top:1rem">💡 ${esc(mod.tip)}</p>` : ''}
        <div class="row" style="margin-top:1.4rem">
          <button class="btn btn-lg" id="start">▶ Start practice</button>
          <button class="btn btn-ghost" id="reset">Reset to defaults</button>
        </div>
      </div>
      ${mod.id === 'listening' && !hasSpeech ? '<div class="card" style="color:var(--bad)">Your browser does not support speech. Please use Chrome or Edge for listening sums.</div>' : ''}
      <div class="card"><h3>Sample sum</h3><div id="sample" class="q-card" style="min-height:140px"></div><button class="btn btn-ghost btn-sm" id="newSample">Show another</button></div>`;

    const form = $('#form');
    const showSample = () => {
      const s = readFields(form, mod.fields);
      const q = mod.gen(s);
      const box = $('#sample');
      renderStatic(q.kind === 'inline' ? q : { ...q, kind: 'list' }, box);
      box.insertAdjacentHTML('beforeend', `<div class="muted small" style="margin-top:.5rem">Answer: ${Gen.formatAnswer(q)}</div>`);
    };
    showSample();
    form.addEventListener('change', showSample);
    $('#newSample').addEventListener('click', showSample);
    const preset = $('#lvlPreset');
    if (preset) preset.addEventListener('change', () => {
      if (!preset.value) return;
      const p = mod.fromLevel(Gen.level(+preset.value));
      if (!p) { toast('This level does not include ' + mod.title.toLowerCase()); return; }
      setFields(form, p);
      showSample();
      toast('Level ' + preset.value + ' settings loaded');
    });
    $('#reset').addEventListener('click', () => { form.innerHTML = fieldsHTML(mod.fields, defaults(mod.fields)); showSample(); });
    $('#start').addEventListener('click', () => {
      const s = readFields(form, mod.fields);
      Store.set('settings.' + mod.id, s);
      startSession(mod, s);
    });
  }

  /* =========================================================
     PRACTICE – session
     ========================================================= */
  function startSession(mod, settings, fixedQs) {
    runCleanups();
    if (hasSpeech) speechSynthesis.cancel();
    const tok = ++runToken;
    const total = fixedQs ? fixedQs.length : settings.count || 20;
    const timeLimit = fixedQs ? 0 : (settings.time || 0) * 60000;
    const S = { i: 0, results: [], start: Date.now(), qStart: Date.now(), q: null, answered: false, playing: false, done: false };

    app.innerHTML = `
      <div class="practice">
        <div class="practice-head">
          <button class="btn btn-ghost btn-sm" id="pQuit">✕ End</button>
          <h2 style="margin:0">${esc(mod.title)}${fixedQs ? ' – retry' : ''}</h2>
          <span class="spacer"></span>
          <span class="pill" id="pCount"></span>
          <span class="pill ok" id="pOk">✔ 0</span>
          <span class="pill bad" id="pBad">✘ 0</span>
          <span class="pill timer" id="pTimer">0:00</span>
        </div>
        <div class="progress-track"><div id="pBar" style="width:0"></div></div>
        <div class="card q-card" id="qCard">
          <div class="q-num" id="qNum"></div>
          <div id="qBody"></div>
          <div class="feedback" id="fb"></div>
        </div>
        <div class="card">
          <div class="answer-row">
            <input class="answer-input" id="ans" inputmode="decimal" autocomplete="off" placeholder="Your answer">
            ${Voice.supported ? '<button class="btn btn-lg btn-ghost mic-btn" id="mic" title="Answer by voice">🎤</button>' : ''}
            <button class="btn btn-lg" id="submit">Check</button>
          </div>
          <div id="micStatus" class="mic-status"></div>
          <div class="row" style="margin-top:.6rem">
            <button class="btn btn-ghost btn-sm" id="skip">Skip</button>
            <button class="btn btn-ghost btn-sm hidden" id="replay">🔁 Replay</button>
            <span class="spacer"></span><span class="muted small">Press Enter to check / continue</span>
          </div>
          ${profile.keypad ? keypadHTML() : ''}
        </div>
      </div>`;

    const ans = $('#ans'), fb = $('#fb'), qCard = $('#qCard'), qBody = $('#qBody');
    const replayBtn = $('#replay');

    function updateHead() {
      const ok = S.results.filter((r) => r.ok).length;
      $('#pCount').textContent = `${Math.min(S.i + (S.answered ? 0 : 1), total)} / ${total}`;
      $('#pOk').textContent = '✔ ' + ok;
      $('#pBad').textContent = '✘ ' + (S.results.length - ok);
      $('#pBar').style.width = (S.results.length / total) * 100 + '%';
    }
    function tick() {
      const el = $('#pTimer');
      if (!el) return;
      if (timeLimit) {
        const left = timeLimit - (Date.now() - S.start);
        el.textContent = '⏱ ' + fmtClock(left);
        el.classList.toggle('low', left < 30000);
        if (left <= 0) finish();
      } else el.textContent = '⏱ ' + fmtClock(Date.now() - S.start);
    }
    const timer = setInterval(tick, 250);
    onLeave(() => clearInterval(timer));
    tick();

    async function playFlash(q) {
      S.playing = true; ans.disabled = true;
      qBody.innerHTML = '<div class="flash-number small-txt" id="fn">Get ready…</div>';
      const fn = $('#fn');
      if (!(await sleep(500, tok))) return;
      for (const c of ['3', '2', '1']) {
        fn.className = 'flash-number small-txt'; fn.textContent = c; beep(520, 0.07);
        if (!(await sleep(550, tok))) return;
      }
      const show = (+settings.speed || 1) * 1000;
      const gap = Math.min(150, show * 0.2);
      for (const it of q.items) {
        fn.className = 'flash-number' + (it.neg ? ' neg' : '');
        fn.textContent = (it.neg ? '−' : '') + it.n;
        beep(760, 0.04, 'sine', 0.06);
        if (!(await sleep(show - gap, tok))) return;
        fn.textContent = '';
        if (!(await sleep(gap, tok))) return;
      }
      fn.className = 'flash-number small-txt'; fn.textContent = 'What is the total?';
      S.playing = false; S.qStart = Date.now(); ans.disabled = false;
      afterPlay();
    }

    async function playListen(q) {
      if (!hasSpeech) { renderStatic({ ...q, kind: 'list' }, qBody); ans.disabled = false; ans.focus(); return; }
      stopMic();
      S.playing = true; ans.disabled = true; replayBtn.disabled = true;
      qBody.innerHTML = '<div class="listen-icon speaking">🔊</div><div class="muted" id="lsTxt">Listen carefully…</div>';
      speechSynthesis.cancel();
      if (!(await sleep(250, tok))) return;
      const rate = +settings.rate || 1;
      // Speak the sum in a few longer phrases instead of one utterance per number:
      // this removes the start-up delay between numbers, so fast speeds really are fast.
      const parts = q.items.map((it, i) => (i === 0 ? it.n : (it.neg ? 'minus ' : 'plus ') + it.n));
      const sep = rate >= 2 ? ' ' : ', ';
      for (let i = 0; i < parts.length; i += 5) {
        await speak(parts.slice(i, i + 5).join(sep), rate);
        if (tok !== runToken) return;
      }
      await speak('that is', rate);
      if (tok !== runToken) return;
      const icon = $('.listen-icon', qBody);
      if (icon) icon.classList.remove('speaking');
      $('#lsTxt').textContent = voiceAuto ? 'Say your answer' : 'Type or say your answer';
      S.playing = false; replayBtn.disabled = false; S.qStart = Date.now(); ans.disabled = false;
      afterPlay();
    }

    /* ----- voice answers ----- */
    const voiceAuto = !!settings.voice && Voice.supported;
    const micBtn = $('#mic'), micStatus = $('#micStatus');
    let rec = null, micTries = 0;
    function setMicStatus(txt, cls = '') { micStatus.textContent = txt; micStatus.className = 'mic-status ' + cls; }
    function stopMic() {
      if (rec) { rec.stop(); rec = null; }
      if (micBtn) micBtn.classList.remove('listening');
    }
    function startMic(auto) {
      if (!Voice.supported || S.done || S.answered || S.playing || ans.disabled) return;
      stopMic();
      const myQ = S.q;
      micBtn.classList.add('listening');
      setMicStatus('🎤 Listening… say your answer', 'on');
      rec = Voice.listen({
        onResult: (n, heard) => {
          if (S.q !== myQ || S.answered) return;
          if (n === null) { setMicStatus(`Heard “${heard}” – that is not a number. Try again.`, 'warn'); return; }
          ans.value = String(n);
          setMicStatus(`Heard: ${heard}`);
          submit();
        },
        onError: (code) => {
          if (code === 'not-allowed' || code === 'service-not-allowed') { micTries = 99; setMicStatus('Microphone is blocked. Allow microphone access for this page in the browser and tap 🎤.', 'warn'); }
          else if (code === 'network') { micTries = 99; setMicStatus('Voice answers need an internet connection.', 'warn'); }
        },
        onEnd: () => {
          rec = null;
          micBtn.classList.remove('listening');
          if (S.q !== myQ || S.answered || S.done || tok !== runToken) return;
          if (auto && micTries < 3) { micTries++; setTimeout(() => startMic(true), 150); }
          else if (micTries < 99) setMicStatus('Tap 🎤 to answer by voice, or type it.');
        },
      });
    }
    function afterPlay() {
      micTries = 0;
      if (voiceAuto) startMic(true); else ans.focus();
    }
    onLeave(stopMic);

    function next() {
      if (S.done) return;
      if (S.i >= total) return finish();
      S.q = fixedQs ? fixedQs[S.i] : mod.gen(settings);
      S.answered = false;
      stopMic(); setMicStatus(voiceAuto ? '' : (Voice.supported ? 'Tip: tap 🎤 to answer by voice' : ''));
      ans.value = ''; fb.textContent = ''; fb.className = 'feedback';
      qCard.className = 'card q-card';
      $('#qNum').textContent = `Question ${S.i + 1}`;
      $('#submit').textContent = 'Check';
      replayBtn.classList.toggle('hidden', !(S.q.kind === 'listen' && settings.replay !== false));
      updateHead();
      if (S.q.kind === 'flash') playFlash(S.q);
      else if (S.q.kind === 'listen') playListen(S.q);
      else { renderStatic(S.q, qBody); S.qStart = Date.now(); ans.disabled = false; afterPlay(); }
    }

    function record(given, ok) {
      S.results.push({ q: S.q, given, ok, ms: Date.now() - S.qStart });
      S.i++; S.answered = true;
      updateHead();
    }

    function submit() {
      if (S.done) return;
      if (S.answered) return next();
      if (S.playing || ans.disabled) return;
      const v = ans.value.trim();
      if (v === '') { ans.focus(); return; }
      stopMic();
      const ok = Gen.checkAnswer(S.q, v);
      record(v, ok);
      if (S.q.kind === 'listen' || S.q.kind === 'flash') renderStatic({ ...S.q, kind: 'list' }, qBody);
      $('#submit').textContent = 'Next →';
      const idx = S.i;
      const autoGo = (ms) => setTimeout(() => { if (tok === runToken && S.answered && S.i === idx) next(); }, ms);
      if (ok) {
        sndOk();
        qCard.classList.add('correct');
        fb.className = 'feedback ok'; fb.textContent = Gen.pick(PRAISE);
        if (profile.autoNext || voiceAuto) autoGo(voiceAuto ? 1000 : 700);
      } else {
        sndBad();
        qCard.classList.add('wrong');
        fb.className = 'feedback bad';
        fb.innerHTML = `✘ Correct answer: ${Gen.formatAnswer(S.q)}<div class="small muted">${voiceAuto ? 'Next sum starts in a moment…' : 'Press Enter for the next sum'}</div>`;
        if (voiceAuto) autoGo(2800);
      }
    }

    function skip() {
      if (S.done) return;
      if (S.answered) return next();
      record('', false);
      if (S.q.kind === 'listen' || S.q.kind === 'flash') renderStatic({ ...S.q, kind: 'list' }, qBody);
      next();
    }

    function finish() {
      if (S.done) return;
      S.done = true;
      stopMic();
      clearInterval(timer);
      runToken++;
      if (hasSpeech) speechSynthesis.cancel();
      const timeMs = Date.now() - S.start;
      const correct = S.results.filter((r) => r.ok).length;
      if (S.results.length) {
        addHistory({ module: mod.id, title: mod.title, date: Date.now(), total: S.results.length, correct, timeMs });
      }
      renderSummary(mod, settings, S.results, timeMs);
    }

    $('#submit').addEventListener('click', submit);
    $('#skip').addEventListener('click', skip);
    replayBtn.addEventListener('click', () => { if (!S.playing && !S.answered) playListen(S.q); });
    if (micBtn) micBtn.addEventListener('click', () => { if (rec) { micTries = 99; stopMic(); setMicStatus('Tap 🎤 to answer by voice, or type it.'); } else { micTries = 0; startMic(false); } });
    $('#pQuit').addEventListener('click', () => { if (!S.results.length || confirm('End this practice session now?')) finish(); });
    ans.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    ans.addEventListener('input', () => { ans.value = ans.value.replace(/[^0-9.\-]/g, ''); });
    const keyHandler = (e) => { if (e.key === 'Enter' && S.answered && document.activeElement !== ans) { e.preventDefault(); submit(); } };
    document.addEventListener('keydown', keyHandler);
    onLeave(() => document.removeEventListener('keydown', keyHandler));
    bindKeypad(app, ans, submit);
    next();
  }

  /* ---------------- Summary ---------------- */
  function renderSummary(mod, settings, results, timeMs) {
    runCleanups();
    const correct = results.filter((r) => r.ok).length;
    const n = results.length;
    const acc = n ? Math.round((correct / n) * 100) : 0;
    const wrong = results.filter((r) => !r.ok).map((r) => r.q);
    const okTimes = results.filter((r) => r.ok).map((r) => r.ms);
    const msg = acc >= 90 ? 'Outstanding! You are an abacus star! 🌟' : acc >= 70 ? 'Very good! Keep practising! 💪' : acc >= 40 ? 'Good try! Practice makes perfect. 🙂' : 'Keep going – every sum makes you stronger! 🌱';
    app.innerHTML = `
      <div class="practice">
        <div class="card" style="text-align:center">
          <div class="stars">${stars(acc)}</div>
          <div class="score-big">${correct} / ${n}</div>
          <h2>${msg}</h2>
          <p class="muted">${esc(mod.title)}</p>
        </div>
        <div class="grid grid-4" style="margin-bottom:1.25rem">
          <div class="stat-tile"><b>${acc}%</b><span>Accuracy</span></div>
          <div class="stat-tile"><b>${fmtDur(timeMs)}</b><span>Total time</span></div>
          <div class="stat-tile"><b>${n ? (timeMs / n / 1000).toFixed(1) + 's' : '–'}</b><span>Avg per sum</span></div>
          <div class="stat-tile"><b>${okTimes.length ? (Math.min(...okTimes) / 1000).toFixed(1) + 's' : '–'}</b><span>Fastest correct</span></div>
        </div>
        <div class="row" style="margin-bottom:1.25rem">
          <button class="btn" id="again">↻ Practise again</button>
          ${wrong.length ? `<button class="btn btn-accent" id="retry">Retry ${wrong.length} wrong sum${wrong.length > 1 ? 's' : ''}</button>` : ''}
          <a class="btn btn-ghost" href="#/practice/${mod.id}">Change settings</a>
          <a class="btn btn-ghost" href="#/home">Home</a>
        </div>
        ${n ? `<div class="card"><h3>Review</h3><div class="table-wrap"><table>
          <tr><th>#</th><th>Sum</th><th>Your answer</th><th>Correct</th><th>Time</th><th></th></tr>
          ${results.map((r, i) => `<tr><td>${i + 1}</td><td class="mono">${esc(Gen.questionText(r.q))}</td><td class="mono">${r.given === '' ? '<span class="muted">skipped</span>' : esc(r.given)}</td><td class="mono">${Gen.formatAnswer(r.q)}</td><td>${(r.ms / 1000).toFixed(1)}s</td><td><span class="tag ${r.ok ? 'ok' : 'bad'}">${r.ok ? '✔' : '✘'}</span></td></tr>`).join('')}
        </table></div></div>` : ''}
      </div>`;
    $('#again').addEventListener('click', () => startSession(mod, settings));
    const retry = $('#retry');
    if (retry) retry.addEventListener('click', () => startSession(mod, settings, wrong));
  }

  /* =========================================================
     VIRTUAL ABACUS
     ========================================================= */
  function renderAbacus() {
    app.innerHTML = `
      <h1>🧮 Virtual Abacus</h1>
      <p class="muted">Click the beads to move them. The upper bead is worth <b>5</b>, each lower bead is worth <b>1</b>. Rods marked with a dot are unit rods.</p>
      <div class="tabs">
        <button class="tab active" data-tab="free">Free play</button>
        <button class="tab" data-tab="read">Read the abacus</button>
        <button class="tab" data-tab="set">Set the number</button>
        <button class="tab" data-tab="learn">Formulas chart</button>
      </div>
      <div id="tabBody"></div>`;
    const body = $('#tabBody');
    const tabs = { free: abFree, read: abRead, set: abSet, learn: abLearn };
    $$('.tab').forEach((t) => t.addEventListener('click', () => {
      $$('.tab').forEach((x) => x.classList.toggle('active', x === t));
      tabs[t.dataset.tab](body);
    }));
    abFree(body);
  }

  function abFree(body) {
    body.innerHTML = `
      <div class="card">
        <div class="row" style="margin-bottom:.75rem">
          <div class="field"><label>Rods</label><select id="rods">${[3, 5, 7, 9, 11, 13, 15].map((n) => `<option ${n === 9 ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
          <label class="toggle"><input type="checkbox" id="showVal" checked> Show value</label>
          <label class="toggle"><input type="checkbox" id="showDig"> Show rod digits</label>
          <span class="spacer"></span>
          <div class="field"><label>Set a number</label><div class="row"><input type="number" id="setNum" style="width:150px" min="0"><button class="btn btn-sm" id="setBtn">Set</button></div></div>
          <button class="btn btn-ghost" id="clr" style="align-self:flex-end">Clear</button>
        </div>
        <div class="abacus-value" id="abVal">0</div>
        <div class="abacus-wrap" id="ab"></div>
      </div>`;
    let ab;
    const make = () => {
      const v = ab ? ab.getValue() : 0;
      ab = new Abacus($('#ab'), { rods: +$('#rods').value, showDigits: $('#showDig').checked, onChange: (val) => { $('#abVal').textContent = val; } });
      ab.setValue(v);
      $('#abVal').textContent = ab.getValue();
    };
    make();
    $('#rods').addEventListener('change', make);
    $('#showDig').addEventListener('change', make);
    $('#showVal').addEventListener('change', (e) => $('#abVal').classList.toggle('hidden', !e.target.checked));
    $('#clr').addEventListener('click', () => ab.clear());
    const doSet = () => { const n = parseInt($('#setNum').value, 10); if (!isNaN(n) && n >= 0) { ab.setValue(n); $('#abVal').textContent = ab.getValue(); } };
    $('#setBtn').addEventListener('click', doSet);
    $('#setNum').addEventListener('keydown', (e) => { if (e.key === 'Enter') doSet(); });
  }

  function abRead(body) {
    let score = 0, tries = 0, target = 0, checked = false;
    body.innerHTML = `
      <div class="card">
        <div class="row" style="margin-bottom:.75rem">
          <div class="field"><label>Digits</label><select id="dg">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<option ${n === 2 ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
          <span class="spacer"></span><span class="pill" id="sc">Score 0 / 0</span>
        </div>
        <p><b>What number is shown on the abacus?</b></p>
        <div class="abacus-wrap" id="ab"></div>
        <div class="answer-row" style="max-width:420px;margin:1rem auto 0"><input class="answer-input" id="ans" inputmode="numeric" placeholder="Number"><button class="btn btn-lg" id="chk">Check</button></div>
        <div class="feedback" id="fb" style="text-align:center"></div>
      </div>`;
    const newQ = () => {
      const d = +$('#dg').value;
      target = Gen.nDigit(d);
      const ab = new Abacus($('#ab'), { rods: Math.max(5, d + 1), interactive: false });
      ab.setValue(target);
      $('#ans').value = ''; $('#fb').textContent = ''; checked = false; $('#chk').textContent = 'Check';
      $('#ans').focus();
    };
    const check = () => {
      if (checked) return newQ();
      const v = $('#ans').value.trim();
      if (!v) return;
      tries++; checked = true;
      const ok = +v === target;
      if (ok) { score++; sndOk(); $('#fb').className = 'feedback ok'; $('#fb').textContent = 'Correct! ' + Gen.pick(PRAISE); }
      else { sndBad(); $('#fb').className = 'feedback bad'; $('#fb').textContent = `Not quite – it shows ${target}`; }
      $('#sc').textContent = `Score ${score} / ${tries}`;
      $('#chk').textContent = 'Next →';
    };
    $('#dg').addEventListener('change', newQ);
    $('#chk').addEventListener('click', check);
    $('#ans').addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
    newQ();
  }

  function abSet(body) {
    let score = 0, tries = 0, target = 0, ab, checked = false;
    body.innerHTML = `
      <div class="card" style="text-align:center">
        <div class="row" style="margin-bottom:.75rem">
          <div class="field" style="text-align:left"><label>Digits</label><select id="dg">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<option ${n === 3 ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
          <span class="spacer"></span><span class="pill" id="sc">Score 0 / 0</span>
        </div>
        <p><b>Show this number on the abacus:</b></p>
        <div class="abacus-value" id="tgt"></div>
        <div class="abacus-wrap" id="ab"></div>
        <div class="row" style="justify-content:center;margin-top:1rem"><button class="btn btn-ghost" id="clr">Clear</button><button class="btn btn-lg" id="chk">Check</button></div>
        <div class="feedback" id="fb"></div>
      </div>`;
    const newQ = () => {
      const d = +$('#dg').value;
      target = Gen.nDigit(d);
      $('#tgt').textContent = target;
      ab = new Abacus($('#ab'), { rods: Math.max(5, d + 1) });
      $('#fb').textContent = ''; checked = false; $('#chk').textContent = 'Check';
    };
    const check = () => {
      if (checked) return newQ();
      tries++; checked = true;
      const v = ab.getValue();
      if (v === target) { score++; sndOk(); $('#fb').className = 'feedback ok'; $('#fb').textContent = 'Perfect! ' + Gen.pick(PRAISE); }
      else {
        sndBad(); $('#fb').className = 'feedback bad'; $('#fb').textContent = `Your abacus shows ${v}. Here is ${target}:`;
        ab.setValue(target);
      }
      $('#sc').textContent = `Score ${score} / ${tries}`;
      $('#chk').textContent = 'Next →';
    };
    $('#dg').addEventListener('change', newQ);
    $('#clr').addEventListener('click', () => ab.clear());
    $('#chk').addEventListener('click', check);
    newQ();
  }

  function abLearn(body) {
    const rows = (arr) => arr.map(([a, b]) => `<tr><td class="mono"><b>${a}</b></td><td class="mono">${b}</td></tr>`).join('');
    body.innerHTML = `
      <div class="grid grid-2">
        <div class="card"><h3>Small friends (5 complements)</h3><p class="muted small">Pairs that make 5: 1 + 4, 2 + 3</p>
          <table><tr><th>Add</th><th>Do this</th></tr>${rows([['+1', '+5 −4'], ['+2', '+5 −3'], ['+3', '+5 −2'], ['+4', '+5 −1']])}</table>
          <table style="margin-top:.75rem"><tr><th>Subtract</th><th>Do this</th></tr>${rows([['−1', '+4 −5'], ['−2', '+3 −5'], ['−3', '+2 −5'], ['−4', '+1 −5']])}</table></div>
        <div class="card"><h3>Big friends (10 complements)</h3><p class="muted small">Pairs that make 10: 1+9, 2+8, 3+7, 4+6, 5+5</p>
          <table><tr><th>Add</th><th>Do this</th></tr>${rows([['+1', '−9 +10'], ['+2', '−8 +10'], ['+3', '−7 +10'], ['+4', '−6 +10'], ['+5', '−5 +10'], ['+6', '−4 +10'], ['+7', '−3 +10'], ['+8', '−2 +10'], ['+9', '−1 +10']])}</table></div>
        <div class="card"><h3>Big friends – subtraction</h3>
          <table><tr><th>Subtract</th><th>Do this</th></tr>${rows([['−1', '−10 +9'], ['−2', '−10 +8'], ['−3', '−10 +7'], ['−4', '−10 +6'], ['−5', '−10 +5'], ['−6', '−10 +4'], ['−7', '−10 +3'], ['−8', '−10 +2'], ['−9', '−10 +1']])}</table></div>
        <div class="card"><h3>Mix family (5 + 10 combined)</h3>
          <table><tr><th>Add</th><th>Do this</th></tr>${rows([['+6', '+1 −5 +10'], ['+7', '+2 −5 +10'], ['+8', '+3 −5 +10'], ['+9', '+4 −5 +10']])}</table>
          <table style="margin-top:.75rem"><tr><th>Subtract</th><th>Do this</th></tr>${rows([['−6', '−10 +5 −1'], ['−7', '−10 +5 −2'], ['−8', '−10 +5 −3'], ['−9', '−10 +5 −4']])}</table></div>
      </div>
      <div class="card"><h3>Finger rules</h3>
        <ul>
          <li><b>Thumb</b> – moves lower beads <b>up</b> (adding 1–4).</li>
          <li><b>Index finger</b> – moves lower beads <b>down</b> (subtracting 1–4) and moves the upper bead up and down.</li>
          <li>Always work from the <b>left</b> (highest place) to the <b>right</b>.</li>
        </ul>
        <a class="btn" href="#/practice/formula">Practise formulas →</a>
      </div>`;
  }

  /* =========================================================
     MOCK EXAM
     ========================================================= */
  function renderExamSetup() {
    const saved = Store.get('settings.exam', { level: 1, minutes: 10, per: 10 });
    app.innerHTML = `
      <h1>📝 Mock Exam</h1>
      <p class="muted">A timed exam paper with all sections of your level. You can move between questions and change answers before submitting.</p>
      <div class="card">
        <div class="form-grid">
          <div class="field"><label>Level</label><select id="lvl">${LEVEL_OPTS.map(([n, t]) => `<option value="${n}" ${n === saved.level ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
          <div class="field"><label>Time (minutes)</label><input type="number" id="mins" min="1" max="120" value="${saved.minutes}"></div>
          <div class="field"><label>Questions per section</label><select id="per">${[5, 10, 15, 20, 25, 30].map((n) => `<option ${n === saved.per ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        </div>
        <div id="secInfo" style="margin-top:1rem"></div>
        <button class="btn btn-lg" id="go" style="margin-top:1rem">▶ Start exam</button>
      </div>
      <div class="card"><h3>Past exams</h3><div id="pastExams"></div></div>`;
    const info = () => {
      const secs = Gen.levelSections(+$('#lvl').value);
      const per = +$('#per').value;
      $('#secInfo').innerHTML = `<b>Sections:</b> ${secs.map((s) => `${esc(s.title)} (${per})`).join(' · ')} — <b>${secs.length * per}</b> questions in total`;
    };
    info();
    $('#lvl').addEventListener('change', info);
    $('#per').addEventListener('change', info);
    $('#go').addEventListener('click', () => {
      const cfg = { level: +$('#lvl').value, minutes: Math.max(1, Math.min(120, +$('#mins').value || 10)), per: +$('#per').value };
      Store.set('settings.exam', cfg);
      startExam(cfg);
    });
    const past = getHistory().filter((r) => r.exam).slice(-10).reverse();
    $('#pastExams').innerHTML = past.length ? `<div class="table-wrap"><table><tr><th>Date</th><th>Exam</th><th>Score</th><th>Accuracy</th><th>Time</th></tr>${past.map((r) => `<tr><td>${fmtDate(r.date)}</td><td>${esc(r.title)}</td><td>${r.correct} / ${r.total}</td><td>${Math.round((r.correct / r.total) * 100)}%</td><td>${fmtDur(r.timeMs)}</td></tr>`).join('')}</table></div>` : '<div class="empty">No exams taken yet.</div>';
  }

  function startExam(cfg) {
    runCleanups();
    const tok = ++runToken;
    const sections = Gen.levelSections(cfg.level);
    const qs = [];
    sections.forEach((sec) => { for (let i = 0; i < cfg.per; i++) { const q = sec.gen(); q.section = sec.title; qs.push(q); } });
    const answers = new Array(qs.length).fill('');
    const start = Date.now();
    const end = start + cfg.minutes * 60000;
    let cur = 0, submitted = false;
    const L = Gen.level(cfg.level);

    app.innerHTML = `
      <div class="row" style="margin-bottom:1rem"><h2 style="margin:0">📝 ${esc(L.name)} – Mock Exam</h2></div>
      <div class="exam-layout">
        <div>
          <div class="card q-card" style="min-height:300px">
            <div class="q-num" id="qNum"></div>
            <span class="section-label" id="secLbl"></span>
            <div id="qBody"></div>
          </div>
          <div class="card">
            <div class="answer-row"><input class="answer-input" id="ans" inputmode="decimal" autocomplete="off" placeholder="Your answer"></div>
            <div class="row" style="margin-top:.75rem">
              <button class="btn btn-ghost" id="prev">← Previous</button>
              <span class="spacer"></span>
              <button class="btn" id="next">Next →</button>
            </div>
            ${profile.keypad ? keypadHTML() : ''}
          </div>
        </div>
        <div class="card">
          <div style="text-align:center"><div class="muted small">Time left</div><div class="score-big" id="eTimer" style="font-size:2.4rem"></div></div>
          <div class="muted small" style="margin:.5rem 0" id="ansCount"></div>
          <div class="palette" id="pal">${qs.map((_, i) => `<button data-i="${i}">${i + 1}</button>`).join('')}</div>
          <button class="btn btn-ok" id="submitExam" style="width:100%;margin-top:1rem">Submit exam</button>
        </div>
      </div>`;

    const ans = $('#ans');
    function show(i) {
      cur = Math.max(0, Math.min(qs.length - 1, i));
      const q = qs[cur];
      $('#qNum').textContent = `Question ${cur + 1} of ${qs.length}`;
      $('#secLbl').textContent = q.section;
      renderStatic(q, $('#qBody'));
      ans.value = answers[cur];
      $$('#pal button').forEach((b, k) => { b.classList.toggle('current', k === cur); b.classList.toggle('answered', answers[k] !== ''); });
      $('#ansCount').textContent = `Answered ${answers.filter((a) => a !== '').length} of ${qs.length}`;
      $('#next').textContent = cur === qs.length - 1 ? 'Finish ✓' : 'Next →';
      ans.focus();
    }
    function saveCur() { answers[cur] = ans.value.trim(); }
    ans.addEventListener('input', () => {
      ans.value = ans.value.replace(/[^0-9.\-]/g, '');
      saveCur();
      $$('#pal button')[cur].classList.toggle('answered', answers[cur] !== '');
      $('#ansCount').textContent = `Answered ${answers.filter((a) => a !== '').length} of ${qs.length}`;
    });
    const goNext = () => { saveCur(); if (cur === qs.length - 1) submit(false); else show(cur + 1); };
    ans.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); goNext(); } });
    $('#next').addEventListener('click', goNext);
    $('#prev').addEventListener('click', () => { saveCur(); show(cur - 1); });
    $$('#pal button').forEach((b) => b.addEventListener('click', () => { saveCur(); show(+b.dataset.i); }));
    $('#submitExam').addEventListener('click', () => submit(false));
    bindKeypad(app, ans, goNext);

    const timer = setInterval(() => {
      const left = end - Date.now();
      const el = $('#eTimer');
      if (el) { el.textContent = fmtClock(left); el.style.color = left < 60000 ? 'var(--bad)' : ''; }
      if (left <= 0) submit(true);
    }, 250);
    onLeave(() => clearInterval(timer));

    function submit(auto) {
      if (submitted || tok !== runToken) return;
      saveCur();
      const blank = answers.filter((a) => a === '').length;
      if (!auto && !confirm(blank ? `You have ${blank} unanswered question(s). Submit the exam?` : 'Submit the exam?')) return;
      submitted = true;
      clearInterval(timer);
      if (auto) toast("⏰ Time's up! Exam submitted.");
      const timeMs = Math.min(Date.now(), end) - start;
      const res = qs.map((q, i) => ({ q, given: answers[i], ok: Gen.checkAnswer(q, answers[i]) }));
      const correct = res.filter((r) => r.ok).length;
      addHistory({ module: 'exam', title: `Mock Exam – Level ${cfg.level}`, exam: true, level: cfg.level, date: Date.now(), total: qs.length, correct, timeMs });
      renderExamResult(cfg, sections, res, timeMs);
    }
    show(0);
  }

  function renderExamResult(cfg, sections, res, timeMs) {
    runCleanups();
    const correct = res.filter((r) => r.ok).length;
    const acc = Math.round((correct / res.length) * 100);
    const attempted = res.filter((r) => r.given !== '').length;
    const bySec = sections.map((s) => { const rs = res.filter((r) => r.q.section === s.title); return { title: s.title, n: rs.length, ok: rs.filter((r) => r.ok).length }; });
    const grade = acc >= 90 ? 'Distinction 🏆' : acc >= 75 ? 'First Class 🥇' : acc >= 60 ? 'Pass 🥈' : 'Needs more practice 📚';
    app.innerHTML = `
      <div class="card" style="text-align:center">
        <div class="stars">${stars(acc)}</div>
        <div class="score-big">${correct} / ${res.length}</div>
        <h2>${grade}</h2>
        <p class="muted">Level ${cfg.level} mock exam</p>
      </div>
      <div class="grid grid-4" style="margin-bottom:1.25rem">
        <div class="stat-tile"><b>${acc}%</b><span>Score</span></div>
        <div class="stat-tile"><b>${attempted}</b><span>Attempted</span></div>
        <div class="stat-tile"><b>${attempted - correct}</b><span>Wrong</span></div>
        <div class="stat-tile"><b>${fmtDur(timeMs)}</b><span>Time used</span></div>
      </div>
      <div class="card"><h3>Section results</h3><table><tr><th>Section</th><th>Score</th><th style="width:40%">Accuracy</th></tr>
        ${bySec.map((s) => { const p = Math.round((s.ok / s.n) * 100); return `<tr><td>${esc(s.title)}</td><td>${s.ok} / ${s.n}</td><td><div class="row"><div class="bar" style="flex:1"><div style="width:${p}%;background:${p >= 75 ? 'var(--ok)' : p >= 50 ? 'var(--accent)' : 'var(--bad)'}"></div></div>${p}%</div></td></tr>`; }).join('')}
      </table></div>
      <div class="row" style="margin-bottom:1.25rem"><button class="btn" id="again">↻ New exam paper</button><a class="btn btn-ghost" href="#/exam">Exam settings</a><a class="btn btn-ghost" href="#/home">Home</a></div>
      <div class="card"><h3>Answer review</h3><div class="table-wrap"><table>
        <tr><th>#</th><th>Section</th><th>Sum</th><th>Your answer</th><th>Correct</th><th></th></tr>
        ${res.map((r, i) => `<tr><td>${i + 1}</td><td class="small">${esc(r.q.section)}</td><td class="mono">${esc(Gen.questionText(r.q))}</td><td class="mono">${r.given === '' ? '<span class="muted">—</span>' : esc(r.given)}</td><td class="mono">${Gen.formatAnswer(r.q)}</td><td><span class="tag ${r.ok ? 'ok' : 'bad'}">${r.ok ? '✔' : '✘'}</span></td></tr>`).join('')}
      </table></div></div>`;
    $('#again').addEventListener('click', () => startExam(cfg));
  }

  /* =========================================================
     WORKSHEETS
     ========================================================= */
  const WS_TYPES = ['addsub', 'formula', 'multiply', 'divide', 'decimal', 'decmul', 'tables', 'powers', 'mixed'];
  function renderWorksheet() {
    const saved = Store.get('settings.worksheet', { type: 'addsub', n: 40, title: 'Abacus Practice Sheet', key: true });
    app.innerHTML = `
      <div class="no-print">
        <h1>🖨️ Printable Worksheets</h1>
        <p class="muted">Create a fresh practice sheet for paper practice or homework, with an answer key on a separate page.</p>
        <div class="card">
          <div class="form-grid" style="margin-bottom:1rem">
            <div class="field"><label>Sum type</label><select id="wsType">${WS_TYPES.map((id) => `<option value="${id}" ${id === saved.type ? 'selected' : ''}>${esc(modById(id).title)}</option>`).join('')}</select></div>
            <div class="field"><label>Number of sums</label><input type="number" id="wsN" min="5" max="200" value="${saved.n}"></div>
            <div class="field"><label>Sheet title</label><input type="text" id="wsTitle" value="${esc(saved.title)}"></div>
            <label class="toggle"><input type="checkbox" id="wsKey" ${saved.key ? 'checked' : ''}> Include answer key</label>
          </div>
          <div id="wsFields"></div>
          <div class="row" style="margin-top:1.2rem"><button class="btn" id="wsGen">Generate sheet</button><button class="btn btn-accent" id="wsPrint">🖨️ Print</button></div>
        </div>
      </div>
      <div id="sheet"></div>`;
    const fieldsFor = (id) => modById(id).fields.filter((f) => f.k !== 'count' && f.k !== 'time');
    const drawFields = () => {
      const id = $('#wsType').value;
      $('#wsFields').innerHTML = fieldsHTML(fieldsFor(id), { ...defaults(modById(id).fields), ...Store.get('settings.' + id, {}) });
    };
    drawFields();
    $('#wsType').addEventListener('change', () => { drawFields(); gen(); });
    const gen = () => {
      const id = $('#wsType').value;
      const mod = modById(id);
      const s = readFields($('#wsFields'), fieldsFor(id));
      const n = Math.max(5, Math.min(200, +$('#wsN').value || 40));
      const title = $('#wsTitle').value.trim() || 'Abacus Practice Sheet';
      const key = $('#wsKey').checked;
      Store.set('settings.worksheet', { type: id, n, title, key });
      const qs = Array.from({ length: n }, () => mod.gen(s));
      $('#sheet').innerHTML = sheetHTML(qs, title, mod.title, key);
    };
    $('#wsGen').addEventListener('click', gen);
    $('#wsPrint').addEventListener('click', () => { if (!$('#sheet').innerHTML) gen(); window.print(); });
    gen();
  }

  function sheetHTML(qs, title, sub, key) {
    const allList = qs.every((q) => q.kind === 'list');
    let body;
    if (allList) {
      const maxLen = Math.max(...qs.flatMap((q) => q.items.map((it) => it.n.length + (it.neg ? 1 : 0))));
      const cols = maxLen <= 3 ? 10 : maxLen <= 5 ? 8 : maxLen <= 7 ? 6 : 5;
      body = `<div class="sheet-grid" style="grid-template-columns:repeat(${cols},1fr)">${qs.map((q, i) => `<div class="sheet-cell"><div class="qno">${i + 1}</div><div class="ws-list">${q.items.map((it) => `<div>${it.neg ? '−' : ''}${esc(it.n)}</div>`).join('')}</div><div class="ws-ans"></div></div>`).join('')}</div>`;
    } else {
      body = `<div class="sheet-inline">${qs.map((q, i) => `<div>${i + 1}) ${esc(Gen.questionText(q))} = ____________</div>`).join('')}</div>`;
    }
    return `<div class="sheet">
      <div class="sheet-head"><div><h2 style="margin:0">${esc(title)}</h2><div class="muted small">${esc(sub)} · ${qs.length} sums</div></div>
        <div class="small">Name: <span class="fill"></span><br>Date: <span class="fill"></span> &nbsp; Score: <span class="fill" style="min-width:60px"></span> / ${qs.length}</div></div>
      ${body}
      ${key ? `<div class="answer-key"><h3>Answer key – ${esc(title)}</h3><div class="keys">${qs.map((q, i) => `<div>${i + 1}) ${Gen.formatAnswer(q)}</div>`).join('')}</div></div>` : ''}
    </div>`;
  }

  /* =========================================================
     PROGRESS
     ========================================================= */
  function renderProgress() {
    const h = getHistory();
    const st = getStats();
    // last 14 days
    const days = [];
    for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push({ k: dayKey(d), label: d.getDate() + '/' + (d.getMonth() + 1), n: 0, ok: 0 }); }
    h.forEach((r) => { const d = days.find((x) => x.k === dayKey(r.date)); if (d) { d.n += r.total; d.ok += r.correct; } });
    const max = Math.max(10, ...days.map((d) => d.n));
    const W = 700, H = 220, bw = W / 14;
    const chart = `<svg viewBox="0 0 ${W} ${H + 30}" role="img" aria-label="Sums solved per day">
      ${[0.25, 0.5, 0.75, 1].map((f) => `<line x1="0" x2="${W}" y1="${H - f * H + 10}" y2="${H - f * H + 10}" stroke="#e3e5f0"/>`).join('')}
      ${days.map((d, i) => { const bh = (d.n / max) * (H - 10); const okh = (d.ok / max) * (H - 10); return `
        <rect x="${i * bw + 8}" y="${H - bh + 10}" width="${bw - 16}" height="${bh}" rx="4" fill="#fecaca"><title>${d.label}: ${d.n} sums, ${d.ok} correct</title></rect>
        <rect x="${i * bw + 8}" y="${H - okh + 10}" width="${bw - 16}" height="${okh}" rx="4" fill="#4f46e5"><title>${d.label}: ${d.ok} correct of ${d.n}</title></rect>
        ${d.n ? `<text x="${i * bw + bw / 2}" y="${H - bh + 4}" text-anchor="middle" font-size="11" fill="#6b7090">${d.n}</text>` : ''}
        <text x="${i * bw + bw / 2}" y="${H + 26}" text-anchor="middle" font-size="11" fill="#6b7090">${d.label}</text>`; }).join('')}
    </svg>`;

    const byMod = {};
    h.forEach((r) => { const m = byMod[r.module] || (byMod[r.module] = { title: r.exam ? 'Mock Exams' : r.title, sessions: 0, n: 0, ok: 0, ms: 0 }); m.sessions++; m.n += r.total; m.ok += r.correct; m.ms += r.timeMs; });
    const modRows = Object.values(byMod).sort((a, b) => b.n - a.n);

    app.innerHTML = `
      <h1>📈 My Progress</h1>
      <div class="grid grid-4" style="margin-bottom:1.25rem">
        <div class="stat-tile"><b>${st.total}</b><span>Sums solved</span></div>
        <div class="stat-tile"><b>${st.acc}%</b><span>Overall accuracy</span></div>
        <div class="stat-tile"><b>🔥 ${st.streak}</b><span>Day streak</span></div>
        <div class="stat-tile"><b>${fmtDur(st.time)}</b><span>Practice time</span></div>
        <div class="stat-tile"><b>${st.sessions}</b><span>Sessions</span></div>
        <div class="stat-tile"><b>${st.exams}</b><span>Mock exams</span></div>
      </div>
      <div class="card chart"><h3>Last 14 days</h3><p class="muted small"><span style="color:#4f46e5">■</span> correct &nbsp; <span style="color:#f87171">■</span> wrong</p>${chart}</div>
      <div class="card"><h3>By practice type</h3>${modRows.length ? `<div class="table-wrap"><table><tr><th>Type</th><th>Sessions</th><th>Sums</th><th>Avg time / sum</th><th style="width:35%">Accuracy</th></tr>
        ${modRows.map((m) => { const p = m.n ? Math.round((m.ok / m.n) * 100) : 0; return `<tr><td>${esc(m.title)}</td><td>${m.sessions}</td><td>${m.n}</td><td>${m.n ? (m.ms / m.n / 1000).toFixed(1) + 's' : '–'}</td><td><div class="row"><div class="bar" style="flex:1"><div style="width:${p}%;background:${p >= 75 ? 'var(--ok)' : p >= 50 ? 'var(--accent)' : 'var(--bad)'}"></div></div>${p}%</div></td></tr>`; }).join('')}
      </table></div>` : '<div class="empty">No practice yet – start a session from the Home page!</div>'}</div>
      <div class="card"><h3>Recent sessions</h3>${h.length ? `<div class="table-wrap"><table><tr><th>Date</th><th>Activity</th><th>Score</th><th>Accuracy</th><th>Time</th></tr>
        ${h.slice(-25).reverse().map((r) => `<tr><td>${fmtDate(r.date)}</td><td>${esc(r.title)}</td><td>${r.correct} / ${r.total}</td><td><span class="tag ${r.correct / r.total >= 0.7 ? 'ok' : 'bad'}">${Math.round((r.correct / r.total) * 100)}%</span></td><td>${fmtDur(r.timeMs)}</td></tr>`).join('')}
      </table></div>` : '<div class="empty">Nothing here yet.</div>'}</div>
      <div class="row"><button class="btn btn-ghost" id="exp">⬇ Download backup</button><label class="btn btn-ghost">⬆ Restore backup<input type="file" id="imp" accept=".json" hidden></label><span class="spacer"></span><button class="btn btn-bad" id="clear">Clear all progress</button></div>`;

    $('#clear').addEventListener('click', () => {
      if (confirm('Delete all practice history? This cannot be undone.')) { Store.set('history', []); renderProgress(); toast('Progress cleared'); }
    });
    $('#exp').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({ profile, history: getHistory() }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `abacus-progress-${dayKey(Date.now())}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    $('#imp').addEventListener('change', (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        try {
          const data = JSON.parse(rd.result);
          if (!Array.isArray(data.history)) throw new Error('bad file');
          Store.set('history', data.history.filter((r) => r && typeof r.total === 'number' && typeof r.correct === 'number'));
          if (data.profile) { Object.assign(profile, data.profile); saveProfile(); }
          toast('Backup restored'); renderProgress();
        } catch (err) { toast('That file is not a valid backup'); }
      };
      rd.readAsText(f);
    });
  }

  /* =========================================================
     SETTINGS
     ========================================================= */
  function renderSettings() {
    app.innerHTML = `
      <h1>⚙️ Settings</h1>
      <div class="card">
        <div class="form-grid">
          <div class="field"><label>Student name</label><input type="text" id="sName" value="${esc(profile.name)}"></div>
          <div class="field"><label>Daily goal (sums per day)</label><input type="number" id="sGoal" min="5" max="1000" value="${profile.goal}"></div>
          <label class="toggle"><input type="checkbox" id="sSound" ${profile.sound ? 'checked' : ''}> Sound effects</label>
          <label class="toggle"><input type="checkbox" id="sKeypad" ${profile.keypad ? 'checked' : ''}> On-screen number keypad</label>
          <label class="toggle"><input type="checkbox" id="sAuto" ${profile.autoNext ? 'checked' : ''}> Auto-next after a correct answer</label>
        </div>
        <div class="row" style="margin-top:1.4rem"><button class="btn" id="sSave">Save settings</button><button class="btn btn-ghost" id="sTest">🔊 Test voice</button></div>
      </div>
      <div class="card"><h3>About</h3><p class="muted">Abacus Practice Studio works fully offline in your browser. All progress is saved on this device only. Use <b>Progress → Download backup</b> to move it to another device.</p></div>`;
    $('#sSave').addEventListener('click', () => {
      profile.name = $('#sName').value.trim();
      profile.goal = Math.max(5, Math.min(1000, +$('#sGoal').value || 50));
      profile.sound = $('#sSound').checked;
      profile.keypad = $('#sKeypad').checked;
      profile.autoNext = $('#sAuto').checked;
      saveProfile();
      toast('Settings saved ✔');
    });
    $('#sTest').addEventListener('click', () => {
      if (!hasSpeech) return toast('Speech is not supported in this browser');
      speechSynthesis.cancel();
      speak('Plus 45, minus 12, plus 30. That is', 1);
    });
  }

  /* =========================================================
     ROUTER
     ========================================================= */
  const routes = { home: renderHome, practice: renderPracticeSetup, abacus: renderAbacus, exam: renderExamSetup, worksheet: renderWorksheet, progress: renderProgress, settings: renderSettings };
  function router() {
    runCleanups();
    runToken++;
    if (hasSpeech) speechSynthesis.cancel();
    const parts = location.hash.replace(/^#\/?/, '').split('/');
    const name = routes[parts[0]] ? parts[0] : 'home';
    routes[name](parts.slice(1));
    $$('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.route === name));
    $('#about').hidden = name !== 'home';
    $('#nav').classList.remove('open');
    window.scrollTo(0, 0);
  }
  $('#navToggle').addEventListener('click', () => $('#nav').classList.toggle('open'));
  window.addEventListener('hashchange', router);
  router();
})();
