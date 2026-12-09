/* Mini games: a swipeable picker plus the games themselves. Opens from the name tile in the side menu, the round avatar
   button on phones, or the Home heading on phones. Vanilla JS + canvas, no libraries, loaded on first use
   (see "Name tile game" in index.html).
   - Picker: swipe (or the arrows / Left-Right keys) through the game cards and tap one to play. The last game played is
     remembered in localStorage ("jsr-games-last"). The ‹ button in the game bar goes back to the picker; Esc or × closes.
   - Games are entries in the GAMES list at the bottom of this file. Each one has its own id (also the "game" value in the
     database), its own local best and its own guest "pending run" key. To add a game, see OWNERS-GUIDE.md ("Games").
   - Top 10 per game lives in Supabase (table game_scores, column game), written only through the
     submit_game_score(p_score, p_game) RPC. Anyone can play; only signed-in members can save, and the server always uses
     their member profile name. A guest who makes a Top 10 is offered the site's sign-in / join pop-up; their run is kept in
     sessionStorage (per game, 30 min) so reopening the games in that tab after signing in offers to save it.
   Games:
   - Bunny Skyride: fly a drawn white sunglasses rabbit through gaps in waveform bars. Tap / click / Space / Up to flap.
     Every 10 points is a new level (see levelAt/ramp in makeBunny). Local best: "jsr-name-game-best".
   - Donkey Dash: drive Donkey (Johnny's 2002 Mercury Grand Marquis) down the Coastal Bend road. Drag anywhere (or hold
     Left/Right or A/D) to steer; dodge potholes, cones and seagulls, grab sunflowers (+25). Score = metres driven + bonus;
     speed ramps up over time; one hit ends the run. Local best: "jsr-donkey-dash-best". */
