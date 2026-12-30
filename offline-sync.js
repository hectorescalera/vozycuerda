(function (global) {
  const CACHE_KEY = 'trio_legarbo_offline_cache_v1';
  const SESSION_KEY = 'trio_legarbo_supabase_session_v1';
  const PAGE_SIZE = 1000;
  const TABLES = ['songs', 'setlists'];
  const EMAIL_KEY = 'trio_legarbo_owner_email_v1';
  const config = global.SUPABASE_CONFIG || {};

  let hooks = null;
  let cacheReadError = null;
  let cache = readCache();
  let session = readSession();
  let syncTask = null;
  let syncTimer = null;
  let messageTimer = null;
  let applyingRemote = false;
  let statusMessage = '';
  let statusKind = 'normal';
  let controlsBound = false;
  let lastSyncAt = 0;
  const MAGIC_LINK_COOLDOWN_KEY = 'trio_legarbo_magic_link_last_sent_v1';

  function emptyCache() {
    return { version: 1, songs: {}, setlists: {} };
  }

  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return emptyCache();
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') throw new Error('formato de caché inválido');
      const songs = parsed.songs && typeof parsed.songs === 'object' && !Array.isArray(parsed.songs)
        ? parsed.songs
        : {};
      const setlists = parsed.setlists && typeof parsed.setlists === 'object' && !Array.isArray(parsed.setlists)
        ? parsed.setlists
        : {};
      return {
        version: 1,
        songs,
        setlists
      };
    } catch (error) {
      cacheReadError = error;
      return emptyCache();
    }
  }

  function readSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed.access_token === 'string'
        ? parsed
        : null;
    } catch (error) {
      cacheReadError = cacheReadError || error;
      return null;
    }
  }

  function isConfigured() {
    return /^https:\/\/[^/]+$/i.test(String(config.url || '').replace(/\/+$/, ''))
      && typeof config.anonKey === 'string'
      && config.anonKey.trim().length > 0;
  }

  function baseUrl() {
    return String(config.url).replace(/\/+$/, '');
  }

  function saveCache() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
      cacheReadError = null;
      return true;
    } catch (error) {
      setStatus(`No se pudo guardar la caché local: ${error.message}`, 'error');
      return false;
    }
  }

  function persistSession() {
    try {
      if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else localStorage.removeItem(SESSION_KEY);
    } catch (error) {
      setStatus(`No se pudo guardar la sesión en este dispositivo: ${error.message}`, 'error');
    }
    updateAuthButtons();
  }

  function stableStringify(value) {
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
    if (value && typeof value === 'object') {
      return `{${Object.keys(value).sort().map((key) => (
        `${JSON.stringify(key)}:${stableStringify(value[key])}`
      )).join(',')}}`;
    }
    return JSON.stringify(value);
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function nextTimestamp(previous) {
    const previousTime = previous ? Date.parse(previous) : 0;
    return new Date(Math.max(Date.now(), Number.isFinite(previousTime) ? previousTime + 1 : 0)).toISOString();
  }

  function pendingCount() {
    return TABLES.reduce((count, table) => (
      count + Object.values(cache[table]).filter((record) => !record.synced).length
    ), 0);
  }

  function idleSyncKind() {
    if (!isConfigured() || !navigator.onLine) {
      return pendingCount() ? 'pending' : 'offline';
    }
    if (pendingCount()) return 'pending';
    return session && session.user ? 'synced' : 'readonly';
  }

  function updateSyncIndicator(kind, message) {
    const indicators = {
      synced: { icon: 'cloud_done', label: 'Sincronizado' },
      pending: { icon: 'cloud_upload', label: 'Cambios pendientes de subir' },
      uploading: { icon: 'cloud_upload', label: 'Subiendo cambios' },
      downloading: { icon: 'cloud_download', label: 'Descargando cambios' },
      working: { icon: 'cloud_sync', label: 'Sincronizando' },
      offline: { icon: 'cloud_off', label: 'Sin conexión' },
      error: { icon: 'cloud_alert', label: 'Error de sincronización' },
      readonly: { icon: 'cloud', label: 'En línea · solo lectura; inicia sesión para publicar' },
      normal: { icon: 'cloud', label: 'Estado de sincronización' }
    };
    const indicator = indicators[kind] || indicators.normal;
    document.querySelectorAll('[data-sync-settings-open]').forEach((button) => {
      const icon = button.querySelector('[data-sync-icon]');
      if (icon) icon.textContent = indicator.icon;
      button.dataset.syncState = kind || 'normal';
      button.setAttribute('aria-label', `${indicator.label}. Abrir sincronización`);
      button.setAttribute('title', message || indicator.label);
    });
  }

  function setStatus(message, kind) {
    const statusKindValue = kind || 'normal';
    document.querySelectorAll('[data-sync-status]').forEach((element) => {
      element.textContent = message;
      element.dataset.kind = statusKindValue;
      element.setAttribute('title', message);
    });
    updateSyncIndicator(statusKindValue, message);
  }

  function renderStatus() {
    if (statusMessage) {
      setStatus(statusMessage, statusKind);
      return;
    }
    const pending = pendingCount();
    if (cacheReadError) {
      setStatus(`No se pudo leer la caché local: ${cacheReadError.message}`, 'error');
    } else if (!isConfigured()) {
      setStatus(
        pending
          ? 'Guardado local · cambios pendientes de configurar Supabase'
          : 'Solo local · falta configurar Supabase',
        pending ? 'pending' : 'offline'
      );
    } else if (!navigator.onLine) {
      setStatus(offlineStatusMessage(), 'offline');
    } else if (pending && !session) {
      setStatus(`Guardado local · ${pending} pendiente(s); inicia sesión para publicar`, 'pending');
    } else if (pending) {
      setStatus(`${pending} cambio(s) pendiente(s) de sincronizar`, 'pending');
    } else if (session && session.user) {
      setStatus(`Sincronizado · ${session.user.email || 'dueño'}`, 'synced');
    } else {
      setStatus('En línea · lectura pública', 'readonly');
    }
  }

  function showMessage(message, kind) {
    statusMessage = message;
    statusKind = kind || 'normal';
    if (messageTimer) window.clearTimeout(messageTimer);
    setStatus(message, statusKind);
    if (statusKind === 'normal' || statusKind === 'synced') {
      updateSyncIndicator(idleSyncKind(), message);
    }
    const toast = document.getElementById('sync-toast');
    if (toast) {
      toast.textContent = message;
      toast.dataset.kind = kind || 'normal';
      toast.hidden = false;
    }
    messageTimer = window.setTimeout(() => {
      statusMessage = '';
      statusKind = 'normal';
      if (toast) toast.hidden = true;
      renderStatus();
    }, 5000);
  }

  function isNetworkUnavailable(error) {
    const message = String(error && error.message ? error.message : error);
    return !navigator.onLine
      || /failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(message);
  }

  function offlineStatusMessage() {
    const pending = pendingCount();
    return pending
      ? `Sin conexión · usando datos guardados · ${pending} cambio(s) pendiente(s)`
      : 'Sin conexión · usando datos guardados';
  }

  function reportSyncFailure(error, context) {
    if (isNetworkUnavailable(error)) {
      setStatus(offlineStatusMessage(), 'offline');
      return;
    }
    setStatus(`${context}: ${authErrorMessage(error)}`, 'error');
  }

  function updateAuthButtons() {
    document.querySelectorAll('[data-sync-auth]').forEach((button) => {
      button.textContent = session && session.user ? 'Cerrar sesión' : 'Acceso del dueño';
      button.setAttribute(
        'aria-label',
        session && session.user ? 'Cerrar sesión del dueño' : 'Iniciar sesión del dueño'
      );
    });
    document.querySelectorAll('[data-password-change]').forEach((button) => {
      button.hidden = !(session && session.user);
    });
  }

  function rememberEmail(email) {
    if (!email) return;
    try {
      localStorage.setItem(EMAIL_KEY, email);
    } catch (error) {
      setStatus(`No se pudo recordar el correo en este dispositivo: ${error.message}`, 'error');
    }
  }

  function getRememberedEmail() {
    try {
      return localStorage.getItem(EMAIL_KEY) || '';
    } catch (error) {
      setStatus(`No se pudo leer el correo guardado: ${error.message}`, 'error');
      return '';
    }
  }

  function isInvalidRefreshToken(error) {
    const message = String(error && error.message ? error.message : error);
    return /refresh.?token.*(not.?found|invalid|expired|already.?used|revoked)|invalid refresh token/i.test(message);
  }

  function makeRecord(table, data, existing) {
    const id = String(data.id || '');
    if (!id) return null;
    const dataCopy = clone(data);
    if (existing && !existing.deleted_at && stableStringify(existing.data) === stableStringify(dataCopy)) {
      return existing;
    }
    return {
      id,
      owner_id: existing ? existing.owner_id || null : session && session.user ? session.user.id : null,
      data: dataCopy,
      updated_at: nextTimestamp(existing && existing.updated_at),
      deleted_at: null,
      synced: false
    };
  }

  function capture(songs, setlists) {
    if (applyingRemote || !hooks) return;
    let changed = false;
    [
      ['songs', songs],
      ['setlists', setlists]
    ].forEach(([table, items]) => {
      (Array.isArray(items) ? items : []).forEach((item) => {
        const id = String(item && item.id || '');
        if (!id) return;
        const existing = cache[table][id];
        const record = makeRecord(table, item, existing);
        if (record && record !== existing) {
          cache[table][id] = record;
          changed = true;
        }
      });
    });

    if (!changed) {
      renderStatus();
      return;
    }
    if (saveCache()) {
      renderStatus();
      scheduleSync();
    }
  }

  function markDeleted(table, id) {
    if (!TABLES.includes(table)) throw new Error(`Tipo de registro inválido: ${table}`);
    const key = String(id);
    const existing = cache[table][key] || {
      id: key,
      owner_id: session && session.user ? session.user.id : null,
      data: table === 'songs'
        ? { id: key, title: key }
        : { id: key, name: key, category: '' },
      updated_at: new Date(0).toISOString()
    };
    cache[table][key] = Object.assign({}, existing, {
      updated_at: nextTimestamp(existing.updated_at),
      deleted_at: new Date().toISOString(),
      synced: false
    });
    if (saveCache()) {
      renderStatus();
      scheduleSync();
    }
  }

  function discardLocalRecord(table, id) {
    if (!TABLES.includes(table)) throw new Error(`Tipo de registro inválido: ${table}`);
    const key = String(id);
    if (!Object.prototype.hasOwnProperty.call(cache[table], key)) return;
    delete cache[table][key];
    saveCache();
    renderStatus();
  }

  function normalizeSession(payload) {
    const expiresAt = Number(payload.expires_at)
      || Math.floor(Date.now() / 1000) + Number(payload.expires_in || 3600);
    return {
      access_token: payload.access_token,
      refresh_token: payload.refresh_token,
      token_type: payload.token_type || 'bearer',
      expires_at: expiresAt,
      user: payload.user || null
    };
  }

  async function refreshSession() {
    if (!session || !session.refresh_token) {
      if (session) {
        rememberEmail(session.user && session.user.email);
        session = null;
        persistSession();
      }
      throw new Error('No hay una sesión válida. Inicia sesión con el correo y la contraseña de la cuenta dueña.');
    }
    try {
      const response = await request(
        'auth/v1/token?grant_type=refresh_token',
        { method: 'POST', body: { refresh_token: session.refresh_token } },
        { useSession: false, allowRefresh: false }
      );
      session = normalizeSession(response);
      persistSession();
      return session;
    } catch (error) {
      if (isInvalidRefreshToken(error)) {
        rememberEmail(session && session.user && session.user.email);
        session = null;
        persistSession();
      }
      throw error;
    }
  }

  async function request(path, options, requestOptions) {
    if (!isConfigured()) throw new Error('Configura primero la URL y la clave anon de Supabase.');
    const opts = options || {};
    const requestOpts = requestOptions || {};
    const useSession = requestOpts.useSession !== false;
    const retryRefresh = requestOpts.allowRefresh !== false;
    if (
      useSession &&
      session &&
      session.refresh_token &&
      Number(session.expires_at) <= Math.floor(Date.now() / 1000) + 60
    ) {
      await refreshSession();
    }

    const headers = new Headers(opts.headers || {});
    headers.set('apikey', config.anonKey);
    if (useSession && session) {
      headers.set('Authorization', `Bearer ${session.access_token}`);
    } else if (/^eyJ/.test(config.anonKey)) {
      headers.set('Authorization', `Bearer ${config.anonKey}`);
    } else {
      headers.delete('Authorization');
    }
    let body = opts.body;
    if (body !== undefined && typeof body !== 'string') {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(body);
    }

    const response = await fetch(`${baseUrl()}/${path}`, {
      method: opts.method || 'GET',
      headers,
      body
    });
    const raw = await response.text();
    let result = null;
    if (raw) {
      try {
        result = JSON.parse(raw);
      } catch (_) {
        result = raw;
      }
    }

    if (response.status === 401 && useSession && session && retryRefresh) {
      await refreshSession();
      return request(path, opts, { useSession, allowRefresh: false });
    }
    if (!response.ok) {
      const detail = result && (result.message || result.msg || result.error_description || result.error);
      throw new Error(detail || `Supabase respondió ${response.status}.`);
    }
    return result;
  }

  async function fetchTable(table) {
    const columns = table === 'songs'
      ? 'id,owner_id,title,category,data,updated_at,deleted_at'
      : 'id,owner_id,name,category,data,updated_at,deleted_at';
    const rows = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const query = new URLSearchParams({
        select: columns,
        order: 'id.asc',
        limit: String(PAGE_SIZE),
        offset: String(offset)
      });
      const page = await request(`rest/v1/${table}?${query.toString()}`);
      if (!Array.isArray(page)) throw new Error(`Supabase devolvió datos inválidos para ${table}.`);
      rows.push(...page);
      if (page.length < PAGE_SIZE) break;
    }
    return rows;
  }

  function recordFromRemote(row) {
    if (!row || !row.id || !row.data || typeof row.data !== 'object') {
      throw new Error('Supabase devolvió un registro incompleto.');
    }
    return {
      id: String(row.id),
      owner_id: row.owner_id || null,
      data: clone(row.data),
      updated_at: row.updated_at || new Date(0).toISOString(),
      deleted_at: row.deleted_at || null,
      synced: true
    };
  }

  function sameRecord(left, right) {
    return Boolean(left)
      && Boolean(right)
      && Boolean(left.deleted_at) === Boolean(right.deleted_at)
      && stableStringify(left.data) === stableStringify(right.data);
  }

  function mergeRemote(table, rows) {
    const remoteIds = new Set();
    rows.forEach((row) => {
      const remote = recordFromRemote(row);
      remoteIds.add(remote.id);
      const local = cache[table][remote.id];
      if (!local || sameRecord(local, remote)) {
        cache[table][remote.id] = remote;
        return;
      }
      local.owner_id = remote.owner_id;
      if (local.deleted_at && !remote.deleted_at && !local.synced) return;
      const localTime = Date.parse(local.updated_at) || 0;
      const remoteTime = Date.parse(remote.updated_at) || 0;
      if (remoteTime > localTime) {
        cache[table][remote.id] = remote;
      } else {
        local.synced = false;
      }
    });

    Object.values(cache[table]).forEach((local) => {
      if (!remoteIds.has(local.id) && local.synced) {
        local.synced = false;
        local.updated_at = nextTimestamp(local.updated_at);
      }
    });
  }

  function remotePayload(table, record, ownerId) {
    const common = {
      id: record.id,
      owner_id: ownerId,
      category: record.data.category || '',
      data: record.data,
      updated_at: record.updated_at,
      deleted_at: record.deleted_at
    };
    return table === 'songs'
      ? Object.assign(common, { title: record.data.title || '' })
      : Object.assign(common, { name: record.data.name || '', category: record.data.category || '' });
  }

  async function pushPending(table, remoteRows, errors) {
    const remoteById = new Map(remoteRows.map((row) => [String(row.id), recordFromRemote(row)]));
    for (const record of Object.values(cache[table])) {
      if (record.synced) continue;
      const remote = remoteById.get(record.id);
      if (remote && sameRecord(record, remote)) {
        cache[table][record.id] = remote;
        continue;
      }
      if (!session || !session.user) continue;
      if (record.owner_id && record.owner_id !== session.user.id) {
        if (remote) {
          errors.push(`${record.data.title || record.data.name || record.id}: el registro en Supabase pertenece a otra cuenta.`);
          continue;
        }
        record.owner_id = session.user.id;
      }
      const ownerId = record.owner_id || session.user.id;
      try {
        const query = new URLSearchParams({ on_conflict: 'id' });
        const result = await request(`rest/v1/${table}?${query.toString()}`, {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
          body: [remotePayload(table, record, ownerId)]
        });
        const saved = Array.isArray(result) && result.length ? recordFromRemote(result[0]) : null;
        cache[table][record.id] = saved || Object.assign({}, record, {
          owner_id: ownerId,
          synced: true
        });
        remoteById.set(record.id, cache[table][record.id]);
      } catch (error) {
        errors.push(`${record.data.title || record.data.name || record.id}: ${error.message}`);
      }
    }
  }

  function getCollectionsFromCache() {
    const collections = {};
    TABLES.forEach((table) => {
      collections[table] = Object.values(cache[table])
        .filter((record) => !record.deleted_at && record.data)
        .map((record) => clone(record.data));
    });
    return collections;
  }

  async function performSync() {
    if (!hooks) throw new Error('La sincronización todavía no está inicializada.');
    if (!navigator.onLine) {
      renderStatus();
      return false;
    }

    const local = hooks.getCollections();
    capture(local.songs, local.setlists);
    setStatus('Descargando cambios…', 'downloading');
    const [remoteSongs, remoteSetlists] = await Promise.all([
      fetchTable('songs'),
      fetchTable('setlists')
    ]);

    mergeRemote('songs', remoteSongs);
    mergeRemote('setlists', remoteSetlists);
    const errors = [];
    if (pendingCount() && session && session.user) {
      setStatus('Subiendo cambios…', 'uploading');
    }
    await pushPending('songs', remoteSongs, errors);
    await pushPending('setlists', remoteSetlists, errors);
    saveCache();

    applyingRemote = true;
    try {
      hooks.applyCollections(getCollectionsFromCache());
    } finally {
      applyingRemote = false;
    }
    lastSyncAt = Date.now();

    if (errors.length) {
      const summary = errors.slice(0, 2).join(' · ');
      setStatus(`Sincronización parcial: ${summary}`, 'error');
      return true;
    }
    statusMessage = '';
    statusKind = 'normal';
    renderStatus();
    return true;
  }

  function syncNow() {
    if (!isConfigured()) {
      showMessage('Agrega la URL y la clave anon en supabase-config.js para activar la nube.', 'error');
      return Promise.resolve(false);
    }
    if (!navigator.onLine) {
      showMessage(offlineStatusMessage(), 'offline');
      return Promise.resolve(false);
    }
    if (syncTask) return syncTask;
    if (syncTimer) {
      window.clearTimeout(syncTimer);
      syncTimer = null;
    }
    syncTask = performSync()
      .catch((error) => {
        reportSyncFailure(error, 'No se pudo sincronizar');
        throw error;
      })
      .finally(() => {
        syncTask = null;
      });
    return syncTask;
  }

  function refreshIfStale() {
    if (!isConfigured() || !navigator.onLine || Date.now() - lastSyncAt < 30000) {
      return Promise.resolve(false);
    }
    return syncNow().catch((error) => {
      reportSyncFailure(error, 'No se pudo actualizar desde Supabase');
      return false;
    });
  }

  function scheduleSync() {
    if (!isConfigured() || !navigator.onLine) return;
    if (syncTimer) window.clearTimeout(syncTimer);
    syncTimer = window.setTimeout(() => {
      syncNow().catch((error) => reportSyncFailure(error, 'No se pudo sincronizar'));
    }, 500);
  }

  async function sendMagicLink(email) {
    if (!isConfigured()) throw new Error('Configura primero Supabase en supabase-config.js.');
    rememberEmail(email);
    const isLocalHost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    if (location.protocol !== 'https:' && !isLocalHost) {
      throw new Error('Abre la app desde localhost o HTTPS para recibir el enlace mágico.');
    }
    const redirect = new URL(location.href);
    redirect.hash = '';
    const query = new URLSearchParams({ redirect_to: redirect.toString() });
    await request(`auth/v1/otp?${query.toString()}`, {
      method: 'POST',
      body: { email, create_user: false }
    }, { useSession: false, allowRefresh: false });
    try {
      localStorage.setItem(MAGIC_LINK_COOLDOWN_KEY, String(Date.now()));
    } catch (_) {
      // The request still succeeds when local cooldown storage is unavailable.
    }
  }

  async function signInWithPassword(email, password) {
    if (!isConfigured()) throw new Error('Configura primero Supabase en supabase-config.js.');
    if (!password || password.length < 6) {
      throw new Error('Ingresa la contraseña de la cuenta del dueño.');
    }
    rememberEmail(email);
    const result = await request('auth/v1/token?grant_type=password', {
      method: 'POST',
      body: { email, password }
    }, { useSession: false, allowRefresh: false });
    session = normalizeSession(result);
    session.user = result.user || null;
    persistSession();
    const authModal = document.getElementById('modal-auth');
    if (authModal) authModal.hidden = true;
    showMessage(`Sesión iniciada${session.user && session.user.email ? `: ${session.user.email}` : ''}.`, 'synced');
    syncNow().catch((error) => reportSyncFailure(error, 'No se pudo sincronizar'));
  }

  async function changePassword(password) {
    if (!session || !session.user) throw new Error('Inicia sesión para cambiar la contraseña.');
    if (!password || password.length < 8) {
      throw new Error('La contraseña debe tener al menos 8 caracteres.');
    }
    const user = await request('auth/v1/user', {
      method: 'PUT',
      body: { password }
    });
    if (user && typeof user === 'object') session.user = user;
    persistSession();
  }

  function magicLinkCooldownMessage() {
    let lastSentAt = 0;
    try {
      lastSentAt = Number(localStorage.getItem(MAGIC_LINK_COOLDOWN_KEY)) || 0;
    } catch (_) {
      return null;
    }
    const remainingSeconds = Math.ceil((lastSentAt + 60000 - Date.now()) / 1000);
    return remainingSeconds > 0
      ? `Ya se solicitó un enlace recientemente. Espera ${remainingSeconds} segundo(s) antes de intentar de nuevo.`
      : null;
  }

  function authErrorMessage(error) {
    const message = String(error && error.message ? error.message : error);
    if (/rate limit|too many requests|email rate/i.test(message)) {
      return 'Supabase rechazó el correo por límite de envío. Espera a que se restablezca el límite o configura un proveedor SMTP propio en Supabase.';
    }
    if (/invalid login credentials|invalid email or password/i.test(message)) {
      return 'El correo o la contraseña no coinciden. Para el primer acceso o si olvidaste la contraseña, usa el enlace de acceso una vez en este navegador y luego ve a Sincronización > Cambiar contraseña.';
    }
    if (isInvalidRefreshToken(error)) {
      return 'La sesión guardada en este dispositivo venció. Inicia sesión una vez más; el correo ya queda recordado.';
    }
    return message;
  }

  async function handleAuthCallback() {
    const params = new URLSearchParams(location.hash.replace(/^#/, ''));
    const error = params.get('error_description') || params.get('error');
    if (error) {
      history.replaceState(null, document.title, location.pathname + location.search);
      throw new Error(error.replace(/\+/g, ' '));
    }
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');
    if (!accessToken || !refreshToken) return false;
    session = normalizeSession({
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: params.get('expires_in'),
      expires_at: params.get('expires_at')
    });
    const user = await request('auth/v1/user', {}, { allowRefresh: false });
    session.user = user;
    rememberEmail(user.email);
    persistSession();
    history.replaceState(null, document.title, location.pathname + location.search);
    const authModal = document.getElementById('modal-auth');
    if (authModal) authModal.hidden = true;
    showMessage(`Sesión iniciada${user.email ? `: ${user.email}` : ''}.`, 'synced');
    return true;
  }

  async function signOut() {
    rememberEmail(session && session.user && session.user.email);
    if (session && session.access_token && isConfigured()) {
      try {
        await request('auth/v1/logout', { method: 'POST' });
      } finally {
        session = null;
        persistSession();
        renderStatus();
      }
    } else {
      session = null;
      persistSession();
      renderStatus();
    }
  }

  function bindControls() {
    if (controlsBound) return;
    controlsBound = true;
    const emailInput = document.getElementById('auth-email');
    if (emailInput) {
      emailInput.value = session && session.user && session.user.email
        ? session.user.email
        : getRememberedEmail();
    }

    document.addEventListener('click', (event) => {
      const settingsButton = event.target.closest('[data-sync-settings-open]');
      if (settingsButton) {
        const settingsModal = document.getElementById('modal-sync-settings');
        if (settingsModal) settingsModal.hidden = false;
        return;
      }
      const syncButton = event.target.closest('[data-sync-now]');
      if (syncButton) {
        syncButton.disabled = true;
        syncNow()
          .catch((error) => reportSyncFailure(error, 'No se pudo sincronizar'))
          .finally(() => { syncButton.disabled = false; });
        return;
      }
      const passwordChangeButton = event.target.closest('[data-password-change]');
      if (passwordChangeButton) {
        const settingsModal = document.getElementById('modal-sync-settings');
        const passwordModal = document.getElementById('modal-password-change');
        if (settingsModal) settingsModal.hidden = true;
        if (passwordModal) passwordModal.hidden = false;
        const form = document.getElementById('change-password-form');
        if (form) form.reset();
        document.getElementById('change-password-status').textContent = '';
        document.getElementById('new-owner-password').focus();
        return;
      }
      const authButton = event.target.closest('[data-sync-auth]');
      if (!authButton) return;
      if (session && session.user) {
        signOut().catch((error) => setStatus(`No se pudo cerrar sesión: ${error.message}`, 'error'));
      } else {
        const settingsModal = document.getElementById('modal-sync-settings');
        if (settingsModal) settingsModal.hidden = true;
        const modal = document.getElementById('modal-auth');
        if (modal) modal.hidden = false;
        const status = document.getElementById('auth-status');
        if (status) status.textContent = '';
      }
    });

    const form = document.getElementById('auth-form');
    if (form) {
      const passwordButton = document.getElementById('auth-password-login');
      passwordButton.addEventListener('click', async () => {
        const email = document.getElementById('auth-email').value.trim();
        const password = document.getElementById('auth-password').value;
        const status = document.getElementById('auth-status');
        if (!email) {
          status.textContent = 'Escribe el correo de la cuenta dueña de Supabase.';
          return;
        }
        passwordButton.disabled = true;
        status.textContent = 'Iniciando sesión…';
        try {
          await signInWithPassword(email, password);
          status.textContent = '';
        } catch (error) {
          status.textContent = `No se pudo iniciar sesión: ${authErrorMessage(error)}`;
        } finally {
          passwordButton.disabled = false;
        }
      });

      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const email = document.getElementById('auth-email').value.trim();
        const status = document.getElementById('auth-status');
        const button = document.getElementById('auth-send-link');
        const cooldownMessage = magicLinkCooldownMessage();
        if (cooldownMessage) {
          status.textContent = cooldownMessage;
          return;
        }
        button.disabled = true;
        status.textContent = 'Solicitando enlace…';
        try {
          await sendMagicLink(email);
          status.textContent = 'Revisa tu correo y abre el enlace desde este mismo navegador.';
        } catch (error) {
          status.textContent = `No se pudo enviar el enlace: ${authErrorMessage(error)}`;
        } finally {
          button.disabled = false;
        }
      });
    }

    const passwordForm = document.getElementById('change-password-form');
    if (passwordForm) {
      passwordForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const password = document.getElementById('new-owner-password').value;
        const confirmation = document.getElementById('confirm-owner-password').value;
        const status = document.getElementById('change-password-status');
        const button = document.getElementById('save-owner-password');
        if (password !== confirmation) {
          status.textContent = 'Las contraseñas no coinciden.';
          return;
        }

        button.disabled = true;
        status.textContent = 'Actualizando contraseña…';
        try {
          await changePassword(password);
          passwordForm.reset();
          document.getElementById('modal-password-change').hidden = true;
          showMessage('Contraseña actualizada. Este dispositivo conservará la sesión.', 'synced');
        } catch (error) {
          status.textContent = `No se pudo cambiar la contraseña: ${authErrorMessage(error)}`;
        } finally {
          button.disabled = false;
        }
      });
    }
  }

  async function start(options) {
    hooks = options;
    bindControls();
    updateAuthButtons();
    renderStatus();
    if (cacheReadError) setStatus(`No se pudo leer la caché local: ${cacheReadError.message}`, 'error');
    if (hooks && hooks.getCollections) {
      const local = hooks.getCollections();
      capture(local.songs, local.setlists);
    }

    const authTask = isConfigured() && location.hash
      ? handleAuthCallback()
      : Promise.resolve();
    const reportStartupError = (error) => {
      reportSyncFailure(error, 'Sincronización pendiente');
    };
    const syncWhenOnline = () => authTask
      .then(() => syncNow())
      .catch((error) => reportSyncFailure(error, 'No se pudo sincronizar'));

    window.addEventListener('online', syncWhenOnline);
    if (isConfigured() && navigator.onLine) {
      authTask
        .then(() => syncNow())
        .catch(reportStartupError);
    } else {
      renderStatus();
      authTask.catch(reportStartupError);
    }

    window.addEventListener('offline', renderStatus);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshIfStale();
    });
  }

  async function loadSharedRecord(table, id) {
    if (!TABLES.includes(table)) throw new Error(`Tipo de registro inválido: ${table}`);
    const existing = cache[table][String(id)];
    if (existing && !existing.deleted_at) return clone(existing.data);
    await syncNow();
    const refreshed = cache[table][String(id)];
    return refreshed && !refreshed.deleted_at ? clone(refreshed.data) : null;
  }

  function getCachedCollections() {
    const result = getCollectionsFromCache();
    result.deleted = {
      songs: Object.values(cache.songs).filter((record) => record.deleted_at).map((record) => record.id),
      setlists: Object.values(cache.setlists).filter((record) => record.deleted_at).map((record) => record.id)
    };
    return result;
  }

  global.OfflineSync = {
    start,
    capture,
    markDeleted,
    discardLocalRecord,
    syncNow,
    refreshIfStale,
    loadSharedRecord,
    getCachedCollections,
    isConfigured,
    showMessage,
    reportLocalFailure(error) {
      showMessage(`No se pudo guardar en este dispositivo: ${error.message}`, 'error');
    },
    reportLocalReadFailure(error) {
      showMessage(`No se pudieron leer los datos locales: ${error.message}`, 'error');
    }
  };
})(window);
