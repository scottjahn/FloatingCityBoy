// physics.js: the boat as one rigid body made of blocks. Each block feels buoyancy, drag and wind
// at its own position, so shape, weight distribution and damage all change how the boat floats.

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _cw = new THREE.Vector3();

class Body {
  constructor(cells) {
    // cells: [{x,y,z,mat}]
    this.blocks = cells.map(c => {
      const m = MAT[c.mat];
      return { x: c.x, y: c.y, z: c.z, mat: c.mat, m, hp: m.hp, max: m.hp, water: 0, fire: 0, alive: true, key: key(c.x, c.y, c.z),
        wp: new THREE.Vector3(), sub: 0, cool: rand(0, 0.5) };
    });
    this.map = new Map(this.blocks.map(b => [b.key, b]));
    this.pos = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.vel = new THREE.Vector3();
    this.ang = new THREE.Vector3();
    this.com = new THREE.Vector3();
    this.mass = 1;
    this.invI = new THREE.Matrix3();
    this.R = new Float32Array(9);
    this.freeboard = 1;
    this.totalMax = this.blocks.reduce((s, b) => s + b.max, 0);
    this.recompute(true);
  }

  alive() { return this.blocks.filter(b => b.alive); }

  blockMass(b) { return b.m.density * b.m.vol + (b.m.floods ? b.water * 0.9 * b.m.vol : 0); }

  // mass, centre of mass and inverse inertia tensor; keeps blocks where they are in the world
  recompute(first) {
    let m = 0, cx = 0, cy = 0, cz = 0;
    for (const b of this.blocks) if (b.alive) { const bm = this.blockMass(b); m += bm; cx += b.x * bm; cy += b.y * bm; cz += b.z * bm; }
    if (m <= 0) return;
    const nc = _v1.set(cx / m, cy / m, cz / m);
    if (!first) {
      // shift pos so the boat doesn't jump: pos += R * (newCom - oldCom)
      _v2.copy(nc).sub(this.com).applyQuaternion(this.q);
      this.pos.add(_v2);
    }
    this.com.copy(nc);
    this.mass = m;
    let xx = 0, yy = 0, zz = 0, xy = 0, xz = 0, yz = 0;
    for (const b of this.blocks) if (b.alive) {
      const bm = this.blockMass(b), rx = b.x - nc.x, ry = b.y - nc.y, rz = b.z - nc.z;
      xx += bm * (ry * ry + rz * rz + 1 / 6); yy += bm * (rx * rx + rz * rz + 1 / 6); zz += bm * (rx * rx + ry * ry + 1 / 6);
      xy -= bm * rx * ry; xz -= bm * rx * rz; yz -= bm * ry * rz;
    }
    const I = new THREE.Matrix3().set(xx, xy, xz, xy, yy, yz, xz, yz, zz);
    this.invI.copy(I).invert();
  }