(function () {
  "use strict";
  if (window.JSRNameGame) return;

  var W = 360, H = 540;                 // logical canvas size; CSS scales it to fit
  var LAST_KEY = "jsr-games-last";
  var MONO = "ui-monospace, Menlo, Consolas, monospace";

  var overlay, panel, canvas, ctx, lastFocus, raf = 0, last = 0, open = false, bufDpr = 0;
  var view = "pick", G = null, GAMES = [];
  var mode = "ready", score = 0, best = 0, t = 0, shake = 0, flash = 0, flashTxt = "", flashCol = "#8ec8ff";
  var board = null, boardReq = 0, runId = 0, pending = false, submitted = false, lastId = null, recordRun = false;
  var form, nameEl, saveBtn, skipBtn, errEl, formMode = "member";
  var pickEl, track, dotsEl, prevBtn, nextBtn, backBtn, titleEl, hintEl, cards = [], pickIdx = 0, ptr = null;

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function loadBest(g) { return parseInt(lsGet(g.bestKey), 10) || 0; }
  function saveBest(v) { lsSet(G.bestKey, String(v)); }
  function bumpBest() { if (score > best) { best = score; saveBest(best); } }
  function ell(x, y, rx, ry, rot) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2); }
  function rr(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function withCtx(c, fn) { var o = ctx; ctx = c; try { fn(); } finally { ctx = o; } }
  // an offscreen canvas drawn once, at up to 2x, used as a sprite (keeps the per-frame work small on phones)
  function sprite(w, h, fn) {
    var k = Math.min(2, Math.max(1, window.devicePixelRatio || 1)), c = document.createElement("canvas");
    c.width = Math.ceil(w * k); c.height = Math.ceil(h * k);
    var x = c.getContext("2d"); x.setTransform(k, 0, 0, k, 0, 0);
    withCtx(x, function () { fn(w, h); });
    c.w = w; c.h = h; return c;
  }
  function fmtScore(s) { return G && G.fmt ? G.fmt(s) : String(s); }

  function fitCanvas() {
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (dpr === bufDpr && canvas.width === Math.round(W * dpr)) return;
    bufDpr = dpr;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function build() {
    var css = document.createElement("style");
    css.textContent =
      "#ng-overlay{position:fixed;inset:0;z-index:10000;display:none;align-items:center;justify-content:center;background:rgba(10,12,15,.78);padding:12px;box-sizing:border-box;-webkit-tap-highlight-color:transparent}" +
      "#ng-overlay.on{display:flex}" +
      "#ng-panel{background:#26292e;border:1px solid #4a5058;border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.55);padding:10px 10px 12px;width:min(92vw,400px,calc((100vh - 90px) * 0.6667));outline:none}" +
      "#ng-bar{display:flex;align-items:center;gap:8px;margin:0 2px 8px;color:#eef0f2;font:700 13px " + MONO + ";letter-spacing:.08em;text-transform:uppercase}" +
      "#ng-bar #ng-ttl{flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
      "#ng-bar span{color:#a8aeb5;font-weight:400;margin-left:8px;letter-spacing:.04em;text-transform:none}" +
      "#ng-x,#ng-back{flex:0 0 auto;background:#3a3f46;border:1px solid #4a5058;color:#eef0f2;width:34px;height:34px;border-radius:8px;font-size:20px;line-height:1;cursor:pointer;padding:0}" +
      "#ng-back{display:none;font-size:22px}#ng-panel.game #ng-back{display:block}" +
      "#ng-x:hover,#ng-back:hover{background:#4a5058}#ng-x:focus-visible,#ng-back:focus-visible{outline:2px solid #4ea3ff;outline-offset:2px}" +
      "#ng-stage{position:relative;aspect-ratio:2/3}" +
      "#ng-canvas{display:block;width:100%;height:100%;border-radius:10px;touch-action:none;user-select:none;-webkit-user-select:none;cursor:pointer}" +
      "#ng-panel.pick #ng-canvas{visibility:hidden}" +
      "#ng-pick{display:none;position:absolute;inset:0}#ng-panel.pick #ng-pick{display:block}" +
      "#ng-track{position:absolute;left:0;right:0;top:0;bottom:30px;display:flex;gap:10px;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;padding:0 9%;box-sizing:border-box;scrollbar-width:none;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain}" +
      "#ng-track::-webkit-scrollbar{display:none}" +
      ".ng-card{flex:0 0 82%;position:relative;scroll-snap-align:center;scroll-snap-stop:always;border:1px solid #4a5058;border-radius:12px;overflow:hidden;padding:0;margin:0;background:#1f2226;cursor:pointer;color:#eef0f2;text-align:left;font:13px " + MONO + "}" +
      ".ng-card:focus-visible{outline:2px solid #4ea3ff;outline-offset:2px}" +
      ".ng-card canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none}" +
      ".ng-info{position:absolute;left:0;right:0;bottom:0;padding:44px 14px 14px;background:linear-gradient(rgba(20,22,26,0),rgba(20,22,26,.9) 38%);pointer-events:none}" +
      ".ng-info b{display:block;font-size:19px;letter-spacing:.04em;margin-bottom:4px}" +
      ".ng-info i{display:block;font-style:normal;color:#c3c8ce;font-size:12px;line-height:1.4;margin-bottom:8px}" +
      ".ng-info em{font-style:normal;color:#a8aeb5;font-size:12px}" +
      ".ng-info u{float:right;text-decoration:none;background:#2f78c4;border:1px solid #4ea3ff;border-radius:999px;padding:3px 12px;font-weight:700;color:#fff}" +
      "#ng-dots{position:absolute;left:0;right:0;bottom:6px;display:flex;justify-content:center;gap:8px}" +
      "#ng-dots i{width:8px;height:8px;border-radius:50%;background:#4a5058;transition:background .2s}#ng-dots i.on{background:#4ea3ff}" +
      ".ng-arrow{position:absolute;top:calc(50% - 33px);width:36px;height:36px;border-radius:50%;border:1px solid #4a5058;background:rgba(38,41,46,.88);color:#eef0f2;font-size:22px;line-height:1;cursor:pointer;padding:0;z-index:2}" +
      ".ng-arrow:disabled{opacity:0;pointer-events:none}.ng-arrow:focus-visible{outline:2px solid #4ea3ff;outline-offset:2px}" +
      "#ng-prev{left:-4px}#ng-next{right:-4px}" +
      "#ng-form{display:none;position:absolute;left:8.3%;right:8.3%;top:33.6%;flex-wrap:wrap;gap:6px;align-items:center;justify-content:center}" +
      "#ng-form.on{display:flex}" +
      "#ng-name{flex:1 1 100%;box-sizing:border-box;padding:7px 10px;border-radius:8px;border:1px solid #4a5058;background:rgba(21,24,27,.92);color:#eef0f2;font:13px/1.35 " + MONO + ";text-align:center;overflow-wrap:anywhere}" +
      "#ng-name b{color:#fff}" +
      "#ng-form button{height:36px;padding:0 12px;border-radius:8px;border:1px solid #4a5058;background:#3a3f46;color:#eef0f2;font:700 13px " + MONO + ";cursor:pointer}" +
      "#ng-form button#ng-save{background:#2f78c4;border-color:#4ea3ff}" +
      "#ng-form button:disabled{opacity:.55;cursor:default}" +
      "#ng-form button:focus-visible{outline:2px solid #4ea3ff;outline-offset:2px}" +
      "#ng-err{flex:1 1 100%;min-height:15px;color:#ffb4a8;font:12px " + MONO + "}";
    document.head.appendChild(css);

    overlay = document.createElement("div");
    overlay.id = "ng-overlay";
    overlay.innerHTML =
      '<div id="ng-panel" class="pick" role="dialog" aria-modal="true" aria-label="Games" tabindex="-1">' +
      '<div id="ng-bar"><button id="ng-back" type="button" aria-label="Back to the games">\u2039</button><div id="ng-ttl">Games<span>Swipe to pick</span></div><button id="ng-x" type="button" aria-label="Close game">\u00d7</button></div>' +
      '<div id="ng-stage"><canvas id="ng-canvas"></canvas>' +
      '<div id="ng-pick"><button class="ng-arrow" id="ng-prev" type="button" aria-label="Previous game">\u2039</button><div id="ng-track" role="list"></div>' +
      '<button class="ng-arrow" id="ng-next" type="button" aria-label="Next game">\u203a</button><div id="ng-dots" aria-hidden="true"></div></div>' +
      '<form id="ng-form" autocomplete="off"><div id="ng-name" role="status"></div>' +
      '<button id="ng-save" type="submit">Save</button><button id="ng-skip" type="button">Skip</button><div id="ng-err" role="status" aria-live="polite"></div></form></div></div>';
    document.body.appendChild(overlay);

    panel = overlay.querySelector("#ng-panel");
    canvas = overlay.querySelector("#ng-canvas");
    titleEl = overlay.querySelector("#ng-ttl");
    backBtn = overlay.querySelector("#ng-back");
    pickEl = overlay.querySelector("#ng-pick"); track = overlay.querySelector("#ng-track"); dotsEl = overlay.querySelector("#ng-dots");
    prevBtn = overlay.querySelector("#ng-prev"); nextBtn = overlay.querySelector("#ng-next");
    fitCanvas();

    overlay.querySelector("#ng-x").addEventListener("click", close);
    backBtn.addEventListener("click", showPicker);
    prevBtn.addEventListener("click", function () { goPick(pickIdx - 1); });
    nextBtn.addEventListener("click", function () { goPick(pickIdx + 1); });
    GAMES.forEach(function (g, i) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "ng-card"; b.setAttribute("role", "listitem"); b.setAttribute("aria-label", "Play " + g.title);
      b.innerHTML = '<canvas></canvas><div class="ng-info"><b></b><i></i><u>Play \u25b6</u><em></em></div>';
      b.querySelector("b").textContent = g.title; b.querySelector("i").textContent = g.tagline;
      b.addEventListener("click", function () { if (i === pickIdx) startGame(g); else goPick(i); });
      track.appendChild(b); cards.push(b);
      dotsEl.appendChild(document.createElement("i"));
    });
    var scT = 0;
    track.addEventListener("scroll", function () { cancelAnimationFrame(scT); scT = requestAnimationFrame(syncPick); }, { passive: true });

    // the name form is a sibling of the canvas, so taps on it never reach the canvas handler
    canvas.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      ptr = e.pointerId; try { canvas.setPointerCapture(e.pointerId); } catch (er) {}
      var p = pt(e); press(); if (G && G.down && view === "game") G.down(p.x, p.y);
    });
    canvas.addEventListener("pointermove", function (e) { if (ptr === e.pointerId && G && G.move && view === "game") { var p = pt(e); G.move(p.x, p.y); } });
    function up(e) { if (ptr === e.pointerId) { ptr = null; if (G && G.up) G.up(); } }
    canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up); canvas.addEventListener("lostpointercapture", up);
    form = overlay.querySelector("#ng-form"); nameEl = overlay.querySelector("#ng-name");
    saveBtn = overlay.querySelector("#ng-save"); skipBtn = overlay.querySelector("#ng-skip"); errEl = overlay.querySelector("#ng-err");
    form.addEventListener("submit", function (e) { e.preventDefault(); submitScore(); });
    skipBtn.addEventListener("click", function () { submitted = true; clearPending(); hideForm(); });
  }
  function pt(e) { var r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / (r.width || W), y: (e.clientY - r.top) * H / (r.height || H) }; }

  // ---- picker
  function cardStep() { return cards.length > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : 1; }
  function syncPick() {
    var i = Math.max(0, Math.min(cards.length - 1, Math.round(track.scrollLeft / (cardStep() || 1))));
    setPickIdx(i);
  }
  function setPickIdx(i) {
    pickIdx = i;
    var d = dotsEl.children; for (var k = 0; k < d.length; k++) d[k].className = k === i ? "on" : "";
    prevBtn.disabled = i <= 0; nextBtn.disabled = i >= cards.length - 1;
    for (k = 0; k < cards.length; k++) cards[k].tabIndex = k === i ? 0 : -1;
    if (track.contains(document.activeElement) && document.activeElement !== cards[i]) try { cards[i].focus({ preventScroll: true }); } catch (e) {}
  }
  function goPick(i, instant) {
    i = Math.max(0, Math.min(cards.length - 1, i));
    var x = cards[i].offsetLeft - cards[0].offsetLeft;
    try { track.scrollTo({ left: x, behavior: instant ? "auto" : "smooth" }); } catch (e) { track.scrollLeft = x; }
    setPickIdx(i);
  }
  function drawThumbs() {
    GAMES.forEach(function (g, i) {
      var c = cards[i].querySelector("canvas"), dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      var x = c.getContext("2d"); x.setTransform(dpr, 0, 0, dpr, 0, 0);
      var keep = G; G = g; withCtx(x, function () { g.thumb(); }); G = keep;
      var b = loadBest(g);
      cards[i].querySelector("em").textContent = b ? "Your best: " + (g.fmt ? g.fmt(b) : b) : "Top 10 for members";
    });
  }
  function showPicker() {
    if (mode === "over" && pending && !submitted && score > 0) keepPending(score);
    hideForm();
    view = "pick"; mode = "ready"; G && G.up && G.up();
    panel.className = "pick"; panel.setAttribute("aria-label", "Games");
    titleEl.innerHTML = "Games<span>Swipe to pick</span>";
    drawThumbs();
    var li = 0, want = lsGet(LAST_KEY);
    GAMES.forEach(function (g, i) { if (g.id === want) li = i; });
    requestAnimationFrame(function () { goPick(li, true); if (cards[li]) try { cards[li].focus({ preventScroll: true }); } catch (e) {} });
    setPickIdx(li);
  }
  function startGame(g, held) {
    G = g; view = "game"; lsSet(LAST_KEY, g.id);
    panel.className = "game"; panel.setAttribute("aria-label", g.title + ", a small game");
    titleEl.textContent = g.title; var s = document.createElement("span"); s.textContent = g.hint; titleEl.appendChild(s);
    canvas.setAttribute("aria-label", g.aria);
    best = loadBest(g); board = null;
    reset();
    if (held) {                         // a guest run that made the Top 10, now signed in: offer to save it
      mode = "over"; score = held; t = 1; var id = runId;
      fetchBoard().then(function () {
        if (id !== runId || !open || mode !== "over" || submitted) return;
        if (qualifies(held)) { pending = true; showForm(); } else clearPending();
      });
    } else fetchBoard();
    try { panel.focus({ preventScroll: true }); } catch (e) {}
  }

  // ---- leaderboard (Supabase table game_scores; reads are limited to each game's top 10 by RLS, writes only via the RPC)
  function hasSb() { try { return typeof sb !== "undefined" && sb && typeof sb.from === "function"; } catch (e) { return false; } }
  function fetchBoard() {
    var req = ++boardReq, gid = G.id;
    if (!hasSb()) { board = null; return Promise.resolve(); }
    return Promise.resolve().then(function () {
      return sb.from("game_scores").select("id,name,score").eq("game", gid).order("score", { ascending: false }).order("created_at", { ascending: true }).order("id", { ascending: true }).limit(10);
    }).then(function (r) {
      if (req !== boardReq || !G || G.id !== gid) return;
      board = (r && !r.error && Array.isArray(r.data)) ? r.data : null;
    }, function () { if (req === boardReq) board = null; });
  }
  function qualifies(s) { return s > 0 && board !== null && (board.length < 10 || s > board[board.length - 1].score); }
  function topEntry() { return (board && board.length) ? board[0] : null; }
  // BEST shows the #1 leaderboard score, or the local best if the board is empty or the fetch failed.
  // Mid-run (and on game over) it ticks up to the current score once the player has beaten that mark.
  function recordBar() { var top = topEntry(); return top ? top.score : best; }
  function shownBest() { var bar = recordBar(); return score > bar ? score : bar; }
  function shownBestName() { var top = topEntry(); return (top && score <= top.score) ? String(top.name || "") : ""; }
  function memberName() {
    try { var u = typeof currentUser === "function" ? currentUser() : null; if (u && u.name) return String(u.name); } catch (e) {}
    return "";
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function signedIn() { try { return typeof currentSession !== "undefined" && !!currentSession && !!memberName(); } catch (e) { return false; } }
  // guest runs that made a Top 10 wait here (this tab only, per game) so they can be saved right after signing in
  function keepPending(s, g) { try { sessionStorage.setItem((g || G).pendingKey, JSON.stringify({ score: s, at: Date.now() })); } catch (e) {} }
  function clearPending(g) { try { sessionStorage.removeItem((g || G).pendingKey); } catch (e) {} }
  function takePending(g) {
    var p = null; try { p = JSON.parse(sessionStorage.getItem(g.pendingKey) || "null"); } catch (e) {}
    if (!p || !(p.score > 0) || Date.now() - (p.at || 0) > 30 * 60 * 1000) { clearPending(g); return 0; }
    clearPending(g);                    // offered once
    return p.score | 0;
  }
  function showForm() {
    if (!form) return;
    errEl.textContent = ""; saveBtn.disabled = false; skipBtn.disabled = false;
    if (signedIn()) {
      formMode = "member";
      nameEl.innerHTML = "Top 10 score! Saving as <b>" + esc(memberName().replace(/\s+/g, " ").trim().slice(0, 16)) + "</b>";
      saveBtn.textContent = "Save";
    } else {
      formMode = "guest"; keepPending(score);
      nameEl.textContent = "Sign in or create a profile to get on the Top 10";
      saveBtn.textContent = "Sign in / Join";
    }
    form.classList.add("on");
  }
  function hideForm() { pending = false; if (form) form.classList.remove("on"); }
  function openSignIn() {
    // the site's own "Become a member" pop-up (magic link; new members add a name + handle there)
    if (typeof openAuth !== "function") { errEl.textContent = "Use Become a member in the menu."; return; }
    keepPending(score); close(); try { openAuth(); } catch (e) {}
  }
  function submitScore() {
    if (formMode === "guest" || !signedIn()) { openSignIn(); return; }
    if (!hasSb() || submitted) return;
    saveBtn.disabled = true; skipBtn.disabled = true; errEl.textContent = "Saving...";
    var sc = score, id = runId, gid = G.id;
    Promise.resolve().then(function () { return sb.rpc("submit_game_score", { p_score: sc, p_game: gid }); }).then(function (r) {
      if (id !== runId) return;
      if (r && r.error) throw r.error;
      var row = r && r.data; submitted = true; clearPending();
      lastId = row && row.id != null ? row.id : null;
      hideForm();
      return fetchBoard();
    }).catch(function (e) {
      if (id !== runId) return;
      var m = String((e && e.message) || "");
      if (/sign_in_required/.test(m)) { formMode = "guest"; showFormGuestOnly(); return; }
      errEl.textContent = /profile_required/.test(m) ? "Finish your member profile first (Become a member)." : /name_not_allowed/.test(m) ? "Your profile name can't go on the board." : /rate_limited/.test(m) ? "Too many tries. Wait a minute." : "Couldn't save the score. Skip or try again.";
      saveBtn.disabled = false; skipBtn.disabled = false;
    });
  }
  function showFormGuestOnly() {
    keepPending(score);
    nameEl.textContent = "Sign in or create a profile to get on the Top 10";
    saveBtn.textContent = "Sign in / Join"; saveBtn.disabled = false; skipBtn.disabled = false; errEl.textContent = "";
  }

  // ---- shared run flow
  function reset() {
    mode = "ready"; score = 0; t = 0; shake = 0; flash = 0; runId++; submitted = false; lastId = null; recordRun = false; hideForm();
    G.reset();
  }
  function begin() { mode = "play"; if (G.begin) G.begin(); }
  function press() {                    // tap / click / Space: start, restart, or the game's own action (flap)
    if (!open || view !== "game") return;
    if (mode === "over") { if (t > 0.35 && !pending) { reset(); begin(); if (G.press) G.press(); } return; }
    if (mode === "ready") begin();
    if (G.press) G.press();
  }
  function banner(txt, col) { flash = 1.5; flashTxt = txt; flashCol = col || "#8ec8ff"; }
  function die(why) {
    if (mode !== "play") return;
    mode = "over"; t = 0; shake = 1;
    if (G.crash) G.crash(why);
    recordRun = score > recordBar();
    bumpBest();
    var id = runId, s = score; submitted = false; pending = false;
    fetchBoard().then(function () {
      if (id !== runId || !open || mode !== "over" || submitted) return;
      if (qualifies(s)) { pending = true; showForm(); }
    });
  }

  function msg(a, b) {            // the message card sits near the top so the Top 10 fits underneath
    ctx.fillStyle = "rgba(20,22,26,.72)"; ctx.fillRect(30, 114, W - 60, 62);
    ctx.textAlign = "center"; ctx.fillStyle = "#eef0f2"; ctx.font = "700 18px " + MONO;
    ctx.fillText(a, W / 2, 140);
    ctx.fillStyle = "#a8aeb5"; ctx.font = "13px " + MONO;
    ctx.fillText(b, W / 2, 162);
  }
  function drawFlash() {          // brief banner ("Level N", "1 km · Ingleside") when a level / milestone starts
    var k = flash / 1.5, a = Math.min(1, k * 3, (1 - k) * 8 + 0.15), sc = 1 + (1 - Math.min(1, (1 - k) * 6)) * 0.35;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, a));
    ctx.translate(W / 2, 170); ctx.scale(sc, sc);
    ctx.textAlign = "center"; ctx.font = "700 34px " + MONO;
    if (ctx.measureText(flashTxt).width > W - 40) ctx.font = "700 22px " + MONO;
    ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 8;
    ctx.fillStyle = flashCol; ctx.fillText(flashTxt, 0, 0);
    ctx.restore();
  }
  function clip(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + "\u2026" : s; }
  function drawBoard() {          // Top 10 card; hidden entirely if the board could not be fetched
    if (board === null) return;
    var x = 30, y0 = (form && form.classList.contains("on")) ? 296 : (G.boardY || 296), w = W - 60, h = board.length ? 52 + board.length * 18.4 : 74;
    ctx.fillStyle = "rgba(20,22,26,.92)"; ctx.fillRect(x, y0, w, h);
    ctx.textAlign = "center"; ctx.fillStyle = "#8ec8ff"; ctx.font = "700 13px " + MONO;
    ctx.fillText("TOP 10", W / 2, y0 + 20);
    if (!board.length) {
      ctx.fillStyle = "#a8aeb5"; ctx.font = "13px " + MONO;
      ctx.fillText("No scores yet. Be the first!", W / 2, y0 + 48);
      return;
    }
    ctx.font = "13px " + MONO;
    for (var i = 0; i < board.length; i++) {
      var r = board[i], ry = y0 + 44 + i * 18.4, mine = lastId !== null && r.id === lastId;
      if (mine) { ctx.fillStyle = "rgba(78,163,255,.30)"; ctx.fillRect(x + 6, ry - 13, w - 12, 17); }
      ctx.fillStyle = mine ? "#ffffff" : "#c3c8ce";
      ctx.font = (mine ? "700 " : "") + "13px " + MONO;
      ctx.textAlign = "right"; ctx.fillText(String(i + 1), x + 32, ry);
      ctx.textAlign = "left"; ctx.fillText(clip(r.name, 16), x + 42, ry);
      ctx.textAlign = "right"; ctx.fillText(fmtScore(r.score), x + w - 14, ry);
    }
  }
  function drawBestLine() {       // "BEST 42 · Johnny" when the board has a #1; otherwise the local best, no name
    var label = "BEST " + fmtScore(shownBest()), who = shownBestName();
    ctx.textAlign = "center"; ctx.fillStyle = "#a8aeb5";
    ctx.font = "700 13px " + MONO;
    if (!who) { ctx.fillText(label, W / 2, 84); return; }
    var mid = " \u00b7 ";
    ctx.font = "12px " + MONO;
    var wName = ctx.measureText(mid + who).width;
    ctx.font = "700 13px " + MONO;
    var wLabel = ctx.measureText(label).width;
    if (wLabel + wName > W - 48) { ctx.fillText(label, W / 2, 84); return; }  // drop the name if it would be cramped
    var x = (W - (wLabel + wName)) / 2;
    ctx.textAlign = "left";
    ctx.fillText(label, x, 84);
    ctx.font = "12px " + MONO; ctx.fillStyle = "#9aa1a8";
    ctx.fillText(mid + who, x + wLabel, 84);
  }

  function draw() {
    fitCanvas();
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * 8 * shake, (Math.random() - 0.5) * 8 * shake);
    G.scene();
    ctx.textAlign = "center"; ctx.fillStyle = "#eef0f2";
    ctx.font = "700 44px " + MONO;
    ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = 6;
    ctx.fillText(fmtScore(score), W / 2, 62);
    ctx.shadowBlur = 0;
    drawBestLine();
    ctx.font = "700 13px " + MONO; ctx.fillStyle = "#7fb8f5"; ctx.fillText(G.sub(), W / 2, 101);
    if (mode === "play" && flash > 0) drawFlash();
    if (mode === "ready") { msg(G.ready[0], G.ready[1]); drawBoard(); }
    if (mode === "over") {
      msg((G.overTitle ? G.overTitle() : "Game over") + "  \u00b7  " + fmtScore(score), pending ? "You made the Top 10!" : (recordRun ? "New best! " : "") + "Tap to try again");
      drawBoard();
    }
    ctx.restore();
  }

  function frame(ts) {
    if (!open) return;
    var dt = Math.min(0.033, (ts - last) / 1000 || 0); last = ts;
    if (view === "game") {
      t += dt;
      if (flash > 0) flash = Math.max(0, flash - dt);
      if (mode === "over" && shake > 0) shake = Math.max(0, shake - dt * 3);
      G.step(dt); draw();
    }
    raf = requestAnimationFrame(frame);
  }

  function isStartKey(k) { return k === " " || k === "Spacebar"; }
  function onKey(e) {
    if (!open) return;
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    var tg = e.target, tn = tg && tg.tagName;
    if (tn === "INPUT" || tn === "TEXTAREA") return;
    if (view === "pick") {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") { e.preventDefault(); goPick(pickIdx - 1); }
      else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") { e.preventDefault(); goPick(pickIdx + 1); }
      else if ((e.key === "Enter" || isStartKey(e.key)) && tn !== "BUTTON") { e.preventDefault(); startGame(GAMES[pickIdx]); }
      return;
    }
    if (tn === "BUTTON" && tg.id !== "ng-x" && tg.id !== "ng-back") return;   // Space/Enter on Save or Skip just press the button
    if (G.key && G.key(e.key, true)) { e.preventDefault(); if (!e.repeat && mode !== "play") press(); return; }
    if (isStartKey(e.key) || (G.pressKeys && G.pressKeys.indexOf(e.key) >= 0)) {
      if ((tg && (tg.id === "ng-x" || tg.id === "ng-back")) && isStartKey(e.key)) return;
      e.preventDefault(); if (!e.repeat) press();
    }
  }
  function onKeyUp(e) { if (open && view === "game" && G.key) G.key(e.key, false); }

  function openGame(from, gameId) {
    if (open) return;
    if (!overlay) build();
    lastFocus = from || document.activeElement;
    open = true;
    overlay.classList.add("on");
    document.documentElement.style.overflow = "hidden";
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("keyup", onKeyUp, true);
    var held = 0, hg = null;
    if (signedIn()) GAMES.forEach(function (g) { if (!held) { var p = takePending(g); if (p) { held = p; hg = g; } } });
    var direct = null; GAMES.forEach(function (g) { if (g.id === gameId) direct = g; });
    if (hg) startGame(hg, held);
    else if (direct) startGame(direct);
    else { try { panel.focus({ preventScroll: true }); } catch (e) {} showPicker(); }
    last = performance.now(); raf = requestAnimationFrame(frame);
  }

  function close() {
    if (!open) return;
    if (view === "game" && pending && !submitted && score > 0) keepPending(score);
    open = false; cancelAnimationFrame(raf);
    if (G && G.up) G.up();
    overlay.classList.remove("on");
    document.documentElement.style.overflow = "";
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("keyup", onKeyUp, true);
    if (lastFocus && lastFocus.focus) try { lastFocus.focus({ preventScroll: true }); } catch (e) {}
  }

  // =====================================================================================================================
  // Bunny Skyride
  function makeBunny() {
    var GRAVITY = 1250, FLAP = -390, SPEED = 170, GAP = 168, BAR_W = 44, SPACING = 215, R = 16, BX = 96, LEVEL_EVERY = 10;
    var y = H / 2, vy = 0, bars = [], nextX = 0, ear = 0, earV = 0, spd = SPEED, barN = 0;
    // difficulty ramp: level 1 is the original game; each level after it is a bit harder, with caps (reached at level 8)
    function levelAt(s) { return Math.floor(s / LEVEL_EVERY) + 1; }
    function ramp(lv) {
      var k = lv - 1;
      return {
        speed: SPEED * Math.min(1.6, Math.pow(1.08, k)),   // about +8% per level, at most x1.6
        gap: Math.max(128, GAP - 8 * k),                   // 8px narrower per level, never under 128
        spacing: Math.max(190, SPACING - 5 * k),           // bars 5px closer per level, never under 190
        jump: Math.max(100, 150 - 8 * k)                   // how far a gap may move up or down from the last one
      };
    }
    function addBar() {
      var rp = ramp(Math.floor(barN / LEVEL_EVERY) + 1);   // bar number n is met at level floor(n/10)+1
      var prev = bars.length ? bars[bars.length - 1].c : H / 2;
      var lo = 110, hi = H - 110;
      var c = Math.max(lo, Math.min(hi, prev + (Math.random() * 2 - 1) * rp.jump));
      bars.push({ x: nextX, c: c, gap: rp.gap, passed: false });
      barN++;
      nextX += rp.spacing;
    }
    function bar(x, top, h) {          // one waveform bar: blue column with a bright cap and thin segment lines
      if (h <= 0) return;
      var g = ctx.createLinearGradient(x, 0, x + BAR_W, 0);
      g.addColorStop(0, "#2f78c4"); g.addColorStop(0.5, "#4ea3ff"); g.addColorStop(1, "#2f78c4");
      ctx.fillStyle = g; ctx.fillRect(x, top, BAR_W, h);
      ctx.fillStyle = "rgba(255,255,255,.18)";
      for (var yy = top + 10; yy < top + h; yy += 18) ctx.fillRect(x + 6, yy, BAR_W - 12, 2);
    }
  // White rabbit, side-on, facing right. Drawn around the origin (the body hitbox).
  // Ears, tail and whiskers sit outside the hitbox on purpose; the body itself stays close to R.
  function rabbit() {
    var a = ear * 0.82 + (mode === "ready" ? Math.sin(t * 3.2) * 0.07 : 0) + (mode === "over" ? 0.28 : 0);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // soft contact shadow, so the rabbit lifts off the background
    ell(0, 17.2, 11, 3.0, 0);
    ctx.fillStyle = "rgba(0,0,0,.16)";
    ctx.fill();

    // Fur is drawn twice: a slightly larger outline-colored pass, then the white fill.
    // Overlaps hide internal seams, so only the outer edge keeps a stroke.
    function earOuter(x, y, base, k, rx, ry, pad) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(base + a * k);
      ell(0, -ry + 1.2, rx + pad, ry + pad, 0.06);
      ctx.fill();
      ctx.restore();
    }
    function earInner(x, y, base, k, rx, ry, inner) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(base + a * k);
      ell(0, -ry + 1.2, rx, ry, 0.06);
      ctx.fillStyle = "#f6f3ee";
      ctx.fill();
      ell(0.2, -ry + 2.4, rx * 0.5, ry * 0.7, 0.06);
      ctx.fillStyle = inner;
      ctx.fill();
      ell(-0.35, -ry + 3.2, rx * 0.16, ry * 0.38, 0.06);
      ctx.fillStyle = "rgba(255,255,255,.32)";
      ctx.fill();
      ctx.restore();
    }
    function bodyFur(pad) {
      ell(-15.8, 3.4, 5.4 + pad, 5.2 + pad, -0.2); ctx.fill();
      ell(-17.6, 2.0, 3.4 + pad, 3.2 + pad, 0.5); ctx.fill();
      ell(-17.8, 5.0, 3.2 + pad, 2.8 + pad, -0.35); ctx.fill();
      ell(-14.2, 1.5, 2.8 + pad, 2.6 + pad, 0.25); ctx.fill();
      ell(-8.0, 10.6, 6.2 + pad, 4.3 + pad, 0.72); ctx.fill();
      ell(-4.6, 13.8, 5.1 + pad, 2.2 + pad, 0.28); ctx.fill();
      ell(-1.6, 2.6, 13.6 + pad, 10.8 + pad, -0.22); ctx.fill();
      ell(7.2, 10.4, 4.0 + pad, 3.3 + pad, 0.2); ctx.fill();
      ell(11.0, 13.0, 4.5 + pad, 2.0 + pad, 0.06); ctx.fill();
      ell(10.4, -3.1, 9.6 + pad, 9.2 + pad, -0.08); ctx.fill();
      ell(17.3, -0.7, 4.6 + pad, 3.25 + pad, 0.22); ctx.fill();
    }

    ctx.fillStyle = "rgba(52,48,45,.55)";
    earOuter(6.0, -9.8, -0.22, 0.88, 3.7, 13.8, 1.2);
    bodyFur(1.2);
    earOuter(11.5, -10.2, 0.1, 1, 4.2, 14.6, 1.2);

    earInner(6.0, -9.8, -0.22, 0.88, 3.7, 13.8, "#e59aaa");

    ctx.fillStyle = "#ffffff";
    ell(-15.8, 3.4, 5.4, 5.2, -0.2); ctx.fill();
    ell(-17.6, 2.0, 3.4, 3.2, 0.5); ctx.fill();
    ell(-17.8, 5.0, 3.2, 2.8, -0.35); ctx.fill();
    ell(-14.2, 1.5, 2.8, 2.6, 0.25); ctx.fill();
    ell(-14.6, 1.8, 1.6, 1.3, -0.3);
    ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.fill();

    ctx.fillStyle = "#efebe4";
    ell(-8.0, 10.6, 6.2, 4.3, 0.72); ctx.fill();
    ctx.fillStyle = "#f6f3ee";
    ell(-4.6, 13.8, 5.1, 2.2, 0.28); ctx.fill();

    ctx.fillStyle = "#f6f3ee";
    ell(-1.6, 2.6, 13.6, 10.8, -0.22); ctx.fill();
    ctx.fillStyle = "#fff8f2";
    ell(0.4, 5.6, 8.2, 5.8, -0.18); ctx.fill();

    ctx.fillStyle = "#efebe4";
    ell(7.2, 10.4, 4.0, 3.3, 0.2); ctx.fill();
    ctx.fillStyle = "#f6f3ee";
    ell(11.0, 13.0, 4.5, 2.0, 0.06); ctx.fill();

    ctx.fillStyle = "#f7f5f1";
    ell(10.4, -3.1, 9.6, 9.2, -0.08); ctx.fill();
    ell(17.3, -0.7, 4.6, 3.25, 0.22); ctx.fill();
    ell(12.6, 1.05, 3.0, 1.8, 0.2);
    ctx.fillStyle = "rgba(232,150,160,.32)"; ctx.fill();

    earInner(11.5, -10.2, 0.1, 1, 4.2, 14.6, "#f0a3b2");

    // sunglasses: side-on wayfarers, sitting on the eye, leaving the muzzle and pink nose clear
    ctx.save();
    ctx.strokeStyle = "#1a1c20";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(8.4, -4.55);
    ctx.quadraticCurveTo(4.0, -5.1, 2.0, -3.0);
    ctx.stroke();
    ctx.translate(13.15, -4.55);
    ctx.rotate(0.16);
    (function (hw, hh, r) {
      ctx.beginPath();
      ctx.moveTo(-hw + r, -hh);
      ctx.arcTo(hw, -hh, hw, hh, r);
      ctx.arcTo(hw, hh, -hw, hh, r);
      ctx.arcTo(-hw, hh, -hw, -hh, r);
      ctx.arcTo(-hw, -hh, hw, -hh, r);
      ctx.closePath();
    })(5.15, 3.85, 1.85);
    ctx.fillStyle = "#1a1c20";
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0.05, 0.2, 3.85, 2.55, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#2c333c";
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-1.45, -1.05, 1.55, 0.85, -0.4, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,.45)";
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(1.55, 1.0, 0.55, 0.35, 0.2, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,.18)";
    ctx.fill();
    ctx.restore();
    // front of the frame, then the pink nose just ahead of it
    ctx.strokeStyle = "#1a1c20";
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.moveTo(17.7, -3.35);
    ctx.lineTo(18.7, -2.95);
    ctx.stroke();

    ell(20.0, -1.05, 1.7, 1.25, 0.38);
    ctx.fillStyle = "#e56b80";
    ctx.fill();
    ctx.strokeStyle = "rgba(160,60,75,.4)";
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ell(19.5, -1.4, 0.55, 0.38, 0.38);
    ctx.fillStyle = "rgba(255,255,255,.55)";
    ctx.fill();

    // small cool mouth on the muzzle, below the nose
    ctx.strokeStyle = "rgba(90,70,70,.5)";
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(18.7, 1.15);
    ctx.quadraticCurveTo(17.6, 2.4, 16.2, 1.75);
    ctx.stroke();

    // short whiskers
    ctx.strokeStyle = "rgba(70,66,62,.32)";
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(18.8, 0.5); ctx.lineTo(24.3, -0.85);
    ctx.moveTo(19.1, 1.2); ctx.lineTo(24.7, 1.4);
    ctx.moveTo(18.7, 1.85); ctx.lineTo(23.9, 3.35);
    ctx.stroke();

    // forehead sheen
    ell(9.2, -7.6, 3.0, 1.45, -0.45);
    ctx.fillStyle = "rgba(255,255,255,.4)";
    ctx.fill();
  }

    function scene() {
      var bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, "#3a3f46"); bg.addColorStop(1, "#1f2226");
      ctx.fillStyle = bg; ctx.fillRect(-10, -10, W + 20, H + 20);
      // faint scrolling waveform behind everything
      ctx.strokeStyle = "rgba(78,163,255,.16)"; ctx.lineWidth = 2; ctx.beginPath();
      var off = t * 40;
      for (var x = 0; x <= W; x += 4) {
        var yy = H / 2 + Math.sin((x + off) / 22) * 28 * Math.sin((x + off) / 97) + Math.sin((x + off) / 9) * 6;
        if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();
      for (var i = 0; i < bars.length; i++) {
        var b = bars[i];
        bar(b.x, 0, b.c - b.gap / 2);
        bar(b.x, b.c + b.gap / 2, H - (b.c + b.gap / 2));
        ctx.fillStyle = "#8ec8ff";
        ctx.fillRect(b.x - 3, b.c - b.gap / 2 - 6, BAR_W + 6, 6);
        ctx.fillRect(b.x - 3, b.c + b.gap / 2, BAR_W + 6, 6);
      }
      ctx.save();
      ctx.translate(BX, y);
      ctx.rotate(Math.max(-0.45, Math.min(0.9, vy / 700)));
      rabbit();
      ctx.restore();
    }
    return {
      id: "bunny-skyride", title: "Bunny Skyride", hint: "Space / tap to flap",
      tagline: "Fly the sunglasses rabbit through the waveform bars.",
      aria: "Game: fly the white rabbit through the gaps in the bars",
      bestKey: "jsr-name-game-best", pendingKey: "jsr-name-game-pending",
      ready: ["Tap or press Space", "to fly the rabbit through the bars"],
      pressKeys: ["ArrowUp", "w", "W"],
      reset: function () { y = H / 2; vy = 0; bars = []; nextX = W + 60; ear = 0; earV = 0; spd = SPEED; barN = 0; },
      begin: function () { banner("Level " + levelAt(score)); },
      press: function () { vy = FLAP; earV -= 20; },       // kick the ears back; the spring in step() brings them up again
      crash: function () { vy = -160; },
      sub: function () { return "LEVEL " + (mode === "ready" ? 1 : levelAt(score)); },
      step: function (dt) {
        earV += -ear * 90 * dt - earV * 10 * dt;
        ear += earV * dt;
        if (ear > 0.35) { ear = 0.35; earV *= -0.25; }
        if (ear < -1.15) { ear = -1.15; earV *= -0.2; }
        if (mode === "ready") { y = H / 2 + Math.sin(t * 3.2) * 8; return; }
        if (mode === "over") { vy += GRAVITY * dt; y = Math.min(H + 40, y + vy * dt); return; }
        vy += GRAVITY * dt; y += vy * dt;
        var target = ramp(levelAt(score)).speed;
        spd += (target - spd) * Math.min(1, dt * 3);          // ease into the new speed instead of jumping
        for (var i = 0; i < bars.length; i++) bars[i].x -= spd * dt;
        nextX -= spd * dt;
        while (nextX < W + 60) addBar();
        while (bars.length && bars[0].x < -BAR_W - 10) bars.shift();
        for (i = 0; i < bars.length; i++) {
          var b = bars[i];
          if (!b.passed && b.x + BAR_W < BX - R) {
            b.passed = true; score++; bumpBest();
            if (score % LEVEL_EVERY === 0) banner("Level " + levelAt(score));
          }
          if (BX + R * 0.8 > b.x && BX - R * 0.8 < b.x + BAR_W && (y - R * 0.8 < b.c - b.gap / 2 || y + R * 0.8 > b.c + b.gap / 2)) return die("bar");
        }
        if (y - R < 0 || y + R > H) die("edge");
      },
      scene: scene,
      thumb: function () {
        var m = mode; mode = "ready";
        bars = [{ x: 190, c: 250, gap: 168 }, { x: 330, c: 300, gap: 168 }]; y = 236; vy = -120; ear = -0.4;
        scene(); mode = m; bars = []; y = H / 2; vy = 0; ear = 0;
      },
      state: function () { var n = bars.filter(function (b) { return b.x + BAR_W > BX - R; })[0]; return { level: levelAt(score), flash: flash, speed: spd, y: y, vy: vy, gapY: n ? n.c : null, gapDx: n ? n.x - BX : null }; }
    };
  }

  // =====================================================================================================================
  // Donkey Dash: Johnny's 2002 Mercury Grand Marquis ("Donkey") on the Coastal Bend road, top-down, driving up the screen.
  // The bay (boats, piers) past the seawall on the left, land (palms, beach houses) on the right: the drive south from Rockport.
  function makeDonkey() {
    var ROAD_L = 64, ROAD_R = 262, MID = (ROAD_L + ROAD_R) / 2;   // a 198px two-lane road
    var SEA = 288, TILE = 288;                                     // old right-hand bay start; ground tile height (6 dash periods)
    var SEA_L = ROAD_L - (SEA - ROAD_R);                           // where the bay on the left ends (38): mirrored about the road
    var CW = 38, CL = 80, CY = 458;                                // car size and where it sits on screen
    var HW = 15, HL = 36;                                          // hitbox half sizes (a little inside the drawn body)
    var XMIN = ROAD_L + CW / 2 - 3, XMAX = ROAD_R - CW / 2 + 3;    // wheels may just touch the edge lines
    var S0 = 250, SMAX = 620, ACC = 5.2, PX_M = 14;                // px/s at the start, top speed (reached after ~71 s), ramp, px per metre
    var KEY_STEER = 430, DRAG_GAIN = 1.3, BONUS = 25, MAXS = 99999;
    var TOWNS = ["Aransas Pass", "Ingleside", "Portland", "Corpus Christi", "Port Aransas", "Rockport"];
    var x = 0, tx = 0, vx = 0, spd = 0, dist = 0, bonus = 0, runT = 0, gOff = 0, yaw = 0, spinA = 0, spinV = 0;
    var obs = [], gulls = [], flowers = [], scen = [], pops = [], debris = [];
    var nextRow = 0, nextGull = 0, nextFlower = 0, nextLand = 0, nextSea = 0, keyL = 0, keyR = 0, drag = null, hitBy = "", mile = 0;
    var spr = null, sprK = 0;

    function clampX(v) { return Math.max(XMIN, Math.min(XMAX, v)); }
    function rnd(a, b) { return a + Math.random() * (b - a); }

    // ---- sprites (drawn once; rebuilt only if the screen's pixel density changes)
    function sprites() {
      var k = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      if (spr && sprK === k) return;
      sprK = k;
      spr = {
        ground: sprite(W, TILE, drawGround),
        overlay: sprite(W, H, drawOverlay),
        car: sprite(CW + 24, CL + 26, function (w, h) { ctx.translate(w / 2, h / 2); drawCar(); }),
        beams: sprite(130, 190, function (w, h) { ctx.translate(w / 2, h); drawBeams(); }),
        holes: [0, 1, 2].map(function (v) { return sprite(40, 34, function (w, h) { ctx.translate(w / 2, h / 2); drawHole(v); }); }),
        cone: sprite(30, 30, function (w, h) { ctx.translate(w / 2 - 1, h / 2 - 1); drawCone(); }),
        flower: sprite(36, 36, function (w, h) { ctx.translate(w / 2, h / 2); drawFlower(); }),
        palm: sprite(64, 64, function (w, h) { ctx.translate(w / 2, h / 2); drawPalm(); }),
        houses: ["#6aa6b8", "#d77a61", "#e3cf98"].map(function (c) { return sprite(52, 46, function (w, h) { ctx.translate(w / 2, h / 2); drawHouse(c); }); }),
        boat: sprite(40, 56, function (w, h) { ctx.translate(w / 2, h / 2); drawBoat(); }),
        pier: sprite(76, 20, function (w, h) { drawPier(w, h); })
      };
    }
    function seeded(n) { var s = n; return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
    function drawGround(w, h) {
      // Sides swapped (Dec 9, 2026): the bay is on the left, the way it looks driving south out of Rockport. The road itself
      // (and so all gameplay) stays where it was; only what lies beyond the road edges is swapped.
      var r = seeded(7), i;
      // the bay (left)
      var g = ctx.createLinearGradient(0, 0, SEA_L, 0);
      g.addColorStop(0, "#1b4867"); g.addColorStop(0.65, "#245a79"); g.addColorStop(1, "#2d6683");
      ctx.fillStyle = g; ctx.fillRect(0, 0, SEA_L, h);
      ctx.strokeStyle = "rgba(215,238,250,.22)"; ctx.lineWidth = 1.2;
      for (i = 0; i < 30; i++) {
        var wx = 8 + r() * (SEA_L - 18), wy = 6 + r() * (h - 12), ww = 5 + r() * 7;
        ctx.beginPath(); ctx.moveTo(wx - ww, wy); ctx.quadraticCurveTo(wx, wy - 3, wx + ww, wy); ctx.stroke();
      }
      ctx.fillStyle = "rgba(210,235,245,.25)"; ctx.fillRect(SEA_L - 3, 0, 3, h);         // foam on the wall
      // seawall: concrete blocks
      ctx.fillStyle = "#9b988f"; ctx.fillRect(SEA_L, 0, ROAD_L - 8 - SEA_L, h);
      ctx.fillStyle = "rgba(0,0,0,.18)"; for (i = 0; i < h; i += 24) ctx.fillRect(SEA_L, i, ROAD_L - 8 - SEA_L, 1);
      ctx.fillStyle = "rgba(255,255,255,.14)"; ctx.fillRect(SEA_L + 1.5, 0, 1.5, h);
      // gravel shoulders (unchanged)
      ctx.fillStyle = "#7a7164"; ctx.fillRect(ROAD_L - 8, 0, 8, h); ctx.fillRect(ROAD_R, 0, 12, h);
      // asphalt (unchanged)
      ctx.fillStyle = "#3a3e44"; ctx.fillRect(ROAD_L, 0, ROAD_R - ROAD_L, h);
      for (i = 0; i < 420; i++) { ctx.fillStyle = r() < 0.5 ? "rgba(255,255,255,.045)" : "rgba(0,0,0,.14)"; ctx.fillRect(ROAD_L + r() * (ROAD_R - ROAD_L), r() * h, 1.5, 1.5); }
      ctx.strokeStyle = "rgba(0,0,0,.22)"; ctx.lineWidth = 1;   // old tar seams
      for (i = 0; i < 3; i++) { var sx = ROAD_L + 20 + r() * 150, sy = r() * (h - 60); ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(sx + 10, sy + 25, sx - 4, sy + 52); ctx.stroke(); }
      // lines: white edges, dashed yellow centre (26 on, 22 off; 6 periods per tile so it tiles seamlessly)
      ctx.fillStyle = "#e4e2da"; ctx.fillRect(ROAD_L + 4, 0, 3, h); ctx.fillRect(ROAD_R - 7, 0, 3, h);
      ctx.fillStyle = "#e5bf45"; for (i = 0; i < h; i += 48) ctx.fillRect(MID - 1.5, i, 3, 26);
      // land (right): dusky sand with grass tufts
      var LX = ROAD_R + 12, LW = W - LX;                                  // land starts past the right shoulder
      ctx.fillStyle = "#a08a63"; ctx.fillRect(LX, 0, LW, h);
      for (i = 0; i < 70; i++) { ctx.fillStyle = r() < 0.5 ? "rgba(70,52,30,.16)" : "rgba(255,240,210,.10)"; ctx.fillRect(LX + 2 + r() * (LW - 4), r() * h, 2, 2); }
      ctx.strokeStyle = "#66764a"; ctx.lineWidth = 1.2; ctx.lineCap = "round";
      for (i = 0; i < 16; i++) {
        var gx = LX + 8 + r() * (LW - 18), gy = 6 + r() * (h - 12);
        ctx.beginPath(); for (var j = -2; j <= 2; j++) { ctx.moveTo(gx, gy); ctx.lineTo(gx + j * 2.2, gy - 5 - r() * 3); } ctx.stroke();
      }
    }
    function drawOverlay(w, h) {      // golden-hour warmth at the top, dusk at the bottom, soft vignette
      var g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "rgba(255,160,80,.16)"); g.addColorStop(0.45, "rgba(255,160,80,0)"); g.addColorStop(1, "rgba(12,16,34,.28)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      var v = ctx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.68);
      v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,.38)");
      ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);
    }
    // 2002 Grand Marquis from above, nose up: long hood, upright glass, flat roof, long trunk, full-width tail lights.
    // Champagne silver like the real Donkey. Sunflower and candle on the dash, seen through the windshield.
    function drawCar() {
      ctx.save(); ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = 7; ctx.shadowOffsetX = 3; ctx.shadowOffsetY = 5;
      rr(-19, -40, 38, 80, 6); ctx.fillStyle = "#222"; ctx.fill(); ctx.restore();
      ctx.fillStyle = "#121316";                                             // tyres
      ctx.fillRect(-21, -28, 4, 14); ctx.fillRect(17, -28, 4, 14); ctx.fillRect(-21, 15, 4, 14); ctx.fillRect(17, 15, 4, 14);
      var g = ctx.createLinearGradient(-19, 0, 19, 0);
      g.addColorStop(0, "#8c877c"); g.addColorStop(0.17, "#c8c1b2"); g.addColorStop(0.5, "#ece6d9"); g.addColorStop(0.83, "#c8c1b2"); g.addColorStop(1, "#8c877c");
      rr(-19, -40, 38, 80, 6); ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = "rgba(40,36,30,.5)"; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.fillStyle = "#d8dcdf"; rr(-18.5, -41.5, 37, 4, 2); ctx.fill();        // front bumper
      ctx.fillStyle = "#26292d"; ctx.fillRect(-9, -39.2, 18, 3.4);             // grille
      ctx.fillStyle = "rgba(220,225,228,.8)"; for (var i = -7; i <= 7; i += 3.5) ctx.fillRect(i - 0.4, -39.2, 0.8, 3.4);
      ctx.fillStyle = "#fff3cc"; rr(-17.5, -39.5, 7.5, 3.8, 1); ctx.fill(); rr(10, -39.5, 7.5, 3.8, 1); ctx.fill();   // headlights
      ctx.fillStyle = "#e5a33a"; ctx.fillRect(-18.6, -38.6, 1.4, 2.6); ctx.fillRect(17.2, -38.6, 1.4, 2.6);
      ell(0, -36.4, 1.2, 1.2); ctx.fillStyle = "#f1f3f4"; ctx.fill();            // hood ornament
      ctx.fillStyle = "rgba(255,255,255,.38)"; ctx.fillRect(-0.5, -35, 1, 21);   // hood crease
      ctx.strokeStyle = "rgba(0,0,0,.12)"; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(-11, -35); ctx.lineTo(-12, -14); ctx.moveTo(11, -35); ctx.lineTo(12, -14); ctx.stroke();
      // windshield
      ctx.beginPath(); ctx.moveTo(-15.5, -13.5); ctx.lineTo(15.5, -13.5); ctx.lineTo(13.8, -1); ctx.lineTo(-13.8, -1); ctx.closePath();
      var gl = ctx.createLinearGradient(0, -13.5, 0, -1); gl.addColorStop(0, "#64788f"); gl.addColorStop(1, "#1d252f");
      ctx.fillStyle = gl; ctx.fill();
      // on the dash: a sunflower (left) and a candle (right; its flame is drawn live)
      for (i = 0; i < 10; i++) { var a = i / 10 * Math.PI * 2; ell(-7 + Math.cos(a) * 2.4, -4 + Math.sin(a) * 2.4, 1.5, 0.8, a); ctx.fillStyle = "#f5c22e"; ctx.fill(); }
      ell(-7, -4, 1.3, 1.3); ctx.fillStyle = "#5a391b"; ctx.fill();
      ctx.fillStyle = "#3f7a3a"; ctx.fillRect(-7.4, -2, 0.8, 1.2);
      ctx.fillStyle = "#f4efe4"; rr(6.2, -4.6, 2.2, 3.4, 0.6); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-12.5, -12.5); ctx.lineTo(-6.5, -12.5); ctx.lineTo(-11, -2); ctx.lineTo(-13, -2); ctx.closePath();
      ctx.fillStyle = "rgba(255,255,255,.14)"; ctx.fill();                      // glare
      // roof
      rr(-14.5, -1, 29, 19, 3); ctx.fillStyle = "#e4ded0"; ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,.14)"; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,.35)"; ctx.fillRect(-10, 2, 20, 1.2);
      // rear window
      ctx.beginPath(); ctx.moveTo(-13.8, 18); ctx.lineTo(13.8, 18); ctx.lineTo(15.2, 25.5); ctx.lineTo(-15.2, 25.5); ctx.closePath();
      var gr = ctx.createLinearGradient(0, 18, 0, 25.5); gr.addColorStop(0, "#1d252f"); gr.addColorStop(1, "#56697f");
      ctx.fillStyle = gr; ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,.16)"; ctx.beginPath(); ctx.moveTo(-15, 27.5); ctx.lineTo(15, 27.5); ctx.stroke();   // trunk lid seam
      // full-width tail lights with the dark centre panel, then the rear bumper
      ctx.fillStyle = "#9e1f28"; rr(-18, 35.6, 36, 3.6, 1); ctx.fill();
      ctx.fillStyle = "#d9434d"; ctx.fillRect(-17, 36.2, 9, 2.2); ctx.fillRect(8, 36.2, 9, 2.2);
      ctx.fillStyle = "#4d1216"; ctx.fillRect(-6, 36, 12, 2.8);
      ctx.fillStyle = "#cfd3d6"; rr(-18.5, 39.2, 37, 2.6, 1.2); ctx.fill();
      // mirrors and chrome side trim
      ctx.fillStyle = "#b9b3a6"; rr(-23.5, -12, 4.5, 3.2, 1); ctx.fill(); rr(19, -12, 4.5, 3.2, 1); ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.6)"; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(-17.6, -30); ctx.lineTo(-17.6, 33); ctx.moveTo(17.6, -30); ctx.lineTo(17.6, 33); ctx.stroke();
      ctx.strokeStyle = "rgba(0,0,0,.3)"; ctx.lineWidth = 0.7;                  // door seams
      ctx.beginPath(); ctx.moveTo(-19, 0); ctx.lineTo(-16, 0); ctx.moveTo(19, 0); ctx.lineTo(16, 0);
      ctx.moveTo(-19, 13); ctx.lineTo(-16, 13); ctx.moveTo(19, 13); ctx.lineTo(16, 13); ctx.stroke();
    }
    function drawBeams() {            // headlight glow on the road ahead (origin = middle of the front bumper)
      var g = ctx.createLinearGradient(0, 0, 0, -190);
      g.addColorStop(0, "rgba(255,238,190,.34)"); g.addColorStop(1, "rgba(255,238,190,0)");
      ctx.fillStyle = g;
      [-12, 12].forEach(function (hx) {
        ctx.beginPath(); ctx.moveTo(hx - 3, 0); ctx.lineTo(hx + 3, 0); ctx.lineTo(hx + 34, -188); ctx.lineTo(hx - 34, -188); ctx.closePath(); ctx.fill();
      });
    }
    function drawHole(v) {
      var r = seeded(31 + v * 17), n = 11, i, pts = [];
      for (i = 0; i < n; i++) { var a = i / n * Math.PI * 2, k = 0.72 + r() * 0.34; pts.push([Math.cos(a) * 16 * k, Math.sin(a) * 12.5 * k]); }
      function path(s) { ctx.beginPath(); for (var j = 0; j < n; j++) { var p = pts[j]; if (j) ctx.lineTo(p[0] * s, p[1] * s); else ctx.moveTo(p[0] * s, p[1] * s); } ctx.closePath(); }
      path(1.12); ctx.fillStyle = "rgba(120,116,108,.55)"; ctx.fill();          // broken crumbly rim
      path(1); ctx.fillStyle = "#1a1c1f"; ctx.fill();
      ctx.save(); ctx.translate(1.2, 1.4); path(0.7); ctx.fillStyle = "#0c0d0f"; ctx.fill(); ctx.restore();
      ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.lineWidth = 0.9; ctx.beginPath();
      for (i = 0; i < 4; i++) { var b = r() * Math.PI * 2; ctx.moveTo(Math.cos(b) * 15, Math.sin(b) * 11); ctx.lineTo(Math.cos(b + 0.2) * 19, Math.sin(b + 0.2) * 15); }
      ctx.stroke();
      ell(-4, -4, 4, 1.6, -0.3); ctx.fillStyle = "rgba(120,160,190,.18)"; ctx.fill();   // a little puddle shine
    }
    function drawCone() {
      ctx.save(); ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = 3; ctx.shadowOffsetX = 2; ctx.shadowOffsetY = 3;
      rr(-9.5, -9.5, 19, 19, 3); ctx.fillStyle = "#1c1c1c"; ctx.fill(); ctx.restore();
      var g = ctx.createRadialGradient(-2, -2, 1, 0, 0, 7.5); g.addColorStop(0, "#ffae66"); g.addColorStop(1, "#f0650f");
      ell(0, 0, 7.5, 7.5); ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = "#f6f6f2"; ctx.lineWidth = 2; ell(0, 0, 4.6, 4.6); ctx.stroke();
      ell(0, 0, 2, 2); ctx.fillStyle = "#ff8a3c"; ctx.fill();
    }
    function drawFlower() {
      var g = ctx.createRadialGradient(0, 0, 2, 0, 0, 17); g.addColorStop(0, "rgba(255,214,90,.45)"); g.addColorStop(1, "rgba(255,214,90,0)");
      ctx.fillStyle = g; ctx.fillRect(-18, -18, 36, 36);
      for (var i = 0; i < 13; i++) {
        var a = i / 13 * Math.PI * 2;
        ctx.save(); ctx.rotate(a); ell(0, -7.2, 2.5, 5.2); ctx.fillStyle = i % 2 ? "#f7c52c" : "#eab21c"; ctx.fill(); ctx.restore();
      }
      ell(0, 0, 4.8, 4.8); ctx.fillStyle = "#5b3a1a"; ctx.fill();
      ctx.fillStyle = "rgba(255,220,150,.35)"; for (i = 0; i < 6; i++) { var b = i * 1.05; ctx.fillRect(Math.cos(b) * 2.4 - 0.5, Math.sin(b) * 2.4 - 0.5, 1, 1); }
    }
    function drawPalm() {
      ell(5, 6, 22, 20); ctx.fillStyle = "rgba(0,0,0,.22)"; ctx.fill();         // shade on the sand
      for (var i = 0; i < 8; i++) {
        var a = i / 8 * Math.PI * 2 + 0.2, L = 25 + (i % 3) * 2.5;
        ctx.save(); ctx.rotate(a);
        ctx.beginPath(); ctx.moveTo(0, -2.5); ctx.quadraticCurveTo(L * 0.55, -7, L, 1.5); ctx.quadraticCurveTo(L * 0.55, 3.5, 0, 2.5); ctx.closePath();
        ctx.fillStyle = i % 2 ? "#4a7a3e" : "#3b6834"; ctx.fill();
        ctx.strokeStyle = "rgba(200,230,150,.35)"; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(1, 0); ctx.quadraticCurveTo(L * 0.55, -2.4, L - 1, 1.2); ctx.stroke();
        ctx.restore();
      }
      ell(0, 0, 3.4, 3.4); ctx.fillStyle = "#6e5232"; ctx.fill();
    }
    function drawHouse(c) {           // little beach cottage, gable roof seen from above, with a deck
      ctx.fillStyle = "rgba(0,0,0,.25)"; ctx.fillRect(-19, -15, 42, 36);
      ctx.fillStyle = "#b59f78"; ctx.fillRect(-22, 10, 30, 9);                  // deck
      ctx.strokeStyle = "rgba(0,0,0,.2)"; ctx.lineWidth = 0.6; ctx.beginPath(); for (var i = -20; i < 8; i += 3) { ctx.moveTo(i, 10); ctx.lineTo(i, 19); } ctx.stroke();
      ctx.fillStyle = c; ctx.fillRect(-20, -18, 38, 15); ctx.fillStyle = "rgba(0,0,0,.18)"; ctx.fillRect(-20, -3, 38, 0.1);
      ctx.fillStyle = c; ctx.fillRect(-20, -3, 38, 15); ctx.fillStyle = "rgba(0,0,0,.16)"; ctx.fillRect(-20, -3, 38, 15);
      ctx.fillStyle = "rgba(255,255,255,.35)"; ctx.fillRect(-20, -3.6, 38, 1.2);  // ridge
      ctx.strokeStyle = "rgba(0,0,0,.25)"; ctx.lineWidth = 0.8; ctx.strokeRect(-20, -18, 38, 30);
    }
    function drawBoat() {             // a little bay shrimp boat, bow up
      ctx.fillStyle = "rgba(0,0,0,.22)"; ell(3, 4, 9, 22); ctx.fill();
      ctx.strokeStyle = "rgba(220,225,230,.6)"; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(-17, 6); ctx.moveTo(0, -2); ctx.lineTo(17, 6); ctx.stroke();   // outriggers
      ctx.beginPath(); ctx.moveTo(0, -24); ctx.quadraticCurveTo(9, -10, 8, 18); ctx.lineTo(-8, 18); ctx.quadraticCurveTo(-9, -10, 0, -24); ctx.closePath();
      ctx.fillStyle = "#eef0ee"; ctx.fill(); ctx.strokeStyle = "rgba(0,0,0,.3)"; ctx.stroke();
      ctx.fillStyle = "#2f78c4"; ctx.fillRect(-8, 15, 16, 3);
      rr(-5, -8, 10, 11, 1.5); ctx.fillStyle = "#cfd6dc"; ctx.fill();
      ctx.fillStyle = "#263240"; ctx.fillRect(-4, -7, 8, 2.5);
      ctx.fillStyle = "#7a5a3a"; ctx.fillRect(-0.6, 5, 1.2, 10);
    }
    function drawPier(w, h) {         // wooden fishing pier sticking out from the seawall
      ctx.fillStyle = "rgba(0,0,0,.25)"; ctx.fillRect(3, 6, w - 3, h - 6);
      ctx.fillStyle = "#8a6c4a"; ctx.fillRect(0, 2, w - 4, h - 8);
      ctx.strokeStyle = "rgba(0,0,0,.25)"; ctx.lineWidth = 0.7; ctx.beginPath();
      for (var i = 4; i < w - 4; i += 4) { ctx.moveTo(i, 2); ctx.lineTo(i, h - 6); } ctx.stroke();
      ctx.fillStyle = "#5c4630"; for (i = 6; i < w - 4; i += 18) { ctx.fillRect(i, 0, 3, 3); ctx.fillRect(i, h - 8, 3, 3); }
    }
    function drawGull(g) {            // top-down seagull; wings flap (span shrinks as they lift)
      var f = Math.cos(g.ph), span = 11 + 5 * Math.abs(f), dir = g.vx > 0 ? 1 : -1;
      ctx.save(); ctx.translate(g.x + 12, g.y + 22); ctx.scale(dir, 1); ctx.globalAlpha = 0.25;  // shadow on the ground
      ell(0, 0, 7, 2.6); ctx.fillStyle = "#000"; ctx.fill();
      ell(-1.5, 0, 2.6, span * 0.9); ctx.fill(); ctx.restore();
      ctx.save(); ctx.translate(g.x, g.y); ctx.scale(dir, 1);
      ctx.fillStyle = "#cdd3d8";
      ctx.beginPath(); ctx.moveTo(1, -1.5); ctx.quadraticCurveTo(-2, -span * 0.6, -5, -span); ctx.lineTo(-1, -span * 0.55); ctx.lineTo(-3, -1.5); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(1, 1.5); ctx.quadraticCurveTo(-2, span * 0.6, -5, span); ctx.lineTo(-1, span * 0.55); ctx.lineTo(-3, 1.5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#2a2d31";
      ctx.beginPath(); ctx.moveTo(-5, -span); ctx.lineTo(-2.6, -span * 0.82); ctx.lineTo(-4, -span * 0.7); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-5, span); ctx.lineTo(-2.6, span * 0.82); ctx.lineTo(-4, span * 0.7); ctx.closePath(); ctx.fill();
      ell(0, 0, 7.5, 2.8); ctx.fillStyle = "#ffffff"; ctx.fill();
      ctx.fillStyle = "#e9b33a"; ctx.fillRect(7, -0.6, 2.4, 1.2);
      ctx.fillStyle = "#222"; ctx.fillRect(5, -1.6, 1, 1); ctx.fillRect(5, 0.6, 1, 1);
      ctx.restore();
    }

    // ---- world
    function freeOk(list) {           // is there still a lane wide enough for the car through this row?
      var iv = list.map(function (o) { return [o.x - o.hit - 2, o.x + o.hit + 2]; }).sort(function (a, b) { return a[0] - b[0]; });
      var at = ROAD_L + 6, need = CW + 26;
      for (var i = 0; i < iv.length; i++) { if (iv[i][0] - at >= need) return true; at = Math.max(at, iv[i][1]); }
      return ROAD_R - 6 - at >= need;
    }
    function spawnRow() {
      var n = runT > 16 && Math.random() < Math.min(0.5, 0.12 + runT / 160) ? 2 : 1, row = [], y0 = -40;
      for (var tries = 0; tries < 14 && row.length < n; tries++) {
        var hole = Math.random() < 0.55, r = hole ? rnd(12, 17) : 9;
        var o = { k: hole ? "pothole" : "cone", x: rnd(ROAD_L + 12 + r, ROAD_R - 12 - r), y: y0 + rnd(-14, 14), r: r, hit: hole ? r * 0.72 : 8, v: (Math.random() * 3) | 0 };
        if (freeOk(row.concat([o]))) row.push(o);
      }
      if (row.length === 1 && row[0].k === "cone" && Math.random() < 0.35) {   // a short line of cones
        var c = row[0], side = c.x < MID ? 1 : -1, c2 = { k: "cone", x: c.x + side * 22, y: c.y - 16, r: 9, hit: 8, v: 0 };
        if (c2.x > ROAD_L + 20 && c2.x < ROAD_R - 20 && freeOk([c, c2])) row.push(c2);
      }
      for (var i = 0; i < row.length; i++) obs.push(row[i]);
    }
    function spawnGull() {
      var fromLeft = Math.random() < 0.5;
      gulls.push({ x: fromLeft ? -20 : W + 20, y: rnd(30, 200), vx: (fromLeft ? 1 : -1) * rnd(80, 135), ph: Math.random() * 6 });
    }
    function spawnFlower() {
      for (var tries = 0; tries < 8; tries++) {
        var fx = rnd(ROAD_L + 22, ROAD_R - 22), ok = true;
        for (var i = 0; i < obs.length; i++) if (obs[i].y < 40 && Math.abs(obs[i].x - fx) < 40) ok = false;
        if (ok) { flowers.push({ x: fx, y: -30, ph: Math.random() * 6 }); return; }
      }
    }
    function spawnScenery(sea, y) {
      var p = Math.random();
      // Bay side on the left (0..SEA_L water, seawall to the left shoulder), land on the right (past the right shoulder).
      if (!sea) scen.push(p < 0.62 ? { k: "palm", x: W - rnd(10, ROAD_L - 22), y: y, a: rnd(0, 6) } : { k: "house", x: W - rnd(18, 28), y: y, v: (Math.random() * 3) | 0 });
      else scen.push(p < 0.4 ? { k: "boat", x: rnd(14, SEA_L - 12), y: y, a: rnd(-0.5, 0.5) } : p < 0.75 ? { k: "pier", x: SEA_L + 2, y: y, flip: true } : { k: "post", x: rnd(6, SEA_L - 8), y: y });
    }
    function scroll(d) {
      gOff = (gOff + d) % TILE;
      var i;
      for (i = 0; i < obs.length; i++) obs[i].y += d;
      for (i = 0; i < flowers.length; i++) flowers[i].y += d;
      for (i = 0; i < scen.length; i++) scen[i].y += d;
      for (i = 0; i < gulls.length; i++) gulls[i].y += d * 0.35;   // gulls fly with us, so they drift down slower than the road
      for (i = 0; i < debris.length; i++) debris[i].y += d;
      obs = obs.filter(function (o) { return o.y < H + 40; });
      flowers = flowers.filter(function (f) { return f.y < H + 40 && !f.got; });
      scen = scen.filter(function (s) { return s.y < H + 60; });
      nextLand -= d; nextSea -= d;
      while (nextLand <= 0) { spawnScenery(false, -40 + nextLand); nextLand += rnd(70, 170); }
      while (nextSea <= 0) { spawnScenery(true, -40 + nextSea); nextSea += rnd(120, 260); }
    }
    function hits(cx, cy, r) {
      var dx = Math.max(Math.abs(cx - x) - HW, 0), dy = Math.max(Math.abs(cy - CY) - HL, 0);
      return dx * dx + dy * dy < r * r;
    }
    function label(m) { return (m < 1000 ? m + " m" : (m / 1000) + " km") + " \u00b7 " + TOWNS[(m / 500 - 1) % TOWNS.length]; }

    function step(dt) {
      sprites();
      var i, d;
      for (i = 0; i < gulls.length; i++) { gulls[i].ph += dt * 11; }
      for (i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; pops[i].y -= 40 * dt; if (pops[i].t > 0.9) pops.splice(i, 1); }
      for (i = debris.length - 1; i >= 0; i--) {
        var p = debris[i]; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.pow(0.12, dt); p.vy *= Math.pow(0.12, dt); p.life -= dt;
        if (p.life <= 0) debris.splice(i, 1);
      }
      if (mode === "ready") { scroll(70 * dt); x = tx; yaw = 0; return; }
      if (mode === "over") {
        spd = Math.max(0, spd - (spd * 2.2 + 90) * dt); scroll(spd * dt);
        for (i = 0; i < gulls.length; i++) gulls[i].x += gulls[i].vx * dt;
        spinA += spinV * dt; spinV *= Math.pow(0.04, dt);
        return;
      }
      runT += dt;
      spd = Math.min(SMAX, S0 + ACC * runT);
      d = spd * dt; dist += d; scroll(d);
      // steering: drag moves the car with the thumb (a bit amplified); arrow keys / A-D push it at a fixed rate
      if (keyL || keyR) tx = clampX(tx + (keyR - keyL) * KEY_STEER * dt);
      var px = x; x += (tx - x) * Math.min(1, dt * 16); x = clampX(x);
      vx = dt > 0 ? (x - px) / dt : 0; yaw += (Math.max(-0.2, Math.min(0.2, vx / 1500)) - yaw) * Math.min(1, dt * 10);
      // spawns (by road distance, so they get denser as the speed ramps up)
      nextRow -= d; if (nextRow <= 0) { spawnRow(); nextRow += Math.max(150, 300 - runT * 2.4) + rnd(0, 60); }
      nextFlower -= d; if (nextFlower <= 0 && nextRow > 80) { spawnFlower(); nextFlower += rnd(1300, 2300); }
      if (runT > 5) { nextGull -= dt; if (nextGull <= 0) { spawnGull(); nextGull = rnd(Math.max(1.4, 3.6 - runT / 40), Math.max(2.6, 5.5 - runT / 30)); } }
      for (i = 0; i < gulls.length; i++) gulls[i].x += gulls[i].vx * dt;
      gulls = gulls.filter(function (g) { return g.x > -40 && g.x < W + 40 && g.y < H + 40; });
      // pickups and hits
      for (i = 0; i < flowers.length; i++) {
        var f = flowers[i];
        if (!f.got && hits(f.x, f.y, 13)) { f.got = true; bonus += BONUS; pops.push({ x: f.x, y: f.y - 10, t: 0, txt: "+" + BONUS }); }
      }
      score = Math.min(MAXS, Math.floor(dist / PX_M) + bonus); bumpBest();
      var m = Math.floor(dist / PX_M);
      if (m >= mile + 500) { mile += 500; banner(label(mile), "#ffd36a"); }
      for (i = 0; i < obs.length; i++) if (hits(obs[i].x, obs[i].y, obs[i].hit)) return die(obs[i].k);
      for (i = 0; i < gulls.length; i++) if (hits(gulls[i].x, gulls[i].y, 9)) return die("gull");
    }

    function scene() {
      sprites();
      var i, s, o;
      for (var yy = gOff - TILE; yy < H; yy += TILE) ctx.drawImage(spr.ground, 0, yy, W, TILE);
      for (i = 0; i < scen.length; i++) {
        s = scen[i];
        if (s.k === "palm") { ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.a); ctx.drawImage(spr.palm, -32, -32, 64, 64); ctx.restore(); }
        else if (s.k === "house") ctx.drawImage(spr.houses[s.v], s.x - 26, s.y - 23, 52, 46);
        else if (s.k === "boat") { ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.a); ctx.drawImage(spr.boat, -20, -28, 40, 56); ctx.restore(); }
        else if (s.k === "pier") { ctx.save(); ctx.translate(s.x, s.y - 10); if (s.flip) ctx.scale(-1, 1); ctx.drawImage(spr.pier, 0, 0, 76, 20); ctx.restore(); }
        else { ctx.fillStyle = "rgba(0,0,0,.25)"; ctx.fillRect(s.x + 2, s.y + 2, 4, 4); ctx.fillStyle = "#6b5236"; ctx.fillRect(s.x - 2, s.y - 2, 4, 4); ctx.fillStyle = "#f2f2f0"; ctx.fillRect(s.x - 1.2, s.y - 1.2, 2.4, 2.4); }
      }
      for (i = 0; i < obs.length; i++) { o = obs[i]; if (o.k === "pothole") { var k = o.r / 16; ctx.drawImage(spr.holes[o.v], o.x - 20 * k, o.y - 17 * k, 40 * k, 34 * k); } }
      for (i = 0; i < obs.length; i++) { o = obs[i]; if (o.k === "cone") ctx.drawImage(spr.cone, o.x - 14, o.y - 14, 30, 30); }
      for (i = 0; i < flowers.length; i++) {
        var f = flowers[i]; if (f.got) continue;
        var sc = 1 + Math.sin(t * 5 + f.ph) * 0.07;
        ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(t * 0.8 + f.ph); ctx.scale(sc, sc); ctx.drawImage(spr.flower, -18, -18, 36, 36); ctx.restore();
      }
      // Donkey
      ctx.save(); ctx.translate(x, CY); ctx.rotate(yaw + spinA);
      ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = mode === "over" ? 0.25 : 0.55;
      ctx.drawImage(spr.beams, -65, -40 - 190, 130, 190);
      ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
      ctx.drawImage(spr.car, -(CW + 24) / 2, -(CL + 26) / 2, CW + 24, CL + 26);
      var fl = 0.75 + Math.sin(t * 23) * 0.12 + Math.sin(t * 37) * 0.08;     // candle flame flicker
      ell(7.3, -5.6, 2.6 * fl, 2.6 * fl); ctx.fillStyle = "rgba(255,170,60,.35)"; ctx.fill();
      ell(7.3, -5.4, 0.8, 1.3 * fl); ctx.fillStyle = "#ffd77a"; ctx.fill();
      if (mode === "play" && runT < 0.5) { ctx.fillStyle = "rgba(255,40,40," + (0.6 - runT) + ")"; ctx.fillRect(-17, 36, 34, 3); }
      ctx.restore();
      for (i = 0; i < gulls.length; i++) drawGull(gulls[i]);
      for (i = 0; i < debris.length; i++) { var p = debris[i]; ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2)); ctx.fillStyle = p.c; ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s); }
      ctx.globalAlpha = 1;
      ctx.drawImage(spr.overlay, 0, 0, W, H);
      for (i = 0; i < pops.length; i++) {
        ctx.globalAlpha = Math.max(0, 1 - pops[i].t / 0.9); ctx.textAlign = "center"; ctx.font = "700 16px " + MONO;
        ctx.fillStyle = "#ffd36a"; ctx.fillText(pops[i].txt, pops[i].x, pops[i].y);
      }
      ctx.globalAlpha = 1;
    }

    return {
      id: "donkey-dash", title: "Donkey Dash", hint: "Drag or \u2190 \u2192",
      tagline: "Drive Donkey down the Coastal Bend. Dodge potholes, gulls and cones.",
      aria: "Game: steer Donkey the Grand Marquis down the coastal road and dodge potholes, seagulls and cones",
      bestKey: "jsr-donkey-dash-best", pendingKey: "jsr-donkey-dash-pending",
      ready: ["Drag or use \u2190 \u2192 to steer", "dodge potholes, gulls & cones"],
      boardY: 182,
      fmt: function (s) { return s + " m"; },
      reset: function () {
        x = tx = MID + 50; vx = 0; yaw = 0; spinA = 0; spinV = 0; spd = S0; dist = 0; bonus = 0; runT = 0; mile = 0; hitBy = "";
        obs = []; gulls = []; flowers = []; pops = []; debris = [];
        nextRow = 260; nextFlower = 900; nextGull = 2; drag = null;
        if (!scen.length) { nextLand = 0; nextSea = 0; for (var yy = H + 40; yy > -40; yy -= 1) { if (Math.random() < 0.009) spawnScenery(false, yy); if (Math.random() < 0.005) spawnScenery(true, yy); } nextLand = 60; nextSea = 120; }
      },
      begin: function () { banner("Rockport, TX", "#ffd36a"); },
      crash: function (why) {
        hitBy = why; spinV = (Math.random() < 0.5 ? -1 : 1) * rnd(2.2, 3.4);
        var cols = why === "gull" ? ["#ffffff", "#cdd3d8"] : why === "cone" ? ["#f0650f", "#f6f6f2"] : ["#d8dcdf", "#6b6f75"];
        for (var i = 0; i < 14; i++) debris.push({ x: x + rnd(-12, 12), y: CY - 36 + rnd(-4, 4), vx: rnd(-150, 150), vy: rnd(-220, -40), life: rnd(0.4, 0.9), s: rnd(2, 4), c: cols[i % 2] });
      },
      overTitle: function () { return hitBy === "pothole" ? "Pothole!" : hitBy === "cone" ? "Cone!" : hitBy === "gull" ? "Seagull!" : "Wrecked"; },
      sub: function () { return mode === "ready" ? "ROCKPORT, TX" : mode === "over" ? "0 MPH" : Math.round(spd / PX_M * 2.237) + " MPH"; },
      key: function (k, down) {
        var v = down ? 1 : 0;
        if (k === "ArrowLeft" || k === "a" || k === "A") { keyL = v; return true; }
        if (k === "ArrowRight" || k === "d" || k === "D") { keyR = v; return true; }
        return false;
      },
      down: function (px) { drag = { px: px, x0: tx }; },
      move: function (px) { if (drag && mode === "play") tx = clampX(drag.x0 + (px - drag.px) * DRAG_GAIN); },
      up: function () { drag = null; keyL = keyR = 0; },
      step: step,
      scene: scene,
      thumb: function () {
        var m = mode; mode = "ready"; this.reset();
        obs = [{ k: "pothole", x: 112, y: 262, r: 15, hit: 11, v: 1 }, { k: "cone", x: 206, y: 150, r: 9, hit: 8, v: 0 }, { k: "cone", x: 228, y: 134, r: 9, hit: 8, v: 0 }];
        flowers = [{ x: 200, y: 330, ph: 0 }]; gulls = [{ x: 140, y: 96, vx: 100, ph: 0.6 }];
        scene(); mode = m; this.reset();
      },
      state: function () {
        return { x: x, carY: CY, speed: spd, mph: Math.round(spd / PX_M * 2.237), dist: dist, metres: Math.floor(dist / PX_M), bonus: bonus, runT: runT, hitBy: hitBy,
          obstacles: obs.map(function (o) { return { k: o.k, x: o.x, y: o.y, hit: o.hit }; }), gulls: gulls.map(function (g) { return { x: g.x, y: g.y }; }), flowers: flowers.filter(function (f) { return !f.got; }).map(function (f) { return { x: f.x, y: f.y }; }), road: [ROAD_L, ROAD_R], xRange: [XMIN, XMAX] };
      }
    };
  }

  GAMES.push(makeBunny(), makeDonkey());

  window.JSRNameGame = {
    open: openGame, close: close,
    games: function () { return GAMES.map(function (g) { return g.id; }); },
    pick: function (i) { if (open && view === "pick") goPick(i); },
    play: function (id) { GAMES.forEach(function (g) { if (g.id === id && open) startGame(g); }); },
    back: function () { if (open && view === "game") showPicker(); },
    state: function () {
      var s = { view: view, game: G ? G.id : null, pickIdx: pickIdx, mode: mode, score: score, best: best, shownBest: shownBest(), bestName: shownBestName(), recordRun: recordRun, boardRows: board === null ? null : board.length, board: board, form: !!(form && form.classList.contains("on")), formMode: formMode, formText: nameEl ? nameEl.textContent : "", open: open };
      if (G && view === "game" && G.state) { var e = G.state(); for (var k in e) s[k] = e[k]; }
      return s;
    }
  };
})();
