// storage.js: saved boats and the current draft, kept in localStorage.
// A boat is { id, name, blocks: [[x, y, z, materialId], ...], updated, best: { time, wave } | null }.

const STORE_KEY = 'floatingcityboy.boats.v1';
const DRAFT_KEY = 'floatingcityboy.draft.v1';
const PREFS_KEY = 'floatingcityboy.prefs.v1';

function storeGet(k, fallback) {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
}
function storeSet(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); return true; }
  catch (e) { toast('Could not save: storage is full or blocked'); return false; }
}

const Store = {
  list() { return storeGet(STORE_KEY, []).filter(b => b && Array.isArray(b.blocks)); },
  get(id) { return this.list().find(b => b.id === id) || null; },
  save(boat) {
    const all = this.list();
    const i = all.findIndex(b => b.id === boat.id);
    boat.updated = Date.now();
    if (i >= 0) all[i] = { ...all[i], ...boat }; else all.unshift(boat);
    return storeSet(STORE_KEY, all);
  },
  remove(id) { storeSet(STORE_KEY, this.list().filter(b => b.id !== id)); },
  newId() { return 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); },
  recordRun(id, time, wave) {
    if (!id) return false;
    const all = this.list(), b = all.find(x => x.id === id);
    if (!b) return false;
    if (b.best && b.best.time >= time) return false;
    b.best = { time, wave };
    storeSet(STORE_KEY, all);
    return true;
  },
  draft() { return storeGet(DRAFT_KEY, null); },
  setDraft(d) { storeSet(DRAFT_KEY, d); },
  prefs() { return storeGet(PREFS_KEY, { budget: true, mirror: true, seenHelp: false }); },
  setPrefs(p) { storeSet(PREFS_KEY, p); },
};

// Boats travel as a short text code (for sharing between devices).
function encodeBoat(name, blocks) {
  const ids = MATS.map(m => m.id);
  const body = blocks.map(([x, y, z, m]) => [x - GRID.x0, y - GRID.y0, z - GRID.z0, ids.indexOf(m)].map(n => n.toString(36)).join('')).join('');
  return 'FCB1:' + encodeURIComponent(name).replace(/:/g, '%3A') + ':' + body;
}
function decodeBoat(code) {
  const m = /^FCB1:([^:]*):([0-9a-z]*)$/.exec(code.trim());
  if (!m || m[2].length % 4) return null;
  const blocks = [];
  for (let i = 0; i < m[2].length; i += 4) {
    const [x, y, z, t] = m[2].slice(i, i + 4).split('').map(c => parseInt(c, 36));
    if (!MATS[t]) return null;
    blocks.push([x + GRID.x0, y + GRID.y0, z + GRID.z0, MATS[t].id]);
  }
  return { name: decodeURIComponent(m[1]) || 'Imported boat', blocks };
}
