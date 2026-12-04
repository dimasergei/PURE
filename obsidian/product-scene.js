import * as THREE from 'three';
import {createVial, createStudio, addStudioLights, VIAL_HEIGHT} from './vial-model.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const smooth = (a, b, value) => {
  const t = clamp((value - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const radians = Math.PI / 180;

// One scene owns the hero and carousel. The first vial is never exchanged for
// a photograph: the same round mesh moves, turns, and receives its stage pose.
export function mountProductScene() {
  const hero = document.querySelector('.ob-hero');
  const art = hero?.querySelector('.ob-hero-art');
  const stage = document.querySelector('.ob-showcase');
  const orbit = stage?.querySelector('.ob-orbit');
  const sticky = stage?.querySelector('.ob-sticky');
  const specimens = [...(stage?.querySelectorAll('[data-specimen]') || [])];
  if (!hero || !art || !stage || !orbit || !sticky || !specimens.length) return () => {};

  let renderer, studio, observer, raf = 0, disposed = false, ready = false;
  let width = 0, height = 0;
  const models = [];
  const canvas = document.createElement('canvas');
  canvas.className = 'ob-product-scene';
  canvas.setAttribute('aria-hidden', 'true');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, .1, 60);
  camera.position.z = 12;
  const angularHeight = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const header = document.getElementById('ob-header');

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    observer?.disconnect();
    window.removeEventListener('scroll', requestFrame);
    window.removeEventListener('resize', requestFrame);
    window.visualViewport?.removeEventListener('resize', requestFrame);
    document.removeEventListener('visibilitychange', visibilityChanged);
    stage.removeEventListener('pure:stage-frame', requestFrame);
    hero.removeEventListener('pure:hero-handoff', requestFrame);
    canvas.removeEventListener('webglcontextlost', contextLost);
    models.forEach(model => model.dispose());
    studio?.dispose();
    renderer?.dispose();
    canvas.remove();
    if (ready) {
      delete document.body.dataset.productSceneReady;
      document.body.dispatchEvent(new CustomEvent('pure:product-scene-ready', {detail:false}));
    }
    ready = false;
  }

  function contextLost(event) {
    event.preventDefault();
    dispose();
  }

  function requestFrame() {
    if (!disposed && !document.hidden && !raf) raf = requestAnimationFrame(render);
  }

  function visibilityChanged() {
    if (document.hidden) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    } else requestFrame();
  }

  function resize() {
    const nextWidth = Math.max(1, window.innerWidth);
    const nextHeight = Math.max(1, window.innerHeight);
    if (nextWidth === width && nextHeight === height) return;
    width = nextWidth;
    height = nextHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function position(model, x, y, pixels, yaw, pitch = 0, roll = 0, depth = 0, opacity = 1) {
    const visible = Number.isFinite(pixels) && pixels > 1 && opacity > .008 &&
      x > -pixels && x < width + pixels && y > -pixels && y < height + pixels;
    model.group.visible = visible;
    if (!visible) return;
    const pixelSize = angularHeight * (camera.position.z - depth) / height;
    const scale = pixels * pixelSize / VIAL_HEIGHT;
    model.group.scale.setScalar(scale);
    // The shell extends from -1.57 to 1.67; compensate its .05-unit centre.
    model.group.position.set((x - width / 2) * pixelSize, (height / 2 - y) * pixelSize - .05 * scale, depth);
    model.group.rotation.set(pitch, yaw, roll, 'YXZ');
    for (const material of model.surfaces) material.opacity = clamp(opacity, 0, 1);
  }

  function heroRestPose() {
    const box = art.getBoundingClientRect();
    const fit = (width <= 760 ? Math.max : Math.min)(box.width / 1344, box.height / 752);
    return {
      x:box.left + 241 * fit,
      y:box.top + (box.height - 752 * fit) / 2 + 361.5 * fit,
      height:605 * fit
    };
  }

  function fallbackPoses() {
    const specimen = specimens[0];
    const pixels = Math.min(specimen.offsetHeight, specimen.offsetWidth * 863 / 365);
    const spread = Math.min(orbit.clientWidth * .30, 392);
    return specimens.map((_, index) => {
      const angle = index * Math.PI * 2 / specimens.length;
      const recession = (1 - Math.cos(angle)) * .5;
      return {
        x:Math.sin(angle) * spread, y:-recession * .068 * orbit.clientHeight,
        height:pixels * (1 - recession * .5), yaw:-Math.sin(angle) * 15,
        pitch:0, roll:Math.sin(angle) * 4,
        opacity:recession > .9 ? 0 : 1 - recession * .92
      };
    });
  }

  function render() {
    raf = 0;
    if (disposed || document.hidden) return;
    resize();
    const heroBox = hero.getBoundingClientRect();
    const stageBox = sticky.getBoundingClientRect();
    const headerHeight = header?.offsetHeight || 0;
    const heroVisible = heroBox.bottom > headerHeight && heroBox.top < height;
    const stageVisible = stageBox.bottom > headerHeight && stageBox.top < height;
    if (!heroVisible && !stageVisible) {
      canvas.hidden = true;
      canvas.dataset.sceneMode = 'offscreen';
      canvas.dataset.visibleModels = '0';
      return;
    }
    canvas.hidden = false;
    models.forEach(model => { model.group.visible = false; });
    const frame = stage.pureDepthFrame;
    const poses = frame?.poses?.length ? frame.poses : fallbackPoses();
    const orbitBox = orbit.getBoundingClientRect();
    const handoff = hero.pureVialHandoff;
    // A manual carousel selection can finish the handoff while the hero is
    // still above it. Use the stage's actual landing edge to choose the owner.
    const stageSeated = stageBox.top <= headerHeight + 2 || (frame?.progress || 0) > 0 || Boolean(frame?.manual);

    if (stageVisible) {
      models.forEach((model, index) => {
        if (index === 0 && (handoff || !stageSeated)) return;
        const pose = poses[index];
        if (!pose) return;
        const angle = (index - (frame?.current || 0)) * Math.PI * 2 / models.length;
        const depth = -(1 - Math.cos(angle)) * .55;
        position(model, orbitBox.left + orbitBox.width / 2 + pose.x,
          orbitBox.top + orbitBox.height / 2 + pose.y, pose.height,
          (pose.yaw || 0) * radians, (pose.pitch || 0) * radians,
          -(pose.roll || 0) * radians, depth, pose.opacity ?? 1);
      });
    }

    if (handoff) {
      const turn = smooth(.12, .98, handoff.progress);
      const arc = Math.sin(turn * Math.PI);
      position(models[0], handoff.x, handoff.y, handoff.height,
        Math.PI * (1 - turn), -.065 * arc, .075 * arc);
    } else if (!stageSeated && heroVisible) {
      const rest = heroRestPose();
      position(models[0], rest.x, rest.y, rest.height, Math.PI);
    }

    canvas.dataset.sceneMode = handoff ? 'handoff' : stageSeated ? 'carousel' : 'hero';
    canvas.dataset.heroYaw = (models[0].group.rotation.y / radians).toFixed(2);
    canvas.dataset.visibleModels = String(models.filter(model => model.group.visible).length);

    try {
      renderer.render(scene, camera);
      if (renderer.getContext().isContextLost()) return dispose();
      if (!ready) {
        ready = true;
        document.body.dataset.productSceneReady = 'true';
        document.body.dispatchEvent(new CustomEvent('pure:product-scene-ready', {detail:true}));
      }
    } catch (error) {
      console.warn('PURE product scene restored its image fallback.', error);
      dispose();
    }
  }

  try {
    renderer = new THREE.WebGLRenderer({canvas, alpha:true, antialias:true, powerPreference:'high-performance'});
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setClearColor(0x000000, 0);
    studio = createStudio(renderer);
    scene.environment = studio.environment.texture;
    addStudioLights(scene);
    specimens.forEach(specimen => {
      const model = createVial({...specimen.dataset, dark:true});
      const surfaces = new Set();
      model.group.traverse(child => {
        if (!child.isMesh) return;
        const list = Array.isArray(child.material) ? child.material : [child.material];
        for (const material of list) {
          // Rear positions recede in the orbit; the departing models become
          // fully opaque and retain their geometry until they leave the view.
          material.transparent = true;
          surfaces.add(material);
        }
      });
      model.surfaces = surfaces;
      scene.add(model.group);
      models.push(model);
    });
    document.body.append(canvas);
    canvas.addEventListener('webglcontextlost', contextLost);
    stage.addEventListener('pure:stage-frame', requestFrame);
    hero.addEventListener('pure:hero-handoff', requestFrame);
    window.addEventListener('scroll', requestFrame, {passive:true});
    window.addEventListener('resize', requestFrame, {passive:true});
    window.visualViewport?.addEventListener('resize', requestFrame, {passive:true});
    document.addEventListener('visibilitychange', visibilityChanged);
    if ('ResizeObserver' in window) {
      observer = new ResizeObserver(requestFrame);
      observer.observe(art);
      observer.observe(orbit);
    }
    document.fonts?.ready.then(requestFrame);
    requestFrame();
  } catch (error) {
    console.warn('PURE product scene could not initialize; image fallback retained.', error);
    dispose();
  }
  return dispose;
}
