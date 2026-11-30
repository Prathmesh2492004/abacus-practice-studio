/* =========================================================
   Question generators for every type of abacus sum.
   Every generator returns a question object:
     { kind, items?, text?, answer, dec, label }
   kind:  'list'   – vertical add/sub sum (items = [{n, neg}])
          'inline' – single-line sum (text)
   ========================================================= */
(function () {
  const R = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /** random number with exactly n digits (n>=1, 1-digit means 1..9) */
  function nDigit(n) {
    n = Math.max(1, n | 0);
    if (n === 1) return R(1, 9);
    return R(10 ** (n - 1), 10 ** n - 1);
  }

  function fmt(scaled, dec) {
    if (!dec) return String(scaled);
    return (scaled / 10 ** dec).toFixed(dec);
  }

  /* ---------------- Addition / Subtraction (list sums) ---------------- */
  function listSum(o) {
    const minD = clamp(+o.minDigits || 1, 1, 9);
    const maxD = clamp(Math.max(+o.maxDigits || 1, minD), 1, 9);
    const rows = clamp(+o.rows || 5, 2, 30);
    const dec = clamp(+o.decimals || 0, 0, 4);
    const subtract = !!o.subtract;
    const scale = 10 ** dec;

    const one = () => {
      let n = nDigit(R(minD, maxD)) * scale;
      if (dec) n += R(1, scale - 1);
      return n;
    };

    for (let attempt = 0; attempt < 40; attempt++) {
      const items = [];
      let total = 0;
      let negCount = 0;
      for (let i = 0; i < rows; i++) {
        let n = one();
        let neg = false;
        if (subtract && i > 0 && Math.random() < 0.45) {
          // try a few times to find a number we can subtract without going negative
          for (let t = 0; t < 4 && n > total; t++) n = one();
          if (n <= total) neg = true;
        }
        total += neg ? -n : n;
        if (neg) negCount++;
        items.push({ n: fmt(n, dec), neg });
      }
      // in mixed mode make sure there is at least one subtraction when possible
      if (subtract && rows >= 3 && negCount === 0 && attempt < 39) continue;
      return { kind: 'list', items, answer: total / scale, dec, label: 'Add / Sub' };
    }
  }

  /* ---------------- Abacus formulas (5's & 10's complements) ---------------- */
  const beads = (v) => ({ u: v >= 5 ? 1 : 0, l: v % 5 });

  // classification of a single-digit operation on the unit rod
  function classifyAdd(v, d) {
    const s = v + d;
    if (s <= 9) {
      const a = beads(v), b = beads(d);
      if (a.u + b.u <= 1 && a.l + b.l <= 4) return 'direct';
      return 'small';
    }
    return classifySub(v, 10 - d) === 'direct' ? 'big' : 'mix';
  }
  function classifySub(v, d) {
    if (v - d >= 0) {
      const a = beads(v), b = beads(d);
      if (a.u >= b.u && a.l >= b.l) return 'direct';
      return 'small';
    }
    return classifyAdd(v, 10 - d) === 'direct' ? 'big' : 'mix';
  }

  const FAMILY_ALLOWED = {
    direct: ['direct'],
    small: ['direct', 'small'],
    big: ['direct', 'small', 'big'],
    mix: ['direct', 'small', 'big', 'mix'],
  };

  function formulaSum(o) {
    const family = o.family || 'small';
    const allowed = FAMILY_ALLOWED[family] || FAMILY_ALLOWED.small;
    const rows = clamp(+o.rows || 5, 2, 20);
    const allowSub = o.op === 'mix';

    for (let attempt = 0; attempt < 200; attempt++) {
      let total = R(1, 9);
      if (family === 'direct') total = pick([1, 2, 3, 4, 5, 6, 7, 8]);
      const items = [{ n: String(total), neg: false }];
      let hits = 0;
      let ok = true;
      for (let i = 1; i < rows; i++) {
        const unit = total % 10;
        const cands = [];
        for (let d = 1; d <= 9; d++) {
          // addition
          if (total + d <= 99) {
            const c = classifyAdd(unit, d);
            if (allowed.includes(c)) cands.push({ d, neg: false, c });
          }
          // subtraction
          if (allowSub && total - d >= 0) {
            const c = classifySub(unit, d);
            if (allowed.includes(c)) cands.push({ d, neg: true, c });
          }
        }
        if (!cands.length) { ok = false; break; }
        const target = cands.filter((x) => x.c === family);
        const choice = target.length && Math.random() < 0.65 ? pick(target) : pick(cands);
        if (choice.c === family) hits++;
        total += choice.neg ? -choice.d : choice.d;
        items.push({ n: String(choice.d), neg: choice.neg });
      }
      if (!ok) continue;
      if (family !== 'direct' && hits < Math.min(2, rows - 1)) continue;
      return { kind: 'list', items, answer: total, dec: 0, label: 'Formula' };
    }
    return listSum({ minDigits: 1, maxDigits: 1, rows, subtract: allowSub });
  }

  /* ---------------- Multiplication ---------------- */
  function factor(d) {
    return d <= 1 ? R(2, 9) : nDigit(d);
  }
  function multiply(o) {
    const a = factor(clamp(+o.a || 2, 1, 7));
    const b = factor(clamp(+o.b || 1, 1, 5));
    return { kind: 'inline', text: `${a} × ${b}`, answer: a * b, dec: 0, label: 'Multiplication' };
  }

  /* ---------------- Division (exact) ---------------- */
  function divide(o) {
    let a = clamp(+o.a || 3, 2, 9);
    let b = clamp(+o.b || 1, 1, 5);
    if (a <= b) a = b + 1;
    const lo = 10 ** (a - 1), hi = 10 ** a - 1;
    for (let t = 0; t < 100; t++) {
      const d = factor(b);
      const qlo = Math.max(2, Math.ceil(lo / d));
      const qhi = Math.floor(hi / d);
      if (qlo > qhi) continue;
      const q = R(qlo, qhi);
      return { kind: 'inline', text: `${q * d} ÷ ${d}`, answer: q, dec: 0, label: 'Division' };
    }
    return { kind: 'inline', text: '84 ÷ 4', answer: 21, dec: 0, label: 'Division' };
  }

  /* ---------------- Multiplication tables ---------------- */
  function tables(o) {
    const from = clamp(+o.from || 2, 1, 99);
    const to = clamp(Math.max(+o.to || 10, from), 1, 99);
    const upto = clamp(+o.upto || 10, 5, 20);
    const t = R(from, to), m = R(1, upto);
    return { kind: 'inline', text: `${t} × ${m}`, answer: t * m, dec: 0, label: 'Tables' };
  }

  /* ---------------- Squares, roots, cubes ---------------- */
  function powers(o) {
    let type = o.type || 'square';
    if (type === 'mix') type = pick(['square', 'sqrt', 'cube', 'cbrt']);
    const digits = clamp(+o.digits || 2, 1, 4);
    let n = nDigit(digits);
    if (n < 2) n = 2;
    switch (type) {
      case 'sqrt': return { kind: 'inline', text: `√${n * n}`, answer: n, dec: 0, label: 'Square root' };
      case 'cube': return { kind: 'inline', text: `${n}³`, answer: n ** 3, dec: 0, label: 'Cube' };
      case 'cbrt': return { kind: 'inline', text: `∛${n ** 3}`, answer: n, dec: 0, label: 'Cube root' };
      default: return { kind: 'inline', text: `${n}²`, answer: n * n, dec: 0, label: 'Square' };
    }
  }

  /* ---------------- Decimal multiplication / percentage ---------------- */
  function decimalMul(o) {
    const places = clamp(+o.places || 1, 1, 3);
    const a = nDigit(clamp(+o.a || 2, 1, 4)) + R(1, 10 ** places - 1) / 10 ** places;
    const b = R(2, 9);
    const ans = +(a * b).toFixed(places);
    return { kind: 'inline', text: `${a.toFixed(places)} × ${b}`, answer: ans, dec: places, label: 'Decimal ×' };
  }

  /* ---------------- Levels (exam-style presets) ---------------- */
  const LEVELS = [
    { n: 1, name: 'Level 1 – Beginner', add: { minDigits: 1, maxDigits: 1, rows: 5 }, formula: 'small', flash: { minDigits: 1, maxDigits: 1, rows: 3, speed: 1.5 } },
    { n: 2, name: 'Level 2 – Junior', add: { minDigits: 1, maxDigits: 1, rows: 8 }, formula: 'mix', flash: { minDigits: 1, maxDigits: 1, rows: 5, speed: 1.2 } },
    { n: 3, name: 'Level 3', add: { minDigits: 2, maxDigits: 2, rows: 5 }, mul: [[2, 1]], flash: { minDigits: 1, maxDigits: 1, rows: 7, speed: 1 } },
    { n: 4, name: 'Level 4', add: { minDigits: 2, maxDigits: 2, rows: 7 }, mul: [[2, 1], [3, 1]], div: [[2, 1], [3, 1]], flash: { minDigits: 2, maxDigits: 2, rows: 4, speed: 1.2 } },
    { n: 5, name: 'Level 5', add: { minDigits: 2, maxDigits: 3, rows: 8 }, mul: [[3, 1], [2, 2]], div: [[3, 1], [4, 1]], flash: { minDigits: 2, maxDigits: 2, rows: 5, speed: 1 } },
    { n: 6, name: 'Level 6', add: { minDigits: 3, maxDigits: 3, rows: 8 }, mul: [[3, 2], [4, 1]], div: [[4, 1], [4, 2]], flash: { minDigits: 2, maxDigits: 2, rows: 7, speed: 0.8 } },
    { n: 7, name: 'Level 7', add: { minDigits: 3, maxDigits: 4, rows: 10 }, mul: [[3, 2], [4, 2]], div: [[4, 2], [5, 2]], dec: { places: 2, minDigits: 1, maxDigits: 2, rows: 5 }, flash: { minDigits: 3, maxDigits: 3, rows: 5, speed: 1 } },
    { n: 8, name: 'Level 8', add: { minDigits: 4, maxDigits: 4, rows: 10 }, mul: [[3, 3], [4, 2]], div: [[5, 2], [6, 2]], dec: { places: 2, minDigits: 2, maxDigits: 3, rows: 6 }, flash: { minDigits: 3, maxDigits: 3, rows: 7, speed: 0.8 } },
    { n: 9, name: 'Level 9', add: { minDigits: 4, maxDigits: 5, rows: 10 }, mul: [[4, 3], [5, 2]], div: [[6, 3], [5, 3]], dec: { places: 3, minDigits: 2, maxDigits: 3, rows: 6 }, pow: { type: 'mix', digits: 2 }, flash: { minDigits: 3, maxDigits: 3, rows: 10, speed: 0.7 } },
    { n: 10, name: 'Level 10 – Grand', add: { minDigits: 5, maxDigits: 5, rows: 12 }, mul: [[4, 4], [5, 3]], div: [[7, 3], [6, 3]], dec: { places: 3, minDigits: 3, maxDigits: 4, rows: 8 }, pow: { type: 'mix', digits: 3 }, flash: { minDigits: 4, maxDigits: 4, rows: 8, speed: 0.6 } },
  ];

  function level(n) { return LEVELS[clamp(n | 0, 1, LEVELS.length) - 1]; }

  /** exam sections for a level: [{key, title, gen}] */
  function levelSections(n) {
    const L = level(n);
    const s = [];
    s.push({ key: 'addsub', title: 'Addition & Subtraction', gen: () => listSum({ ...L.add, subtract: true }) });
    if (L.formula) s.push({ key: 'formula', title: 'Formula Sums', gen: () => formulaSum({ family: L.formula, op: 'mix', rows: 5 }) });
    if (L.mul) s.push({ key: 'multiply', title: 'Multiplication', gen: () => { const [a, b] = pick(L.mul); return multiply({ a, b }); } });
    if (L.div) s.push({ key: 'divide', title: 'Division', gen: () => { const [a, b] = pick(L.div); return divide({ a, b }); } });
    if (L.dec) s.push({ key: 'decimal', title: 'Decimals', gen: () => listSum({ ...L.dec, decimals: L.dec.places, subtract: true }) });
    if (L.pow) s.push({ key: 'powers', title: 'Squares & Roots', gen: () => powers(L.pow) });
    return s;
  }

  function mixedForLevel(n) {
    const secs = levelSections(n);
    return pick(secs).gen();
  }

  /* ---------------- Helpers ---------------- */
  function questionText(q) {
    if (q.kind === 'list' || q.kind === 'flash' || q.kind === 'listen') {
      return q.items.map((it, i) => (i === 0 ? (it.neg ? '−' : '') + it.n : (it.neg ? ' − ' : ' + ') + it.n)).join('');
    }
    return q.text;
  }

  function checkAnswer(q, raw) {
    const s = String(raw).trim().replace(/,/g, '');
    if (s === '' || isNaN(+s)) return false;
    const f = 10 ** (q.dec || 0);
    return Math.round(+s * f) === Math.round(q.answer * f);
  }

  function formatAnswer(q) {
    return q.dec ? q.answer.toFixed(q.dec) : String(q.answer);
  }

  window.Gen = {
    R, pick, nDigit, listSum, formulaSum, multiply, divide, tables, powers, decimalMul,
    classifyAdd, classifySub, LEVELS, level, levelSections, mixedForLevel,
    questionText, checkAnswer, formatAnswer,
  };
})();