  updateR() {
    const { x, y, z, w } = this.q, R = this.R;
    R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y - w * z); R[2] = 2 * (x * z + w * y);
    R[3] = 2 * (x * y + w * z); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z - w * x);
    R[6] = 2 * (x * z - w * y); R[7] = 2 * (y * z + w * x); R[8] = 1 - 2 * (x * x + y * y);
  }

  // world position of a block (by local cell coords)
  toWorld(lx, ly, lz, out) {
    const R = this.R, rx = lx - this.com.x, ry = ly - this.com.y, rz = lz - this.com.z;
    return out.set(this.pos.x + R[0] * rx + R[1] * ry + R[2] * rz, this.pos.y + R[3] * rx + R[4] * ry + R[5] * rz, this.pos.z + R[6] * rx + R[7] * ry + R[8] * rz);
  }
  // world point -> local cell coords
  toLocal(p, out) {
    const R = this.R, dx = p.x - this.pos.x, dy = p.y - this.pos.y, dz = p.z - this.pos.z;
    return out.set(R[0] * dx + R[3] * dy + R[6] * dz + this.com.x, R[1] * dx + R[4] * dy + R[7] * dz + this.com.y, R[2] * dx + R[5] * dy + R[8] * dz + this.com.z);
  }

  // world-space inverse inertia applied to a vector: R * invI * R^T * v
  applyInvI(v, out) {
    const R = this.R;
    const a = R[0] * v.x + R[3] * v.y + R[6] * v.z, b = R[1] * v.x + R[4] * v.y + R[7] * v.z, c = R[2] * v.x + R[5] * v.y + R[8] * v.z;
    const e = this.invI.elements; // column-major
    const ia = e[0] * a + e[3] * b + e[6] * c, ib = e[1] * a + e[4] * b + e[7] * c, ic = e[2] * a + e[5] * b + e[8] * c;
    return out.set(R[0] * ia + R[1] * ib + R[2] * ic, R[3] * ia + R[4] * ib + R[5] * ic, R[6] * ia + R[7] * ib + R[8] * ic);
  }

  impulse(J, at) {
    this.vel.addScaledVector(J, 1 / this.mass);
    _v3.subVectors(at, this.pos).cross(J);
    this.applyInvI(_v3, _v2);
    this.ang.add(_v2);
  }

  // extra forces from disasters for this step: [{p: world point, f: force}]
  step(dt, extra) {
    this.updateR();
    const R = this.R, F = _v1.set(0, -this.mass * G, 0), T = new THREE.Vector3();
    const e = 0.5 * (Math.abs(R[3]) + Math.abs(R[4]) + Math.abs(R[5]));   // half the vertical extent of a tilted cube
    const wind = ENV.wind;
    let fb = -1e9;
    for (const b of this.blocks) {
      if (!b.alive) continue;
      const p = this.toWorld(b.x, b.y, b.z, b.wp);
      const h = waveH(p.x, p.z);
      const f = clamp((h - (p.y - e)) / (2 * e), 0, 1);
      b.sub = f;
      fb = Math.max(fb, p.y + e - h);
      const rx = p.x - this.pos.x, ry = p.y - this.pos.y, rz = p.z - this.pos.z;
      // velocity of this point relative to the water
      const vx = this.vel.x + this.ang.y * rz - this.ang.z * ry;
      const vy = this.vel.y + this.ang.z * rx - this.ang.x * rz;
      const vz = this.vel.z + this.ang.x * ry - this.ang.y * rx;
      waterCurrent(p.x, p.z, _cw);
      const vol = b.m.vol, cd = f * (0.6 + vol * 0.9);
      let fx = -(vx - _cw.x) * cd, fy = G * vol * f - vy * cd * 1.6, fz = -(vz - _cw.z) * cd;
      if (f < 1) {
        const a = (1 - f) * 0.045 * (b.m.wind || 0.35);
        fx += (wind.x - vx) * a * Math.abs(wind.x - vx) * 0.3; fz += (wind.z - vz) * a * Math.abs(wind.z - vz) * 0.3;
      }
      F.x += fx; F.y += fy; F.z += fz;
      T.x += ry * fz - rz * fy; T.y += rz * fx - rx * fz; T.z += rx * fy - ry * fx;
    }
    this.freeboard = fb;
    if (extra) for (const { p, f } of extra) {
      F.add(f);
      const rx = p.x - this.pos.x, ry = p.y - this.pos.y, rz = p.z - this.pos.z;
      T.x += ry * f.z - rz * f.y; T.y += rz * f.x - rx * f.z; T.z += rx * f.y - ry * f.x;
    }
    this.vel.addScaledVector(F, dt / this.mass);
    this.applyInvI(T, _v2);
    this.ang.addScaledVector(_v2, dt);
    this.ang.multiplyScalar(Math.exp(-dt * 0.35));
    // keep things sane if something goes very wrong
    if (this.ang.lengthSq() > 400) this.ang.setLength(20);
    if (this.vel.lengthSq() > 2500) this.vel.setLength(50);
    this.pos.addScaledVector(this.vel, dt);
    const w = this.ang, q = this.q;
    const qx = q.x, qy = q.y, qz = q.z, qw = q.w, h = dt * 0.5;
    q.x += h * (w.x * qw + w.y * qz - w.z * qy);
    q.y += h * (w.y * qw + w.z * qx - w.x * qz);
    q.z += h * (w.z * qw + w.x * qy - w.y * qx);
    q.w += h * (-w.x * qx - w.y * qy - w.z * qz);
    q.normalize();
  }

  // blocks whose cell lies within r of a local point
  near(lp, r) {
    const out = [], r2 = r * r;
    for (let x = Math.floor(lp.x - r); x <= Math.ceil(lp.x + r); x++)
      for (let y = Math.floor(lp.y - r); y <= Math.ceil(lp.y + r); y++)
        for (let z = Math.floor(lp.z - r); z <= Math.ceil(lp.z + r); z++) {
          const b = this.map.get(key(x, y, z));
          if (b && b.alive) { const d2 = (x - lp.x) ** 2 + (y - lp.y) ** 2 + (z - lp.z) ** 2; if (d2 <= r2) out.push({ b, d: Math.sqrt(d2) }); }
        }
    return out;
  }
}
