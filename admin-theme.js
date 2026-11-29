/* Dashboard appearance is a browser preference, shared by ADMIN and TEAM. */
(() => {
  'use strict';
  const key = 'pure-admin-theme';
  const root = document.documentElement;
  const valid = value => value === 'light' || value === 'dark';
  let current = 'dark';
  try { const saved = localStorage.getItem(key); if (valid(saved)) current = saved; } catch {}
  function updateChrome() {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = current === 'dark' ? '#18191b' : '#fafafa';
  }
  function apply(value, persist) {
    if (!valid(value)) return current;
    const changed = current !== value;
    current = value;
    root.dataset.adminTheme = current;
    root.style.colorScheme = current;
    if (persist) { try { localStorage.setItem(key, current); } catch {} }
    updateChrome();
    if (changed) window.dispatchEvent(new CustomEvent('pure-admin-theme-change', { detail: { theme: current } }));
    return current;
  }
  window.PureAdminTheme = Object.freeze({
    get: () => current,
    set: value => apply(value, true),
    toggle: () => apply(current === 'dark' ? 'light' : 'dark', true)
  });
  apply(current, false);
  document.addEventListener('DOMContentLoaded', updateChrome, { once: true });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(valid(event.newValue) ? event.newValue : 'dark', false);
  });
})();
