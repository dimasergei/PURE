// All three scenes share the same bundled Three.js and vial geometry. Each
// renderer owns only its artwork; existing DOM owns navigation and purchases.
const main = document.querySelector('#ob-main[data-spatial-experience]');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const connection = navigator.connection;
const scenes = [
  {name:'product', load:()=>import('./product-scene.js'), mount:'mountProductScene'},
  {name:'catalog', load:()=>import('./catalog-scene.js'), mount:'mountCatalogScene'},
  {name:'story', load:()=>import('./story-scene.js'), mount:'mountStoryScene'}
].map(scene=>({...scene, dispose:null, loading:false, generation:0, failed:false}));
let suspended = false;
const allowed = () => main && !suspended && !reduced.matches && !connection?.saveData &&
  typeof WebGL2RenderingContext !== 'undefined' && typeof ResizeObserver !== 'undefined';

async function mount(scene) {
  if (!allowed() || scene.dispose || scene.loading || scene.failed) return;
  const generation = ++scene.generation;
  scene.loading = true;
  try {
    const module = await scene.load();
    if (generation !== scene.generation || !allowed()) return;
    const dispose = await module[scene.mount]();
    if (generation !== scene.generation || !allowed()) {
      if (typeof dispose === 'function') dispose();
      return;
    }
    if (typeof dispose === 'function') scene.dispose = dispose;
    else scene.failed = true;
  } catch (error) {
    scene.failed = true;
    console.warn('PURE spatial artwork unavailable:', scene.name, error);
  } finally {
    if (generation === scene.generation) scene.loading = false;
  }
}

function dispose(scene) {
  scene.generation++;
  scene.loading = false;
  const cleanup = scene.dispose;
  scene.dispose = null;
  try { cleanup?.(); } catch (error) { console.warn('PURE artwork cleanup:', scene.name, error); }
}

function reconcile() {
  if (allowed()) scenes.forEach(scene=>void mount(scene));
  else scenes.forEach(dispose);
}

if (main) {
  reduced.addEventListener('change', reconcile);
  connection?.addEventListener?.('change', reconcile);
  addEventListener('pagehide', ()=>{ suspended = true; reconcile(); });
  addEventListener('pageshow', event=>{
    suspended = false;
    if (event.persisted) scenes.forEach(scene=>{ scene.failed = false; });
    reconcile();
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', reconcile, {once:true});
  else reconcile();
}
