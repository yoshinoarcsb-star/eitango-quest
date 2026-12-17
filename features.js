// features.js ver.06.11 : iPhoneの safe-area 対応 / ver.06.10 : 期間限定ダンジョンの個別配信（「あなた専用」表示） / ver.06.09 : 通知をタップしたときの画面遷移（メッセージ／ミッション）を追加 / ver.06.08 : 通知設定（Webプッシュ・フェーズ1：メニューの「🔔 通知設定」） / メニューに「ホーム画面に追加」（PWAインストール）ボタンを追加 / 冒険タブに「大阪府入試」カードを常設（data_os.js はタップ時に読み込み） / ピックアップ単元を期間(開始日・終了日)で再チェック / 72時間を超える古い取得結果は表示しない / 前面復帰・ホーム遷移で再取得 / 冒険タブに期間限定ダンジョン（専用ランキング・限定ミッション） / 授業中は「授業から出る」を非表示 / プレゼント受取をメッセージ(✉)に統合 / メッセージ（講師→生徒）/ バグ報告 / ミッション報酬の受取表示強化 / ログインボーナス / デイリーミッション / ガチャ改修 / PWA更新通知 / ホームに順位・7日カレンダー・授業参加 / PWAの自動ログイン・ログアウト / 冒険タブにピックアップ
//
// 【運用ルール（ver.06.00〜）】 index.html は今後編集しない。画面の変更・機能追加はすべてこのファイルに書く。
//   ・バージョンを変えるときは、下の APP_VERSION だけを書き換える（画面表示・タイトル・Service Workerのキャッシュ名に反映される）
//   ・既存の関数は「const _元 = 関数名; 関数名 = function(){ ... _元.apply(this, arguments) ... }」の形で包んで拡張する
//   ・画面の部品は buildShell() 等でJSから作る（index.html の HTML は書き換えない）
// index.html の最後（</body>の直前）で <script src="features.js"></script> を読み込む
(function () {
"use strict";
const $ = id => document.getElementById(id);
const APP_VERSION = "06.11";   // ★ 公開のたびに、ここだけを変更する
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
}
const _cs = changeScreen;
changeScreen = function (id) {
  _cs.apply(this, arguments);
  try {
    if (id === "screen-home" || id === "screen-missions") renderHome();
    if (id === "screen-home") { homeSummary(); pkRefresh(false); }
    if (id === "screen-gacha") gachaInfo();
    if (id === "screen-gradeTop") renderGradePickups();
    const isTab = TAB_IDS.includes(id), nav = $("tabbar");
    document.body.classList.toggle("has-tabs", isTab);
    if (nav) { nav.style.display = isTab ? "block" : "none"; nav.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.s === id)); }
    if (isTab) updateBadges();
  } catch (e) { console.error(e); }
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
.fx-modal{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:calc(16px + env(safe-area-inset-top)) 16px calc(16px + env(safe-area-inset-bottom))}
.fx-sheet{background:var(--panel-color);border-radius:14px;padding:16px;width:100%;max-width:440px;max-height:80vh;max-height:80dvh;overflow:auto}
.fx-msgcard{background:rgba(255,255,255,.08);border-radius:10px;padding:10px;margin:8px 0;cursor:pointer}
.fx-msgcard.unread{border-left:4px solid var(--secondary-color)}
.fx-msgprev{font-size:12px;color:#aaa;margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fx-msgbody{font-size:14px;margin-top:8px;line-height:1.6;word-break:break-word}
.fx-msgcard.got{opacity:.6}
.fx-rwrow{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:6px;color:var(--secondary-color);font-size:14px}
.fx-new{background:var(--danger-color);color:#fff;font-size:10px;border-radius:6px;padding:1px 5px}
.fx-imp{background:#b36b00;color:#fff;font-size:10px;border-radius:6px;padding:1px 5px}
#fx-toast{position:fixed;left:50%;top:calc(18% + env(safe-area-inset-top));transform:translateX(-50%);z-index:95;background:#1a1a2e;border:2px solid var(--secondary-color);color:#fff;font-weight:bold;padding:10px 18px;border-radius:24px;box-shadow:0 6px 20px rgba(0,0,0,.5)}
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

/* ================= メッセージ（講師→生徒）＋ 報酬の受け取り ================= */
const MSG = { list: null, at: 0, open: null, busy: false };
const rewardText = r => [r && r.p ? r.p + "pt" : "", r && r.t ? "🎫×" + r.t : ""].filter(Boolean).join(" ");
const hasReward = g => !!(g.reward && (g.reward.p || g.reward.t));
const msgTodo = g => !g.read || (hasReward(g) && !g.claimed);       // 未読、または報酬が未受取
const msgTodoN = () => MSG.list ? MSG.list.filter(msgTodo).length : 0;
const msgRewardOpen = () => MSG.list ? MSG.list.filter(g => hasReward(g) && !g.claimed) : [];
function msgDot() {
  const n = msgTodoN(), d = $("hm-maildot"), b = $("hm-mail");
  if (d) { d.textContent = n > 9 ? "9+" : n; d.style.display = n ? "" : "none"; }
  if (b) b.classList.toggle("has", n > 0);
}
function msgFetch(force) {
  if (!sessionToken) return Promise.resolve();
  if (!force && MSG.list && Date.now() - MSG.at < 60000) { msgDot(); return Promise.resolve(); }
  const key = g => (hasReward(g) && !g.claimed ? 2 : 0) + (g.important ? 1 : 0);
  return requestSheet({ action: "messageList", token: sessionToken }, 10000).then(r => {
    if (r && r.result === "success") {
      MSG.list = (r.messages || []).sort((a, b) => key(b) - key(a) || Date.parse(b.createdAt) - Date.parse(a.createdAt));
      MSG.at = Date.now();
    }
  }).catch(() => {}).then(msgDot);
}
function msgMarkRead(ids) {
  ids = ids.filter(id => { const g = (MSG.list || []).find(x => x.id === id); if (g && !g.read) { g.read = true; return true; } return false; });
  msgDot();
  if (ids.length) requestSheet({ action: "messageRead", token: sessionToken, ids: ids }, 10000).catch(() => {});
}
function msgRender(note) {
  if (!$("fx-msg-modal")) return;
  let h = '<h2 style="margin:0 0 10px">✉️ メッセージ</h2>';
  if (!MSG.list) h += '<p style="color:#aaa;font-size:13px">読み込めませんでした。電波の良い場所でもう一度お試しください。</p>';
  else if (!MSG.list.length) h += '<p style="color:#aaa;font-size:13px">届いているメッセージはありません。</p>';
  else {
    const rw = msgRewardOpen().length, un = MSG.list.filter(x => !x.read).length;
    if (rw && !stateSyncOk) h += '<p style="color:var(--danger-color);font-size:13px">進捗をサーバーと同期できていないため、今は報酬を受け取れません。ホームの「今すぐ同期を確認」を押してください。</p>';
    if (rw > 1) h += `<button class="btn ${stateSyncOk ? "fx-ready" : ""}" ${stateSyncOk ? "" : "disabled"} onclick="fxMsgClaimAll()">🎁 報酬をまとめて全部受け取る</button>`;
    if (un > 1) h += '<button class="btn btn-sub" onclick="fxMsgAllRead()">すべて既読にする</button>';
    h += MSG.list.map(g => {
      const open = MSG.open === g.id, dt = new Date(g.createdAt).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" }), has = hasReward(g);
      const rwRow = !has ? "" : `<div class="fx-rwrow"><span>🎁 ${esc2(rewardText(g.reward))}</span>` + (g.claimed ? '<span style="font-size:12px">✔ 受取済み</span>'
        : `<button class="btn btn-sub fx-mbtn ${stateSyncOk ? "fx-ready" : ""}" ${stateSyncOk ? "" : "disabled"} onclick="event.stopPropagation();fxMsgClaim('${esc2(g.id)}')">🎁 受け取る</button>`) + "</div>";
      return `<div class="fx-msgcard ${g.read ? "" : "unread"} ${has && g.claimed ? "got" : ""}" onclick="fxMsgToggle('${esc2(g.id)}')">
        <div style="display:flex;gap:6px;align-items:center">${g.read ? "" : '<span class="fx-new">NEW</span>'}${g.important ? '<span class="fx-imp">📌重要</span>' : ""}<b style="flex:1;min-width:0">${esc2(g.title)}</b><span style="font-size:11px;color:#999">${dt}</span></div>
        ${open ? `<div class="fx-msgbody">${linkify(g.body)}</div>` : `<div class="fx-msgprev">${esc2(String(g.body || "").replace(/\s+/g, " ").slice(0, 40))}</div>`}${rwRow}</div>`;
    }).join("");
  }
  if (note) h += `<p style="text-align:center;font-weight:bold">${esc2(note)}</p>`;
  fxModal("fx-msg-modal", h);
}
window.fxMsgOpen = function () { fxModal("fx-msg-modal", ""); msgRender(); msgFetch(true).then(() => msgRender()); };
window.fxMsgToggle = function (id) { MSG.open = MSG.open === id ? null : id; if (MSG.open) msgMarkRead([id]); msgRender(); };
window.fxMsgAllRead = function () { msgMarkRead((MSG.list || []).filter(x => !x.read).map(x => x.id)); msgRender(); };
document.addEventListener("visibilitychange", () => { if (!document.hidden && currentStudent) msgFetch(false); });

// 報酬の受け取り：受け取り記録の成功後に付与して、すぐ保存する（二重受取はサーバー側で防止）
function msgClaimOne(g) {
  return requestSheet({ action: "messageClaim", token: sessionToken, messageId: g.id }, 10000).then(r => {
    if (r && r.result === "success") {
      grant({ p: Number(r.reward && r.reward.p) || 0, t: Number(r.reward && r.reward.t) || 0 });
      ensure(); userLog.appliedGifts = userLog.appliedGifts.concat(g.id).slice(-200);
      g.claimed = true; commit(); msgMarkRead([g.id]); return "ok";
    }
    if (r && r.message === "already_claimed") { g.claimed = true; msgMarkRead([g.id]); return "already"; }
    if (r && r.message === "not_available") { MSG.list = MSG.list.filter(x => x !== g); return "gone"; }
    return "err";
  }).catch(() => "err");
}
const claimMsg = { ok: "受け取りました！", already: "すでに受け取り済みです", gone: "期限切れか取り消された報酬です", err: "通信できませんでした。もう一度お試しください" };
window.fxMsgClaim = async function (id) {
  if (MSG.busy || !stateSyncOk) return;
  const g = (MSG.list || []).find(x => x.id === id && hasReward(x) && !x.claimed); if (!g) return;
  MSG.busy = true; const r = await msgClaimOne(g); MSG.busy = false;
  msgDot(); msgRender(claimMsg[r]); renderHome();
  if (r === "ok") fxToast("🎁 " + rewardText(g.reward) + " 獲得！");
};
window.fxMsgClaimAll = async function () {
  if (MSG.busy || !stateSyncOk) return;
  MSG.busy = true; let ok = 0, bad = 0;
  for (const g of msgRewardOpen()) { const r = await msgClaimOne(g); if (r === "ok") ok++; else if (r === "err") bad++; }
  MSG.busy = false;
  msgDot(); msgRender(ok + "件受け取りました" + (bad ? "（" + bad + "件は通信エラー。もう一度お試しください）" : "")); renderHome();
};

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

/* ================= 授業モード：授業の途中は「授業から出る」を隠す（終了・解散後だけ「ホームに戻る」を表示） ================= */
(function () {
  const _cj = clsJoin;
  clsJoin = async function () { const m = $("cls-msg"); if (m) m.textContent = ""; return _cj.apply(this, arguments); };   // 前回の「終了しました」表示を残さない
  setInterval(() => {
    const b = document.querySelector('#screen-live button[onclick="clsLeave()"]'); if (!b) return;
    const st = cls && cls.room ? cls.room.status : "", m = $("cls-msg");
    const ended = !cls || st === "finished" || st === "closed" || !!(m && /終了/.test(m.textContent));
    b.style.display = ended ? "" : "none"; b.textContent = "ホームに戻る";
  }, 500);
})();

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
/* ===== ピックアップ単元の鮮度管理（ver.06.05） =====
   ・期間（startDate/endDate・JST）を生徒アプリ側でも必ず判定する（サーバーが期間外を返しても出さない）
   ・取得結果は取得時刻つきで保存し、72時間を超えて古い場合（通信できず更新できないとき）は「出さない」
   ・ホームに戻ったとき／アプリが前面に戻ったとき、前回取得から5分以上たっていれば取り直す */
const PK_AT_KEY = "eq_pickups_cache_at";
const PK_TTL = 72 * 3600 * 1000, PK_REFRESH = 5 * 60 * 1000, PK_RETRY = 60 * 1000;
let pkFetchedAt = 0, pkTryAt = 0, pkBusy = null, pkDay = "";
function pkAt() { let a = 0; try { a = Number(localStorage.getItem(PK_AT_KEY)) || 0; } catch (e) {} return Math.max(a, pkFetchedAt); }
function pkStale() {       // 取得時刻が無い／72時間より古い → 空にして「出さない」側へ
  const at = pkAt();
  if (!at || Date.now() - at > PK_TTL) PICKUPS = [];
}
function pkActive(p) {     // 期間内か（開始日・終了日とも当日を含む。空欄は制限なし）
  const t = todayJstDateString(), s = String(p.startDate || "").slice(0, 10), e = String(p.endDate || "").slice(0, 10);
  if (s && s > t) return false;
  if (e && e < t) return false;
  return true;
}
function pkClear() { try { localStorage.removeItem(PICKUP_CACHE_KEY); localStorage.removeItem(PK_AT_KEY); } catch (e) {} PICKUPS = []; pkFetchedAt = 0; }

loadPickupsFromSheet = function () {     // index.html 版を置き換え（成功/失敗を区別して取得時刻を残す）
  if (pkBusy) return pkBusy;
  pkTryAt = Date.now();
  pkBusy = requestSheetRetry({ action: "pickups" }, { timeoutMs: 8000, retries: 2, backoffMs: 2000 }).then(res => {
    if (res && res.result === "success" && Array.isArray(res.pickups)) {
      PICKUPS = res.pickups; pkFetchedAt = Date.now();
      try { localStorage.setItem(PICKUP_CACHE_KEY, JSON.stringify(PICKUPS)); localStorage.setItem(PK_AT_KEY, String(pkFetchedAt)); } catch (e) {}
      return true;
    }
    return false;
  }).catch(() => false).then(ok => { pkBusy = null; if (!ok) pkStale(); return ok; });
  return pkBusy;
};
const _lpc = loadPickupsFromCache;
loadPickupsFromCache = function () { _lpc.apply(this, arguments); pkStale(); };   // 端末のキャッシュも72時間を超えていたら使わない

const _bp = buildPickupList;
buildPickupList = function () {      // ホームには最大2件だけ表示し、残りは「ほか N件」で開く
  const all = PICKUPS;
  try { PICKUPS = (all || []).filter(pkActive); _bp.apply(this, arguments); }   // 元の関数には期間内のものだけを渡す
  finally { PICKUPS = all; }
  pkDay = todayJstDateString();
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
function pkRefresh(force) {          // 前回取得から時間がたっていたら取り直して描画し直す
  if (!currentStudent || pkBusy) return;
  const now = Date.now();
  if (!force && (now - pkAt() < PK_REFRESH || now - pkTryAt < PK_RETRY)) return;
  loadPickupsFromSheet().then(() => { if (currentStudent) buildPickupList(); });
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !currentStudent) return;
  if (pkDay && pkDay !== todayJstDateString()) buildPickupList();     // 日付をまたいでいたら期間を判定し直す
  pkRefresh(false);
});
setInterval(() => { if (currentStudent && !document.hidden && pkDay && pkDay !== todayJstDateString()) { buildPickupList(); pkRefresh(true); } }, 60000);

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
  const items = (PICKUPS || []).filter(p => {      // ホームと同じ絞り込み（期間チェックつき）
    if (!pkActive(p)) return false;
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
body.has-tabs{padding-top:calc(10px + env(safe-area-inset-top));padding-bottom:calc(104px + env(safe-area-inset-bottom))}
.tab-body{max-height:calc(100vh - 215px - env(safe-area-inset-top) - env(safe-area-inset-bottom));max-height:calc(100dvh - 215px - env(safe-area-inset-top) - env(safe-area-inset-bottom));overflow-y:auto;padding-right:2px}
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
  mb.insertAdjacentHTML("beforeend", '<div id="fx-install-box" style="display:none"><button type="button" class="btn" style="margin-top:14px" onclick="fxInstall()">📲 ホーム画面に追加</button><div style="text-align:center;font-size:11px;color:#999;margin-top:2px">アプリとして起動できるようになります（無料）</div></div>');
  mb.insertAdjacentHTML("beforeend", '<button type="button" class="btn btn-sub" style="margin-top:14px" onclick="fxPushOpen()">🔔 通知設定</button>');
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

/* ================= ホーム画面に追加（PWAインストール）：メニューのボタン =================
   ・Android(Chrome等)：beforeinstallprompt を保持し、ボタンで標準のインストール確認を出す
   ・iPhone/iPad：自動インストールはできないので、手順を案内（Safariの共有ボタン →「ホーム画面に追加」）
   ・すでにPWAとして起動中なら、ボタン自体を表示しない */
const INST = { ev: null };
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); INST.ev = e; fxInstallInit(); });
window.addEventListener("appinstalled", () => {
  INST.ev = null; fxInstallInit();
  const m = $("fx-inst-modal"); if (m) m.remove();
  fxModal("fx-inst-modal", '<h2 style="margin:0 0 6px">✅ 追加できました</h2><div style="font-size:14px;line-height:1.7">ホーム画面（アプリ一覧）に「英単語クエスト」が追加されました。次からはそのアイコンから開いてね。</div>');
});
function fxInstallInit() {
  const b = $("fx-install-box"); if (b) b.style.display = isPwa() ? "none" : "block";
}
function instEnv() {
  const ua = navigator.userAgent || "";
  const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const inApp = /Line\/|FBAN|FBAV|Instagram|Twitter|MicroMessenger/i.test(ua);   // アプリ内ブラウザ
  return { ios: ios, android: /Android/i.test(ua), inApp: inApp, safari: ios && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua) };
}
window.fxInstall = async function () {
  if (isPwa()) { fxInstallInit(); return; }
  if (INST.ev) {                                   // Android / PC Chrome・Edge：標準のインストール画面
    const ev = INST.ev; INST.ev = null;
    try { ev.prompt(); await ev.userChoice; } catch (e) {}
    return;
  }
  const env = instEnv();
  let body;
  if (env.inApp) {
    body = '<div style="font-size:14px;line-height:1.7">このアプリ内ブラウザでは追加できません。<br>右上や下のメニューから <b>「ブラウザで開く」</b>（Safari / Chrome）を選んでから、もう一度お試しください。</div>';
  } else if (env.ios) {
    body = '<div style="font-size:14px;line-height:1.8">' + (env.safari ? "" : '<div style="color:#ffd98a;font-size:12px;margin-bottom:6px">※ うまく出ないときは <b>Safari</b> で開いてね</div>') +
      '<ol style="margin:0;padding-left:20px"><li>画面下（iPadは上）の <b>共有ボタン</b>（□に↑のマーク）をタップ</li>' +
      '<li>メニューを下にスクロールして <b>「ホーム画面に追加」</b> をタップ</li>' +
      '<li>右上の <b>「追加」</b> をタップ</li></ol></div>';
  } else if (env.android) {
    body = '<div style="font-size:14px;line-height:1.8"><ol style="margin:0;padding-left:20px"><li>ブラウザ右上の <b>︙（メニュー）</b> をタップ</li>' +
      '<li><b>「ホーム画面に追加」</b>（または「アプリをインストール」）をタップ</li><li>確認画面で <b>「追加」／「インストール」</b></li></ol>' +
      '<div style="font-size:12px;color:#bbb;margin-top:6px">※ Chrome で開いていない場合は、Chrome で開き直してね</div></div>';
  } else {
    body = '<div style="font-size:14px;line-height:1.8">ブラウザのアドレスバー右側の <b>インストールアイコン</b>、またはメニューの <b>「アプリをインストール」</b> から追加できます。</div>';
  }
  fxModal("fx-inst-modal", '<h2 style="margin:0 0 8px">📲 ホーム画面に追加</h2>' + body);
};
fxInstallInit();
try { if (window.matchMedia) window.matchMedia("(display-mode: standalone)").addEventListener("change", fxInstallInit); } catch (e) {}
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
  remClear(); pkClear();
  try { pushUnbindThisDevice(); } catch (e) {}   // この端末への通知を、ログアウトするアカウントから外す
  try { if (stateSyncOk) pushStateToSheet(); flushPendingSessions(); } catch (e) {}   // 直前の進捗を送ってから戻る
  setTimeout(() => location.reload(), 800);
};
buildRemember();
(function () {
  const go = () => setTimeout(autoLogin, 0);      // index.html の onload（ピックアップ先読み）のあとに実行
  if (document.readyState === "complete") go(); else window.addEventListener("load", go);
})();

