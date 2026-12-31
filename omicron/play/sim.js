// Shared rules, no screen. Tiles: 0 open, 1 dirt, 2 wall, 3 rock, 4 cracked wall.
const DIRS = [[0,-1],[0,1],[-1,0],[1,0]];
const rnd = n => Math.floor(Math.random() * n);
const pick = a => a[rnd(a.length)];

class World {
  constructor(rows, mode) {
    this.mode = mode; this.H = rows.length; this.W = rows[0].length;
    this.t = []; this.fall = []; this.loose = []; this.hang = []; this.slide = {};
    this.items = {}; this.ents = []; this.vents = []; this.fx = [];
    this.time = 0; this.phys = 0; this.lava = 1e9; this.end = null; this.choice = null; this.msg = null;
    rows.forEach((r, y) => { if (r.length !== this.W) throw Error('row ' + y + ' is ' + r.length + ' wide'); [...r].forEach((c, x) => {
      const i = y * this.W + x;
      this.t[i] = {':':1,'#':2,'O':3,'H':3,'%':4,'>':2,'<':2,'v':2}[c] || 0;
      this.fall[i] = this.loose[i] = 0; this.hang[i] = c === 'H';
      const item = {'*':'gem','E':'exit','D':'diamond','K':'key','^':'spike','X':'stairs','l':'lever'}[c];
      if (item) this.items[i] = {k:item, n:1};
      if (c === 'S') this.add('snake', x, y, {speed:2.4});
      if (c === 'P') this.me = this.add('me', x, y, {speed:5.2, dig:4, hp:3});
      if (c === 'R') this.add('raider', x, y, {speed:4, dig:2.6, hp:1});
      if ('><v'.includes(c)) this.vents.push({x, y, d:{'>':[1,0],'<':[-1,0],v:[0,1]}[c], phase:Math.random()*3, on:0, auto:true});
    });});
  }
  add(kind, x, y, o) {
    const e = Object.assign({kind, x, y, tx:x, ty:y, p:0, speed:4, dig:3, hp:1, dx:1, dy:0, side:1, carry:0, want:[0,0],
      hack:0, hurtAgo:9, safe:0, stab:0, col:pick(['#ff7a59','#b48cff','#6fb1ff','#ff8fc7','#c5dd6a'])}, o);
    this.ents.push(e); return e;
  }
  i(x, y) { return y * this.W + x; }
  at(x, y) { return x < 0 || y < 0 || x >= this.W || y >= this.H ? 2 : this.t[this.i(x, y)]; }
  item(x, y) { return this.items[this.i(x, y)]; }
  set(x, y, v) { const i = this.i(x, y); this.t[i] = v; this.fall[i] = this.loose[i] = 0; this.hang[i] = false; delete this.slide[i]; }
  px(e) { return e.x + (e.tx - e.x) * e.p; }
  py(e) { return e.y + (e.ty - e.y) * e.p; }
  cx(e) { return e.p >= .5 ? e.tx : e.x; }
  cy(e) { return e.p >= .5 ? e.ty : e.y; }
  on(x, y) { return this.ents.find(e => !e.dead && ((e.x === x && e.y === y) || (e.tx === x && e.ty === y))); }
  dist(a, b) { return Math.hypot(this.px(a) - this.px(b), this.py(a) - this.py(b)); }
  say(...f) { this.fx.push(f); }
  see(a, b, far) {
    const x = this.px(a), y = this.py(a), dx = this.px(b) - x, dy = this.py(b) - y, d = Math.hypot(dx, dy);
    if (d > far) return false;
    for (let k = 1; k < d * 4; k++) if (this.at(Math.round(x + dx * k / d / 4), Math.round(y + dy * k / d / 4))) return false;
    return true;
  }
  // Cheapest way from a to a goal test. Returns the first step, or null.
  path(e, goal, cost) {
    const N = this.W * this.H, D = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1);
    const s = this.i(e.x, e.y); D[s] = 0; const open = [s];
    while (open.length) {
      let b = 0; for (let k = 1; k < open.length; k++) if (D[open[k]] < D[open[b]]) b = k;
      const c = open.splice(b, 1)[0], x = c % this.W, y = (c - x) / this.W;
      if (goal(x, y)) {
        if (c === s) return [0, 0];
        let k = c; while (from[k] !== s) k = from[k];
        return [k % this.W - e.x, Math.floor(k / this.W) - e.y];
      }
      for (const [dx, dy] of DIRS) {
        const v = this.at(x + dx, y + dy); if (v === 2) continue;
        const n = this.i(x + dx, y + dy);
        const g = D[c] + [1, 1.6, 0, 5, 4][v] + (cost ? cost(x + dx, y + dy) : 0);
        if (g < D[n] - 1e-4) { if (D[n] === 1e9) open.push(n); D[n] = g; from[n] = c; }
      }
    }
    return null;
  }
  tick(dt) {
    if (this.end || this.choice) return;
    this.time += dt;
    for (const e of this.ents) if (!e.dead) this.live(e, dt);
    this.phys -= dt; if (this.phys <= 0) { this.phys = .09; this.drop(); }
    this.fire(dt);
    if (this.lava < 1e8) for (const e of this.ents) if (!e.dead && this.py(e) > this.lava - .3) this.hurt(e, 9, 'the lava');
    this.mode.update && this.mode.update(this, dt);
    this.ents = this.ents.filter(e => !e.dead || e === this.me);
  }
  live(e, dt) {
    e.hurtAgo += dt; e.safe = Math.max(0, e.safe - dt); e.cool = Math.max(0, (e.cool || 0) - dt);
    if (e.kind === 'snake') {
      if (!e.p) { const free = d => !this.at(e.x + d, e.y); if (!free(e.dx)) e.dx = -e.dx; e.want = free(e.dx) ? [e.dx, 0] : [0, 0]; }
      if (this.me && !this.me.dead) for (const o of this.ents) if (o.kind !== 'snake' && o.kind !== 'hunter' && this.dist(e, o) < .65) this.hurt(o, 1, 'a snake');
    } else if (e !== this.me && !e.p && !e.hack && !(e.idle > this.time)) { e.want = (this.mode.think(this, e, dt) || [0, 0]); if (!e.want[0] && !e.want[1]) e.idle = this.time + .1; }
    if (e.kind === 'raider') this.knife(e, dt);
    if (e.stab <= 0) this.move(e, dt);
    const x = this.cx(e), y = this.cy(e), it = this.item(x, y);
    if (it && e.kind !== 'snake') this.touch(e, it, x, y);
    e.arrived = false;
  }
  knife(e, dt) {
    const foes = this.ents.filter(o => o !== e && !o.dead && o.kind !== 'snake' && this.mode.foe(this, e, o) && this.dist(e, o) < 1.25 && this.see(e, o, 1.3));
    if (e.stab > 0) { e.stab -= dt; if (e.stab <= 0) { e.cool = .8; this.say('swing', this.px(e), this.py(e)); if (foes[0]) this.hurt(foes[0], 1, 'a raider'); } }
    else if (foes[0] && !e.cool && !foes[0].safe) { e.stab = .4; e.side = Math.sign(this.px(foes[0]) - this.px(e)) || e.side; }
  }
  move(e, dt) {
    const [wx, wy] = e.want;
    if (e.p > 0 && (wx || wy) && wx === e.x - e.tx && wy === e.y - e.ty) { [e.x, e.y, e.tx, e.ty] = [e.tx, e.ty, e.x, e.y]; e.p = 1 - e.p; e.dx = wx; e.dy = wy; if (wx) e.side = wx; }
    if (!e.p && !this.step(e, dt)) return;
    e.p += e.v * dt;
    if (e.p >= 1) { const left = (e.p - 1) / e.v; e.x = e.tx; e.y = e.ty; e.p = 0; e.arrived = true; if (e === this.me && this.step(e, 0)) e.p = left * e.v; }
  }
  step(e, dt) {
    const [dx, dy] = e.want; e.push = false; e.digging = false;
    if (!dx && !dy) { e.hack = 0; return false; }
    if (e.dx !== dx || e.dy !== dy) e.hack = 0;
    e.dx = dx; e.dy = dy; if (dx) e.side = dx;
    const x = e.x + dx, y = e.y + dy, v = this.at(x, y), slow = e.slow || 1;
    if (v === 2) { e.hack = 0; return false; }
    if (v === 3 && dx && !this.fall[this.i(x, y)] && !this.at(x + dx, y) && !this.on(x + dx, y) && !this.item(x + dx, y)) {
      this.shift(x, y, x + dx, y); e.v = 3.2 * slow; e.push = true; this.say('push', x, y);
    } else if (v >= 3) {
      const was = e.hack; e.hack += dt; if (Math.floor(was / .18) !== Math.floor(e.hack / .18)) this.say('chip', x, y, e);
      if (e.hack > (v === 3 ? .8 : .55)) { this.set(x, y, 0); e.hack = 0; this.say('smash', x, y); }
      return false;
    } else if (v === 1) { this.set(x, y, 0); e.v = e.dig * slow; e.digging = true; this.say('dig', x, y, e); }
    else { e.v = e.speed * slow; this.say('step', x, y, e); }
    e.hack = 0; e.tx = x; e.ty = y; return true;
  }
  shift(x, y, x2, y2) {
    const f = this.fall[this.i(x, y)]; this.set(x, y, 0); this.set(x2, y2, 3);
    this.fall[this.i(x2, y2)] = f; this.slide[this.i(x2, y2)] = [x - x2, y - y2, this.time];
  }
  drop() {
    const moved = new Set();
    for (let y = this.H - 2; y >= 0; y--) for (let x = 1; x < this.W - 1; x++) {
      const i = this.i(x, y); if (this.t[i] !== 3 || moved.has(i)) continue;
      if (this.hang[i]) { // a rigged rock: lets go when someone walks below
        let near = false;
        for (let k = 1; k < 5 && !near; k++) { if (this.at(x, y + k)) break; const o = this.on(x, y + k); near = o && o.kind !== 'snake' && !(o.wary && o.wary.has(i)); }
        if (near) { this.hang[i] = false; this.loose[i] = 1; this.fall[i] = 1; this.say('creak', x, y); }
        continue;
      }
      const below = this.at(x, y + 1), it = this.item(x, y + 1);
      let gx = x, gy = y;
      if (!below && !(it && (it.k === 'bait' || it.k === 'exit' || it.k === 'stairs'))) gy++;
      else if (below === 3) for (const d of [-1, 1]) if (!this.at(x + d, y) && !this.at(x + d, y + 1) && !this.on(x + d, y) && !this.on(x + d, y + 1) && !this.item(x + d, y)) { gx = x + d; break; }
      if (gx === x && gy === y) { if (this.fall[i]) this.say('thud', x, y); this.fall[i] = this.loose[i] = 0; continue; }
      const who = this.ents.filter(e => !e.dead && ((e.x === gx && e.y === gy) || (e.tx === gx && e.ty === gy)));
      if (who.length && !this.fall[i]) { this.loose[i] = 0; continue; } // standing under it holds it up
      if (!this.fall[i] && this.loose[i] < 3) { this.loose[i]++; continue; }
      for (const e of who) if (e !== this.me) this.hurt(e, 9, 'a rock');
      if (who.includes(this.me)) { this.set(x, y, 0); this.say('smash', gx, gy); this.hurt(this.me, 1, 'a rock'); continue; } // costs a heart, then it breaks
      this.fall[i] = 1; this.shift(x, y, gx, gy); moved.add(this.i(gx, gy));
    }
  }
  fire(dt) {
    for (const v of this.vents) {
      if (v.auto) { const c = (this.time + v.phase) % 3; v.warn = c > 1.4 && c < 2; if (c >= 2 && !v.lit) this.say('fire', v.x, v.y); v.lit = c >= 2; }
      else { v.on = Math.max(0, v.on - dt); v.warn = v.on > .9; v.lit = v.on > 0 && v.on <= .9; }
      v.cells = [];
      if (!v.lit) continue;
      for (let k = 1; k < 6; k++) { const x = v.x + v.d[0] * k, y = v.y + v.d[1] * k; if (this.at(x, y)) break; v.cells.push([x, y]); }
      for (const e of this.ents) if (!e.dead && e.kind !== 'hunter' && v.cells.some(c => Math.abs(this.px(e) - c[0]) < .6 && Math.abs(this.py(e) - c[1]) < .6)) this.hurt(e, 1, 'the fire');
    }
  }
  touch(e, it, x, y) {
    const here = !e.p || e.arrived;
    if (it.k === 'spike') { if (here && e.kind !== 'hunter') { it.shown = true; this.hurt(e, e === this.me ? 1 : 9, 'spikes'); } return; }
    if (it.k === 'lever') { if (here && !it.wait) { it.wait = 1; this.say('lever', x, y); for (const v of this.vents) if (!v.auto) { v.on = 1.3; this.say('fire', v.x, v.y); } setTimeout(() => it.wait = 0, 1500); } return; }
    this.mode.touch(this, e, it, x, y);
  }
  take(x, y) { delete this.items[this.i(x, y)]; }
  spill(x, y, n) { // gems burst out onto open cells nearby
    const spots = [[x, y]];
    for (let k = 0; k < spots.length && spots.length < 7; k++) for (const [dx, dy] of DIRS) { const a = spots[k][0] + dx, b = spots[k][1] + dy; if (!this.at(a, b) && !spots.some(s => s[0] === a && s[1] === b)) spots.push([a, b]); }
    for (let k = 0; k < n; k++) { const [a, b] = spots[k % spots.length], it = this.item(a, b); if (!it) this.items[this.i(a, b)] = {k:'gem', n:1}; else if (it.k === 'gem') it.n++; }
  }
  hurt(e, n, by) {
    if (e.dead || (e.safe && n < 9)) return;
    e.hp -= n; e.hurtAgo = 0; e.safe = e === this.me ? 1.1 : .3; this.say('hurt', this.px(e), this.py(e), e);
    if (e.hp > 0) return;
    e.dead = true; e.by = by; this.say('die', this.px(e), this.py(e), e, by); if (e.kind !== 'snake') this.mode.died(this, e, by);
  }
  shoot(e) {
    if (e.dead || !e.ammo) { this.say('empty'); return; }
    e.ammo--; let x = this.cx(e), y = this.cy(e); const x0 = x, y0 = y;
    for (let k = 0; k < 8; k++) {
      x += e.dx; y += e.dy; if (this.at(x, y)) break;
      const o = this.ents.find(o => o !== e && !o.dead && Math.abs(this.px(o) - x) < .7 && Math.abs(this.py(o) - y) < .7);
      if (o) { this.hurt(o, 1, 'a bullet'); break; }
    }
    this.say('shot', x0, y0, x, y);
  }
  // A step for a simple brain: go there, but don't walk under falling rocks or into flames.
  go(e, goal, care = .7, cost) {
    const s = this.path(e, goal, cost); if (!s) return pick(DIRS);
    const x = e.x + s[0], y = e.y + s[1];
    if (!(e.careT > this.time)) { e.careT = this.time + .6; e.care = Math.random(); }
    if (e.care < care) {
      if (this.vents.some(v => (v.warn || v.lit) && (v.d[0] ? v.y === y && Math.abs(v.x - x) < 6 : v.x === x && y > v.y && y - v.y < 6)) && !this.vents.some(v => v.cells && v.cells.some(c => c[0] === e.x && c[1] === e.y))) return [0, 0];
      for (let k = 1; k < 4; k++) { if (this.at(x, y - k) === 3 && this.fall[this.i(x, y - k)]) return [0, 0]; if (this.at(x, y - k)) break; }
    }
    return s;
  }
}
