/* Bunny Skyride: a tiny Flappy-style game that opens from the name tile (and the Home heading on phones).
   Fly a drawn white sunglasses rabbit through gaps in the waveform bars. Tap / click / Space / Up to flap, Esc or x to close.
   Vanilla JS + canvas, no libraries, loaded on first use (see "Name tile game" in index.html).
   Every 10 points is a new level (faster, narrower gaps, tighter spacing; see levelAt/ramp below).
   Your own best stays in this browser's localStorage ("jsr-name-game-best"). The BEST line at the top shows the #1
   Top 10 score (and the holder's name when it fits); if the board is empty or can't be reached it falls back to your own best.
   The public Top 10 lives in Supabase (table game_scores, written only through the submit_game_score RPC).
   Anyone can play; only signed-in members can save to the Top 10, and the server always uses their member profile name.
   A guest who makes the Top 10 is offered the site's sign-in / join pop-up; their run is kept in sessionStorage
   ("jsr-name-game-pending", 30 min) so reopening the game in that tab after signing in offers to save it. */
(function () {
  "use strict";
  if (window.JSRNameGame) return;

  var W = 360, H = 540;                 // logical canvas size; CSS scales it to fit
  var GRAVITY = 1250, FLAP = -390, SPEED = 170, GAP = 168, BAR_W = 44, SPACING = 215, R = 16, BX = 96;
  var BEST_KEY = "jsr-name-game-best", PENDING_KEY = "jsr-name-game-pending";
  var LEVEL_EVERY = 10;                 // points per level

  var overlay, canvas, ctx, lastFocus, raf = 0, last = 0, open = false, bufDpr = 0;
  var mode = "ready", score = 0, best = 0, y = H / 2, vy = 0, bars = [], nextX = 0, t = 0, shake = 0;
  var ear = 0, earV = 0;                // spring for the ear-flap animation (does not affect the hitbox)
  var spd = SPEED, flash = 0, flashLv = 1, barN = 0;   // current scroll speed, "Level N" flash timer, bars made this run
  var board = null, boardReq = 0, runId = 0, pending = false, submitted = false, lastId = null, recordRun = false;
  var form, nameEl, saveBtn, skipBtn, errEl, formMode = "member";

  // ---- difficulty ramp: level 1 is the original game; each level after it is a bit harder, with caps (reached at level 8)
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

  function loadBest() { try { return parseInt(localStorage.getItem(BEST_KEY), 10) || 0; } catch (e) { return 0; } }
  function saveBest(v) { try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) {} }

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
      "#ng-bar{display:flex;align-items:center;justify-content:space-between;margin:0 2px 8px;color:#eef0f2;font:700 13px ui-monospace,Menlo,Consolas,monospace;letter-spacing:.08em;text-transform:uppercase}" +
      "#ng-bar span{color:#a8aeb5;font-weight:400;margin-left:8px;letter-spacing:.04em;text-transform:none}" +
      "#ng-x{background:#3a3f46;border:1px solid #4a5058;color:#eef0f2;width:34px;height:34px;border-radius:8px;font-size:20px;line-height:1;cursor:pointer}" +
      "#ng-x:hover{background:#4a5058}#ng-x:focus-visible{outline:2px solid #4ea3ff;outline-offset:2px}" +
      "#ng-stage{position:relative}" +
      "#ng-canvas{display:block;width:100%;aspect-ratio:2/3;border-radius:10px;touch-action:none;user-select:none;-webkit-user-select:none;cursor:pointer}" +
      "#ng-form{display:none;position:absolute;left:8.3%;right:8.3%;top:33.6%;flex-wrap:wrap;gap:6px;align-items:center;justify-content:center}" +
      "#ng-form.on{display:flex}" +
      "#ng-name{flex:1 1 100%;box-sizing:border-box;padding:7px 10px;border-radius:8px;border:1px solid #4a5058;background:rgba(21,24,27,.92);color:#eef0f2;font:13px/1.35 ui-monospace,Menlo,Consolas,monospace;text-align:center;overflow-wrap:anywhere}" +
      "#ng-name b{color:#fff}" +
      "#ng-form button{height:36px;padding:0 12px;border-radius:8px;border:1px solid #4a5058;background:#3a3f46;color:#eef0f2;font:700 13px ui-monospace,Menlo,Consolas,monospace;cursor:pointer}" +
      "#ng-form button#ng-save{background:#2f78c4;border-color:#4ea3ff}" +
      "#ng-form button:disabled{opacity:.55;cursor:default}" +
      "#ng-form button:focus-visible{outline:2px solid #4ea3ff;outline-offset:2px}" +
      "#ng-err{flex:1 1 100%;min-height:15px;color:#ffb4a8;font:12px ui-monospace,Menlo,Consolas,monospace}";
    document.head.appendChild(css);

    overlay = document.createElement("div");
    overlay.id = "ng-overlay";
    overlay.innerHTML =
      '<div id="ng-panel" role="dialog" aria-modal="true" aria-label="Bunny Skyride, a small game" tabindex="-1">' +
      '<div id="ng-bar"><div>Bunny Skyride<span>Space / tap to flap</span></div><button id="ng-x" type="button" aria-label="Close game">\u00d7</button></div>' +
      '<div id="ng-stage"><canvas id="ng-canvas" aria-label="Game: fly the white rabbit through the gaps in the bars"></canvas>' +
      '<form id="ng-form" autocomplete="off"><div id="ng-name" role="status"></div>' +
      '<button id="ng-save" type="submit">Save</button><button id="ng-skip" type="button">Skip</button><div id="ng-err" role="status" aria-live="polite"></div></form></div></div>';
    document.body.appendChild(overlay);

    canvas = overlay.querySelector("#ng-canvas");
    fitCanvas();

    overlay.querySelector("#ng-x").addEventListener("click", close);
    canvas.addEventListener("pointerdown", function (e) { e.preventDefault(); flap(); });
    // the name form is a sibling of the canvas, so taps on it never reach the canvas handler (never count as flaps)
    form = overlay.querySelector("#ng-form"); nameEl = overlay.querySelector("#ng-name");
    saveBtn = overlay.querySelector("#ng-save"); skipBtn = overlay.querySelector("#ng-skip"); errEl = overlay.querySelector("#ng-err");
    form.addEventListener("submit", function (e) { e.preventDefault(); submitScore(); });
    skipBtn.addEventListener("click", function () { submitted = true; clearPending(); hideForm(); });
  }

  // ---- leaderboard (Supabase table game_scores; reads are limited to the top 10 by RLS, writes only via the RPC)
  function hasSb() { try { return typeof sb !== "undefined" && sb && typeof sb.from === "function"; } catch (e) { return false; } }
  function fetchBoard() {
    var req = ++boardReq;
    if (!hasSb()) { board = null; return Promise.resolve(); }
    return Promise.resolve().then(function () {
      return sb.from("game_scores").select("id,name,score").order("score", { ascending: false }).order("created_at", { ascending: true }).order("id", { ascending: true }).limit(10);
    }).then(function (r) {
      if (req !== boardReq) return;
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
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function signedIn() { try { return typeof currentSession !== "undefined" && !!currentSession && !!memberName(); } catch (e) { return false; } }
  // guest runs that made the Top 10 wait here (this tab only) so they can be saved right after signing in
  function keepPending(s) { try { sessionStorage.setItem(PENDING_KEY, JSON.stringify({ score: s, at: Date.now() })); } catch (e) {} }
  function clearPending() { try { sessionStorage.removeItem(PENDING_KEY); } catch (e) {} }
  function takePending() {
    var p = null; try { p = JSON.parse(sessionStorage.getItem(PENDING_KEY) || "null"); } catch (e) {}
    if (!p || !(p.score > 0) || Date.now() - (p.at || 0) > 30 * 60 * 1000) { clearPending(); return 0; }
    clearPending();                     // offered once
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
    var sc = score, id = runId;
    Promise.resolve().then(function () { return sb.rpc("submit_game_score", { p_score: sc }); }).then(function (r) {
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

  function reset() {
    mode = "ready"; score = 0; y = H / 2; vy = 0; bars = []; nextX = W + 60; t = 0; shake = 0;
    ear = 0; earV = 0; spd = SPEED; flash = 0; barN = 0; runId++; submitted = false; lastId = null; recordRun = false; hideForm();
  }

  function flap() {
    if (!open) return;
    if (mode === "over") { if (t > 0.35 && !pending) { reset(); mode = "play"; vy = FLAP; earV -= 20; startFlash(); } return; }
    if (mode === "ready") { mode = "play"; startFlash(); }
    vy = FLAP;
    earV -= 20;                       // kick the ears back; the spring in step() brings them up again
  }

  function startFlash() { flash = 1.5; flashLv = levelAt(score); }

  function addBar() {
    var rp = ramp(Math.floor(barN / LEVEL_EVERY) + 1);   // bar number n is met at level floor(n/10)+1
    var prev = bars.length ? bars[bars.length - 1].c : H / 2;
    var lo = 110, hi = H - 110;
    var c = Math.max(lo, Math.min(hi, prev + (Math.random() * 2 - 1) * rp.jump));
    bars.push({ x: nextX, c: c, gap: rp.gap, passed: false });
    barN++;
    nextX += rp.spacing;
  }

  function step(dt) {
    t += dt;
    if (flash > 0) flash = Math.max(0, flash - dt);
    earV += -ear * 90 * dt - earV * 10 * dt;
    ear += earV * dt;
    if (ear > 0.35) { ear = 0.35; earV *= -0.25; }
    if (ear < -1.15) { ear = -1.15; earV *= -0.2; }
    if (mode === "ready") { y = H / 2 + Math.sin(t * 3.2) * 8; return; }
    if (mode === "over") { if (shake > 0) shake = Math.max(0, shake - dt * 3); vy += GRAVITY * dt; y = Math.min(H + 40, y + vy * dt); return; }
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
        b.passed = true; score++; if (score > best) { best = score; saveBest(best); }
        if (score % LEVEL_EVERY === 0) { flash = 1.5; flashLv = levelAt(score); }
      }
      if (BX + R * 0.8 > b.x && BX - R * 0.8 < b.x + BAR_W && (y - R * 0.8 < b.c - b.gap / 2 || y + R * 0.8 > b.c + b.gap / 2)) return die();
    }
    if (y - R < 0 || y + R > H) die();
  }

  function die() {
    mode = "over"; t = 0; shake = 1; vy = -160;
    recordRun = score > recordBar();
    if (score > best) { best = score; saveBest(best); }
    var id = runId, s = score; submitted = false; pending = false;
    fetchBoard().then(function () {
      if (id !== runId || !open || mode !== "over" || submitted) return;
      if (qualifies(s)) { pending = true; showForm(); }
    });
  }

  function bar(x, top, h) {          // one waveform bar: blue column with a bright cap and thin segment lines
    if (h <= 0) return;
    var g = ctx.createLinearGradient(x, 0, x + BAR_W, 0);
    g.addColorStop(0, "#2f78c4"); g.addColorStop(0.5, "#4ea3ff"); g.addColorStop(1, "#2f78c4");
    ctx.fillStyle = g; ctx.fillRect(x, top, BAR_W, h);
    ctx.fillStyle = "rgba(255,255,255,.18)";
    for (var yy = top + 10; yy < top + h; yy += 18) ctx.fillRect(x + 6, yy, BAR_W - 12, 2);
  }

  function ell(x, y, rx, ry, rot) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2);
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

  function draw() {
    fitCanvas();
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * 8 * shake, (Math.random() - 0.5) * 8 * shake);
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#3a3f46"); bg.addColorStop(1, "#1f2226");
    ctx.fillStyle = bg; ctx.fillRect(-10, -10, W + 20, H + 20);
    // faint scrolling waveform behind everything
    ctx.strokeStyle = "rgba(78,163,255,.16)"; ctx.lineWidth = 2; ctx.beginPath();
    var off = mode === "ready" ? t * 40 : t * 40 + score * 0;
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
    // score
    ctx.textAlign = "center"; ctx.fillStyle = "#eef0f2";
    ctx.font = "700 44px ui-monospace, Menlo, Consolas, monospace";
    ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = 6;
    ctx.fillText(String(score), W / 2, 62);
    ctx.shadowBlur = 0;
    drawBestLine();
    ctx.fillStyle = "#7fb8f5"; ctx.fillText("LEVEL " + (mode === "ready" ? 1 : levelAt(score)), W / 2, 101);
    if (mode === "play" && flash > 0) levelFlash();
    if (mode === "ready") { msg("Tap or press Space", "to fly the rabbit through the bars"); drawBoard(); }
    if (mode === "over") {
      msg("Game over  \u00b7  " + score, pending ? "You made the Top 10!" : (recordRun ? "New best! " : "") + "Tap to try again");
      drawBoard();
    }
    ctx.restore();
  }

  function drawBestLine() {       // "BEST 42 · Johnny" when the board has a #1; otherwise the local best, no name
    var label = "BEST " + shownBest(), who = shownBestName();
    ctx.textAlign = "center"; ctx.fillStyle = "#a8aeb5";
    ctx.font = "700 13px ui-monospace, Menlo, Consolas, monospace";
    if (!who) { ctx.fillText(label, W / 2, 84); return; }
    var mid = " \u00b7 ";
    ctx.font = "12px ui-monospace, Menlo, Consolas, monospace";
    var wName = ctx.measureText(mid + who).width;
    ctx.font = "700 13px ui-monospace, Menlo, Consolas, monospace";
    var wLabel = ctx.measureText(label).width;
    if (wLabel + wName > W - 48) { ctx.fillText(label, W / 2, 84); return; }  // drop the name if it would be cramped
    var x = (W - (wLabel + wName)) / 2;
    ctx.textAlign = "left";
    ctx.fillText(label, x, 84);
    ctx.font = "12px ui-monospace, Menlo, Consolas, monospace"; ctx.fillStyle = "#9aa1a8";
    ctx.fillText(mid + who, x + wLabel, 84);
  }

  function msg(a, b) {            // the message card sits near the top so the Top 10 fits underneath
    ctx.fillStyle = "rgba(20,22,26,.72)"; ctx.fillRect(30, 114, W - 60, 62);
    ctx.textAlign = "center"; ctx.fillStyle = "#eef0f2"; ctx.font = "700 18px ui-monospace, Menlo, Consolas, monospace";
    ctx.fillText(a, W / 2, 140);
    ctx.fillStyle = "#a8aeb5"; ctx.font = "13px ui-monospace, Menlo, Consolas, monospace";
    ctx.fillText(b, W / 2, 162);
  }

  function levelFlash() {         // brief "Level N" banner when a level starts
    var k = flash / 1.5, a = Math.min(1, k * 3, (1 - k) * 8 + 0.15), sc = 1 + (1 - Math.min(1, (1 - k) * 6)) * 0.35;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, a));
    ctx.translate(W / 2, 170); ctx.scale(sc, sc);
    ctx.textAlign = "center"; ctx.font = "700 34px ui-monospace, Menlo, Consolas, monospace";
    ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 8;
    ctx.fillStyle = "#8ec8ff"; ctx.fillText("Level " + flashLv, 0, 0);
    ctx.restore();
  }

  function clip(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + "\u2026" : s; }
  function drawBoard() {          // Top 10 card; hidden entirely if the board could not be fetched
    if (board === null) return;
    var x = 30, y0 = 296, w = W - 60, h = board.length ? 52 + board.length * 18.4 : 74;
    ctx.fillStyle = "rgba(20,22,26,.92)"; ctx.fillRect(x, y0, w, h);
    ctx.textAlign = "center"; ctx.fillStyle = "#8ec8ff"; ctx.font = "700 13px ui-monospace, Menlo, Consolas, monospace";
    ctx.fillText("TOP 10", W / 2, y0 + 20);
    if (!board.length) {
      ctx.fillStyle = "#a8aeb5"; ctx.font = "13px ui-monospace, Menlo, Consolas, monospace";
      ctx.fillText("No scores yet. Be the first!", W / 2, y0 + 48);
      return;
    }
    ctx.font = "13px ui-monospace, Menlo, Consolas, monospace";
    for (var i = 0; i < board.length; i++) {
      var r = board[i], ry = y0 + 44 + i * 18.4, mine = lastId !== null && r.id === lastId;
      if (mine) { ctx.fillStyle = "rgba(78,163,255,.30)"; ctx.fillRect(x + 6, ry - 13, w - 12, 17); }
      ctx.fillStyle = mine ? "#ffffff" : "#c3c8ce";
      ctx.font = (mine ? "700 " : "") + "13px ui-monospace, Menlo, Consolas, monospace";
      ctx.textAlign = "right"; ctx.fillText(String(i + 1), x + 32, ry);
      ctx.textAlign = "left"; ctx.fillText(clip(r.name, 16), x + 42, ry);
      ctx.textAlign = "right"; ctx.fillText(String(r.score), x + w - 14, ry);
    }
  }

  function frame(ts) {
    if (!open) return;
    var dt = Math.min(0.033, (ts - last) / 1000 || 0); last = ts;
    step(dt); draw();
    raf = requestAnimationFrame(frame);
  }

  function onKey(e) {
    if (!open) return;
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    if (e.key === " " || e.key === "Spacebar" || e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
      var tg = e.target, tn = tg && tg.tagName;
      if (tn === "INPUT" || tn === "TEXTAREA") return;
      if (tg && tg.id === "ng-x") { if (e.key !== "ArrowUp") return; }
      else if (tn === "BUTTON") return;                                    // Space/Enter on Submit or Skip just press the button
      e.preventDefault(); if (!e.repeat) flap();
    }
  }

  function openGame(from) {
    if (open) return;
    if (!overlay) build();
    lastFocus = from || document.activeElement;
    best = loadBest();
    var held = signedIn() ? takePending() : 0;   // a guest's kept run is offered once, to a signed-in member
    reset(); open = true;
    if (held) {                         // a guest run that made the Top 10, now signed in: offer to save it
      mode = "over"; score = held; t = 1; var id = runId;
      fetchBoard().then(function () {
        if (id !== runId || !open || mode !== "over" || submitted) return;
        if (qualifies(held)) { pending = true; showForm(); } else clearPending();
      });
    } else fetchBoard();                // Top 10 for the ready screen; failure just leaves it hidden
    overlay.classList.add("on");
    document.documentElement.style.overflow = "hidden";
    document.addEventListener("keydown", onKey, true);
    overlay.querySelector("#ng-panel").focus({ preventScroll: true });
    last = performance.now(); raf = requestAnimationFrame(frame);
  }

  function close() {
    if (!open) return;
    if (pending && !submitted && score > 0) keepPending(score);
    open = false; cancelAnimationFrame(raf);
    overlay.classList.remove("on");
    document.documentElement.style.overflow = "";
    document.removeEventListener("keydown", onKey, true);
    if (lastFocus && lastFocus.focus) try { lastFocus.focus({ preventScroll: true }); } catch (e) {}
  }

  window.JSRNameGame = {
    open: openGame, close: close,
    state: function () { var n = bars.filter(function (b) { return b.x + BAR_W > BX - R; })[0]; return { mode: mode, score: score, best: best, shownBest: shownBest(), bestName: shownBestName(), recordRun: recordRun, level: levelAt(score), flash: flash, speed: spd, boardRows: board === null ? null : board.length, form: !!(form && form.classList.contains("on")), formMode: formMode, formText: nameEl ? nameEl.textContent : "", y: y, vy: vy, gapY: n ? n.c : null, gapDx: n ? n.x - BX : null, open: open }; }
  };
})();
