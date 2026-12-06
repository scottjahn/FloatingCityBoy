// main.js: switches between the dry dock and the sea trial, and runs the frame loop.

Builder.init();
Sim.init();
UI.init();
UI.builderStats();

function launch() {
  const s = Builder.stats;
  if (!s || !s.count) { toast('Build something first!'); return; }
  if (Builder.budget && s.cost > BUDGET) { toast('Over budget: remove some blocks or turn off the limit in ⋯'); return; }
  UI.close();
  Builder.show(false);
  UI.setMode('sim');
  $('hPause').textContent = '⏸'; $('hSpeed').textContent = '1×';
  Sim.start(Builder.list(), { id: Builder.boatId, name: Builder.boatName });
}

function backToDock() {
  if (window.__swUpdate) { location.reload(); return; }   // a new version arrived during the trial
  UI.close();
  Sim.stop();
  UI.setMode('build');
  Builder.show(true);
  orbit.dist = 42; orbit.pitch = 0.55;
}

UI.setMode('build');
Builder.show(true);
if (!Store.prefs().seenHelp) UI.help();

let last = performance.now();
const focus = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (UI.mode === 'sim') Sim.update(dt);
  else { WATER.t += dt; Builder.update(dt); }
  updateEnv(dt);
  orbit.update(dt);
  focus.copy(orbit.target);
  updateWater(dt, focus);
  updateRain(dt, focus);
  updateBolts(dt);
  updateTracers(dt);
  if (UI.mode !== 'sim') updateParticles(dt);
  sun.position.set(focus.x + 40, 70, focus.z + 25);
  sun.target.position.set(focus.x, 0, focus.z);
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
$('loading').classList.remove('on');
