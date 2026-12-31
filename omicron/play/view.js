// The screen: drawing, touch, sound and menus for every game.
const $ = s => document.querySelector(s), cv = $('#c'), c = cv.getContext('2d'), shade = document.createElement('canvas'), sc = shade.getContext('2d');
let W = 0, H = 0, T = 40, g = null, w = null, camX = 0, camY = 0, bits = [], pops = [], shake = 0, hold = 0, clock = 0, acc = 0, last = 0, ended = 0, beat = 0, tiles = {};
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5; return s - Math.floor(s); };
const save = (k, v) => { try { if (v === undefined) return +localStorage.getItem('omicron-' + k) || 0; localStorage.setItem('omicron-' + k, v); } catch { return 0; } };

// ---- sound, all made on the spot
let ac = null, out;
function wake() { if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ac = new A(); out = ac.createGain(); out.gain.value = .5; out.connect(ac.destination); } if (ac.state !== 'running') ac.resume(); }
function tone(f, f2, t, v = .2, type = 'triangle', wait = 0) {
  if (!ac) return; const o = ac.createOscillator(), a = ac.createGain(), n = ac.currentTime + wait; o.type = type;
  o.frequency.setValueAtTime(f, n); o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), n + t);
  a.gain.setValueAtTime(v, n); a.gain.exponentialRampToValueAtTime(.001, n + t); o.connect(a).connect(out); o.start(n); o.stop(n + t);
}
let hiss; function noise(t, v, f, type = 'lowpass') {
  if (!ac) return; if (!hiss) { hiss = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = ac.createBufferSource(), a = ac.createGain(), q = ac.createBiquadFilter(), n = ac.currentTime; s.buffer = hiss; s.loop = true; q.type = type; q.frequency.value = f;
  a.gain.setValueAtTime(v, n); a.gain.exponentialRampToValueAtTime(.001, n + t); s.connect(q).connect(a).connect(out); s.start(n, Math.random() * .5); s.stop(n + t);
}
let combo = 0, comboT = 0;
const SFX = {
  dig: () => noise(.08, .22, 700 + Math.random() * 500), chip: () => { noise(.05, .3, 2600, 'bandpass'); tone(900, 500, .05, .06, 'square'); }, push: () => noise(.22, .3, 260),
  smash: () => { noise(.25, .5, 900); tone(160, 60, .2, .3); }, thud: () => { tone(110, 38, .22, .55, 'sine'); noise(.12, .35, 300); }, creak: () => tone(210, 150, .2, .12, 'sawtooth'),
  gem: () => { combo = clock - comboT < 1 ? Math.min(combo + 1, 12) : 0; comboT = clock; const f = 660 * 2 ** (combo / 12); tone(f, f * 1.01, .12, .18); tone(f * 1.5, f * 1.5, .16, .13, 'sine', .05); },
  grab: () => [0, 4, 7, 12].forEach((k, i) => tone(520 * 2 ** (k / 12), 520 * 2 ** (k / 12), .25, .2, 'triangle', i * .07)),
  shot: () => { noise(.16, .6, 2200); tone(420, 70, .12, .3, 'square'); }, swing: () => noise(.1, .3, 3200, 'highpass'), hurt: () => { tone(300, 90, .2, .35, 'sawtooth'); noise(.1, .3, 1000); },
  die: () => { tone(420, 50, .45, .35, 'sawtooth'); noise(.3, .4, 700); }, fire: () => noise(.8, .3, 900), lever: () => { tone(200, 380, .06, .2, 'square'); }, bait: () => tone(500, 800, .1, .2),
  empty: () => tone(140, 110, .1, .15, 'square'), spawn: () => { tone(180, 130, .3, .25, 'sawtooth'); tone(135, 100, .4, .25, 'sawtooth', .15); }, rumble: () => noise(.5, .3, 110),
  roar: () => { tone(95, 45, .8, .5, 'sawtooth'); noise(.7, .35, 420); }, win: () => [0, 4, 7, 12, 16].forEach((k, i) => tone(392 * 2 ** (k / 12), 392 * 2 ** (k / 12), .4, .2, 'triangle', i * .1)),
};

// ---- effects
function burst(x, y, n, col, sp = 4, life = .5) { for (let i = 0; i < n; i++) { const a = Math.random() * 7, v = sp * (.3 + Math.random()); bits.push({x, y, vx:Math.cos(a) * v, vy:Math.sin(a) * v - 1, t:life * (.5 + Math.random()), col, s:.05 + Math.random() * .09}); } if (bits.length > 260) bits.splice(0, bits.length - 260); }
const pop = (x, y, text, col) => pops.push({x, y, text, col, t:1});
function react() {
  for (const [k, x, y, a, b] of w.fx) {
    const far = w.me && x !== undefined && Math.hypot(x - w.px(w.me), y - w.py(w.me)) > 9;
    if (k !== 'step' && SFX[k] && !(far && k !== 'die' && k !== 'roar') && !(k === 'dig' && a !== w.me) && !(k === 'gem' && a !== w.me)) SFX[k]();
    if (k === 'dig') burst(x, y, 6, '#8a5a34', 3, .35);
    if (k === 'chip') burst(x, y, 4, '#c9c3ae', 3, .25);
    if (k === 'smash') { burst(x, y, 16, '#a9a596', 5); shake = Math.max(shake, .2); }
    if (k === 'thud' && !far) { burst(x, y + .4, 5, '#8d8570', 2, .3); shake = Math.max(shake, .12); }
    if (k === 'gem') { burst(x, y, 7, '#7ff0ff', 3); if (a === w.me) pop(x, y - .5, '+' + (b || 1), '#9ff4ff'); }
    if (k === 'grab') burst(x, y, 24, '#ffe08a', 6, .8);
    if (k === 'hurt') { burst(x, y, 10, '#ff5b4a', 5); if (a === w.me) { shake = .4; hold = .07; } }
    if (k === 'die') { burst(x, y, 26, a.col || '#d33', 7, .9); shake = Math.max(shake, a === w.me ? .7 : .3); hold = .09; if (a !== w.me && a.kind !== 'snake') pop(x, y - .6, {'a rock':'SPLAT', 'the fire':'ROASTED', 'spikes':'SPIKED', 'you':'ROBBED', 'a bullet':'BANG'}[b] || 'DEAD', '#ffd166'); }
    if (k === 'shot') { bits.push({beam:[x, y, a, b], t:.12}); shake = Math.max(shake, .15); }
    if (k === 'rumble') shake = Math.max(shake, .16);
    if (k === 'roar') { shake = Math.max(shake, .25); pop(x, y - .8, '!', '#ff5b4a'); }
  }
  w.fx.length = 0;
}

// ---- tiles, painted once per size
function paint() {
  const mk = f => { const k = document.createElement('canvas'); k.width = k.height = Math.ceil(T) + 1; const p = k.getContext('2d'); p.scale(k.width, k.width); f(p); return k; };
  const rnd1 = n => { let s = n * 9301 + 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
  tiles = {dirt:[], wall:[], back:[]};
  for (let n = 1; n < 5; n++) {
    let r = rnd1(n * 77);
    tiles.dirt.push(mk(p => { p.fillStyle = '#6d4527'; p.fillRect(0, 0, 1, 1); for (let i = 0; i < 16; i++) { p.fillStyle = r() < .5 ? '#7f5331' : '#58361e'; const s = .04 + r() * .09; p.beginPath(); p.ellipse(r(), r(), s, s * .7, 0, 0, 7); p.fill(); } if (n === 2) { p.fillStyle = '#a08d6c'; p.beginPath(); p.ellipse(.6, .6, .11, .08, .4, 0, 7); p.fill(); } }));
    tiles.wall.push(mk(p => { p.fillStyle = '#7d8068'; p.fillRect(0, 0, 1, 1); p.fillStyle = '#9ba084'; p.fillRect(0, 0, 1, .09); p.fillRect(0, 0, .07, 1); p.fillStyle = '#4c5043'; p.fillRect(0, .9, 1, .1); p.fillRect(.93, 0, .07, 1);
      p.strokeStyle = '#5d6150'; p.lineWidth = .06; p.beginPath(); if (n < 3) { p.moveTo(.27, .7); p.lineTo(.27, .28); p.lineTo(.7, .28); p.lineTo(.7, .66); p.lineTo(.45, .66); p.lineTo(.45, .47); } else { p.moveTo(.07, .5); p.lineTo(.93, .5); p.moveTo(n === 3 ? .4 : .6, .09); p.lineTo(n === 3 ? .4 : .6, .5); } p.stroke();
      p.fillStyle = '#567a3f'; for (let i = 0; i < 4; i++) p.fillRect(r() * .9, 0, .12, .05 + r() * .1); }));
    tiles.back.push(mk(p => { p.fillStyle = '#16211f'; p.fillRect(0, 0, 1, 1); p.fillStyle = '#1d2a27'; for (let i = 0; i < 3; i++) p.fillRect(r(), r(), .3, .06); }));
  }
  tiles.rock = mk(p => { const q = p.createRadialGradient(.36, .3, .05, .5, .5, .5); q.addColorStop(0, '#d8d4c4'); q.addColorStop(.6, '#96917f'); q.addColorStop(1, '#55513f'); p.fillStyle = q; p.beginPath(); p.arc(.5, .5, .48, 0, 7); p.fill(); p.strokeStyle = '#5f5a4a'; p.lineWidth = .035; p.beginPath(); p.moveTo(.3, .72); p.lineTo(.42, .55); p.lineTo(.6, .6); p.moveTo(.62, .3); p.lineTo(.74, .42); p.stroke(); });
}
function size() { const d = Math.min(2, devicePixelRatio || 1); W = Math.min(innerWidth, innerHeight * .62); H = innerHeight; cv.width = shade.width = W * d; cv.height = shade.height = H * d; cv.style.width = W + 'px'; $('#ui').style.width = W + 'px'; c.setTransform(d, 0, 0, d, 0, 0); sc.setTransform(d, 0, 0, d, 0, 0); if (w) { T = g.fit ? Math.min(W / w.W, (H - 210) / w.H) : W / g.cells; paint(); } }
addEventListener('resize', size);

// ---- drawing things. Everything is drawn in tiles, centred on 0,0.
const disc = (x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
const shape = (col, ...p) => { c.fillStyle = col; c.beginPath(); p.forEach((q, i) => i ? c.lineTo(...q) : c.moveTo(...q)); c.closePath(); c.fill(); };
function glow(x, y, r, col) { const q = c.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, col); q.addColorStop(1, 'transparent'); c.fillStyle = q; c.fillRect(x - r, y - r, r * 2, r * 2); }
function gem(s, a = '#5fe3f2', b = '#c9fbff', d = '#2399b3') { shape(a, [-s, -s * .3], [-s * .5, -s * .8], [s * .5, -s * .8], [s, -s * .3], [0, s]); shape(b, [-s * .5, -s * .8], [0, -s * .3], [-s, -s * .3]); shape(d, [s, -s * .3], [0, s], [s * .2, -s * .3]); }
function label(t, x, y, s, col) { c.font = '800 ' + s + 'px system-ui'; c.textAlign = 'center'; c.lineWidth = s * .22; c.strokeStyle = '#0b1110'; c.lineJoin = 'round'; c.strokeText(t, x, y); c.fillStyle = col; c.fillText(t, x, y); }
function thing(it) {
  const p = Math.sin(clock * 4);
  if (it.k === 'gem' || it.k === 'bait') { if (it.k === 'bait') { c.strokeStyle = '#ffd166'; c.lineWidth = .05; c.beginPath(); c.arc(0, 0, .4 + p * .04, 0, 7); c.stroke(); } gem(.24 + Math.min(it.n, 6) * .02); if (it.n > 1) label(it.n, .28, .4, .3, '#fff'); }
  if (it.k === 'diamond') { glow(0, 0, 1.6 + p * .2, 'rgba(255,210,90,.5)'); gem(.42 + p * .02, '#ffd34d', '#fff6c8', '#d08a12'); }
  if (it.k === 'idol') { glow(0, 0, .9, 'rgba(255,205,80,.45)'); shape('#e8b33a', [-.2, .35], [-.26, -.1], [-.14, -.35], [.14, -.35], [.26, -.1], [.2, .35]); disc(-.09, -.1, .05, '#4a2f00'); disc(.09, -.1, .05, '#4a2f00'); c.fillStyle = '#4a2f00'; c.fillRect(-.1, .1, .2, .06); }
  if (it.k === 'exit' || it.k === 'stairs') { const col = it.k === 'exit' ? '#74f7a0' : '#ffb45c'; glow(0, 0, 1.3, it.k === 'exit' ? 'rgba(90,240,150,.4)' : 'rgba(255,170,80,.4)'); c.fillStyle = '#b9ad84'; c.fillRect(-.46, -.5, .92, 1); c.fillStyle = '#0d1b16'; c.fillRect(-.33, -.36, .66, .86); if (it.k === 'exit') shape(col, [0, -.22 + p * .04], [.2, .05 + p * .04], [-.2, .05 + p * .04]); else for (let i = 0; i < 4; i++) { c.fillStyle = col; c.globalAlpha = 1 - i * .2; c.fillRect(-.33 + i * .15, -.2 + i * .18, .66 - i * .15, .1); } c.globalAlpha = 1; }
  if (it.k === 'spike') { if (it.hidden && !it.shown) { c.strokeStyle = 'rgba(190,200,170,.28)'; c.lineWidth = .04; for (const q of [-.25, 0, .25]) { c.beginPath(); c.arc(q, .3, .07, 0, 7); c.stroke(); } } else for (const q of [-.3, 0, .3]) shape(it.shown ? '#e07a6a' : '#cfd6d2', [q - .15, .5], [q, -.12], [q + .15, .5]); }
  if (it.k === 'lever') { c.fillStyle = '#6b6f58'; c.fillRect(-.25, .3, .5, .2); c.strokeStyle = '#d9c48b'; c.lineWidth = .09; c.beginPath(); c.moveTo(0, .32); c.lineTo(it.wait ? .24 : -.24, -.12); c.stroke(); disc(it.wait ? .24 : -.24, -.14, .11, '#ff6a3d'); }
}
function person(e) {
  const me = e === w.me, run = e.p > 0, k = run ? Math.sin(clock * 22) : 0, col = me ? '#ffd166' : e.col; c.scale(e.side || 1, 1);
  if (me && e.safe && Math.sin(clock * 40) > 0) c.globalAlpha = .45;
  disc(0, .42, .26, 'rgba(0,0,0,.3)');
  c.fillStyle = '#3a2a1c'; c.fillRect(-.17 + k * .08, .2, .13, .27); c.fillRect(.04 - k * .08, .2, .13, .27);
  const bag = Math.min(.3, .1 + Math.sqrt(e.carry || 0) * .035) + (e.gem ? .14 : 0); disc(-.22, .05, bag, e.gem ? '#ffd34d' : '#8b6237');
  c.fillStyle = me ? '#2f7d6d' : e.col; c.fillRect(-.19, -.12 + Math.abs(k) * .03, .38, .36);
  disc(.03, -.24, .19, '#e2b080'); disc(.12, -.24, .03, '#201510');
  c.fillStyle = me ? '#c98f35' : '#3c3a44'; c.fillRect(-.27, -.38, .58, .08); c.fillRect(-.15, -.52, .32, .17);
  if (e.digging || e.hack) { c.save(); c.translate(.2, 0); c.rotate(Math.sin(clock * 26) * .7 + e.dy * .9); c.fillStyle = '#a87b45'; c.fillRect(0, -.03, .34, .06); c.fillStyle = '#d9dedb'; c.fillRect(.27, -.18, .09, .36); c.restore(); }
  else if (me && g.btn === 'Shoot') { c.save(); c.translate(.14, .02); c.rotate(e.dy * Math.PI / 2); c.fillStyle = '#1d2024'; c.fillRect(0, -.05, .36, .1); c.restore(); }
  else if (e.kind === 'raider') { c.save(); c.translate(.16, .05); c.rotate(e.stab > 0 ? -1.4 : .2); shape('#eef3f0', [0, -.05], [.36, 0], [0, .06]); c.restore(); }
  c.globalAlpha = 1;
}
function snake(e) { c.strokeStyle = '#4fc25a'; c.lineWidth = .2; c.lineCap = 'round'; c.beginPath(); for (let i = 0; i < 9; i++) { const x = (.4 - i * .1) * (e.dx || 1), y = .28 + Math.sin(clock * 10 + i) * .07; i ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); disc(.38 * (e.dx || 1), .22, .15, '#66db6d'); disc(.44 * (e.dx || 1), .17, .035, '#111'); }
function beast(e) { const m = e.until > w.time; glow(0, 0, 1.5, m ? 'rgba(255,50,30,.55)' : 'rgba(150,40,60,.35)'); disc(0, 0, .52, '#241c26'); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28 + Math.sin(clock * 6 + i) * .1; shape('#241c26', [Math.cos(a - .25) * .45, Math.sin(a - .25) * .45], [Math.cos(a) * .72, Math.sin(a) * .72], [Math.cos(a + .25) * .45, Math.sin(a + .25) * .45]); } const o = m ? .24 : .1; c.fillStyle = '#8c1f26'; c.fillRect(-.33, .02 - o / 2, .66, o + .08); for (let i = -3; i < 3; i++) { shape('#f3ead2', [i * .11, .02 - o / 2], [i * .11 + .11, .02 - o / 2], [i * .11 + .055, .12 - o / 2]); shape('#f3ead2', [i * .11, .1 + o / 2], [i * .11 + .11, .1 + o / 2], [i * .11 + .055, o / 2]); } }
const put1 = (x, y, f, ...a) => { c.save(); c.translate(x + .5, y + .5); f(...a); c.restore(); };

function draw(dt) {
  c.save(); c.fillStyle = '#0b1110'; c.fillRect(0, 0, W, H);
  if (!w) { c.restore(); return; }
  const vw = W / T, vh = H / T, top = 84 / T;
  let tx = (w.W - vw) / 2, ty = (w.H - vh) / 2 + (g.fit ? .3 : 0);
  if (!g.fit) { tx = Math.max(0, Math.min(w.W - vw, w.px(w.me) + .5 - vw / 2)); ty = Math.max(-top, Math.min(w.H - vh + 1.5, w.py(w.me) + .5 - vh * .48 + (g.id === 'heist' && !w.falling ? 1 : 0))); if (w.W < vw) tx = (w.W - vw) / 2; }
  const k = camX === null ? 1 : Math.min(1, dt * 9); camX = (camX || 0) + (tx - (camX || 0)) * k; camY = (camY || 0) + (ty - (camY || 0)) * k;
  shake = Math.max(0, shake - dt * 1.4); const sx = (Math.random() - .5) * shake * .5, sy = (Math.random() - .5) * shake * .5;
  c.scale(T, T); c.translate(-camX + sx, -camY + sy);
  const x0 = Math.max(0, Math.floor(camX - 1)), x1 = Math.min(w.W, camX + vw + 1), y0 = Math.max(0, Math.floor(camY - 1)), y1 = Math.min(w.H, camY + vh + 1), o = .02;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const v = w.at(x, y), n = Math.floor(hash(x, y) * 4); c.drawImage(tiles[v === 1 ? 'dirt' : v === 2 || v === 4 ? 'wall' : 'back'][n], x, y, 1 + o, 1 + o);
    if (v === 1 && w.at(x, y - 1) !== 1) { c.fillStyle = 'rgba(190,140,85,.55)'; c.fillRect(x, y, 1, .07); }
    if (v !== 2 && v !== 4 && w.at(x, y - 1) === 2) { c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(x, y, 1, .16); }
    if (v === 4) { c.strokeStyle = '#1a1d17'; c.lineWidth = .07; c.beginPath(); c.moveTo(x + .5, y); c.lineTo(x + .35, y + .3); c.lineTo(x + .62, y + .5); c.lineTo(x + .4, y + .75); c.lineTo(x + .55, y + 1); c.moveTo(x + .62, y + .5); c.lineTo(x + .95, y + .4); c.stroke(); } }
  for (const i in w.items) put1(i % w.W, Math.floor(i / w.W), thing, w.items[i]);
  if (w.stage === 'build') for (const i in w.placed) { const kk = w.placed[i]; put1(i % w.W, Math.floor(i / w.W), () => { if (kk === 'spike') thing({k:'spike'}); if (kk === 'rock') c.drawImage(tiles.rock, -.5, -.5, 1, 1); if (kk === 'snake') snake({dx:1}); if (kk === 'fire') { disc(0, 0, .3, '#2b1a12'); disc(0, 0, .2, '#ff7a2f'); } }); }
  for (const v of w.vents) { put1(v.x, v.y, () => { disc(v.d[0] * .3, v.d[1] * .3, .22, '#2b1a12'); disc(v.d[0] * .3, v.d[1] * .3, .13, v.warn ? '#ffb13d' : v.lit ? '#ffe08a' : '#7a3b1c'); if (v.warn) glow(v.d[0] * .5, 0, .8, 'rgba(255,150,40,.6)'); }); if (v.lit) for (const [x, y] of v.cells) { glow(x + .5, y + .5, .95, 'rgba(255,120,30,.6)'); for (let q = 0; q < 3; q++) disc(x + .5 + (Math.random() - .5) * .6, y + .5 + (Math.random() - .5) * .5, .12 + Math.random() * .16, ['#ffdf6b', '#ff9a2e', '#ff5a1f'][q]); } }
  for (const e of w.ents) if (!e.dead && e.kind !== 'hunter') { put1(w.px(e), w.py(e), () => e.kind === 'snake' ? snake(e) : person(e)); const x = w.px(e) + .5, y = w.py(e); if (e.stab > 0) label('!', x, y - .08, .6, '#ff5b4a'); else if (e.gem) put1(w.px(e), y - .75, () => gem(.2, '#ffd34d', '#fff6c8', '#d08a12')); else if (e.kind === 'raider' && e.carry > 0 && g.id !== 'temple') label(e.carry, x, y - .1, .3, '#9ff4ff'); }
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (w.at(x, y) === 3) { const i = w.i(x, y), s = w.slide[i]; let ox = 0, oy = 0; if (s) { const q = 1 - (w.time - s[2]) / (w.fall[i] ? .09 : .28); if (q > 0) { ox = s[0] * q; oy = s[1] * q; } } if (w.loose[i] && !w.fall[i]) ox += Math.sin(clock * 70) * .05; if (w.hang[i]) { c.strokeStyle = '#c9a35d'; c.lineWidth = .05; c.beginPath(); c.moveTo(x + .5, y - .1); c.lineTo(x + .5, y + .2); c.stroke(); } c.drawImage(tiles.rock, x + ox, y + oy, 1, 1); }
  if (w.lava < w.H + 2) { const l = w.lava + .5; glow(w.W / 2, l, 5, 'rgba(255,90,20,.35)'); c.fillStyle = '#ff6a1f'; c.beginPath(); c.moveTo(0, w.H + 3); for (let x = 0; x <= w.W; x += .5) c.lineTo(x, l + Math.sin(x * 1.7 + clock * 3) * .12); c.lineTo(w.W, w.H + 3); c.fill(); c.fillStyle = 'rgba(255,215,90,.8)'; for (let x = 0; x < w.W; x += .5) c.fillRect(x, l + Math.sin(x * 1.7 + clock * 3) * .12, .5, .1); }
  bits = bits.filter(b => (b.t -= dt) > 0); for (const b of bits) { if (b.beam) { c.strokeStyle = '#fff3b0'; c.lineWidth = .1 * b.t / .12; c.beginPath(); c.moveTo(b.beam[0] + .5, b.beam[1] + .5); c.lineTo(b.beam[2] + .5, b.beam[3] + .5); c.stroke(); continue; } b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 12 * dt; c.fillStyle = b.col; c.fillRect(b.x + .5, b.y + .5, b.s, b.s); }
  if (w.dark && !w.end) {
    const R = w.dark * (1 + Math.sin(clock * 7) * .015) * T, X = (w.px(w.me) + .5 - camX + sx) * T, Y = (w.py(w.me) + .5 - camY + sy) * T; sc.globalCompositeOperation = 'source-over'; sc.clearRect(0, 0, W, H); sc.fillStyle = 'rgba(4,7,9,.965)'; sc.fillRect(0, 0, W, H); sc.globalCompositeOperation = 'destination-out';
    const hole = (x, y, r) => { const q = sc.createRadialGradient(x, y, r * .25, x, y, r); q.addColorStop(0, '#000'); q.addColorStop(1, 'transparent'); sc.fillStyle = q; sc.fillRect(x - r, y - r, r * 2, r * 2); }; hole(X, Y, R);
    for (const i in w.items) if ('exit stairs idol'.includes(w.items[i].k)) hole((i % w.W + .5 - camX) * T, (Math.floor(i / w.W) + .5 - camY) * T, T * 1.1);
    for (const v of w.vents) if (v.lit) for (const q of v.cells) hole((q[0] + .5 - camX) * T, (q[1] + .5 - camY) * T, T);
    c.drawImage(shade, camX - sx, camY - sy, vw, vh);
  }
  for (const n of w.noise || []) { c.strokeStyle = 'rgba(160,220,255,' + (.5 - n.t * .7) + ')'; c.lineWidth = .05; c.beginPath(); c.arc(n.x + .5, n.y + .5, n.r * n.t / .7, 0, 7); c.stroke(); }
  if (w.hunter) { const d = w.dist(w.hunter, w.me), hot = w.hunter.until > w.time; if (d < w.dark + 1 || hot || w.end) put1(w.px(w.hunter), w.py(w.hunter), beast, w.hunter); }
  pops = pops.filter(p => (p.t -= dt * 1.1) > 0); for (const p of pops) { c.globalAlpha = Math.min(1, p.t * 2); label(p.text, p.x + .5, p.y + p.t * .9 - .5, .5, p.col); } c.globalAlpha = 1;
  c.restore();
  if (stick && w.me) { c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 2; c.beginPath(); c.arc(stick.x, stick.y, 46, 0, 7); c.stroke(); if (g.sneak) { c.beginPath(); c.arc(stick.x, stick.y, 30, 0, 7); c.stroke(); } disc(stick.x + stick.dx, stick.y + stick.dy, 18, 'rgba(255,255,255,.3)'); }
}

