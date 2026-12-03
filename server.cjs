const { createServer } = require('node:http');
const { createHash, randomBytes } = require('node:crypto');
const { mkdir, readFile } = require('node:fs/promises');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { SHAPES, MAX_SLOTS, timeDirectionOf } = require('./shapes.js');
const { THEMES, FRAME_COLORS, frameColorOf } = require('./themes.js');

const PHOTO_ID = /^[0-9a-z_-]{1,64}$/i;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const MAX_PHOTO_BYTES = 1024 * 1024;
const MAX_ALBUM_BYTES = 32 * 1024 * 1024;
const MAX_REQUEST_BYTES = 45 * 1024 * 1024;
let uploadsInProgress = 0;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const STATIC = new Set(['index.html', 'style.css', 'manifest.webmanifest', 'app.js', 'sw.js', 'exif.js',
  'store.js', 'shapes.js', 'pixels.js', 'themes.js', 'frame-image.js', 'backup.js', 'slideshow.js', 'shared-album.js',
  'icons/mascot.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png']);

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requireInput(condition, message = 'invalid_album') {
  if (!condition) throw new RequestError(400, message);
}

function reply(res, status, value) {
  const body = value === undefined ? undefined : JSON.stringify(value);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function configuredWebOrigin(value) {
  if (!value) return null;
  const url = new URL(value);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (value !== url.origin || (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:'))) {
    throw new Error('ALBUM_WEB_ORIGIN must be an HTTPS origin, without a path or trailing slash.');
  }
  return url.origin;
}

async function readJson(req) {
  requireInput(req.headers['content-type']?.split(';')[0] === 'application/json');
  if (Number(req.headers['content-length']) > MAX_REQUEST_BYTES) throw new RequestError(413, 'album_too_large');
  if (uploadsInProgress >= 4) throw new RequestError(503, 'upload_busy');
  uploadsInProgress++;
  try {
    const chunks = [];
    let length = 0;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      length += chunk.length;
      if (length > MAX_REQUEST_BYTES) throw new RequestError(413, 'album_too_large');
      chunks.push(chunk);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch { throw new RequestError(400, 'invalid_album'); }
    requireInput(body && typeof body === 'object' && !Array.isArray(body));
    return body;
  } finally {
    uploadsInProgress--;
  }
}

function validateSettings(settings) {
  requireInput(settings && Number.isInteger(settings.capacity) && settings.capacity >= 12 &&
    settings.capacity <= MAX_SLOTS && settings.capacity % 12 === 0 &&
    Object.hasOwn(SHAPES, settings.shape) && Object.hasOwn(THEMES, settings.category) &&
    (settings.frameColor === undefined || Object.hasOwn(FRAME_COLORS, settings.frameColor)) &&
    (settings.timeDirection === undefined || settings.timeDirection === timeDirectionOf(settings.timeDirection)));
  return { capacity: settings.capacity, shape: settings.shape, category: settings.category,
    frameColor: frameColorOf(settings.frameColor), timeDirection: timeDirectionOf(settings.timeDirection) };
}

function validatePhoto(photo) {
  requireInput(photo && typeof photo.id === 'string' && PHOTO_ID.test(photo.id) &&
    typeof photo.takenAt === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(photo.takenAt) &&
    Number(photo.takenAt.slice(5, 7)) >= 1 && Number(photo.takenAt.slice(5, 7)) <= 12 &&
    typeof photo.memo === 'string' && photo.memo.length <= 40 && Number.isSafeInteger(photo.addedAt));
  const { id, takenAt, memo, addedAt, pos, crop } = photo;
  const metadata = { id, takenAt, memo, addedAt };
  if (pos !== undefined) {
    requireInput(Number.isInteger(pos) && pos >= 0 && pos < MAX_SLOTS);
    metadata.pos = pos;
  }
  if (crop !== undefined) {
    requireInput(crop && [crop.x, crop.y].every((coordinate) => Number.isFinite(coordinate) && coordinate >= 0 && coordinate <= 100));
    metadata.crop = { x: crop.x, y: crop.y };
  }
  return metadata;
}

function decodePhoto(image) {
  requireInput(typeof image === 'string' && image.length <= Math.ceil(MAX_PHOTO_BYTES / 3) * 4);
  const bytes = Buffer.from(image, 'base64');
  requireInput(bytes.length > 4 && bytes.length <= MAX_PHOTO_BYTES && bytes.toString('base64') === image &&
    bytes[0] === 0xff && bytes[1] === 0xd8 && bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9);
  return bytes;
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

async function serveStatic(req, res, pathname) {
  const file = pathname === '/' ? 'index.html' : pathname.slice(1);
  if (!['GET', 'HEAD'].includes(req.method) || !STATIC.has(file)) return reply(res, 404, { error: 'not_found' });
  const data = await readFile(path.join(__dirname, file));
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)], 'Cache-Control': 'no-cache' });
  res.end(data);
}

