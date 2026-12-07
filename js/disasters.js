// disasters.js: the escalating gauntlet. Each disaster runs for `dur` seconds; after the last one the
// list repeats at a higher level. Entities (meteors, torpedoes, icebergs, tentacles) live in Sim.ents.

const _d1 = new THREE.Vector3(), _d2 = new THREE.Vector3(), _d3 = new THREE.Vector3();

// ---------- entity meshes ----------
const meteorGeo = new THREE.DodecahedronGeometry(1, 0);
const meteorMat = new THREE.MeshStandardMaterial({ color: 0x3a2a22, emissive: 0xff5a10, emissiveIntensity: 1.4, roughness: 1, flatShading: true });
const torpGeo = mergeGeometries([new THREE.CylinderGeometry(0.22, 0.22, 2.2, 10), new THREE.SphereGeometry(0.22, 10, 6).translate(0, 1.1, 0)]).rotateX(Math.PI / 2);
const torpMat = new THREE.MeshStandardMaterial({ color: 0x30363d, roughness: 0.5, metalness: 0.6 });
const iceMat = new THREE.MeshStandardMaterial({ color: 0xe8f6ff, roughness: 0.55, flatShading: true });
const tentMat = new THREE.MeshStandardMaterial({ color: 0x8e2a5a, roughness: 0.55 });
const tentGeo = new THREE.SphereGeometry(1, 10, 8);

function addMesh(m) { scene.add(m); return m; }

function spawnMeteor(lvl) {
  const tgt = Sim.randomBlockPos(_d1).add(_d2.set(rand(-3, 3), 0, rand(-3, 3)));
  const a = rand(0, Math.PI * 2), from = new THREE.Vector3(tgt.x + Math.cos(a) * 30, 60, tgt.z + Math.sin(a) * 30);
  const vel = tgt.clone().sub(from).setLength(30 + lvl * 3);
  const r = rand(0.45, 0.8) * Math.min(1.6, 0.8 + lvl * 0.25);
  const mesh = addMesh(new THREE.Mesh(meteorGeo, meteorMat));
  mesh.scale.setScalar(r); mesh.castShadow = true;
  Sim.ents.push({
    type: 'meteor', pos: from, vel, mesh, shootable: true,
    update(h) {
      this.vel.y -= G * 0.3 * h;
      this.pos.addScaledVector(this.vel, h);
      this.mesh.position.copy(this.pos); this.mesh.rotation.x += h * 4;
      if (Math.random() < h * 60) emit(this.pos.x, this.pos.y, this.pos.z, 1, { speed: 0.6, color: [0xff8a2a, 0xffc04a, 0x555555], size: r * 0.7, life: 0.7, gravity: -0.1 });
      if (Sim.hitTest(this.pos, r + 0.6)) { Sim.explode(this.pos, 2 + r, 45 * lvl, 25 * lvl * r, true); return false; }
      if (this.pos.y < waveH(this.pos.x, this.pos.z)) { splash(this.pos.x, this.pos.y, this.pos.z, 40, 1.5); sfx('splash'); return false; }
      return true;
    },
    hit() { boom(this.pos.x, this.pos.y, this.pos.z, 0.6); sfx('crack'); this.dead = true; },
    remove() { scene.remove(this.mesh); },
  });
}

function spawnTorpedo(lvl) {
  const c = Sim.body.pos, a = rand(0, Math.PI * 2);
  const from = new THREE.Vector3(c.x + Math.cos(a) * 48, -0.9, c.z + Math.sin(a) * 48);
  const mesh = addMesh(new THREE.Mesh(torpGeo, torpMat));
  const speed = 8 + lvl * 1.5;
  Sim.ents.push({
    type: 'torpedo', pos: from, vel: new THREE.Vector3(), mesh, shootable: true, life: 0,
    update(h) {
      this.life += h;
      // steer gently toward a random block for the first few seconds
      if (this.life < 3.5 || !this.aim) this.aim = Sim.randomBlockPos(new THREE.Vector3(), this.aimBlock || (this.aimBlock = Sim.randomBlock()));
      const d = _d1.subVectors(this.aim, this.pos); d.y = 0;
      const want = d.setLength(speed);
      this.vel.lerp(want, this.life < 3.5 ? 1 : 0);
      this.pos.addScaledVector(this.vel, h);
      this.pos.y = waveH(this.pos.x, this.pos.z) - 0.9;
      this.mesh.position.copy(this.pos);
      this.mesh.lookAt(_d2.copy(this.pos).add(this.vel));
      if (Math.random() < h * 25) emit(this.pos.x - this.vel.x * 0.12, this.pos.y + 0.9, this.pos.z - this.vel.z * 0.12, 1, { speed: 0.5, color: 0xeaf6ff, size: 0.25, life: 1.2, gravity: 0 });
      if (Sim.hitTest(this.pos, 1.7)) { Sim.explode(this.pos, 2.7, 80 * lvl, 45 * lvl, false); splash(this.pos.x, this.pos.y + 1, this.pos.z, 60, 2); return false; }
      return this.life < 14;
    },
    hit() { splash(this.pos.x, this.pos.y + 1, this.pos.z, 30, 1.4); boom(this.pos.x, this.pos.y + 0.8, this.pos.z, 0.5); sfx('crack'); this.dead = true; },
    remove() { scene.remove(this.mesh); },
  });
}

