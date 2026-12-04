(() => {
  'use strict';

  const bound = (v, min, max) => Math.max(min, Math.min(v, max));
  const smooth = (a, b, v) => {
    const t = bound((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  function start() {
    const stage = document.querySelector('.ob-showcase');
    if (!stage || stage.dataset.motionReady) return;
    stage.dataset.motionReady = 'true';
    const orbit = stage.querySelector('.ob-orbit');
    const vials = [...stage.querySelectorAll('[data-specimen]')];
    const words = [...stage.querySelectorAll('[data-type]')];
    const name = stage.querySelector('[data-stage-name]');
    const size = stage.querySelector('[data-stage-size]');
    const sku = stage.querySelector('[data-stage-callout]');
    const counter = stage.querySelector('[data-counter]');
    const live = stage.querySelector('.ob-stage-announcement');
    const readout = stage.querySelector('.ob-stage-readout');
    const purchase = stage.querySelector('.ob-stage-purchase');
    const price = stage.querySelector('[data-stage-price]');
    const priceWrap = stage.querySelector('[data-stage-price-wrap]');
    const priceCode = stage.querySelector('[data-stage-currency]');
    const details = stage.querySelector('[data-stage-details]');
    const callout = sku.parentElement;
    const glow = stage.querySelector('.ob-stage-glow');
    const shadow = stage.querySelector('.ob-floor');
    const ringLayers = [...stage.querySelectorAll('.ob-orbit-line')];
    const glints = ringLayers.map(layer => layer.querySelector('[data-ring-glint]'));
    const film = stage.querySelector('.ob-film');
    const parts = [...stage.querySelectorAll('.ob-part')];
    const sticky = stage.querySelector('.ob-sticky');
    const hero = document.querySelector('.ob-hero');
    const heroArt = hero?.querySelector('.ob-hero-art');
    const flight = hero?.querySelector('.ob-vial-flight');
    const flightCanvas = flight?.querySelector('canvas');
    const flightPhoto = flight?.querySelector('img');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
    const count = vials.length;
    const wrap = i => ((i % count) + count) % count;
    let sceneProgress = 0, studyProgress = 0, scrollTrack = 0, target = 0, current = 0, speed = 0;
    let width = 1, height = 1, riseDistance = 1, raf = 0, stamp = 0, index = -1, drag = null;
    const studyStart = .55, studySeated = .83;
    let filmVideo, filmPicture, pin, wheelEnd, wheelActive = false, manual = false, announce = false;
    let readoutState, handoffTrigger, studyTrigger, flightSource;
    let reveal = 0, revealTarget = 0, assemblyProgress = 1;
    let studyAvailable = false, catchUp = false, showFilmVideo = false, settleSelection = false;
    let surfaceX = 0, surfaceY = 0, pointerX = 0, pointerY = 0;

    function requestFrame() {
      if (!raf) raf = requestAnimationFrame(frame);
    }
    function synchronizeMedia() {
      const nextVideo = film.querySelector('video');
      const nextPicture = film.querySelector('img');
      if (nextVideo !== filmVideo && nextVideo) {
        filmVideo = nextVideo;
        filmVideo.loop = false;
        filmVideo.autoplay = false;
        filmVideo.pause();
        for (const event of ['loadedmetadata','loadeddata','canplay','seeked','error']) filmVideo.addEventListener(event, requestFrame);
      }
      if (nextPicture !== filmPicture && nextPicture) {
        filmPicture = nextPicture;
        filmPicture.addEventListener('load', requestFrame);
        filmPicture.addEventListener('error', requestFrame);
      }
      requestFrame();
    }
    function updateVideo() {
      if (!filmVideo || !Number.isFinite(filmVideo.duration) || filmVideo.duration <= 0 || filmVideo.error) return false;
      // A pin ending is not the same as the bottles leaving the viewport.
      // Scrub the film from its entrance through the entire unpinned exit.
      const time = studyProgress * Math.max(0, filmVideo.duration - .045);
      if (filmVideo.seeking || filmVideo.readyState < 1) return false;
      if (Math.abs(time - filmVideo.currentTime) > .037) {
        // Retain adjacent decoded frames during ordinary scrubbing. For a
        // large jump, cover the stale pose until the requested frame is ready.
        if (Math.abs(time - filmVideo.currentTime) > .35) showFilmVideo = false;
        try { filmVideo.currentTime = time; } catch {}
        return false;
      }
      return filmVideo.readyState >= 2;
    }
    function renderPrice() {
      const data = vials[index < 0 ? 0 : index].dataset;
      const cents = Number(data.priceCents);
      if (price && Number.isSafeInteger(cents)) {
        if (window.AltaLocale?.price) price.innerHTML = window.AltaLocale.price(cents,{compact:true});
        else {
          const amount = document.createElement('span');
          amount.className = 'pure-price pure-price-compact';
          amount.dataset.usdCents = String(cents);
          amount.dataset.priceCode = 'true';
          amount.dataset.priceBase = 'false';
          const value = document.createElement('span');
          value.className = 'pure-price-value';
          value.textContent = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents / 100);
          amount.append(value);
          price.replaceChildren(amount);
        }
      }
      const code = window.AltaLocale?.effectiveCurrency || 'USD';
      if (priceCode) priceCode.textContent = code === 'USD' ? code : code + ' estimate';
    }
    function setReadout() {
      const next = wrap(Math.round(current));
      index = next;
      const study = reveal > .62 ? (sceneProgress < .92 ? 'Glass profile' : 'Metallic detail') : '';
      const key = next + study;
      if (readoutState === key) return;
      readoutState = key;
      const data = vials[index].dataset;
      name.textContent = study || data.name;
      size.textContent = study ? 'Packaging study' : data.size + ' · Research vial';
      sku.textContent = study || data.sku;
      counter.textContent = String(index + 1).padStart(2, '0') + ' / ' + String(count).padStart(2, '0');
      stage.dataset.stageView = study ? 'study' : 'product';
      vials.forEach((vial,i) => vial.toggleAttribute('data-stage-selected',i === index && !study));
      if (priceWrap) priceWrap.hidden = Boolean(study);
      if (details) {
        details.setAttribute('href',study ? '#catalog' : data.productUrl);
        details.textContent = study ? 'Browse catalog' : 'View product';
        details.setAttribute('aria-label',study ? 'Browse the research compound catalog' : 'View ' + data.name + ' ' + data.size + ' product details');
      }
      renderPrice();
    }

    function paint(elapsed = .0167) {
      if (reduced.matches) pointerX = pointerY = 0;
      const surfaceBlend = 1 - Math.exp(-elapsed * 15);
      surfaceX = reduced.matches ? 0 : surfaceX + (pointerX - surfaceX) * surfaceBlend;
      surfaceY = reduced.matches ? 0 : surfaceY + (pointerY - surfaceY) * surfaceBlend;
      if (Math.abs(surfaceX - pointerX) < .001) surfaceX = pointerX;
      if (Math.abs(surfaceY - pointerY) < .001) surfaceY = pointerY;
      stage.style.setProperty('--ob-stage-light-x',(41 + surfaceX * 9).toFixed(2) + '%');
      stage.style.setProperty('--ob-stage-light-y',(52 + surfaceY * 6).toFixed(2) + '%');
      const filmReady = Boolean(filmVideo?.readyState >= 2 && !filmVideo.error);
      const pictureReady = Boolean(filmPicture?.complete && filmPicture.naturalWidth);
      const available = filmReady || pictureReady;
      revealTarget = available && !reduced.matches && !manual ? smooth(studyStart, studySeated, sceneProgress) : 0;
      if (manual || available !== studyAvailable) catchUp = true;
      studyAvailable = available;
      reveal = catchUp && !reduced.matches ? revealTarget + (reveal - revealTarget) * Math.exp(-elapsed * 18) : revealTarget;
      if (Math.abs(reveal - revealTarget) < .001) { reveal = revealTarget; catchUp = manual; }
      // The pair arrives behind the outgoing photographs and is already turning.
      // The matching poster covers loading/seeking without an opacity transition.
      film.style.visibility = reveal > 0 ? 'visible' : 'hidden';
      film.style.transform = 'translate3d(0,' + (-(1 - reveal) * riseDistance).toFixed(2) + 'px,0) rotate(' + ((1 - reveal) * -8).toFixed(2) + 'deg)';
      const frameReady = !reduced.matches && !manual && updateVideo();
      if (reveal === 0 || !filmReady) showFilmVideo = false;
      else if (frameReady) showFilmVideo = true;
      if (filmVideo) filmVideo.style.visibility = pictureReady && !showFilmVideo ? 'hidden' : 'inherit';
      if (pictureReady) filmPicture.style.transform = showFilmVideo ? '' : 'rotate(' + (studyProgress * 18).toFixed(2) + 'deg)';
      const objectOpacity = 1 - reveal;
      // Fade the graphite lighting with the photographs. The full film then
      // meets a black stage without screening its dark surfaces into gray.
      glow.style.opacity = objectOpacity.toFixed(3);
      // Keep all silhouettes on one ellipse, with a single shared vanishing point.
      const spread = Math.min(width * .30, 392);
      const photoHeight = Math.min(vials[0].offsetHeight, vials[0].offsetWidth * 863 / 365);
      const exitOrigin = current - (!manual ? Math.max(0, sceneProgress / studyStart - 1) * (count - 1) : 0);
      const delays = [0, .095, .035, .14];
      const poses = [];
      vials.forEach((vial, i) => {
        const distance = wrap(i - current + count / 2) - count / 2;
        const angle = distance * 2 * Math.PI / count;
        const side = Math.sin(angle);
        const recession = (1 - Math.cos(angle)) * .5;
        const fade = 1 - smooth(.73, 1, recession);
        const depthOpacity = (1 - recession * .92) * fade;
        const opacity = depthOpacity + (1 - depthOpacity) * smooth(0, .43, reveal);
        const weighted = 1 - smooth(0, .86, Math.abs(distance));
        const pressure = !reduced.matches && drag ? 1 - weighted * .018 : 1;
        const scale = (1 - recession * .50) * pressure;
        // Keep each exit on its original side. Subtle offsets in its release
        // make the departures overlap naturally; there is no downward drop.
        const departureAngle = (wrap(i - exitOrigin + count / 2) - count / 2) * 2 * Math.PI / count;
        const outward = Math.sin(departureAngle) * .82 + Math.cos(departureAngle) * .36 >= 0 ? 1 : -1;
        const depart = smooth(delays[i], .78 + delays[i], reveal);
        const x = spread * side + depart * outward * (width * .78 + photoHeight * .72);
        const y = -recession * .068 * height;
        const yaw = -side * 15 + surfaceX * weighted * 2.4 + outward * depart * 115;
        const pitch = -surfaceY * weighted * 1.8;
        const roll = side * 4 + outward * depart * 11;
        vial.style.zIndex = String(10 + Math.round(80 * (1 - recession)));
        vial.style.opacity = opacity.toFixed(3);
        vial.style.transform = 'translate3d(-50%,-50%,0) translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) rotateY(' + yaw.toFixed(2) + 'deg) rotateX(' + pitch.toFixed(2) + 'deg) rotateZ(' + roll.toFixed(2) + 'deg) scale(' + scale.toFixed(4) + ')';
        poses.push({x,y,height:photoHeight * scale,yaw,pitch,roll,opacity,departure:depart});
        const word = words[i];
        word.style.opacity = (weighted * objectOpacity).toFixed(3);
        word.style.transform = 'translate3d(' + (distance * 11).toFixed(2) + '%,0,0)';
        const mask = smooth(.02,.96,Math.abs(distance)) * 100;
        word.style.clipPath = distance >= 0 ? 'inset(0 0 0 ' + mask.toFixed(2) + '%)' : 'inset(0 ' + mask.toFixed(2) + '% 0 0)';
      });
      const angle = current * 2 * Math.PI / count;
      const sweep = ((.64 + current / count + sceneProgress * .13) % 1 + 1) % 1;
      const lean = Math.sin(angle) * 1.8;
      const sway = Math.sin(current * Math.PI * 2) * Math.min(width * .013, 14);
      ringLayers.forEach((layer,i) => {
        layer.style.opacity = (objectOpacity * (i ? .9 : .56)).toFixed(3);
        layer.style.transform = 'translate3d(calc(-50% + ' + sway.toFixed(2) + 'px),-50%,0) rotate(' + lean.toFixed(2) + 'deg)';
        glints[i].setAttribute('stroke-dashoffset',(i * 100 - sweep * 200).toFixed(2));
      });
      glow.style.transform = 'translate3d(' + (Math.sin(angle) * 8).toFixed(2) + '%,' + (-3 * (1 - Math.cos(angle))).toFixed(2) + '%,0)';
      shadow.style.opacity = (objectOpacity * (1 - .27 * Math.abs(Math.sin(current * Math.PI)))).toFixed(3);
      // Hold each material annotation, mask it briefly as the point of interest changes.
      const captionEnvelope = 1 - (1 - smooth(0, .075, Math.abs(sceneProgress - .92))) * .95;
      const studyInk = smooth(.62, .92, reveal) * captionEnvelope;
      const productInk = reveal > .62 ? 0 : objectOpacity * (1 - .82 * Math.abs(Math.sin(current * Math.PI)));
      callout.style.opacity = Math.max(studyInk, productInk).toFixed(3);
      callout.style.transform = 'translate3d(' + ((1 - captionEnvelope) * reveal * 14).toFixed(2) + 'px,0,0)';
      setReadout();
      // The product identity and purchase context share the vial's arrival.
      // Keyboard focus keeps its target stable while neighbouring art moves.
      const focus = 1 - smooth(.08, .5, Math.abs(current - Math.round(current)));
      const settled = reduced.matches || reveal > .62 || purchase?.contains(document.activeElement) ? 1 : focus;
      for (const node of [readout,purchase]) if (node) {
        node.style.opacity = (.46 + settled * .54).toFixed(3);
        node.style.transform = 'translate3d(0,' + ((1 - settled) * 5).toFixed(2) + 'px,0)';
      }
      stage.pureDepthFrame = {current, progress:sceneProgress, studyProgress, reveal, assembly:assemblyProgress, manual, poses};
      stage.dispatchEvent(new CustomEvent('pure:stage-frame',{detail:stage.pureDepthFrame}));
    }

    function frame(time) {
      raf = 0;
      const elapsed = bound((time - (stamp || time - 16.7)) / 1000, .001, .04);
      stamp = time;
      if (reduced.matches || (!manual && !settleSelection) || drag?.horizontal) { current = target; speed = 0; }
      else {
        // Analytic critically damped spring. Changing target preserves position and velocity.
        const delta = current - target, stiffness = 15, damping = Math.exp(-stiffness * elapsed);
        const b = speed + stiffness * delta;
        current = target + (delta + b * elapsed) * damping;
        speed = (speed - stiffness * b * elapsed) * damping;
      }
      const moving = Math.abs(target - current) > .0004 || Math.abs(speed) > .006;
      if (!moving) { current = target; speed = 0; stamp = 0; settleSelection = false; }
      paint(elapsed);
      if (moving || reveal !== revealTarget || surfaceX !== pointerX || surfaceY !== pointerY) requestFrame();
      else if (announce) {
        const data = vials[index].dataset;
        live.textContent = data.name + ', ' + data.size + (price ? ', ' + price.textContent + ' ' + priceCode.textContent : '') + ', ' + (index + 1) + ' of ' + count;
        announce = false;
      }
    }

    function step(amount) {
      manual = true;
      if (stage.pureDepthFrame) stage.pureDepthFrame.manual = true;
      if (hero?.hasAttribute('data-vial-handoff')) finishHandoff();
      target = Math.round(target) + amount;
      announce = true;
      requestFrame();
    }
    stage.querySelector('.ob-stage-controls').addEventListener('click', event => {
      const button = event.target.closest('[data-step]');
      if (button) step(Number(button.dataset.step));
    });
    orbit.addEventListener('keydown', event => {
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      event.preventDefault();
      if (event.key === 'Home' || event.key === 'End') {
        const next = event.key === 'Home' ? 0 : count - 1;
        step(next - wrap(Math.round(target)));
      } else step(event.key === 'ArrowLeft' ? -1 : 1);
    });
    orbit.style.touchAction = 'pan-y pinch-zoom';
    orbit.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      drag = {id:event.pointerId, x:event.clientX, y:event.clientY, from:current, horizontal:false};
      requestFrame();
    });
    orbit.addEventListener('pointermove', event => {
      if (event.pointerId !== drag?.id) {
        if (!drag && fine.matches && !reduced.matches && event.pointerType !== 'touch') {
          const box = orbit.getBoundingClientRect();
          pointerX = bound((event.clientX - box.left) / Math.max(1,box.width) * 2 - 1,-1,1);
          pointerY = bound((event.clientY - box.top) / Math.max(1,box.height) * 2 - 1,-1,1);
          requestFrame();
        }
        return;
      }
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.horizontal) {
        if (Math.max(Math.abs(dx),Math.abs(dy)) < 8) return;
        if (Math.abs(dy) > Math.abs(dx)) { drag = null; requestFrame(); return; }
        drag.horizontal = true;
        orbit.setPointerCapture(event.pointerId);
      }
      manual = true;
      target = drag.from - dx / bound(width * .32, 78, 310);
      if (hero?.hasAttribute('data-vial-handoff')) finishHandoff();
      requestFrame();
    });
    function endDrag(event) {
      if (event.pointerId !== drag?.id) return;
      const began = drag;
      drag = null;
      requestFrame();
      if (began.horizontal) {
        const delta = target - began.from;
        target = Math.abs(delta) > .20 && Math.round(target) === Math.round(began.from) ? Math.round(began.from) + Math.sign(delta) : Math.round(target);
        announce = true;
        if (orbit.hasPointerCapture(event.pointerId)) orbit.releasePointerCapture(event.pointerId);
        requestFrame();
      } else if (event.type === 'pointerup') {
        const side = (event.clientX - orbit.getBoundingClientRect().left) / width - .5;
        if (Math.abs(side) > .14) step(Math.sign(side));
      }
    }
    orbit.addEventListener('pointerup', endDrag);
    orbit.addEventListener('pointercancel', endDrag);
    orbit.addEventListener('pointerleave', () => {
      if (drag && !drag.horizontal) drag = null;
      pointerX = pointerY = 0;
      requestFrame();
    });
    fine.addEventListener('change', () => {pointerX = pointerY = 0; requestFrame();});
    window.AltaLocale?.onChange?.(renderPrice);
    orbit.addEventListener('wheel', event => {
      const horizontal = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;
      if (!horizontal || (!event.shiftKey && Math.abs(horizontal) <= Math.abs(event.deltaY))) return;
      event.preventDefault();
      clearTimeout(wheelEnd);
      wheelEnd = setTimeout(() => { wheelActive = false; }, 170);
      if (!wheelActive) { step(Math.sign(horizontal)); wheelActive = true; }
    }, {passive:false});

    // The offsets belong to the photographed parts, so moving the whole vial along the arc
    // leaves the joints aligned. One scroll position always produces the same assembly state.
    function assemble(progress) {
      assemblyProgress = bound(progress, 0, 1);
      const left = 1 - smooth(.04, .89, progress);
      const neck = 1 - smooth(0, .77, progress);
      const base = 1 - smooth(0, .63, progress);
      const transforms = [
        [-4.8 * left, -18 * left, -6 * left],
        [2.2 * neck, -6.1 * neck, 2.5 * neck],
        [0, 3.4 * base, -.9 * base]
      ];
      const registered = progress >= .9;
      parts.forEach((part,i) => {
        const [x,y,rotation] = transforms[i];
        // At rest show the original on one layer, removing subpixel seams between masks.
        if (i === 2) part.style.clipPath = registered ? 'none' : 'url(#ob-body-cut)';
        else part.style.visibility = registered ? 'hidden' : 'visible';
        part.style.transform = registered ? 'none' :
          'translate3d(' + x.toFixed(3) + '%,' + y.toFixed(3) + '%,0) rotate(' + rotation.toFixed(3) + 'deg)';
        part.style.transformOrigin = i === 0 ? '50% 19%' : i === 1 ? '50% 25%' : '50% 66%';
      });
      requestFrame();
    }

    // Both hero sources show the same stationary vial with moving highlights.
    // These silhouettes are in the poster's 1344 × 752 coordinate space; the
    // film is framed a little wider around the cap. Capture once per passage.
    function captureHero() {
      // Geometric artwork has its own materials and must not wait on a decoded
      // poster or film before publishing the scroll path.
      if (document.body.dataset.productSceneReady === 'true') {
        return {x:134,y:59,w:214,h:605,mediaWidth:1344,mediaHeight:752};
      }
      const video = heroArt.querySelector('video');
      const poster = heroArt.querySelector('.ob-scene-poster');
      const moving = video?.readyState >= 2 && video.videoWidth && !video.error;
      const media = moving ? video : poster;
      if (!moving && !poster?.naturalWidth) {
        const image = hero.querySelector('.ob-hero-vial');
        return image?.naturalWidth ? {fallback:image} : null;
      }
      const box = moving ? {x:134,y:56,w:230,h:618} : {x:134,y:59,w:214,h:605};
      const mediaWidth = moving ? video.videoWidth : poster.naturalWidth;
      const mediaHeight = moving ? video.videoHeight : poster.naturalHeight;
      const canvas = flightCanvas;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.scale(canvas.width / 214, canvas.height / 605);
      ctx.translate(-134, -59);
      ctx.clip(new Path2D('M134 76Q134 59 241 59T348 76L348 160Q348 165 331 167Q338 176 329 182L320 186L320 207Q320 213 328 217Q345 226 345 251L345 628Q345 653 326 657Q284 668 202 662Q138 659 137 640L137 251Q137 226 154 218Q162 214 162 208L162 186Q146 183 147 174L149 167Q134 165 134 161Z'));
      const sx = mediaWidth / 1344, sy = mediaHeight / 752;
      ctx.drawImage(media, box.x * sx, box.y * sy, box.w * sx, box.h * sy, 134, 59, 214, 605);
      ctx.restore();
      return {x:box.x * sx, y:box.y * sy, w:box.w * sx, h:box.h * sy, mediaWidth, mediaHeight, depthActive:hero.dataset.depthActive === 'true'};
    }

    function finishHandoff() {
      if (!flight) return;
      flight.hidden = true;
      hero.removeAttribute('data-vial-handoff');
      stage.removeAttribute('data-vial-handoff');
      heroArt.style.removeProperty('opacity');
      flightSource = null;
      hero.pureVialHandoff = null;
      hero.dispatchEvent(new CustomEvent('pure:hero-handoff', {detail:null}));
    }

    function handoff(self) {
      const p = self.progress;
      if (p < 1 && self.direction < 0 && manual && sceneProgress === 0) {
        target = current = speed = 0;
        manual = false;
        requestFrame();
      }
      if (p <= 0 || p >= 1 || reduced.matches || manual) return finishHandoff();
      flightSource ||= captureHero();
      if (!flightSource) return;
      // Let the original background recede while its isolated highlight is
      // still registered pixel-for-pixel. The lens then follows the vial down.
      const art = heroArt.getBoundingClientRect(), source = flightSource;
      const fallback = source.fallback?.getBoundingClientRect();
      const fit = fallback ? 1 : (window.matchMedia('(max-width:760px)').matches ? Math.max : Math.min)(art.width / source.mediaWidth, art.height / source.mediaHeight);
      const fromX = fallback ? fallback.left + fallback.width / 2 : art.left + (source.x + source.w / 2) * fit;
      const lift = .14;
      const sourceY = fallback ? fallback.top + fallback.height / 2 : art.top + (art.height - source.mediaHeight * fit) / 2 + (source.y + source.h / 2) * fit;
      const fromY = sourceY + Math.max(0, p - lift) * (self.end - self.start);
      const landing = orbit.getBoundingClientRect();
      const headerHeight = document.getElementById('ob-header')?.offsetHeight || 0;
      const toY = headerHeight + landing.top - sticky.getBoundingClientRect().top + landing.height / 2;
      const toX = landing.left + landing.width / 2;
      const t = smooth(lift, 1, p);
      const vialHeight = Math.min(vials[0].offsetHeight, vials[0].offsetWidth * 863 / 365);
      const sourceHeight = fallback ? Math.min(source.fallback.offsetHeight, source.fallback.offsetWidth * 863 / 365) : source.h * fit;
      const sourceWidth = fallback ? sourceHeight * 365 / 863 : source.w * fit;
      const h = sourceHeight * (1 - t) + vialHeight * t;
      const w = sourceWidth * (1 - t) + vialHeight * 365 / 863 * t;
      const turn = fallback ? 1 : flightPhoto.naturalWidth ? smooth(.56, 1, p) : 0;
      const face = Math.cos(turn * Math.PI);
      const x = fromX + (toX - fromX) * t, y = fromY + (toY - fromY) * t;
      hero.pureVialHandoff = {progress:p, x, y, width:w, height:h};
      hero.dispatchEvent(new CustomEvent('pure:hero-handoff', {detail:hero.pureVialHandoff}));
      const lean = fallback ? -9 * (1 - t) : Math.sin(t * Math.PI) * -6;
      const scaleX = w / flightCanvas.width * Math.max(.10, Math.abs(face));
      flight.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) rotate(' + lean.toFixed(2) + 'deg) scale(' + scaleX.toFixed(6) + ',' + (h / flightCanvas.height).toFixed(6) + ') translate(-50%,-50%)';
      flight.style.opacity = source.depthActive ? smooth(0, lift, p).toFixed(3) : '1';
      flightCanvas.style.visibility = face > 0 ? 'visible' : 'hidden';
      flightPhoto.style.visibility = face > 0 ? 'hidden' : 'visible';
      heroArt.style.opacity = (1 - smooth(0, lift, p)).toFixed(3);
      hero.setAttribute('data-vial-handoff', '');
      stage.setAttribute('data-vial-handoff', '');
      flight.hidden = false;
    }

    function measure() {
      width = orbit.clientWidth || 1;
      height = orbit.clientHeight || 1;
      // A fitted vial may be constrained by either axis. The projected ellipse
      // stays at the measured base in portrait and landscape compositions.
      const vialHeight = Math.min(vials[0].offsetHeight, vials[0].offsetWidth * 863 / 365);
      const center = (document.getElementById('ob-header')?.offsetHeight || 0) + orbit.offsetTop + height / 2;
      riseDistance = center + Math.min(width, height) * .62 + 24;
      const ringHeight = bound(vialHeight * .17, 22, 72);
      orbit.style.setProperty('--ob-ring-height',ringHeight.toFixed(2) + 'px');
      orbit.style.setProperty('--ob-ring-floor',(vialHeight * .485 - ringHeight * .413).toFixed(2) + 'px');
      orbit.style.setProperty('--ob-ring-width',Math.min(width * .83, Math.max(vialHeight * 1.5, width * .55), 810).toFixed(2) + 'px');
      if (flight && handoffTrigger?.progress > 0 && handoffTrigger.progress < 1) handoff(handoffTrigger);
      requestFrame();
    }
    document.body.addEventListener('pure:product-scene-ready', () => {
      // A context loss can change the artwork owner midway through the flight.
      // Recapture the fallback instead of revealing metadata-only canvas pixels.
      flightSource = null;
      if (handoffTrigger?.progress > 0 && handoffTrigger.progress < 1) handoff(handoffTrigger);
      else finishHandoff();
      requestFrame();
    });
    function setMotionMode() {
      studyTrigger?.kill();
      studyTrigger = undefined;
      handoffTrigger?.kill();
      handoffTrigger = undefined;
      finishHandoff();
      assemble(1);
      pin?.kill(true);
      pin = undefined;
      sceneProgress = 0;
      studyProgress = 0;
      scrollTrack = 0;
      manual = false;
      target = current = speed = 0;
      if (!reduced.matches && window.gsap && window.ScrollTrigger) {
        window.gsap.registerPlugin(window.ScrollTrigger);
        const headerEdge = () => 'top ' + (document.getElementById('ob-header')?.offsetHeight || 0) + 'px';
        handoffTrigger = window.ScrollTrigger.create(flight ? {
          id:'ob-hero-handoff', trigger:hero, start:headerEdge, endTrigger:stage, end:headerEdge,
          invalidateOnRefresh:true, onRefresh:handoff, onUpdate:handoff
        } : {
          trigger:stage, start:'top 90%', end:'top 8%',
          onUpdate:self => assemble(self.progress), onRefresh:self => assemble(self.progress)
        });
        pin = window.ScrollTrigger.create({
          id:'ob-product-stage', trigger:stage, pin:sticky, start:headerEdge,
          end:() => '+=' + Math.round(Math.max(520, window.innerHeight * 1.45)),
          invalidateOnRefresh:true, anticipatePin:1, onRefresh:measure,
          onUpdate(self) {
            if (Math.abs(sceneProgress - self.progress) < .0001) return;
            const next = self.progress;
            // Continue the same angular travel while the four vials fan out.
            const track = (film.querySelector('video, img') ? next / studyStart : next) * (count - 1);
            if (manual && next > 0 && Math.abs(current - target) > .0004) settleSelection = true;
            if (next === 0) settleSelection = false;
            target = next === 0 ? 0 : target + track - scrollTrack;
            scrollTrack = track;
            sceneProgress = next;
            manual = false;
            requestFrame();
          }
        });
        const updateStudy = self => {
          studyProgress = self.progress;
          requestFrame();
        };
        studyTrigger = window.ScrollTrigger.create({
          id:'ob-study-rotation', trigger:stage,
          start:() => pin.start + (pin.end - pin.start) * studyStart,
          // Include the whole stage so neither bottle reaches its final frame
          // while any part could still be on screen, even in short landscapes.
          end:() => pin.end + (document.getElementById('ob-header')?.offsetHeight || 0) + sticky.offsetHeight,
          invalidateOnRefresh:true, onRefresh:updateStudy, onUpdate:updateStudy
        });
      }
      measure();
    }

    if (window.ResizeObserver) new ResizeObserver(measure).observe(orbit);
    flightPhoto?.addEventListener('load', measure);
    window.addEventListener('resize', measure, {passive:true});
    new MutationObserver(synchronizeMedia).observe(film,{childList:true,subtree:true});
    reduced.addEventListener('change', setMotionMode);
    synchronizeMedia();
    setMotionMode();
    paint();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once:true});
  else start();
})();
