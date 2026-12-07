// blocks.js: building materials, their meshes, boat statistics and starter designs.

// density is relative to water (1 = neutral). vol is the share of the cell that displaces water.
const MATS = [
  { id: 'wood', name: 'Wood', color: 0xa8743f, density: 0.55, vol: 1, hp: 35, cost: 5, burns: true, rough: 0.85,
    desc: 'Cheap and floaty, but it burns.' },
  { id: 'balsa', name: 'Balsa', color: 0xead7a2, density: 0.18, vol: 1, hp: 14, cost: 8, burns: true, rough: 0.9,
    desc: 'Barely weighs a thing. Fragile.' },
  { id: 'foam', name: 'Foam', color: 0xf3f1e8, density: 0.07, vol: 1, hp: 7, cost: 6, burns: true, rough: 1,
    desc: 'The most buoyant block. Crumbles at a touch.' },
  { id: 'tank', name: 'Air tank', color: 0x3b72b0, density: 0.16, vol: 1, hp: 50, cost: 12, floods: true, rough: 0.5, metal: 0.15,
    desc: 'Sealed steel chamber. Very buoyant, but floods once holed.' },
  { id: 'steel', name: 'Steel', color: 0x8d969f, density: 2.6, vol: 1, hp: 150, cost: 20, rough: 0.45, metal: 0.25,
    desc: 'Armour plate. Tough and heavy.' },
  { id: 'concrete', name: 'Concrete', color: 0xb3aea5, density: 2.3, vol: 1, hp: 75, cost: 4, rough: 1,
    desc: 'Cheap, heavy, decent armour.' },
  { id: 'lead', name: 'Lead ballast', color: 0x4b4f58, density: 6, vol: 1, hp: 200, cost: 25, rough: 0.55, metal: 0.2,
    desc: 'Very heavy. Put it low to keep the boat upright.' },
  { id: 'rubber', name: 'Rubber', color: 0x26282b, density: 0.95, vol: 1, hp: 90, cost: 10, absorb: true, rough: 0.95,
    desc: 'Bumper. Soaks up part of every hit on its neighbours.' },
  { id: 'sail', name: 'Sail', color: 0xf2ebd9, density: 0.3, vol: 0.2, hp: 12, cost: 8, burns: true, wind: 4, rough: 1,
    desc: 'Catches the wind. Pretty, but storms push it hard.' },
  { id: 'pump', name: 'Bilge pump', color: 0xe0b52a, density: 1.2, vol: 0.8, hp: 55, cost: 45, pump: true, rough: 0.5, metal: 0.3,
    desc: 'Pumps water out of flooded air tanks within 3 blocks.' },
  { id: 'rod', name: 'Lightning rod', color: 0xc8823a, density: 3, vol: 0.15, hp: 100, cost: 30, rod: true, rough: 0.35, metal: 0.4,
    desc: 'Draws lightning within 9 blocks and grounds it safely.' },
  { id: 'turret', name: 'Flak turret', color: 0x5d6b4f, density: 2.2, vol: 0.7, hp: 90, cost: 60, turret: true, rough: 0.6, metal: 0.4,
    desc: 'Shoots down meteors and torpedoes, and fights off tentacles.' },
];
const MAT = Object.fromEntries(MATS.map(m => [m.id, m]));

const GRID = { x0: -8, x1: 8, y0: 0, y1: 11, z0: -15, z1: 15 };   // build volume (block centres)
const MAX_BLOCKS = 1600;
const BUDGET = 12000;
const key = (x, y, z) => x + ',' + y + ',' + z;
const unkey = k => k.split(',').map(Number);

