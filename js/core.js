// core.js: renderer, scene, camera, sky, ocean, orbit camera and small helpers.
// Every game script shares one global scope (see CLAUDE.md for the load order).

const $ = id => document.getElementById(id);
const IS_TOUCH = matchMedia('(pointer: coarse)').matches;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const G = 9.8;
const QS = new URLSearchParams(location.search);
const LOW = QS.get('q') === 'low' || (QS.get('q') !== 'high' && IS_TOUCH && Math.min(screen.width, screen.height) < 500);

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: !LOW, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, LOW ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = !LOW;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 2000);
scene.fog = new THREE.Fog(0xa9cde3, 140, 700);

const hemi = new THREE.HemisphereLight(0xd6ebff, 0x30506a, 1.15);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d8, 2.4);
sun.position.set(40, 70, 25);
sun.castShadow = !LOW;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 200 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

// ---------- weather state (lerped toward targets every frame) ----------
const ENV = {
  storm: 0, stormT: 0,          // 0 = sunny, 1 = black storm
  rain: 0, rainT: 0,
  wind: new THREE.Vector3(), windT: new THREE.Vector3(),
  flash: 0,
};

// ---------- sky ----------
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { uStorm: { value: 0 }, uFlash: { value: 0 }, uSun: { value: sun.position.clone().normalize() } },
  vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `uniform float uStorm, uFlash; uniform vec3 uSun; varying vec3 vDir;
    void main(){
      float h = clamp(vDir.y, -0.2, 1.);
      vec3 top = mix(vec3(0.20,0.45,0.80), vec3(0.10,0.12,0.16), uStorm);
      vec3 hor = mix(vec3(0.70,0.84,0.93), vec3(0.28,0.31,0.36), uStorm);
      vec3 c = mix(hor, top, pow(max(h,0.), 0.6));
      float s = max(dot(vDir, uSun), 0.);
      c += (1. - uStorm) * (pow(s, 600.) * 4. + pow(s, 12.) * 0.25) * vec3(1.,0.9,0.7);
      c += uFlash * vec3(0.7,0.75,0.9);
      gl_FragColor = vec4(c, 1.);
    }`
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), skyMat);
sky.renderOrder = -1;
scene.add(sky);

// ---------- ocean ----------
// The same wave function runs in JS (for physics) and in the water shader, so boats ride the waves you see.
const WATER = {
  t: 0, amp: 0.15, ampT: 0.15,
  // four swell components: direction, wavenumber, deep-water speed, relative amplitude, phase
  waves: [[1, 0.25, 34, 1.0], [0.8, -0.6, 19, 0.55], [0.3, 1, 11, 0.32], [-0.6, 0.8, 7, 0.18]].map(([dx, dz, L, a], i) => {
    const n = Math.hypot(dx, dz), k = 2 * Math.PI / L;
    return { dx: dx / n, dz: dz / n, k, w: Math.sqrt(G * k), a, p: i * 1.7 };
  }),
  // travelling ridges (rogue waves, tsunami): height, direction, position along direction, width, speed
  rogues: [0, 1].map(() => ({ a: 0, dx: 1, dz: 0, s: 0, w: 6, v: 10 })),
  whirl: { x: 0, z: 0, a: 0, r: 14, spin: 0 },
};

function waveH(x, z) {
  const A = WATER.amp, t = WATER.t;
  let h = 0;
  for (const w of WATER.waves) h += w.a * A * Math.sin((w.dx * x + w.dz * z) * w.k - w.w * t + w.p);
  for (const r of WATER.rogues) if (r.a > 0.001) { const d = x * r.dx + z * r.dz - r.s; h += r.a * Math.exp(-d * d / (r.w * r.w)); }
  const wh = WATER.whirl;
  if (wh.a > 0.001) { const dx = x - wh.x, dz = z - wh.z; h -= wh.a * Math.exp(-(dx * dx + dz * dz) / (wh.r * wh.r)); }
  return h;
}

