/* =========================================================
   Voice answers – uses the browser's built-in speech recognition
   (Chrome / Edge). Converts what the student says into a number.
   ========================================================= */
(function (root) {
  const SR = root.SpeechRecognition || root.webkitSpeechRecognition;

  const UNITS = {
    zero: 0, oh: 0, o: 0, nil: 0, nought: 0,
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
    sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  };
  const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const SCALES = { thousand: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, lack: 1e5, million: 1e6, crore: 1e7, crores: 1e7, billion: 1e9 };
  const FILLER = new Set(['and', 'a', 'an', 'the', 'answer', 'is', 'it', "it's", 'its', 'equals', 'equal', 'total', 'um', 'uh', 'umm', 'my', 'so', 'ok', 'okay', 'that', 'thats', "that's", 'was', 'be', 'will', 'i', 'think', 'rupees']);
  // whole-utterance homophones that recognisers often return for single numbers
  const HOMOPHONES = { to: 2, too: 2, for: 4, fore: 4, won: 1, ate: 8, tree: 3, free: 3, sex: 6, sicks: 6, fiver: 5, hero: 0, nein: 9, tin: 10, then: 10, ten: 10 };

  function tokenValue(tok) {
    if (tok in UNITS) return UNITS[tok];
    if (tok in TENS) return TENS[tok];
    if (/^\d+$/.test(tok)) return +tok;
    return null;
  }

  /** Turn a spoken phrase ("two hundred forty five", "245", "12 point 5") into a number, or null. */
  function parseNumber(raw) {
    if (raw == null) return null;
    let t = String(raw).toLowerCase().trim()
      .replace(/(\d),(\d)/g, '$1$2')
      .replace(/[?!,;:"]/g, ' ')
      .replace(/(\d)\s*\.\s*(\d)/g, '$1.$2')
      .replace(/\.$/, '')
      .replace(/-/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!t) return null;
    if (t in HOMOPHONES) return HOMOPHONES[t];

    let tokens = t.split(' ').filter((w) => !FILLER.has(w));
    if (!tokens.length) return null;

    let sign = 1;
    if (tokens[0] === 'minus' || tokens[0] === 'negative') { sign = -1; tokens = tokens.slice(1); }

    // plain digits, possibly split by spaces ("1 2 5") or containing a decimal
    const joined = tokens.join('');
    if (/^\d+(\.\d+)?$/.test(joined) && tokens.every((x) => /^[\d.]+$/.test(x))) return sign * parseFloat(joined);

    let total = 0, current = 0, seen = false, decimals = '', inDecimal = false;
    for (const tok of tokens) {
      if (tok === 'point' || tok === 'dot' || tok === 'decimal') { if (inDecimal) return null; inDecimal = true; continue; }
      if (inDecimal) {
        const v = tokenValue(tok);
        if (v === null) return null;
        decimals += String(v);
        continue;
      }
      if (/^\d+\.\d+$/.test(tok)) { current += parseFloat(tok); seen = true; continue; }
      const v = tokenValue(tok);
      if (v !== null) { current += v; seen = true; continue; }
      if (tok === 'hundred' || tok === 'hundreds') { current = (current || 1) * 100; seen = true; continue; }
      if (tok in SCALES) { total += (current || 1) * SCALES[tok]; current = 0; seen = true; continue; }
      return null; // unknown word – don't guess
    }
    if (!seen && !decimals) return null;
    let n = total + current;
    if (decimals) n = parseFloat(String(Math.floor(n)) + '.' + decimals) + (n - Math.floor(n));
    return sign * n;
  }

  /**
   * Listen once for a spoken number.
   * handlers: onResult(number|null, transcript), onError(code), onEnd(gotResult)
   * returns an object with stop()
   */
  function listen(handlers) {
    const h = Object.assign({ onResult() {}, onError() {}, onEnd() {}, onStart() {} }, handlers);
    if (!SR) { h.onError('not-supported'); h.onEnd(false); return { stop() {} }; }
    const r = new SR();
    r.lang = 'en-IN';
    r.interimResults = false;
    r.continuous = false;
    r.maxAlternatives = 5;
    let got = false, stopped = false;
    r.onstart = () => h.onStart();
    r.onresult = (e) => {
      if (stopped) return;
      got = true;
      const alts = Array.from(e.results[0]).map((a) => a.transcript);
      for (const t of alts) {
        const n = parseNumber(t);
        if (n !== null && isFinite(n)) return h.onResult(n, t);
      }
      h.onResult(null, alts[0] || '');
    };
    r.onerror = (e) => { if (!stopped) h.onError(e.error); };
    r.onend = () => { if (!stopped) h.onEnd(got); };
    try { r.start(); } catch (err) { h.onError('start-failed'); h.onEnd(false); }
    return { stop() { stopped = true; try { r.abort(); } catch (err) { /* already stopped */ } } };
  }

  root.Voice = { supported: !!SR, parseNumber, listen };
})(typeof window !== 'undefined' ? window : globalThis);
