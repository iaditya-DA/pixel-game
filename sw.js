const CACHE_VERSION = 'v1';
const ASSET_CACHE = `ring-rumble-assets-${CACHE_VERSION}`;

self.addEventListener('install', () => {
  // Wait for user Reload click (SKIP_WAITING) when an older controller is active
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== ASSET_CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isFirebaseOrExternalApi(url) {
  const host = url.hostname;
  return (
    host.includes('firebase') ||
    host.includes('firebaseio.com') ||
    host.includes('firebasedatabase.app') ||
    host.includes('googleapis.com') ||
    host.includes('gstatic.com')
  );
}

function isMediaAsset(pathname) {
  return /\.(png|jpg|jpeg|webp|svg|mp3|wav|ogg)$/i.test(pathname);
}

function isAppShell(request, pathname) {
  return (
    request.mode === 'navigate' ||
    pathname === '/' ||
    /\.(html|js|css|webmanifest)$/i.test(pathname)
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never cache Firebase requests
  if (isFirebaseOrExternalApi(url)) {
    return;
  }

  if (url.origin !== self.location.origin) {
    return;
  }

  // Network-first for HTML, JS, CSS, and manifest so new deploys show up immediately
  if (isAppShell(request, url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(ASSET_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // Cache-first with versioned cache for images and sounds
  if (isMediaAsset(url.pathname)) {
    event.respondWith(
      caches.open(ASSET_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((response) => {
            if (response && response.ok) {
              cache.put(request, response.clone());
            }
            return response;
          });
        })
      )
    );
  }
});