/* ================= 期間限定ダンジョン（ver.06.04） =================
   ・ダンジョンの定義（固定の単語リスト・限定ミッション）はサーバーの events テーブルにあり、管理画面から作成する
   ・プレイは既存の「準備→クイズ→リザルト」をそのまま使う。入るときだけ courseData に仮の単元（学年名「イベント」）を差し込み、
     通常画面（ホーム・冒険・ミッション等）に戻るときに取り除く（完了単語数・バッジ・「続きから」に混ざらないようにするため）
   ・学習記録に eventId を付けて保存し、ランキング・限定ミッションの進捗はサーバーが event_id 付きの記録から集計する
   ・正答回数は テスト・タイピング のみ（練習は含めない）。ハイスコアはテストモードのみ（通常ランキングと同じ） */
const EV = { list: null, at: 0, busyList: null, active: null, injected: false, unit: "", mis: {}, rank: {}, rankEvent: null, rb: "volume", rs: "grade", busy: false };
const EV_GRADE = "イベント";
const EV_PLAY = ["screen-ready", "screen-quiz", "screen-result", "screen-wordlist"];   // プレイ中の画面（ここでは仮の単元を残す）
const EV_BOARDS = [
  ["volume", "正答回数", "ダンジョンでの正解数の合計（テスト・タイピング。練習は含みません）", v => v + "問"],
  ["scoreItem", "スコア(有)", "テストモードの最高スコア（アイテム込み）", v => Number(v).toLocaleString() + "点"],
  ["scoreRaw", "スコア(無)", "テストモードの最高スコア（アイテム効果なし）", v => Number(v).toLocaleString() + "点"]];
