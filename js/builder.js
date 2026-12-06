// builder.js: the dry dock where the player builds a boat out of blocks.

const DOCK_Y = 1.4;   // world height of the build floor's block centres (layer 0)

const Builder = {
  cells: new Map(),       // key -> material id
  mat: 'wood', tool: 'build', mirror: true, budget: true,
  boatId: null, boatName: 'My boat',
  undoStack: [], redoStack: [],
  group: new THREE.Group(),
  mesh: new BoatMesh(),
  stats: null,
  dirty: true,

  init() {
    const p = Store.prefs();
    this.mirror = p.mirror !== false; this.budget = p.budget !== false;
    this.group.position.y = DOCK_Y;
    this.group.add(this.mesh.group);
    scene.add(this.group);

    // dry dock: a slab under the grid, a frame, and a floor grid
    const w = GRID.x1 - GRID.x0 + 1, l = GRID.z1 - GRID.z0 + 1;
    const dock = new THREE.Group();
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 3, 4, l + 3), new THREE.MeshStandardMaterial({ color: 0x8a8379, roughness: 1, map: tileTex }));
    slab.position.y = DOCK_Y - 0.5 - 2; slab.receiveShadow = true;
    const pillarM = new THREE.MeshStandardMaterial({ color: 0x6c5134, roughness: 1 });
    for (const sx of [-1, 1]) for (const sz of [-1, 0, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.2, 0.8), pillarM);
      p.position.set(sx * (w / 2 + 1), DOCK_Y - 0.4, sz * (l / 2));
      p.castShadow = true; dock.add(p);
    }
    const grid = new THREE.GridHelper(Math.max(w, l), Math.max(w, l), 0xffffff, 0xffffff);
    grid.material.transparent = true; grid.material.opacity = 0.22;
    grid.scale.set(w / Math.max(w, l), 1, l / Math.max(w, l));
    grid.position.set((GRID.x0 + GRID.x1) / 2, DOCK_Y - 0.49, (GRID.z0 + GRID.z1) / 2);
    const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, GRID.y1 - GRID.y0 + 1, l)),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12 }));
    box.position.set((GRID.x0 + GRID.x1) / 2, DOCK_Y - 0.5 + (GRID.y1 - GRID.y0 + 1) / 2, (GRID.z0 + GRID.z1) / 2);
    dock.add(slab, grid, box);
    scene.add(dock);
    this.dock = dock;

    // invisible floor for placing the first layer
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ visible: false }));
    this.floor.position.set((GRID.x0 + GRID.x1) / 2, -0.5, (GRID.z0 + GRID.z1) / 2);
    this.group.add(this.floor);

    // hover ghost, mirrored ghost, waterline preview and centre-of-mass marker
    const gm = () => new THREE.Mesh(new THREE.BoxGeometry(1.04, 1.04, 1.04), new THREE.MeshBasicMaterial({ color: 0x66ff99, transparent: true, opacity: 0.35, depthWrite: false }));
    this.ghost = gm(); this.ghost2 = gm();
    this.ghost.visible = this.ghost2.visible = false;
    this.waterline = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.6, l + 0.6).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x3aa0ff, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
    this.waterline.position.set((GRID.x0 + GRID.x1) / 2, 0, (GRID.z0 + GRID.z1) / 2);
    this.com = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 10), new THREE.MeshBasicMaterial({ color: 0xff3355, depthTest: false }));
    this.com.renderOrder = 5;
    this.group.add(this.ghost, this.ghost2, this.waterline, this.com);

    const d = Store.draft();
    if (d && Array.isArray(d.blocks)) { this.load(d.blocks, d.name, d.id, true); }
    else this.load(presetBlocks('Tugboat'), 'Tugboat', null, true);
  },

  show(on) {
    this.group.visible = this.dock.visible = on;
    if (on) {
      orbit.goal = null;
      orbit.target.set(0, DOCK_Y + 2, 0);
      orbit.bounds = { x: [GRID.x0 - 8, GRID.x1 + 8], z: [GRID.z0 - 6, GRID.z1 + 6] };
      orbit.minDist = 8; orbit.maxDist = 90;
      orbit.onTap = (e, b) => this.tap(e, b);
      orbit.onHover = e => this.hover(e);
      WATER.ampT = 0.15;
      ENV.stormT = 0; ENV.rainT = 0; ENV.windT.set(0, 0, 0);
    }
  },

  list() { return [...this.cells].map(([k, mat]) => { const [x, y, z] = unkey(k); return { x, y, z, mat }; }); },
  blocksArray() { return [...this.cells].map(([k, mat]) => [...unkey(k), mat]); },

  load(blocks, name, id, quiet) {
    this.cells.clear();
    for (const [x, y, z, m] of blocks) if (MAT[m] && this.inBounds(x, y, z)) this.cells.set(key(x, y, z), m);
    this.boatName = name || 'My boat'; this.boatId = id || null;
    this.undoStack.length = 0; this.redoStack.length = 0;
    this.changed(quiet);
  },

  inBounds(x, y, z) { return x >= GRID.x0 && x <= GRID.x1 && y >= GRID.y0 && y <= GRID.y1 && z >= GRID.z0 && z <= GRID.z1; },

  snapshot() {
    this.undoStack.push(JSON.stringify([...this.cells]));
    if (this.undoStack.length > 80) this.undoStack.shift();
    this.redoStack.length = 0;
  },
  undo() {
    if (!this.undoStack.length) return;
    this.redoStack.push(JSON.stringify([...this.cells]));
    this.cells = new Map(JSON.parse(this.undoStack.pop()));
    this.changed();
  },
  redo() {
    if (!this.redoStack.length) return;
    this.undoStack.push(JSON.stringify([...this.cells]));
    this.cells = new Map(JSON.parse(this.redoStack.pop()));
    this.changed();
  },
  clear() {
    if (!this.cells.size) return;
    this.snapshot(); this.cells.clear(); this.changed();
  },

  changed(quiet) {
    const list = this.list();
    this.mesh.set(list);
    this.stats = boatStats(list);
    const s = this.stats;
    this.waterline.visible = this.com.visible = list.length > 0;
    this.waterline.position.y = s.waterline;
    this.waterline.material.color.set(s.sinks ? 0xff4444 : 0x3aa0ff);
    this.com.position.copy(s.com);
    Store.setDraft({ name: this.boatName, id: this.boatId, blocks: this.blocksArray() });
    UI.builderStats();
  },

  // what the pointer is over: { cell, place } (cell = existing block, place = empty cell next to it)
  pick(e) {
    const r = renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects([...Object.values(this.mesh.meshes), this.floor], false);
    for (const h of hits) {
      if (h.object === this.floor) {
        const p = this.group.worldToLocal(h.point.clone());
        const x = Math.round(p.x), z = Math.round(p.z);
        if (!this.inBounds(x, 0, z)) return null;
        return { cell: null, place: [x, 0, z] };
      }
      if (h.instanceId == null || h.instanceId >= h.object.count) continue;
      const c = h.object.userData.cells[h.instanceId];
      const n = h.face.normal, ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
      const d = ax >= ay && ax >= az ? [Math.sign(n.x), 0, 0] : ay >= az ? [0, Math.sign(n.y), 0] : [0, 0, Math.sign(n.z)];
      const place = [c.x + d[0], c.y + d[1], c.z + d[2]];
      return { cell: [c.x, c.y, c.z], place: this.inBounds(...place) && !this.cells.has(key(...place)) ? place : null };
    }
    return null;
  },

  hover(e) {
    const t = e && !UI.modalOpen() ? this.pick(e) : null;
    const g = this.ghost, g2 = this.ghost2;
    g.visible = g2.visible = false;
    if (!t) return;
    const erase = this.tool === 'erase' || (e.buttons & 2);
    const at = erase || this.tool === 'paint' ? t.cell : t.place;
    if (!at) return;
    g.visible = true; g.position.set(...at);
    g.material.color.set(erase ? 0xff4455 : this.tool === 'paint' ? 0xffcc33 : 0x66ff99);
    if (this.mirror && at[0] !== 0) { g2.visible = true; g2.position.set(-at[0], at[1], at[2]); g2.material = g.material; }
  },

  tap(e, button) {
    const t = this.pick(e);
    if (!t) return;
    const tool = button === 2 ? 'erase' : this.tool;
    const targets = c => this.mirror && c[0] !== 0 ? [c, [-c[0], c[1], c[2]]] : [c];
    if (tool === 'erase') {
      if (!t.cell) return;
      this.snapshot();
      for (const c of targets(t.cell)) this.cells.delete(key(...c));
    } else if (tool === 'paint') {
      if (!t.cell) return;
      this.snapshot();
      for (const c of targets(t.cell)) if (this.cells.has(key(...c))) this.cells.set(key(...c), this.mat);
    } else {
      if (!t.place) return;
      const add = targets(t.place).filter(c => !this.cells.has(key(...c)));
      if (this.cells.size + add.length > MAX_BLOCKS) { toast('Block limit reached (' + MAX_BLOCKS + ')'); return; }
      if (this.budget && this.stats.cost + MAT[this.mat].cost * add.length > BUDGET) { toast('Over budget: $' + BUDGET + ' max'); return; }
      this.snapshot();
      for (const c of add) this.cells.set(key(...c), this.mat);
      sfx('place');
    }
    this.changed();
    this.hover(e.pointerType === 'mouse' ? e : null);
  },

  update(dt) {
    this.ghost.material.opacity = 0.28 + Math.sin(performance.now() * 0.006) * 0.1;
  },
};
