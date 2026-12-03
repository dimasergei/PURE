import * as THREE from 'three';

// A real, independently rendered product hero. Pointer and horizontal touch
// gestures rotate physical geometry while vertical gestures keep page scrolling.
export function mountDepthHero(hero, {signal} = {}) {
  const stage = hero;
  const orbit = stage.querySelector('.ob-hero-prop');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (!orbit || signal?.aborted || reduced.matches || navigator.connection?.saveData) return null;
  const canvas = document.createElement('canvas');
  canvas.className = 'ob-depth-hero';
  canvas.setAttribute('aria-hidden', 'true');
  let disposed = false, ready = false, visible = false, frame = 0, last = 0;
  let width = 0, height = 0, lost = false;
  let context, renderer, scene, environment, resizeObserver, observer, key;
  const geometries = new Set(), materials = new Set(), textures = new Set();
  const cleanupListeners = [];
  const listen = (target, type, listener, options) => {
    target.addEventListener(type, listener, options);
    cleanupListeners.push(() => target.removeEventListener(type, listener, options));
  };
  const release = value => { try { value?.dispose(); } catch {} };
  const geometry = value => { geometries.add(value); return value; };
  const material = value => { materials.add(value); return value; };
  const texture = value => { textures.add(value); return value; };
  const pointer = { x: 0, y: 0, targetX: 0, targetY: 0, yaw: 0, targetYaw: 0 };
  let drag = null, scroll = 0;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  try {
    context = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
    if (!context) throw new Error('WebGL2 unavailable');
    renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
    renderer.setPixelRatio(1);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, .1, 45);
    camera.position.set(0, .22, 8);
    camera.lookAt(0, 0, 0);
    // A small studio environment supplies coherent reflected light on every
    // surface. No remote HDR, model, image or font request is made by this scene.
    const room = new THREE.Scene();
    room.background = new THREE.Color(0x141414);
    function softbox(x, y, z, w, h, intensity) {
      const light = new THREE.Mesh(
        geometry(new THREE.PlaneGeometry(w, h)),
        material(new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(intensity), side: THREE.DoubleSide }))
      );
      light.position.set(x, y, z);
      light.lookAt(0, .1, 0);
      room.add(light);
    }
    softbox(-4, 2.5, 3, 2.3, 6, 5.5);
    softbox(4, 1, 2, .65, 5, 6.5);
    softbox(0, 6, 1, 4, 3, 3.2);
    softbox(-1, 0, -4, 3, 4, 2.2);
    function rebuildEnvironment() {
      const pmrem = new THREE.PMREMGenerator(renderer);
      let next;
      try { next = pmrem.fromScene(room, .035, .1, 25); }
      finally { pmrem.dispose(); }
      release(environment);
      environment = next;
      scene.environment = environment.texture;
    }
    rebuildEnvironment();
    scene.environmentIntensity = 1.1;

    scene.add(new THREE.HemisphereLight(0xffffff, 0x161616, 1.3));
    key = new THREE.DirectionalLight(0xffffff, 3.1);
    key.position.set(-3, 5, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(512, 512);
    Object.assign(key.shadow.camera, { left: -6, right: 6, top: 4, bottom: -4, near: .1, far: 18 });
    key.shadow.normalBias = .025;
    key.shadow.bias = -.0004;
    key.shadow.radius = 3;
    scene.add(key);
    const edge = new THREE.DirectionalLight(0xffffff, 2);
    edge.position.set(4, 1, -3);
    scene.add(edge);
    const fill = new THREE.DirectionalLight(0xffffff, .6);
    fill.position.set(0, 0, 5);
    scene.add(fill);

    const floor = new THREE.Mesh(geometry(new THREE.PlaneGeometry(30, 30)), material(new THREE.ShadowMaterial({ opacity: .32 })));
    floor.rotation.x = -Math.PI/2;
    floor.position.y = -1.67;
    floor.receiveShadow = true;
    scene.add(floor);
    const glass = material(new THREE.MeshPhysicalMaterial({
      color: 0xeaeae6, metalness: .08, roughness: .12, transmission: .75,
      thickness: .23, ior: 1.48, clearcoat: .9, clearcoatRoughness: .1,
      attenuationColor: new THREE.Color(0xd1d1cd), attenuationDistance: 5,
      envMapIntensity: 1.4
    }));
    const brushing=document.createElement('canvas'); brushing.width=128; brushing.height=128;
    const brushingContext=brushing.getContext('2d');
    for(let x=0;x<128;x++) {
      const shade=116+((x*73+x*x*11)%25);
      brushingContext.fillStyle=`rgb(${shade},${shade},${shade})`;
      brushingContext.fillRect(x,0,1,128);
    }
    const grain=texture(new THREE.CanvasTexture(brushing));
    grain.wrapS=grain.wrapT=THREE.RepeatWrapping; grain.repeat.set(5,1);
    const aluminium = material(new THREE.MeshStandardMaterial({ color: 0xb6b6b4, metalness: 1, roughness: .29, bumpMap:grain, bumpScale:.008 }));
    const darkMetal = material(new THREE.MeshStandardMaterial({ color: 0x1a1a1a, metalness: .7, roughness: .31 }));
    const stopperMaterial = material(new THREE.MeshStandardMaterial({ color: 0x242424, roughness: .86 }));
    const powderMaterial = material(new THREE.MeshStandardMaterial({ color: 0xdedfdc, roughness: .95 }));
    const profile = [
      [0, -1.57], [.40, -1.57], [.49, -1.55], [.54, -1.49], [.565, -1.39],
      [.565, .43], [.558, .53], [.53, .62], [.46, .72], [.36, .82],
      [.343, .88], [.343, 1.05], [.385, 1.08], [.385, 1.13], [.32, 1.15]
    ];
    const bodyGeometry = geometry(new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(...p)), 64));
    const baseGeometry = geometry(new THREE.CylinderGeometry(.465, .45, .095, 48));
    const labelGeometry = geometry(new THREE.CylinderGeometry(.57, .57, 1.44, 64, 1, true));
    const capGeometry = geometry(new THREE.LatheGeometry([
      [0, 1.09], [.42, 1.09], [.48, 1.12], [.485, 1.36], [.46, 1.40], [0, 1.40]
    ].map(p => new THREE.Vector2(...p)), 64));
    const topGeometry = geometry(new THREE.LatheGeometry([
      [0, 1.40], [.45, 1.40], [.51, 1.43], [.51, 1.51], [.48, 1.55], [0, 1.55]
    ].map(p => new THREE.Vector2(...p)), 64));
    const stopperGeometry = geometry(new THREE.CylinderGeometry(.345, .345, .12, 48));
    const seamGeometry = geometry(new THREE.TorusGeometry(.481, .009, 6, 64));
    const bottomGeometry = geometry(new THREE.TorusGeometry(.502, .022, 8, 64));

    function labelFor(data) {
      const surface = document.createElement('canvas');
      surface.width = 1024;
      surface.height = 512;
      const ctx = surface.getContext('2d');
      ctx.fillStyle = '#080808';
      ctx.fillRect(0, 0, 1024, 512);
      // The center third of the cylindrical label faces the camera.
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f4f4f3';
      ctx.font = '850 114px "Archivo Obsidian", Arial, sans-serif';
      ctx.fillText('PURE', 512, 157, 350);
      ctx.font = '650 44px "Archivo Obsidian", Arial, sans-serif';
      ctx.fillText(data.name, 512, 320, 340);
      ctx.fillStyle = '#cececa';
      ctx.font = '400 19px "Archivo Obsidian", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('RESEARCH USE ONLY', 344, 414, 222);
      ctx.textAlign = 'right';
      ctx.fillText(data.size, 680, 414, 94);
      ctx.strokeStyle = '#898986';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(574, 388); ctx.lineTo(574, 428); ctx.stroke();
      ctx.fillStyle = '#a0a09c';
      ctx.textAlign = 'center';
      ctx.font = '400 16px "Archivo Obsidian", Arial, sans-serif';
      ctx.fillText(data.sku || '', 116, 403, 150);
      const map = texture(new THREE.CanvasTexture(surface));
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
      return material(new THREE.MeshStandardMaterial({ map, roughness: .55, metalness: .08 }));
    }
    const models = [document.querySelector('.ob-showcase [data-specimen]') || {dataset:{name:'NAD+',size:'500mg'}}].map(item => {
      const group = new THREE.Group();
      const body = new THREE.Group();
      const shell = new THREE.Mesh(bodyGeometry, glass);
      shell.castShadow = true;
      body.add(shell);
      const powder = new THREE.Mesh(baseGeometry, powderMaterial);
      powder.position.y = -1.39;
      body.add(powder);
      const label = new THREE.Mesh(labelGeometry, labelFor(item.dataset));
      label.position.y = -.38;
      label.rotation.y = Math.PI;
      label.castShadow = true;
      body.add(label);
      const bottom = new THREE.Mesh(bottomGeometry, glass);
      bottom.rotation.x = Math.PI/2;
      bottom.position.y = -1.49;
      body.add(bottom);
      const cap = new THREE.Group();
      for (const [shape, coating] of [[capGeometry, aluminium], [topGeometry, darkMetal]]) {
        const mesh = new THREE.Mesh(shape, coating);
        mesh.castShadow = true;
        cap.add(mesh);
      }
      for (const y of [1.15, 1.34]) {
        const seam = new THREE.Mesh(seamGeometry, darkMetal);
        seam.rotation.x = Math.PI/2;
        seam.position.y = y;
        cap.add(seam);
      }
      const stopper = new THREE.Mesh(stopperGeometry, stopperMaterial);
      stopper.position.y = 1.08;
      group.add(body, stopper, cap);
      scene.add(group);
      return { group, body, stopper, cap };
    });
    orbit.append(canvas);

    function resize() {
      width = orbit.clientWidth;
      height = orbit.clientHeight;
      if (width < 2 || height < 2) return;
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, innerWidth < 760 ? 1.25 : 1.5, Math.sqrt(1800000/(width*height))));
      renderer.setSize(width, height, false);
      camera.aspect = width/height;
      // Fit to both axes, matching the photographed fallback's mobile silhouette.
      const desiredHeight = Math.min(height*.87, width*.89*2.35);
      camera.fov = 2*Math.atan((3.35*height/Math.max(1, desiredHeight))/(2*8))*180/Math.PI;
      camera.updateProjectionMatrix();
      schedule();
    }
    function schedule() {
      if (ready && visible && !document.hidden && !lost && !disposed && !frame) frame = requestAnimationFrame(draw);
    }
    function draw(now) {
      frame = 0;
      if (disposed || lost || !visible || document.hidden || width < 2 || height < 2) return;
      const elapsed = Math.min((now-(last || now-16.7))/1000, .05);
      last = now;
      const blend = 1-Math.exp(-elapsed*11);
      pointer.x += (pointer.targetX-pointer.x)*blend;
      pointer.y += (pointer.targetY-pointer.y)*blend;
      pointer.yaw += (pointer.targetYaw-pointer.yaw)*blend;
      const model=models[0];
      model.group.rotation.set(-.025+pointer.y*.12,.12+pointer.yaw+pointer.x*.22+scroll*.2,-.16-pointer.x*.035+scroll*.055);
      model.group.position.set(pointer.x*.045,scroll*.13,0);
      camera.position.set(pointer.x*.16,.18+pointer.y*.10,8);
      camera.lookAt(0,0,0);
      key.position.x=-3+pointer.x*1.1;
      edge.position.z=-3+pointer.x*.7;
      canvas.style.setProperty('--ob-depth-opacity', '1');
      try { renderer.render(scene, camera); }
      catch { destroy(); return; }
      if (!context.isContextLost() && stage.dataset.depthReady !== 'true') stage.dataset.depthReady = 'true';
      if (Math.abs(pointer.x-pointer.targetX)+Math.abs(pointer.y-pointer.targetY)+Math.abs(pointer.yaw-pointer.targetYaw) > .001) schedule();
      else last = 0;
    }
    const updateScroll=()=>{
      const rect=stage.getBoundingClientRect();
      scroll=clamp(-rect.top/Math.max(1,rect.height),0,1);
      schedule();
    };
    const withinArt=event=>{
      const rect=orbit.getBoundingClientRect();
      return event.clientX>=rect.left && event.clientX<=rect.right && event.clientY>=rect.top && event.clientY<=rect.bottom;
    };
    const onDown=event=>{
      if(!event.isPrimary || event.button!==0 || event.target.closest('a,button,input,select,textarea') || !withinArt(event)) return;
      drag={id:event.pointerId,x:event.clientX,y:event.clientY,yaw:pointer.targetYaw,horizontal:false};
    };
    const onPointer=event=>{
      if(event.pointerId===drag?.id) {
        const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
        if(!drag.horizontal) {
          if(Math.max(Math.abs(dx),Math.abs(dy))<8) return;
          if(Math.abs(dy)>Math.abs(dx)){drag=null;return;}
          drag.horizontal=true;
          stage.setPointerCapture(event.pointerId);
        }
        pointer.targetYaw=drag.yaw+dx/Math.max(160,orbit.clientWidth)*Math.PI*1.3;
        pointer.targetY=clamp(dy/Math.max(100,orbit.clientHeight),-.8,.8);
        schedule();return;
      }
      if(event.pointerType==='touch' || reduced.matches || !withinArt(event)) return;
      const box=orbit.getBoundingClientRect();
      pointer.targetX=clamp((event.clientX-box.left)/Math.max(1,box.width)*2-1,-1,1);
      pointer.targetY=clamp((event.clientY-box.top)/Math.max(1,box.height)*2-1,-1,1);
      schedule();
    };
    const onEnd=event=>{
      if(event.pointerId!==drag?.id)return;
      if(stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
      drag=null;pointer.targetY=0;schedule();
    };
    const onTurn=event=>{
      const direction=Number(event.detail?.direction);
      if(direction!==-1&&direction!==1)return;
      pointer.targetYaw+=direction*Math.PI/6;
      schedule();
    };
    const onLeave=()=>{
      if(!drag?.horizontal){drag=null;pointer.targetX=pointer.targetY=0;schedule();}
    };
    const onVisibility = () => {
      if (document.hidden && frame) { cancelAnimationFrame(frame); frame = 0; last = 0; }
      else schedule();
    };
    const onLost = event => {
      event.preventDefault(); lost = true;
      stage.removeAttribute('data-depth-ready');
      canvas.style.setProperty('--ob-depth-opacity', '0');
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
    const onRestored = () => {
      if (disposed) return;
      try {
        // Buffer/Canvas textures can be re-uploaded, but the PMREM render
        // target has no CPU copy; regenerate its reflected studio lighting.
        rebuildEnvironment();
        renderer.compile(scene, camera);
        lost = false;
        last = 0;
        resize();
        schedule();
      } catch { destroy(); }
    };
    listen(stage, 'pointerdown', onDown);
    listen(stage, 'pointermove', onPointer, {passive:true});
    listen(stage, 'pointerup', onEnd);
    listen(stage, 'pointercancel', onEnd);
    listen(stage, 'lostpointercapture', onEnd);
    listen(stage, 'pointerleave', onLeave, {passive:true});
    listen(stage, 'pure:hero-turn', onTurn);
    listen(window, 'scroll', updateScroll, {passive:true});
    updateScroll();
    listen(document, 'visibilitychange', onVisibility);
    listen(reduced, 'change', () => { if (reduced.matches) destroy(); });
    listen(canvas, 'webglcontextlost', onLost);
    listen(canvas, 'webglcontextrestored', onRestored);
    if (signal) listen(signal, 'abort', destroy, {once:true});
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(orbit);
    observer = new IntersectionObserver(entries => {
      visible = entries[0].isIntersecting;
      if (!visible && frame) { cancelAnimationFrame(frame); frame = 0; last = 0; }
      else schedule();
    }, {rootMargin: '80px 0px'});
    observer.observe(orbit);
    resize();
    // Prepare shaders while this section approaches the viewport. There is no
    // uncancelable polling promise to strand a restore or aborted mount.
    renderer.compile(scene, camera);
    ready = true;
    schedule();
    return destroy;
  } catch (error) {
    console.warn('PURE interactive renderer could not start:',error);
    destroy();
    return null;
  }

  function destroy() {
    if (disposed) return;
    disposed = true;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    ready = false;
    resizeObserver?.disconnect(); observer?.disconnect();
    cleanupListeners.splice(0).forEach(cleanup => cleanup());
    for (const resources of [geometries, materials, textures]) {
      resources.forEach(release);
      resources.clear();
    }
    if (scene) scene.environment = null;
    release(key?.shadow);
    release(environment);
    release(renderer);
    try { context?.getExtension('WEBGL_lose_context')?.loseContext(); } catch {}
    canvas.remove(); stage.removeAttribute('data-depth-ready');
  }
}