const evOpenList = () => (EV.list || []).filter(e => !e.endAt || Date.parse(e.endAt) > Date.now());
function evLeft(ev) {
  if (!ev.endAt) return "開催中";
  const ms = Date.parse(ev.endAt) - Date.now(); if (ms <= 0) return "終了";
  const d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5);
  return d > 0 ? `あと${d}日${h}時間` : `あと${h}時間`;
}
function evClaimableN() {
  let n = 0;
  evOpenList().forEach(ev => { const c = EV.mis[ev.id]; if (c) c.list.forEach(m => { if (!m.claimed && m.progress >= m.target) n++; }); });
  return n;
}
(function () {
  const st = document.createElement("style");
  st.textContent = `
.fx-evcard{background:linear-gradient(135deg,#6e2a2a,#7a4a1a);border:2px solid #ff9a4d;border-radius:12px;padding:12px;margin-bottom:12px}
.fx-evcard .fx-evt{font-size:12px;color:#ffd0a0;margin-bottom:4px}
.fx-evcard .btn{margin:6px 0 0}
.fx-evhome{display:none;background:rgba(255,120,60,.18);border:2px solid #ff9a4d;border-radius:10px;padding:9px 10px;margin:8px 0;font-size:13px;cursor:pointer}`;
  document.head.appendChild(st);
})();

