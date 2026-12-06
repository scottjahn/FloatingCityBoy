// fx.js: particles (splashes, sparks, smoke), floating debris, flames and sound.

// ---------- voxel particles ----------
const PART_N = LOW ? 500 : 1100;
const partMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ fog: true }), PART_N);
partMesh.frustumCulled = false; partMesh.count = 0;
partMesh.setColorAt(0, new THREE.Color());
scene.add(partMesh);
const parts = [];
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color(), _e = new THREE.Euler();

function emit(x, y, z, n, o = {}) {
  for (let i = 0; i < n && parts.length < PART_N; i++) {
    const sp = o.speed ?? 6;
    parts.push({
      x, y, z,
      vx: rand(-1, 1) * sp * (o.spreadXZ ?? 1) + (o.vx || 0), vy: rand(o.upMin ?? 0.2, 1) * sp * (o.up ?? 1) + (o.vy || 0), vz: rand(-1, 1) * sp * (o.spreadXZ ?? 1) + (o.vz || 0),
      life: 0, max: rand(0.6, 1) * (o.life ?? 1.2), size: rand(0.6, 1.2) * (o.size ?? 0.3),
      g: o.gravity ?? 1, drag: o.drag ?? 0.5, color: new THREE.Color(Array.isArray(o.color) ? o.color[Math.random() * o.color.length | 0] : (o.color ?? 0xffffff)),
      grow: o.grow ?? 0, rot: rand(0, 6),
    });
  }
}
const splash = (x, y, z, n = 30, size = 1) => emit(x, y, z, n, { speed: 4 * size, up: 1.8, upMin: 0.5, color: [0xffffff, 0xdff2ff, 0xbfe3f5], size: 0.28 * size, life: 1.1 });
const boom = (x, y, z, size = 1) => {
  emit(x, y, z, 26 * size, { speed: 8 * size, color: [0xffe08a, 0xffa53a, 0xff5a1f], size: 0.45 * size, life: 0.6, gravity: 0.3 });
  emit(x, y, z, 14 * size, { speed: 3 * size, color: [0x444444, 0x666666, 0x333333], size: 0.7 * size, life: 1.8, gravity: -0.15, grow: 1.2 });
};

function updateParticles(dt) {
  let n = 0;
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life += dt;
    if (p.life >= p.max) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
    p.vy -= G * p.g * dt;
    const k = Math.exp(-p.drag * dt);
    p.vx *= k; p.vy *= k; p.vz *= k;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.rot += dt * 3;
  }
  for (const p of parts) {
    const t = p.life / p.max, s = p.size * (1 + p.grow * t) * (1 - t * t);
    _m4.compose(_s.set(p.x, p.y, p.z), _q.setFromEuler(_e.set(p.rot, p.rot * 0.7, 0)), new THREE.Vector3(s, s, s));
    partMesh.setMatrixAt(n, _m4);
    partMesh.setColorAt(n, p.color);
    n++;
  }
  partMesh.count = n;
  partMesh.instanceMatrix.needsUpdate = true;
  if (partMesh.instanceColor) partMesh.instanceColor.needsUpdate = true;
}
function clearParticles() { parts.length = 0; partMesh.count = 0; }

// ---------- debris: blocks knocked off the boat ----------
const DEBRIS_N = 260;
const debrisMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.8 }), DEBRIS_N);
debrisMesh.frustumCulled = false; debrisMesh.count = 0; debrisMesh.castShadow = true;
debrisMesh.setColorAt(0, new THREE.Color());
scene.add(debrisMesh);
const debris = [];
function addDebris(pos, vel, mat, color) {
  if (debris.length >= DEBRIS_N) debris.shift();
  const m = MAT[mat];
  debris.push({ p: pos.clone(), v: vel.clone().add(new THREE.Vector3(rand(-2, 2), rand(1, 4), rand(-2, 2))),
    q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6))),
    w: new THREE.Vector3(rand(-3, 3), rand(-3, 3), rand(-3, 3)), d: m.density, vol: m.vol, color: new THREE.Color(color ?? m.color), age: 0 });
}
const _dq = new THREE.Quaternion(), _cur = new THREE.Vector3();
function updateDebris(dt) {
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i];
    d.age += dt;
    const h = waveH(d.p.x, d.p.z), f = clamp((h - (d.p.y - 0.45)) / 0.9, 0, 1);
    // buoyancy only counts the solid share of the cell (sails and rods are mostly air)
    const lift = f * G * Math.min(1, d.vol) / Math.max(d.d * d.vol, 0.05);
    d.v.y += (lift - G) * dt;
    waterCurrent(d.p.x, d.p.z, _cur);
    const k = 1 - Math.exp(-dt * (0.2 + f * 2.5));
    d.v.x += (_cur.x - d.v.x) * k; d.v.z += (_cur.z - d.v.z) * k; d.v.y -= d.v.y * k;
    d.p.addScaledVector(d.v, dt);
    d.w.multiplyScalar(Math.exp(-dt * (0.2 + f * 1.5)));
    _dq.setFromEuler(_e.set(d.w.x * dt, d.w.y * dt, d.w.z * dt));
    d.q.premultiply(_dq);
    if (d.p.y < -25 || d.age > 70) { debris.splice(i, 1); }
  }
  debris.forEach((d, i) => {
    debrisMesh.setMatrixAt(i, _m4.compose(d.p, d.q, _s.set(1, 1, 1)));
    debrisMesh.setColorAt(i, d.color);
  });
  debrisMesh.count = debris.length;
  debrisMesh.instanceMatrix.needsUpdate = true;
  if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;
}
function clearDebris() { debris.length = 0; debrisMesh.count = 0; }

