// Generador y solucionador, equivalentes a Engine.kt. También funciona como worker para no congelar la pantalla.
const Sudoku = (() => {
  const LEVELS = { EASY: [1, 38], MEDIUM: [2, 31], HARD: [3, 25], EXPERT: [4, 22] }; // [técnica máxima, pistas mínimas]
  const ALL = 0b1111111110, N9 = [...Array(9).keys()], CELLS = [...Array(81).keys()];
  const box = c => Math.floor(c / 27) * 3 + Math.floor(c % 9 / 3);
  const row = c => Math.floor(c / 9);
  const sees = (a, b) => row(a) === row(b) || a % 9 === b % 9 || box(a) === box(b);
  const boxes = N9.map(b => CELLS.filter(c => box(c) === b));
  const lines = [...N9.map(r => CELLS.filter(c => row(c) === r)), ...N9.map(k => CELLS.filter(c => c % 9 === k))];
  const units = [...boxes, ...lines];
  const peers = CELLS.map(c => CELLS.filter(p => p !== c && sees(c, p)));
  const crosses = boxes.flatMap(b => lines.filter(l => b.some(c => l.includes(c))).map(l => ({
    common: b.filter(c => l.includes(c)), box: b.filter(c => !l.includes(c)), line: l.filter(c => !b.includes(c)),
  })));
  const bits = m => { let n = 0; for (; m; m &= m - 1) n++; return n; };
  const low = m => 31 - Math.clz32(m & -m);
  const shuffled = a => {
    a = [...a];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };

  /** Resuelve sin adivinar. 1: hueco único en bloque; 2: en línea o casilla; 3: bloqueados y pares; 4: tríos, X-Wing, XY-Wing. */
  function logic(givens, maxLevel) {
    const values = Array(81).fill(0), cand = Array(81).fill(ALL);
    let left = 81, broken = false;
    const place = (c, v) => {
      if (values[c] || !(cand[c] >> v & 1)) { broken = true; return; }
      values[c] = v; cand[c] = 0; left--;
      for (const p of peers[c]) { cand[p] &= ~(1 << v); if (!cand[p] && !values[p]) broken = true; }
    };
    const drop = (c, m) => {
      if (!(cand[c] & m)) return false;
      cand[c] &= ~m; if (!cand[c]) broken = true;
      return true;
    };
    const mask = cells => { let m = 0; for (const c of cells) m |= cand[c]; return m; };
    const dropAll = (cells, m) => { let any = false; for (const c of cells) any = drop(c, m) || any; return any; };
    const hidden = us => {
      let any = false;
      for (const u of us) {
        let once = 0, more = 0;
        for (const c of u) { more |= once & cand[c]; once |= cand[c]; }
        const single = once & ~more;
        if (single) for (const c of u) if (cand[c] & single) { place(c, low(cand[c] & single)); any = true; }
      }
      return any;
    };
    const naked = () => { let any = false; for (const c of CELLS) if (bits(cand[c]) === 1) { place(c, low(cand[c])); any = true; } return any; };
    const locked = () => {
      let any = false;
      for (const x of crosses) {
        const inBox = mask(x.box), inLine = mask(x.line), shared = mask(x.common);
        any = dropAll(x.line, shared & ~inBox) || any;
        any = dropAll(x.box, shared & ~inLine) || any;
      }
      return any;
    };
    const combos = (a, n) => {
      const out = [];
      for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++)
        if (n === 2) out.push([a[i], a[j]]); else for (let k = j + 1; k < a.length; k++) out.push([a[i], a[j], a[k]]);
      return out;
    };
    const subsets = n => {
      for (const u of units) {
        const open = u.filter(c => cand[c]);
        if (open.length <= n) continue;
        for (const g of combos(open, n)) {
          const rest = open.filter(c => !g.includes(c)), inG = mask(g);
          if (bits(inG) === n) { if (dropAll(rest, inG)) return true; }
          else { const hid = inG & ~mask(rest); if (bits(hid) === n && dropAll(g, ALL & ~hid)) return true; }
        }
      }
      return false;
    };
    const xWing = () => {
      for (let v = 1; v <= 9; v++) for (const set of [lines.slice(0, 9), lines.slice(9)]) {
        const spots = set.map(l => l.reduce((m, c, i) => cand[c] >> v & 1 ? m | 1 << i : m, 0));
        for (let a = 0; a < 8; a++) if (bits(spots[a]) === 2) for (let b = a + 1; b < 9; b++) if (spots[b] === spots[a]) {
          const cells = set.flatMap((l, k) => k === a || k === b ? [] : l.filter((_, i) => spots[a] >> i & 1));
          if (dropAll(cells, 1 << v)) return true;
        }
      }
      return false;
    };
    const xyWing = () => {
      for (const p of CELLS) {
        if (bits(cand[p]) !== 2) continue;
        const wings = peers[p].filter(c => bits(cand[c]) === 2 && bits(cand[c] & cand[p]) === 1);
        for (const a of wings) for (const b of wings) {
          const z = cand[a] & cand[b] & ~cand[p];
          if (a >= b || !z || cand[a] === cand[b]) continue;
          if (dropAll(peers[a].filter(c => c !== p && c !== b && sees(c, b)), z)) return true;
        }
      }
      return false;
    };
    for (const c of CELLS) if (givens[c]) place(c, givens[c]);
    while (left && !broken) {
      if (!(hidden(boxes) || maxLevel >= 2 && (hidden(lines) || naked()) || maxLevel >= 3 && (locked() || subsets(2)) ||
        maxLevel >= 4 && (subsets(3) || xWing() || xyWing()))) return null;
    }
    return broken ? null : values;
  }

  function fullGrid() {
    const g = Array(81).fill(0);
    const fill = () => {
      let best = -1, free = 0;
      for (const c of CELLS) if (!g[c]) {
        let m = ALL; for (const p of peers[c]) m &= ~(1 << g[p]);
        if (best < 0 || bits(m) < bits(free)) { best = c; free = m; }
      }
      if (best < 0) return true;
      for (const v of shuffled([1, 2, 3, 4, 5, 6, 7, 8, 9])) if (free >> v & 1) { g[best] = v; if (fill()) return true; }
      g[best] = 0;
      return false;
    };
    fill();
    return g;
  }

  function generate(difficulty) {
    const [level, minClues] = LEVELS[difficulty];
    let out;
    for (let t = 0; t < 400; t++) {
      const solution = fullGrid(), givens = [...solution];
      let clues = 81;
      for (const c of shuffled(CELLS)) {
        if (clues <= minClues) break;
        givens[c] = 0;
        if (logic(givens, level)) clues--; else givens[c] = solution[c];
      }
      out = { difficulty, givens, solution };
      if (level === 1 || !logic(givens, level - 1)) break;
    }
    return out;
  }
  return { LEVELS, CELLS, units, peers, sees, logic, generate };
})();
if (typeof WorkerGlobalScope !== 'undefined') self.onmessage = e => self.postMessage(Sudoku.generate(e.data));