/* ---- 開催中のダンジョンを取得（60秒キャッシュ） ---- */
function evFetch(force) {
  if (!sessionToken || !currentStudent) return Promise.resolve();
  if (!force && EV.list && Date.now() - EV.at < 60000) return Promise.resolve();
  if (EV.busyList) return EV.busyList;
  EV.busyList = requestSheet({ action: "eventList", token: sessionToken }, 10000).then(r => {
    if (r && r.result === "success") { EV.list = r.events || []; EV.at = Date.now(); }
  }).catch(() => {}).then(() => { EV.busyList = null; });
  return EV.busyList;
}
function evMisFetch(force) {
  const ps = evOpenList().filter(e => (e.missions || []).length).map(ev => {
    const c = EV.mis[ev.id];
    if (!force && c && Date.now() - c.at < 30000) return null;
    return requestSheet({ action: "eventMissions", token: sessionToken, eventId: ev.id }, 10000).then(r => {
      if (r && r.result === "success") EV.mis[ev.id] = { list: r.missions || [], at: Date.now() };
    }).catch(() => {});
  }).filter(Boolean);
  return Promise.all(ps);
}
function evRefresh() {
  if (!currentStudent || !sessionToken) return;
  return evFetch(false).then(() => { renderEventCards(); renderEventHome(); renderEvMis(); return evMisFetch(false); })
    .then(() => { renderEventCards(); renderEventHome(); renderEvMis(); updateBadges(); }).catch(() => {});
}

/* ---- 仮の単元の差し込み／取り外し ---- */
function evEject() {
  if (EV.injected && EV.unit) delete courseData[EV.unit];
  EV.injected = false; EV.active = null; EV.unit = "";
}
function evInject(ev) {
  evEject();
  EV.active = ev; EV.unit = "🔥 " + ev.title;
  const words = (ev.words || []).map(w => ({ id: w.id, english: w.en, japanese: w.ja, sentence: "" }));
  courseData[EV.unit] = courseData[EV.unit] || {};
  courseData[EV.unit][EV_GRADE] = words;
  EV.injected = true;
}
window.fxEvEnter = function (id) {
  const ev = evOpenList().find(e => e.id === id);
  if (!ev || (ev.words || []).length < 4) return;
  evInject(ev);
  selectedGrade = EV_GRADE; selectedUnit = EV.unit; readyBackScreen = "screen-gradeTop";
  setupReadyScreen();
};

