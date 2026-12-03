import * as THREE from 'three';

// A live material study aligned to the approved unlettered hero vial. The film
// remains the resting composition; pointer, keyboard and scroll reveal real geometry.
export function mountDepthHero(hero, {signal} = {}) {
  const stage = hero;
  const orbit = stage.querySelector('.ob-hero-art');
  const sharedVial = stage.querySelector('.ob-vial-flight');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (!orbit || signal?.aborted || reduced.matches || navigator.connection?.saveData) return null;
  const canvas = document.createElement('canvas');
  canvas.className = 'ob-depth-hero';
  canvas.setAttribute('aria-hidden', 'true');
  const layer=document.createElement('div');
  layer.className='ob-depth-hero-layer';
  layer.setAttribute('aria-hidden','true');
  layer.append(canvas);
  const hitarea=document.createElement('div');
  hitarea.className='ob-depth-hitarea';
  hitarea.tabIndex=-1;
  hitarea.setAttribute('role','group');
  hitarea.setAttribute('aria-label','Interactive vial. Use the left and right arrow keys to turn it. Press Home to reset.');
  hitarea.innerHTML='<span>Arrow keys to explore · Home to reset</span>';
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
  let drag = null, scroll = 0, blend = 0, hover = false, focused = false;
  let baseX = 0, baseY = 0, imageScale = 1, imageTop = 0, touchUntil = 0;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  try {
    context = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
    if (!context) throw new Error('WebGL2 unavailable');
    renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
    renderer.setPixelRatio(1);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = .95;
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
    scene.environmentIntensity = .9;

    scene.add(new THREE.HemisphereLight(0xffffff, 0x030303, .32));
    key = new THREE.DirectionalLight(0xffffff, 2.3);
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
    const fill = new THREE.DirectionalLight(0xffffff, .18);
    fill.position.set(0, 0, 5);
    scene.add(fill);

    const floor = new THREE.Mesh(geometry(new THREE.PlaneGeometry(30, 30)), material(new THREE.MeshPhysicalMaterial({color:0x030303,roughness:.32,metalness:.2,clearcoat:.9,clearcoatRoughness:.2})));
    floor.rotation.x = -Math.PI/2;
    floor.position.y = -1.67;
    floor.receiveShadow = true;
    scene.add(floor);
    const glass = material(new THREE.MeshPhysicalMaterial({
      color:0x030304,metalness:.04,roughness:.16,transmission:.06,
      thickness:.24,ior:1.48,clearcoat:1,clearcoatRoughness:.08,
      attenuationColor:new THREE.Color(0x121214),attenuationDistance:.5,
      envMapIntensity:1.1
    }));
    const clearGlass=material(new THREE.MeshPhysicalMaterial({
      color:0xa0a0a2,metalness:.02,roughness:.07,transmission:.68,
      thickness:.12,ior:1.48,clearcoat:1,envMapIntensity:1.15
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

    // Measured silhouette from hero-keyframe.webp: 1344 × 752 canvas,
    // vial approximately x=136..347, y=60..664. No product name or label.
    const profile = [
      [0,-1.57],[.42,-1.57],[.51,-1.54],[.55,-1.47],[.555,-1.36],
      [.555,.54],[.55,.65],[.51,.76],[.43,.83],[.395,.87],
      [.395,1.01],[.43,1.04],[.43,1.09],[.35,1.11]
    ];
    const bodyGeometry = geometry(new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(...p)), 64));
    const capGeometry = geometry(new THREE.LatheGeometry([
      [0,1.09],[.53,1.09],[.567,1.115],[.567,1.615],[.54,1.64],[0,1.64]
    ].map(p => new THREE.Vector2(...p)), 64));
    const topGeometry = geometry(new THREE.LatheGeometry([
      [0,1.64],[.54,1.64],[.56,1.65],[.54,1.67],[0,1.67]
    ].map(p => new THREE.Vector2(...p)), 64));
    const stopperGeometry = geometry(new THREE.CylinderGeometry(.345, .345, .12, 48));
    const seamGeometry = geometry(new THREE.TorusGeometry(.481, .009, 6, 64));
    const bottomGeometry = geometry(new THREE.TorusGeometry(.502, .022, 8, 64));

    const models = [null].map(() => {
      const group = new THREE.Group();
      const body = new THREE.Group();
      const shell = new THREE.Mesh(bodyGeometry, glass);
      shell.castShadow = true;
      body.add(shell);
      const bottom = new THREE.Mesh(bottomGeometry, clearGlass);
      bottom.rotation.x = Math.PI/2;
      bottom.position.y = -1.49;
      body.add(bottom);
      const cap = new THREE.Group();
      for (const [shape, coating] of [[capGeometry, aluminium], [topGeometry, aluminium]]) {
        const mesh = new THREE.Mesh(shape, coating);
        mesh.castShadow = true;
        cap.add(mesh);
      }
      for (const y of [.9, 1.03]) {
        const seam = new THREE.Mesh(seamGeometry, clearGlass);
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
    orbit.append(layer);
    stage.append(hitarea);

    function resize() {
      width=orbit.clientWidth;height=orbit.clientHeight;
      if(width<2||height<2)return;
      renderer.setPixelRatio(Math.min(devicePixelRatio||1,innerWidth<760?1.25:1.5,Math.sqrt(1400000/(width*height))));
      renderer.setSize(width,height,false);
      camera.aspect=width/height;
      // Match the film's left-centered contain layout and its mobile cover crop.
      imageScale=innerWidth<=760?Math.max(width/1344,height/752):Math.min(width/1344,height/752);
      imageTop=(height-752*imageScale)/2;
      const visibleHeight=604*imageScale;
      const worldPerPixel=3.24/Math.max(1,visibleHeight);
      camera.fov=2*Math.atan(height*worldPerPixel/16)*180/Math.PI;
      camera.updateProjectionMatrix();
      baseX=(242*imageScale-width/2)*worldPerPixel;
      baseY=(height/2-(362*imageScale+imageTop))*worldPerPixel;
      const artBox=orbit.getBoundingClientRect(),heroBox=stage.getBoundingClientRect();
      hitarea.style.left=(artBox.left-heroBox.left+100*imageScale)+'px';
      hitarea.style.top=(artBox.top-heroBox.top+imageTop+42*imageScale)+'px';
      hitarea.style.width=(285*imageScale)+'px';
      hitarea.style.height=(637*imageScale)+'px';
      updateScroll();schedule();
    }
    function schedule() {
      if (ready && visible && !document.hidden && !lost && !disposed && !frame) frame = requestAnimationFrame(draw);
    }
    function draw(now) {
      frame=0;
      if(disposed||lost||!visible||document.hidden||width<2||height<2)return;
      const elapsed=Math.min((now-(last||now-16.7))/1000,.05);last=now;
      const easing=1-Math.exp(-elapsed*10);
      pointer.x+=(pointer.targetX-pointer.x)*easing;
      pointer.y+=(pointer.targetY-pointer.y)*easing;
      pointer.yaw+=(pointer.targetYaw-pointer.yaw)*easing;
      const narrative=sharedVial ? 0 : smooth(0,.68,scroll);
      const interacting=hover||focused||drag||now<touchUntil ? 1 : 0;
      const reveal=sharedVial ? (scroll > 0 ? 0 : interacting) : Math.max(smooth(.015,.22,scroll),interacting);
      blend+=(reveal-blend)*(1-Math.exp(-elapsed*8));
      if(Math.abs(reveal-blend)<.001)blend=reveal;
      const model=models[0];
      model.group.position.set(baseX+pointer.x*.035,baseY+narrative*.10,0);
      model.group.rotation.set(-.025+pointer.y*.08+narrative*.16,.04+pointer.yaw+pointer.x*.19+narrative*.58,-pointer.x*.025+narrative*.065);
      model.group.scale.setScalar(1+narrative*.10);
      floor.position.set(baseX,baseY-1.60,0);
      camera.position.set(pointer.x*.04,.12+pointer.y*.025,8);
      camera.lookAt(0,0,0);
      key.position.x=-3+pointer.x*.9+narrative*4.0;
      edge.position.z=-3+pointer.x*.55+narrative*1.5;
      stage.style.setProperty('--ob-hero-depth-blend',blend.toFixed(4));
      try{renderer.render(scene,camera);}catch(error){console.warn('PURE hero render failed:',error);destroy();return;}
      if(!context.isContextLost()){
        if(stage.dataset.depthReady!=='true'){stage.dataset.depthReady='true';delete stage.dataset.depthPending;hitarea.tabIndex=0;}
        const active=blend>.001;
        if(active!==(stage.dataset.depthActive==='true')){
          if(active)stage.dataset.depthActive='true';else delete stage.dataset.depthActive;
        }
      }
      const moving=Math.abs(pointer.x-pointer.targetX)+Math.abs(pointer.y-pointer.targetY)+Math.abs(pointer.yaw-pointer.targetYaw)>.001||blend!==reveal;
      if(moving||now<touchUntil)schedule();else last=0;
    }
    function smooth(a,b,value){const t=clamp((value-a)/(b-a),0,1);return t*t*(3-2*t);}
    function updateScroll(){
      const rect=stage.getBoundingClientRect();
      const header=document.querySelector('.ob-header')?.offsetHeight||0;
      scroll=clamp((header-rect.top)/Math.max(1,Math.min(rect.height,innerHeight)),0,1);
      schedule();
    }
    function withinArt(event){
      const box=hitarea.getBoundingClientRect();
      return event.clientX>=box.left&&event.clientX<=box.right&&event.clientY>=box.top&&event.clientY<=box.bottom;
    }
    const onDown=event=>{
      if(!event.isPrimary||event.button!==0||event.target.closest('a,button,input,select,textarea')||!withinArt(event))return;
      drag={id:event.pointerId,x:event.clientX,y:event.clientY,yaw:pointer.targetYaw,horizontal:false};
      touchUntil=performance.now()+450;
      schedule();
    };
    const onPointer=event=>{
      if(event.pointerId===drag?.id){
        const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
        if(!drag.horizontal){
          if(Math.max(Math.abs(dx),Math.abs(dy))<8)return;
          if(Math.abs(dy)>Math.abs(dx)){drag=null;touchUntil=0;hover=false;schedule();return;}
          drag.horizontal=true;
          try{stage.setPointerCapture(event.pointerId);}catch{}
        }
        pointer.targetYaw=clamp(drag.yaw+dx/Math.max(120,285*imageScale)*.9,-.9,.9);
        pointer.targetY=clamp(dy/Math.max(100,637*imageScale),-.65,.65);
        schedule();return;
      }
      if(event.pointerType==='touch')return;
      hover=withinArt(event);
      if(hover){const box=hitarea.getBoundingClientRect();pointer.targetX=clamp((event.clientX-box.left)/Math.max(1,box.width)*2-1,-1,1);pointer.targetY=clamp((event.clientY-box.top)/Math.max(1,box.height)*2-1,-1,1);}
      else pointer.targetX=pointer.targetY=0;
      schedule();
    };
    const onEnd=event=>{
      if(event.pointerId!==drag?.id)return;
      const id=drag.id;drag=null;
      if(stage.hasPointerCapture(id))stage.releasePointerCapture(id);
      pointer.targetY=0;touchUntil=performance.now()+450;schedule();
    };
    const onLeave=()=>{if(!drag?.horizontal){hover=false;pointer.targetX=pointer.targetY=0;schedule();}};
    const onKey=event=>{
      if(!['ArrowLeft','ArrowRight','Home','Escape'].includes(event.key))return;
      event.preventDefault();
      if(event.key==='Escape'){hitarea.blur();return;}
      pointer.targetYaw=event.key==='Home'?0:clamp(pointer.targetYaw+(event.key==='ArrowRight'?1:-1)*Math.PI/12,-.9,.9);
      schedule();
    };
    const onVisibility = () => {
      if (document.hidden && frame) { cancelAnimationFrame(frame); frame = 0; last = 0; }
      else schedule();
    };
    const onLost = event => {
      event.preventDefault(); lost = true;
      stage.removeAttribute('data-depth-ready');
      stage.removeAttribute('data-depth-active');
      stage.style.setProperty('--ob-hero-depth-blend','0');
      hitarea.tabIndex=-1;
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
    listen(hitarea,'keydown',onKey);
    listen(hitarea,'focus',()=>{focused=true;schedule();});
    listen(hitarea,'blur',()=>{focused=false;pointer.targetYaw=0;schedule();});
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
    if(drag&&stage.hasPointerCapture(drag.id)){try{stage.releasePointerCapture(drag.id);}catch{}}
    drag=null;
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
    layer.remove();hitarea.remove();
    stage.removeAttribute('data-depth-ready');stage.removeAttribute('data-depth-active');
    stage.style.removeProperty('--ob-hero-depth-blend');
  }
}