// ---- touch and keys
let stick = null; const keys = {};
const spot = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
cv.addEventListener('pointerdown', e => { wake(); if (!w) return; const [x, y] = spot(e);
  if (w.stage === 'build') { g.place(w, Math.floor(x / T + camX), Math.floor(y / T + camY)); react(); hud(); return; }
  stick = {id:e.pointerId, x, y, dx:0, dy:0}; try { cv.setPointerCapture(e.pointerId); } catch {} });
cv.addEventListener('pointermove', e => { if (!stick || e.pointerId !== stick.id) return; const [x, y] = spot(e); let dx = x - stick.x, dy = y - stick.y; const d = Math.hypot(dx, dy); if (d > 46) { stick.x += dx * (1 - 46 / d); stick.y += dy * (1 - 46 / d); dx *= 46 / d; dy *= 46 / d; } stick.dx = dx; stick.dy = dy; });
for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, e => { if (stick && e.pointerId === stick.id) stick = null; });
addEventListener('keydown', e => { keys[e.key.toLowerCase()] = 1; if (e.key === ' ' && !e.repeat) act(); if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); }); addEventListener('keyup', e => { keys[e.key.toLowerCase()] = 0; });
function steer() {
  if (!w.me) return; let x = 0, y = 0, slow = 1;
  if (stick) { const d = Math.hypot(stick.dx, stick.dy); if (d > 11) { const wasX = w.me.want[0]; if (Math.abs(stick.dx) * (wasX ? 1.25 : 1) > Math.abs(stick.dy) * (w.me.want[1] ? 1.25 : 1)) x = Math.sign(stick.dx); else y = Math.sign(stick.dy); if (g.sneak && d < 32) slow = .42; } }
  const K = (a, b) => keys[a] || keys[b]; if (K('arrowleft', 'a')) x = -1; else if (K('arrowright', 'd')) x = 1; else if (K('arrowup', 'w')) y = -1; else if (K('arrowdown', 's')) y = 1; if (g.sneak && keys.shift) slow = .42;
  w.me.want = [x, y]; if (g.sneak) { if (w.me.p && w.me.slow !== slow) w.me.v *= slow / (w.me.slow || 1); w.me.slow = slow; }
}
function act() { if (w && w.me && !w.end && !w.choice && g.act) { wake(); g.act(w); } }
$('#act').addEventListener('pointerdown', e => { e.preventDefault(); act(); });