// Water velocity at a point (rogue waves shove things along, whirlpools swirl them).
function waterCurrent(x, z, out) {
  out.set(0, 0, 0);
  for (const r of WATER.rogues) if (r.a > 0.001) {
    const d = x * r.dx + z * r.dz - r.s, f = r.a * Math.exp(-d * d / (r.w * r.w)) * 1.6;
    out.x += r.dx * f; out.z += r.dz * f;
  }
  const wh = WATER.whirl;
  if (wh.a > 0.001) {
    const dx = x - wh.x, dz = z - wh.z, d = Math.hypot(dx, dz) + 0.001;
    const g = Math.exp(-(d * d) / (wh.r * wh.r * 2.2)) * wh.spin;
    out.x += (-dz / d) * g - (dx / d) * g * 0.35;
    out.z += (dx / d) * g - (dz / d) * g * 0.35;
  }
  return out;
}

const waterUniforms = {
  uT: { value: 0 }, uAmp: { value: 0 }, uFoam: { value: 1 },
  uW: { value: WATER.waves.map(w => new THREE.Vector4(w.dx, w.dz, w.k, w.w)) },
  uWap: { value: WATER.waves.map(w => new THREE.Vector2(w.a, w.p)) },
  uR: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  uRw: { value: [6, 6] },
  uWh: { value: new THREE.Vector4(0, 0, 0, 14) },
};
const waterMat = new THREE.MeshStandardMaterial({ color: 0x1f6a90, roughness: 0.22, metalness: 0.05 });
waterMat.onBeforeCompile = sh => {
  Object.assign(sh.uniforms, waterUniforms);
  const fn = `uniform float uT, uAmp; uniform vec4 uW[4]; uniform vec2 uWap[4]; uniform vec4 uR[2]; uniform float uRw[2]; uniform vec4 uWh;
    varying float vH;
    float wh(vec2 p){ float h = 0.;
      for (int i = 0; i < 4; i++) h += uWap[i].x * uAmp * sin(dot(uW[i].xy, p) * uW[i].z - uW[i].w * uT + uWap[i].y);
      for (int i = 0; i < 2; i++) if (uR[i].x > 0.001) { float d = dot(uR[i].yz, p) - uR[i].w; h += uR[i].x * exp(-d * d / (uRw[i] * uRw[i])); }
      if (uWh.z > 0.001) { vec2 d = p - uWh.xy; h -= uWh.z * exp(-dot(d, d) / (uWh.w * uWh.w)); }
      return h; }\n`;
  sh.vertexShader = fn + sh.vertexShader
    .replace('#include <beginnormal_vertex>', `vec2 wp = (modelMatrix * vec4(position, 1.)).xz;
      float h0 = wh(wp), hx = wh(wp + vec2(0.4, 0.)), hz = wh(wp + vec2(0., 0.4));
      vec3 objectNormal = normalize(vec3(-(hx - h0) / 0.4, 1., -(hz - h0) / 0.4));
      vH = h0;`)
    .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, position.y + h0, position.z);');
  sh.fragmentShader = 'uniform float uFoam;\nvarying float vH;\n' + sh.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.95, 1.0), smoothstep(uFoam, uFoam + 0.9, vH) * 0.85);`);
};
const water = new THREE.Group();
{
  const near = new THREE.PlaneGeometry(170, 170, LOW ? 110 : 170, LOW ? 110 : 170).rotateX(-Math.PI / 2);
  const far = new THREE.RingGeometry(84, 1600, 64, 24).rotateX(-Math.PI / 2);
  const a = new THREE.Mesh(near, waterMat), b = new THREE.Mesh(far, waterMat);
  a.receiveShadow = true; b.position.y = -0.2;
  a.frustumCulled = b.frustumCulled = false;
  water.add(a, b);
  water.userData = { near: a, far: b };
}
scene.add(water);

function updateWater(dt, focus) {
  WATER.amp = lerp(WATER.amp, WATER.ampT, 1 - Math.exp(-dt * 0.5));
  const u = waterUniforms;
  u.uT.value = WATER.t;
  u.uAmp.value = WATER.amp;
  u.uFoam.value = WATER.amp * 1.15 + 0.15;
  WATER.rogues.forEach((r, i) => { u.uR.value[i].set(r.a, r.dx, r.dz, r.s); u.uRw.value[i] = r.w; });
  u.uWh.value.set(WATER.whirl.x, WATER.whirl.z, WATER.whirl.a, WATER.whirl.r);
  // keep the fine mesh centred on what we are looking at (snapped so the vertices don't swim)
  const n = water.userData.near, f = water.userData.far;
  n.position.set(Math.round(focus.x), 0, Math.round(focus.z));
  f.position.set(n.position.x, -0.2, n.position.z);
}

// ---------- weather update ----------
function updateEnv(dt) {
  const k = 1 - Math.exp(-dt * 0.8);
  ENV.storm = lerp(ENV.storm, ENV.stormT, k);
  ENV.rain = lerp(ENV.rain, ENV.rainT, k);
  ENV.wind.lerp(ENV.windT, k);
  ENV.flash = Math.max(0, ENV.flash - dt * 5);
  const s = ENV.storm;
  skyMat.uniforms.uStorm.value = s;
  skyMat.uniforms.uFlash.value = ENV.flash;
  scene.fog.color.setRGB(lerp(0.66, 0.24, s), lerp(0.80, 0.27, s), lerp(0.89, 0.31, s));
  scene.fog.near = lerp(140, 40, s); scene.fog.far = lerp(700, 260, s);
  hemi.intensity = lerp(1.15, 0.55, s) + ENV.flash * 2;
  sun.intensity = lerp(2.4, 0.35, s) + ENV.flash * 3;
  waterMat.color.setRGB(lerp(0.05, 0.05, s), lerp(0.26, 0.15, s), lerp(0.40, 0.2, s));
  rain.visible = ENV.rain > 0.03;
}

// ---------- rain ----------
const RAIN_N = LOW ? 700 : 1600;
const rainGeo = new THREE.BufferGeometry();
rainGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RAIN_N * 6), 3));
const rainMat = new THREE.LineBasicMaterial({ color: 0xbfd0e0, transparent: true, opacity: 0.5, fog: true });
const rain = new THREE.LineSegments(rainGeo, rainMat);
rain.frustumCulled = false; rain.visible = false;
scene.add(rain);
const rainDrops = Array.from({ length: RAIN_N }, () => ({ x: rand(-40, 40), y: rand(0, 40), z: rand(-40, 40) }));
function updateRain(dt, focus) {
  if (!rain.visible) return;
  const p = rainGeo.attributes.position.array, wx = ENV.wind.x * 0.06, wz = ENV.wind.z * 0.06;
  rainMat.opacity = 0.55 * ENV.rain;
  rainDrops.forEach((d, i) => {
    d.y -= dt * 32; d.x += wx * dt * 32; d.z += wz * dt * 32;
    if (d.y < -2) { d.y = rand(25, 40); d.x = rand(-40, 40); d.z = rand(-40, 40); }
    const x = focus.x + d.x, z = focus.z + d.z, j = i * 6;
    p[j] = x; p[j + 1] = d.y; p[j + 2] = z;
    p[j + 3] = x + wx; p[j + 4] = d.y + 1.1; p[j + 5] = z + wz;
  });
  rainGeo.attributes.position.needsUpdate = true;
}

// ---------- orbit camera (mouse + touch) ----------
class Orbit {
  constructor(dom) {
    this.dom = dom;
    this.target = new THREE.Vector3(0, 2, 0);
    this.goal = null;          // when set, target eases toward it every frame
    this.yaw = 0.75; this.pitch = 0.5; this.dist = 30;
    this.minDist = 6; this.maxDist = 140; this.minPitch = 0.05; this.maxPitch = 1.5;
    this.bounds = null;        // {x:[a,b], z:[a,b]} for the pan target
    this.onTap = null; this.onHover = null;
    this.ptr = new Map(); this.drag = false; this.multi = false; this.pinch = 0;
    dom.addEventListener('pointerdown', e => this.down(e));
    dom.addEventListener('pointermove', e => this.move(e));
    dom.addEventListener('pointerup', e => this.up(e));
    dom.addEventListener('pointercancel', e => this.up(e, true));
    dom.addEventListener('pointerleave', e => { if (!this.ptr.size && this.onHover) this.onHover(null); });
    dom.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
    dom.addEventListener('contextmenu', e => e.preventDefault());
  }
  zoom(f) { this.dist = clamp(this.dist * f, this.minDist, this.maxDist); }
  pan(dx, dy) {
    const s = this.dist * 0.0018;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    this.target.x += (-dx * fz - dy * fx) * s;
    this.target.z += (dx * fx - dy * fz) * s;
    if (this.bounds) {
      this.target.x = clamp(this.target.x, this.bounds.x[0], this.bounds.x[1]);
      this.target.z = clamp(this.target.z, this.bounds.z[0], this.bounds.z[1]);
    }
  }
  down(e) {
    this.dom.setPointerCapture(e.pointerId);
    this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, b: e.button, shift: e.shiftKey });
    if (this.ptr.size === 1) { this.drag = false; this.multi = false; }
    if (this.ptr.size === 2) { this.multi = true; this.pinch = this.spread(); this.mid = this.center(); }
  }
  spread() { const [a, b] = [...this.ptr.values()]; return Math.hypot(a.x - b.x, a.y - b.y); }
  center() { const [a, b] = [...this.ptr.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
  move(e) {
    const p = this.ptr.get(e.pointerId);
    if (!p) { if (this.onHover && e.pointerType === 'mouse') this.onHover(e); return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (this.ptr.size >= 2) {
      const s = this.spread(), m = this.center();
      if (this.pinch > 0) this.zoom(this.pinch / Math.max(s, 1));
      this.pan(m.x - this.mid.x, m.y - this.mid.y);
      this.pinch = s; this.mid = m;
      return;
    }
    if (!this.drag && Math.hypot(p.x - p.sx, p.y - p.sy) > (e.pointerType === 'mouse' ? 5 : 10)) this.drag = true;
    if (!this.drag) return;
    if (p.b === 2 || p.b === 1 || p.shift) this.pan(dx, dy);
    else {
      this.yaw -= dx * 0.006;
      this.pitch = clamp(this.pitch + dy * 0.005, this.minPitch, this.maxPitch);
    }
  }
  up(e, cancel) {
    const p = this.ptr.get(e.pointerId);
    if (!p) return;
    this.ptr.delete(e.pointerId);
    if (!cancel && !this.drag && !this.multi && this.ptr.size === 0 && this.onTap) this.onTap(e, p.b);
    if (this.ptr.size < 2) this.pinch = 0;
  }
  update(dt) {
    if (this.goal) this.target.lerp(this.goal, 1 - Math.exp(-dt * 4));
    const cp = Math.cos(this.pitch);
    camera.position.set(
      this.target.x + this.dist * cp * Math.sin(this.yaw),
      this.target.y + this.dist * Math.sin(this.pitch),
      this.target.z + this.dist * cp * Math.cos(this.yaw));
    // never let the camera dip under the waves
    const wy = waveH(camera.position.x, camera.position.z) + 0.6;
    if (camera.position.y < wy) camera.position.y = wy;
    camera.lookAt(this.target);
  }
}
const orbit = new Orbit(renderer.domElement);

// ---------- toast ----------
let toastTimer = 0;
function toast(msg, ms = 2200) {
  const el = $('toast');
  el.textContent = msg; el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), ms);
}
