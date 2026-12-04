(() => {
  'use strict';

  const intro = document.querySelector('#bulk-orders .pg-bulk-intro');
  if (!intro || document.querySelector('body > .pg-field')) return;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', {alpha:true});
  if (!ctx) return;
  canvas.className = 'pg-field';
  canvas.setAttribute('aria-hidden', 'true');
  const anchor = document.createElement('span');
  anchor.className = 'pg-field-anchor';
  anchor.setAttribute('aria-hidden', 'true');
  intro.append(anchor);
  document.body.prepend(canvas);

  const clamp = (n,min,max) => Math.max(min,Math.min(max,n));
  const smooth = (a,b,value) => {
    const s = clamp((value-a)/(b-a),0,1);
    return s*s*(3-2*s);
  };
  const tau = Math.PI*2;
  // A deterministic body and release vector for every grain. Reversing scroll
  // reprojects the same physical object, without particle simulation history.
  let seed = 87923;
  function random() {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  const particles = Array.from({length:2360}, (_,i) => {
    const a=random()*tau, b=random()*tau, radius=.19+.15*random();
    const r=1+radius*Math.cos(b);
    return {
      x:r*Math.cos(a),y:radius*Math.sin(b),z:r*Math.sin(a),
      grain:random(),gloss:random(),stretch:.6+random(),
      dx:(random()-.5)*3.9,dy:(random()-.5)*2.3,dz:(random()-.5)*2.4,
      releaseAt:random(),rim:i%9===0
    };
  });
  const spokes = Array.from({length:43}, () => ({x:random()-.5,y:random()-.5,length:random(),fade:random()}));
  // A small radial stamp softens only specular concentrations; coating grains stay sharp.
  const glimmer=document.createElement('canvas');
  glimmer.width=glimmer.height=64;
  const brush=glimmer.getContext('2d');
  const bloom=brush.createRadialGradient(32,32,0,32,32,32);
  bloom.addColorStop(0,'rgba(249,249,252,.96)');
  bloom.addColorStop(.12,'rgba(236,237,242,.75)');
  bloom.addColorStop(.32,'rgba(227,229,239,.40)');
  bloom.addColorStop(.65,'rgba(207,210,220,.10)');
  bloom.addColorStop(1,'rgba(198,200,207,0)');
  brush.fillStyle=bloom;
  brush.fillRect(0,0,64,64);

  const ink=['#3a3b3e','#636467','#929398','#adaeb2','#d1d2d4','#f7f7f5'];

  // Assign the ambient coordinates after the ring and its spokes so its original
  // particle seed, surface texture, and specular highlights remain identical.
  const ambient = particles.map(() => ({u:random(), v:random(), phase:random()*tau, speed:.4+random()}));
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const connection=navigator.connection;
  let width=0, height=0, frame=0, lastPaint=-Infinity, lastTime=0, time=0;
  let geometryDirty=true;
  function schedule() {
    if (!frame && !document.hidden) frame=requestAnimationFrame(draw);
  }
  function invalidate() { geometryDirty=true; schedule(); }
  function resize() {
    const rect=canvas.getBoundingClientRect();
    width=rect.width; height=rect.height;
    const scale=Math.min(devicePixelRatio||1,1.5,Math.sqrt(1800000/Math.max(1,width*height)));
    const w=Math.round(width*scale),h=Math.round(height*scale);
    if (canvas.width!==w || canvas.height!==h) {
      canvas.width=w; canvas.height=h;
    }
    ctx.setTransform(scale,0,0,scale,0,0);
    invalidate();
  }
  function draw(now) {
    frame=0;
    if (document.hidden || width<2 || height<2) return;
    const still=reduce.matches || connection?.saveData;
    if (!still && !geometryDirty && now-lastPaint<30) { schedule(); return; }
    if (lastTime && !still) time+=Math.min(100,now-lastTime)/1000;
    lastTime=now;
    lastPaint=now;
    geometryDirty=false;
    const rect=anchor.getBoundingClientRect();
    const sceneX=rect.left,sceneY=rect.top,sceneWidth=rect.width,sceneHeight=rect.height;
    const center=(sceneY+sceneHeight/2)/height;
    const scrollProgress=clamp((height*.71-sceneY)/(height*.64+sceneHeight*.60),0,1);
    const progress=still ? .40 : scrollProgress;
    // The particles finish gathering before the old ring's camera tilts, and
    // join the background again as its original edge-on release completes.
    const gatherIn=1-smooth(.84,1.46,center);
    const scatterOut=1-smooth(-.20,.11,center);
    const gathered=gatherIn*(1-scatterOut);
    if (!still && gathered<1) schedule();
    ctx.clearRect(0,0,width,height);

    const pitchTurn=smooth(.30,.73,progress);
    const dissolve=smooth(.78,1,progress);
    const streak=(1-smooth(.13,.40,progress))*(.64+.36*smooth(0,.12,progress));
    const elevation=1.22+.14*smooth(.08,.28,progress)-1.17*pitchTurn;
    const yaw=-.50+progress*1.52;
    const roll=-.46+.40*pitchTurn;
    const cp=Math.cos(elevation),sp=Math.sin(elevation),cy=Math.cos(yaw),sy=Math.sin(yaw),cr=Math.cos(roll),sr=Math.sin(roll);
    // The camera moves in as it pitches from looking into the torus aperture to
    // skimming the edge. Foreshortening and depth size use the same projection.
    const distance=5.10-1.08*pitchTurn+.38*dissolve;
    const extent=Math.min(sceneWidth*(.33+.085*pitchTurn),sceneHeight*(.37+.40*pitchTurn));
    const cx=sceneX+sceneWidth*(.51-.026*pitchTurn),centerY=sceneY+sceneHeight*(.52-.028*pitchTurn);
    let px=0,py=0,depth=0,k=0;
    function project(x,y,z) {
      const xx=x*cy+z*sy,zz=-x*sy+z*cy;
      const yy=-y*cp+zz*sp;
      depth=y*sp+zz*cp;
      k=distance/(distance-depth);
      px=cx+(xx*cr-yy*sr)*extent*k;
      py=centerY+(xx*sr+yy*cr)*extent*k;
    }

    const hotspot=-2.52+.70*progress;
    const hx=Math.cos(hotspot),hz=Math.sin(hotspot);
    if (gathered > 0) {
      ctx.save();
      ctx.globalAlpha=gathered;
      // A single elliptical backlight is strongest where the disc is edge-on.
      ctx.save();
      ctx.translate(cx,centerY);
      ctx.rotate(roll);
      ctx.scale(extent*1.55,extent*(.66-.43*pitchTurn)+12);
      const light=ctx.createRadialGradient(0,0,0,0,0,1);
      light.addColorStop(0,'rgba(229,230,235,'+(.036+.21*pitchTurn)*(1-.86*dissolve)+')');
      light.addColorStop(.42,'rgba(176,178,187,'+(.037+.035*pitchTurn)*(1-.8*dissolve)+')');
      light.addColorStop(1,'rgba(160,160,170,0)');
      ctx.fillStyle=light;
      ctx.fillRect(-1,-1,2,2);
      ctx.restore();

      if (streak>.005) {
        ctx.save();ctx.translate(cx,centerY);ctx.rotate(-.57);
        for (const beam of spokes) {
          const x=beam.x*sceneWidth*.72,y=beam.y*sceneHeight*.94;
          const span=(.10+beam.length*.65)*sceneWidth;
          const beamInk=ctx.createLinearGradient(x-span*.65,y,x+span*.35,y);
          beamInk.addColorStop(0,'rgba(196,200,209,0)');
          beamInk.addColorStop(.66,'rgba(224,226,234,'+streak*(.08+.32*beam.fade)+')');
          beamInk.addColorStop(1,'rgba(205,207,215,0)');
          ctx.strokeStyle=beamInk;ctx.lineWidth=.4+beam.fade*.55;
          ctx.beginPath();ctx.moveTo(x-span*.65,y);ctx.lineTo(x+span*.35,y);ctx.stroke();
        }
        ctx.restore();
      }

      if (dissolve<.995) {
        ctx.save();
        ctx.globalCompositeOperation='screen';
        for (let i=-14;i<=14;i++) {
          const t=i/14, strength=(1-t*t)*(1-dissolve);
          const a=hotspot+t*.30;
          project(Math.cos(a)*1.08,.16,Math.sin(a)*1.08);
          const radius=extent*(.16+.11*strength)*k;
          ctx.globalAlpha=gathered*strength*.20;
          ctx.drawImage(glimmer,px-radius,py-radius,radius*2,radius*2);
        }
        // The backlight becomes a narrow core as the pitched disc turns edge-on.
        if (pitchTurn>.12) {
          ctx.translate(cx,centerY);
          ctx.rotate(roll);
          ctx.globalAlpha=gathered*.93*pitchTurn*(1-dissolve);
          ctx.drawImage(glimmer,-extent*.97,-extent*.10,extent*1.94,extent*.20);
        }
        ctx.restore();
      }

      // Fine filament traces bind the grains into a continuous material. A second
      // rim precesses around its own axis instead of sharing the body's rotation.
      function filament(radius,tubeAngle,fringe,opacity) {
        const tilt=fringe ? Math.sin(.42+progress*4.3)*.23 : 0;
        const ti=Math.sin(tilt),tc=Math.cos(tilt);
        ctx.beginPath();
        for (let i=0;i<=108;i++) {
          const u=tau*i/108;
          const ripple=fringe ? .013*Math.sin(u*4+progress*4) : .007*Math.sin(u*7+tubeAngle);
          const rr=radius+ripple;
          const x=Math.cos(u)*rr,z=Math.sin(u)*rr;
          const y=fringe ? .026 : .28*Math.sin(tubeAngle);
          project(x*tc-y*ti,x*ti+y*tc,z);
          if (!i) ctx.moveTo(px,py); else ctx.lineTo(px,py);
        }
        ctx.strokeStyle='rgba(232,233,237,'+opacity*(1-dissolve)+')';
        ctx.lineWidth=fringe ? .72 : .52;
        ctx.stroke();
      }
      for (let j=0;j<14;j++) {
        const a=tau*j/14;
        filament(1+.28*Math.cos(a),a,false,.07+.07*Math.max(0,Math.cos(a)));
      }
      filament(1.36,0,true,.45);
      filament(1.398,0,true,.17);

      ctx.restore();
    }

    const ambientCount=width<650?134:330;
    const count=gathered===0?ambientCount:sceneWidth<530?1640:particles.length;
    const buckets=ink.map(()=>new Path2D());
    for (let i=0;i<count;i++) {
      const p=particles[i], drift=ambient[i];
      const t=still?0:time;
      let x=(.018+.964*drift.u+.015*Math.sin(drift.phase+t*.18*drift.speed))*width;
      let y=(.018+.964*drift.v+.015*Math.cos(drift.phase+t*.16*drift.speed))*height;
      let dot=.65+p.gloss*.82, stretch=1, lit=p.gloss*.43;
      if (gathered>0) {
        const release=dissolve*dissolve*(.48+p.releaseAt);
        const out=p.rim?1.023:1;
        project(p.x*out+p.dx*release,p.y+p.dy*release,p.z*out+p.dz*release);
        const flash=Math.pow(clamp((p.x*hx+p.z*hz+.10)/1.30,0,1),4);
        const ringLight=clamp(.27+p.gloss*.62+depth*.20+.12*pitchTurn+.36*flash,0,.999);
        const ringDot=(.65+p.grain*1.04)*(1+.62*flash)*(sceneWidth>530?1.23:1)*k;
        // As grains disperse, let the original release vectors carry them out
        // with a short fade instead of removing whole batches on a scroll tick.
        const surviving=dissolve>0 ? 1-smooth(p.releaseAt,p.releaseAt+.12,dissolve*.95) : 1;
        const ambientDot=i<ambientCount ? dot:0;
        dot=ambientDot*(1-gathered)+ringDot*surviving*gathered;
        x+=(px-x)*gathered;
        y+=(py-y)*gathered;
        lit+=(ringLight-lit)*gathered;
        stretch+=(p.stretch-1)*gathered;
      }
      if (dot<.03 || x<-3 || y<-3 || x>width+3 || y>height+3) continue;
      buckets[Math.floor(clamp(lit,0,.999)*ink.length)].rect(x,y,dot*stretch,dot);
    }
    ctx.globalAlpha=.69*(1-gathered)+(1-.43*dissolve)*gathered;
    buckets.forEach((path,i)=>{ctx.fillStyle=ink[i];ctx.fill(path);});
    ctx.globalAlpha=1;
  }

  const observer=new ResizeObserver(resize);
  observer.observe(canvas);
  observer.observe(intro);
  observer.observe(anchor);
  // Paint every scroll frame so the viewport canvas stays attached to the
  // section. The slower idle rate applies only to the drifting background.
  window.addEventListener('scroll',invalidate,{passive:true});
  window.addEventListener('resize',resize,{passive:true});
  reduce.addEventListener('change',invalidate);
  connection?.addEventListener?.('change',invalidate);
  document.addEventListener('visibilitychange',()=>{
    if (frame) cancelAnimationFrame(frame);
    frame=0; lastTime=0;
    invalidate();
  });
  resize();
})();
