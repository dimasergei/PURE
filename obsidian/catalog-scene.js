import * as THREE from 'three';
import {createVial, createStudio, addStudioLights, VIAL_HEIGHT} from './vial-model.js';

// The DOM owns inventory, price, focus, swiping and purchase actions. This one
// transparent renderer only replaces the photograph of each visible product.
export function mountCatalogScene() {
  const root = document.querySelector('#catalog');
  const host = root?.querySelector('.oc-spatial-art');
  if (!root || !host) return () => {};
  if (root._pureCatalogScene) return root._pureCatalogScene;

  let renderer, studio, observer, animation = 0, disposed = false;
  let visible = true, state = root.pureSpatialCatalog, lastDraw = 0;
  let canvasWidth = 0, canvasHeight = 0;
  const models = new Map();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, .1, 60);
  camera.position.z = 10;
  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    if (animation) cancelAnimationFrame(animation);
    observer?.disconnect();
    root.removeEventListener('pure:catalog-frame', onLayout);
    document.removeEventListener('visibilitychange', onVisibility);
    renderer?.domElement.removeEventListener('webglcontextlost', onContextLost);
    delete root.dataset.spatialCatalogReady;
    for (const model of models.values()) model.dispose();
    models.clear();
    studio?.dispose();
    renderer?.dispose();
    renderer?.forceContextLoss();
    renderer?.domElement.remove();
    if (root._pureCatalogScene === cleanup) delete root._pureCatalogScene;
  };
  function onContextLost(event) { event.preventDefault(); cleanup(); }
  function onLayout(event) { state = event.detail; requestDraw(); }
  function onVisibility() {
    if (document.hidden) {
      if (animation) cancelAnimationFrame(animation);
      animation = 0;
    } else requestDraw();
  }
  function requestDraw() {
    if (!disposed && visible && !document.hidden && !animation) animation = requestAnimationFrame(draw);
  }
  function syncModels(items) {
    const wanted = new Set(items.map(item => `${item.id}:${item.size}`));
    // Keep only the five visible geometries and textures. Moving one place
    // around the catalog reuses the other four rather than rebuilding them.
    for (const [key, model] of models) {
      if (!wanted.has(key)) { model.dispose(); models.delete(key); }
    }
    for (const item of items) {
      const key = `${item.id}:${item.size}`;
      if (models.has(key)) continue;
      const model = createVial({name:item.name, size:item.size, sku:item.sku, dark:true});
      models.set(key, model);
      scene.add(model.group);
    }
  }
  function draw(time) {
    animation = 0;
    if (disposed || !visible || document.hidden) return;
    if (!state || !state.width || !state.height) return;
    // Limit ambient floating motion to 30fps while the rest of the page has
    // its own scroll scenes. Gesture layout events still supply every state.
    if (time - lastDraw < 30) { requestDraw(); return; }
    lastDraw = time;
    try {
      const {width,height} = state;
      if (width !== canvasWidth || height !== canvasHeight) {
        canvasWidth = width; canvasHeight = height;
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(1300000 / (width * height)));
        renderer.setPixelRatio(Math.max(.75,pixelRatio));
        renderer.setSize(width,height,false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      }
      const items = state.items.slice(0,5);
      syncModels(items);
      const seconds = time * .001;
      const scrollOffset = Math.max(-2,Math.min(2,root.getBoundingClientRect().top / Math.max(1,window.innerHeight)));
      for (const item of items) {
        const model = models.get(`${item.id}:${item.size}`);
        const depth = Math.abs(item.yaw) / .24;
        const z = -depth * 2.7;
        const unitsPerPixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * (camera.position.z - z)) / height;
        const phase = item.id.split('').reduce((sum,char) => sum + char.charCodeAt(0),0) * .07;
        const float = Math.sin(seconds * .58 + phase) * 2.2;
        model.group.position.set((item.x - width / 2) * unitsPerPixel, (height / 2 - item.y - float) * unitsPerPixel, z);
        model.group.scale.setScalar(item.height * unitsPerPixel / VIAL_HEIGHT);
        model.group.rotation.set(.025 + Math.sin(seconds * .31 + phase) * .025,
          item.yaw + Math.sin(seconds * .37 + phase) * .11 + scrollOffset * .075,
          item.roll + Math.sin(seconds * .29 + phase) * .012);
      }
      renderer.render(scene,camera);
      // A failed or unavailable WebGL scene never hides the working photos.
      root.dataset.spatialCatalogReady = 'true';
      requestDraw();
    } catch (error) {
      console.warn('PURE catalog keeps its photo fallback.', error);
      cleanup();
    }
  }

  try {
    renderer = new THREE.WebGLRenderer({alpha:true, antialias:true, powerPreference:'low-power'});
    renderer.setClearColor(0x000000,0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.setAttribute('aria-hidden','true');
    renderer.domElement.addEventListener('webglcontextlost',onContextLost);
    studio = createStudio(renderer);
    scene.environment = studio.environment.texture;
    addStudioLights(scene);
    host.append(renderer.domElement);
    root.addEventListener('pure:catalog-frame',onLayout);
    document.addEventListener('visibilitychange',onVisibility);
    root._pureCatalogScene = cleanup;
    if ('IntersectionObserver' in window) {
      visible = false;
      observer = new IntersectionObserver(entries => {
        visible = entries.some(entry => entry.isIntersecting);
        if (!visible && animation) { cancelAnimationFrame(animation); animation = 0; }
        if (visible) requestDraw();
      },{rootMargin:'160px 0px'});
      observer.observe(host);
    } else requestDraw();
  } catch (error) {
    console.warn('PURE catalog keeps its photo fallback.', error);
    cleanup();
  }
  return cleanup;
}
