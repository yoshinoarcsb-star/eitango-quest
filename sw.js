// ★ バージョンは features.js の APP_VERSION だけを書き換える（キャッシュ名の切り替えのために、このファイルを編集する必要はない）。
//   features.js が sw.js?v=XX.XX で登録するので、キャッシュ名 eq-XX.XX は自動で切り替わる。
// ★ ver.06.08〜：Webプッシュ通知の受信（push / notificationclick）を末尾に追加。ver.06.09〜：通知タップで開く画面（?open=msg など）に対応。
const VERSION = "eq-" + (new URL(self.location.href).searchParams.get("v") || "0");
const CORE = ["./", "index.html", "features.js", "manifest.json", "icon-192.png", "icon-512.png"];
// 管理画面・授業コンソール・成績書・設定ファイルは絶対にPWAの対象にしない（SWは何も介入しない）
const EXCLUDE = /^(admin|live_teacher|report|config)/i;

self.addEventListener("install", e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE))));
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("eq-") && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener("message", e => { if (e.data === "SKIP_WAITING") self.skipWaiting(); });

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;      // Supabase等の外部通信は一切触らない
  const file = url.pathname.split("/").pop();
  if (EXCLUDE.test(file)) return;                                          // 管理系は素通し
  if (req.mode === "navigate" && file && file !== "index.html") return;    // index以外のページも素通し
  const networkFirst = req.mode === "navigate" || file === "index.html" || file === "features.js" || file === "";
  e.respondWith(networkFirst ? netFirst(req) : swr(req));
});
function netFirst(req) {   // HTTPキャッシュ(GitHub Pagesの約10分)を回避して最新を取る。オフライン時のみ保存分
  return fetch(req, { cache: "no-cache" }).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put(req, c)); return r; })
    .catch(() => caches.match(req).then(r => r || caches.match("index.html")));
}
function swr(req) {        // 保存分を即返し、裏で最新を取得（data_*.js・アイコン用）
  return caches.match(req).then(hit => {
    const net = fetch(req, { cache: "no-cache" }).then(r => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then(x => x.put(req, c)); } return r; }).catch(() => hit);
    return hit || net;
  });
}

/* ================= Webプッシュ通知（ver.06.08〜） ================= */
// サーバー(push-service)から届いた通知を表示する。
// iPhone は「届いたら必ず通知を表示する」ことが必須なので、中身が読めなくても必ず showNotification を呼ぶ。
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : "" }; }
  const opts = {
    body: d.body || "",
    icon: "icon-192.png",
    badge: "icon-192.png",
    data: { url: d.url || "./index.html", kind: d.kind || "" }
  };
  if (d.tag) opts.tag = d.tag;   // 同じ tag の通知は1つにまとまる（連続ログインのお知らせの重複防止用）
  e.waitUntil(self.registration.showNotification(d.title || "英単語クエスト", opts));
});

// 通知をタップしたら、開いているアプリがあればそれを前面に出し、なければアプリを開く
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "./index.html", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const c of list) {
      if ("focus" in c) { c.postMessage({ type: "push-open", url }); return c.focus(); }   // 開いているアプリには、開く画面を伝える
    }
    return self.clients.openWindow(url);
  }));
});
