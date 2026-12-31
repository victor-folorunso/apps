// The five ideas. Each is one object: how it starts, what the others want, what winning is.
const foeAll = (w, a, b) => true;
const at = (x, y) => (a, b) => a === x && b === y;

// Rooms for the made-up maps: 7 wide, 6 high. Sides open on rows 5 and 6, top and bottom in the middle.
const ROOMS = [
  [":O:O:O:", ":#####:", ":#***#:", ":#***#:", ":##%##:", ":::::::"],
  [":::O:::", ":*:::*:", "##:::##", "......*", "S......", ":::::::"],
  ["OO:::OO", "*::.::*", "::#.#::", "::*.*::", ":::::::", ":::*:::"],
  ["*:O:O:*", ":#:::#:", ":#*:*#:", ":#*:*#:", ":::::::", "::*:*::"],
  ["::O.O::", ":.....:", "*.....*", ".S.#...", ".......", "::*:*::"],
  ["O::::::", "###::*:", "**:::::", "::::###", ":::::**", ":*:::::"],
  ["OOO:OOO", ":::::::", "**:::**", "###:###", ".......", "S.....*"],
  [":O:::O:", ">....:*", ":::::::", "*:...<:", ":::::::", ":*:::*:"],
  ["::v:v::", ":*.:.*:", "::.:.::", "##...##", "*:...:*", ":::::::"],
];
function dungeon(cols, rows, opts = {}) {
  const W = cols * 8 + 1, H = rows * 7 + 1, g = Array.from({length:H}, () => Array(W).fill('#'));
  let last;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let p; do p = pick(ROOMS); while (p === last); last = p;
    const flip = Math.random() < .5;
    for (let y = 0; y < 6; y++) for (let x = 0; x < 7; x++) {
      let ch = p[y][flip ? 6 - x : x]; if (flip) ch = {'<':'>','>':'<'}[ch] || ch;
      if (opts.calm && 'S*'.includes(ch)) ch = '.'; if (opts.calm && '<>v'.includes(ch)) ch = '#';
      g[r * 7 + 1 + y][c * 8 + 1 + x] = ch;
    }
    if (c < cols - 1) g[r * 7 + 5][c * 8 + 8] = g[r * 7 + 6][c * 8 + 8] = pick([':', '.', '%']);
    if (r < rows - 1) g[r * 7 + 7][c * 8 + 4] = pick([':', '.', '.']);
  }
  return g;
}
const put = (g, ch, x, y) => { g[y][x] = ch; };
const flat = g => g.map(r => r.join(''));

