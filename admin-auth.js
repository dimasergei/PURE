(() => {
  'use strict';
  const endpoint = '/api/customer-config?admin_auth=session';
  const teamEndpoint = '/api/customer-config?admin_auth=team_accounts';
  const accountIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  const legacyKey = 'altapure_admin_password';
  const syncKey = 'pure_admin_session_change';
  const workspaceRoutes = Object.freeze({ home: '/admin-home.html', orders: '/admin-orders.html', marketing: '/admin-marketing.html', inventory: '/admin-inventory.html', studio: '/admin-studio.html' });
  const workspacePaths = new Set(Object.values(workspaceRoutes));
  const currentWorkspace = Object.keys(workspaceRoutes).find(name => workspaceRoutes[name] === location.pathname);
  let authenticated = false, csrf = '', expiresAt = '', readyPromise, pendingProof = '', generation = 0, initializing = false, authenticating = false;
  let refreshPromise = null, refreshGeneration = -1, initializationPromise = null, mutationPromise = null, mutationSession = null;
  let passwordConfigured = null, linkError = '';
  let username = '', role = '', workspaces = Object.freeze([]), redirecting = false;
  let canManageTeam = false, impersonating = null;

  // Remove credentials from the address bar before any asynchronous work or workspace requests.
  const fragment = new URLSearchParams(location.hash.slice(1));
  if (fragment.has('pure_admin_setup') || fragment.has('pure_admin')) {
    history.replaceState(null, '', location.pathname + location.search);
    const proofs = fragment.getAll('pure_admin_setup');
    if (proofs.length === 1 && !fragment.has('pure_admin') && /^v[23]\.[A-Za-z0-9_.-]+$/.test(proofs[0]) && proofs[0].length <= 260) {
      pendingProof = proofs[0];
    } else {
      linkError = 'This link cannot sign you in. Request a new password setup link below.';
    }
  }

  function clearLegacy() { try { sessionStorage.removeItem(legacyKey); } catch {} }
  function applyAccessUI() {
    document.documentElement.dataset.adminRole = role;
    for (const node of document.querySelectorAll('[data-admin-workspace]')) {
      node.hidden = Boolean(role && !workspaces.includes(node.dataset.adminWorkspace));
    }
  }
  function setState(value) {
    const previousUsername = username, previousRole = role, previousViewedAccount = impersonating?.account_id;
    if (typeof value?.password_configured === 'boolean') passwordConfigured = value.password_configured;
    const signedIn = value?.authenticated === true && typeof value.csrf_token === 'string' &&
      ['ADMIN', 'TEAM'].includes(value.role) && typeof value.username === 'string' && /^[a-z0-9][a-z0-9._-]{2,31}$/.test(value.username);
    username = signedIn ? value.username : '';
    role = signedIn ? value.role : '';
    const viewed = value?.impersonating;
    impersonating = signedIn && role === 'TEAM' && viewed && accountIdPattern.test(viewed.account_id) &&
      viewed.username === username && typeof viewed.admin_username === 'string' && /^[a-z0-9][a-z0-9._-]{2,31}$/.test(viewed.admin_username)
      ? Object.freeze({ account_id: viewed.account_id, username, admin_username: viewed.admin_username }) : null;
    canManageTeam = signedIn && value.can_manage_team === true && (role === 'ADMIN' || Boolean(impersonating));
    const allowed = role === 'ADMIN' ? ['home', 'orders', 'marketing', 'inventory', 'studio'] : ['orders', 'inventory'];
    workspaces = Object.freeze(signedIn && Array.isArray(value.workspaces) ? allowed.filter(name => value.workspaces.includes(name)) : []);
    redirecting = Boolean(signedIn && currentWorkspace && !workspaces.includes(currentWorkspace));
    // Never unlock a disallowed page, even briefly, while navigation is pending.
    authenticated = signedIn && !redirecting && workspaces.length > 0;
    // A new session in another tab may follow setup; authenticated status omits the password flag.
    if (authenticated && passwordConfigured === false && typeof value.password_configured !== 'boolean') passwordConfigured = null;
    csrf = authenticated ? value.csrf_token : '';
    expiresAt = authenticated ? value.expires_at || '' : '';
    applyAccessUI();
    if (previousUsername && (previousUsername !== username || previousRole !== role || previousViewedAccount !== impersonating?.account_id) && authenticated) {
      authenticated = false;
      window.dispatchEvent(new CustomEvent('pure-admin-auth-change', { detail: { authenticated: false, transitioning: true, username, role, workspaces, can_manage_team: canManageTeam, impersonating } }));
      authenticated = true;
    }
    window.dispatchEvent(new CustomEvent('pure-admin-auth-change', { detail: { authenticated, username, role, workspaces, can_manage_team: canManageTeam, impersonating } }));
    if (redirecting && workspaces.length) location.replace(workspaceRoutes[workspaces[0]]);
    return authenticated;
  }
  function broadcast() { try { localStorage.setItem(syncKey, String(Date.now())); } catch {} }
  async function request(body, headers = {}, target = endpoint) {
    const controller = body ? null : new window.AbortController();
    const operation = (async () => {
      const response = await fetch(target, {
        method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store',
        headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(csrf ? { 'x-pure-admin-csrf': csrf } : {}), ...headers },
        ...(body ? { body: JSON.stringify(body) } : { signal: controller.signal })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const error = new Error(data.error || 'Admin sign-in is temporarily unavailable.');
        error.status = response.status;
        throw error;
      }
      return data;
    })();
    if (!controller) return operation;
    // A suspended read must release the shared refresh so a later resume can retry.
    let timer;
    const deadline = new Promise((resolve, reject) => {
      timer = window.setTimeout(() => { reject(new Error('The connection is taking too long. Try again.')); controller.abort(); }, 15000);
    });
    try { return await Promise.race([operation, deadline]); }
    finally { window.clearTimeout(timer); }
  }
  function refresh() {
    // Focus, native activation and cross-tab notifications often arrive together.
    // They must share a read and must never invalidate an in-flight sign-in/out.
    if (mutationPromise) return waitForMutations();
    if (initializationPromise && readyPromise === initializationPromise) return initializationPromise;
    if (refreshPromise && refreshGeneration === generation) return refreshPromise;
    const ticket = ++generation;
    refreshGeneration = ticket;
    const task = request().then(data => {
      if (ticket !== generation) return authenticated;
      const result = setState(data); readyPromise = Promise.resolve(result); return result;
    }).catch(error => {
      // An old focus handler must not sign out a newer login in its catch path.
      if (ticket !== generation) return authenticated;
      throw error;
    }).finally(() => { if (refreshPromise === task) refreshPromise = null; });
    refreshPromise = task;
    return task;
  }
  async function initialize() {
    if (pendingProof || linkError) {
      // A setup link never signs in or sets a password merely by being opened.
      return false;
    }
    const ticket = ++generation;
    let data;
    try { data = await request(); }
    catch (error) { if (ticket !== generation) return authenticated; throw error; }
    if (ticket !== generation) return authenticated;
    if (setState(data)) { clearLegacy(); return true; }
    if (redirecting) { clearLegacy(); return false; }
    let previous = '';
    try { previous = sessionStorage.getItem(legacyKey) || ''; } catch {}
    if (!previous) return false;
    return mutateSession(async mutationTicket => {
      try {
        // Migration also issues a session cookie, so it must finish before any
        // queued sign-out or account change. Never put this credential in a URL.
        const data = await request({ action: 'bootstrap' }, { 'x-admin-password': previous });
        rememberMutationSession(data);
        previous = ''; clearLegacy();
        if (mutationTicket !== generation) return authenticated;
        setState(data); broadcast();
        return authenticated;
      } catch (error) {
        previous = '';
        if (mutationTicket !== generation) return authenticated;
        if (error.status === 401) { clearLegacy(); return false; }
        // An interrupted migration may be retried on the next deliberate read.
        readyPromise = null;
        throw error;
      }
    });
  }
  function ready() {
    if (mutationPromise) return waitForMutations();
    if (!readyPromise) {
      initializing = true;
      const task = initialize().catch(error => { if (readyPromise === task) readyPromise = null; throw error; }).finally(() => {
        if (initializationPromise === task) { initializationPromise = null; initializing = false; }
      });
      initializationPromise = task; readyPromise = task;
    }
    return readyPromise;
  }
  function loginUsername(value) {
    const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(normalized)) throw new Error('Enter your username.');
    return normalized;
  }
  async function requestSetup(accountUsername, returnTo) {
    const result = await request({ action: 'request_setup', username: loginUsername(accountUsername), return_to: ['home', 'marketing', 'inventory', 'studio'].includes(returnTo) ? returnTo : 'orders' });
    pendingProof = ''; linkError = '';
    return result;
  }
  function waitForMutations() {
    const pending = mutationPromise;
    if (!pending) return Promise.resolve(authenticated);
    return pending.then(() => {
      return mutationPromise && mutationPromise !== pending ? waitForMutations() : authenticated;
    }, error => {
      if (mutationPromise && mutationPromise !== pending) return waitForMutations();
      throw error;
    });
  }
  function rememberMutationSession(data) {
    // The next queued request needs the CSRF token for the cookie just issued,
    // even when this intermediate identity must not be shown to the interface.
    if (data?.authenticated === true && typeof data.csrf_token === 'string') csrf = data.csrf_token;
    else if (data?.authenticated === false) csrf = '';
    if (typeof data?.authenticated === 'boolean') mutationSession = data;
  }
  function mutateSession(operation) {
    const predecessor = mutationPromise;
    if (!predecessor) mutationSession = null;
    const ticket = ++generation;
    refreshPromise = null; initializationPromise = null; initializing = false; authenticating = true;
    // Serialize the HTTP mutations, not just their UI updates: an older login
    // must not issue a new session cookie after a later logout has completed.
    const task = Promise.resolve(predecessor).catch(() => {}).then(() => operation(ticket)).catch(error => {
      if (ticket === generation && mutationSession) setState(mutationSession);
      if (readyPromise === task) readyPromise = Promise.resolve(authenticated);
      throw error;
    }).finally(() => {
      if (mutationPromise === task) { mutationPromise = null; mutationSession = null; authenticating = false; }
    });
    mutationPromise = task; readyPromise = task;
    return waitForMutations();
  }
  function authenticate(body) {
    return mutateSession(async ticket => {
      try {
        const data = await request(body);
        rememberMutationSession(data);
        if (ticket !== generation) return authenticated;
        pendingProof = ''; linkError = ''; passwordConfigured = true;
        setState(data); clearLegacy(); broadcast();
        readyPromise = Promise.resolve(authenticated);
        if (!redirecting && !['/admin-mobile-home.html', '/admin-mobile-menu.html'].includes(location.pathname) && workspacePaths.has(data.return_to) && workspaces.includes(Object.keys(workspaceRoutes).find(name => workspaceRoutes[name] === data.return_to)) && data.return_to !== location.pathname) location.replace(data.return_to);
        return authenticated;
      } catch (error) {
        if (ticket === generation && body.action === 'set_password' && error.status === 401) pendingProof = '';
        throw error;
      }
    });
  }
  async function passwordLogin(accountUsername, password) {
    const normalized = loginUsername(accountUsername);
    if (typeof password !== 'string' || !password || [...password].length > 128) throw new Error('Enter your password.');
    return authenticate({ action: 'password_login', username: normalized, password });
  }
  async function setPassword(password, confirmation) {
    if (!pendingProof) throw new Error('Request a new password setup link.');
    if (typeof password !== 'string' || [...password].length < 12 || [...password].length > 128) throw new Error('Use a password with 12 to 128 characters.');
    if (password !== confirmation) throw new Error('The passwords do not match. Enter the same password in both fields.');
    return authenticate({ action: 'set_password', token: pendingProof, password });
  }

  async function requireTeamManager() {
    await ready();
    if (!authenticated || !canManageTeam) {
      const error = new Error('Team management requires your ADMIN account.'); error.status = 403; throw error;
    }
  }
  function checkedAccountId(value) {
    if (typeof value !== 'string' || !accountIdPattern.test(value)) throw new Error('Choose a team account.');
    return value;
  }
  async function teamAccounts() {
    await requireTeamManager();
    const result = await request(null, {}, teamEndpoint);
    if (!Array.isArray(result.accounts)) throw new Error('Team accounts could not be loaded. Try again.');
    return result;
  }
  async function updateTeamAccount(changes) {
    await requireTeamManager();
    if (!changes || !Number.isSafeInteger(changes.version) || changes.version < 1) throw new Error('Reload this account before saving.');
    const body = { action: 'team_update', account_id: checkedAccountId(changes.account_id), version: changes.version };
    if (Object.hasOwn(changes, 'username')) body.username = loginUsername(changes.username);
    if (Object.hasOwn(changes, 'email')) {
      const email = typeof changes.email === 'string' ? changes.email.trim() : '';
      if (!email || email.length > 254 || /[\s<>]/.test(email) || !/^[^@]+@[^@]+\.[^@]+$/.test(email)) throw new Error('Enter a valid recovery email.');
      body.email = email;
    }
    if (Object.hasOwn(changes, 'password')) {
      if (typeof changes.password !== 'string' || [...changes.password].length < 12 || [...changes.password].length > 128) throw new Error('Use a password with 12 to 128 characters.');
      body.password = changes.password;
    }
    if (Object.keys(body).length === 3) throw new Error('Enter the account details you want to change.');
    return request(body);
  }
  async function openTeamAccount(accountId) {
    await requireTeamManager();
    return authenticate({ action: 'team_view_start', account_id: checkedAccountId(accountId) });
  }
  async function returnToAdmin() {
    await ready();
    if (!authenticated || !impersonating) throw new Error('There is no ADMIN session to return to.');
    return authenticate({ action: 'team_view_stop' });
  }

  function bindForm({ form, heading, description, status, error, workspace, onAuthenticated }) {
    const accountUsername = form.querySelector('[data-admin-username]');
    const usernameField = form.querySelector('[data-admin-username-field]');
    const password = form.querySelector('[data-admin-password]');
    const passwordLabel = form.querySelector('[data-admin-password-label]');
    const confirm = form.querySelector('[data-admin-password-confirm]');
    const confirmField = form.querySelector('[data-admin-confirm-field]');
    const hint = form.querySelector('[data-admin-password-hint]');
    const submit = form.querySelector('[type="submit"]');
    const setup = form.querySelector('[data-admin-request-setup]');
    const normalHeading = heading.textContent, normalDescription = description.textContent;
    let busy = true;
    function showError(message) { error.textContent = message; error.hidden = !message; }
    function render() {
      const creating = Boolean(pendingProof);
      heading.textContent = creating ? 'Set your password' : normalHeading;
      description.textContent = creating ? 'Choose a password for your account. After saving, this browser stays signed in for seven days.' : normalDescription;
      usernameField.hidden = creating;
      accountUsername.disabled = busy || creating;
      accountUsername.required = !creating;
      passwordLabel.textContent = creating ? 'New password' : 'Password';
      password.autocomplete = creating ? 'new-password' : 'current-password';
      confirmField.hidden = !creating; confirm.disabled = !creating || busy; confirm.required = creating;
      hint.hidden = !creating;
      hint.textContent = 'Use 12–128 characters. Spaces and passphrases are welcome.';
      password.disabled = busy;
      submit.disabled = busy || redirecting;
      submit.textContent = busy ? 'Please wait…' : creating ? 'Save password and enter' : 'Sign in';
      setup.disabled = busy;
      setup.textContent = creating ? 'Back to sign in' : 'Reset password';
      form.setAttribute('aria-busy', String(busy));
      if (!creating) confirm.value = '';
    }
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy) return;
      showError(''); status.hidden = true;
      const value = password.value, confirmation = confirm.value;
      busy = true; render();
      try {
        const signedIn = pendingProof ? await setPassword(value, confirmation) : await passwordLogin(accountUsername.value, value);
        if (signedIn && onAuthenticated) await onAuthenticated();
      } catch (failure) { showError(failure.message); }
      finally { password.value = ''; confirm.value = ''; busy = false; render(); }
    });
    setup.addEventListener('click', async () => {
      if (busy) return;
      if (pendingProof) {
        pendingProof = ''; linkError = ''; render();
        accountUsername.focus();
        status.textContent = 'Enter your username to sign in or request a new password link.';
        status.hidden = false;
        return;
      }
      busy = true; showError(''); status.hidden = true; render();
      try {
        const result = await requestSetup(accountUsername.value, workspace);
        status.textContent = result.message || 'If this account exists, a password link has been sent to its registered email. It expires in 30 minutes.';
        status.hidden = false;
      } catch (failure) { showError(failure.message); }
      finally { password.value = ''; confirm.value = ''; busy = false; render(); }
    });
    window.addEventListener('pure-admin-auth-change', render);
    render();
    ready().then(async signedIn => {
      if (linkError) showError(linkError);
      if (signedIn && onAuthenticated) await onAuthenticated();
    }).catch(failure => showError(failure.message)).finally(() => { busy = false; render(); });
    return Object.freeze({ render });
  }
  async function adminFetch(url, options = {}) {
    await ready();
    if (!authenticated) { const error = new Error('Sign in to your admin workspace.'); error.status = 401; throw error; }
    const target = new URL(url, location.href);
    if (target.origin !== location.origin) throw new Error('Admin requests must stay on this site.');
    const headers = new Headers(options.headers || {});
    headers.delete('x-admin-password');
    if (!['GET', 'HEAD', 'OPTIONS'].includes((options.method || 'GET').toUpperCase())) headers.set('x-pure-admin-csrf', csrf);
    const requestSession = csrf;
    const response = await fetch(target.href, { ...options, headers, credentials: 'same-origin', cache: 'no-store' });
    if (response.status === 401 && requestSession === csrf && !mutationPromise) {
      ++generation; refreshPromise = null; readyPromise = Promise.resolve(false);
      setState({ authenticated: false });
    }
    return response;
  }
  function logout() {
    return mutateSession(async ticket => {
      const data = await request({ action: 'logout' });
      rememberMutationSession(data);
      if (ticket !== generation) return authenticated;
      ++generation;
      pendingProof = ''; linkError = ''; clearLegacy(); setState({ authenticated: false });
      readyPromise = Promise.resolve(false); broadcast();
      return false;
    });
  }
  window.addEventListener('storage', event => {
    if (event.key === syncKey) refresh().catch(() => {});
  });
  window.addEventListener('focus', () => {
    // A connection failure is not evidence that the session was revoked.
    // Successful session responses and authenticated API 401s still lock it.
    if (readyPromise && !initializing && !authenticating && !pendingProof && !linkError) refresh().catch(() => {});
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) { setState({ authenticated: false }); readyPromise = null; ready().catch(() => {}); }
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applyAccessUI, { once: true });
  window.PureAdminAuth = Object.freeze({
    ready, passwordLogin, requestSetup, setPassword, bindForm, fetch: adminFetch, logout, refresh,
    teamAccounts, updateTeamAccount, openTeamAccount, returnToAdmin,
    get authenticated() { return authenticated; },
    get pendingSetup() { return Boolean(pendingProof); },
    get passwordConfigured() { return passwordConfigured; },
    get expiresAt() { return expiresAt; },
    get username() { return username; },
    get role() { return role; },
    get workspaces() { return workspaces; },
    get canManageTeam() { return authenticated && canManageTeam; },
    get impersonating() { return authenticated ? impersonating : null; },
    canAccess(workspace) { return authenticated && workspaces.includes(workspace); }
  });
})();
