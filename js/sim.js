// sim.js: the sea trial. Launches the built boat, runs the disaster gauntlet and times how long it floats.

const STEP = 1 / 120;
const CALM = 4;   // seconds of calm between disasters

const Sim = {
  active: false, paused: false, speed: 1,
  body: null, mesh: new BoatMesh(), outer: new THREE.Group(), inner: new THREE.Group(),
  ents: [], extra: [],
  t: 0, idx: 0, lvl: 1, phase: 'calm', phaseT: CALM, dis: null,
  sunkT: 0, over: false, overT: 0, lost: 0, startCount: 0, radius: 4, meta: null,
  structDirty: false, massT: 0, tintT: 0,

  init() {
    this.inner.add(this.mesh.group);
    this.outer.add(this.inner);
    this.outer.visible = false;
    scene.add(this.outer);
  },

  start(cells, meta) {
    this.clearEnts(); clearDebris(); clearParticles();
    this.meta = meta;
    // blocks not joined to the main hull fall off straight away
    const main = largestComponent(cells);
    const loose = cells.filter(c => !main.has(key(c.x, c.y, c.z)));
    cells = cells.filter(c => main.has(key(c.x, c.y, c.z)));
    const st = boatStats(cells);
    this.body = new Body(cells);
    const b = this.body;
    b.pos.set(b.com.x, b.com.y - st.waterline, b.com.z);
    b.updateR();
    for (const c of loose) addDebris(new THREE.Vector3(c.x, c.y - st.waterline, c.z), new THREE.Vector3(), c.mat);
    if (loose.length) toast(loose.length + ' loose block' + (loose.length > 1 ? 's' : '') + ' fell off');
    this.radius = Math.max(3, ...cells.map(c => Math.hypot(c.x - b.com.x, c.z - b.com.z)));
    this.rebuild();
    this.reserve = Math.max(0, st.vol - st.mass) * G;   // spare buoyancy: how hard the kraken pulls
    this.capT = 0; this.capsized = false;
    this.startCount = cells.length; this.lost = 0;
    this.t = 0; this.idx = 0; this.lvl = 1; this.phase = 'calm'; this.phaseT = CALM; this.dis = null;
    this.sunkT = 0; this.over = false; this.overT = 0; this.paused = false; this.speed = 1;
    for (const r of WATER.rogues) r.a = 0;
    Object.assign(WATER.whirl, { a: 0, spin: 0 });
    WATER.ampT = 0.2;
    ENV.stormT = 0; ENV.rainT = 0; ENV.windT.set(0, 0, 0);
    this.outer.visible = true;
    this.active = true;
    orbit.goal = b.pos; orbit.target.copy(b.pos); orbit.bounds = null;
    orbit.minDist = 6; orbit.maxDist = 120;
    orbit.dist = clamp(14 + this.radius * 2.2, 18, 60); orbit.pitch = 0.42;
    orbit.onTap = null; orbit.onHover = null;
    UI.banner('⚓', 'Sea trial', 'Stay afloat as long as you can');
    sfx('horn');
    if (!cells.length) this.sink();
  },

  stop() {
    this.active = false;
    this.outer.visible = false;
    this.clearEnts(); clearDebris(); clearParticles();
    drawFlames([]);
    for (const r of WATER.rogues) r.a = 0;
    Object.assign(WATER.whirl, { a: 0, spin: 0 });
  },

  clearEnts() { for (const e of this.ents) e.remove(); this.ents.length = 0; },

  rebuild() {
    const alive = this.body.alive(), map = this.body.map;
    // blocks with an open side or top are exposed to breaking waves
    for (const k of alive) k.exposed = NB6.some(([dx, dy, dz]) => dy >= 0 && !map.has(key(k.x + dx, k.y + dy, k.z + dz)));
    this.mesh.set(alive);
    for (const k of alive) this.tint(k);
    this.inner.position.copy(this.body.com).negate();
  },

  // ---------- helpers used by disasters ----------
  randomBlock(edge) {
    const a = this.body.alive();
    if (!a.length) return null;
    if (edge) {   // prefer blocks on the outside
      const c = this.body.pos;
      let best = null, bd = -1;
      for (let i = 0; i < 6; i++) { const k = a[Math.random() * a.length | 0], d = Math.hypot(k.wp.x - c.x, k.wp.z - c.z); if (d > bd) { bd = d; best = k; } }
      return best;
    }
    return a[Math.random() * a.length | 0];
  },
  randomBlockPos(out, k) {
    k = k || this.randomBlock();
    return k ? out.copy(k.wp) : out.copy(this.body.pos);
  },
  hitTest(p, r) {
    const lp = this.body.toLocal(p, new THREE.Vector3());
    let best = null;
    for (const h of this.body.near(lp, r)) if (!best || h.d < best.d) best = h;
    return best && best.b;
  },
  explode(p, radius, dmg, push, fire) {
    const b = this.body, lp = b.toLocal(p, new THREE.Vector3());
    for (const { b: k, d } of b.near(lp, radius)) {
      this.damage(k, dmg * (1 - 0.7 * d / radius));
      if (fire && k.m.burns && Math.random() < 0.5) k.fire = 1;
    }
    const J = new THREE.Vector3().subVectors(b.pos, p).setLength(push);
    J.y += push * 0.4;
    b.impulse(J, p);
    boom(p.x, p.y, p.z, radius / 2.2);
    sfx('boom');
  },
  damage(k, amt) {
    if (!k || !k.alive || amt <= 0) return;
    if (!k.m.absorb) {   // rubber neighbours take part of the hit
      const rub = [];
      for (const [dx, dy, dz] of NB6) { const n = this.body.map.get(key(k.x + dx, k.y + dy, k.z + dz)); if (n && n.alive && n.m.absorb) rub.push(n); }
      if (rub.length) { const share = amt * 0.5; amt -= share; for (const r of rub) this.hurt(r, share * 0.5 / rub.length); }
    }
    this.hurt(k, amt);
  },
  hurt(k, amt) {
    if (!k.alive) return;
    k.hp -= amt;
    if (k.hp <= 0) this.destroy(k);
    else this.tint(k);
  },
  destroy(k) {
    k.alive = false;
    this.body.map.delete(k.key);
    const b = this.body, r = _v1.subVectors(k.wp, b.pos);
    addDebris(k.wp, new THREE.Vector3().crossVectors(b.ang, r).add(b.vel), k.mat);
    this.lost++;
    this.structDirty = true;
    for (const [dx, dy, dz] of NB6) {   // a hole next to an air tank breaches its shell
      const n = b.map.get(key(k.x + dx, k.y + dy, k.z + dz));
      if (n && n.alive && n.m.floods && n.hp > n.max * 0.6) { n.hp = n.max * 0.6; this.tint(n); }
    }
  },
  tint(k) {
    if (!k._im) return;
    const c = _tc.set(k.m.color).multiplyScalar(0.35 + 0.65 * Math.max(0, k.hp / k.max));
    if (k.water > 0) c.lerp(_tc2.set(0x0b2a55), k.water * 0.7);
    if (k.fire > 0) c.lerp(_tc2.set(0x1a1410), 0.3);
    k._im.setColorAt(k._i, c);
    k._im.instanceColor.needsUpdate = true;
  },

  // ---------- main loop ----------
  update(dt) {
    if (!this.active) return;
    const b = this.body;
    const sdt = this.paused ? 0 : dt * this.speed;
    if (sdt > 0) {
      const n = Math.ceil(sdt / STEP - 1e-6), h = sdt / n;
      for (let i = 0; i < n; i++) {
        WATER.t += h;
        for (const r of WATER.rogues) if (r.a > 0) { r.s += r.v * h; if (r.s > r.end) r.a = 0; }
        this.extra.length = 0;
        for (let j = this.ents.length - 1; j >= 0; j--) {
          const e = this.ents[j];
          if (e.dead || !e.update(h)) { e.remove(); this.ents.splice(j, 1); }
        }
        b.step(h, this.extra);
      }
      if (!this.over) this.t += sdt;
      this.game(sdt);
    }
    // visuals
    this.outer.position.copy(b.pos);
    this.outer.quaternion.copy(b.q);
    updateParticles(dt * (this.paused ? 0 : this.speed));
    updateDebris(sdt);
    const fl = [];
    for (const k of b.blocks) if (k.alive && k.fire > 0 && fl.length < 60) fl.push({ x: k.wp.x, y: k.wp.y, z: k.wp.z, s: 0.7 });
    drawFlames(fl);
    UI.hud();
  },

  game(dt) {
    const b = this.body;
    // ---- disaster schedule ----
    if (!this.over) {
      this.phaseT -= dt;
      if (this.phase === 'calm') {
        const w = WATER.whirl, k = 1 - Math.exp(-dt * 0.6);
        w.a = lerp(w.a, 0, k); w.spin = lerp(w.spin, 0, k);
        if (this.phaseT <= 0) {
          const L = DISASTERS.length;
          this.dis = DISASTERS[this.idx % L];
          this.lvl = 1 + Math.floor(this.idx / L) * 0.6;
          this.dis.start(this.lvl);
          this.phase = 'storm'; this.phaseT = this.dis.dur;
          const round = Math.floor(this.idx / L) + 1;
          UI.banner(this.dis.icon, this.dis.name, (round > 1 ? 'Round ' + round + ' · ' : '') + this.dis.desc);
        }
      } else {
        WATER.ampT = Math.min(1.3, 0.2 + this.idx * 0.05);
        this.dis.update(dt, this.lvl);
        if (this.phaseT <= 0) {
          this.dis.end && this.dis.end();
          this.idx++;
          this.phase = 'calm'; this.phaseT = CALM;
          ENV.stormT = Math.min(0.45, this.idx * 0.035);
          ENV.windT.multiplyScalar(0.2);
          UI.banner('✔', 'Survived: ' + this.dis.name, 'Next disaster incoming…', 2.4);
        }
      }
    }

    // ---- breaking waves and capsizing ----
    const up = b.R[4];   // how upright the deck is (1 = level, -1 = upside down)
    if (!this.over) {
      if (up < 0.1) { this.capT += dt; if (this.capT > 3 && !this.capsized) { this.capsized = true; UI.banner('🙃', 'Capsized!', 'Water is pouring in', 2.4); } }
      else { this.capT = 0; this.capsized = false; }
    }
    const slam = [];
    for (const r of WATER.rogues) if (r.a > 0.5) slam.push(r);
    let floodChanged = false;
    for (const k of b.blocks) {
      if (!k.alive || k.sub < 0.15) continue;
      if (k.exposed) for (const r of slam) {
        const d = k.wp.x * r.dx + k.wp.z * r.dz - r.s;
        if (d > -r.w && d < r.w * 0.3) this.damage(k, r.a * 2.2 * this.lvl * k.sub * dt);
      }
      if (this.capsized && k.m.floods && k.water < 1) { k.water = Math.min(1, k.water + 0.07 * dt); floodChanged = true; }
    }

    // ---- fire, flooding, pumps, turrets ----
    for (const k of b.blocks) {
      if (!k.alive) continue;
      if (k.fire > 0) {
        if (k.sub > 0.5 || Math.random() < ENV.rain * 0.12 * dt) { k.fire = 0; this.tint(k); continue; }
        this.hurt(k, 5 * dt);
        if (Math.random() < 0.2 * dt) {
          const [dx, dy, dz] = NB6[Math.random() * 6 | 0];
          const n = b.map.get(key(k.x + dx, k.y + dy, k.z + dz));
          if (n && n.alive && n.m.burns && !n.fire) n.fire = 1;
        }
      }
      if (k.m.floods && k.hp < k.max * 0.75 && k.water < 1) {
        k.water = Math.min(1, k.water + (1 - k.hp / k.max) * 0.12 * dt * (k.sub > 0.05 ? 1 : 0.1));
        floodChanged = true;
      }
      if (k.m.pump) {
        const tanks = b.near(k, 3.5).filter(h => h.b.m.floods && h.b.water > 0);
        for (const h of tanks) { h.b.water = Math.max(0, h.b.water - 0.4 * dt / tanks.length); floodChanged = true; }
      }
      if (k.m.turret && !this.over) {
        k.cool -= dt;
        if (k.cool <= 0) {
          let tgt = null, td = 30 * 30;
          for (const e of this.ents) if (e.shootable && !e.dead) { const d = e.pos.distanceToSquared(k.wp); if (d < td) { td = d; tgt = e; } }
          if (tgt) {
            k.cool = 0.5;
            const from = k.wp.clone(); from.y += 0.5;
            const hit = Math.random() < 0.6;
            tracer(from, hit ? tgt.pos.clone() : tgt.pos.clone().add(new THREE.Vector3(rand(-2, 2), rand(-2, 2), rand(-2, 2))));
            sfx('shot');
            if (hit) tgt.hit();
          } else k.cool = 0.2;
        }
      }
    }
    this.massT -= dt; this.tintT -= dt;
    if (floodChanged && this.tintT <= 0) { this.tintT = 0.3; for (const k of b.blocks) if (k.alive && k.m.floods && k.water > 0) this.tint(k); }
    if (this.structDirty) {
      this.structDirty = false;
      const alive = b.alive();
      const main = largestComponent(alive);
      for (const k of alive) if (!main.has(k.key)) this.destroy(k);
      this.structDirty = false;
      b.recompute();
      this.rebuild();
    } else if (floodChanged && this.massT <= 0) {
      this.massT = 0.25;
      b.recompute();
      this.inner.position.copy(b.com).negate();
    }

    // ---- sinking ----
    if (!this.over) {
      const nAlive = b.blocks.some(k => k.alive);
      if (b.freeboard < 0 || !nAlive) this.sunkT += dt; else this.sunkT = Math.max(0, this.sunkT - dt * 0.5);
      if (this.sunkT > 2.5 || !nAlive || b.pos.y < -20) this.sink();
    } else {
      this.overT += dt;
      if (this.overT > 2.5 && !this.resultsShown) { this.resultsShown = true; UI.results(); }
    }
  },

  sink() {
    if (this.over) return;
    this.over = true; this.overT = 0; this.resultsShown = false;
    sfx('sink');
    UI.banner('🫧', 'Sunk!', 'Afloat for ' + fmtTime(this.t), 2.5);
    this.newBest = this.meta && this.meta.id ? Store.recordRun(this.meta.id, Math.round(this.t * 10) / 10, this.idx) : false;
  },
};
const _tc = new THREE.Color(), _tc2 = new THREE.Color();

function fmtTime(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return m + ':' + String(s).padStart(2, '0'); }
