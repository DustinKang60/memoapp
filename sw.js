// ─── Service Worker - 메모앱 ───────────────────────────────────
const CACHE_NAME = "memoapp-v18";
const FONT_CACHE = "memoapp-fonts";   // 버전과 무관하게 유지
const ASSETS = [
  "/memoapp/",
  "/memoapp/index.html",
  "/memoapp/manifest.json",
  "/memoapp/privacy.html",
  "/memoapp/icons/icon-192x192.png",
  "/memoapp/icons/icon-512x512.png",
  "/memoapp/icons/icon.svg",
];

// ── 설치 ──
self.addEventListener("install", e => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(c => c.addAll(ASSETS.map(u => new Request(u, {cache: 'reload'}))))
  );
  self.skipWaiting();
});

// ── 활성화 ──
// 주의: dustinkang60.github.io 의 앱들은 저장 공간(Cache Storage)을 함께 쓴다.
// 자기 이름으로 시작하는 캐시만 지워야 한다 — 전부 지우면 다른 앱의 오프라인 저장분이 날아가
// 그 앱이 해외·오프라인에서 아예 안 열린다.
self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k.startsWith('memoapp-') && k !== CACHE_NAME && k !== FONT_CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())   // 옛 파일을 지운 뒤에 넘겨받아야 새 화면이 열린다
  );
});

// ── 네트워크 요청 캐시 ──
self.addEventListener("fetch", e => {

  // 구글 웹폰트: 한 번 받으면 저장해 두고 이후엔 저장본을 쓴다 → 해외·오프라인에서도 같은 글꼴
  if (e.request.url.indexOf('fonts.googleapis.com') !== -1 || e.request.url.indexOf('fonts.gstatic.com') !== -1) {
    e.respondWith(
      caches.open(FONT_CACHE).then(function(cache) {
        return cache.match(e.request).then(function(cached) {
          if (cached) return cached;
          return fetch(e.request).then(function(res) {
            if (res && (res.ok || res.type === 'opaque')) cache.put(e.request, res.clone());
            return res;
          });
        });
      })
    );
    return;
  }
  // 앱 화면은 주소 뒤에 ?sync=1 같은 말이 붙어 있어도 저장본으로 연다 → 인터넷이 없어도 열린다
  const path = new URL(e.request.url).pathname;
  const isApp = e.request.mode === 'navigate' && (path === '/memoapp/' || path === '/memoapp/index.html');
  e.respondWith(
    caches.match(e.request, {ignoreSearch: isApp}).then(r => r || fetch(e.request))
  );
});

// ── 알림 스케줄 저장소 ──
const scheduledNotifs = new Map(); // id → timeoutId

// ── 앱에서 postMessage 수신 ──
self.addEventListener("message", e => {
  const data = e.data;
  if (!data || !data.type) return;

  if (data.type === "SCHEDULE_NOTIFICATION") {
    const delay = data.notifTime - Date.now();
    if (delay <= 0) return;

    // 기존 같은 id 있으면 취소
    if (scheduledNotifs.has(data.id)) {
      clearTimeout(scheduledNotifs.get(data.id));
    }

    const tid = setTimeout(() => {
      self.registration.showNotification(data.title, {
        body: data.body,
        icon: "/memoapp/icons/icon-192x192.png",
        badge: "/memoapp/icons/icon-192x192.png",
        vibrate: [200, 100, 200],
        tag: `appt-${data.id}`,
        renotify: true,
      });
      scheduledNotifs.delete(data.id);
    }, delay);

    scheduledNotifs.set(data.id, tid);
  }

  if (data.type === "SHOW_NOW") {
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/memoapp/icons/icon-192x192.png",
      vibrate: [200, 100, 200],
    });
  }

  // 알림 취소 (메모 삭제 시)
  if (data.type === "CANCEL_NOTIFICATION") {
    if (scheduledNotifs.has(data.id)) {
      clearTimeout(scheduledNotifs.get(data.id));
      scheduledNotifs.delete(data.id);
    }
  }
});

// ── 알림 클릭 시 앱 열기 ──
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
      for (const client of list) {
        if (client.url.includes("/memoapp") && "focus" in client) {
          return client.focus();
        }
      }
      return clients.openWindow("/memoapp/");
    })
  );
});
