// ui.js: builder panels, sea-trial HUD, banners and dialogs.

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const hex = n => '#' + n.toString(16).padStart(6, '0');

const UI = {
  mode: 'build',

  init() {
    // palette
    const pal = $('palette');
    MATS.forEach((m, i) => {
      const b = document.createElement('button');
      b.className = 'chip'; b.dataset.mat = m.id;
      b.title = m.name + ': ' + m.desc;
      b.innerHTML = `<i style="background:${hex(m.color)}"></i><span>${esc(m.name)}</span><small>$${m.cost}</small>${i < 12 ? `<kbd>${'1234567890-='[i]}</kbd>` : ''}`;
      b.onclick = () => this.pickMat(m.id);
      pal.appendChild(b);
    });
    this.pickMat(Builder.mat);
    document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => this.pickTool(b.dataset.tool));
    this.pickTool('build');
    $('tMirror').onclick = () => this.setMirror(!Builder.mirror);
    this.setMirror(Builder.mirror);
    $('tUndo').onclick = () => Builder.undo();
    $('tRedo').onclick = () => Builder.redo();
    $('tLaunch').onclick = () => launch();
    $('bNew').onclick = () => this.newDialog();
    $('bLoad').onclick = () => this.loadDialog();
    $('bSave').onclick = () => this.saveDialog();
    $('bMenu').onclick = () => this.menuDialog();
    $('stats').onclick = () => $('stats').classList.toggle('open');
    const nm = $('boatName');
    nm.value = Builder.boatName;
    nm.oninput = () => { Builder.boatName = nm.value.trim() || 'My boat'; Store.setDraft({ name: Builder.boatName, id: Builder.boatId, blocks: Builder.blocksArray() }); };
    nm.onkeydown = e => { if (e.key === 'Enter') nm.blur(); e.stopPropagation(); };
    // HUD
    $('hPause').onclick = () => this.togglePause();
    $('hSpeed').onclick = () => this.cycleSpeed();
    $('hExit').onclick = () => backToDock();
    $('modal').addEventListener('pointerdown', e => { if (e.target.id === 'modal' && this.dismissable) this.close(); });
    addEventListener('keydown', e => this.key(e));
  },

  pickMat(id) {
    Builder.mat = id;
    document.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c.dataset.mat === id));
    if (Builder.tool === 'erase') this.pickTool('build');
    const m = MAT[id];
    $('matInfo').innerHTML = `<b>${esc(m.name)}</b> · ${esc(m.desc)}<br><span class="dim">Density ${m.density} · Strength ${m.hp} · $${m.cost}</span>`;
    document.querySelector(`.chip[data-mat="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  },
  pickTool(t) {
    Builder.tool = t;
    document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  },
  setMirror(on) {
    Builder.mirror = on;
    $('tMirror').classList.toggle('on', on);
    const p = Store.prefs(); p.mirror = on; Store.setPrefs(p);
  },

  builderStats() {
    const s = Builder.stats;
    if (!s) return;
    $('boatName').value = Builder.boatName;
    const over = Builder.budget && s.cost > BUDGET;
    const stCls = s.sinks ? 'bad' : s.label === 'Stable' ? 'good' : s.label === 'Wobbly' ? 'warn' : 'bad';
    $('statsBody').innerHTML = `
      <div class="row"><span>Blocks</span><b>${s.count}<span class="dim">/${MAX_BLOCKS}</span></b></div>
      <div class="row"><span>Cost</span><b class="${over ? 'bad' : ''}">$${s.cost}${Builder.budget ? `<span class="dim">/${BUDGET}</span>` : ''}</b></div>
      <div class="row"><span>Weight</span><b>${s.mass.toFixed(1)} t</b></div>
      <div class="row"><span>Freeboard</span><b class="${s.sinks ? 'bad' : s.freeboard < 0.8 ? 'warn' : ''}">${s.count ? s.sinks ? 'Sinks' : s.freeboard.toFixed(1) + ' m' : '–'}</b></div>
      <div class="row"><span>Stability</span><b class="${stCls}">${s.count ? s.label : '–'}</b></div>
      ${s.loose ? `<div class="row"><span>Loose blocks</span><b class="bad">${s.loose}</b></div>` : ''}`;
    $('statsSum').innerHTML = s.count ? `<b class="${stCls}">${s.sinks ? 'Sinks' : s.label}</b> · $${s.cost} · ${s.count} blocks` : 'Empty: tap the floor to build';
    $('tUndo').disabled = !Builder.undoStack.length;
    $('tRedo').disabled = !Builder.redoStack.length;
  },

  setMode(m) {
    this.mode = m;
    document.body.classList.toggle('sim', m === 'sim');
    document.body.classList.toggle('build', m === 'build');
  },

  // ---------- HUD ----------
  hud() {
    const S = Sim, b = S.body;
    if (!b) return;
    $('hTime').textContent = fmtTime(S.t);
    const L = DISASTERS.length;
    if (S.phase === 'storm' && S.dis) {
      $('hWave').innerHTML = `${S.dis.icon} <b>${esc(S.dis.name)}</b> <span class="dim">${Math.ceil(Math.max(0, S.phaseT))}s</span>`;
    } else {
      const nx = DISASTERS[S.idx % L];
      $('hWave').innerHTML = S.over ? '🫧 <b>Sunk</b>' : `<span class="dim">Next:</span> ${nx.icon} <b>${esc(nx.name)}</b> <span class="dim">${Math.ceil(Math.max(0, S.phaseT))}s</span>`;
    }
    $('hRound').textContent = 'Disaster ' + (S.idx + (S.phase === 'storm' ? 1 : 0)) + (S.idx >= L ? ' · Round ' + (Math.floor(S.idx / L) + 1) : '');
    let hp = 0, tanks = 0, water = 0;
    for (const k of b.blocks) if (k.alive) { hp += Math.max(0, k.hp); if (k.m.floods) { tanks++; water += k.water; } }
    const integ = hp / b.totalMax;
    this.bar('hHull', integ, integ > 0.6 ? '#4cd07d' : integ > 0.3 ? '#f0b93a' : '#ff5a4a');
    this.bar('hFlood', tanks ? water / tanks : 0, '#3a8bff');
    const fb = clamp(b.freeboard / 3, 0, 1);
    this.bar('hFree', fb, fb > 0.3 ? '#9fd8ff' : '#ff5a4a');
    $('hFreeV').textContent = Math.max(0, b.freeboard).toFixed(1) + ' m';
    $('hSink').classList.toggle('on', S.sunkT > 0.2 && !S.over);
  },
  bar(id, v, color) { const el = $(id); el.style.width = (clamp(v, 0, 1) * 100).toFixed(1) + '%'; el.style.background = color; },

  bannerT: 0,
  banner(icon, title, sub, dur = 3.2) {
    const el = $('banner');
    el.innerHTML = `<div class="bi">${icon}</div><div class="bt">${esc(title)}</div><div class="bs">${esc(sub || '')}</div>`;
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => el.classList.remove('on'), dur * 1000);
  },

  togglePause() {
    if (Sim.over) return;
    Sim.paused = !Sim.paused;
    $('hPause').textContent = Sim.paused ? '▶' : '⏸';
  },
  cycleSpeed() {
    Sim.speed = Sim.speed === 1 ? 2 : Sim.speed === 2 ? 4 : 1;
    $('hSpeed').textContent = Sim.speed + '×';
  },

  results() {
    const S = Sim, b = S.body;
    const saved = S.meta && S.meta.id ? Store.get(S.meta.id) : null;
    const best = saved && saved.best;
    this.modal(`
      <h2>🫧 ${esc(S.meta?.name || 'Your boat')} sank</h2>
      <div class="big">${fmtTime(S.t)}</div>
      <p class="dim center">afloat${S.newBest ? ' · <b class="good">new best!</b>' : best ? ' · best ' + fmtTime(best.time) : ''}</p>
      <div class="grid3">
        <div><b>${S.idx}</b><span>disasters survived</span></div>
        <div><b>${S.lost}</b><span>blocks lost of ${S.startCount}</span></div>
        <div><b>${S.dis ? S.dis.icon : '–'}</b><span>${S.dis ? esc(S.dis.name) : 'calm water'}</span></div>
      </div>
      ${!saved ? '<p class="dim center small">Save this boat to keep track of its best time.</p>' : ''}
      <div class="btns"><button class="ghost" id="rDock">Back to dry dock</button><button class="go" id="rAgain">Try again</button></div>`, false);
    $('rDock').onclick = () => { this.close(); backToDock(); };
    $('rAgain').onclick = () => { this.close(); launch(); };
  },

  // ---------- dialogs ----------
  dismissable: true,
  modal(html, dismissable = true) {
    this.dismissable = dismissable;
    $('modalCard').innerHTML = html;
    $('modal').classList.add('on');
    Builder.ghost.visible = Builder.ghost2.visible = false;
  },
  close() { $('modal').classList.remove('on'); },
  modalOpen() { return $('modal').classList.contains('on'); },

  saveDialog() {
    const existing = Builder.boatId && Store.get(Builder.boatId);
    this.modal(`<h2>Save boat</h2>
      <label class="field">Name<input id="sName" maxlength="28" value="${esc(Builder.boatName)}"></label>
      <div class="btns">${existing ? '<button class="ghost" id="sCopy">Save as copy</button>' : ''}<button class="go" id="sOk">${existing ? 'Save' : 'Save boat'}</button></div>`);
    const nm = $('sName'); nm.focus(); nm.select();
    const doSave = asNew => {
      Builder.boatName = nm.value.trim() || 'My boat';
      if (asNew || !Builder.boatId || !Store.get(Builder.boatId)) Builder.boatId = Store.newId();
      if (Store.save({ id: Builder.boatId, name: Builder.boatName, blocks: Builder.blocksArray() })) toast('Saved "' + Builder.boatName + '"');
      Builder.changed(true);
      this.close();
    };
    $('sOk').onclick = () => doSave(false);
    if (existing) $('sCopy').onclick = () => doSave(true);
    nm.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') doSave(false); };
  },

  loadDialog() {
    const boats = Store.list();
    const rows = boats.map(b => `<div class="boat" data-id="${esc(b.id)}">
        <div><b>${esc(b.name)}</b><span class="dim small">${b.blocks.length} blocks${b.best ? ' · best ' + fmtTime(b.best.time) : ''} · ${new Date(b.updated || 0).toLocaleDateString()}</span></div>
        <button class="go sm" data-act="load">Load</button><button class="ghost sm" data-act="del" title="Delete">🗑</button></div>`).join('');
    this.modal(`<h2>Your boats</h2>
      <div class="boats">${rows || '<p class="dim center">No saved boats yet. Use Save in the dry dock.</p>'}</div>
      <h3>Starter designs</h3>
      <div class="presets">${PRESETS.map(p => `<button class="ghost" data-preset="${p}">${p}</button>`).join('')}</div>
      <h3>Import a boat code</h3>
      <div class="inline"><input id="impCode" placeholder="FCB1:…"><button class="ghost" id="impGo">Import</button></div>
      <div class="btns"><button class="ghost" id="lClose">Close</button></div>`);
    $('lClose').onclick = () => this.close();
    $('modalCard').querySelectorAll('.boat button').forEach(btn => btn.onclick = () => {
      const id = btn.closest('.boat').dataset.id, b = Store.get(id);
      if (!b) return;
      if (btn.dataset.act === 'load') { Builder.load(b.blocks, b.name, b.id); toast('Loaded "' + b.name + '"'); this.close(); }
      else if (btn.dataset.act === 'del') {
        if (btn.dataset.sure) { Store.remove(id); if (Builder.boatId === id) Builder.boatId = null; this.loadDialog(); toast('Deleted "' + b.name + '"'); }
        else { btn.dataset.sure = 1; btn.textContent = 'Delete?'; btn.classList.add('danger'); }
      }
    });
    $('modalCard').querySelectorAll('[data-preset]').forEach(btn => btn.onclick = () => {
      Builder.load(presetBlocks(btn.dataset.preset), btn.dataset.preset, null); this.close();
    });
    $('impGo').onclick = () => {
      const b = decodeBoat($('impCode').value);
      if (!b) { toast('That boat code is not valid'); return; }
      Builder.load(b.blocks, b.name, null); toast('Imported "' + b.name + '"'); this.close();
    };
    $('impCode').onkeydown = e => e.stopPropagation();
  },

  newDialog() {
    this.modal(`<h2>New boat</h2><p class="dim">Start from an empty dry dock or a starter design. Unsaved changes to the current boat are lost.</p>
      <div class="presets"><button class="go" data-preset="">Empty</button>${PRESETS.map(p => `<button class="ghost" data-preset="${p}">${p}</button>`).join('')}</div>
      <div class="btns"><button class="ghost" id="nClose">Cancel</button></div>`);
    $('nClose').onclick = () => this.close();
    $('modalCard').querySelectorAll('[data-preset]').forEach(btn => btn.onclick = () => {
      const p = btn.dataset.preset;
      Builder.load(p ? presetBlocks(p) : [], p || 'My boat', null); this.close();
    });
  },

  menuDialog() {
    this.modal(`<h2>Options</h2>
      <label class="toggle"><input type="checkbox" id="oBudget" ${Builder.budget ? 'checked' : ''}> Budget limit ($${BUDGET})</label>
      <label class="toggle"><input type="checkbox" id="oSound" ${!muted ? 'checked' : ''}> Sound</label>
      <div class="presets"><button class="ghost" id="oShare">Share boat code</button><button class="ghost" id="oHelp">How to play</button><button class="ghost danger" id="oClear">Clear all blocks</button></div>
      <div class="btns"><button class="go" id="oClose">Done</button></div>`);
    $('oBudget').onchange = e => { Builder.budget = e.target.checked; const p = Store.prefs(); p.budget = Builder.budget; Store.setPrefs(p); this.builderStats(); };
    $('oSound').onchange = e => setMuted(!e.target.checked);
    $('oShare').onclick = () => this.shareDialog();
    $('oHelp').onclick = () => this.help();
    $('oClear').onclick = () => { Builder.clear(); this.close(); };
    $('oClose').onclick = () => this.close();
  },

  shareDialog() {
    const code = encodeBoat(Builder.boatName, Builder.blocksArray());
    this.modal(`<h2>Boat code</h2><p class="dim">Copy this code and paste it into Load → Import on another device.</p>
      <textarea id="shCode" readonly rows="5">${esc(code)}</textarea>
      <div class="btns"><button class="ghost" id="shClose">Close</button><button class="go" id="shCopy">Copy</button></div>`);
    $('shClose').onclick = () => this.close();
    $('shCopy').onclick = () => {
      const t = $('shCode'); t.select();
      (navigator.clipboard ? navigator.clipboard.writeText(code) : Promise.reject()).then(() => toast('Copied'), () => { document.execCommand('copy'); toast('Copied'); });
    };
  },

  help() {
    this.modal(`<h2>⚓ FloatingCityBoy</h2>
      <p>Build a boat in the dry dock, then launch it into a gauntlet of ever-worse disasters. How long can it stay afloat?</p>
      <ul>
        <li><b>Build:</b> tap the floor or a block face to add the selected material. ${IS_TOUCH ? 'Drag to turn the camera, pinch to zoom, two-finger drag to pan.' : 'Right-click removes a block. Drag to turn the camera, right-drag or shift-drag to pan, wheel to zoom.'}</li>
        <li><b>Floating:</b> the blue plane is where the water will sit. The red dot is the centre of weight: keep it low (lead ballast at the bottom) or the boat rolls over.</li>
        <li><b>Air tanks</b> are the most buoyant tough blocks, but they flood once damaged. <b>Bilge pumps</b> drain nearby tanks.</li>
        <li><b>Defences:</b> rubber soaks up hits, lightning rods draw strikes, flak turrets shoot down meteors, torpedoes and tentacles.</li>
        <li>Pieces that lose their connection to the hull fall off.</li>
      </ul>
      ${IS_TOUCH ? '' : '<p class="dim small">Keys: 1–= materials · B build · P paint · E erase · M mirror · Ctrl+Z undo · Enter launch · in the trial: Space pause, F speed, Esc exit.</p>'}
      <div class="btns"><button class="go" id="hOk">Let's build</button></div>`);
    $('hOk').onclick = () => { this.close(); const p = Store.prefs(); p.seenHelp = true; Store.setPrefs(p); };
  },

  key(e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (this.modalOpen()) { if (e.key === 'Escape' && this.dismissable) this.close(); return; }
    const k = e.key.toLowerCase();
    if (this.mode === 'build') {
      const i = '1234567890-='.indexOf(e.key);
      if (i >= 0 && MATS[i]) { this.pickMat(MATS[i].id); return; }
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? Builder.redo() : Builder.undo(); return; }
      if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); Builder.redo(); return; }
      if (k === 'b') this.pickTool('build');
      else if (k === 'p') this.pickTool('paint');
      else if (k === 'e' || k === 'x') this.pickTool('erase');
      else if (k === 'm') this.setMirror(!Builder.mirror);
      else if (k === 'enter') launch();
    } else {
      if (k === ' ') { e.preventDefault(); this.togglePause(); }
      else if (k === 'f') this.cycleSpeed();
      else if (k === 'escape') backToDock();
    }
  },
};