/* ---- 冒険タブのカード ---- */
function renderEventCards() {
  const scr = $("screen-gradeTop"); if (!scr || !currentStudent) return;
  let box = $("fx-evbox");
  if (!box) {
    box = document.createElement("div"); box.id = "fx-evbox";
    const h = scr.querySelector("h2"); if (h) h.insertAdjacentElement("afterend", box); else scr.insertBefore(box, scr.firstChild);
  }
  const list = evOpenList();
  box.innerHTML = list.map(ev => {
    const c = EV.mis[ev.id], hasM = (ev.missions || []).length > 0;
    const claim = c ? c.list.filter(m => !m.claimed && m.progress >= m.target).length : 0;
    const n = ev.runCount > 0 ? Math.min(ev.runCount, ev.words.length) : ev.words.length;
    const id = esc2(ev.id);
    return `<div class="fx-evcard">
      <div class="fx-evt">🔥 期間限定ダンジョン ${ev.personal ? '<span class="badge-tag" style="background:#ffd34d;color:#2a1500;font-weight:bold">🎯 あなた専用</span> ' : ""}<span class="badge-tag" style="background:#ff9a4d;color:#2a1500;font-weight:bold">${esc2(evLeft(ev))}</span></div>
      <div style="font-weight:bold;font-size:18px">${esc2(ev.title)}</div>
      ${ev.description ? `<div style="font-size:13px;color:#ffe3c4;margin-top:2px">${esc2(ev.description)}</div>` : ""}
      <div style="font-size:12px;color:#ffd0a0;margin-top:4px">全${ev.words.length}語から${n}問出題 ・ 練習／テスト／タイピング</div>
      <button type="button" class="btn" style="background:#ff9a4d;color:#2a1500" onclick="fxEvEnter('${id}')">⚔ 挑戦する</button>
      <div class="grid"><button type="button" class="btn btn-sub" onclick="fxEvRank('${id}')">🏆 ランキング</button>
      <button type="button" class="btn btn-sub ${claim ? "fx-ready" : ""}" onclick="fxEvMis()" ${hasM ? "" : "disabled"}>🎯 限定ミッション${claim ? "（受取" + claim + "）" : ""}</button></div>
      <div style="font-size:11px;color:#c9a27a;margin-top:6px">※正答回数は、テスト・タイピングの正解数で集計されます（練習は含みません）</div></div>`;
  }).join("");
}
function renderEventHome() {
  const home = $("screen-home"), anchor = $("hm-mis"); if (!home || !anchor || !currentStudent) return;
  let b = $("fx-evhome");
  if (!b) { b = document.createElement("div"); b.id = "fx-evhome"; b.className = "fx-evhome"; b.onclick = () => changeScreen("screen-gradeTop"); home.insertBefore(b, anchor); }
  const list = evOpenList();
  if (!list.length) { b.style.display = "none"; return; }
  const n = evClaimableN();
  b.style.display = "block";
  b.innerHTML = `🔥 期間限定ダンジョン開催中：<b>${esc2(list[0].title)}</b>${list.length > 1 ? " ほか" + (list.length - 1) + "件" : ""}（${esc2(evLeft(list[0]))}）${n ? ` <span class="fx-new">受取${n}</span>` : ""} ▶`;
}

/* ---- ダンジョン限定ミッション（ミッションタブの上に表示） ---- */
function renderEvMis() {
  const body = $("fx-mission-body"); if (!body || !currentStudent) return;
  let box = $("fx-ev-mis");
  if (!box) { box = document.createElement("div"); box.id = "fx-ev-mis"; body.insertBefore(box, body.firstChild); }
  box.innerHTML = evOpenList().filter(ev => (ev.missions || []).length).map(ev => {
    const c = EV.mis[ev.id];
    let h = `<div class="stats-box" style="margin-bottom:10px"><div style="margin-bottom:6px;font-weight:bold;color:var(--secondary-color)">🔥 ${esc2(ev.title)} 限定ミッション</div>`;
    if (!c) h += '<div style="font-size:12px;color:#aaa">読み込み中…</div>';
    else c.list.forEach(m => {
      const done = m.progress >= m.target, got = !!m.claimed, rw = rewardText(m.reward);
      const btn = got ? '<button class="btn btn-sub fx-mbtn" disabled>✔ 受取済</button>'
        : done ? `<button class="btn btn-sub fx-mbtn ${stateSyncOk ? "fx-ready" : ""}" ${stateSyncOk ? "" : "disabled"} onclick="fxEvClaim('${esc2(ev.id)}','${esc2(m.id)}')">🎁 受け取る ${esc2(rw)}</button>`
        : `<button class="btn btn-sub fx-mbtn" disabled>${esc2(rw)}</button>`;
      h += `<div class="fx-mis ${got ? "got" : done ? "ready" : ""}"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:13px"><span>${got ? "✅ " : ""}${esc2(m.title)}（${m.progress}/${m.target}）</span>${btn}</div>
        <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, m.progress / m.target * 100)}%"></div></div></div>`;
    });
    return h + "</div>";
  }).join("");
}
window.fxEvMis = function () { changeScreen("screen-missions"); window.scrollTo(0, 0); };
window.fxEvClaim = async function (eid, mid) {
  if (EV.busy || !stateSyncOk) return;
  EV.busy = true; let res = "err", rw = null;
  try {
    const r = await requestSheet({ action: "eventMissionClaim", token: sessionToken, eventId: eid, missionId: mid }, 10000);
    if (r && r.result === "success") {   // 受取記録の成功後に付与してすぐ保存（二重受取はサーバー側で防止）
      rw = r.reward; grant({ p: Number(rw && rw.p) || 0, t: Number(rw && rw.t) || 0 });
      ensure(); userLog.appliedGifts = userLog.appliedGifts.concat(eid + ":" + mid).slice(-200);
      commit(); res = "ok";
    } else if (r && r.message === "already_claimed") res = "already";
    else if (r && r.message === "not_achieved") res = "no";
    else if (r && r.message === "not_available") res = "gone";
  } catch (e) {}
  EV.busy = false;
  const c = EV.mis[eid], m = c && c.list.find(x => x.id === mid);
  if (m && (res === "ok" || res === "already")) m.claimed = true;
  renderEvMis(); renderEventCards(); renderEventHome(); renderHome(); updateBadges();
  fxToast(res === "ok" ? "🎁 " + rewardText(rw) + " 獲得！" : ({ already: "すでに受け取り済みです", no: "まだ達成していません", gone: "このミッションは受け取れません", err: "通信できませんでした。もう一度お試しください" })[res]);
};
const _ubE = updateBadges;
updateBadges = function () {      // ミッションタブのバッジに、限定ミッションの受取可能数を足す
  _ubE.apply(this, arguments);
  try {
    const n = evClaimableN(), el = $("tb-mission"); if (!el || !n) return;
    const cur = el.textContent === "9+" ? 9 : (parseInt(el.textContent, 10) || 0), t = cur + n;
    setBadge("tb-mission", t > 9 ? "9+" : t);
  } catch (e) {}
};