function spawnIceberg(lvl) {
  const c = Sim.body.pos, a = rand(0, Math.PI * 2), R = rand(5, 7) * Math.min(1.5, 0.85 + lvl * 0.15);
  const from = new THREE.Vector3(c.x + Math.cos(a) * 55, 0, c.z + Math.sin(a) * 55);
  const vel = _d1.copy(c).add(_d2.copy(Sim.body.vel).multiplyScalar(6)).sub(from).setY(0).setLength(4 + lvl);
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const s = 0.85 + Math.random() * 0.3; p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * (p.getY(i) > 0 ? 1.1 : 1.5), p.getZ(i) * s); }
  g.computeVertexNormals();
  const mesh = addMesh(new THREE.Mesh(g, iceMat));
  mesh.scale.set(R, R * 0.8, R); mesh.castShadow = true;
  Sim.ents.push({
    type: 'iceberg', pos: from, vel: vel.clone(), mesh, R, life: 0,
    update(h) {
      this.life += h;
      this.pos.addScaledVector(this.vel, h);
      this.pos.y = waveH(this.pos.x, this.pos.z) * 0.4 - R * 0.15;
      this.mesh.position.copy(this.pos); this.mesh.rotation.y += h * 0.05;
      // shove and crush any block inside the berg
      const b = Sim.body;
      for (const k of b.blocks) {
        if (!k.alive || k.wp.y > this.pos.y + R * 0.75) continue;
        const dx = k.wp.x - this.pos.x, dz = k.wp.z - this.pos.z, d = Math.hypot(dx, dz) + 1e-4, pen = R + 0.5 - d;
        if (pen <= 0) continue;
        const f = Math.min(pen * 90, 160);
        Sim.extra.push({ p: k.wp, f: new THREE.Vector3(dx / d * f, 0, dz / d * f) });
        // closing speed: a boat already being carried along by the berg stops taking crash damage
        const rel = Math.max(0, (this.vel.x - b.vel.x) * dx / d + (this.vel.z - b.vel.z) * dz / d);
        Sim.damage(k, (pen * 14 + rel * 6) * h * lvl);
        if (Math.random() < h * 6) emit(k.wp.x, k.wp.y, k.wp.z, 1, { speed: 2, color: [0xffffff, 0xcfeaff], size: 0.25, life: 0.6 });
      }
      return this.life < 30;
    },
    remove() { scene.remove(this.mesh); this.mesh.geometry.dispose(); },
  });
}

