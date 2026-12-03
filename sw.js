// 오프라인에서도 열리도록 화면 파일을 저장해 둔다.
// 늘 네트워크를 먼저 시도하고, 연결이 없을 때만 저장해 둔 파일을 쓴다(배포하면 바로 새 버전).
// 사진은 IndexedDB에 있으므로 여기서 다루지 않는다.
// index.html의 파일 URL 버전과 함께 올린다.
const ASSET_VERSION = '1y1p-16';
const CACHE = `year-in-a-frame-shell-${ASSET_VERSION}`;
const VERSIONED_ASSETS = [
  './style.css', './app.js', './exif.js', './store.js', './shapes.js', './pixels.js', './themes.js',
  './frame-image.js', './backup.js', './slideshow.js', './manifest.webmanifest', './shared-album.js',
].map((path) => `${path}?v=${ASSET_VERSION}`);
const SHELL = [
  './', './index.html', ...VERSIONED_ASSETS,
  './icons/mascot.png', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  const requests = SHELL.map((path) => new Request(path, { cache: 'reload' }));
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(requests)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.includes('/api/') ||
      req.headers.has('Authorization')) return;
  e.respondWith(
    fetch(req, req.mode === 'navigate' ? { cache: 'reload' } : undefined)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req)
        .then((hit) => hit || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))),
  );
});
