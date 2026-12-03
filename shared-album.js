(function () {
  function apiUrl(configuredOrigin) {
    if (!configuredOrigin) return new URL('api/', document.baseURI);
    try {
      const url = new URL(configuredOrigin);
      const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
      if (configuredOrigin !== url.origin || (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:'))) return null;
      return new URL('/api/', url);
    } catch {
      return null;
    }
  }

  const api = apiUrl(document.currentScript.dataset.albumApiOrigin);

  async function available() {
    if (!api) return false;
    try {
      const response = await fetch(new URL('status', api), {
        cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(4000),
      });
      return response.ok && (await response.json()).sharedAlbums === true;
    } catch {
      return false;
    }
  }

  async function request(endpoint, { token, method = 'GET', body, version } = {}) {
    if (!api) throw new Error('Shared album server is not configured');
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body) headers['Content-Type'] = 'application/json';
    if (version !== undefined) headers['If-None-Match'] = `"${version}"`;
    const response = await fetch(new URL(endpoint, api), {
      method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store',
      credentials: 'omit', signal: AbortSignal.timeout(45_000),
    });
    if (response.status === 304) return null;
    if (!response.ok) {
      const error = new Error('Shared album request failed');
      error.status = response.status;
      error.code = (await response.json().catch(() => ({}))).error;
      throw error;
    }
    return endpoint.startsWith('album/photos/') ? response.blob() : response.json();
  }

  function imageData(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',', 2)[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  async function encode(photos, known) {
    const entries = [];
    for (const { blob, album, ...photo } of photos) {
      entries.push(known.has(photo.id) ? photo : { ...photo, image: await imageData(blob) });
    }
    return entries;
  }

  async function open(token, current) {
    const snapshot = await request('album', { token, version: current?.version });
    if (!snapshot) return null;
    const existing = new Map(current?.photos.map((photo) => [photo.id, photo.blob]));
    const photos = [];
    for (let i = 0; i < snapshot.photos.length; i += 8) {
      const batch = await Promise.all(snapshot.photos.slice(i, i + 8).map(async (photo) => ({
        ...photo, album: snapshot.name, blob: existing.get(photo.id) || await request(`album/photos/${photo.id}`, { token }),
      })));
      photos.push(...batch);
    }
    return { ...snapshot, token, photos };
  }

  async function create(name, settings, photos) {
    const normalized = photos.map((photo) => ({
      ...photo,
      id: /^[0-9a-z_-]{1,64}$/i.test(photo.id) ? photo.id : crypto.randomUUID(),
      pos: photo.pos >= settings.capacity ? undefined : photo.pos,
    }));
    const upsert = await encode(normalized, new Set());
    const { token, version } = await request('albums', { method: 'POST', body: { name, settings, upsert } });
    return { token, version, name, settings, photos: normalized };
  }

  async function change(shared, { upsert = [], remove = [], settings }) {
    const known = new Set(shared.photos.map((photo) => photo.id));
    const body = { upsert: await encode(upsert, known), remove, settings, version: shared.version };
    const { version } = await request('album', { token: shared.token, method: 'PATCH', body });
    const photos = new Map(shared.photos.map((photo) => [photo.id, photo]));
    for (const id of remove) photos.delete(id);
    for (const photo of upsert) photos.set(photo.id, photo);
    return { ...shared, version, photos: [...photos.values()], settings: settings || shared.settings };
  }

  function invite(token) {
    const url = new URL(location.href);
    url.hash = token ? `album=${token}` : '';
    return url.href;
  }

  window.SharedAlbum = { available, invite, open, create, change, token: () => new URLSearchParams(location.hash.slice(1)).get('album') };
})();
