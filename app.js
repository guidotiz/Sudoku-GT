{
const $ = id => document.getElementById(id);
const NAMES = {
  EASY: ['Fácil', 'Basta con mirar cada bloque'], MEDIUM: ['Medio', 'Hay que cruzar filas y columnas'],
  HARD: ['Difícil', 'Conviene usar el borrador'], EXPERT: ['Experto', 'Técnicas avanzadas, sin adivinar'],
};
const { CELLS, peers, sees } = Sudoku;
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const load = (k, d) => { try { return JSON.parse(localStorage.getItem('sudoku.' + k)) ?? d; } catch { return d; } };
const store = (k, v) => { try { localStorage.setItem('sudoku.' + k, JSON.stringify(v)); } catch { /* sin almacenamiento: se juega igual */ } };

// game: {difficulty, givens, solution, values, notes (máscaras de bits), seconds, hints}
let game = load('game', null), best = load('best', {}), check = load('check', true);
if (!Array.isArray(game?.values) || game.values.length !== 81) game = null;
let screen = 'home', sel = null, pencil = false, paused = false, busy = false, history = [];

const time = s => (s >= 3600 ? Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') : Math.floor(s / 60)) + ':' + String(s % 60).padStart(2, '0');
const solved = g => g.values.every((v, i) => v === g.solution[i]);
const save = () => store('game', game && !solved(game) ? game : null);

function ask(title, text, yes, no, onYes, onNo = () => {}) {
  $('dt').textContent = title; $('dp').textContent = text; $('yes').textContent = yes; $('no').textContent = no;
  const end = f => () => { $('dlg').close(); f(); };
  $('yes').onclick = end(onYes); $('no').onclick = end(onNo);
  $('dlg').oncancel = e => { e.preventDefault(); end(onNo)(); };
  $('dlg').showModal();
}

function generate(d) {
  return new Promise(done => {
    const here = () => setTimeout(() => done(Sudoku.generate(d)), 30);
    try {
      const w = new Worker('engine.js');
      w.onmessage = e => { w.terminate(); done(e.data); };
      w.onerror = () => { w.terminate(); here(); };
      w.postMessage(d);
    } catch { here(); }
  });
}
async function newGame(d) {
  if (busy) return;
  busy = true; show('loading');
  const p = await generate(d);
  busy = false;
  game = { ...p, values: [...p.givens], notes: Array(81).fill(0), seconds: 0, hints: 0 };
  history = []; pencil = false;
  save(); open();
}
function open() { sel = null; paused = false; show('game'); }
function goHome() { if (game && solved(game)) game = null; save(); show('home'); }
function show(s) {
  screen = s;
  for (const id of ['home', 'loading', 'game']) $(id).hidden = id !== s;
  draw(); scrollTo(0, 0);
}

function play(move) {
  if (!game || paused || solved(game)) return;
  const next = { ...game, values: [...game.values], notes: [...game.notes] };
  if (move(next) === false) return;
  history.push(game); game = next;
  save(); draw();
  if (solved(game)) finish();
}
function put(g, c, v, clean) {
  if (g.values[c] === v) { g.values[c] = 0; return; }
  g.values[c] = v; // el borrador propio se conserva debajo
  if (clean) for (const p of peers[c]) g.notes[p] &= ~(1 << v);
}
function press(v) {
  if (sel === null) return;
  play(g => {
    if (g.givens[sel]) return false;
    if (pencil) { if (g.values[sel]) return false; g.notes[sel] ^= 1 << v; }
    else put(g, sel, v, !check || g.solution[sel] === v);
  });
}
function erase() {
  if (sel === null) return;
  play(g => {
    if (g.givens[sel] || !g.values[sel] && !g.notes[sel]) return false;
    if (g.values[sel]) g.values[sel] = 0; else g.notes[sel] = 0;
  });
}
function hint() {
  play(g => {
    const wrong = c => g.values[c] !== g.solution[c];
    const options = c => DIGITS.filter(v => !peers[c].some(p => g.values[p] === v)).length;
    const c = sel !== null && wrong(sel) ? sel : CELLS.find(c => g.values[c] && wrong(c)) ??
      CELLS.filter(c => !g.values[c]).sort((a, b) => options(a) - options(b))[0];
    sel = c; g.hints++; put(g, c, g.solution[c], true);
  });
}
function undo() {
  if (paused || !history.length || solved(game)) return;
  game = { ...history.pop(), seconds: game.seconds, hints: game.hints };
  save(); draw();
}
function finish() {
  const d = game.difficulty, record = !game.hints && !(best[d] <= game.seconds);
  if (record) { best[d] = game.seconds; store('best', best); }
  ask('¡Resuelto!', `${NAMES[d][0]} en ${time(game.seconds)}` + (record ? '\nEs tu nuevo récord.' : '') +
    (game.hints ? `\nCon ${game.hints} ${game.hints === 1 ? 'pista' : 'pistas'}, así que no cuenta para el récord.` : ''),
    'Jugar otra vez', 'Inicio', () => newGame(d), goHome);
}

$('board').innerHTML = CELLS.map(c => {
  const k = c % 9, r = Math.floor(c / 9);
  return `<button data-c="${c}" data-k="${k === 8 ? 'x' : k % 3 === 2 ? 'r' : ''} ${r === 8 ? 'y' : r % 3 === 2 ? 'd' : ''}"></button>`;
}).join('');
$('keys').innerHTML = DIGITS.map(v => `<button data-v="${v}">${v}<small></small></button>`).join('');
$('levels').innerHTML = Object.entries(NAMES).map(([d, [n, t]]) => `<button data-d="${d}"><span><b>${n}</b><small>${t}</small></span><small></small></button>`).join('');
const cells = [...$('board').children], keys = [...$('keys').children];

function draw() {
  if (screen === 'home') {
    $('resume').hidden = !game;
    if (game) $('resumeText').textContent = `${NAMES[game.difficulty][0]} · ${time(game.seconds)} · quedan ${game.values.filter(v => !v).length}`;
    for (const b of $('levels').children) b.lastChild.textContent = best[b.dataset.d] !== undefined ? 'Récord ' + time(best[b.dataset.d]) : '';
    $('checkBox').checked = check;
  }
  if (screen !== 'game') return;
  const { values, givens, notes, solution } = game, on = sel === null ? 0 : values[sel], off = paused || solved(game);
  $('level').textContent = NAMES[game.difficulty][0]; $('time').textContent = time(game.seconds);
  $('board').hidden = paused; $('paused').hidden = !paused;
  $('pause').ariaLabel = paused ? 'Reanudar' : 'Pausar';
  $('pause').querySelector('path').setAttribute('d', paused ? 'M8 5v14l11-7z' : 'M6 19h4V5H6zm8-14v14h4V5z');
  cells.forEach((el, c) => {
    const v = values[c], list = DIGITS.filter(n => notes[c] >> n & 1);
    const bad = v && !givens[c] && (check ? v !== solution[c] : peers[c].some(p => values[p] === v));
    el.className = el.dataset.k + (givens[c] ? ' given' : '') +
      (c === sel ? ' sel' : bad ? '' : on && v === on ? ' same' : sel !== null && sees(c, sel) ? ' rel' : '') + (bad ? ' bad' : '');
    el.innerHTML = v || (list.length ? `<span class="n">${DIGITS.map(n => `<i style="font-style:normal"${n === on ? ' class="hit"' : ''}>${list.includes(n) ? n : ''}</i>`).join('')}</span>` : '');
    el.ariaLabel = `Fila ${Math.floor(c / 9) + 1}, columna ${c % 9 + 1}, ` +
      (v ? v + (givens[c] ? ', fijo' : bad ? ', incorrecto' : '') : list.length ? 'borrador ' + list.join(' ') : 'vacía');
    el.ariaPressed = String(c === sel);
  });
  $('keys').className = pencil ? 'pencil' : '';
  keys.forEach((el, i) => {
    const left = Math.max(0, 9 - values.filter(v => v === i + 1).length);
    el.lastChild.textContent = left; el.disabled = off; el.className = left ? '' : 'done';
    el.ariaLabel = pencil ? `Anotar ${i + 1} en el borrador` : `Poner ${i + 1}, quedan ${left}`;
  });
  $('notes').ariaPressed = String(pencil);
  for (const id of ['erase', 'notes', 'hint']) $(id).disabled = off;
  $('undo').disabled = off || !history.length;
}

const pick = (box, key, f) => $(box).addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.disabled) f(b.dataset[key]); });
pick('board', 'c', c => { sel = +c; draw(); });
pick('keys', 'v', v => press(+v));
pick('levels', 'd', d => game ? ask('¿Empezar otra partida?', 'Se perderá la partida que está a medias.', 'Empezar otra', 'Cancelar', () => newGame(d)) : newGame(d));
const togglePause = () => { paused = !paused; draw(); };
const togglePencil = () => { pencil = !pencil; draw(); };
$('resume').onclick = open; $('back').onclick = goHome; $('pause').onclick = $('unpause').onclick = togglePause;
$('undo').onclick = undo; $('erase').onclick = erase; $('hint').onclick = hint; $('notes').onclick = togglePencil;
$('checkBox').onchange = e => { check = e.target.checked; store('check', check); };
addEventListener('keydown', e => {
  if (screen !== 'game' || paused || $('dlg').open || e.ctrlKey || e.metaKey) return;
  const step = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (step) { sel = sel === null ? 40 : (sel + step + 81) % 81; cells[sel].focus(); draw(); }
  else if (/^[1-9]$/.test(e.key)) press(+e.key);
  else if (e.key === 'Backspace' || e.key === 'Delete') erase();
  else if (e.key === 'b') togglePencil();
  else return;
  e.preventDefault();
});
// El reloj solo corre con la partida a la vista.
setInterval(() => {
  if (screen !== 'game' || paused || document.hidden || !game || solved(game)) return;
  game = { ...game, seconds: game.seconds + 1 }; $('time').textContent = time(game.seconds);
}, 1000);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
addEventListener('pagehide', save);

const framed = self !== top;
const ios = /iPhone|iPad/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
$('install').hidden = framed || !ios || navigator.standalone === true;
if (!framed && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
draw();
}