function spawnTentacle(lvl) {
  const b = Sim.body, a = rand(0, Math.PI * 2), r = Sim.radius + rand(1.5, 3.5);
  const base = new THREE.Vector3(b.pos.x + Math.cos(a) * r, -1.5, b.pos.z + Math.sin(a) * r);
  const N = 14, group = new THREE.Group(), segs = [];
  for (let i = 0; i < N; i++) {
    const m = new THREE.Mesh(tentGeo, tentMat);
    const s = lerp(0.75, 0.18, i / (N - 1)); m.scale.setScalar(s); m.castShadow = true;
    group.add(m); segs.push(m);
  }
  addMesh(group);
  Sim.ents.push({
    type: 'tentacle', base, group, segs, shootable: true, hp: 3 + Math.floor(lvl), t: 0, phase: 'rise', target: null, tip: new THREE.Vector3(), pos: new THREE.Vector3(),
    update(h) {
      this.t += h;
      this.base.y = waveH(this.base.x, this.base.z) - 1.2;
      const sway = Math.sin(this.t * 2.3 + a) * 1.5;
      let reach;
      if (this.phase === 'rise') {
        reach = Math.min(1, this.t / 1.8);
        this.tip.set(this.base.x + Math.cos(a + 1) * sway, this.base.y + 8 * reach, this.base.z + Math.sin(a + 1) * sway);
        if (this.t > 1.8) { this.target = Sim.randomBlock(true); this.phase = this.target ? 'grab' : 'sink'; this.t = 0; }
      } else if (this.phase === 'grab') {
        if (!this.target || !this.target.alive) { this.target = Sim.randomBlock(true); if (!this.target) { this.phase = 'sink'; this.t = 0; } }
        if (this.target) {
          const k = this.target;
          this.tip.lerp(k.wp, 1 - Math.exp(-h * 8));
          if (this.tip.distanceTo(k.wp) < 1.5) {
            const pull = _d1.subVectors(this.base, k.wp).setY(0).setLength(4 * lvl);
            Sim.extra.push({ p: k.wp, f: new THREE.Vector3(pull.x, -(20 + Sim.reserve * 0.085 * lvl), pull.z) });
            Sim.damage(k, 7 * lvl * h);
          }
        }
        if (this.t > 10) { this.phase = 'sink'; this.t = 0; }
      } else {
        this.tip.y -= h * 6;
        if (this.tip.y < this.base.y - 2) return false;
      }
      // draw as a chain along a curve from base, up, over to the tip
      const ctrl = _d2.set(this.base.x, Math.max(this.base.y, this.tip.y) + 4, this.base.z);
      for (let i = 0; i < this.segs.length; i++) {
        const t = i / (this.segs.length - 1), u = 1 - t;
        this.segs[i].position.set(
          u * u * this.base.x + 2 * u * t * ctrl.x + t * t * this.tip.x + Math.sin(this.t * 3 + i * 0.6) * 0.15 * t,
          u * u * this.base.y + 2 * u * t * ctrl.y + t * t * this.tip.y,
          u * u * this.base.z + 2 * u * t * ctrl.z + t * t * this.tip.z);
      }
      this.pos.copy(this.segs[this.segs.length >> 1].position);
      return true;
    },
    hit() {
      this.hp--;
      emit(this.pos.x, this.pos.y, this.pos.z, 8, { speed: 3, color: [0x5a1a3a, 0x8e2a5a], size: 0.3, life: 0.8 });
      if (this.hp <= 0) { this.phase = 'sink'; this.t = 0; this.shootable = false; }
    },
    remove() { scene.remove(this.group); },
  });
}

function strikeLightning(lvl) {
  const b = Sim.body;
  if (Math.random() < 0.25) {   // a miss into the sea
    const p = _d1.set(b.pos.x + rand(-25, 25), 0, b.pos.z + rand(-25, 25)); p.y = waveH(p.x, p.z);
    bolt(p.clone()); sfx('thunder'); splash(p.x, p.y, p.z, 15); return;
  }
  const alive = b.alive();
  if (!alive.length) return;
  // lightning prefers tall things: take the highest of a few random blocks
  let target = null;
  for (let i = 0; i < 8; i++) { const k = alive[Math.random() * alive.length | 0]; if (!target || k.wp.y > target.wp.y) target = k; }
  const rod = alive.filter(k => k.m.rod).sort((p, q) => p.wp.distanceToSquared(target.wp) - q.wp.distanceToSquared(target.wp))[0];
  if (rod && Math.hypot(rod.wp.x - target.wp.x, rod.wp.z - target.wp.z) < 9) {
    bolt(rod.wp.clone().add(_d2.set(0, 0.5, 0))); sfx('thunder');
    emit(rod.wp.x, rod.wp.y + 0.5, rod.wp.z, 18, { speed: 5, color: [0xffffff, 0xaad4ff, 0xfff6a0], size: 0.18, life: 0.5 });
    return;
  }
  bolt(target.wp.clone().add(_d2.set(0, 0.5, 0))); sfx('thunder');
  Sim.damage(target, 50 * lvl);
  if (target.m.burns) target.fire = 1;
  const lp = b.toLocal(target.wp, _d3);
  for (const { b: k } of b.near(lp, 1.5)) { if (k !== target) { Sim.damage(k, 14 * lvl); if (k.m.burns && Math.random() < 0.35) k.fire = 1; } }
  emit(target.wp.x, target.wp.y + 0.5, target.wp.z, 20, { speed: 6, color: [0xffffff, 0xfff6a0, 0xffa040], size: 0.2, life: 0.5 });
}

