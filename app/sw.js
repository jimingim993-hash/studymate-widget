/* 공부메이트 StudyMate — 오프라인 캐시 (v54)
   네트워크가 있으면 항상 새 버전을 먼저 받아 오고(자동 업데이트),
   끊겼을 때만 캐시로 동작한다.
   HTML·JS·CSS 는 브라우저 HTTP 캐시도 건너뛰고(cache: 'no-store')
   매번 서버에서 새로 받아, 새 버전을 올리면 다음 새로고침에 바로 반영된다. */
const CACHE = 'studymate-v54';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './assets/char-doodle-dog.png',
  './assets/char-doodle-meerkat.png',
  './assets/char-doodle-hoodie.png',
  './assets/char-doodle-student.png',
  './assets/char-doodle-cat.png',
  './assets/char-doodle-rabbit.png',
  './assets/char-doodle-bear.png',
  './assets/char-judy-papers.png',
  './assets/char-judy-laptop.png',
  './assets/char-mode-college.png',
  './assets/char-mode-high.png',
  './assets/char-mode-job.png',
  './assets/char-mode-worker.png',
  './assets/char-gongsi-focus.png',
  './assets/char-college-fill.png',
  './assets/char-college-night.png',
  './assets/char-high-sleep.png',
  './assets/char-high-paper.png',
  './assets/char-job-interview.png',
  './assets/char-job-essay.png',
  './assets/char-exam-study.png',
  './assets/char-exam-ticket.png',
  './assets/char-worker-meeting.png',
  './assets/char-worker-commute.png',
  /* v1.7.0 — 내 방 꾸미기: 손그림·수채화 방 6종 + 소품 상점 14종 */
  './assets/rooms/room-general.webp',
  './assets/rooms/room-college.webp',
  './assets/rooms/room-high.webp',
  './assets/rooms/room-job.webp',
  './assets/rooms/room-exam.webp',
  './assets/rooms/room-worker.webp',
  './assets/items/item-mug.webp',
  './assets/items/item-succulent.webp',
  './assets/items/item-clock.webp',
  './assets/items/item-cushion.webp',
  './assets/items/item-books.webp',
  './assets/items/item-moodlamp.webp',
  './assets/items/item-corkboard.webp',
  './assets/items/item-rug.webp',
  './assets/items/item-garland.webp',
  './assets/items/item-curtain.webp',
  './assets/items/item-monstera.webp',
  './assets/items/item-bookshelf.webp',
  './assets/items/item-turntable.webp',
  './assets/items/item-catbed.webp',
  /* v1.7.1 — 방 배경 장식물을 걷어 내고 소품 상점에 새로 들인 9종 */
  './assets/items/item-pencilcup.webp',
  './assets/items/item-slippers.webp',
  './assets/items/item-wallcalendar.webp',
  './assets/items/item-totebag.webp',
  './assets/items/item-basket.webp',
  './assets/items/item-framedart.webp',
  './assets/items/item-hangingplant.webp',
  './assets/items/item-laptop.webp',
  './assets/items/item-monitor.webp',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

/* 항상 네트워크에서 새로 받아야 하는 파일 (화면을 그리는 뼈대) */
const ALWAYS_FRESH = /\.(?:html|js|css|webmanifest)$/i;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.allSettled(ASSETS.map((a) => c.add(new Request(a, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* 네트워크 우선 → 성공하면 캐시 갱신, 실패하면 캐시 */
async function freshFirst(req) {
  const cache = await caches.open(CACHE);
  const isNav = req.mode === 'navigate';
  let fresh = isNav;
  try {
    const path = new URL(req.url).pathname;
    if (ALWAYS_FRESH.test(path)) fresh = true;
  } catch (err) {}
  try {
    /* no-store: 서비스 워커 캐시뿐 아니라 Chromium HTTP 캐시까지 건너뛴다 */
    const res = await fetch(new Request(req.url, {
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'follow'
    }));
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (isNav || fresh) {
      const shell = await cache.match('./index.html');
      if (shell) return shell;
    }
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;
  e.respondWith(freshFirst(req));
});

/* 알림(공부 중) 누르기 → 열려 있는 공부메이트 창으로, 없으면 새로 연다 (v1.4.7) */
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      if (c.url.startsWith(self.registration.scope) && 'focus' in c) return c.focus();
    }
    if (self.clients.openWindow) return self.clients.openWindow(target);
  })());
});