// ---- menus
function hud() {
  const [a, b] = g.hud(w); $('#left').textContent = a; if ($('#msg').textContent !== b) $('#msg').textContent = b;
  $('#hearts').textContent = w.me ? '♥'.repeat(Math.max(0, w.me.hp)) : ''; $('#act').hidden = !(g.btn && w.me && !w.end); if (g.btn) $('#act').innerHTML = g.btn + '<b>' + g.badge(w) + '</b>';
  $('#tools').hidden = w.stage !== 'build'; if (w.stage === 'build') for (const b of $('#tools').children) if (b.dataset.k) b.className = b.dataset.k === w.tool ? 'on' : '';
}
function panel(title, text, opts, cls = '') { const p = $('#panel'); p.innerHTML = ''; p.className = cls; const h = document.createElement('h2'), q = document.createElement('p'); h.textContent = title; q.textContent = text; p.append(h, q); for (const [n, f] of opts) { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { wake(); f(); }; p.append(b); } p.hidden = false; }
function play(nw) { w = nw; ended = 0; camX = camY = null; bits = []; pops = []; stick = null; asked = null; $('#panel').hidden = true; $('#home').hidden = true; $('#hud').hidden = false; size(); hud(); }
let asked = null;
function open(id) { g = GAMES.find(q => q.id === id); play(g.start()); asked = 'how'; panel(g.name, g.how, [['Play', () => { asked = null; $('#panel').hidden = true; }]]); }
function home() { w = g = null; $('#panel').hidden = true; $('#hud').hidden = $('#act').hidden = $('#tools').hidden = true; $('#home').hidden = false; for (const b of document.querySelectorAll('[data-best]')) { const v = save(b.dataset.best); b.textContent = v ? 'Best ' + v : ''; } }
for (const q of GAMES) { const b = document.createElement('button'); b.innerHTML = '<strong></strong><span></span><em data-best="' + q.id + '"></em>'; b.children[0].textContent = q.name; b.children[1].textContent = q.line; b.onclick = () => { wake(); open(q.id); }; $('#list').append(b); }
for (const k in GAMES[3].tools) { const b = document.createElement('button'), [n, cost] = GAMES[3].tools[k]; b.dataset.k = k; b.innerHTML = n + '<b>' + cost + '</b>'; b.onclick = () => { w.tool = k; hud(); }; $('#tools').append(b); }
{ const b = document.createElement('button'); b.textContent = 'Let them in'; b.id = 'go'; b.onclick = () => { wake(); g.go(w); hud(); }; $('#tools').append(b); }
$('#back').onclick = home;