/* ---- ダンジョンのランキング画面 ---- */
(function () {
  const d = document.createElement("div"); d.id = "screen-evrank"; d.className = "screen";
  d.innerHTML = '<h2>🏆 ダンジョンランキング</h2><div id="fx-evr-title" style="text-align:center;font-weight:bold;margin-bottom:8px"></div>' +
    '<div id="fx-evr-tabs" class="rk-tabs" style="grid-template-columns:1fr 1fr 1fr"></div>' +
    '<div id="fx-evr-desc" style="font-size:12px;color:#aaa;text-align:center;margin-bottom:8px"></div>' +
    '<div id="fx-evr-scope" style="display:none;gap:6px;margin-bottom:8px"></div>' +
    '<div id="fx-evr-notice" style="display:none;margin-bottom:10px;padding:8px;border-radius:6px;background:rgba(255,255,255,.1);font-size:12px;color:#ddd;text-align:center"></div>' +
    '<div id="fx-evr-list"></div><div id="fx-evr-msg" style="text-align:center;font-size:13px;min-height:18px;margin:8px 0"></div>' +
    '<button type="button" class="btn btn-sub" id="fx-evr-refresh" onclick="fxEvRankLoad(true)">🔄 最新の順位を取得</button>' +
    '<button type="button" class="btn" style="background:#555" onclick="changeScreen(\'screen-gradeTop\')">戻る</button>';
  $("app-container").appendChild(d);
  try { SCREEN_DEPTH["screen-evrank"] = 2; } catch (e) {}
})();
window.fxEvRank = function (id) { EV.rankEvent = id; changeScreen("screen-evrank"); fxEvRankLoad(false); };
window.fxEvRankTab = function (id) { EV.rb = id; renderEvRank(); };
window.fxEvRankScope = function (id) { EV.rs = id; renderEvRank(); };
window.fxEvRankLoad = function (force) {
  const id = EV.rankEvent; if (!id || !sessionToken) return;
  const c = EV.rank[id], msg = $("fx-evr-msg"), btn = $("fx-evr-refresh");
  renderEvRank();
  if (!force && c && Date.now() - c.at < 60000) return;
  msg.style.color = "#aaa"; msg.innerText = "読み込み中…"; btn.disabled = true;
  requestSheet({ action: "eventRanking", token: sessionToken, eventId: id }, 15000).then(r => {
    if (!r || r.result !== "success") throw new Error("bad");
    EV.rank[id] = { at: Date.now(), data: r }; msg.innerText = ""; renderEvRank();
  }).catch(() => {
    msg.style.color = "var(--danger-color)"; msg.innerText = "⚠ ランキングを取得できませんでした。電波の良い場所でもう一度お試しください";
  }).then(() => { btn.disabled = false; });
};
function renderEvRank() {
  const ev = (EV.list || []).find(x => x.id === EV.rankEvent), c = EV.rank[EV.rankEvent];
  const tab = EV_BOARDS.find(b => b[0] === EV.rb) || EV_BOARDS[0];
  $("fx-evr-title").textContent = ev ? "🔥 " + ev.title : "";
  $("fx-evr-tabs").innerHTML = EV_BOARDS.map(b => `<div class="rk-tab${b[0] === tab[0] ? " active" : ""}" onclick="fxEvRankTab('${b[0]}')">${b[1]}</div>`).join("");
  $("fx-evr-desc").textContent = tab[2];
  const list = $("fx-evr-list"), sc = $("fx-evr-scope"), nt = $("fx-evr-notice");
  if (!c) { list.innerHTML = ""; sc.style.display = "none"; nt.style.display = "none"; return; }
  const d = c.data;
  if (d.me && d.me.enabled === false) { nt.style.display = "block"; nt.innerText = "あなたは現在ランキングに参加していません（メニュー →「設定」でONにできます）"; } else nt.style.display = "none";
  const board = d.boards[tab[0]], hasGrade = !!(board && board.grade), scope = hasGrade ? EV.rs : "all";
  sc.style.display = hasGrade ? "flex" : "none";
  sc.innerHTML = hasGrade ? [["grade", "同じ学年（" + escapeHtmlLocal(d.me.grade) + "）"], ["all", "全体"]].map(([id, label]) =>
    `<div class="rk-tab${scope === id ? " active" : ""}" style="flex:1" onclick="fxEvRankScope('${id}')">${label}</div>`).join("") : "";
  const cur = board && (scope === "grade" && board.grade ? board.grade : board.all);
  if (!cur || cur.top.length === 0) { list.innerHTML = '<p style="text-align:center;color:#999">まだ記録がありません</p>'; return; }
  const sub = r => `${r.school || "校舎未設定"} ・ ${r.grade || "学年未設定"}`;
  let html = cur.top.map(r => rankRowHtml(r.rank, r.nickname, sub(r), tab[3](r.score), r.isMe)).join("");
  if (cur.me && !cur.top.some(r => r.isMe)) html += '<div style="text-align:center;color:#777;margin:4px 0">⋮</div>' + rankRowHtml(cur.me.rank, cur.me.nickname, sub(cur.me), tab[3](cur.me.score), true);
  else if (!cur.me && d.me && d.me.enabled !== false) html += '<p style="text-align:center;color:#999;font-size:13px">あなたはまだこの部門に記録がありません</p>';
  list.innerHTML = html + `<p style="text-align:center;color:#777;font-size:11px">参加者 ${d.participants} 人</p>`;
}

