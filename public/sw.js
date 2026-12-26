/* STOLITH v6.2 Local-First Offline Cache Service Worker */
const CACHE_NAME = 'stolith-v6-2-static';
const MAX_ASTRO_CACHE_ENTRIES = 40;
const PRECACHE_URLS = [
  '/',
  '/projects',
  '/vault',
  '/llms.txt',
  '/semantic-index.json',
  '/i18n/en.json',
  '/i18n/pt.json',
  '/i18n/fr.json',
  '/i18n/de.json',
  '/i18n/es.json',
  '/i18n/it.json',
  '/i18n/ja.json',
  '/node/demiarch-native',
  '/node/erudia-os',
  '/node/agon-v2',
  '/node/kithord-v2',
  '/node/demiarch-native.json',
  '/node/erudia-os.json',
  '/node/agon-v2.json',
  '/node/kithord-v2.json',
];

async function pruneAstroCache(cache) {
  const keys = await cache.keys();
  const astroKeys = keys.filter((req) => new URL(req.url).pathname.startsWith('/_astro/'));
  if (astroKeys.length <= MAX_ASTRO_CACHE_ENTRIES) return;
  const excess = astroKeys.length - MAX_ASTRO_CACHE_ENTRIES;
  await Promise.all(astroKeys.slice(0, excess).map((req) => cache.delete(req)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/releases/')) return;

  const isHtmlNav =
    req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  const isFreshData =
    url.pathname.startsWith('/i18n/') ||
    url.pathname === '/semantic-index.json' ||
    url.pathname.endsWith('.json');

  if (isHtmlNav || isFreshData) {
    // Network-first for HTML navigations & i18n/JSON packs with offline cache fallback
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then((cached) => cached || new Response('STOLITH OFFLINE', { status: 503 })),
        ),
    );
    return;
  }

  // Stale-while-revalidate for static assets & JSON contracts with bounded /_astro/ pruning
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(async (cache) => {
              await cache.put(req, copy);
              if (url.pathname.startsWith('/_astro/')) {
                await pruneAstroCache(cache);
              }
            });
          }
          return res;
        })
        .catch(() => cached || new Response('STOLITH OFFLINE', { status: 503 }));
      return cached || network;
    }),
  );
});
