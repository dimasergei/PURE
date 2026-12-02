/* PURE cinematic storefront: optional motion, deliberate product navigation. */
(() => {
  'use strict';
  if (window.PureCinemaMotion) {
    window.PureCinemaMotion.refresh();
    return;
  }

  const heroes = new Map();
  const films = new Map();
  const filmChoices = new Map();
  const reveals = new Set();
  const stories = new Set();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const motionAllowed = () => !reducedMotion.matches && !connection?.saveData;
  let previousMotionAllowed = motionAllowed();
  let pageActive = true;
  const isEditable = target => target instanceof Element &&
    !!target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
  let frame = 0;
  let refreshFrame = 0;

  const revealObserver = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        entry.target.dataset.revealed = 'true';
        revealObserver.unobserve(entry.target);
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -20px 0px' })
    : null;

  // Source attachment is separate from playback: prepare only near the film,
  // then play only while the actual panel is visible.
  const filmNearObserver = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(entries => entries.forEach(entry => {
      const state = films.get(entry.target);
      if (!state) return;
      state.near = entry.isIntersecting;
      syncFilm(state);
    }), { rootMargin: '240px 0px', threshold: 0 })
    : null;
  const filmViewObserver = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(entries => entries.forEach(entry => {
      const state = films.get(entry.target);
      if (!state) return;
      state.visible = entry.isIntersecting;
      syncFilm(state);
    }), { threshold: 0 })
    : null;

  function paintFilm(state) {
    const label = state.playing || state.pending ? 'Pause film' : 'Play film';
    state.panel.dataset.filmPlaying = String(state.playing);
    state.panel.dataset.filmAvailable = String(!state.failed);
    if (state.button) {
      state.button.hidden = state.failed;
      state.button.disabled = state.failed;
      state.button.setAttribute('aria-label', label);
      state.button.setAttribute('aria-busy', String(state.pending));
      if (state.label) state.label.textContent = label;
      else state.button.textContent = label;
    }
  }

  function shouldPlayFilm(state) {
    return !state.disposed && !state.failed && pageActive && !document.hidden &&
      state.visible && !state.choice.paused && !state.autoplayBlocked &&
      (motionAllowed() || state.choice.explicit);
  }

  function pauseFilm(state) {
    const wasPending = state.pending;
    state.request += 1;
    state.pending = state.playing = false;
    if (wasPending || !state.video.paused) state.video.pause();
    paintFilm(state);
  }

  function clearFilmSource(state) {
    state.loaded = false;
    state.panel.dataset.filmReady = 'false';
    state.video.removeAttribute('src');
    state.video.preload = 'none';
    // Resetting an unavailable source restores the existing poster.
    try { state.video.load(); } catch { /* The poster remains the fallback. */ }
  }

  function failFilm(state) {
    if (state.failed || state.disposed) return;
    state.failed = true;
    pauseFilm(state);
    clearFilmSource(state);
    filmNearObserver?.unobserve(state.panel);
    filmViewObserver?.unobserve(state.panel);
  }

  function loadFilm(state) {
    if (state.loaded || state.failed || state.disposed) return;
    if (!state.source) { failFilm(state); return; }
    state.loaded = true;
    state.video.preload = 'auto';
    state.video.src = state.source;
    try { state.video.load(); } catch { failFilm(state); }
  }

  function syncFilm(state) {
    if (state.disposed || state.failed) return;
    const permitted = motionAllowed() || state.choice.explicit;
    if (pageActive && !document.hidden && (state.near || state.visible) &&
        permitted && !state.choice.paused) loadFilm(state);
    if (!state.loaded || !shouldPlayFilm(state)) { pauseFilm(state); return; }
    if (state.pending || state.playing) return;
    const request = ++state.request;
    state.pending = true;
    paintFilm(state);
    let attempt;
    try { attempt = state.video.play(); }
    catch (error) { attempt = Promise.reject(error); }
    Promise.resolve(attempt).then(() => {
      if (state.disposed || state.failed || request !== state.request) return;
      state.pending = false;
      if (!shouldPlayFilm(state)) { pauseFilm(state); return; }
      state.playing = !state.video.paused;
      paintFilm(state);
    }).catch(error => {
      if (state.disposed || state.failed || request !== state.request) return;
      state.pending = state.playing = false;
      if (error?.name === 'NotAllowedError' || error?.name === 'AbortError') {
        // A browser policy or interrupted request is retryable from Play.
        state.autoplayBlocked = true;
        paintFilm(state);
      } else failFilm(state);
    });
  }

  function filmInViewport(panel) {
    const rect = panel.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 &&
      rect.top < (window.innerHeight || document.documentElement.clientHeight) &&
      rect.left < (window.innerWidth || document.documentElement.clientWidth);
  }

  function mountFilm(panel) {
    if (films.has(panel)) return;
    const video = panel.querySelector('video[data-cinema-video]');
    if (!video) return;
    const button = panel.querySelector('[data-cinema-film-toggle]');
    const source = video.dataset.src || '';
    const choice = filmChoices.get(source) || { paused: false, explicit: false };
    filmChoices.set(source, choice);
    const state = {
      panel, video, button, label: button?.querySelector('[data-cinema-film-label]'),
      source, choice, near: false, visible: false, loaded: false, failed: false,
      playing: false, pending: false, autoplayBlocked: false, disposed: false,
      request: 0, cleanups: []
    };
    function listen(target, name, handler) {
      target.addEventListener(name, handler);
      state.cleanups.push(() => target.removeEventListener(name, handler));
    }
    video.autoplay = false;
    video.muted = video.defaultMuted = true;
    video.playsInline = true;
    video.preload = 'none';
    films.set(panel, state);
    paintFilm(state);
    listen(video, 'playing', () => {
      if (!shouldPlayFilm(state)) { pauseFilm(state); return; }
      state.pending = false;
      state.playing = true;
      paintFilm(state);
    });
    listen(video, 'pause', () => { state.playing = false; paintFilm(state); });
    listen(video, 'loadeddata', () => { panel.dataset.filmReady = 'true'; });
    listen(video, 'error', () => { if (state.loaded) failFilm(state); });
    if (button) listen(button, 'click', () => {
      if (state.failed || state.disposed) return;
      if (state.pending || state.playing || !video.paused) {
        choice.paused = true;
        choice.explicit = false;
        pauseFilm(state);
      } else {
        choice.paused = false;
        choice.explicit = true;
        state.autoplayBlocked = false;
        state.visible = filmInViewport(panel);
        state.near = state.visible;
        syncFilm(state);
      }
    });
    if (!source) { failFilm(state); return; }
    filmNearObserver?.observe(panel);
    filmViewObserver?.observe(panel);
    // Older browsers keep the poster until an explicit Play click. Visibility
    // is then checked on scroll/resize events, never by a polling timer.
  }

  function refreshFilmVisibility() {
    if (filmViewObserver) return;
    films.forEach(state => {
      if (!state.choice.explicit) return;
      state.visible = filmInViewport(state.panel);
      state.near = state.visible;
      syncFilm(state);
    });
  }

  function scheduleFrame() {
    if (frame || document.hidden || !motionAllowed()) return;
    frame = requestAnimationFrame(updateMotion);
  }

  function updateMotion() {
    frame = 0;
    if (document.hidden || !motionAllowed()) return;
    const height = window.innerHeight || document.documentElement.clientHeight;
    heroes.forEach(state => {
      if (!state.dirty) return;
      state.dirty = false;
      state.stage.style.setProperty('--cinema-pointer-x', state.x.toFixed(3));
      state.stage.style.setProperty('--cinema-pointer-y', state.y.toFixed(3));
    });
    stories.forEach(story => {
      if (!story.isConnected) return;
      const rect = story.getBoundingClientRect();
      const progress = clamp((height - rect.top) / Math.max(1, height + rect.height), 0, 1).toFixed(4);
      if (story.style.getPropertyValue('--story-progress') === progress) return;
      story.style.setProperty('--story-progress', progress);
      story.querySelectorAll('[data-cinema-progress]').forEach(node => {
        node.style.setProperty('--story-progress', progress);
      });
    });
  }

  function resetParallax(state) {
    state.x = 0;
    state.y = 0;
    state.dirty = false;
    state.stage.style.setProperty('--cinema-pointer-x', '0');
    state.stage.style.setProperty('--cinema-pointer-y', '0');
  }

  function mountHero(hero) {
    if (heroes.has(hero)) return;
    const stage = hero.querySelector('[data-cinema-stage]');
    const slides = [...hero.querySelectorAll('[data-cinema-slide]')];
    if (!stage || !slides.length) return;
    const controls = [...hero.querySelectorAll('[data-cinema-select]')];
    const cleanups = [];
    const state = {
      hero, stage, slides, controls, cleanups,
      index: Math.max(0, slides.findIndex(slide => slide.dataset.active === 'true')),
      x: 0, y: 0, dirty: false, gesture: null, blockedClickUntil: 0
    };
    function listen(target, name, handler, options) {
      target.addEventListener(name, handler, options);
      cleanups.push(() => target.removeEventListener(name, handler, options));
    }
    function select(index, announce = true) {
      const next = ((index % slides.length) + slides.length) % slides.length;
      const changed = next !== state.index;
      const previous = slides[state.index];
      const focusedSlide = previous?.contains(document.activeElement);
      state.index = next;
      hero.dataset.cinemaIndex = String(next);
      slides.forEach((slide, position) => {
        const active = position === next;
        slide.dataset.active = String(active);
        slide.setAttribute('aria-hidden', String(!active));
        // Inert preserves transition paint while excluding inactive links from focus.
        slide.toggleAttribute('inert', !active);
      });
      controls.forEach(control => {
        const active = Number(control.dataset.cinemaSelect) === next;
        control.setAttribute('aria-pressed', String(active));
        control.dataset.active = String(active);
      });
      if (changed && focusedSlide) {
        const control = controls.find(node => Number(node.dataset.cinemaSelect) === next);
        (control || stage).focus({ preventScroll: true });
      }
      if (changed && announce) {
        const status = hero.querySelector('[data-cinema-status]');
        if (status) {
          const label = slides[next].getAttribute('aria-label') || slides[next].dataset.cinemaLabel;
          status.textContent = label ? `${label} · ${next + 1} of ${slides.length}` : `${next + 1} of ${slides.length}`;
        }
        hero.dispatchEvent(new CustomEvent('pure:cinema-select', {
          bubbles: true, detail: { index: next }
        }));
      }
    }
    state.select = select;
    heroes.set(hero, state);
    if (!stage.hasAttribute('tabindex')) stage.tabIndex = 0;
    stage.style.touchAction = 'pan-y pinch-zoom';
    hero.dataset.cinemaReady = 'true';
    select(state.index, false);

    listen(hero, 'click', event => {
      if (!(event.target instanceof Element)) return;
      const control = event.target.closest('[data-cinema-select], [data-cinema-direction]');
      if (!control || !hero.contains(control)) return;
      if (control.hasAttribute('data-cinema-select')) {
        const index = Number(control.dataset.cinemaSelect);
        if (Number.isInteger(index) && index >= 0 && index < slides.length) select(index);
      } else {
        const direction = control.dataset.cinemaDirection;
        if (['prev', 'previous', '-1'].includes(direction)) select(state.index - 1);
        else if (['next', '1'].includes(direction)) select(state.index + 1);
      }
    });

    listen(hero, 'keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey || isEditable(event.target)) return;
      const targets = { ArrowLeft: state.index - 1, ArrowRight: state.index + 1, Home: 0, End: slides.length - 1 };
      if (!Object.prototype.hasOwnProperty.call(targets, event.key)) return;
      event.preventDefault();
      select(targets[event.key]);
    });

    function beginGesture(x, y, id, target) {
      if (target instanceof Element && target.closest('button, input, textarea, select, label, summary, [contenteditable]:not([contenteditable="false"])')) return;
      state.gesture = { x, y, id, vertical: false };
    }
    function moveGesture(x, y, id) {
      const gesture = state.gesture;
      if (!gesture || gesture.id !== id) return;
      const dx = Math.abs(x - gesture.x);
      const dy = Math.abs(y - gesture.y);
      if (dy > 12 && dy > dx) gesture.vertical = true;
    }
    function endGesture(x, y, id) {
      const gesture = state.gesture;
      state.gesture = null;
      if (!gesture || gesture.id !== id || gesture.vertical) return;
      const dx = x - gesture.x;
      const dy = y - gesture.y;
      const threshold = clamp(stage.clientWidth * 0.11, 35, 70);
      if (Math.abs(dx) < threshold || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      state.blockedClickUntil = performance.now() + 400;
      select(state.index + (dx < 0 ? 1 : -1));
    }
    function cancelGesture() { state.gesture = null; }

    // Native vertical scrolling and pinch zoom remain untouched. Selection occurs
    // only at the end of a clear horizontal gesture; no move handler cancels it.
    if ('PointerEvent' in window) {
      listen(stage, 'pointerdown', event => {
        if (event.pointerType === 'mouse' || !event.isPrimary) return;
        beginGesture(event.clientX, event.clientY, event.pointerId, event.target);
      }, { passive: true });
      listen(stage, 'pointermove', event => {
        moveGesture(event.clientX, event.clientY, event.pointerId);
        if (event.pointerType !== 'mouse' || !finePointer.matches || !motionAllowed()) return;
        const rect = stage.getBoundingClientRect();
        state.x = clamp((event.clientX - rect.left) / Math.max(1, rect.width) * 2 - 1, -1, 1);
        state.y = clamp((event.clientY - rect.top) / Math.max(1, rect.height) * 2 - 1, -1, 1);
        state.dirty = true;
        scheduleFrame();
      }, { passive: true });
      listen(window, 'pointerup', event => endGesture(event.clientX, event.clientY, event.pointerId), { passive: true });
      listen(window, 'pointercancel', cancelGesture, { passive: true });
      listen(stage, 'pointerleave', () => resetParallax(state), { passive: true });
    } else {
      listen(stage, 'touchstart', event => {
        if (event.touches.length !== 1) { cancelGesture(); return; }
        const touch = event.touches[0];
        beginGesture(touch.clientX, touch.clientY, touch.identifier, event.target);
      }, { passive: true });
      listen(stage, 'touchmove', event => {
        if (event.touches.length !== 1) { cancelGesture(); return; }
        const touch = event.touches[0];
        moveGesture(touch.clientX, touch.clientY, touch.identifier);
      }, { passive: true });
      listen(stage, 'touchend', event => {
        const touch = [...event.changedTouches].find(item => item.identifier === state.gesture?.id);
        if (touch) endGesture(touch.clientX, touch.clientY, touch.identifier);
      }, { passive: true });
      listen(stage, 'touchcancel', cancelGesture, { passive: true });
    }
    listen(stage, 'click', event => {
      if (!event.detail || performance.now() > state.blockedClickUntil) return;
      state.blockedClickUntil = 0;
      event.preventDefault();
      event.stopPropagation();
    }, true);
    listen(stage, 'dragstart', event => {
      if (event.target instanceof HTMLImageElement) event.preventDefault();
    });
  }

  function refresh() {
    heroes.forEach((state, hero) => {
      if (hero.isConnected) return;
      state.cleanups.forEach(cleanup => cleanup());
      heroes.delete(hero);
    });
    reveals.forEach(node => {
      if (node.isConnected) return;
      revealObserver?.unobserve(node);
      reveals.delete(node);
    });
    stories.forEach(story => { if (!story.isConnected) stories.delete(story); });
    films.forEach((state, panel) => {
      if (panel.isConnected) { syncFilm(state); return; }
      state.disposed = true;
      state.cleanups.forEach(cleanup => cleanup());
      filmNearObserver?.unobserve(panel);
      filmViewObserver?.unobserve(panel);
      pauseFilm(state);
      clearFilmSource(state);
      films.delete(panel);
    });
    document.querySelectorAll('.pure-cinema-hero').forEach(mountHero);
    document.querySelectorAll('[data-cinema-film]').forEach(mountFilm);
    document.querySelectorAll('.pure-cinema-story').forEach(story => stories.add(story));
    document.querySelectorAll('[data-cinema-reveal]').forEach(node => {
      if (reveals.has(node)) return;
      reveals.add(node);
      const rect = node.getBoundingClientRect();
      const inView = rect.top < (window.innerHeight || document.documentElement.clientHeight) && rect.bottom > 0;
      if (!motionAllowed() || !revealObserver || inView) node.dataset.revealed = 'true';
      else {
        node.dataset.revealed = 'false';
        revealObserver.observe(node);
      }
    });
    document.documentElement.classList.add('pure-cinema-motion-ready');
    document.documentElement.dataset.cinemaMotion = motionAllowed() ? 'full' : 'reduced';
    scheduleFrame();
  }

  function queueRefresh() {
    if (refreshFrame) return;
    refreshFrame = requestAnimationFrame(() => { refreshFrame = 0; refresh(); });
  }

  function preferencesChanged() {
    const allowed = motionAllowed();
    document.documentElement.dataset.cinemaMotion = allowed ? 'full' : 'reduced';
    // A newly enabled system preference takes precedence over an earlier play
    // choice. The shopper can still explicitly start the film again.
    if (previousMotionAllowed && !allowed) {
      filmChoices.forEach(choice => { choice.explicit = false; });
      films.forEach(state => { pauseFilm(state); if (state.loaded) clearFilmSource(state); });
    }
    previousMotionAllowed = allowed;
    films.forEach(syncFilm);
    heroes.forEach(resetParallax);
    if (!motionAllowed()) {
      cancelAnimationFrame(frame);
      frame = 0;
      reveals.forEach(node => {
        node.dataset.revealed = 'true';
        revealObserver?.unobserve(node);
      });
    } else scheduleFrame();
  }

  window.PureCinemaMotion = { refresh };
  window.addEventListener('pure:storefront-view', queueRefresh);
  window.addEventListener('scroll', scheduleFrame, { passive: true });
  window.addEventListener('resize', scheduleFrame, { passive: true });
  if (!filmViewObserver) {
    window.addEventListener('scroll', refreshFilmVisibility, { passive: true });
    window.addEventListener('resize', refreshFilmVisibility, { passive: true });
  }
  window.addEventListener('pagehide', () => {
    pageActive = false;
    cancelAnimationFrame(frame);
    cancelAnimationFrame(refreshFrame);
    frame = refreshFrame = 0;
    heroes.forEach(state => { state.gesture = null; resetParallax(state); });
    films.forEach(pauseFilm);
  });
  window.addEventListener('pageshow', () => { pageActive = true; queueRefresh(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
      heroes.forEach(state => { state.gesture = null; resetParallax(state); });
    } else scheduleFrame();
    films.forEach(syncFilm);
  });
  if (reducedMotion.addEventListener) {
    reducedMotion.addEventListener('change', preferencesChanged);
    finePointer.addEventListener('change', preferencesChanged);
  } else {
    reducedMotion.addListener(preferencesChanged);
    finePointer.addListener(preferencesChanged);
  }
  connection?.addEventListener?.('change', preferencesChanged);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh, { once: true });
  else refresh();
})();
