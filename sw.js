/* 고지분석기 — Service Worker
   앱 전체가 index.html 한 파일에 들어 있어서(외부 CDN 없음) 캐시 목록도 짧습니다.
   - 설치 시 핵심 파일을 미리 받아 둡니다 → 비행기 모드에서도 앱이 열립니다.
   - 화면 이동(navigate)은 "네트워크 먼저, 실패하면 캐시" → 새 버전을 빨리 받습니다.
   - 나머지 파일은 "캐시 먼저" → 두 번째 실행부터는 즉시 뜹니다. */

const VERSION = '1.0.2';
const CACHE = 'goji-analyzer-' + VERSION;
const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-192-maskable.png',
  './icon-512-maskable.png'
];
const OFFLINE_URL = './index.html';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // 개별 실패가 전체 설치를 막지 않게 하나씩 담는다.
    await Promise.all(PRECACHE.map(async (url) => {
      try {
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (res && res.ok) await cache.put(url, res);
      } catch (err) { /* 오프라인 설치 시도 등 — 다음 기회에 채워진다 */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return; // 외부 요청은 손대지 않는다
  if (url.pathname.endsWith('/sw.js')) return;     // 서비스 워커 자신은 브라우저에 맡긴다

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok) {
          const cache = await caches.open(CACHE);
          cache.put(OFFLINE_URL, fresh.clone());
        }
        return fresh;
      } catch (err) {
        const cache = await caches.open(CACHE);
        const hit = (await cache.match(OFFLINE_URL)) ||
                    (await cache.match('./index.html')) ||
                    (await cache.match('./'));
        return hit || new Response(
          '<!doctype html><meta charset="utf-8"><title>오프라인</title>' +
          '<p style="font:16px/1.6 sans-serif;padding:28px">앱을 한 번도 연 적이 없어 오프라인 저장본이 없습니다. 인터넷에 연결한 뒤 다시 열어 주세요.</p>',
          { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && res.ok && res.type === 'basic') await cache.put(req, res.clone());
      return res;
    } catch (err) {
      return new Response('', { status: 504, statusText: 'offline' });
    }
  })());
});