// ---------- block look: a bevelled-tile texture tinted per material ----------
const tileTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 260; i++) { const v = 225 + Math.random() * 30 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(Math.random() * 64, Math.random() * 64, 2, 2); }
  g.strokeStyle = 'rgba(0,0,0,0.38)'; g.lineWidth = 4; g.strokeRect(2, 2, 60, 60);
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 2; g.strokeRect(6, 6, 52, 52);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
})();
const woodTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.drawImage(tileTex.image, 0, 0);
  g.globalAlpha = 0.18; g.strokeStyle = '#000';
  for (let y = 8; y < 60; y += 7 + Math.random() * 4) { g.beginPath(); g.moveTo(4, y); g.bezierCurveTo(20, y + 3, 40, y - 3, 60, y + 1); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();

function matGeometry(m) {
  const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const cyl = (r, h, x = 0, y = 0, z = 0, seg = 10) => new THREE.CylinderGeometry(r, r, h, seg).translate(x, y, z);
  switch (m.id) {
    case 'sail': return mergeGeometries([cyl(0.08, 1, 0, 0, 0), box(0.05, 0.86, 0.8, 0, 0.02, 0.42)]);
    case 'rod': return mergeGeometries([box(0.5, 0.18, 0.5, 0, -0.41, 0), cyl(0.05, 0.9, 0, 0.05, 0), new THREE.SphereGeometry(0.1, 8, 6).translate(0, 0.5, 0)]);
    case 'pump': return mergeGeometries([box(0.86, 0.7, 0.86, 0, -0.15, 0), cyl(0.12, 0.6, 0.22, 0.25, 0.22), cyl(0.2, 0.15, -0.2, 0.25, -0.2, 12)]);
    case 'turret': return mergeGeometries([cyl(0.45, 0.5, 0, -0.25, 0, 14), new THREE.SphereGeometry(0.36, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), box(0.12, 0.12, 0.8, 0.12, 0.2, 0.35), box(0.12, 0.12, 0.8, -0.12, 0.2, 0.35)]);
    default: return box(0.98, 0.98, 0.98);
  }
}
const GEOM = {}, MAT3 = {};
for (const m of MATS) {
  GEOM[m.id] = matGeometry(m);
  MAT3[m.id] = new THREE.MeshStandardMaterial({
    map: m.burns && m.id !== 'sail' ? woodTex : tileTex,
    roughness: m.rough ?? 0.8, metalness: m.metal ?? 0,
    side: m.id === 'sail' ? THREE.DoubleSide : THREE.FrontSide,
  });
}

// One InstancedMesh per material. set() takes [{x,y,z,mat,color?}] and redraws all of them.
class BoatMesh {
  constructor(cap = MAX_BLOCKS) {
    this.group = new THREE.Group();
    this.meshes = {};
    const c = new THREE.Color();
    for (const m of MATS) {
      const im = new THREE.InstancedMesh(GEOM[m.id], MAT3[m.id], cap);
      im.count = 0; im.frustumCulled = false;
      im.castShadow = true; im.receiveShadow = true;
      im.setColorAt(0, c.set(m.color));
      im.userData.cells = [];
      this.group.add(im);
      this.meshes[m.id] = im;
    }
  }
  set(list) {
    const mtx = new THREE.Matrix4(), col = new THREE.Color();
    for (const id in this.meshes) { this.meshes[id].count = 0; this.meshes[id].userData.cells.length = 0; }
    for (const b of list) {
      const im = this.meshes[b.mat], i = im.count++;
      im.setMatrixAt(i, mtx.makeTranslation(b.x, b.y, b.z));
      im.setColorAt(i, b.color || col.set(MAT[b.mat].color).offsetHSL(0, 0, ((b.x * 7 + b.y * 13 + b.z * 5) % 5) * 0.008));
      im.userData.cells[i] = b;
      b._im = im; b._i = i;
    }
    for (const id in this.meshes) {
      const im = this.meshes[id];
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
    }
  }
}

// ---------- statistics shown in the builder ----------
function boatStats(cells) {
  // cells: [{x,y,z,mat}]
  const s = { count: cells.length, mass: 0, vol: 0, cost: 0, com: new THREE.Vector3(), waterline: 0, sinks: false, gm: 0, label: '', loose: 0, freeboard: 0 };
  if (!cells.length) { s.label = 'Empty'; return s; }
  let maxY = -1;
  for (const c of cells) {
    const m = MAT[c.mat], mm = m.density * m.vol;
    s.mass += mm; s.vol += m.vol; s.cost += m.cost;
    s.com.x += c.x * mm; s.com.y += c.y * mm; s.com.z += c.z * mm;
    maxY = Math.max(maxY, c.y);
  }
  s.com.divideScalar(s.mass);
  // displaced volume when the water stands at local height h (block centres at integer y, each 1 tall)
  const disp = h => { let v = 0; for (const c of cells) v += MAT[c.mat].vol * clamp(h - (c.y - 0.5), 0, 1); return v; };
  if (s.vol < s.mass) { s.sinks = true; s.waterline = maxY + 0.5; }
  else {
    let lo = -0.5, hi = maxY + 0.5;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (disp(mid) < s.mass) lo = mid; else hi = mid; }
    s.waterline = (lo + hi) / 2;
  }
  s.freeboard = maxY + 0.5 - s.waterline;
  // metacentric height for rolling (the weak axis): GM = KB + BM - KG
  let bv = 0, by = 0, bx = 0, I = 0, n = 0;
  for (const c of cells) {
    const f = MAT[c.mat].vol * clamp(s.waterline - (c.y - 0.5), 0, 1);
    if (f > 0) { bv += f; by += f * ((c.y - 0.5) + Math.min(1, s.waterline - (c.y - 0.5)) / 2); bx += f * c.x; }
  }
  if (bv > 0) {
    by /= bv; bx /= bv;
    for (const c of cells) if (Math.abs(c.y - s.waterline) < 0.5 + 1e-6) { I += MAT[c.mat].vol * ((c.x - bx) ** 2 + 1 / 12); n++; }
    s.gm = by + I / bv - s.com.y;
  }
  s.label = s.sinks ? 'Sinks!' : s.gm > 0.4 ? 'Stable' : s.gm > 0.05 ? 'Wobbly' : 'Will capsize';
  s.loose = cells.length - largestComponent(cells).size;
  return s;
}

