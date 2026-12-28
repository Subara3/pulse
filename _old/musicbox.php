<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('musicbox');

$pageName = 'musicbox';
$pageTitle = 'MUSIC BOX - PULSE';
$pageDesc = 'オルゴールの大きな筒が回り、並んだ突起が下の櫛の歯を1本ずつはじいていく。突起の並びは1周ごとに替わり、列ごとに1本ずつ増える並び、斜めの列、弓なりの列が順に出てくる。押すとそこに水色の突起がまとめて立ち、なぞると指の跡に沿って突起が並んで、筒が回るとその形のまま櫛をはじく。';
$pageCanonical = 'https://pulse.subara3.com/musicbox.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-speed">SPEED</label><input type="range" id="k-speed" min="0" max="100" value="40"></div>
  <div class="ctl-row"><label for="k-pins">PINS</label><input type="range" id="k-pins" min="0" max="100" value="60"></div>
  <div class="ctl-btns"><button type="button" class="active" data-mode="mix">MIX</button><button type="button" data-mode="count">COUNT</button><button type="button" data-mode="slant">SLANT</button></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx, ctx0 = canvas.getContext('2d');
  var TAU = Math.PI * 2, HALF = Math.PI / 2;

  /* 筒は横向きの円柱。正面の角度 f は 上端 -90 度、下端 +90 度で、y = CY + R sin f。
     突起は「巻き取られていく長い紙」の上の位置 u で持ち、f = roll - u で画面に出る。
     1 周ごとに裏側で次の並びに替わるので、筒は同じ模様をくり返さない */
  var CY, R, PH, C, X0;            /* 中心の高さ・半径・列の間隔・列の数・左端 */
  var FC = 0.6, YC;                /* 櫛の歯先に当たる角度と、その高さ */
  var roll = 0, built = 0;
  var pins = [];                   /* {c, u, g, hot, lap, d, hit} */
  var teeth = [];
  var speed = 0.4, dens = 0.6, mode = 'mix';
  var body = null, sink = null, plate = null;
  var ptr = null;                  /* 操作を始めた指 */

  function layout() {
    CY = H * 0.49; R = H * 0.425;
    PH = Math.max(16, Math.min(30, W / 54));
    C = Math.ceil(W / PH) + 1;
    X0 = (W - (C - 1) * PH) / 2;
    YC = CY + R * Math.sin(FC);
    teeth = [];
    for (var i = 0; i < C; i++) teeth.push({ bend: 0, amp: 0, t: 0, glow: 0, hot: 0, f: 5 + 5 * i / C });
    pins = [];
    built = Math.floor((roll - HALF) / TAU);
    build();
    paintBody();
  }

  /* ---------------------------------------------------------- 突起の並び */
  function add(c, u, hot, d) {
    pins.push({ c: c, u: u, g: hot ? 0 : 1, hot: hot, lap: 0, d: d || 0, hit: roll - u > FC });
  }
  function turn(n) {
    var kind = mode === 'count' ? 0 : mode === 'slant' ? 1 : ((n % 3) + 3) % 3, i, j, k;
    var most = Math.floor(TAU * R / PH * (0.4 + 0.5 * dens));     /* 1 列に並ぶ突起の上限 */
    if (kind === 0) {
      /* 数えるだけの並び: 列を 1 つ進むごとに、1 周の突起が 1 本ずつ増える */
      var flip = n % 2 !== 0;
      for (i = 0; i < C; i++) {
        k = 2 + Math.round((flip ? C - 1 - i : i) * Math.min(1, (most - 2) / C));
        for (j = 0; j < k; j++) add(i, TAU * (n + j / k), 0);
      }
    } else if (kind === 1) {
      /* 黄金比で進む並び: 斜めの列が何通りにも見える */
      var N = Math.floor(C * most * 0.55);
      for (j = 0; j < N; j++) add(Math.floor((j * 0.6180339887) % 1 * C), TAU * (n + j / N), 0);
    } else {
      /* 二乗の並び: 中央からの距離を 2 乗して回すと、弓なりの列が重なる */
      var S = Math.max(6, Math.round(most * 0.42)), mid = (C - 1) / 2;
      for (i = 0; i < C; i++) for (j = 0; j < S; j++) {
        var q = (j + (i - mid) * (i - mid) / C * 0.62) / S;
        add(i, TAU * (n + (q - Math.floor(q))), 0);
      }
    }
  }
  function build() {
    while (built * TAU < roll + HALF + 0.4) turn(built++);
  }

  /* ---------------------------------------------------------- 筒と土台（動かないので 1 回だけ描く） */
  function rootY(i) { return YC + (H - YC) * (0.80 - 0.42 * i / Math.max(1, C - 1)); }
  function paintBody() {
    var s = canvas.width / W;
    body = document.createElement('canvas');
    body.width = canvas.width; body.height = canvas.height;
    var b = body.getContext('2d');
    b.setTransform(s, 0, 0, s, 0, 0);
    b.fillStyle = P.rgba(P.deep); b.fillRect(0, 0, W, H);
    var g = b.createLinearGradient(0, CY - R, 0, CY + R);
    for (var n = 0; n <= 24; n++) {
      var y = n / 12 - 1, f = Math.asin(y), l = Math.max(0, Math.cos(f + 0.62));
      g.addColorStop(n / 24, P.rgba(P.mix(P.mix(P.deep, P.bg, 0.75), P.steel, 0.06 + 0.5 * Math.pow(l, 2.4))));
    }
    b.fillStyle = g; b.fillRect(0, CY - R, W, R * 2);
    sink = ctx0.createLinearGradient(0, YC, 0, H);
    sink.addColorStop(0, P.rgba(P.deep, 0)); sink.addColorStop(1, P.rgba(P.deep, 0.75));
    plate = ctx0.createLinearGradient(0, rootY(C - 1), 0, H);
    plate.addColorStop(0, P.rgba(P.mix(P.bg, P.steel, 0.5))); plate.addColorStop(1, P.rgba(P.mix(P.deep, P.bg, 0.8)));
    /* 列ごとの細い溝 */
    b.lineWidth = 1;
    b.strokeStyle = P.rgba(P.deep, 0.32);
    b.beginPath();
    for (var i = 0; i <= C; i++) { var x = X0 + (i - 0.5) * PH; b.moveTo(x, CY - R); b.lineTo(x, CY + R); }
    b.stroke();
    b.strokeStyle = P.rgba(P.line, 0.5);
    b.beginPath(); b.moveTo(0, CY - R); b.lineTo(W, CY - R); b.stroke();
  }

  /* ---------------------------------------------------------- 描く */
  var LV = 6;
  function drawPins() {
    var hgt = PH * 0.62, rad = PH * 0.23, buckets = [], hots = [], n, k, p, f;
    for (k = 0; k <= LV; k++) buckets.push([]);
    for (n = 0; n < pins.length; n++) {
      p = pins[n]; f = roll - p.u;
      if (f < -HALF - 0.12 || f > HALF || p.g <= 0) continue;
      if (p.hot > 0) { hots.push(p); continue; }
      buckets[Math.round(Math.max(0, Math.cos(f + 0.45)) * LV)].push(p);
    }
    ctx.lineCap = 'round';
    /* 影は下へ落ちる */
    ctx.strokeStyle = P.rgba(P.deep, 0.5); ctx.lineWidth = rad * 2;
    ctx.beginPath();
    for (k = 0; k <= LV; k++) for (n = 0; n < buckets[k].length; n++) {
      p = buckets[k][n]; f = roll - p.u;
      if (f < -1.3) continue;
      var bx = X0 + p.c * PH, by = CY + R * Math.sin(f);
      ctx.moveTo(bx, by); ctx.lineTo(bx + rad * 0.9, by + hgt * (0.35 + 0.65 * Math.cos(f)));
    }
    ctx.stroke();
    for (k = 0; k <= LV; k++) {
      if (!buckets[k].length) continue;
      stems(buckets[k], P.rgba(P.mix(P.bg, P.steel, 0.45 + 0.55 * k / LV)), P.rgba(P.mix(P.steel, P.line, 0.1 + 0.9 * k / LV)), rad, hgt);
    }
    if (hots.length) {
      ctx.fillStyle = P.rgba(P.accent, 0.16);
      ctx.beginPath();
      for (n = 0; n < hots.length; n++) {
        p = hots[n]; f = roll - p.u;
        var hx = X0 + p.c * PH, hy = CY + (R + hgt) * Math.sin(f), hr = rad * 2.5 * p.g;
        ctx.moveTo(hx + hr, hy); ctx.arc(hx, hy, hr, 0, TAU);
      }
      ctx.fill();
      stems(hots, P.rgba(P.mix(P.bg, P.accent, 0.6)), P.rgba(P.mix(P.accent, P.line, 0.15)), rad * 1.25, hgt * 1.3);
    }
    ctx.lineCap = 'butt';
  }
  /* 突起は表面から垂直に立つ。正面では丸い頭だけ、上下の縁では横から見た棒になる */
  function stems(list, side, head, rad, hgt) {
    var n, p, f, x, s;
    ctx.strokeStyle = side; ctx.lineWidth = rad * 2;
    ctx.beginPath();
    for (n = 0; n < list.length; n++) {
      p = list[n]; s = Math.sin(roll - p.u); x = X0 + p.c * PH;
      ctx.moveTo(x, CY + R * s); ctx.lineTo(x, CY + (R + hgt * p.g) * s + 0.01);
    }
    ctx.stroke();
    ctx.fillStyle = head;
    ctx.beginPath();
    for (n = 0; n < list.length; n++) {
      p = list[n]; f = roll - p.u; s = Math.sin(f); x = X0 + p.c * PH;
      var r = rad * Math.min(1, p.g), y = CY + (R + hgt * p.g) * s;
      ctx.moveTo(x + r, y);
      ctx.ellipse(x, y, r, Math.max(0.5, r * (0.35 + 0.65 * Math.cos(f))), 0, 0, TAU);
    }
    ctx.fill();
  }

  function drawComb() {
    var i, t, x, w = PH * 0.36, tip, root, film;
    /* 歯の下の影 */
    ctx.fillStyle = P.rgba(P.deep, 0.5);
    ctx.beginPath();
    for (i = 0; i < C; i++) { x = X0 + i * PH; ctx.rect(x - w + 3, YC + 5, w * 2, H - YC); }
    ctx.fill();
    for (i = 0; i < C; i++) {
      t = teeth[i]; x = X0 + i * PH; root = rootY(i);
      tip = YC + t.bend + Math.sin(t.t * t.f * TAU) * t.amp;
      var hi = t.hot > 0.02 ? P.mix(P.line, P.accent, Math.min(1, t.hot * 1.4)) : P.line;
      /* 震えている幅を薄い膜で見せる */
      if (t.amp > 0.4) {
        film = t.amp * 1.7;
        ctx.fillStyle = P.rgba(hi, 0.08 + 0.16 * t.glow);
        ctx.beginPath();
        ctx.moveTo(x - w * 0.55, YC - film); ctx.lineTo(x + w * 0.55, YC - film);
        ctx.lineTo(x + w, YC + 9); ctx.lineTo(x - w, YC + 9);
        ctx.fill();
      }
      var lit = Math.min(1, t.glow + t.hot);
      ctx.fillStyle = P.rgba(P.mix(P.mix(P.bg, P.steel, 0.62), hi, 0.12 + 0.8 * lit));
      ctx.beginPath();
      ctx.moveTo(x - w * 0.55, tip); ctx.lineTo(x + w * 0.55, tip);
      ctx.lineTo(x + w, tip + 9); ctx.lineTo(x + w, root + 2); ctx.lineTo(x - w, root + 2); ctx.lineTo(x - w, tip + 9);
      ctx.fill();
      ctx.fillStyle = P.rgba(P.line, 0.35 + 0.5 * lit);
      ctx.fillRect(x - w, tip + 9, 1, root - tip - 9);
    }
    /* 根元へ向かって暗くして、歯が奥へ沈んで見えるようにする */
    ctx.fillStyle = sink; ctx.fillRect(0, YC + 9, W, H - YC);
    /* 歯を留める板 */
    ctx.fillStyle = plate;
    ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, rootY(0)); ctx.lineTo(W, rootY(C - 1)); ctx.lineTo(W, H); ctx.fill();
    /* はじかれた歯の響きが板の中へ下りていく */
    for (i = 0; i < C; i++) {
      t = teeth[i];
      var a = Math.min(1, t.glow + t.hot);
      if (a < 0.04) continue;
      x = X0 + i * PH; root = rootY(i);
      ctx.fillStyle = P.rgba(t.hot > 0.05 ? P.accent : P.line, 0.16 * a);
      ctx.fillRect(x - w, root, w * 2, (H - root) * (1.05 - a * 0.7));
    }
    ctx.strokeStyle = P.rgba(P.line, 0.6); ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, rootY(0)); ctx.lineTo(W, rootY(C - 1)); ctx.stroke();
    /* 板を留めるねじ */
    var m = Math.max(2, Math.round(W / 420)), sr = Math.min(20, (H - YC) * 0.095);
    for (i = 0; i < m; i++) {
      var sx = W * (i + 0.5) / m, sy = (rootY(sx / W * (C - 1)) + H) / 2 + 2;
      if (H - sy < sr * 1.25) continue;
      ctx.fillStyle = P.rgba(P.deep, 0.55);
      ctx.beginPath(); ctx.arc(sx + 2, sy + 3, sr, 0, TAU); ctx.fill();
      ctx.fillStyle = P.rgba(P.mix(P.bg, P.steel, 0.75));
      ctx.beginPath(); ctx.arc(sx, sy, sr, 0, TAU); ctx.fill();
      ctx.strokeStyle = P.rgba(P.line, 0.55); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(sx, sy, sr, 0, TAU); ctx.stroke();
      ctx.strokeStyle = P.rgba(P.deep, 0.8); ctx.lineWidth = Math.max(2, sr * 0.2);
      var q = 0.5 + i * 1.3, qx = Math.cos(q) * sr * 0.72, qy = Math.sin(q) * sr * 0.72;
      ctx.beginPath(); ctx.moveTo(sx - qx, sy - qy); ctx.lineTo(sx + qx, sy + qy); ctx.stroke();
    }
  }

  /* ---------------------------------------------------------- 動かす */
  function pluck(i, hot, power) {
    var t = teeth[i];
    if (!t) return;
    t.amp = PH * 0.42 * power; t.t = 0; t.bend = 0;
    if (hot) { t.hot = 1; t.glow = Math.max(t.glow, 0.5); } else t.glow = Math.min(1, t.glow + 0.75);
  }

  function step(dt) {
    var n, p, f, t, k;
    /* 押しているあいだは指で筒を押さえたように遅くなる */
    var v = (0.05 + speed * 0.3) * (ptr ? 0.35 : 1);
    vel += (v - vel) * Math.min(1, dt * 5);
    roll += vel * dt;
    build();
    var PUSH = 0.045, D = PH * 0.5;
    for (n = 0; n < teeth.length; n++) {
      t = teeth[n];
      t.t += dt; t.bend = 0;
      k = Math.exp(-dt * 2.2);
      t.amp *= k; t.glow *= Math.exp(-dt * 1.5); t.hot *= Math.exp(-dt * 0.9);
    }
    var w = 0;
    for (n = 0; n < pins.length; n++) {
      p = pins[n]; f = roll - p.u;
      if (p.hot) {
        p.d -= dt;
        if (p.d < 0 && p.g < 1) p.g = Math.min(1, p.g + dt * 5);
      }
      if (!p.hit && f > FC - PUSH) {
        if (f >= FC) {
          p.hit = true;
          pluck(p.c, p.hot, 1);
          if (p.hot) SFX.play('spawn', 170); else SFX.play('tick', 2600);
        } else teeth[p.c].bend = Math.max(teeth[p.c].bend, D * (f - FC + PUSH) / PUSH);
      }
      if (f > HALF) {
        /* 触って植えた突起は、もう 1 周だけ回ってくる */
        if (p.hot && p.lap < 1) { p.lap++; p.u += TAU; p.hit = false; } else continue;
      }
      pins[w++] = p;
    }
    pins.length = w;
  }

  /* ---------------------------------------------------------- 触る */
  /* 指のまわりに突起を植える。もとからある突起は同じ場所なら水色に変わる */
  function plant(x, y, rad, wave) {
    var f = Math.asin(Math.max(-0.97, Math.min(0.97, (y - CY) / R)));
    var du = PH / R, u0 = roll - f, ci = (x - X0) / PH, n, i, j, taken = {};
    var cosf = Math.max(0.35, Math.cos(f));
    for (n = 0; n < pins.length; n++) {
      var p = pins[n], dx = p.c - ci, dy = (p.u - u0) / du * cosf, d = Math.hypot(dx, dy);
      if (d > rad + 0.8) continue;
      if (p.hot) { taken[p.c + ':' + Math.round(p.u / du)] = 1; p.lap = 0; }
      else if (d < rad + 0.3) { p.gone = 1; }
    }
    /* 重なる白い突起は引っこめて、水色を並べ直す */
    pins = pins.filter(function (q) { return !q.gone; });
    var span = Math.ceil(rad / cosf);
    for (i = Math.ceil(ci - rad); i <= ci + rad; i++) {
      if (i < 0 || i >= C) continue;
      var b = Math.round(u0 / du);
      for (j = b - span; j <= b + span; j++) {
        var e = Math.hypot(i - ci, (j * du - u0) / du * cosf);
        if (e > rad || (i + j) % 2 !== 0 || taken[i + ':' + j]) continue;
        add(i, j * du, 1, e * wave);
      }
    }
  }
  function strum(x0, x1, power) {
    var a = Math.round((Math.min(x0, x1) - X0) / PH), b = Math.round((Math.max(x0, x1) - X0) / PH);
    for (var i = a; i <= b; i++) pluck(i, true, power);
  }
  function onComb(y) { return y > YC - PH * 0.4; }

  var vel = 0.17, last = null;
  /* 状態をすべて宣言してから呼ぶ。P.fit はその場で一度コールバックを走らせる */
  ctx = P.fit(canvas, function (w, h) { W = w; H = h; layout(); });

  canvas.addEventListener('pointerdown', function (e) {
    if (ptr) return;
    ptr = { id: e.pointerId };
    last = { x: e.clientX, y: e.clientY };
    if (onComb(last.y)) strum(last.x - PH * 3, last.x + PH * 3, 1.5);
    else plant(last.x, last.y, 4.3, 0.05);
    SFX.play('spawn');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!ptr || e.pointerId !== ptr.id) return;
    var x = e.clientX, y = e.clientY, dist = Math.hypot(x - last.x, y - last.y);
    if (dist < PH * 0.5) return;
    if (onComb(y)) strum(last.x, x, 1.3);
    else {
      var n = Math.ceil(dist / PH);
      for (var i = 1; i <= n; i++) plant(last.x + (x - last.x) * i / n, last.y + (y - last.y) * i / n, 1.5, 0);
    }
    last = { x: x, y: y };
    SFX.play('move', 140);
  });
  function up(e) { if (ptr && e.pointerId === ptr.id) ptr = null; }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  document.getElementById('k-speed').addEventListener('input', function () { speed = this.value / 100; });
  document.getElementById('k-pins').addEventListener('input', function () { dens = this.value / 100; layout(); });
  document.querySelectorAll('[data-mode]').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('[data-mode]').forEach(function (o) { o.classList.toggle('active', o === b); });
      mode = b.dataset.mode; layout();
      SFX.play('toggle');
    });
  });
  /* 共有リンクから開いたとき、復元された値を拾う */
  speed = document.getElementById('k-speed').value / 100;
  dens = document.getElementById('k-pins').value / 100;
  var act = document.querySelector('[data-mode].active');
  if (act) mode = act.dataset.mode;
  layout();

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));   /* 最初の数フレームは負になることがある */
    lastT = now;
    step(dt);
    ctx.drawImage(body, 0, 0, W, H);
    drawPins();
    drawComb();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
