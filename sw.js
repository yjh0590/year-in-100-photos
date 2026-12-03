// 오프라인에서도 열리도록 화면 파일을 저장해 둔다.
// 늘 네트워크를 먼저 시도하고, 연결이 없을 때만 저장해 둔 파일을 쓴다(배포하면 바로 새 버전).
// 사진은 IndexedDB에 있으므로 여기서 다루지 않는다.
const CACHE = 'year-in-a-frame-shell-v4';
const SHELL = [
  './', './index.html', './style.css', './app.js', './exif.js', './store.js', './shapes.js',
  './themes.js', './frame-image.js', './backup.js', './slideshow.js', './manifest.webmanifest', './shared-album.js',
  './icons/mascot.png', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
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
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true })
        .then((hit) => hit || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))),
  );
});