// ---- the loop
function step(dt) {
  clock += dt; if (w && asked !== 'how') {
    hold -= dt; if (hold <= 0) { acc += Math.min(dt, .08); while (acc >= 1 / 60) { acc -= 1 / 60; steer(); w.tick(1 / 60); react(); } }
    if (w.hunter && !w.end) { beat -= dt; const d = w.dist(w.hunter, w.me); if (beat <= 0 && d < 10) { beat = .28 + d * .1; tone(62, 40, .13, .75 - d * .06, 'sine'); tone(55, 36, .13, .6 - d * .05, 'sine', .13); } }
    hud();
    if (w.choice && !asked) { asked = 'choice'; panel(w.choice.title, w.choice.text, w.choice.opts.map(([n, f]) => [n, () => { const nw = f(); if (nw === w) { asked = null; $('#panel').hidden = true; } else play(nw); }])); }
    if (w.end) { ended += dt; if (ended > .9 && asked !== 'end') { asked = 'end'; if (w.end.win) SFX.win(); if (w.end.score && w.end.score > save(g.id)) save(g.id, w.end.score); panel(w.end.title, w.end.text, [['Again', () => play(g.start())], ['Other games', home]], w.end.win ? 'win' : 'lose'); } }
  }
  draw(dt);
}
function frame(t) { step(Math.min(.1, (t - last) / 1000 || 0)); last = t; requestAnimationFrame(frame); }
size(); home(); requestAnimationFrame(frame);
