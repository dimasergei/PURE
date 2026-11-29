(() => {
  'use strict';
  const modules = window.PureStudioModules = window.PureStudioModules || {};
  // Local assets only. A connection label or an arbitrary remote image URL
  // must not impersonate a provider or initiate another network request.
  const names = {
    github: ['GitHub', true], vercel: ['Vercel', true],
    supabase: ['Supabase'], gmail: ['Gmail'], stripe: ['Stripe'],
    tavily: ['Tavily'], chrome: ['Google Chrome'], chromium: ['Chromium'],
    venice: ['Venice AI'], openai: ['OpenAI', true]
  };
  const apps = Object.fromEntries(Object.entries(names).map(([id, [name, monochrome]]) =>
    [id, Object.freeze({ id, name, icon: '/assets/studio-apps/' + id + '.svg?v=20261129-transparent', monochrome: monochrome === true })]));
  const hosts = Object.freeze({
    'api.githubcopilot.com': 'github', 'mcp.github.com': 'github', 'api.github.com': 'github',
    'mcp.vercel.com': 'vercel', 'mcp.supabase.com': 'supabase',
    'gmailmcp.googleapis.com': 'gmail', 'mcp.stripe.com': 'stripe',
    'mcp.tavily.com': 'tavily', 'api.tavily.com': 'tavily',
    'api.venice.ai': 'venice', 'api.openai.com': 'openai'
  });
  function get(id) { return typeof id === 'string' && Object.hasOwn(apps, id) ? apps[id] : null; }
  function identify(endpoint) {
    try {
      const url = new URL(endpoint);
      if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) return null;
      return Object.hasOwn(hosts, url.hostname) ? hosts[url.hostname] : null;
    } catch { return null; }
  }
  function icon(id, className = 'st-service-icon') {
    const app = get(id); if (!app) return null;
    const img = document.createElement('img');
    img.className = (className === 'st-service-icon' ? className : 'st-service-icon ' + className) + (app.monochrome ? ' st-service-icon--monochrome' : '');
    img.src = app.icon; img.alt = ''; img.setAttribute('aria-hidden', 'true');
    img.width = 20; img.height = 20; img.draggable = false; img.decoding = 'async';
    return img;
  }
  modules.apps = Object.freeze({ get, identify, icon });
})();
