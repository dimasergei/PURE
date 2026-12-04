import * as THREE from 'three';

// All three scenes share this physical product: a round glass shell, a raised
// metal closure, and a curved front label. Turning it away reveals bare glass.
export const VIAL_HEIGHT = 3.24;

export function createStudio(renderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x101011);
  const surfaces = [];
  function softbox(x, y, z, width, height, strength) {
    const geometry = new THREE.PlaneGeometry(width, height);
    const material = new THREE.MeshBasicMaterial({
      color:new THREE.Color(1, 1, 1).multiplyScalar(strength), side:THREE.DoubleSide
    });
    const panel = new THREE.Mesh(geometry, material);
    panel.position.set(x, y, z);
    panel.lookAt(0, 0, 0);
    room.add(panel);
    surfaces.push({geometry, material});
  }
  softbox(-4, 1.8, 3, 1.1, 7, 6);
  softbox(4, .8, 2, .55, 5.5, 6.5);
  softbox(0, 5, 1, 3.8, 2.3, 3.7);
  softbox(-1.2, .5, -4, 1.8, 5, 2.4);
  softbox(.5, -3.8, 2.5, 4, .8, 1.7);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let environment;
  try { environment = pmrem.fromScene(room, .025, .1, 25); }
  finally {
    pmrem.dispose();
    surfaces.forEach(({geometry, material}) => {geometry.dispose(); material.dispose();});
  }
  return {environment, dispose() {environment?.dispose();}};
}

export function addStudioLights(scene) {
  const lights = new THREE.Group();
  lights.add(new THREE.HemisphereLight(0xffffff, 0x101012, .7));
  const key = new THREE.DirectionalLight(0xffffff, 2.6);
  key.position.set(-3, 5, 5);
  lights.add(key);
  const edge = new THREE.DirectionalLight(0xffffff, 1.7);
  edge.position.set(4, 1, -3);
  lights.add(edge);
  const fill = new THREE.DirectionalLight(0xffffff, .36);
  fill.position.set(0, 0, 6);
  lights.add(fill);
  scene.add(lights);
  return lights;
}