const GAMES = [
{
  id:'heist', name:'The Heist', line:'One diamond. Everyone wants it. Then the temple falls down.',
  how:'Dig down to the big diamond before the raiders do, then carry it back up to the door. Rocks crush people. You have 3 bullets.',
  btn:'Shoot', cells:9.5,
  start() {
    const w = new World([
      "###############",
      "#R:::..E..:::R#",
      "#:::O:...:O:::#",
      "#:##:::P:::##:#",
      "#::O:##.##:O::#",
      "#O:::::::::::O#",
      "###:####%##:###",
      "#:::::O:O:::::#",
      "#:O:#:::::#:O:#",
      "#:::#..S..#:::#",
      "##%###:::###%##",
      "#:::O::::OO:::#",
      "#::::::#::::::#",
      "#O:##:O#O:##:O#",
      "#::::::::::R::#",
      "####::###::####",
      "#::O::::::O:::#",
      "#::::##.##::::#",
      "#:##:>....::#:#",
      "#::O:#...#:O::#",
      "#:::::::::::::#",
      "##:####%####:##",
      "#::::#O:O#::::#",
      "#::O:#:::#:O::#",
      "#::::%.D.%::::#",
      "#:::::###:::::#",
      "###############"], this);
    w.me.ammo = 3; for (const e of w.ents) if (e.kind === 'raider') { e.speed = 4.1; e.dig = 2.1; e.wake = 1 + Math.random() * 2; }
    w.msg = 'Get the diamond'; return w;
  },
  foe(w, a, b) { return b.gem || a.gem || (b === w.me && w.dist(a, b) < 1.3); },
  think(w, e) {
    if (w.time < e.wake) return;
    if (e.gem) return w.go(e, (x, y) => { const i = w.item(x, y); return i && i.k === 'exit'; });
    const holder = w.ents.find(o => o.gem && !o.dead);
    if (holder) return w.go(e, at(w.cx(holder), w.cy(holder)), .5);
    return w.go(e, (x, y) => { const i = w.item(x, y); return i && i.k === 'diamond'; }, .6);
  },
  touch(w, e, it, x, y) {
    if (it.k === 'diamond' && !e.gem) {
      e.gem = true; w.take(x, y); w.say('grab', x, y, e); w.msg = e === w.me ? 'RUN! Back up to the door' : 'They have it! Stop them';
      e.speed *= .92; for (const o of w.ents) if (o.kind === 'raider') o.dig = 3;
      if (!w.falling) { w.falling = 1; w.lava = w.H + 1; w.shakeT = 0; }
    }
    if (it.k === 'exit' && e.gem && !w.end) w.end = e === w.me ? {win:true, title:'You got away!', text:'With the diamond, in ' + Math.round(w.time) + ' seconds.'} : {title:'They got away', text:'A raider walked out with your diamond.'};
  },
  died(w, e, by) {
    if (e.gem) { e.gem = false; const x = w.cx(e), y = w.cy(e); if (y < w.lava - 1) { w.items[w.i(x, y)] = {k:'diamond', n:1}; w.msg = 'The diamond is loose!'; } else w.end = {title:'Gone', text:'The lava took the diamond.'}; }
    if (e === w.me) w.end = {title:'You died', text:'Killed by ' + by + '.'};
  },
  update(w, dt) {
    if (!w.falling) return;
    w.lava -= dt * 2; w.shakeT -= dt;
    if (w.shakeT <= 0) {
      w.shakeT = .45; w.say('rumble');
      const x = Math.max(1, Math.min(w.W - 2, w.cx(w.me) + rnd(9) - 4)), y = Math.max(1, w.cy(w.me) - 3 - rnd(3));
      if (w.at(x, y) < 2 && !w.at(x, y + 1) && !w.on(x, y) && !w.item(x, y)) { w.set(x, y, 3); w.loose[w.i(x, y)] = -5; w.say('creak', x, y); }
    }
    const d = Object.keys(w.items).find(i => w.items[i].k === 'diamond');
    if (d && Math.floor(d / w.W) > w.lava && !w.end) w.end = {title:'Gone', text:'The lava took the diamond.'};
  },
  act(w) { w.shoot(w.me); }, badge(w) { return w.me.ammo; },
  hud(w) { return [w.falling ? 'Lava ' + Math.max(0, Math.round(w.lava - w.py(w.me))) + ' below' : 'Diamond ' + (24 - w.cy(w.me)) + ' below', w.msg]; },
},
{
  id:'trapper', name:'Trapper', line:'No gun. Bait them, drop rocks on them, burn them.',
  how:'Stand under a rock and press Bait. A greedy raider takes the gem and the rock lands on him. Levers light the fire. Get 7 raiders. They stab, so keep away.',
  btn:'Bait', cells:11,
  start() {
    const w = new World([
      "###########",
      "#..:::::..#",
      "#.O::O::O.#",
      "#.:::::::.#",
      "#.:##.##:.#",
      "#.O:...:O.#",
      "#.::...::.#",
      "#l.......l#",
      "#.##:.:##.#",
      "#.O::P::O.#",
      "#.:::.:::.#",
      "#.::#.#::.#",
      "#.O::.::O.#",
      "#.:::.:::.#",
      "#.........#",
      "#....l....#",
      "###########"], this);
    for (const [x, y, d] of [[0,14,1],[10,14,-1],[0,6,1],[10,6,-1]]) w.vents.push({x, y, d:[d, 0], on:0, cells:[]});
    w.rocks = []; w.t.forEach((v, i) => { if (v === 3) w.rocks.push(i); });
    w.me.carry = 5; w.me.speed = 5; w.kills = 0; w.came = 0; w.next = 1; return w;
  },
  foe(w, a, b) { return b === w.me; },
  think(w, e) {
    if (w.see(e, w.me, 4.5) && !w.me.dead) { e.mad = w.time + 1.2; }
    const bait = (x, y) => { const i = w.item(x, y); return i && (i.k === 'bait' || i.k === 'gem'); };
    const any = Object.values(w.items).some(i => i.k === 'bait' || i.k === 'gem');
    if (any && !(e.mad > w.time && w.dist(e, w.me) < 2.5)) return w.go(e, bait, .15);
    return w.go(e, at(w.cx(w.me), w.cy(w.me)), .3);
  },
  touch(w, e, it, x, y) {
    if (it.k !== 'bait' && it.k !== 'gem') return;
    if (e === w.me) { if (it.fresh) { if (w.cx(e) !== x || w.cy(e) !== y || e.p) return; if (!e.left) return; } e.carry += it.n; w.take(x, y); w.say('gem', x, y, e); return; }
    if (e.p) return;
    w.take(x, y); e.carry += it.n; w.say('gem', x, y, e); e.stab = .5; e.cool = 1; // stops to admire it
    if (w.at(x, y - 1) === 3) { w.fall[w.i(x, y - 1)] = 1; w.say('creak', x, y - 1); }
  },
  died(w, e, by) {
    if (e === w.me) { w.end = {title:'You died', text:'You got ' + w.kills + ' of 7.'}; return; }
    w.kills++; w.spill(w.cx(e), w.cy(e), e.carry + 1); w.msg = {'a rock':'SQUASHED!', 'the fire':'ROASTED!'}[by] || 'Got one!'; w.msgT = 1.5;
    if (w.kills >= 7) w.end = {win:true, title:'All 7 trapped!', text:'In ' + Math.round(w.time) + ' seconds.'};
  },
  update(w, dt) {
    const m = w.me, here = w.i(w.cx(m), w.cy(m)); if (here !== m.last) { m.left = true; m.last = here; }
    w.msgT = (w.msgT || 0) - dt; if (w.msgT < 0) w.msg = '';
    w.next -= dt;
    const alive = w.ents.filter(e => e.kind === 'raider' && !e.dead).length;
    if (w.next <= 0 && alive < (w.kills < 2 ? 1 : w.kills < 5 ? 2 : 3) && w.came < 7) {
      w.came++; w.next = 2.5; const x = m.x < 5 ? 9 : 1; w.set(x, 1, 0); w.add('raider', x, 1, {speed:3.1 + w.came * .1, dig:2.4, carry:1}); w.say('spawn', x, 1);
    }
    w.refill = (w.refill || 0) + dt; // fresh rocks, so there is always a trap to set
    if (w.refill > 5) { w.refill = 0; const i = pick(w.rocks), x = i % w.W, y = (i - x) / w.W; if (!w.on(x, y) && !w.on(x, y + 1) && w.t[i] < 2 && !w.items[i] && Math.hypot(m.x - x, m.y - y) > 3) { w.set(x, y, 3); if (!w.at(x, y + 1) && !w.item(x, y + 1)) w.set(x, y + 1, 1); } }
  },
  act(w) {
    const e = w.me, x = w.cx(e), y = w.cy(e); if (e.dead || !e.carry || w.item(x, y)) { w.say('empty'); return; }
    e.carry--; w.items[w.i(x, y)] = {k:'bait', n:1, fresh:true}; e.left = false; e.last = w.i(x, y); w.say('bait', x, y);
  },
  badge(w) { return w.me.carry; }, hud(w) { return ['Trapped ' + w.kills + ' of 7', w.msg || '']; },
},
{
  id:'deeper', name:'Deeper', line:'Leave now with your gems, or go down one more floor?',
  how:'Find the stairs. Every floor is worth more and is nastier. Leave and you keep it all. Die and you lose it all. Raiders carry gems: catch one from behind to rob him. 3 bullets, plus 1 each floor.',
  btn:'Shoot', cells:9.5,
  start() { return this.floor(1, {hp:3, ammo:3, carry:0}); },
  floor(n, bag) {
    const g = dungeon(2, 3), left = Math.random() < .5;
    const sx = left ? 4 : 12, ex = left ? 12 : 4;
    for (const [x, y] of [[sx,1],[sx,2],[sx-1,2],[sx+1,2]]) put(g, '.', x, y); put(g, 'P', sx, 2);
    for (const [x, y] of [[ex,19],[ex-1,19],[ex+1,19]]) put(g, '.', x, y); put(g, 'X', ex, 20);
    if (g[18][ex] === 'O') put(g, ':', ex, 18);
    const w = new World(flat(g), this); w.floor = n; Object.assign(w.me, bag); w.me.safe = 1.5;
    if (n === 1) { w.vents = []; w.ents = w.ents.filter(e => e.kind !== 'snake'); }
    for (let k = 0; k < Math.min(5, n); k++) for (let q = 0; q < 60; q++) {
      const x = 1 + rnd(w.W - 2), y = 8 + rnd(13); if (w.at(x, y) > 1 || w.item(x, y) || w.at(x, y - 1) === 3 || w.on(x, y)) continue;
      w.set(x, y, 0); w.add('raider', x, y, {speed:3 + n * .15, dig:2 + n * .15, carry:3, hunts:Math.random() < .3 + n * .1}); break;
    }
    w.dark = n < 3 ? 0 : Math.max(2.6, 6 - n * .5); w.msg = 'Floor ' + n + ': gems worth ' + n; return w;
  },
  foe(w, a, b) { return b === w.me; },
  think(w, e) {
    const ahead = (w.px(w.me) - w.px(e)) * e.dx + (w.py(w.me) - w.py(e)) * e.dy;
    if (ahead > -.2 && w.see(e, w.me, 5)) e.mad = w.time + (e.hunts ? 5 : 2);
    if (e.mad > w.time) return w.go(e, at(w.cx(w.me), w.cy(w.me)), .4);
    if (Object.values(w.items).some(i => i.k === 'gem')) return w.go(e, (x, y) => { const i = w.item(x, y); return i && i.k === 'gem'; }, .5);
    return pick(DIRS);
  },
  touch(w, e, it, x, y) {
    if (it.k === 'gem') { e.carry += it.n * (e === w.me ? w.floor : 1); w.take(x, y); w.say('gem', x, y, e, it.n * w.floor); }
    if (it.k === 'stairs' && e === w.me) {
      const n = w.floor, bag = {hp:Math.min(3, e.hp + (n % 2 ? 0 : 1)), ammo:e.ammo + 1, carry:e.carry};
      w.say('grab', x, y, e);
      w.choice = {title:'You have ' + e.carry, text:'Floor ' + (n + 1) + ': gems worth ' + (n + 1) + ', ' + Math.min(5, n + 1) + ' raiders' + (n + 1 >= 3 ? ', and it gets dark' : '') + '. ' + e.hp + (e.hp === 1 ? ' heart' : ' hearts') + ' left.',
        opts:[['One more floor', () => this.floor(n + 1, bag)], ['Leave with ' + e.carry, () => { w.choice = null; w.end = {win:true, title:'You kept ' + e.carry, text:'You got out from floor ' + n + '.', score:e.carry}; return w; }]]};
    }
  },
  died(w, e, by) {
    if (e === w.me) { w.end = {title:'You lost ' + e.carry, text:'Killed by ' + by + ' on floor ' + w.floor + '.'}; return; }
    w.spill(w.cx(e), w.cy(e), e.carry);
  },
  update(w) {
    if (w.time > 3 && !(w.msgUntil > w.time)) w.msg = '';
    for (const e of w.ents) if (e.kind === 'raider' && !e.dead && !w.me.dead && !(e.mad > w.time) && w.dist(e, w.me) < .8) { w.msg = 'Robbed him!'; w.msgUntil = w.time + 1.5; w.hurt(e, 9, 'you'); }
  },
  act(w) { w.shoot(w.me); }, badge(w) { return w.me.ammo; },
  hud(w) { return ['Carrying ' + w.me.carry, w.msg || 'Floor ' + w.floor]; },
},
{
  id:'temple', name:'Rob My Temple', line:'Build the traps. Watch them die. Then rob theirs.',
  how:'Tap to put traps between the door and your diamond. Four raiders come in one by one. Then you try to rob a temple somebody else rigged.',
  cells:9, fit:true,
  base() { return [
      "####.####",
      "#:::.:::#",
      "#:##.##:#",
      "#:::.:::#",
      "#::###::#",
      "#:::.:::#",
      "##:#.#:##",
      "#:::.:::#",
      "#:##.##:#",
      "#:::.:::#",
      "#::#.#::#",
      "#:::D:::#",
      "#########"]; },
  start(round = 1, score = 0) {
    const w = new World(this.base(), this); w.round = round; w.score = score; w.stage = 'build'; w.budget = 7 + round * 2; w.placed = {};
    w.items[w.i(4, 0)] = {k:'exit'}; w.tool = 'spike'; w.msg = 'Tap to place traps'; return w;
  },
  tools: {spike:['Spikes', 1], rock:['Rock', 2], snake:['Snake', 2], fire:['Fire', 3]},
  cost(w) { return Object.values(w.placed).reduce((n, k) => n + this.tools[k][1], 0); },
  place(w, x, y) {
    const i = w.i(x, y); if (w.stage !== 'build' || x < 1 || x > 7 || y < 1 || y > 11) return;
    if (w.placed[i]) { delete w.placed[i]; w.say('chip', x, y); return; }
    if (this.cost(w) + this.tools[w.tool][1] > w.budget) { w.say('empty'); w.msg = 'Not enough left'; return; }
    if (w.item(x, y) || (w.tool === 'fire' ? w.at(x, y) !== 2 : w.at(x, y) > 1)) { w.say('empty'); w.msg = w.tool === 'fire' ? 'Fire goes in a wall' : 'Not there'; return; }
    w.placed[i] = w.tool; w.say('bait', x, y); w.msg = '';
  },
  rig(w, placed, hidden) {
    for (const k in placed) {
      const i = +k, x = i % w.W, y = (i - x) / w.W;
      if (placed[k] === 'spike') { w.set(x, y, 0); w.items[i] = {k:'spike', n:1, hidden}; }
      if (placed[k] === 'rock') { w.set(x, y, 3); w.hang[i] = true; }
      if (placed[k] === 'snake') { w.set(x, y, 0); for (const d of [-1, 1]) if (w.at(x + d, y) === 1) w.set(x + d, y, 0); w.add('snake', x, y, {speed:2.2}); }
      if (placed[k] === 'fire') for (const d of [[1,0],[-1,0],[0,1]]) if (w.at(x + d[0], y + d[1]) < 2) w.vents.push({x, y, d, phase:rnd(3), auto:true, cells:[]});
    }
  },
  go(w) { const p = w.placed; w.placed = {}; this.rig(w, p, false); w.stage = 'defend'; w.sent = 0; w.dead = 0; for (const e of w.ents) e.hp = 99; w.wait = .5; w.msg = 'Here they come'; },
  raid(round, score) {
    const w = new World(this.base(), this); w.round = round; w.score = score; w.stage = 'raid'; w.items[w.i(4, 0)] = {k:'exit'};
    const p = {}, n = 4 + round * 2; let tries = 0;
    while (Object.keys(p).length < n && tries++ < 300) {
      const x = 1 + rnd(7), y = 2 + rnd(9), i = w.i(x, y), k = pick(['spike','spike','rock','snake','fire']);
      if (p[i] || w.item(x, y) || (k === 'fire' ? w.at(x, y) !== 2 : w.at(x, y) > 1)) continue; p[i] = k;
    }
    this.rig(w, p, true); w.me = w.add('me', 4, 0, {speed:4.4, dig:3.4, hp:2, dy:1}); w.msg = 'Rob it. Watch for loose tiles'; return w;
  },
  foe() { return false; },
  think(w, e) {
    if (e.gem) return w.go(e, at(4, 0), .5, e.fear);
    return w.go(e, (x, y) => { const i = w.item(x, y); return i && i.k === 'diamond'; }, .5, e.fear);
  },
  touch(w, e, it, x, y) {
    if (it.k === 'diamond') { e.gem = true; w.take(x, y); w.say('grab', x, y, e); w.msg = e === w.me ? 'Now get out!' : 'He has it!'; }
    if (it.k === 'exit' && e.gem) {
      if (e === w.me) { const r = w.round, s = w.score + 20; w.choice = {title:'Robbed them!', text:'Score ' + s + '. You can afford more traps now.', opts:[['Build again', () => this.start(r + 1, s)], ['Stop here', () => { w.choice = null; w.end = {win:true, title:'Score ' + s, text:'After ' + r + ' rounds.', score:s}; return w; }]]}; }
      else { e.dead = true; w.lost = true; w.items[w.i(4, 11)] = {k:'diamond', n:1}; w.say('hurt', x, y, e); w.msg = 'He got out with it'; w.wait = 1.2; }
    }
  },
  died(w, e, by) {
    if (e === w.me) { w.end = {title:'Trapped', text:'Killed by ' + by + '. Score ' + w.score + '.'}; return; }
    w.dead++; w.score += 5; w.wait = 1.1; w.msg = {'a rock':'SQUASHED!','spikes':'SPIKED!','a snake':'BITTEN!','the fire':'ROASTED!'}[by] || 'Got him!';
    if (e.gem) w.items[w.i(4, 11)] = {k:'diamond', n:1};
  },
  update(w, dt) {
    if (w.stage !== 'defend' || w.ents.some(e => e.kind === 'raider' && !e.dead)) return;
    w.wait -= dt; if (w.wait > 0) return;
    if (w.sent < 4) {
      w.sent++; const taste = Array.from({length:w.W * w.H}, () => Math.random() * 3), wary = new Set();
      for (const k in w.items) if (w.items[k].k === 'spike' && (w.items[k].shown ? Math.random() < .85 : Math.random() < .3)) wary.add(+k);
      w.hang.forEach((h, i) => { if (h && Math.random() < .25) wary.add(i); });
      w.add('raider', 4, 0, {speed:2.7, dig:2.2, wary, fear:(x, y) => taste[w.i(x, y)] + (wary.has(w.i(x, y)) ? 25 : 0)});
      w.msg = 'Raider ' + w.sent + ' of 4'; w.say('spawn', 4, 0); return;
    }
    const r = w.round, s = w.score;
    w.choice = {title:w.dead + ' of 4 died', text:(w.dead === 4 ? 'Nobody got out. ' : '') + 'Score ' + s + '. Now rob a temple somebody else rigged. You take 2 hits.', opts:[['Rob theirs', () => this.raid(r, s)]]};
  },
  hud(w) { return [w.stage === 'build' ? 'Left to spend: ' + (w.budget - this.cost(w)) : 'Score ' + w.score, w.msg || '']; },
},
{
  id:'hunter', name:'One Hunter', line:'It is blind. It hears everything. Dig quietly.',
  how:'Take 4 idols and get back to the door. Running and digging are loud. A short drag is a silent creep. Stand still and it cannot find you. Throw stones to lead it away.',
  btn:'Throw', cells:9, sneak:true,
  start() {
    const g = dungeon(2, 4, {calm:true});
    for (const [x, y] of [[4,1],[4,2],[3,2],[5,2]]) put(g, '.', x, y); put(g, 'P', 4, 2); put(g, 'E', 4, 1);
    const w = new World(flat(g), this); w.me.ammo = 4; w.me.hp = 3; w.dark = 3.6; w.noise = []; w.got = 0;
    for (const [c, r] of [[1,0],[0,2],[1,2],[pick([0,1]),3]]) for (let q = 0; q < 99; q++) { const x = c * 8 + 1 + rnd(7), y = r * 7 + 2 + rnd(5); if (w.at(x, y) > 1 || w.at(x, y - 1) === 3 || w.item(x, y)) continue; w.set(x, y, 0); w.items[w.i(x, y)] = {k:'idol', n:1}; break; }
    w.hunter = w.add('hunter', 12, 27, {speed:2, dig:1.6, hp:99}); w.set(12, 27, 0); w.msg = 'Take 4 idols'; return w;
  },
  foe() { return false; },
  loud(w, x, y, r) {
    w.noise.push({x, y, r, t:0}); const h = w.hunter;
    if (Math.hypot(w.px(h) - x, w.py(h) - y) <= r) { if (!(h.until > w.time)) w.say('roar', w.px(h), w.py(h)); h.ear = [x, y]; h.until = w.time + 5; }
  },
  think(w, e) {
    if (w.time < 6 && !(e.until > w.time)) return;
    if (e.until > w.time && e.ear) {
      e.speed = 3.9; e.dig = 2.6; if (e.x === e.ear[0] && e.y === e.ear[1]) { e.until = Math.min(e.until, w.time + 1.2); return [0, 0]; }
      return w.go(e, at(...e.ear), 0);
    }
    e.speed = 2; e.dig = 1.5;
    if (!e.roam || (e.x === e.roam[0] && e.y === e.roam[1]) || Math.random() < .02) { // wanders, but drifts your way
      let x, y, n = 0; do { x = 1 + rnd(w.W - 2); y = 1 + rnd(w.H - 2); if (Math.random() < .15) { x = w.cx(w.me) + rnd(9) - 4; y = w.cy(w.me) + rnd(9) - 4; } } while ((w.at(x, y) > 1) && n++ < 200); e.roam = w.at(x, y) > 1 ? [e.x, e.y] : [x, y];
    }
    return w.go(e, at(...e.roam), 0);
  },
  touch(w, e, it, x, y) {
    if (e !== w.me) return;
    if (it.k === 'idol') { w.got++; w.take(x, y); w.say('grab', x, y, e); this.loud(w, x, y, 7); w.msg = w.got < 4 ? w.got + ' of 4' : 'All 4! Back to the door'; }
    if (it.k === 'exit' && w.got >= 4) w.end = {win:true, title:'You slipped out', text:'With all 4 idols, in ' + Math.round(w.time) + ' seconds.'};
  },
  died(w, e, by) { if (e === w.me) w.end = {title:by === 'the hunter' ? 'It got you' : 'You died', text:'You had ' + w.got + ' of 4 idols. Killed by ' + by + '.'}; },
  update(w, dt) {
    for (const f of w.fx) { if (f.used) continue; f.used = 1;
      if (f[0] === 'step' && f[3] === w.me && (w.me.slow || 1) === 1) this.loud(w, f[1], f[2], 3.5);
      if (f[0] === 'dig' && f[3] === w.me) this.loud(w, f[1], f[2], w.me.slow < 1 ? 1.8 : 6.5);
      if (f[0] === 'chip' && f[3] === w.me) this.loud(w, f[1], f[2], 9);
      if (f[0] === 'thud' || f[0] === 'smash') this.loud(w, f[1], f[2], 9);
    }
    for (const n of w.noise) n.t += dt; w.noise = w.noise.filter(n => n.t < .7);
    if (!w.me.dead && w.dist(w.hunter, w.me) < .75) w.hurt(w.me, 9, 'the hunter');
  },
  act(w) {
    const e = w.me; if (e.dead || !e.ammo) { w.say('empty'); return; } e.ammo--;
    let x = w.cx(e), y = w.cy(e); const a = x, b = y; for (let k = 0; k < 7 && !w.at(x + e.dx, y + e.dy); k++) { x += e.dx; y += e.dy; }
    w.say('shot', a, b, x, y); w.say('thud', x, y); w.fx[w.fx.length - 1].used = 1; this.loud(w, x, y, 12);
  },
  badge(w) { return w.me.ammo; }, hud(w) { return ['Idols ' + w.got + ' of 4', w.hunter.until > w.time ? 'It heard something' : w.msg]; },
}];
