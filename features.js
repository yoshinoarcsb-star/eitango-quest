// features.js ver.06.01 : メッセージ（講師→生徒）/ バグ報告 / ミッション報酬の受取表示強化 / ログインボーナス / デイリーミッション / ガチャ改修 / PWA更新通知 / ホームに順位・7日カレンダー・授業参加 / PWAの自動ログイン・ログアウト / 冒険タブにピックアップ
//
// 【運用ルール（ver.06.00〜）】 index.html は今後編集しない。画面の変更・機能追加はすべてこのファイルに書く。
//   ・バージョンを変えるときは、下の APP_VERSION だけを書き換える（画面表示・タイトル・Service Workerのキャッシュ名に反映される）
//   ・既存の関数は「const _元 = 関数名; 関数名 = function(){ ... _元.apply(this, arguments) ... }」の形で包んで拡張する
//   ・画面の部品は buildShell() 等でJSから作る（index.html の HTML は書き換えない）
// index.html の最後（</body>の直前）で <script src="features.js"></script> を読み込む
(function () {
"use strict";
const $ = id => document.getElementById(id);
const APP_VERSION = "06.01";   // ★ 公開のたびに、ここだけを変更する
const RW = [55, 30, 12, 3], RN = ["N", "R", "SR", "SSR"];
const RCOL = { N: "#4a90e2", R: "#c0c8d4", SR: "#f5c542", SSR: "#ff5fd2" };
const RNG = { // [最小, 最大, 刻み]
  boost:      { N: [10, 30, 10], R: [40, 60, 10], SR: [70, 90, 10], SSR: [100, 100, 10] },
  injector:   { N: [50, 150, 50], R: [200, 300, 50], SR: [350, 450, 50], SSR: [500, 500, 50] },
  multiplier: { N: [1.1, 1.3, .1], R: [1.4, 1.7, .1], SR: [1.8, 2.2, .1], SSR: [2.3, 2.5, .1] },
  delay:      { N: [3, 4, 1], R: [5, 6, 1], SR: [7, 8, 1], SSR: [9, 10, 1] } };
const INFO = {
  boost: ["💥", "ブースト・コア", v => `1問の基礎点に +${v}点`],
  injector: ["🧪", "スコア・インジェクター", v => `テスト終了時に合計 +${v}点`],
  multiplier: ["🌟", "リミットブレイカー", v => `最終合計スコアを ×${v}倍`],
  delay: ["⏳", "タイム・ディレイ", v => `制限時間を +${v}秒延長`] };
const COST1 = 50, COST10 = 450, PITY = 30;

function ensure() {
  const u = userLog;
  u.tickets = u.tickets || 0;
  u.gacha = Object.assign({ pity: 0, history: [] }, u.gacha);
  u.loginBonus = u.loginBonus || {};
  u.missions = u.missions || {};
  u.appliedGifts = u.appliedGifts || [];
  u.dayLog = u.dayLog || {};
  if (!u.dayLogSince) u.dayLogSince = todayJstDateString();   // これより前の日は playLog から○を補う
}
function grant(r) { if (r.p) userLog.points += r.p; if (r.t) userLog.tickets += r.t; }
function commit() { saveLog(); pushStateToSheet(); updateHomeStats(); }

/* ================= ガチャ ================= */
function rollRarity(pityHit, minSR) {
  if (pityHit) return 3;
  let x = Math.random() * 100, r = 0;
  while (r < 3 && x >= RW[r]) { x -= RW[r]; r++; }
  if (minSR && r < 2) r = Math.random() < 12 / 15 ? 2 : 3;
  return r;
}
function rollItem(ri) {
  const type = Object.keys(RNG)[Math.floor(Math.random() * 4)], rar = RN[ri];
  const [a, b, s] = RNG[type][rar], v = a + s * Math.floor(Math.random() * (Math.round((b - a) / s) + 1));
  const value = parseFloat(v.toFixed(1)), [icon, name, desc] = INFO[type];
  return { type, value, rarity: rar, icon, id: Date.now() + "-" + Math.random().toString(36).slice(2, 7),
           pulledAt: Date.now(), name: `[${rar}] ${name} (${desc(value)})`, label: name, desc: desc(value) };
}
window.drawGacha = function (n) {
  ensure(); n = n === 10 ? 10 : 1;
  const g = userLog.gacha, cost = n === 1 ? COST1 : COST10;
  const byTicket = userLog.tickets >= n;           // チケット優先、足りなければポイント
  if (!byTicket && userLog.points < cost) { alert("ポイント（またはチケット）が足りないぞ！"); return; }
  // ① 抽選結果を先に確定 ② 支払いと付与を同時に保存 ③ そのあと演出
  const res = [];
  for (let i = 0; i < n; i++) {
    const hit = g.pity >= PITY - 1;
    const ri = rollRarity(hit, n === 10 && i === 9 && !res.some(x => x.rarity === "SR" || x.rarity === "SSR"));
    g.pity = ri === 3 ? 0 : g.pity + 1;
    res.push(rollItem(ri));
  }
  if (byTicket) userLog.tickets -= n; else userLog.points -= cost;
  res.forEach(it => userLog.inventory.push({ type: it.type, value: it.value, rarity: it.rarity, id: it.id, pulledAt: it.pulledAt, name: it.name }));
  g.history = res.map(it => ({ rarity: it.rarity, name: it.name, at: it.pulledAt })).concat(g.history).slice(0, 20);
  commit();
  const best = Math.max(...res.map(it => RN.indexOf(it.rarity)));
  $("gacha-points").innerText = userLog.points;
  const btns = [$("gacha-draw-btn"), $("gacha-ten-btn")]; btns.forEach(b => b && (b.disabled = true));
  const cap = $("capsule"), box = $("gacha-result"), halves = cap.querySelectorAll(".capsule-half");
  box.className = "hidden"; box.style.position = ""; cap.className = ""; cap.style.display = "block";
  halves.forEach(h => h.style.background = "");
  cap.classList.add("shaking");
  setTimeout(() => { if (best >= 2) halves.forEach(h => h.style.background = RCOL[RN[best]]); }, 500); // 途中で色が変わる＝SR以上確定の煽り
  setTimeout(() => {
    cap.classList.remove("shaking"); cap.classList.add("popped"); spawnBurstParticles();
    if (best === 3) { try { confetti(90); navigator.vibrate && navigator.vibrate([80, 60, 160]); } catch (e) {} }
    setTimeout(() => {
      cap.style.display = "none";
      const top = res.find(it => RN.indexOf(it.rarity) === best);
      if (n === 1) {
        $("gacha-result-icon").innerText = top.icon;
        $("gacha-result-name").innerText = `[${top.rarity}] ${top.label}`;
        $("gacha-result-desc").innerText = top.desc;
      } else {
        box.style.position = "static";
        $("gacha-result-icon").innerText = "🎰";
        $("gacha-result-name").innerText = "10連結果";
        $("gacha-result-desc").innerHTML = res.map(it =>
          `<div style="text-align:left;padding:3px 0;border-bottom:1px solid #fff2"><b style="color:${RCOL[it.rarity]}">[${it.rarity}]</b> ${it.icon} ${it.label} <small>${it.desc}</small></div>`).join("");
      }
      box.className = "show"; btns.forEach(b => b && (b.disabled = false)); gachaInfo();
    }, 450);
  }, n === 10 ? 1300 : 900);
};
function gachaInfo() {
  ensure();
  let t = $("fx-gt");
  if (!t) {
    t = document.createElement("div"); t.id = "fx-gt"; t.style.cssText = "text-align:center;font-size:13px;color:#ccc;margin:6px 0";
    $("gacha-points").parentNode.insertAdjacentElement("afterend", t);
    const b = document.createElement("button"); b.id = "gacha-ten-btn"; b.className = "btn shine";
    b.style.cssText = "background:#ff5fd2;color:#1a1a2e"; b.onclick = () => drawGacha(10);
    $("gacha-draw-btn").after(b);
  }
  $("gacha-points").innerText = userLog.points;
  t.innerHTML = `🎫 チケット: <b>${userLog.tickets}</b> 枚（チケットを優先して使用）<br>SSR確定まであと ${PITY - userLog.gacha.pity} 回`;
  $("gacha-draw-btn").innerText = `単発 (${COST1}pt / 🎫1枚)`;
  $("gacha-ten-btn").innerText = `10連 (${COST10}pt / 🎫10枚)・SR以上1つ確定`;
}

/* ================= ログインボーナス（月曜4:00リセット） ================= */
const LB = [{ p: 10 }, { p: 10 }, { p: 15 }, { p: 15 }, { p: 20 }, { p: 20 }, { p: 30, t: 1 }];
const gameDay = () => jstDateStringFromMs(Date.now() - 4 * 3600e3);   // 4:00までは前日扱い
function weekStart(day) { const d = new Date(day + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); }
function lbState() {
  const s = userLog.loginBonus, ws = weekStart(gameDay());
  if (s.weekStart !== ws) { s.weekStart = ws; s.stamps = 0; s.last = ""; }
  return s;
}
window.fxLb = function () {
  const s = lbState(); if (s.last === gameDay() || s.stamps >= 7) return;
  grant(LB[s.stamps]); s.stamps++; s.last = gameDay(); commit(); renderHome();
};

/* ================= デイリーミッション（0:00更新・日付×生徒番号で固定） ================= */
const MP = [
  { id: "c10", m: "correct", n: 10, t: "10問正解する", r: 10, tier: 0 },
  { id: "prac", m: "practice", n: 1, t: "練習モードを1回完了", r: 10, tier: 0 },
  { id: "test", m: "test", n: 1, t: "テストモードを1回完了", r: 15, tier: 1 },
  { id: "weak5", m: "weak", n: 5, t: "苦手な単語を5回正解", r: 15, tier: 1 },
  { id: "typ8", m: "typing8", n: 1, t: "タイピングテストで8割以上正解", r: 25, tier: 2 },
  { id: "cmb10", m: "combo", n: 10, t: "10コンボを達成", r: 25, tier: 2 },
  { id: "gold3", m: "gold", n: 3, t: "新しいゴールド単語を3語獲得", r: 25, tier: 2 },
  { id: "perf", m: "perfect", n: 1, t: "全問正解でクリア", r: 30, tier: 2 }];
const BONUS_ALL = 20;
function seed(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function todays() {
  const d = todayJstDateString(), n = currentStudent ? currentStudent.number : "";
  return [0, 1, 2].map(t => { const l = MP.filter(x => x.tier === t); return l[seed(d + n + t) % l.length]; });
}
function mState() {
  const m = userLog.missions, d = todayJstDateString();
  if (m.date !== d) { m.date = d; m.p = {}; m.claimed = {}; m.bonus = false; }
  return m;
}
/* ================= 学習日の記録（7日カレンダー用・0:00区切り・直近14日だけ保持） ================= */
const DAY_OK = 1;   // この問数以上 正解した日に○を付ける
function dayAdd() {
  const d = todayJstDateString(), L = userLog.dayLog;
  L[d] = (L[d] || 0) + 1;
  const ks = Object.keys(L).sort();
  while (ks.length > 14) delete L[ks.shift()];
}
const mAdd = (k, n) => { const m = mState(); m.p[k] = (m.p[k] || 0) + n; };
const mMax = (k, v) => { const m = mState(); m.p[k] = Math.max(m.p[k] || 0, v); };
window.fxM = function (id) {
  const m = mState(), d = todays().find(x => x.id === id);
  if (!d || m.claimed[id] || (m.p[d.m] || 0) < d.n) return;
  m.claimed[id] = true; grant({ p: d.r }); commit(); renderHome(); fxToast("🎁 +" + d.r + "pt 獲得！");
};
window.fxMB = function () {
  const m = mState(); if (m.bonus || !todays().every(d => m.claimed[d.id])) return;
  m.bonus = true; grant({ p: BONUS_ALL }); commit(); renderHome(); fxToast("🎉 全達成ボーナス +" + BONUS_ALL + "pt 獲得！");
};

/* 回答・終了時の集計（既存関数を包む。既存コードは無変更） */
const _ha = handleAnswer;
handleAnswer = function (correct, btn, word) {
  if (answerLocked || !word) return _ha.apply(this, arguments);
  ensure();
  const st = userLog.wordStatuses[word.id], weak = !!st && st.heat > 0, wasGold = isGold(word.id);
  const r = _ha.apply(this, arguments);
  if (correct && !retryRun) {
    mAdd("correct", 1); dayAdd(); if (weak) mAdd("weak", 1); if (!wasGold && isGold(word.id)) mAdd("gold", 1);
    mMax("combo", currentCombo);
  }
  return r;
};
const _eq = endQuest;
endQuest = function () {
  const r = _eq.apply(this, arguments);
  try {
    ensure();
    if (!retryRun) {
      const tot = quizWords.length;
      if (currentMode === "practice") mAdd("practice", 1);
      if (currentMode === "test") mAdd("test", 1);
      if (currentMode === "typing" && tot && correctCount / tot >= 0.8) mAdd("typing8", 1);
      if (tot && correctCount === tot) mAdd("perfect", 1);
      commit();
    }
  } catch (e) {}
  return r;
};

/* ================= ホームのカード ================= */
function renderHome() {
  if (!currentStudent) return; ensure();
  let c = $("fx-card");
  if (!c) { c = document.createElement("div"); c.id = "fx-card"; c.className = "stats-box"; $("fx-mission-body").appendChild(c); }
  const s = lbState(), m = mState(), day = gameDay(), can = s.last !== day && s.stamps < 7;
  const ds = todays(), allDone = ds.every(d => m.claimed[d.id]);
  const readyN = (can ? 1 : 0) + ds.filter(d => (m.p[d.m] || 0) >= d.n && !m.claimed[d.id]).length + (allDone && !m.bonus ? 1 : 0);
  let h = readyN ? `<div class="fx-banner ready">🎁 受け取れる報酬が <b>${readyN}</b> 件あります！</div>`
    : `<div class="fx-banner">${allDone && m.bonus ? "✨ 今日のミッションは全部クリア！" : "💪 ミッションに挑戦して報酬をゲットしよう"}</div>`;
  h += `<div>🎫 ガチャチケット: <b>${userLog.tickets}</b> 枚</div>
  ${giftBtnHtml()}
  <div style="margin-top:10px;font-weight:bold;color:var(--secondary-color)">📅 今週のログインボーナス</div>
  <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin:6px 0;text-align:center;font-size:11px">` +
  LB.map((r, i) => `<div style="padding:5px 0;border-radius:6px;background:${i < s.stamps ? "var(--success-color)" : "rgba(255,255,255,.1)"}">${i + 1}日<br>${i < s.stamps ? "✔" : r.t ? "🎫" : r.p}</div>`).join("") +
  `</div><button class="btn btn-sub ${can ? "fx-ready" : ""}" ${can ? "" : "disabled"} onclick="fxLb()">${s.stamps >= 7 ? "✔ 今週は全部受取済み" : can ? `🎁 今日の分（${s.stamps + 1}日目）を受け取る` : "✔ 今日の分は受取済み"}</button>
  <div style="font-size:11px;color:#999">月曜4:00にリセットされます</div>
  <div style="margin-top:10px;font-weight:bold;color:var(--secondary-color)">🎯 今日のミッション</div>`;
  ds.forEach(d => {
    const p = Math.min(m.p[d.m] || 0, d.n), done = p >= d.n, got = !!m.claimed[d.id];
    const btn = got ? `<button class="btn btn-sub fx-mbtn" disabled>✔ 受取済</button>`
      : done ? `<button class="btn btn-sub fx-mbtn fx-ready" onclick="fxM('${d.id}')">🎁 受け取る +${d.r}pt</button>`
      : `<button class="btn btn-sub fx-mbtn" disabled>+${d.r}pt（あと${d.n - p}）</button>`;
    h += `<div class="fx-mis ${got ? "got" : done ? "ready" : ""}"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:13px"><span>${got ? "✅ " : ""}${d.t}（${p}/${d.n}）</span>${btn}</div>
    <div class="progress-track"><div class="progress-fill" style="width:${p / d.n * 100}%"></div></div></div>`;
  });
  h += m.bonus ? `<button class="btn btn-sub" disabled>✔ 全達成ボーナス受取済み</button>`
    : allDone ? `<button class="btn btn-sub fx-ready" onclick="fxMB()">🎁 全達成ボーナス +${BONUS_ALL}pt を受け取る</button>`
    : `<button class="btn btn-sub" disabled>全達成ボーナス +${BONUS_ALL}pt（3つ達成で解放）</button>`;
  c.innerHTML = h;
  updateBadges();
  giftFetch(false).then(() => { const b = $("fx-gift-btn"); if (b) b.outerHTML = giftBtnHtml(); updateBadges(); });
}
const _cs = changeScreen;
changeScreen = function (id) {
  _cs.apply(this, arguments);
  try {
    if (id === "screen-home" || id === "screen-missions") renderHome();
    if (id === "screen-home") homeSummary();
    if (id === "screen-gacha") gachaInfo();
    if (id === "screen-gradeTop") renderGradePickups();
    const isTab = TAB_IDS.includes(id), nav = $("tabbar");
    document.body.classList.toggle("has-tabs", isTab);
    if (nav) { nav.style.display = isTab ? "block" : "none"; nav.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.s === id)); }
    if (isTab) updateBadges();
  } catch (e) { console.error(e); }
};

/* ================= プレゼントボックス ================= */
const G = { list: null, at: 0, busy: false };
const rewardText = r => [r && r.p ? r.p + "pt" : "", r && r.t ? "🎫×" + r.t : ""].filter(Boolean).join(" ");
function giftBtnHtml() {
  const n = G.list ? G.list.filter(g => !g.claimed).length : 0;
  return `<button class="btn btn-sub ${n ? "fx-ready" : ""}" id="fx-gift-btn" onclick="fxGiftOpen()">🎁 プレゼントボックス${n ? `（未受取 <b style="color:var(--secondary-color)">${n}</b> 件）` : ""}</button>`;
}
function giftFetch(force) {
  if (!sessionToken || !stateSyncOk) return Promise.resolve();   // 進捗を同期できていない間は受け取らせない（上書き防止）
  if (!force && G.list && Date.now() - G.at < 20000) return Promise.resolve();
  return requestSheet({ action: "giftList", token: sessionToken }, 10000).then(r => {
    if (r && r.result === "success") { G.list = r.gifts || []; G.at = Date.now(); }
  }).catch(() => {});
}
function giftRender(msg) {
  const m = $("fx-gift-modal"); if (!m) return;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let h = '<div style="background:var(--panel-color);border-radius:14px;padding:16px;width:100%;max-width:440px;max-height:80vh;overflow:auto"><h2 style="margin:0 0 10px">🎁 プレゼントボックス</h2>';
  if (!stateSyncOk) h += '<p style="color:var(--danger-color);font-size:13px">進捗をサーバーと同期できていないため、今は受け取れません。ホームの「今すぐ同期を確認」を押してください。</p>';
  else if (!G.list) h += '<p style="color:#aaa;font-size:13px">読み込めませんでした。電波の良い場所でもう一度お試しください。</p>';
  else {
    const open = G.list.filter(g => !g.claimed), done = G.list.filter(g => g.claimed).slice(0, 5);
    if (!open.length) h += '<p style="color:#aaa;font-size:13px">未受取のプレゼントはありません。</p>';
    if (open.length > 1) h += '<button class="btn" onclick="fxGiftAll()">まとめて全部受け取る</button>';
    const card = (g, dim) => `<div style="background:rgba(255,255,255,.08);border-radius:10px;padding:10px;margin:8px 0;${dim ? "opacity:.5" : ""}">
      <div style="font-weight:bold">${esc(g.title)}</div>
      ${g.message ? `<div style="font-size:13px;color:#ccc">${esc(g.message)}</div>` : ""}
      <div style="margin:4px 0;color:var(--secondary-color)">${esc(rewardText(g.reward))}</div>
      <div style="font-size:11px;color:#999">期限 ${new Date(g.expiresAt).toLocaleDateString("ja-JP")}</div>
      ${dim ? '<div style="font-size:12px">受取済み</div>' : `<button class="btn" style="margin-top:6px" onclick="fxGiftClaim('${esc(g.id)}')">受け取る</button>`}</div>`;
    h += open.map(g => card(g, false)).join("") + done.map(g => card(g, true)).join("");
  }
  if (msg) h += `<p style="text-align:center;font-weight:bold">${esc(msg)}</p>`;
  m.innerHTML = h + '<button class="btn" style="background:#555" onclick="document.getElementById(\'fx-gift-modal\').remove()">閉じる</button></div>';
}
window.fxGiftOpen = function () {
  let m = $("fx-gift-modal");
  if (!m) {
    m = document.createElement("div"); m.id = "fx-gift-modal";
    m.style.cssText = "position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:16px";
    m.onclick = e => { if (e.target === m) m.remove(); };
    document.body.appendChild(m);
  }
  giftRender("読み込み中…"); giftFetch(true).then(() => giftRender());
};
function claimOne(g) {   // 受け取り記録の成功後に付与して、すぐ保存する（二重受取はサーバー側で防止）
  return requestSheet({ action: "giftClaim", token: sessionToken, giftId: g.id }, 10000).then(r => {
    if (r && r.result === "success") {
      grant({ p: Number(r.reward && r.reward.p) || 0, t: Number(r.reward && r.reward.t) || 0 });
      ensure(); userLog.appliedGifts = userLog.appliedGifts.concat(g.id).slice(-200);
      g.claimed = true; commit(); return "ok";
    }
    if (r && r.message === "already_claimed") { g.claimed = true; return "already"; }
    if (r && r.message === "not_available") { G.list = G.list.filter(x => x !== g); return "gone"; }
    return "err";
  }).catch(() => "err");
}
const claimMsg = { ok: "受け取りました！", already: "すでに受け取り済みです", gone: "期限切れか取り消されたプレゼントです", err: "通信できませんでした。もう一度お試しください" };
window.fxGiftClaim = async function (id) {
  if (G.busy || !stateSyncOk) return;
  const g = (G.list || []).find(x => x.id === id && !x.claimed); if (!g) return;
  G.busy = true; const r = await claimOne(g); G.busy = false;
  giftRender(claimMsg[r]); renderHome();
};
window.fxGiftAll = async function () {
  if (G.busy || !stateSyncOk) return;
  G.busy = true; let ok = 0, bad = 0;
  for (const g of (G.list || []).filter(x => !x.claimed)) { const r = await claimOne(g); if (r === "ok") ok++; else if (r === "err") bad++; }
  G.busy = false;
  giftRender(ok + "件受け取りました" + (bad ? "（" + bad + "件は通信エラー。もう一度お試しください）" : "")); renderHome();
};

/* ================= 共通：スタイル・トースト ================= */
(function () {
  const st = document.createElement("style");
  st.textContent = `
@keyframes fxWiggle{0%,55%,100%{transform:rotate(0)}62%{transform:rotate(-7deg)}70%{transform:rotate(7deg)}78%{transform:rotate(-5deg)}86%{transform:rotate(4deg)}94%{transform:rotate(-2deg)}}
@keyframes fxGlow{50%{box-shadow:0 0 14px 3px rgba(245,166,35,.8)}}
.fx-ready{animation:fxWiggle 1.8s ease-in-out infinite,fxGlow 1.8s ease-in-out infinite;background:var(--secondary-color)!important;color:#1a1a2e!important;font-weight:bold}
.fx-mbtn{width:auto!important;margin:0!important;padding:6px 10px!important;font-size:12px!important;white-space:nowrap}
.fx-mis{border-radius:10px;padding:8px 10px;margin:8px 0;background:rgba(255,255,255,.05);border:2px solid transparent}
.fx-mis.ready{border-color:var(--secondary-color);background:rgba(245,166,35,.13)}
.fx-mis.got{opacity:.55}
.fx-banner{border-radius:10px;padding:9px 10px;margin-bottom:8px;font-size:13px;text-align:center;background:rgba(255,255,255,.07)}
.fx-banner.ready{background:rgba(245,166,35,.2);border:2px solid var(--secondary-color);font-size:14px}
#hm-mail{position:relative;background:rgba(255,255,255,.1);border:0;border-radius:14px;padding:3px 9px;font-size:17px;line-height:1.3;color:#fff;cursor:pointer}
#hm-mail.has{animation:fxWiggle 1.8s ease-in-out infinite}
#hm-mail .tb-dot{top:-6px;left:auto;right:-5px}
.fx-modal{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:16px}
.fx-sheet{background:var(--panel-color);border-radius:14px;padding:16px;width:100%;max-width:440px;max-height:80vh;overflow:auto}
.fx-msgcard{background:rgba(255,255,255,.08);border-radius:10px;padding:10px;margin:8px 0;cursor:pointer}
.fx-msgcard.unread{border-left:4px solid var(--secondary-color)}
.fx-msgprev{font-size:12px;color:#aaa;margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fx-msgbody{font-size:14px;margin-top:8px;line-height:1.6;word-break:break-word}
.fx-new{background:var(--danger-color);color:#fff;font-size:10px;border-radius:6px;padding:1px 5px}
.fx-imp{background:#b36b00;color:#fff;font-size:10px;border-radius:6px;padding:1px 5px}
#fx-toast{position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:95;background:#1a1a2e;border:2px solid var(--secondary-color);color:#fff;font-weight:bold;padding:10px 18px;border-radius:24px;box-shadow:0 6px 20px rgba(0,0,0,.5)}
.fx-field{width:100%;box-sizing:border-box;background:#0f1730;color:#fff;border:1px solid #555;border-radius:8px;padding:8px;font-size:14px;margin:6px 0}
@media (prefers-reduced-motion:reduce){.fx-ready,#hm-mail.has{animation:none}}`;
  document.head.appendChild(st);
})();
function fxToast(t) {
  const o = $("fx-toast"); if (o) o.remove();
  const e = document.createElement("div"); e.id = "fx-toast"; e.textContent = t; document.body.appendChild(e);
  setTimeout(() => { if (e.parentNode) e.remove(); }, 1800);
}
const esc2 = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function linkify(s) {   // 先にエスケープしてから、https のURLだけをリンクにする
  return esc2(s).replace(/\n/g, "<br>").replace(/(https?:\/\/[^\s<]+)/g,
    '<a href="$1" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()" style="color:#8ec5ff;word-break:break-all">$1</a>');
}
function fxModal(id, html) {
  let m = $(id);
  if (!m) { m = document.createElement("div"); m.id = id; m.className = "fx-modal"; m.onclick = e => { if (e.target === m) m.remove(); }; document.body.appendChild(m); }
  m.innerHTML = '<div class="fx-sheet">' + html + '<button class="btn" style="background:#555;margin-top:8px" onclick="document.getElementById(\'' + id + '\').remove()">閉じる</button></div>';
  return m;
}

/* ================= メッセージ（講師→生徒・一方通行） ================= */
const MSG = { list: null, at: 0, open: null };
const msgUnread = () => MSG.list ? MSG.list.filter(x => !x.read).length : 0;
function msgDot() {
  const n = msgUnread(), d = $("hm-maildot"), b = $("hm-mail");
  if (d) { d.textContent = n > 9 ? "9+" : n; d.style.display = n ? "" : "none"; }
  if (b) b.classList.toggle("has", n > 0);
}
function msgFetch(force) {
  if (!sessionToken) return Promise.resolve();
  if (!force && MSG.list && Date.now() - MSG.at < 60000) { msgDot(); return Promise.resolve(); }
  return requestSheet({ action: "messageList", token: sessionToken }, 10000).then(r => {
    if (r && r.result === "success") {
      MSG.list = (r.messages || []).sort((a, b) => (b.important ? 1 : 0) - (a.important ? 1 : 0) || Date.parse(b.createdAt) - Date.parse(a.createdAt));
      MSG.at = Date.now();
    }
  }).catch(() => {}).then(msgDot);
}
function msgMarkRead(ids) {
  ids = ids.filter(id => { const g = (MSG.list || []).find(x => x.id === id); if (g && !g.read) { g.read = true; return true; } return false; });
  msgDot();
  if (ids.length) requestSheet({ action: "messageRead", token: sessionToken, ids: ids }, 10000).catch(() => {});
}
function msgRender() {
  if (!$("fx-msg-modal")) return;
  let h = '<h2 style="margin:0 0 10px">✉️ メッセージ</h2>';
  if (!MSG.list) h += '<p style="color:#aaa;font-size:13px">読み込めませんでした。電波の良い場所でもう一度お試しください。</p>';
  else if (!MSG.list.length) h += '<p style="color:#aaa;font-size:13px">届いているメッセージはありません。</p>';
  else {
    if (msgUnread() > 1) h += '<button class="btn btn-sub" onclick="fxMsgAllRead()">すべて既読にする</button>';
    h += MSG.list.map(g => {
      const open = MSG.open === g.id, dt = new Date(g.createdAt).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" });
      return `<div class="fx-msgcard ${g.read ? "" : "unread"}" onclick="fxMsgToggle('${esc2(g.id)}')">
        <div style="display:flex;gap:6px;align-items:center">${g.read ? "" : '<span class="fx-new">NEW</span>'}${g.important ? '<span class="fx-imp">📌重要</span>' : ""}<b style="flex:1;min-width:0">${esc2(g.title)}</b><span style="font-size:11px;color:#999">${dt}</span></div>
        ${open ? `<div class="fx-msgbody">${linkify(g.body)}</div>` : `<div class="fx-msgprev">${esc2(String(g.body || "").replace(/\s+/g, " ").slice(0, 40))}</div>`}</div>`;
    }).join("");
  }
  fxModal("fx-msg-modal", h);
}
window.fxMsgOpen = function () { msgRender0(); msgFetch(true).then(msgRender); };
function msgRender0() { fxModal("fx-msg-modal", ""); msgRender(); }
window.fxMsgToggle = function (id) { MSG.open = MSG.open === id ? null : id; if (MSG.open) msgMarkRead([id]); msgRender(); };
window.fxMsgAllRead = function () { msgMarkRead((MSG.list || []).filter(x => !x.read).map(x => x.id)); msgRender(); };
document.addEventListener("visibilitychange", () => { if (!document.hidden && currentStudent) msgFetch(false); });

/* ================= バグ報告 ================= */
const BUG_CATS = ["表示がおかしい", "動かない・止まる", "問題や答えが間違っている", "ポイント・ガチャ・ミッション", "ランキング", "その他"];
const BUG = { busy: false, screen: "screen-home" };
const _csB = changeScreen;
changeScreen = function (id) { if (id !== "screen-menu") BUG.screen = id; return _csB.apply(this, arguments); };   // 「報告ボタンを押す前に見ていた画面」を残す
window.fxBugOpen = function () {
  fxModal("fx-bug-modal", `<h2 style="margin:0 0 6px">🐛 バグ報告</h2>
    <div style="font-size:12px;color:#bbb">おかしいところを教えてね。バージョン・画面・端末の情報は自動で一緒に送られます。</div>
    <select id="fx-bug-cat" class="fx-field">${BUG_CATS.map(c => `<option>${c}</option>`).join("")}</select>
    <textarea id="fx-bug-body" class="fx-field" rows="5" maxlength="500" placeholder="どの画面で、何をしたら、どうなった？（5文字以上）"></textarea>
    <div id="fx-bug-note" style="font-size:12px;min-height:18px;color:#ffd98a"></div>
    <button class="btn" id="fx-bug-send" onclick="fxBugSend()">送信する</button>`);
};
window.fxBugSend = async function () {
  if (BUG.busy) return;
  const note = $("fx-bug-note"), btn = $("fx-bug-send"), body = $("fx-bug-body").value.trim();
  if (body.length < 5) { note.textContent = "もう少しくわしく書いてね（5文字以上）"; return; }
  BUG.busy = true; btn.disabled = true; note.textContent = "送信中…";
  let msg = "通信できませんでした。電波の良い場所でもう一度お試しください";
  try {
    const r = await requestSheet({ action: "bugReport", token: sessionToken, category: $("fx-bug-cat").value, body: body,
      appVersion: APP_VERSION, screen: BUG.screen, pwa: isPwa(), ua: navigator.userAgent.slice(0, 200) }, 10000);
    if (r && r.result === "success") {
      fxModal("fx-bug-modal", '<h2 style="margin:0 0 10px">🐛 バグ報告</h2><p style="text-align:center;font-weight:bold">送信しました。ありがとう！</p>'); BUG.busy = false; return;
    }
    if (r && r.message === "too_many") msg = "今日は送れる回数の上限です。また明日おねがいします";
    else if (r && r.message === "invalid_token") msg = "ログインの有効期限が切れました。ログインし直してください";
    else if (r) msg = "送信できませんでした。しばらくしてからもう一度お試しください";
  } catch (e) {}
  note.textContent = msg; btn.disabled = false; BUG.busy = false;   // 入力した内容は残す
};

/* ================= アイテム選択（クエスト準備）：系統タブ／個数まとめ／装備スロット ================= */
const IT_TABS = [["all", "すべて"], ["boost", "💥"], ["injector", "🧪"], ["multiplier", "🌟"], ["delay", "⏳"]];
const IT_TITLE = { boost: "💥 基礎点にプラス", injector: "🧪 終了時に合計へプラス", multiplier: "🌟 最終スコアに倍率", delay: "⏳ 制限時間を延長" };
const itSel = {}; let itTab = "all";
const ikey = it => it.type + "|" + it.value;
const vtext = (type, v) => type === "multiplier" ? "×" + v : type === "delay" ? "+" + v + "秒" : "+" + v;
function rarOf(it) {   // ガチャ改修前の古いアイテムは、値からレア度を判定する
  if (it.rarity) return it.rarity;
  const r = RNG[it.type]; if (!r) return "N";
  for (const k of RN) { if (it.value >= r[k][0] - 1e-9 && it.value <= r[k][1] + 1e-9) return k; }
  return "N";
}
function itGroups() {
  const m = {};
  userLog.inventory.forEach(it => { const k = ikey(it); (m[k] = m[k] || { key: k, type: it.type, value: it.value, rar: rarOf(it), n: 0 }).n++; });
  return Object.values(m).sort((a, b) => RN.indexOf(b.rar) - RN.indexOf(a.rar) || b.value - a.value);
}
const itTotal = () => Object.values(itSel).reduce((a, b) => a + b, 0);
function itRender() {
  const box = $("item-checklist"); if (!box) return;
  const gs = itGroups();
  if (!gs.length) { box.innerHTML = '<div style="font-size:13px;color:#888">所持アイテムがありません（ガチャで入手できます）</div>'; return; }
  const old = $("fx-it-list"), top = old ? old.scrollTop : 0;
  const total = itTotal(), chosen = [];
  let b = 0, inj = 0, mul = 1, d = 0;
  gs.forEach(g => {
    const n = itSel[g.key] || 0;
    for (let i = 0; i < n; i++) chosen.push(g);
    if (g.type === "boost") b += g.value * n; else if (g.type === "injector") inj += g.value * n;
    else if (g.type === "multiplier") mul *= Math.pow(g.value, n); else d += g.value * n;
  });
  let h = '<div style="display:grid;grid-template-columns:repeat(' + MAX_EQUIPPED_ITEMS + ',1fr);gap:6px;margin-bottom:6px">';
  for (let i = 0; i < MAX_EQUIPPED_ITEMS; i++) {
    const g = chosen[i];
    h += g ? `<div onclick="fxIt('${g.key}',-1)" style="border:2px solid ${RCOL[g.rar]};border-radius:8px;padding:6px 2px;text-align:center;font-size:12px;cursor:pointer">${INFO[g.type][0]}<br><b>${vtext(g.type, g.value)}</b><br><span style="color:#999">タップで外す</span></div>`
      : '<div style="border:2px dashed #555;border-radius:8px;padding:6px 2px;text-align:center;font-size:12px;color:#666">空き<br>&nbsp;<br>&nbsp;</div>';
  }
  const parts = [b ? "基礎点 +" + b : "", inj ? "終了時 +" + inj : "", mul > 1 ? "最終 ×" + mul.toFixed(2) : "", d ? "時間 +" + d + "秒" : ""].filter(Boolean);
  h += `</div><div style="font-size:12px;color:var(--secondary-color);margin-bottom:6px">装備 ${total}/${MAX_EQUIPPED_ITEMS}：${parts.join(" ／ ") || "未選択"}</div>`;
  if (userLog.lastEquip && userLog.lastEquip.length) h += '<button type="button" class="btn btn-sub" style="margin:0 0 6px;padding:6px;font-size:12px" onclick="fxItLast()">↺ 前回と同じ装備</button>';
  h += '<div style="display:flex;gap:4px;margin-bottom:6px;flex-wrap:wrap">' + IT_TABS.map(([t, l]) => {
    const c = t === "all" ? userLog.inventory.length : userLog.inventory.filter(x => x.type === t).length;
    return `<button type="button" onclick="fxItTab('${t}')" style="flex:1;padding:6px 2px;border-radius:14px;border:1px solid #555;font-size:12px;color:#fff;background:${t === itTab ? "var(--primary-color)" : "rgba(255,255,255,.08)"}">${l} ${c}</button>`;
  }).join("") + "</div>";
  if (itTab !== "all") h += `<div style="font-size:11px;color:#999;margin-bottom:4px">${IT_TITLE[itTab]}</div>`;
  h += '<div id="fx-it-list" style="max-height:34vh;overflow-y:auto">';
  const shown = gs.filter(g => itTab === "all" || g.type === itTab);
  h += shown.map(g => {
    const n = itSel[g.key] || 0, plus = total >= MAX_EQUIPPED_ITEMS || n >= g.n;
    const bs = "width:34px;height:34px;border-radius:8px;border:0;font-size:18px;color:#fff;background:var(--primary-color)";
    return `<div style="display:flex;align-items:center;gap:8px;padding:6px 2px;border-bottom:1px solid rgba(255,255,255,.08)">
      <div style="flex:1;min-width:0;font-size:13px"><b style="color:${RCOL[g.rar]}">[${g.rar}]</b> ${INFO[g.type][0]} ${INFO[g.type][1]} <b>${vtext(g.type, g.value)}</b>
      <div style="font-size:11px;color:#999">${INFO[g.type][2](g.value)}</div></div>
      <div style="font-size:12px;color:#ccc;white-space:nowrap">所持×${g.n}</div>
      <button type="button" style="${bs}${n ? "" : ";opacity:.3"}" onclick="fxIt('${g.key}',-1)">−</button>
      <b style="min-width:14px;text-align:center">${n}</b>
      <button type="button" style="${bs}${plus ? ";opacity:.3" : ""}" onclick="fxIt('${g.key}',1)">＋</button></div>`;
  }).join("") || '<div style="font-size:13px;color:#888;padding:8px">この系統のアイテムはありません</div>';
  box.innerHTML = h + "</div>";
  const nl = $("fx-it-list"); if (nl) nl.scrollTop = top;
}
window.fxIt = function (key, dlt) {
  const g = itGroups().find(x => x.key === key); if (!g) return;
  const cur = itSel[key] || 0;
  if (dlt > 0 && (itTotal() >= MAX_EQUIPPED_ITEMS || cur >= g.n)) return;
  if (dlt < 0 && cur <= 0) return;
  itSel[key] = cur + dlt; if (!itSel[key]) delete itSel[key];
  itRender();
};
window.fxItTab = t => { itTab = t; itRender(); };
window.fxItLast = function () {
  Object.keys(itSel).forEach(k => delete itSel[k]);
  const have = {}; userLog.inventory.forEach(it => { have[ikey(it)] = (have[ikey(it)] || 0) + 1; });
  (userLog.lastEquip || []).forEach(e => {
    const k = ikey(e);
    if (itTotal() < MAX_EQUIPPED_ITEMS && (itSel[k] || 0) < (have[k] || 0)) itSel[k] = (itSel[k] || 0) + 1;
  });
  itRender();
};
buildItemChecklist = function () { Object.keys(itSel).forEach(k => delete itSel[k]); itTab = "all"; itRender(); };
getSelectedItemIndexes = function () {     // startQuest が使う。選んだ種類ごとに、所持している分から必要な個数を割り当てる
  const idxs = [];
  Object.keys(itSel).forEach(k => {
    let n = itSel[k];
    userLog.inventory.forEach((it, i) => { if (n > 0 && ikey(it) === k) { idxs.push(i); n--; } });
  });
  if (idxs.length) userLog.lastEquip = idxs.map(i => ({ type: userLog.inventory[i].type, value: userLog.inventory[i].value }));
  return idxs;
};

/* ================= ホームのタブ化（ver.05.08）：下のタブで 🏠ホーム／⚔冒険／🎰ガチャ／🎯ミッション／☰メニュー ================= */
const TAB_IDS = ["screen-home", "screen-gradeTop", "screen-gacha", "screen-missions", "screen-menu"];
let classOn = false;
function setBadge(id, v) { const e = $(id); if (!e) return; e.textContent = v || ""; e.style.display = v ? "" : "none"; }
function updateBadges() {
  try {
    ensure();
    const s = lbState(), m = mState(), ds = todays();
    let n = 0, done = 0;
    if (s.last !== gameDay() && s.stamps < 7) n++;
    ds.forEach(d => { const ok = (m.p[d.m] || 0) >= d.n; if (ok) done++; if (ok && !m.claimed[d.id]) n++; });
    if (!m.bonus && ds.every(d => m.claimed[d.id])) n++;
    n += G.list ? G.list.filter(g => !g.claimed).length : 0;
    setBadge("tb-mission", n > 9 ? "9+" : n || "");
    setBadge("tb-menu", !stateSyncOk ? "!" : "");
    const ms = $("hm-mis");
    if (ms) ms.innerHTML = `🎯 今日のミッション <b>${done}/3</b> 達成　📅 ログボ <b>${s.stamps}/7</b>` +
      (n ? ` <span class="tb-dot" style="position:static;display:inline-block">${n > 9 ? "9+" : n}</span>` : "");
  } catch (e) {}
}
function homeSummary() {
  if (!currentStudent) return;
  const set = (id, t) => { const e = $(id); if (e) e.textContent = t; };
  ensure();
  const s = userLog.loginStreak || 1, today = mState().p.correct || 0;
  set("hm-name", currentStudent.name || ""); set("hm-points", userLog.points);
  set("hm-tickets", userLog.tickets || 0); set("hm-streak", s);
  const hr = new Date(Date.now() + 9 * 3600e3).getUTCHours();
  set("hm-greet", (hr >= 5 && hr < 11 ? "おはよう" : hr >= 11 && hr < 18 ? "こんにちは" : "こんばんは") + "、" + (currentStudent.name || "") + "！");
  set("hm-msg", today ? `今日は ${today} 問 正解！` : "今日はまだ学習していないよ。まずは10問！");
  set("hm-sub", `🔥 ${s}日連続 ・ ` + (s >= 7 ? "得点ボーナス×1.1 発動中！" : s >= 3 ? `あと${7 - s}日で得点ボーナス×1.1` : `あと${3 - s}日で得点ボーナス×1.05`));
  const done = completedWordCount(), tot = totalWordCount(), pct = tot ? Math.round(done / tot * 100) : 0;
  set("hm-prog", `✅ 完了 ${done}/${tot} 語（${pct}%）`); set("hm-goal", `🎯 今日の目標 ${Math.min(today, 10)}/10問`);
  const b1 = $("hm-bar"), b2 = $("hm-goalbar");
  if (b1) b1.style.width = pct + "%"; if (b2) b2.style.width = Math.min(100, today * 10) + "%";
  homeActions(); homeCal(); homeRank(); rankFetch(); msgFetch(false);
}
let HW = null;   // 苦手が一番多いステージ
function homeActions() {
  const c = $("hm-continue"), w = $("hm-weak"); if (!c || !w) return;
  const esc = t => String(t == null ? "" : t).replace(/[&<>]/g, x => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[x]));
  const lp = userLog.lastPlay, ok = !!(lp && courseData[lp.unit] && courseData[lp.unit][lp.grade]);
  c.disabled = !ok;
  c.innerHTML = "▶ 続きから<small>" + (ok ? esc(lp.unit) + "（" + esc(lp.grade) + "）" : "まだ記録がありません") + "</small>";
  let best = null;
  for (const u in courseData) for (const g in courseData[u]) {
    const n = courseData[u][g].filter(x => { const st = userLog.wordStatuses[x.id]; return st && st.heat > 0; }).length;
    if (n && (!best || n > best.n)) best = { u, g, n };
  }
  HW = best; w.disabled = !best;
  w.innerHTML = "⚠️ 苦手を復習<small>" + (best ? esc(best.u) + "（" + best.n + "語）" : "苦手な単語なし 🎉") + "</small>";
}
/* ---- ホームの7日カレンダー ---- */
function homeCal() {
  const e = $("hm-cal"); if (!e || !currentStudent) return; ensure();
  const played = {};
  (userLog.playLog || []).forEach(p => { if (p && p.timestamp) played[jstDateStringFromMs(p.timestamp)] = 1; });
  const W = ["日", "月", "火", "水", "木", "金", "土"]; let n = 0, h = "";
  for (let i = 6; i >= 0; i--) {
    const d = jstDateStringFromMs(Date.now() - i * 86400e3);
    const on = (userLog.dayLog[d] || 0) >= DAY_OK || (d < userLog.dayLogSince && !!played[d]);
    if (on) n++;
    h += `<div class="hm-d${on ? " on" : ""}${i === 0 ? " today" : ""}">${W[new Date(d + "T00:00:00Z").getUTCDay()]}<i>✔</i></div>`;
  }
  e.innerHTML = `<div class="hm-ct">📅 直近7日　<b>${n}/7</b> 日学習</div><div class="hm-row">${h}</div>`;
}