export function createVial({name = 'NAD+', size = '500mg', sku = '', dark = true} = {}) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  const geometry = value => {geometries.add(value); return value;};
  const material = value => {materials.add(value); return value;};
  const texture = value => {textures.add(value); return value;};
  let disposed = false;
  const group = new THREE.Group();
  group.name = 'PURE ' + name + ' ' + size;
  const body = new THREE.Group();
  body.name = 'Glass vial';
  const cap = new THREE.Group();
  cap.name = 'Removable silver cap';
  cap.position.y = 1.38;

  const glass = material(new THREE.MeshPhysicalMaterial({
    color:dark ? 0x050507 : 0x9e9ea1,
    metalness:.08, roughness:.14, clearcoat:1, clearcoatRoughness:.1,
    transmission:dark ? .035 : .50, thickness:.22, ior:1.48,
    attenuationColor:new THREE.Color(dark ? 0x141416 : 0xd4d4d4),
    attenuationDistance:dark ? .42 : 4, envMapIntensity:1.2
  }));
  const rimGlass = material(new THREE.MeshPhysicalMaterial({
    color:0x333336, roughness:.09, metalness:.18, clearcoat:1,
    clearcoatRoughness:.06, envMapIntensity:1.4
  }));
  const brushing = document.createElement('canvas');
  brushing.width = brushing.height = 128;
  const brush = brushing.getContext('2d');
  if (brush) {
    for (let x = 0; x < 128; x++) {
      const shade = 116 + ((x * 73 + x * x * 11) % 25);
      brush.fillStyle = `rgb(${shade},${shade},${shade})`;
      brush.fillRect(x, 0, 1, 128);
    }
  }
  const grain = texture(new THREE.CanvasTexture(brushing));
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.repeat.set(6, 1);
  const aluminium = material(new THREE.MeshStandardMaterial({
    color:0xb8b9bb, metalness:1, roughness:.28, bumpMap:grain, bumpScale:.004
  }));
  const capTop = material(new THREE.MeshStandardMaterial({color:0x8e9093, metalness:.95, roughness:.36}));
  const capSeam = material(new THREE.MeshStandardMaterial({color:0x252529, metalness:.8, roughness:.28}));
  const rubber = material(new THREE.MeshStandardMaterial({color:0x17171a, roughness:.86}));

  const profile = [
    [0,-1.57],[.42,-1.57],[.51,-1.54],[.55,-1.47],[.555,-1.36],
    [.555,.54],[.55,.65],[.51,.76],[.43,.83],[.395,.87],
    [.395,1.01],[.43,1.04],[.43,1.09],[.35,1.11],
    [.30,1.11],[.30,.90]
  ];
  const shell = new THREE.Mesh(geometry(new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(...p)), 64)), glass);
  shell.name = 'Rounded glass body';
  body.add(shell);
  for (const [radius, thickness, y] of [[.502,.022,-1.49],[.398,.011,.90],[.40,.009,1.025],[.326,.022,1.10]]) {
    const ring = new THREE.Mesh(geometry(new THREE.TorusGeometry(radius, thickness, 8, 64)), rimGlass);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    body.add(ring);
  }
  const bottom = new THREE.Mesh(geometry(new THREE.CylinderGeometry(.45, .45, .035, 48)), rimGlass);
  bottom.position.y = -1.54;
  body.add(bottom);

  const capProfile = [[0,1.09],[.53,1.09],[.567,1.115],[.567,1.615],[.54,1.64],[0,1.64]];
  const closure = new THREE.Mesh(geometry(new THREE.LatheGeometry(capProfile.map(p => new THREE.Vector2(p[0], p[1] - 1.38)), 64)), aluminium);
  cap.add(closure);
  const top = new THREE.Mesh(geometry(new THREE.CylinderGeometry(.535, .55, .03, 64)), capTop);
  top.position.y = 1.655 - 1.38;
  cap.add(top);
  for (const y of [1.11,1.60]) {
    const seam = new THREE.Mesh(geometry(new THREE.TorusGeometry(.559, .008, 6, 64)), capSeam);
    seam.rotation.x = Math.PI / 2;
    seam.position.y = y - 1.38;
    cap.add(seam);
  }
  const stopper = new THREE.Mesh(geometry(new THREE.CylinderGeometry(.30, .30, .13, 48)), rubber);
  stopper.position.y = 1.085 - 1.38;
  cap.add(stopper);

  const surface = document.createElement('canvas');
  surface.width = surface.height = 1024;
  const ctx = surface.getContext('2d');
  const labelMap = texture(new THREE.CanvasTexture(surface));
  labelMap.colorSpace = THREE.SRGBColorSpace;
  labelMap.anisotropy = 4;
  function drawLabel() {
    if (!ctx || disposed) return;
    ctx.fillStyle = '#08080a';
    ctx.fillRect(0, 0, 1024, 1024);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fafafa';
    ctx.font = '850 232px "Archivo Obsidian", Archivo, Arial, sans-serif';
    ctx.fillText('PURE', 512, 315, 780);
    ctx.strokeStyle = '#434346';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(110, 415); ctx.lineTo(914, 415); ctx.stroke();
    ctx.font = '650 86px "Archivo Obsidian", Archivo, Arial, sans-serif';
    ctx.fillText(String(name), 512, 600, 770);
    ctx.fillStyle = '#e5e5e7';
    ctx.font = '500 64px "Archivo Obsidian", Archivo, Arial, sans-serif';
    ctx.fillText(String(size), 512, 710, 740);
    ctx.fillStyle = '#aaaab0';
    ctx.font = '500 29px "Archivo Obsidian", Archivo, Arial, sans-serif';
    ctx.fillText('LABORATORY RESEARCH ONLY', 512, 878, 780);
    ctx.font = '400 24px "Archivo Obsidian", Archivo, Arial, sans-serif';
    ctx.fillText(String(sku), 512, 948, 780);
    labelMap.needsUpdate = true;
  }
  drawLabel();
  document.fonts?.ready.then(drawLabel);
  const labelMaterial = material(new THREE.MeshStandardMaterial({
    map:labelMap, color:0xffffff, roughness:.55, metalness:.04,
    polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1
  }));
  // Cylinder zero is +Z. This front arc occupies 150 degrees, leaving the
  // opposite side completely unlettered when the hero starts at yaw PI.
  const label = new THREE.Mesh(geometry(new THREE.CylinderGeometry(.558, .558, 1.54, 48, 1, true, -1.31, 2.62)), labelMaterial);
  label.name = 'Curved front label';
  label.position.y = -.44;
  body.add(label);
  group.add(body, cap);
  group.userData.vialHeight = VIAL_HEIGHT;
  group.userData.product = {name:String(name), size:String(size), sku:String(sku)};

  return {group, cap, label, body, dispose() {
    if (disposed) return;
    disposed = true;
    geometries.forEach(value => value.dispose());
    materials.forEach(value => value.dispose());
    textures.forEach(value => value.dispose());
    group.removeFromParent();
  }};
}