/* ---- 既存関数への接続（既存コードは無変更） ---- */
const _csE = changeScreen;
changeScreen = function (id) {
  if (EV.injected && !EV_PLAY.includes(id)) evEject();   // プレイ画面以外へ移るときに仮の単元を取り除く
  _csE.apply(this, arguments);
  try { if (id === "screen-gradeTop" || id === "screen-home" || id === "screen-missions") evRefresh(); } catch (e) {}
};
const _buE = backToUnitSelect;
backToUnitSelect = function () { if (EV.injected) { changeScreen("screen-gradeTop"); return; } return _buE.apply(this, arguments); };
const _bgE = backToGradeSelect;
backToGradeSelect = function () { if (EV.injected) { changeScreen("screen-gradeTop"); return; } return _bgE.apply(this, arguments); };
const _sqE = startQuest;
startQuest = function () {       // ダンジョンの挑戦は「続きから」の記録に残さない
  const prev = userLog.lastPlay, r = _sqE.apply(this, arguments);
  if (EV.injected) userLog.lastPlay = prev;
  return r;
};
const _pqE = pickQuizWords;
pickQuizWords = function () {    // 1回の出題数はイベントの設定（runCount。0なら全語）に合わせる
  const list = _pqE.apply(this, arguments);
  if (!EV.injected || !EV.active) return list;
  const n = Number(EV.active.runCount) || 0;
  return n > 0 && list.length > n ? list.slice(0, n) : list;
};
const _ssrE = sendSessionReliable;
sendSessionReliable = function (p) {   // 学習記録にダンジョンの印を付ける（失敗時の再送キューにも残る）
  if (EV.injected && EV.active && p && p.mode !== "live") p.eventId = EV.active.id;
  return _ssrE.apply(this, arguments);
};
const _eqE = endQuest;
endQuest = function () {
  const r = _eqE.apply(this, arguments);
  try {
    if (EV.injected && EV.active) {
      EV.rank = {}; Object.keys(EV.mis).forEach(k => { EV.mis[k].at = 0; });   // 次に開くとき最新を取り直す
      const n = $("res-items");
      if (n && !retryRun) n.innerText += "\n" + (currentMode === "practice"
        ? "🔥 ダンジョンの練習記録です（正答回数・ランキングの対象外）"
        : "🔥 ダンジョンの記録として保存されます");
    }
  } catch (e) {}
  return r;
};

/* ================= 通知設定（Webプッシュ・ver.06.08：フェーズ1） =================
   ・サーバーは別の Edge Function「push-service」（smart-service には触らない）
   ・通知を受け取る/受け取らないは「端末ごと」。ONにした端末は localStorage に目印（eq_push_dev_生徒番号）を残し、
     次回以降のログイン時に自動で登録し直す（通知の宛先は変わることがあるため）
   ・ログアウトするとその端末の登録を外す（共用端末で、前の人宛ての通知が次の人に届かないようにする）
   ・許可のダイアログは、スイッチをタップした直後にだけ出す（iPhone の仕様）
   ・iPhone/iPad は、ホーム画面に追加したアプリから開いたときだけ使える */
const VAPID_PUBLIC_KEY = "BA67VNhudfAMARJkZE3ZhJ5BfjWb_yrQ9pDZu1vzNjJRBsAYUadDg27_8nrPAMYfzk0BwDQ6qbn8wmHYdbmrlj4";
const PUSH_URL = SUPABASE_FUNCTION_URL.replace("/smart-service", "/push-service");
const PUSH_CATS = [["bonus", "🔥 ログインボーナス・連続記録"], ["message", "✉️ メッセージ・プレゼント"], ["notice", "📢 先生からのお知らせ"], ["event", "🏰 ダンジョン・ミッション"]];
const PUSH = { busy: false };
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const pushFlagKey = () => "eq_push_dev_" + (currentStudent ? currentStudent.number : "");
const pushFlag = () => { try { return localStorage.getItem(pushFlagKey()) === "1"; } catch (e) { return false; } };
const pushFlagSet = on => { try { if (on) localStorage.setItem(pushFlagKey(), "1"); else localStorage.removeItem(pushFlagKey()); } catch (e) {} };

function pushReq(params, timeoutMs, keepalive) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), timeoutMs || 10000);
  return fetch(PUSH_URL, {
    method: "POST", keepalive: !!keepalive, signal: c.signal,
    headers: { "Content-Type": "application/json", apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + SUPABASE_PUBLISHABLE_KEY },
    body: JSON.stringify(params)
  }).then(r => { if (!r.ok) throw new Error("http_" + r.status); return r.json(); }).finally(() => clearTimeout(t));
}
function b64uToBytes(s) {
  const b = atob((s + "=".repeat((4 - s.length % 4) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, ch => ch.charCodeAt(0));
}
const pushReg = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, rej) => setTimeout(() => rej(new Error("sw_timeout")), 8000))]);
const pushGetSub = () => pushReg().then(reg => reg.pushManager.getSubscription());
const pushMakeSub = () => pushReg().then(reg => reg.pushManager.getSubscription().then(s =>
  s || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(VAPID_PUBLIC_KEY) })));
const pushRegister = s => pushReq({ action: "pushSubscribe", token: sessionToken, subscription: s.toJSON(), isPwa: isPwa(), ua: navigator.userAgent.slice(0, 200) });

// この端末で通知をONにする（許可の確認 → 端末の登録 → サーバーに保存）。ボタンのタップから直接呼ぶこと
function pushEnable() {
  let ask;
  if (Notification.permission === "denied") return Promise.resolve("denied");
  ask = Notification.permission === "granted" ? Promise.resolve("granted") : Notification.requestPermission();
  return ask.then(p => {
    if (p !== "granted") return "denied";
    return pushMakeSub().then(pushRegister).then(r => {
      if (!r || r.result !== "success") throw new Error("server");
      pushFlagSet(true); return "ok";
    });
  });
}
function pushDisable() {
  return pushGetSub().then(s => {
    if (!s) return;
    return pushReq({ action: "pushUnsubscribe", endpoint: s.endpoint }).then(r => {
      if (!r || r.result !== "success") throw new Error("server");
      return s.unsubscribe();
    });
  }).then(() => pushFlagSet(false));
}
// ログイン直後：この端末でONにしていたら、宛先を登録し直す（許可が取り消されていたら目印を消す）
function pushSyncOnLogin() {
  if (!pushSupported() || !sessionToken || !currentStudent || !pushFlag()) return;
  if (Notification.permission !== "granted") { if (Notification.permission === "denied") pushFlagSet(false); return; }
  pushMakeSub().then(pushRegister).catch(() => {});
}
// ログアウト時：この端末の登録を、ログアウトするアカウントから外す
function pushUnbindThisDevice() {
  if (!pushSupported()) return;
  pushGetSub().then(s => { if (s) pushReq({ action: "pushUnsubscribe", endpoint: s.endpoint }, 5000, true).catch(() => {}); }).catch(() => {});
}
// 通知をタップしたときの画面遷移。通知の url に付けた ?open=msg / ?open=mission を読み取って開く
function pushOpenOf(u) { try { return new URL(u, location.href).searchParams.get("open") || ""; } catch (e) { return ""; } }
function pushDeepLink(o) {
  if (!currentStudent) return;
  if (o === "msg" && window.fxMsgOpen) window.fxMsgOpen();
  else if (o === "mission") changeScreen("screen-missions");
}
// ログイン後のホーム画面が表示されるまで待ってから開く（ログイン処理に上書きされないように）
function pushWhenReady(fn) {
  let n = 0;
  const t = setInterval(() => {
    const a = document.querySelector(".screen.active");
    const ready = !!(currentStudent && a && a.id !== "screen-login");
    if (ready || ++n > 40) { clearInterval(t); if (ready) setTimeout(fn, 600); }
  }, 500);
}
function pushDeepFromUrl() {
  const o = new URLSearchParams(location.search).get("open");
  if (!o) return;
  try { history.replaceState(null, "", location.pathname); } catch (e) {}   // 次回の起動で、また開いてしまわないように消す
  pushWhenReady(() => pushDeepLink(o));
}
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", e => {   // すでにアプリを開いているときにタップされた場合
    if (e.data && e.data.type === "push-open") { const o = pushOpenOf(e.data.url); if (o) pushDeepLink(o); }
  });
}
const _pl2 = proceedLogin;
proceedLogin = function (student, token) {
  const r = _pl2.apply(this, arguments);
  setTimeout(pushSyncOnLogin, 2000);
  pushDeepFromUrl();
  return r;
};

