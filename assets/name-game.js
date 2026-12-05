/* Bunny Skyride: a tiny Flappy-style game that opens from the name tile (and the Home heading on phones).
   Fly the sunglasses bunny through gaps in the waveform bars. Tap / click / Space / Up to flap, Esc or x to close.
   Vanilla JS + canvas, no libraries, loaded on first use (see "Name tile game" in index.html).
   Only the best score is kept, in this browser's localStorage ("jsr-name-game-best"). Nothing is sent anywhere. */
(function () {
  "use strict";
  if (window.JSRNameGame) return;

  var W = 360, H = 540;                 // logical canvas size; CSS scales it to fit
  var GRAVITY = 1250, FLAP = -390, SPEED = 170, GAP = 168, BAR_W = 44, SPACING = 215, R = 16, BX = 96;
  var BEST_KEY = "jsr-name-game-best";

  var overlay, canvas, ctx, avatar, lastFocus, raf = 0, last = 0, open = false;
  var mode = "ready", score = 0, best = 0, y = H / 2, vy = 0, bars = [], nextX = 0, t = 0, shake = 0;

  function loadBest() { try { return parseInt(localStorage.getItem(BEST_KEY), 10) || 0; } catch (e) { return 0; } }
  function saveBest(v) { try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) {} }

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
      "#ng-canvas{display:block;width:100%;aspect-ratio:2/3;border-radius:10px;touch-action:none;user-select:none;-webkit-user-select:none;cursor:pointer}";
    document.head.appendChild(css);

    overlay = document.createElement("div");
    overlay.id = "ng-overlay";
    overlay.innerHTML =
      '<div id="ng-panel" role="dialog" aria-modal="true" aria-label="Bunny Skyride, a small game" tabindex="-1">' +
      '<div id="ng-bar"><div>Bunny Skyride<span>Space / tap to flap</span></div><button id="ng-x" type="button" aria-label="Close game">\u00d7</button></div>' +
      '<canvas id="ng-canvas" aria-label="Game: fly the bunny through the gaps in the bars"></canvas></div>';
    document.body.appendChild(overlay);

    canvas = overlay.querySelector("#ng-canvas");
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    overlay.querySelector("#ng-x").addEventListener("click", close);
    canvas.addEventListener("pointerdown", function (e) { e.preventDefault(); flap(); });
    // the bunny: the same avatar the name tile shows
    avatar = new Image();
    var tileImg = document.querySelector(".side .me img");
    avatar.src = (tileImg && (tileImg.currentSrc || tileImg.src)) || "/assets/avatar.jpg";
  }

  function reset() {
    mode = "ready"; score = 0; y = H / 2; vy = 0; bars = []; nextX = W + 60; t = 0; shake = 0;
  }

  function flap() {
    if (!open) return;
    if (mode === "over") { if (t > 0.35) { reset(); mode = "play"; vy = FLAP; } return; }
    if (mode === "ready") mode = "play";
    vy = FLAP;
  }

  function addBar() {
    var prev = bars.length ? bars[bars.length - 1].c : H / 2;
    var lo = 110, hi = H - 110;
    var c = Math.max(lo, Math.min(hi, prev + (Math.random() * 2 - 1) * 150));
    bars.push({ x: nextX, c: c, passed: false });
    nextX += SPACING;
  }

  function step(dt) {
    t += dt;
    if (mode === "ready") { y = H / 2 + Math.sin(t * 3.2) * 8; return; }
    if (mode === "over") { if (shake > 0) shake = Math.max(0, shake - dt * 3); vy += GRAVITY * dt; y = Math.min(H + 40, y + vy * dt); return; }
    vy += GRAVITY * dt; y += vy * dt;
    for (var i = 0; i < bars.length; i++) bars[i].x -= SPEED * dt;
    nextX -= SPEED * dt;
    while (nextX < W + 60) addBar();
    while (bars.length && bars[0].x < -BAR_W - 10) bars.shift();
    for (i = 0; i < bars.length; i++) {
      var b = bars[i];
      if (!b.passed && b.x + BAR_W < BX - R) { b.passed = true; score++; if (score > best) { best = score; saveBest(best); } }
      if (BX + R * 0.8 > b.x && BX - R * 0.8 < b.x + BAR_W && (y - R * 0.8 < b.c - GAP / 2 || y + R * 0.8 > b.c + GAP / 2)) return die();
    }
    if (y - R < 0 || y + R > H) die();
  }

  function die() {
    mode = "over"; t = 0; shake = 1; vy = -160;
    if (score > best) { best = score; saveBest(best); }
  }

  function bar(x, top, h) {          // one waveform bar: blue column with a bright cap and thin segment lines
    if (h <= 0) return;
    var g = ctx.createLinearGradient(x, 0, x + BAR_W, 0);
    g.addColorStop(0, "#2f78c4"); g.addColorStop(0.5, "#4ea3ff"); g.addColorStop(1, "#2f78c4");
    ctx.fillStyle = g; ctx.fillRect(x, top, BAR_W, h);
    ctx.fillStyle = "rgba(255,255,255,.18)";
    for (var yy = top + 10; yy < top + h; yy += 18) ctx.fillRect(x + 6, yy, BAR_W - 12, 2);
  }

  function draw() {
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
      bar(b.x, 0, b.c - GAP / 2);
      bar(b.x, b.c + GAP / 2, H - (b.c + GAP / 2));
      ctx.fillStyle = "#8ec8ff";
      ctx.fillRect(b.x - 3, b.c - GAP / 2 - 6, BAR_W + 6, 6);
      ctx.fillRect(b.x - 3, b.c + GAP / 2, BAR_W + 6, 6);
    }
    // bunny
    ctx.save();
    ctx.translate(BX, y);
    ctx.rotate(Math.max(-0.45, Math.min(0.9, vy / 700)));
    ctx.beginPath(); ctx.arc(0, 0, R + 2, 0, 6.2832); ctx.fillStyle = "#cfc3ad"; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.2832); ctx.clip();
    if (avatar && avatar.complete && avatar.naturalWidth) ctx.drawImage(avatar, -R, -R, R * 2, R * 2);
    else { ctx.fillStyle = "#4ea3ff"; ctx.fillRect(-R, -R, R * 2, R * 2); }
    ctx.restore();
    // score
    ctx.textAlign = "center"; ctx.fillStyle = "#eef0f2";
    ctx.font = "700 44px ui-monospace, Menlo, Consolas, monospace";
    ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = 6;
    ctx.fillText(String(score), W / 2, 62);
    ctx.shadowBlur = 0;
    ctx.font = "700 13px ui-monospace, Menlo, Consolas, monospace"; ctx.fillStyle = "#a8aeb5";
    ctx.fillText("BEST " + best, W / 2, 84);
    if (mode === "ready") msg("Tap or press Space", "to fly the bunny through the bars");
    if (mode === "over") msg("Game over  \u00b7  " + score, (score >= best && score > 0 ? "New best! " : "") + "Tap to try again");
    ctx.restore();
  }

  function msg(a, b) {
    ctx.fillStyle = "rgba(20,22,26,.72)"; ctx.fillRect(30, H / 2 + 56, W - 60, 74);
    ctx.textAlign = "center"; ctx.fillStyle = "#eef0f2"; ctx.font = "700 18px ui-monospace, Menlo, Consolas, monospace";
    ctx.fillText(a, W / 2, H / 2 + 88);
    ctx.fillStyle = "#a8aeb5"; ctx.font = "13px ui-monospace, Menlo, Consolas, monospace";
    ctx.fillText(b, W / 2, H / 2 + 112);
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
      if (e.target && e.target.id === "ng-x") { if (e.key !== "ArrowUp") return; }
      e.preventDefault(); if (!e.repeat) flap();
    }
  }

  function openGame(from) {
    if (open) return;
    if (!overlay) build();
    lastFocus = from || document.activeElement;
    best = loadBest(); reset(); open = true;
    overlay.classList.add("on");
    document.documentElement.style.overflow = "hidden";
    document.addEventListener("keydown", onKey, true);
    overlay.querySelector("#ng-panel").focus({ preventScroll: true });
    last = performance.now(); raf = requestAnimationFrame(frame);
  }

  function close() {
    if (!open) return;
    open = false; cancelAnimationFrame(raf);
    overlay.classList.remove("on");
    document.documentElement.style.overflow = "";
    document.removeEventListener("keydown", onKey, true);
    if (lastFocus && lastFocus.focus) try { lastFocus.focus({ preventScroll: true }); } catch (e) {}
  }

  window.JSRNameGame = {
    open: openGame, close: close,
    state: function () { var n = bars.filter(function (b) { return b.x + BAR_W > BX - R; })[0]; return { mode: mode, score: score, best: best, y: y, vy: vy, gapY: n ? n.c : null, gapDx: n ? n.x - BX : null, open: open }; }
  };
})();