// Keys of the biggest face-connected group of cells.
function largestComponent(cells) {
  const set = new Set(cells.map(c => key(c.x, c.y, c.z)));
  const seen = new Set();
  let best = new Set();
  for (const k of set) {
    if (seen.has(k)) continue;
    const comp = new Set([k]), stack = [k]; seen.add(k);
    while (stack.length) {
      const [x, y, z] = unkey(stack.pop());
      for (const [dx, dy, dz] of NB6) {
        const n = key(x + dx, y + dy, z + dz);
        if (set.has(n) && !seen.has(n)) { seen.add(n); comp.add(n); stack.push(n); }
      }
    }
    if (comp.size > best.size) best = comp;
  }
  return best;
}
const NB6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

// ---------- starter designs ----------
function presetBlocks(name) {
  const out = [];
  const put = (x, y, z, mat) => out.push([x, y, z, mat]);
  const fill = (x0, x1, y0, y1, z0, z1, mat) => { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) put(x, y, z, mat); };
  if (name === 'Raft') {
    fill(-2, 2, 0, 0, -4, 4, 'wood');
    for (let y = 1; y <= 4; y++) put(0, y, 0, 'sail');
  } else if (name === 'Tugboat') {
    for (let z = -6; z <= 7; z++) {
      const hw = z >= 7 ? 1 : z >= 6 ? 2 : 3;
      for (let x = -hw; x <= hw; x++) {
        const edge = Math.abs(x) === hw || z === -6 || z === 7;
        put(x, 0, z, x === 0 && Math.abs(z) <= 2 ? 'lead' : 'tank');
        put(x, 1, z, 'tank');
        put(x, 2, z, x === 0 && z === 2 ? 'pump' : edge ? 'rubber' : 'wood');
      }
    }
    fill(-1, 1, 3, 3, -4, -1, 'steel');
    fill(-1, 1, 4, 4, -4, -1, 'wood');
    put(0, 5, -4, 'rod');
    put(0, 3, 4, 'turret');
  } else if (name === 'Iron Turtle') {
    for (let z = -6; z <= 6; z++) for (let x = -3; x <= 3; x++) {
      const edge = Math.abs(x) === 3 || Math.abs(z) === 6;
      put(x, 0, z, x === 0 && Math.abs(z) <= 2 ? 'lead' : 'tank');
      put(x, 1, z, Math.abs(x) === 3 ? 'steel' : edge ? 'rubber' : (x === 0 && Math.abs(z) === 3) ? 'pump' : 'tank');
      if (Math.abs(x) <= 2 && Math.abs(z) <= 5) put(x, 2, z, Math.abs(x) === 2 || Math.abs(z) === 5 ? 'rubber' : 'tank');
    }
    put(0, 3, -2, 'turret'); put(0, 3, 2, 'turret');
    put(-2, 3, -5, 'rod'); put(2, 3, 5, 'rod');
  } else if (name === 'Icebreaker') {
    // Small and light, so an iceberg shoves it aside instead of grinding through it. A steel skirt
    // and rubber walls take the scraping; the air tanks stay inside where the ice can't reach them.
    for (let y = 0; y <= 3; y++) for (let z = -5; z <= 5; z++) for (let x = -3; x <= 3; x++) {
      const cx = Math.abs(x) - 1, cz = Math.abs(z) - 3;
      if (cx > 0 && cz > 0 && cx + cz > 2) continue;   // round off the corners
      const edge = Math.abs(x) === 3 || Math.abs(z) === 5;
      put(x, y, z, edge ? (y === 0 ? 'steel' : 'rubber')
        : y === 0 && x === 0 && Math.abs(z) <= 1 ? 'lead'
        : y === 1 && x === 0 && Math.abs(z) === 2 ? 'pump' : 'tank');
    }
    put(0, 4, -2, 'rod'); put(0, 4, 2, 'turret');
  }
  return out;
}
const PRESETS = ['Raft', 'Tugboat', 'Iron Turtle', 'Icebreaker'];
