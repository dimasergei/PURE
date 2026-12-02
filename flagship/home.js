(() => {
  'use strict';
  const home = document.querySelector('.fh-home');
  if (!home) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = matchMedia('(max-width: 699px)');
  const connection = navigator.connection;
  const automatic = () => !reduced.matches && !connection?.saveData;
  const players = new Map();
  let preferred = null;
  let active = null;
  let pageActive = true;
  function refresh() {
    const foreground = pageActive && !document.hidden;
    if (!mobile.matches) {
      players.forEach(player => player.sync(foreground));
      return;
    }
    if (!foreground || !preferred?.eligible()) preferred = null;
    let winner = preferred;
    if (foreground && !winner) {
      const middle = window.innerHeight / 2;
      let nearest = Infinity;
      for (const [panel,player] of players) {
        if (!player.eligible()) continue;
        const bounds = panel.getBoundingClientRect();
        // Keep the incumbent through very small shifts between adjacent panels.
        const distance = Math.abs(bounds.top + bounds.height / 2 - middle) - (player === active ? 32 : 0);
        if (distance < nearest) { nearest = distance; winner = player; }
      }
    }
    active = winner;
    // Stop the former decoder before starting its successor.
    players.forEach(player => { if (player !== winner) player.sync(false); });
    winner?.sync(true);
  }

  function mountFilm(panel) {
    const video = panel.querySelector('video');
    const button = panel.querySelector('[data-fh-film-toggle]');
    let visible = false, choice = '', current = '', pending = false, blocked = false, failed = false;
    let sequence = 0;
    video.autoplay = false;
    function paint() {
      const playing = !video.paused || pending;
      button.dataset.playing = String(playing);
      button.setAttribute('aria-label', playing ? 'Pause film' : 'Play film');
      button.hidden = failed;
    }
    function release() {
      if (!current) return;
      sequence++;
      current = '';
      pending = false;
      video.pause();
      video.removeAttribute('src');
      video.load();
      panel.dataset.ready = 'false';
    }
    function sync(selected) {
      const source = mobile.matches && video.dataset.phone ? video.dataset.phone : video.dataset.wide;
      if (current && source !== current) { release(); failed = false; blocked = false; }
      const permit = automatic() || choice === 'play';
      if (!permit) release();
      if (!selected || !visible || document.hidden || !permit || choice === 'pause' || failed || blocked) {
        if (!video.paused || pending) { sequence++; pending = false; video.pause(); }
        paint();
        return;
      }
      if (!current) {
        current = source;
        video.muted = video.defaultMuted = true;
        video.playsInline = true;
        video.src = source;
      }
      if (!video.paused || pending) { paint(); return; }
      const request = ++sequence;
      pending = true;
      paint();
      video.play().then(() => {
        if (request !== sequence) return;
        pending = false;
        paint();
      }).catch(() => {
        if (request !== sequence) return;
        pending = false;
        blocked = true;
        paint();
      });
    }
    button.addEventListener('click', () => {
      choice = video.paused && !pending ? 'play' : 'pause';
      blocked = false;
      // A user can press Play before the first intersection delivery.
      visible = true;
      preferred = choice === 'play' ? player : null;
      refresh();
    });
    video.addEventListener('playing', () => { panel.dataset.ready = 'true'; paint(); });
    video.addEventListener('pause', paint);
    video.addEventListener('error', () => {
      if (!current) return;
      failed = true;
      release();
      paint();
      refresh();
    });
    button.hidden = false;
    const player = {
      sync,
      eligible() { return visible && !failed && !blocked && choice !== 'pause' && (automatic() || choice === 'play'); },
      setVisible(value) { visible = value; },
      preferencesChanged() { choice = ''; blocked = false; }
    };
    players.set(panel, player);
  }

  const reveal = entry => {
    if (entry.isIntersecting && automatic()) entry.target.classList.add('fh-enter');
  };
  home.querySelectorAll('[data-fh-film]').forEach(mountFilm);
  if ('IntersectionObserver' in window) {
    const films = new IntersectionObserver(entries => {
      entries.forEach(e => players.get(e.target)?.setVisible(e.isIntersecting && e.intersectionRatio > 0));
      refresh();
    }, {threshold:[0,.05,.2,.4,.6,.8,1]});
    players.forEach((_,panel) => films.observe(panel));
    const reveals = new IntersectionObserver(entries => entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      reveal(entry);
      reveals.unobserve(entry.target);
    }), {threshold:.09});
    home.querySelectorAll('[data-fh-reveal]').forEach(el => reveals.observe(el));
  }
  const changed = () => { preferred = null; players.forEach(p => p.preferencesChanged()); refresh(); };
  reduced.addEventListener?.('change', changed);
  connection?.addEventListener?.('change', changed);
  mobile.addEventListener?.('change', refresh);
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pagehide', () => { pageActive = false; refresh(); });
  window.addEventListener('pageshow', () => { pageActive = true; refresh(); });

  fetch('/api/customer-config?reviews=summary').then(r => r.ok ? r.json() : null).then(summary => {
    if (!Number.isSafeInteger(summary?.count) || summary.count < 1 ||
        !Number.isFinite(summary.rating) || summary.rating < 1 || summary.rating > 5) return;
    const text = summary.rating.toFixed(1) + '/5 from ' + summary.count.toLocaleString() + (summary.count === 1 ? ' review.' : ' reviews.');
    const proof = home.querySelector('.fh-review');
    proof.textContent = text + ' Review credit offered.';
    proof.hidden = false;
    const social = document.createElement('span');
    social.className = 'fh-proof';
    social.textContent = text + ' Review credit offered.';
    home.querySelector('.fh-cover .fh-proof').replaceWith(social);
  }).catch(() => { /* The validated supplier-report link is already visible. */ });

  const club = home.querySelector('[data-fh-club]');
  club.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = club.querySelector('button');
    if (submit.disabled || !club.reportValidity()) return;
    const status = club.querySelector('[role=status]');
    const data = new FormData(club);
    submit.disabled = true;
    status.textContent = 'Signing up…';
    try {
      const response = await fetch('/api/customer-config?campaign=signup', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({email:data.get('email'),consent:data.get('consent') === 'on',source:'pure-club'})
      });
      const result = await response.json();
      if (!response.ok || !result.code) throw new Error(result.error || 'Signup is temporarily unavailable.');
      status.textContent = 'Use ' + result.code + ' at checkout.' + (result.email_sent ? ' A copy is in your inbox.' : '');
      club.reset();
    } catch (error) {
      status.textContent = error.message || 'Please try again.';
    } finally {
      submit.disabled = false;
    }
  });
})();