/* ---- ホームの順位表示（既存の ranking を再利用。5分以内は再取得しない） ---- */
const RK = { tried: 0 };
function homeRank() {
  const e = $("hm-rank"); if (!e) return;
  if (!currentStudent || currentStudent.rankingEnabled === false || (rankData && rankData.me && rankData.me.enabled === false)) { e.style.display = "none"; return; }
  e.style.display = "block";
  const b = rankData && rankData.boards && rankData.boards.volume;
  if (!b) { e.textContent = "🏆 ランキングを見る ▶"; return; }
  const parts = [];
  if (b.grade && b.grade.me) parts.push("同学年 " + b.grade.me.rank + "位");
  if (b.all && b.all.me) parts.push("全体 " + b.all.me.rank + "位");
  e.textContent = parts.length ? "🏆 直近7日の学習量　" + parts.join(" ／ ") : "🏆 直近7日の学習量：まだ順位がありません。今日の学習でランキングに載ろう！";
}
function rankFetch() {
  if (!sessionToken || !currentStudent || currentStudent.rankingEnabled === false) return;
  const now = Date.now();
  if (rankLoading || (rankData && now - rankFetchedAt < 5 * 60e3) || now - RK.tried < 60e3) return;
  RK.tried = now;
  requestSheet({ action: "ranking", token: sessionToken }, 15000).then(r => {
    if (r && r.result === "success") { rankData = r; rankFetchedAt = Date.now(); }
  }).catch(() => {}).then(() => homeRank());
}
window.fxHomeGo = function (kind) {
  let t = null;
  if (kind === "continue") { const lp = userLog.lastPlay; if (lp && courseData[lp.unit] && courseData[lp.unit][lp.grade]) t = { u: lp.unit, g: lp.grade }; }
  else if (HW) t = HW;
  if (!t) return;
  selectedGrade = t.g; selectedUnit = t.u; readyBackScreen = "screen-home"; setupReadyScreen();
};
const _sq = startQuest;
startQuest = function () {          // 「続きから」用に、最後に遊んだステージを覚える
  try { userLog.lastPlay = { grade: selectedGrade, unit: selectedUnit, at: Date.now() }; } catch (e) {}
  return _sq.apply(this, arguments);
};
const _uh = updateHomeStats;
updateHomeStats = function () { _uh.apply(this, arguments); try { homeSummary(); } catch (e) {} };
const _ua = updateAccountInfo;
updateAccountInfo = function () { _ua.apply(this, arguments); try { homeSummary(); } catch (e) {} };
const _uw = updateSyncWarning;
updateSyncWarning = function () {
  _uw.apply(this, arguments);
  const w = $("hm-warn"); if (w) w.style.display = stateSyncOk ? "none" : "block";
  updateBadges();
};
const _cc = classCheck;
classCheck = async function () {
  await _cc.apply(this, arguments);
  try {
    classOn = $("cls-on").style.display === "block";
    const c = $("cls-card"); if (c) c.classList.toggle("live", classOn);   // 開催中は赤く目立たせる
    updateBadges();
  } catch (e) {}
};
const _bp = buildPickupList;
buildPickupList = function () {      // ホームには最大2件だけ表示し、残りは「ほか N件」で開く
  _bp.apply(this, arguments);
  try {
    const list = $("pickup-list"), items = Array.from(list.children);
    if (items.length > 2) {
      items.slice(2).forEach(x => x.style.display = "none");
      const t = document.createElement("button"); t.type = "button"; t.className = "btn btn-sub";
      t.style.cssText = "margin:4px 0 0;padding:6px;font-size:12px"; t.textContent = `ほか ${items.length - 2} 件を見る ▼`;
      t.onclick = () => { items.slice(2).forEach(x => x.style.display = ""); t.remove(); };
      list.appendChild(t);
    }
  } catch (e) {}
  try { renderGradePickups(); } catch (e) {}
};