function rogue(a, w, v, slot, dirAngle) {
  const r = WATER.rogues[slot], c = Sim.body.pos;
  const ang = dirAngle ?? rand(0, Math.PI * 2);
  r.dx = Math.cos(ang); r.dz = Math.sin(ang);
  r.s = c.x * r.dx + c.z * r.dz - 70; r.end = r.s + 140;
  r.a = a; r.w = w; r.v = v;
}

// ---------- the gauntlet ----------
const DISASTERS = [
  { name: 'Choppy seas', icon: '🌊', dur: 20, desc: 'The swell builds.',
    start(l) { this.amp = 0.5 + 0.2 * l; },
    update(dt, l) { WATER.ampT = Math.max(WATER.ampT, this.amp); } },
  { name: 'Squall', icon: '🌧️', dur: 24, desc: 'Wind and rain. Sails catch it hard.',
    start(l) { this.a = rand(0, 6.28); ENV.stormT = 0.65; ENV.rainT = 1; },
    update(dt, l) { this.a += dt * 0.12; ENV.windT.set(Math.cos(this.a), 0, Math.sin(this.a)).multiplyScalar(9 + 5 * l); WATER.ampT = Math.max(WATER.ampT, 0.75 + 0.2 * l); },
    end() { ENV.windT.set(0, 0, 0); ENV.rainT = 0; } },
  { name: 'Rogue waves', icon: '🌊', dur: 24, desc: 'Walls of water out of nowhere.',
    start(l) { this.t = 1; this.slot = 0; },
    update(dt, l) { this.t -= dt; if (this.t <= 0) { this.t = 7; rogue(2 + 0.7 * l, 5, 10 + l, this.slot); this.slot ^= 1; sfx('splash'); } } },
  { name: 'Lightning storm', icon: '⚡', dur: 24, desc: 'Strikes the tallest point. Wood catches fire.',
    start(l) { this.t = 1.5; ENV.stormT = 1; ENV.rainT = 0.7; },
    update(dt, l) { this.t -= dt; WATER.ampT = Math.max(WATER.ampT, 0.6); if (this.t <= 0) { this.t = rand(1.2, 2.6) / l; strikeLightning(l); } },
    end() { ENV.rainT = 0; } },
  { name: 'Meteor shower', icon: '☄️', dur: 22, desc: 'Rocks from the sky.',
    start(l) { this.t = 1; ENV.stormT = 0.35; },
    update(dt, l) { this.t -= dt; if (this.t <= 0) { this.t = rand(0.6, 1.3) / l; spawnMeteor(l); } } },
  { name: 'Iceberg', icon: '🧊', dur: 26, desc: 'Something big is drifting your way.',
    start(l) { spawnIceberg(l); this.second = l >= 1.6; this.t = 9; },
    update(dt, l) { this.t -= dt; if (this.second && this.t <= 0) { this.second = false; spawnIceberg(l); } } },
  { name: 'Kraken', icon: '🦑', dur: 28, desc: 'Tentacles grab blocks and drag the boat down.',
    start(l) { this.t = 0.5; this.n = 0; this.max = 3 + Math.floor(l * 1.5); },
    update(dt, l) { this.t -= dt; const live = Sim.ents.filter(e => e.type === 'tentacle').length;
      if (this.t <= 0 && live < this.max) { this.t = rand(1, 2.5); spawnTentacle(l); } } },
  { name: 'Torpedoes', icon: '💥', dur: 24, desc: 'Incoming from every side.',
    start(l) { this.t = 1.5; },
    update(dt, l) { this.t -= dt; if (this.t <= 0) { this.t = rand(1.6, 3) / l; spawnTorpedo(l); } } },
  { name: 'Whirlpool', icon: '🌀', dur: 26, desc: 'The sea opens up and spins.',
    start(l) { const a = rand(0, 6.28), c = Sim.body.pos; Object.assign(WATER.whirl, { x: c.x + Math.cos(a) * 5, z: c.z + Math.sin(a) * 5, r: 13 }); this.a = 2.6 * l; this.spin = 4 + 2 * l; },
    update(dt, l) { const w = WATER.whirl, k = 1 - Math.exp(-dt * 0.4); w.a = lerp(w.a, this.a, k); w.spin = lerp(w.spin, this.spin, k); } },
  { name: 'Tsunami', icon: '🌋', dur: 26, desc: 'One enormous wave.',
    start(l) { this.t = 3; this.done = false; },
    update(dt, l) { this.t -= dt; WATER.ampT = Math.max(WATER.ampT, 0.7);
      if (!this.done && this.t <= 0) { this.done = true; rogue(5 + 1.5 * l, 9, 12, 0); sfx('horn'); } } },
];