// ---------- flames on burning blocks ----------
const FLAME_N = 120;
const flameMesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }), FLAME_N);
flameMesh.frustumCulled = false; flameMesh.count = 0;
flameMesh.setColorAt(0, new THREE.Color());
scene.add(flameMesh);
function drawFlames(points) {
  const t = performance.now() * 0.001;
  let n = 0;
  for (const p of points) {
    for (let j = 0; j < 2 && n < FLAME_N; j++, n++) {
      const ph = p.x * 3.1 + p.z * 1.7 + j * 2.3, s = (0.5 + 0.25 * Math.sin(t * 13 + ph)) * p.s * (j ? 0.6 : 1);
      _m4.compose(_s.set(p.x + Math.sin(t * 7 + ph) * 0.1, p.y + 0.55 + j * 0.45 + Math.sin(t * 9 + ph) * 0.08, p.z),
        _q.setFromEuler(_e.set(0, t * 3 + ph, 0)), new THREE.Vector3(s, s * 1.6, s));
      flameMesh.setMatrixAt(n, _m4);
      flameMesh.setColorAt(n, _c.setHSL(0.05 + 0.06 * j + 0.02 * Math.sin(t * 20 + ph), 1, 0.55));
    }
  }
  flameMesh.count = n;
  flameMesh.instanceMatrix.needsUpdate = true;
  if (flameMesh.instanceColor) flameMesh.instanceColor.needsUpdate = true;
}

// ---------- lightning bolt ----------
const boltMat = new THREE.LineBasicMaterial({ color: 0xeef4ff, transparent: true, fog: false });
const bolts = [];
function bolt(to) {
  const pts = [], top = to.clone().add(new THREE.Vector3(rand(-15, 15), 70, rand(-15, 15)));
  for (let i = 0; i <= 14; i++) {
    const t = i / 14, p = top.clone().lerp(to, t);
    if (i > 0 && i < 14) p.add(new THREE.Vector3(rand(-1.6, 1.6), rand(-0.5, 0.5), rand(-1.6, 1.6)));
    pts.push(p);
  }
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), boltMat.clone());
  scene.add(l);
  bolts.push({ l, t: 0 });
  ENV.flash = 1;
}
function updateBolts(dt) {
  for (let i = bolts.length - 1; i >= 0; i--) {
    const b = bolts[i]; b.t += dt;
    b.l.material.opacity = Math.max(0, 1 - b.t / 0.35) * (Math.sin(b.t * 80) > -0.3 ? 1 : 0.2);
    if (b.t > 0.35) { scene.remove(b.l); b.l.geometry.dispose(); bolts.splice(i, 1); }
  }
}

// ---------- tracers (turret shots) ----------
const tracers = [];
const tracerMat = new THREE.LineBasicMaterial({ color: 0xfff27a, transparent: true });
function tracer(a, b) {
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), tracerMat.clone());
  scene.add(l); tracers.push({ l, t: 0 });
}
function updateTracers(dt) {
  for (let i = tracers.length - 1; i >= 0; i--) {
    const t = tracers[i]; t.t += dt;
    t.l.material.opacity = 1 - t.t / 0.15;
    if (t.t > 0.15) { scene.remove(t.l); t.l.geometry.dispose(); tracers.splice(i, 1); }
  }
}

// ---------- sound (tiny WebAudio synth, no files) ----------
let actx = null, muted = Store.prefs().muted === true, noiseBuf = null;
function audio() {
  if (muted) return null;
  if (!actx) {
    try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
    noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (actx.state === 'suspended') actx.resume();
  return actx;
}
function noise(dur, freq, vol, q = 1) {
  const a = audio(); if (!a) return;
  const s = a.createBufferSource(); s.buffer = noiseBuf;
  const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq; f.Q.value = q;
  const g = a.createGain(); g.gain.setValueAtTime(vol, a.currentTime); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
  s.connect(f); f.connect(g); g.connect(a.destination); s.start(); s.stop(a.currentTime + dur);
}
function tone(f0, f1, dur, vol, type = 'sine') {
  const a = audio(); if (!a) return;
  const o = a.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, a.currentTime); o.frequency.exponentialRampToValueAtTime(f1, a.currentTime + dur);
  const g = a.createGain(); g.gain.setValueAtTime(vol, a.currentTime); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
  o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + dur);
}
function sfx(name) {
  switch (name) {
    case 'place': tone(520, 380, 0.07, 0.08, 'triangle'); break;
    case 'boom': noise(0.9, 500, 0.6); tone(90, 30, 0.6, 0.35); break;
    case 'thunder': noise(1.8, 300, 0.7, 0.5); break;
    case 'splash': noise(0.5, 1800, 0.18); break;
    case 'crack': noise(0.25, 2500, 0.25); break;
    case 'shot': noise(0.08, 3000, 0.12); break;
    case 'horn': tone(150, 140, 0.9, 0.18, 'sawtooth'); break;
    case 'sink': tone(300, 60, 1.6, 0.2, 'triangle'); break;
  }
}
function setMuted(m) { muted = m; const p = Store.prefs(); p.muted = m; Store.setPrefs(p); }