/* ===== 冒険タブ（学年選択）にもピックアップ単元を表示 ===== */
function renderGradePickups() {
  const scr = $("screen-gradeTop"); if (!scr || !currentStudent) return;
  let box = $("fx-gp");
  if (!box) {
    box = document.createElement("div"); box.id = "fx-gp"; box.className = "stats-box"; box.style.display = "none";
    box.innerHTML = '<div style="color:var(--secondary-color);font-weight:bold;margin-bottom:8px">📌 今週のピックアップ</div><div id="fx-gp-list"></div>';
    scr.insertBefore(box, scr.firstChild);
  }
  const list = $("fx-gp-list"); list.innerHTML = "";
  const esc = t => String(t == null ? "" : t).replace(/[&<>"]/g, x => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[x]));
  const school = currentStudent.school || "", grade = currentStudent.grade || "", tb = currentStudent.textbook || "sanseido";
  const items = (PICKUPS || []).filter(p => {      // ホームと同じ絞り込み
    if (p.school && p.school !== school) return false;
    if (p.grade && p.grade !== grade) return false;
    if ((p.textbook || "sanseido") !== tb) return false;
    return courseData[p.unit] && courseData[p.unit][p.courseGrade];
  });
  if (!items.length) { box.style.display = "none"; return; }
  items.forEach(p => {
    const words = wordsOf(p.unit, p.courseGrade), gold = getGoldCount(p.unit, p.courseGrade);
    const card = document.createElement("div"); card.className = "unit-card";
    card.innerHTML = `<div style="flex:1;"><div>${esc(p.unit)}<span class="badge-tag" style="background:var(--secondary-color);color:#1a1a2e;">おすすめ</span></div>
      <div class="meta">${esc(p.courseGrade)} ・ ${words.length} 語 ・ ゴールド ${gold}/${words.length}</div>
      <div class="progress-track"><div class="progress-fill" style="width:${words.length ? gold / words.length * 100 : 0}%;"></div></div></div><div style="margin-left:10px;">▶</div>`;
    card.onclick = () => { selectedGrade = p.courseGrade; selectedUnit = p.unit; readyBackScreen = "screen-gradeTop"; setupReadyScreen(); };
    list.appendChild(card);
  });
  box.style.display = "block";
}

function buildShell() {
  const css = `
#tabbar{position:fixed;left:0;right:0;bottom:0;z-index:40;display:none;background:#0b1226;border-top:1px solid rgba(255,255,255,.12);padding-bottom:env(safe-area-inset-bottom)}
#tabbar .in{display:flex;max-width:480px;margin:0 auto}
#tabbar button{flex:1;position:relative;background:none;border:0;color:#8f9bb8;padding:11px 0 9px;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:3px}
#tabbar button.on{color:var(--secondary-color);background:rgba(245,166,35,.12)}
.tb-i{font-size:28px;line-height:1.1}.tb-l{font-size:12px;font-weight:bold}
.tb-dot{position:absolute;top:5px;left:calc(50% + 12px);min-width:16px;height:16px;border-radius:8px;background:var(--danger-color);color:#fff;font-size:10px;line-height:16px;padding:0 4px;text-align:center}
body.has-tabs{padding-top:10px;padding-bottom:calc(104px + env(safe-area-inset-bottom))}
.tab-body{max-height:calc(100vh - 215px);max-height:calc(100dvh - 215px);overflow-y:auto;padding-right:2px}
#hm-top{display:flex;align-items:center;gap:6px;margin-bottom:10px}
#hm-name{flex:1;min-width:0;font-weight:bold;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hm-chip{background:rgba(255,255,255,.1);border-radius:14px;padding:4px 9px;font-size:13px;white-space:nowrap}
#hm-warn,#hm-class{display:none;border-radius:8px;padding:8px 10px;font-size:12px;margin-bottom:8px;cursor:pointer}
#hm-warn{background:var(--danger-color)}#hm-class{background:#b3261e}
#hm-mis{background:rgba(255,255,255,.08);border-radius:10px;padding:12px;margin:8px 0;font-size:14px;cursor:pointer}
#hm-hero{display:flex;gap:10px;align-items:center;background:linear-gradient(135deg,#2a3f7a,#4a2a7a);border-radius:14px;padding:12px 14px;margin-bottom:10px}
.hm-mascot{font-size:44px;line-height:1;animation:hmFloat 3s ease-in-out infinite}
@keyframes hmFloat{50%{transform:translateY(-4px)}}
.hm-hbody{flex:1;min-width:0}
#hm-greet{font-weight:bold;font-size:17px}#hm-msg{font-size:13px;margin-top:2px}#hm-sub{font-size:12px;color:#ffd98a;margin-top:2px}
.hm-barrow{font-size:11px;color:#cfd6ee;margin-top:7px}
.hm-track{height:7px;background:rgba(255,255,255,.18);border-radius:4px;overflow:hidden;margin-top:3px}
.hm-track>div{height:100%;border-radius:4px;transition:width .5s}
#hm-bar{background:var(--success-color)}#hm-goalbar{background:var(--secondary-color)}
#hm-acts{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px}
.hm-act{border:0;border-radius:12px;padding:12px 8px;color:#fff;font-size:15px;font-weight:bold;cursor:pointer;text-align:center;background:var(--primary-color);min-width:0}
.hm-act small{display:block;font-weight:normal;font-size:11px;opacity:.85;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hm-act.weak{background:#b36b00}.hm-act:disabled{opacity:.4;cursor:default}
#hm-rank{display:none;font-size:12px;margin-top:3px;color:#cfe3ff;cursor:pointer}
#hm-cal{background:rgba(255,255,255,.06);border-radius:10px;padding:8px 6px;margin-bottom:8px}
.hm-ct{font-size:12px;color:#cfd6ee;margin:0 4px 4px}.hm-row{display:flex;gap:4px}
.hm-d{flex:1;text-align:center;font-size:10px;color:#9aa6c6}
.hm-d i{display:block;width:26px;height:26px;line-height:26px;margin:3px auto 0;border-radius:50%;border:2px solid rgba(255,255,255,.18);font-style:normal;font-size:14px;color:transparent}
.hm-d.on i{background:var(--success-color);border-color:var(--success-color);color:#fff}
.hm-d.today{color:var(--secondary-color);font-weight:bold}.hm-d.today i:not(:empty){border-color:var(--secondary-color)}
#screen-home #cls-card{margin:8px 0;padding:10px 12px}
#cls-card.live{background:rgba(179,38,30,.3);border:2px solid #ff6b5e}
@media (max-height:700px){#hm-cal{padding:5px 4px}.hm-d i{width:22px;height:22px;line-height:22px}#hm-hero{padding:8px 10px;margin-bottom:6px}#hm-sub{display:none}.hm-mascot{font-size:34px}.hm-act{padding:8px 6px}#hm-mis{padding:8px 10px;margin:6px 0}}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  const app = $("app-container"), home = $("screen-home"), q = s => home.querySelector(s);
  const acct = $("stat-studentname").closest(".stats-box"), stats = $("stat-login").closest(".stats-box");
  const pick = $("pickup-box"), cls = $("cls-card");
  const adv = q('button[onclick*="screen-gradeTop"]'), colB = q('button[onclick*="screen-collection"]'), recB = q('button[onclick*="screen-records"]');
  const rankB = q('button[onclick*="openRankingScreen"]'), setB = q('button[onclick*="openSettingsScreen"]');
  const mk = (id, html) => { const d = document.createElement("div"); d.id = id; d.className = "screen"; d.innerHTML = html; app.appendChild(d); return d; };
  mk("screen-missions", '<h2>🎯 ミッション</h2><div class="tab-body" id="fx-mission-body"></div>');
  mk("screen-menu", '<h2>☰ メニュー</h2><div class="tab-body" id="menu-body"></div>');
  const mb = $("menu-body");
  [rankB, recB, colB, setB, stats, acct].forEach(e => e && mb.appendChild(e));
  mb.insertAdjacentHTML("beforeend", '<button type="button" class="btn btn-sub" style="margin-top:14px" onclick="fxBugOpen()">🐛 バグ報告</button>');
  mb.insertAdjacentHTML("beforeend", '<button type="button" class="btn btn-sub" style="margin-top:14px;color:#ff9a9a" onclick="fxLogout()">🚪 ログアウト</button><div style="text-align:center;font-size:11px;color:#999;margin-top:2px">この端末に保存したログイン情報も削除されます</div>');
  mb.insertAdjacentHTML("beforeend", '<div style="text-align:center;font-size:11px;color:#666;margin:8px 0">英単語クエスト ver.' + APP_VERSION + '</div>');

  home.innerHTML = `<div id="hm-top"><div id="hm-name"></div><div class="hm-chip">💎 <b id="hm-points">0</b></div><div class="hm-chip">🎫 <b id="hm-tickets">0</b></div><div class="hm-chip">🔥 <b id="hm-streak">1</b>日</div><button type="button" id="hm-mail" aria-label="メッセージ" onclick="fxMsgOpen()">✉️<span class="tb-dot" id="hm-maildot" style="display:none"></span></button></div>
    <div id="hm-warn" onclick="changeScreen('screen-menu')">⚠ 進捗を同期できていません（タップして確認）</div>
    <div id="hm-hero"><div class="hm-mascot">🦉</div><div class="hm-hbody"><div id="hm-greet"></div><div id="hm-msg"></div><div id="hm-sub"></div><div id="hm-rank" onclick="openRankingScreen()"></div>
      <div class="hm-barrow"><span id="hm-goal"></span></div><div class="hm-track"><div id="hm-goalbar" style="width:0"></div></div>
      <div class="hm-barrow"><span id="hm-prog"></span></div><div class="hm-track"><div id="hm-bar" style="width:0"></div></div></div></div>
    <div id="hm-cal"></div>
    <div id="hm-acts"><button type="button" class="hm-act" id="hm-continue" onclick="fxHomeGo('continue')"></button><button type="button" class="hm-act weak" id="hm-weak" onclick="fxHomeGo('weak')"></button></div>
    <div id="hm-mis" onclick="changeScreen('screen-missions')"></div>`;
  home.insertBefore(pick, $("hm-mis"));
  if (cls) home.insertBefore(cls, pick);   // 授業参加モードはホームに置く
  adv.style.cssText = "font-size:16px;padding:14px;margin-top:8px"; home.appendChild(adv);

  ["screen-ranking", "screen-settings", "screen-collection", "screen-records", "screen-textbook"].forEach(id =>
    $(id).querySelectorAll(".btn").forEach(b => { if ((b.getAttribute("onclick") || "").includes("screen-home")) b.setAttribute("onclick", "changeScreen('screen-menu')"); }));
  try { SCREEN_DEPTH["screen-missions"] = 1; SCREEN_DEPTH["screen-menu"] = 1; } catch (e) {}

  const nav = document.createElement("nav"); nav.id = "tabbar";
  nav.innerHTML = '<div class="in">' + [["screen-home", "🏠", "ホーム"], ["screen-gradeTop", "⚔", "冒険"], ["screen-gacha", "🎰", "ガチャ"],
    ["screen-missions", "🎯", "ミッション", "tb-mission"], ["screen-menu", "☰", "メニュー", "tb-menu"]].map(([s, i, l, b]) =>
    `<button type="button" data-s="${s}"><span class="tb-i">${i}</span><span class="tb-l">${l}</span>${b ? `<span class="tb-dot" id="${b}" style="display:none"></span>` : ""}</button>`).join("") + "</div>";
  nav.onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    const s = b.dataset.s, cur = document.querySelector(".screen.active");
    if (cur && cur.id === s) return;
    if (s === "screen-gradeTop") buildGradeTopList();
    if (s === "screen-gacha") openGachaScreen(); else changeScreen(s);
  };
  document.body.appendChild(nav);
}
buildShell();

/* ---- バージョン表記をJSから反映（index.html の ver.05.05 は書き換えない） ---- */
(function applyVersion() {
  document.title = "英単語クエスト ver." + APP_VERSION;
  const sm = document.querySelector("#screen-login h1 small"); if (sm) sm.textContent = "ver." + APP_VERSION;
})();

/* ================= PWAのみ：ログイン情報を端末に保存して自動ログイン =================
   保存するのは生徒番号と合言葉（この端末の localStorage のみ）。通常のブラウザでは保存も自動ログインもしない。
   通信エラーのときは保存を残し、サーバーが「認証NG」と返したときだけ消す。ログアウトで必ず消える。 */
const REM_KEY = "eq_remember";
const isPwa = () => (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
function remLoad() { try { const r = JSON.parse(localStorage.getItem(REM_KEY) || "null"); return r && r.n && r.p ? r : null; } catch (e) { return null; } }
function remSave(n, p) { try { localStorage.setItem(REM_KEY, JSON.stringify({ n: n, p: p, at: Date.now() })); } catch (e) {} }
function remClear() { try { localStorage.removeItem(REM_KEY); } catch (e) {} }

function buildRemember() {      // ログイン画面に「この端末で保存」（PWAのときだけ表示）
  if (!isPwa()) return;
  const box = document.querySelector("#screen-login .stats-box"); if (!box || $("fx-rem")) return;
  const d = document.createElement("label");
  d.style.cssText = "display:flex;align-items:center;justify-content:center;gap:8px;font-size:13px;color:#ccc;margin:0 0 10px;cursor:pointer";
  d.innerHTML = '<input type="checkbox" id="fx-rem" checked style="width:20px;height:20px"> この端末でログイン状態を保存する';
  box.insertAdjacentElement("afterend", d);
}
const _pl = proceedLogin;
proceedLogin = function (student, token) {      // ログイン成功時に保存（チェックを外していたら削除）
  try {
    const cb = $("fx-rem");
    if (isPwa() && cb) { if (cb.checked) remSave($("loginNumber").value.trim(), $("loginPass").value.trim()); else remClear(); }
  } catch (e) {}
  return _pl.apply(this, arguments);
};
let autoBusy = false;
function autoLogin() {
  const r = remLoad(); if (!r || !isPwa() || autoBusy || currentStudent) return;
  autoBusy = true;
  const err = $("loginError"), btn = $("loginBtn");
  $("loginNumber").value = r.n; $("loginPass").value = r.p; if ($("fx-rem")) $("fx-rem").checked = true;
  btn.disabled = true; btn.innerText = "自動ログイン中…"; err.style.color = "#aaa"; err.innerText = "保存したログイン情報で入ります";
  requestSheetRetry({ action: "login", number: r.n, passcode: r.p }, { timeoutMs: 10000, retries: 2, backoffMs: 2500 }).then(res => {
    err.style.color = "";
    if (res && res.result === "success" && res.student && res.token) { err.innerText = ""; proceedLogin(res.student, res.token); return; }
    remClear(); $("loginPass").value = ""; btn.disabled = false; btn.innerText = "ログイン";   // 合言葉の変更など：保存を捨てて入力し直してもらう
    err.innerText = "保存していたログイン情報が使えません。もう一度入力してください";
  }).catch(() => {     // 通信できないだけなので保存は残す
    err.style.color = ""; btn.disabled = false; btn.innerText = "ログイン";
    err.innerText = "通信できませんでした。電波の良い場所で「ログイン」を押してください";
  }).then(() => { autoBusy = false; });
}
window.fxLogout = function () {
  if (!confirm("ログアウトしますか？\nこの端末に保存したログイン情報も削除されます。")) return;
  remClear();
  try { if (stateSyncOk) pushStateToSheet(); flushPendingSessions(); } catch (e) {}   // 直前の進捗を送ってから戻る
  setTimeout(() => location.reload(), 800);
};
buildRemember();
(function () {
  const go = () => setTimeout(autoLogin, 0);      // index.html の onload（ピックアップ先読み）のあとに実行
  if (document.readyState === "complete") go(); else window.addEventListener("load", go);
})();

/* ================= PWA：Service Worker登録と更新通知 ================= */
if ("serviceWorker" in navigator) {
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (!reloaded) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.register("sw.js?v=" + APP_VERSION).then(reg => {   // バージョンが変わると新しいSWとして入れ替わる
    const ask = w => {
      const bar = document.createElement("div");
      bar.style.cssText = "position:fixed;left:10px;right:10px;bottom:10px;z-index:99;background:#f5a623;color:#1a1a2e;padding:10px;border-radius:10px;text-align:center;font-weight:bold";
      bar.innerHTML = "新しいバージョンがあります　<button style='padding:6px 12px;border-radius:6px;border:0'>更新する</button>";
      bar.querySelector("button").onclick = () => w.postMessage("SKIP_WAITING");   // 押した時だけ切り替え（プレイ中に勝手に再読込しない）
      document.body.appendChild(bar);
    };
    if (reg.waiting && navigator.serviceWorker.controller) ask(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const w = reg.installing;
      w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) ask(w); });
    });
  }).catch(() => {});
}
})();