window.fxPushOpen = function () {
  fxModal("fx-push-modal", '<h2 style="margin:0 0 10px">🔔 通知設定</h2><div id="fx-push-body" style="font-size:14px;line-height:1.7">読み込み中…</div>');
  pushRender();
};
function pushNote(msg) { const e = $("fx-push-body"); if (e) e.innerHTML = '<p style="margin:0">' + msg + '</p>'; }
function pushRender() {
  if (!$("fx-push-body")) return;
  if (isIos() && !isPwa()) return pushNote("iPhone・iPadでは、<b>ホーム画面に追加したアプリ</b>から開いたときだけ通知を使えます。<br>メニューの「📲 ホーム画面に追加」から追加して、ホーム画面のアイコンから開き直してください。");
  if (!pushSupported()) return pushNote("この端末・ブラウザでは通知を使えません。");
  if (!sessionToken) return pushNote("ログインしてから開いてください。");
  pushGetSub().catch(() => null).then(sub => {
    return pushReq({ action: "pushPrefsGet", token: sessionToken, endpoint: sub ? sub.endpoint : "" }).then(r => {
      if (!$("fx-push-body")) return;
      if (!r || r.result !== "success") throw new Error("server");
      const on = !!(sub && r.bound && Notification.permission === "granted");
      let h = "";
      if (Notification.permission === "denied") h += '<p style="color:var(--danger-color);margin:0 0 10px">通知がブロックされています。端末（またはブラウザ）の設定で、このアプリの通知を許可してから開き直してください。</p>';
      h += `<label style="display:flex;align-items:center;gap:10px;font-weight:bold;margin:6px 0"><input type="checkbox" id="fx-push-on" style="width:22px;height:22px" ${on ? "checked" : ""} ${Notification.permission === "denied" ? "disabled" : ""} onchange="fxPushToggle(this.checked)"> この端末で通知を受け取る</label>`;
      if (on) {
        h += '<div style="margin-top:10px;font-size:13px;color:#aaa">受け取る通知の種類</div>';
        h += PUSH_CATS.map(c => `<label style="display:flex;align-items:center;gap:10px;margin:4px 0"><input type="checkbox" style="width:20px;height:20px" ${r.prefs.cats[c[0]] ? "checked" : ""} onchange="fxPushCat('${c[0]}',this.checked)"> ${c[1]}</label>`).join("");
        h += '<div style="margin-top:10px;font-size:13px;color:#aaa">ログインボーナスのお知らせ時刻</div>';
        h += '<select class="fx-field" onchange="fxPushHour(this.value)">' + [16, 17, 18, 19, 20, 21].map(x => `<option value="${x}" ${r.prefs.remindHour === x ? "selected" : ""}>${x}:00</option>`).join("") + '</select>';
        h += '<button type="button" class="btn btn-sub" style="margin-top:10px" onclick="fxPushTest()">🔔 テスト通知を送る</button>';
      }
      $("fx-push-body").innerHTML = h;
    });
  }).catch(() => pushNote("読み込めませんでした。電波の良い場所でもう一度お試しください。"));
}
window.fxPushToggle = function (on) {
  if (PUSH.busy) return; PUSH.busy = true;
  const cb = $("fx-push-on"); if (cb) cb.disabled = true;
  const done = () => { PUSH.busy = false; pushRender(); };
  if (on) {
    pushEnable().then(res => { fxToast(res === "ok" ? "通知をONにしました" : "通知が許可されませんでした"); })
      .catch(() => fxToast("設定できませんでした。もう一度お試しください")).then(done);
  } else {
    pushDisable().then(() => fxToast("通知をOFFにしました")).catch(() => fxToast("設定できませんでした。もう一度お試しください")).then(done);
  }
};
window.fxPushCat = function (k, v) {
  pushReq({ action: "pushPrefsSet", token: sessionToken, cats: { [k]: !!v } }).then(r => fxToast(r && r.result === "success" ? "保存しました" : "保存できませんでした"))
    .catch(() => fxToast("保存できませんでした"));
};
window.fxPushHour = function (v) {
  pushReq({ action: "pushPrefsSet", token: sessionToken, remindHour: Number(v) }).then(r => fxToast(r && r.result === "success" ? "保存しました" : "保存できませんでした"))
    .catch(() => fxToast("保存できませんでした"));
};
window.fxPushTest = function () {
  pushGetSub().then(s => {
    if (!s) throw new Error("nosub");
    return pushReq({ action: "pushTest", token: sessionToken, endpoint: s.endpoint }, 15000);
  }).then(r => {
    const m = { too_fast: "少し待ってからもう一度押してください", not_bound: "この端末が未登録です。一度OFFにして、もう一度ONにしてください", push_not_configured: "サーバーの通知設定が未完了です" };
    fxToast(r && r.result === "success" ? "送りました。数秒待ってね" : (m[r && r.message] || "送れませんでした"));
  }).catch(() => fxToast("送れませんでした"));
};

/* ================= PWA：Service Worker登録と更新通知 ================= */
if ("serviceWorker" in navigator) {
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (!reloaded) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.register("sw.js?v=" + APP_VERSION).then(reg => {   // バージョンが変わると新しいSWとして入れ替わる
    const ask = w => {
      const bar = document.createElement("div");
      bar.style.cssText = "position:fixed;left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom));z-index:99;background:#f5a623;color:#1a1a2e;padding:10px;border-radius:10px;text-align:center;font-weight:bold";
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
