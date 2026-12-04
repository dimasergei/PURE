import * as THREE from 'three';
import { createVial, createStudio, addStudioLights, VIAL_HEIGHT } from './vial-model.js';

const TAU = Math.PI * 2;
const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, value) => {
  const t = clamp((value - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// All particle paths derive from their immutable seeds and the current scroll.
// There is no accumulated physics state to jump when scrolling back or seeking.
function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function roundedRectangle(width, height, radius) {
  const shape = new THREE.Shape();
  const x = -width / 2, y = -height / 2;
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return shape;
}

function createMembershipCard() {
  const group = new THREE.Group();
  group.name = 'PURE floating membership card';
  const geometries = [], materials = [], textures = [];
  let disposed = false;
  const geometry = value => (geometries.push(value), value);
  const material = value => (materials.push(value), value);
  const width = 3.25, height = 2.04, thickness = .055;
  const shellGeometry = geometry(new THREE.ExtrudeGeometry(roundedRectangle(width, height, .15), {
    depth:thickness, bevelEnabled:true, bevelSize:.019, bevelThickness:.018,
    bevelSegments:3, steps:1, curveSegments:12
  }));
  shellGeometry.translate(0, 0, -thickness / 2);
  const shell = material(new THREE.MeshPhysicalMaterial({
    color:0x101012, metalness:.64, roughness:.32, clearcoat:1,
    clearcoatRoughness:.12, envMapIntensity:1.3
  }));
  const edge = material(new THREE.MeshStandardMaterial({
    color:0x9b9b9f, metalness:1, roughness:.23, envMapIntensity:1.6
  }));
  group.add(new THREE.Mesh(shellGeometry, [shell, edge]));
  const redraws = [];
  for (const back of [false, true]) {
    const canvas = document.createElement('canvas');
    canvas.width = 1536; canvas.height = 960;
    const ctx = canvas.getContext('2d');
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    textures.push(texture);
    const draw = () => {
      if (!ctx || disposed) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(0, 0, canvas.width, canvas.height, 66);
      ctx.clip();
      const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      gradient.addColorStop(0, '#151517');
      gradient.addColorStop(.35, '#262629');
      gradient.addColorStop(.68, '#0b0b0d');
      gradient.addColorStop(1, '#161618');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (let x = 0; x < canvas.width; x += 3) {
        ctx.fillStyle = x % 9 ? '#ffffff02' : '#ffffff04';
        ctx.fillRect(x, 0, 1, canvas.height);
      }
      ctx.textAlign = 'left';
      ctx.fillStyle = '#f5f5f4';
      ctx.font = `${back ? 660 : 820} ${back ? 118 : 276}px "Archivo Obsidian", Archivo, Arial, sans-serif`;
      ctx.fillText('PURE', 122, back ? 217 : 368, 1170);
      ctx.strokeStyle = '#6c6c71';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(126, back ? 304 : 478); ctx.lineTo(1406, back ? 304 : 478); ctx.stroke();
      ctx.fillStyle = '#d7d7d9';
      ctx.font = '500 38px "Archivo Obsidian", Archivo, Arial, sans-serif';
      ctx.fillText(back ? 'PURE PEARL LABS' : 'PARTNER MEMBERSHIP', 128, back ? 402 : 687);
      ctx.fillStyle = '#99999f';
      ctx.font = '400 28px "Archivo Obsidian", Archivo, Arial, sans-serif';
      ctx.fillText(back ? 'RESEARCH. CONNECTED.' : 'PURE PEARL LABS', 128, back ? 464 : 755);
      if (back) {
        ctx.fillStyle = '#050506';
        ctx.fillRect(0, 568, 1536, 146);
        ctx.fillStyle = '#929296';
        ctx.font = '400 24px "Archivo Obsidian", Archivo, Arial, sans-serif';
        ctx.fillText('LABORATORY RESEARCH', 128, 828);
      } else {
        ctx.strokeStyle = '#aaaab1'; ctx.lineWidth = 2;
        for (let r = 0; r < 4; r++) {
          ctx.beginPath(); ctx.ellipse(1300, 714, 46 + r * 11, 46 + r * 11, 0, 0, TAU); ctx.stroke();
        }
      }
      ctx.restore();
      texture.needsUpdate = true;
    };
    draw(); redraws.push(draw);
    const face = new THREE.Mesh(geometry(new THREE.PlaneGeometry(width, height)), material(new THREE.MeshStandardMaterial({
      map:texture, color:0xffffff, metalness:.40, roughness:.43,
      alphaTest:.5, envMapIntensity:1.1
    })));
    face.position.z = (thickness / 2 + .019) * (back ? -1 : 1);
    if (back) face.rotation.y = Math.PI;
    group.add(face);
  }
  document.fonts?.ready.then(() => redraws.forEach(draw => draw()));
  return {group, width, height, dispose() {
    if (disposed) return;
    disposed = true;
    geometries.forEach(value => value.dispose());
    materials.forEach(value => value.dispose());
    textures.forEach(value => value.dispose());
    group.removeFromParent();
  }};
}

function createPowder(count) {
  const random = seededRandom(0x50e7a1);
  const seeds = Array.from({length:count}, (_, index) => ({
    x:random(), y:random(), depth:random(), phase:random() * TAU,
    release:.13 + random() * .62, spread:.18 + random() * .32,
    angle:random() * TAU, tube:random() * TAU,
    radius:.76 + random() * .20, thickness:.08 + random() * .10,
    scatterX:(random() - .5) * 2.4,
    scatterY:(random() - .5) * 2.1,
    scatterZ:(random() - .5) * 700,
    size:1.15 + random() * 1.9,
    brightness:.22 + random() * .36,
    star:index % 37 === 0 ? 1 : 0
  }));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aOpacity', new THREE.BufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aStar', new THREE.BufferAttribute(new Float32Array(seeds.map(seed => seed.star)), 1));
  const material = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, depthTest:false, blending:THREE.AdditiveBlending,
    uniforms:{uDpr:{value:1}, uCameraDistance:{value:1000}, uGather:{value:0}},
    vertexShader:`
      attribute float aOpacity;
      attribute float aSize;
      attribute float aStar;
      uniform float uDpr;
      uniform float uCameraDistance;
      varying float vOpacity;
      varying float vStar;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * uDpr * uCameraDistance / max(1.0, -mv.z), 1.0, 28.0);
        vOpacity = aOpacity;
        vStar = aStar;
      }
    `,
    fragmentShader:`
      uniform float uGather;
      varying float vOpacity;
      varying float vStar;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float r = length(p);
        if (r > 0.5 || vOpacity < 0.002) discard;
        float core = exp(-r * r * 22.0);
        float rays = exp(-abs(p.x) * 65.0 - abs(p.y) * 7.5)
                   + exp(-abs(p.y) * 65.0 - abs(p.x) * 7.5);
        float shape = mix(core, core * 0.36 + rays * 0.64, vStar * (1.0 - uGather));
        float alpha = shape * (1.0 - smoothstep(0.39, 0.5, r)) * vOpacity;
        gl_FragColor = vec4(vec3(0.94, 0.955, 1.0), alpha);
      }
    `
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'Continuous spilled powder';
  points.frustumCulled = false;
  points.renderOrder = -1;
  return {points, seeds, geometry, material, dispose() {geometry.dispose(); material.dispose(); points.removeFromParent();}};
}

/** Mount the shared scroll story; returning null leaves every static fallback intact. */
export function mountStoryScene() {
  const main = document.querySelector('#ob-main');
  const catalog = document.querySelector('#catalog');
  const bulk = document.querySelector('#bulk-orders');
  const ringAnchor = bulk?.querySelector('.pg-field-anchor');
  const subscribe = document.querySelector('#subscribe');
  const partner = document.querySelector('#partner');
  const cardStage = partner?.querySelector('.obc-card-stage');
  const cardCaption = partner?.querySelector('.obc-card-caption');
  if (!main || !catalog || !ringAnchor || !subscribe || !partner || !cardStage || main.dataset.storyReady === 'true') return null;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData) return null;

  const canvas = document.createElement('canvas');
  canvas.className = 'ob-story-scene';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.setAttribute('role', 'presentation');
  let renderer, studio, vial, card, powder, observer;
  let disposed = false, ready = false, raf = 0, lastRender = 0;
  let width = 1, height = 1, scrollDirty = true, sizeDirty = true;
  let cardFloating = false, cardFloatWeight = 0, active = false, shaderFailed = false;
  let scene, camera;
  const neck = new THREE.Vector3(), capPosition = new THREE.Vector3();
  const turn = new THREE.Euler(), orientation = new THREE.Quaternion();
  const ringTurn = new THREE.Euler(), ringOrientation = new THREE.Quaternion();
  const grain = new THREE.Vector3();
  const savedCardPosition = new THREE.Vector3(), savedCardRotation = new THREE.Euler();

  function setReady(value) {
    if (ready === value) return;
    ready = value;
    if (value) main.dataset.storyReady = 'true';
    else {
      delete main.dataset.storyReady;
      delete main.dataset.storyChapter;
      delete main.dataset.storyProgress;
    }
    main.dispatchEvent(new CustomEvent('pure:story-ready', {bubbles:true, detail:{ready:value}}));
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onResize);
    window.visualViewport?.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVisibility);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    observer?.disconnect();
    setReady(false);
    canvas.remove();
    powder?.dispose();
    vial?.cap.removeFromParent();
    vial?.dispose();
    card?.dispose();
    studio?.dispose();
    renderer?.dispose();
  }
  function requestFrame() {
    if (!disposed && !document.hidden && !raf) raf = requestAnimationFrame(frame);
  }
  function onScroll() {scrollDirty = true; requestFrame();}
  function onResize() {sizeDirty = true; scrollDirty = true; requestFrame();}
  function onVisibility() {
    if (document.hidden) {cancelAnimationFrame(raf); raf = 0;}
    else {scrollDirty = true; requestFrame();}
  }
  function onContextLost(event) {event.preventDefault(); dispose();}

  function resize() {
    width = Math.max(1, window.innerWidth);
    height = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, width < 700 ? 1.35 : 1.75);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.position.z = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    camera.updateProjectionMatrix();
    powder.material.uniforms.uDpr.value = dpr;
    powder.material.uniforms.uCameraDistance.value = camera.position.z;
    sizeDirty = false;
  }

  function bottlePose(progress, target = null) {
    const mobile = width < 700;
    const objectHeight = mobile ? clamp(width * .37, 126, 190) : clamp(height * .41, 192, 326);
    // DOM coordinates are pixels at z=0. Compensate for the physical object's
    // positive depth so its projected center and size still match the anchor.
    const projection = (camera.position.z - 40) / camera.position.z;
    const scale = objectHeight / VIAL_HEIGHT * projection;
    const x = width * (mobile ? .77 : .82) - width * .18 * progress + Math.sin(progress * Math.PI) * width * .035;
    const y = mix(-objectHeight * .95, height + objectHeight * 1.35, progress);
    turn.set(-.24 + progress * .72, Math.PI + progress * Math.PI * 1.55, -.15 + progress * Math.PI * 1.22);
    orientation.setFromEuler(turn);
    if (target) {
      target.position.set((x - width / 2) * projection, (height / 2 - y) * projection, 40);
      target.quaternion.copy(orientation);
      target.scale.setScalar(scale);
    }
    neck.set(0, 1.105, 0).multiplyScalar(scale).applyQuaternion(orientation);
    neck.x += (x - width / 2) * projection;
    neck.y += (height / 2 - y) * projection;
    neck.z += 40;
    return scale;
  }

  function updateScene() {
    const catalogRect = catalog.getBoundingClientRect();
    const ringRect = ringAnchor.getBoundingClientRect();
    const subscribeRect = subscribe.getBoundingClientRect();
    const partnerRect = partner.getBoundingClientRect();
    const cardRect = cardStage.getBoundingClientRect();
    const scroll = window.scrollY;
    active = catalogRect.top < height * 1.12 && partnerRect.bottom > -height * .1;
    canvas.dataset.active = String(active);
    if (!active) {
      powder.points.visible = vial.group.visible = vial.cap.visible = card.group.visible = false;
      cardFloating = false;
      return;
    }

    const pour = clamp((height * .95 - catalogRect.top) / (height * 1.48));
    const ringPass = clamp((height * .95 - ringRect.top) / (height * .95 + ringRect.height * .6));
    const gather = smooth(0, .42, ringPass);
    const scatter = smooth(.72, 1, ringPass);
    const afterRing = 1 - smooth(height * 1.25, height * .42, subscribeRect.top);
    // The molecule panel keeps its own artwork. This field is already clear
    // before the card's entrance, leaving a clean visual handoff.
    const beforeCard = 1 - smooth(height * 1.5, height * .95, partnerRect.top);
    const fieldOpacity = afterRing * beforeCard;
    powder.points.visible = fieldOpacity > .001 && pour > .01 && scatter < .999;
    powder.material.uniforms.uGather.value = gather;

    const bottleVisible = pour > .001 && pour < .999;
    vial.group.visible = vial.cap.visible = bottleVisible;
    if (bottleVisible) {
      const scale = bottlePose(pour, vial.group);
      const release = smooth(.10, .38, pour);
      capPosition.set(0, 1.38, 0).multiplyScalar(scale).applyQuaternion(orientation).add(vial.group.position);
      capPosition.x += width * .15 * release;
      capPosition.y += height * (.16 * Math.sin(release * Math.PI) - .20 * release * release);
      vial.cap.position.copy(capPosition);
      vial.cap.scale.setScalar(scale);
      vial.cap.quaternion.copy(orientation);
      vial.cap.rotateX(release * Math.PI * 2.3);
      vial.cap.rotateZ(release * Math.PI * 1.8);
    }

    const ringX = ringRect.left + ringRect.width * .51 - width / 2;
    const ringScreenY = mix(ringRect.top + ringRect.height * .5, clamp(ringRect.top + ringRect.height * .5, height * .32, height * .70), gather);
    const ringY = height / 2 - ringScreenY;
    const ringRadius = Math.min(ringRect.width * .39, ringRect.height * .57, height * .30);
    const ringSpin = ringPass * TAU * 1.08;
    ringTurn.set(1.17 - smooth(.42, .8, ringPass) * .51, .12 + ringPass * .36, -.30 + ringPass * .18);
    ringOrientation.setFromEuler(ringTurn);
    const positions = powder.geometry.attributes.position.array;
    const opacities = powder.geometry.attributes.aOpacity.array;
    const sizes = powder.geometry.attributes.aSize.array;
    const travel = Math.max(0, height * .95 - catalogRect.top);
    // Freeze the circulating field at the first gather frame. Its wrap points
    // stay offscreen instead of jumping through the visible, shrinking ring.
    const fieldTravel = Math.min(travel, Math.max(0, ringRect.top - catalogRect.top));
    const fieldHeight = height * 1.3;
    for (let i = 0; i < powder.seeds.length; i++) {
      const seed = powder.seeds[i];
      const born = smooth(seed.release, Math.min(.98, seed.release + seed.spread), pour);
      // A broad quiet center keeps the catalog's products and type readable.
      const fieldX = (seed.x - .5) * width * 1.12 + Math.sin(seed.phase + fieldTravel * .00022) * 21;
      const wrapped = ((seed.y * fieldHeight - fieldTravel * (.07 + seed.depth * .07)) % fieldHeight + fieldHeight) % fieldHeight;
      const fieldY = height * .65 - wrapped;
      const fieldZ = -180 + seed.depth * 130;
      bottlePose(seed.release);
      const sourceX = neck.x, sourceY = neck.y, sourceZ = neck.z;
      const spread = born * born * (3 - 2 * born);
      let x = mix(sourceX, fieldX, spread);
      let y = mix(sourceY, fieldY, spread);
      let z = mix(sourceZ, fieldZ, spread);
      const theta = seed.angle + ringSpin;
      const radius = seed.radius + Math.cos(seed.tube) * seed.thickness;
      grain.set(Math.cos(theta) * radius, Math.sin(seed.tube) * seed.thickness * .64, Math.sin(theta) * radius);
      grain.multiplyScalar(ringRadius).applyQuaternion(ringOrientation);
      const torusX = grain.x + ringX;
      const torusY = grain.y + ringY;
      const torusZ = grain.z - 30;
      x = mix(x, torusX, gather);
      y = mix(y, torusY, gather);
      z = mix(z, torusZ, gather);
      const explosion = scatter * scatter;
      x += (seed.scatterX * width + grain.x * 1.4) * explosion;
      y += (seed.scatterY * height + grain.y * 1.4) * explosion;
      z += seed.scatterZ * explosion;
      const at = i * 3;
      positions[at] = x; positions[at + 1] = y; positions[at + 2] = z;
      const central = 1 - Math.exp(-Math.pow(fieldX / (width * .24), 2));
      const quiet = mix(.48 + central * .52, 1, gather);
      const brightness = seed.brightness * mix(1, 1.65, gather);
      const reveal = smooth(seed.release, seed.release + .028, pour);
      opacities[i] = brightness * quiet * reveal * fieldOpacity * (1 - smooth(.15, 1, scatter));
      sizes[i] = mix(seed.size + seed.star * 8.5, seed.size * .83, gather);
    }
    powder.geometry.attributes.position.needsUpdate = true;
    powder.geometry.attributes.aOpacity.needsUpdate = true;
    powder.geometry.attributes.aSize.needsUpdate = true;

    const fall = clamp((height * .94 - cardRect.top) / (height * .64));
    card.group.visible = fall > .001 && cardRect.bottom > -40 && cardRect.top < height;
    cardFloatWeight = smooth(.88, 1, fall);
    cardFloating = card.group.visible && cardFloatWeight > 0;
    if (card.group.visible) {
      const captionTop = cardCaption?.getBoundingClientRect().top;
      const openHeight = Number.isFinite(captionTop) && captionTop > cardRect.top
        ? Math.max(110, captionTop - cardRect.top - 12)
        : cardRect.height * .56;
      // Reserve the full text/click target area beneath the tilted card. Its
      // rotated outline is taller than its front-face aspect ratio alone.
      const cardWidth = Math.min(cardRect.width * (width < 700 ? .80 : .76), 515, openHeight / .79 * .92);
      const cardHeight = cardWidth * card.height / card.width;
      const projection = (camera.position.z - 50) / camera.position.z;
      const scale = cardWidth / card.width * projection;
      const landX = cardRect.left + cardRect.width * .5;
      const landY = cardRect.top + Math.min(cardRect.height * (width < 700 ? .28 : .29), openHeight * .48);
      const ease = smooth(0, 1, fall);
      const startY = -cardHeight * 1.12 - fall * height * .64;
      const x = landX + width * .14 * (1 - ease) * Math.sin(fall * Math.PI * 1.15 + .6);
      const y = mix(startY, landY, ease);
      card.group.position.set((x - width / 2) * projection, (height / 2 - y) * projection, 50);
      card.group.scale.setScalar(scale);
      card.group.rotation.set(mix(Math.PI * 1.95, -.19, ease), mix(-Math.PI * 1.4, .18, ease), mix(.88, -.16, ease));
      savedCardPosition.copy(card.group.position);
      savedCardRotation.copy(card.group.rotation);
    }
    const chapter = fall > 0 ? (fall < 1 ? 'card-fall' : 'card-float') : scatter > 0 ? 'scatter' : gather >= .999 ? 'ring' : gather > .001 ? 'gather' : pour < 1 ? 'pour' : 'catalog';
    main.dataset.storyChapter = chapter;
    main.dataset.storyProgress = (fall > 0 ? fall : ringPass > 0 ? ringPass : pour).toFixed(3);
    canvas.dataset.pour = pour.toFixed(3);
    canvas.dataset.gather = gather.toFixed(3);
    canvas.dataset.scatter = scatter.toFixed(3);
    canvas.dataset.card = fall.toFixed(3);
  }

  function frame(time) {
    raf = 0;
    if (disposed || document.hidden) return;
    // Idle floating is capped; scroll and resize always render immediately.
    if (!scrollDirty && !sizeDirty && time - lastRender < 34) {requestFrame(); return;}
    try {
      if (sizeDirty) resize();
      if (scrollDirty) {updateScene(); scrollDirty = false;}
      if (cardFloating) {
        card.group.position.copy(savedCardPosition);
        card.group.rotation.copy(savedCardRotation);
        card.group.position.y += Math.sin(time * .00065) * 4 * cardFloatWeight;
        card.group.rotation.x += Math.sin(time * .00043) * .022 * cardFloatWeight;
        card.group.rotation.y += Math.sin(time * .00054) * .035 * cardFloatWeight;
      }
      renderer.render(scene, camera);
      if (shaderFailed) throw new Error('Story shader did not compile');
      setReady(true);
      lastRender = time;
      if (active && cardFloating) requestFrame();
    } catch (error) {
      console.warn('[PURE story] Static artwork restored.', error);
      dispose();
    }
  }

  try {
    renderer = new THREE.WebGLRenderer({canvas, alpha:true, antialias:true, powerPreference:'low-power'});
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.debug.onShaderError = () => {shaderFailed = true;};
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(35, 1, 1, 12000);
    studio = createStudio(renderer);
    scene.environment = studio.environment.texture;
    addStudioLights(scene);
    vial = createVial({name:'PURE', size:'', dark:true});
    vial.label.visible = false;
    vial.group.remove(vial.cap);
    scene.add(vial.group, vial.cap);
    card = createMembershipCard();
    scene.add(card.group);
    const constrained = window.innerWidth < 700 || (navigator.deviceMemory && navigator.deviceMemory < 4);
    powder = createPowder(constrained ? 1280 : 2360);
    scene.add(powder.points);
    main.append(canvas);
    canvas.addEventListener('webglcontextlost', onContextLost);
    window.addEventListener('scroll', onScroll, {passive:true});
    window.addEventListener('resize', onResize, {passive:true});
    window.visualViewport?.addEventListener('resize', onResize, {passive:true});
    document.addEventListener('visibilitychange', onVisibility);
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(onScroll);
      [catalog, bulk, ringAnchor, subscribe, partner, cardStage].forEach(element => observer.observe(element));
    }
    // Synchronous first render makes the ready flag an actual renderer result,
    // not a feature-detection promise. Legacy art stays until this succeeds.
    frame(performance.now());
    return disposed ? null : dispose;
  } catch (error) {
    console.warn('[PURE story] Static artwork retained.', error);
    dispose();
    return null;
  }
}
