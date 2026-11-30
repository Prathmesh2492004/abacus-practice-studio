/* =========================================================
   Interactive soroban (1 heaven bead + 4 earth beads per rod)
   ========================================================= */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const ROD_W = 54;
  const PAD = 18;
  const TOP = 12;            // top frame thickness
  const BEAM_Y = 86;         // beam top
  const BEAM_H = 8;
  const BOTTOM = 260;        // bottom frame top
  const FRAME_B = 12;
  const BEAD_STEP = 29;
  const HEAVEN_BASE = 28;    // centre of heaven bead when "away" (up)
  const HEAVEN_SHIFT = 43;   // moves down to touch the beam
  const EARTH_BASE = 109;    // centre of top earth bead when "active" (up)
  const EARTH_SHIFT = 48;    // moves down when inactive
  const BEAD_PTS = '-24,0 -11,-14 11,-14 24,0 11,14 -11,14';

  function el(name, attrs, parent) {
    const e = document.createElementNS(NS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  class Abacus {
    constructor(container, opts = {}) {
      this.container = container;
      this.interactive = opts.interactive !== false;
      this.onChange = opts.onChange || (() => {});
      this.showDigits = !!opts.showDigits;
      this.setRods(opts.rods || 9);
    }

    setRods(n) {
      this.rods = Math.max(1, Math.min(17, n | 0));
      this.state = Array.from({ length: this.rods }, () => ({ h: 0, e: 0 }));
      this.render();
    }

    getValue() {
      return this.state.reduce((acc, r) => acc * 10 + (r.h * 5 + r.e), 0);
    }

    setValue(v) {
      let s = String(Math.max(0, Math.floor(v)));
      if (s.length > this.rods) s = s.slice(-this.rods);
      s = s.padStart(this.rods, '0');
      this.state = s.split('').map((c) => { const d = +c; return { h: d >= 5 ? 1 : 0, e: d % 5 }; });
      this.update();
    }

    clear() { this.setValue(0); this.onChange(0); }

    render() {
      const W = PAD * 2 + ROD_W * this.rods;
      const H = BOTTOM + FRAME_B + (this.showDigits ? 34 : 4);
      this.container.innerHTML = '';
      const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'abacus-svg' + (this.interactive ? '' : ' readonly') });
      svg.style.width = Math.min(W, 900) + 'px';

      const defs = el('defs', {}, svg);
      const g1 = el('linearGradient', { id: 'abWood', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
      el('stop', { offset: '0', 'stop-color': '#8b5a2b' }, g1);
      el('stop', { offset: '1', 'stop-color': '#5c3a1a' }, g1);
      const g2 = el('linearGradient', { id: 'abBead', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
      el('stop', { offset: '0', 'stop-color': '#fb923c' }, g2);
      el('stop', { offset: '1', 'stop-color': '#c2410c' }, g2);
      const g3 = el('linearGradient', { id: 'abBeadH', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
      el('stop', { offset: '0', 'stop-color': '#818cf8' }, g3);
      el('stop', { offset: '1', 'stop-color': '#4338ca' }, g3);

      // background + frame
      el('rect', { x: 0, y: 0, width: W, height: BOTTOM + FRAME_B, rx: 10, fill: '#fdf6ec' }, svg);
      // rods
      for (let i = 0; i < this.rods; i++) {
        const cx = PAD + ROD_W * i + ROD_W / 2;
        el('rect', { x: cx - 2, y: TOP, width: 4, height: BOTTOM - TOP, fill: '#a8a29e' }, svg);
      }
      el('rect', { x: 0, y: 0, width: W, height: TOP, rx: 6, fill: 'url(#abWood)' }, svg);
      el('rect', { x: 0, y: BOTTOM, width: W, height: FRAME_B, rx: 6, fill: 'url(#abWood)' }, svg);
      el('rect', { x: 0, y: 0, width: 10, height: BOTTOM + FRAME_B, rx: 5, fill: 'url(#abWood)' }, svg);
      el('rect', { x: W - 10, y: 0, width: 10, height: BOTTOM + FRAME_B, rx: 5, fill: 'url(#abWood)' }, svg);
      el('rect', { x: 0, y: BEAM_Y, width: W, height: BEAM_H, fill: 'url(#abWood)' }, svg);

      this.beadEls = [];
      this.digitEls = [];
      for (let i = 0; i < this.rods; i++) {
        const cx = PAD + ROD_W * i + ROD_W / 2;
        // unit marker dots every 3rd rod from the right
        if ((this.rods - 1 - i) % 3 === 0) el('circle', { cx, cy: BEAM_Y + BEAM_H / 2, r: 2.6, fill: '#fff' }, svg);

        const rod = { heaven: null, earth: [] };
        // heaven bead
        const hg = el('g', { transform: `translate(${cx},${HEAVEN_BASE})` }, svg);
        const hInner = el('g', { class: 'bead' }, hg);
        el('polygon', { points: BEAD_PTS, fill: 'url(#abBeadH)', stroke: '#312e81', 'stroke-width': 1 }, hInner);
        if (this.interactive) hInner.addEventListener('click', () => this.toggle(i, 'h'));
        rod.heaven = hInner;
        // earth beads
        for (let k = 0; k < 4; k++) {
          const eg = el('g', { transform: `translate(${cx},${EARTH_BASE + BEAD_STEP * k})` }, svg);
          const eInner = el('g', { class: 'bead' }, eg);
          el('polygon', { points: BEAD_PTS, fill: 'url(#abBead)', stroke: '#7c2d12', 'stroke-width': 1 }, eInner);
          if (this.interactive) eInner.addEventListener('click', () => this.toggle(i, k));
          rod.earth.push(eInner);
        }
        this.beadEls.push(rod);
        if (this.showDigits) {
          const t = el('text', { x: cx, y: BOTTOM + FRAME_B + 26, 'text-anchor': 'middle', 'font-size': 22, 'font-weight': 700, 'font-family': 'Consolas, monospace', fill: '#4f46e5' }, svg);
          this.digitEls.push(t);
        }
      }
      this.container.appendChild(svg);
      this.svg = svg;
      this.update();
    }

    toggle(i, which) {
      const r = this.state[i];
      if (which === 'h') r.h = r.h ? 0 : 1;
      else r.e = which < r.e ? which : which + 1;
      this.update();
      this.onChange(this.getValue());
    }

    update() {
      if (!this.beadEls) return;
      this.state.forEach((r, i) => {
        const rod = this.beadEls[i];
        rod.heaven.style.transform = `translateY(${r.h ? HEAVEN_SHIFT : 0}px)`;
        rod.earth.forEach((b, k) => {
          b.style.transform = `translateY(${k < r.e ? 0 : EARTH_SHIFT}px)`;
        });
        if (this.digitEls[i]) this.digitEls[i].textContent = r.h * 5 + r.e;
      });
    }
  }

  window.Abacus = Abacus;
})();