async function start() {
  const railway = Boolean(process.env.RAILWAY_PROJECT_ID);
  const webOrigin = configuredWebOrigin(process.env.ALBUM_WEB_ORIGIN || (railway ? 'https://photos.oddz.click' : ''));
  const volume = process.env.RAILWAY_VOLUME_MOUNT_PATH;
  if (railway && !volume) throw new Error('Attach a Railway volume before starting the shared album server.');
  const directory = path.resolve(process.env.ALBUM_DATA_DIR || volume || path.join(__dirname, '.album-data'));
  await mkdir(directory, { recursive: true });
  const db = new DatabaseSync(path.join(directory, 'albums.sqlite'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS albums (key TEXT PRIMARY KEY, version INTEGER NOT NULL, name TEXT NOT NULL, settings TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS photos (
      album TEXT NOT NULL REFERENCES albums(key), id TEXT NOT NULL,
      metadata TEXT NOT NULL, image BLOB NOT NULL, PRIMARY KEY (album, id)
    );
  `);
  const albumByKey = db.prepare('SELECT * FROM albums WHERE key = ?');
  const photoRows = db.prepare('SELECT id, metadata, length(image) AS bytes FROM photos WHERE album = ?');
  const photoImage = db.prepare('SELECT image FROM photos WHERE album = ? AND id = ?');
  const createAlbum = db.prepare('INSERT INTO albums VALUES (?, 1, ?, ?)');
  const saveAlbum = db.prepare('UPDATE albums SET version = version + 1, settings = ? WHERE key = ?');
  const addPhoto = db.prepare('INSERT INTO photos VALUES (?, ?, ?, ?)');
  const updatePhoto = db.prepare('UPDATE photos SET metadata = ? WHERE album = ? AND id = ?');
  const removePhoto = db.prepare('DELETE FROM photos WHERE album = ? AND id = ?');
  const albumCount = db.prepare('SELECT count(*) AS count FROM albums');
  const photoBytes = db.prepare('SELECT coalesce(sum(length(image)), 0) AS bytes FROM photos');
  const createTimes = [];

  function snapshot(album) {
    return { name: album.name, settings: JSON.parse(album.settings), version: album.version,
      photos: photoRows.all(album.key).map((row) => JSON.parse(row.metadata)) };
  }

  function saveChanges(album, body, creating = false) {
    const settings = body.settings === undefined && !creating ? JSON.parse(album.settings) : validateSettings(body.settings);
    const { upsert = [], remove = [] } = body;
    requireInput(Array.isArray(upsert) && upsert.length <= MAX_SLOTS && Array.isArray(remove) &&
      remove.length <= MAX_SLOTS && remove.every((id) => typeof id === 'string' && PHOTO_ID.test(id)));
    const old = new Map(photoRows.all(album.key).map((row) => [row.id, row]));
    const remaining = new Map(old);
    for (const id of remove) remaining.delete(id);
    const edits = new Map();
    for (const entry of upsert) {
      const photo = validatePhoto(entry);
      const exists = remaining.has(photo.id);
      requireInput(!edits.has(photo.id) && !remove.includes(photo.id) &&
        (exists ? entry.image === undefined : entry.image !== undefined));
      const bytes = exists ? null : decodePhoto(entry.image);
      remaining.set(photo.id, { metadata: JSON.stringify(photo), bytes: bytes?.length ?? old.get(photo.id).bytes });
      edits.set(photo.id, { photo, bytes });
    }
    const rows = [...remaining.values()];
    requireInput(rows.length <= MAX_SLOTS, 'album_full');
    const size = rows.reduce((total, row) => total + row.bytes, 0);
    const originalSize = [...old.values()].reduce((total, row) => total + row.bytes, 0);
    if (size > MAX_ALBUM_BYTES || (size > originalSize && photoBytes.get().bytes + size - originalSize > 512 * 1024 * 1024)) {
      throw new RequestError(413, 'album_too_large');
    }
    for (const id of remove) removePhoto.run(album.key, id);
    for (const { photo, bytes } of edits.values()) {
      const metadata = JSON.stringify(photo);
      if (bytes) addPhoto.run(album.key, photo.id, metadata, bytes);
      else updatePhoto.run(metadata, album.key, photo.id);
    }
    if (!creating) saveAlbum.run(JSON.stringify(settings), album.key);
  }

  function transaction(action) {
    db.exec('BEGIN IMMEDIATE');
    try { const result = action(); db.exec('COMMIT'); return result; }
    catch (err) { db.exec('ROLLBACK'); throw err; }
  }

  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const url = new URL(req.url, 'http://localhost');
      if (!url.pathname.startsWith('/api/')) return await serveStatic(req, res, url.pathname);
      const origin = req.headers.origin;
      if (webOrigin) res.setHeader('Vary', 'Origin');
      const fromWebApp = Boolean(origin && origin === webOrigin);
      if (origin && !fromWebApp && origin !== `https://${req.headers.host}` && origin !== `http://${req.headers.host}`) {
        throw new RequestError(403, 'wrong_origin');
      }
      if (fromWebApp) res.setHeader('Access-Control-Allow-Origin', webOrigin);
      if (req.method === 'OPTIONS' && fromWebApp) {
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, If-None-Match');
        return reply(res, 204);
      }
      if (req.method === 'GET' && url.pathname === '/api/status') {
        return reply(res, 200, { sharedAlbums: true });
      }
      if (req.method === 'POST' && url.pathname === '/api/albums') {
        const now = Date.now();
        while (createTimes[0] < now - 60_000) createTimes.shift();
        if (createTimes.length >= 12 || albumCount.get().count >= 1000) throw new RequestError(429, 'creation_limited');
        createTimes.push(now);
        const body = await readJson(req);
        requireInput(typeof body.name === 'string' && /^[0-9A-Za-z가-힣 ._-]{1,20}$/.test(body.name) && body.name.trim());
        const token = randomBytes(32).toString('base64url');
        const key = hashToken(token);
        const settings = validateSettings(body.settings);
        const version = transaction(() => {
          if (albumCount.get().count >= 1000) throw new RequestError(429, 'creation_limited');
          createAlbum.run(key, body.name, JSON.stringify(settings));
          saveChanges(albumByKey.get(key), body, true);
          return albumByKey.get(key).version;
        });
        return reply(res, 201, { token, version });
      }
      const photo = url.pathname.match(/^\/api\/album\/photos\/([0-9a-z_-]{1,64})$/i);
      if (url.pathname !== '/api/album' && !photo) return reply(res, 404, { error: 'not_found' });
      const token = req.headers.authorization?.slice(7);
      if (!req.headers.authorization?.startsWith('Bearer ') || !TOKEN.test(token || '')) {
        throw new RequestError(404, 'album_not_found');
      }
      const key = hashToken(token);
      const album = albumByKey.get(key);
      if (!album) throw new RequestError(404, 'album_not_found');
      if (req.method === 'GET' && photo) {
        const row = photoImage.get(key, photo[1]);
        if (!row) throw new RequestError(404, 'photo_not_found');
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' });
        return res.end(row.image);
      }
      if (req.method === 'GET' && !photo) {
        const tag = `"${album.version}"`;
        res.setHeader('ETag', tag);
        if (req.headers['if-none-match'] === tag) return reply(res, 304);
        return reply(res, 200, snapshot(album));
      }
      if (req.method === 'PATCH' && !photo) {
        const body = await readJson(req);
        const version = transaction(() => {
          const current = albumByKey.get(key);
          if (body.version !== current.version) throw new RequestError(409, 'version_conflict');
          saveChanges(current, body);
          return current.version + 1;
        });
        return reply(res, 200, { version });
      }
      return reply(res, 405, { error: 'method_not_allowed' });
    } catch (err) {
      if (!err.status) console.error('Album request failed', err);
      if (!res.headersSent && !res.destroyed) reply(res, err.status || 500, { error: err.status ? err.message : 'server_error' });
    }
  });
  server.listen(Number(process.env.PORT || 8000), process.env.HOST || (railway ? '0.0.0.0' : '127.0.0.1'), () => {
    console.log(`Album server listening on port ${server.address().port}`);
  });
}

start().catch((err) => { console.error(err); process.exitCode = 1; });
