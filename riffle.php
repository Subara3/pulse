<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('riffle');

$pageName = 'riffle';
$pageTitle = 'RIFFLE - PULSE';
$pageDesc = '暗い色から白まで順に重ねたカードの束が、上下2つに分けられて1枚ずつ交互に差し込まれる。くり返すたびに濃淡が細い縞に崩れて、何回目かでぴったり元の並びに戻る。押すとそこのカードが水色になって束が指のところで開き、なぞるとカードが指のほうへ引き出される。';
$pageCanonical = 'https://pulse.subara3.com/riffle.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-speed">SPEED</label><input type="range" id="k-speed" min="0" max="100" value="40"></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;

  /* 束の枚数。どれも「半分に分けて交互に差す」を数回〜9 回で元に戻る枚数 */
  var SIZES = [52, 64, 86, 128, 74, 52, 64, 32];
  var sizeIdx = 0;
  var N = 0, deck = null, slotOf = null, fromSlot = null, toSlot = null;
  var mark = null, ox = null, oy = null, vx = null, vy = null;
  var order = 1, count = 0;
  var phase = 'rest', pt = 0, restFor = 1.2, deckA = 0, fading = 0;
  var speed = 0.96;

  /* 配置 */
  var x0 = 0, x1 = 0, yTop = 0, gap = 0, lw = 1, sep = 0, R = 60;

  /* 指 */
  var down = false, px = 0, py = 0, open = 0, lastMove = null;

  function cycleOrder(n) {
    /* カード 0 が元の位置へ戻るまでの回数 = 全体が戻るまでの回数（外側を残す差し方） */
    var p = 1, k = 0;
    do { p = p < n / 2 ? 2 * p : 2 * (p - n / 2) + 1; k++; } while (p !== 1 && k < 200);
    return k;
  }

  function build(n) {
    N = n;
    deck = new Int16Array(N); slotOf = new Int16Array(N);
    fromSlot = new Int16Array(N); toSlot = new Int16Array(N);
    mark = new Float32Array(N);
    ox = new Float32Array(N); oy = new Float32Array(N);
    vx = new Float32Array(N); vy = new Float32Array(N);
    for (var i = 0; i < N; i++) { deck[i] = i; slotOf[i] = i; fromSlot[i] = i; toSlot[i] = i; }
    order = cycleOrder(N);
    count = 0;
    layout();
    seedMark();
  }

  /* 束の一か所を薄く水色にしておく。縞に散って、また集まるのが見える */
  function seedMark() {
    var w = Math.max(2, Math.round(N * 0.06));
    var s = Math.floor(Math.random() * (N - w));
    for (var i = 0; i < w; i++) mark[s + i] = Math.max(mark[s + i], 0.55);
  }

  function layout() {
    var mx = W > H ? W * 0.14 : W * 0.08;
    x0 = mx; x1 = W - mx;
    var my = Math.max(36, H * 0.07);
    yTop = my;
    gap = (H - 2 * my) / Math.max(1, N);
    lw = Math.max(1, Math.min(9, gap * 0.5));
    sep = (x1 - x0) * (W > H ? 0.12 : 0.09);
    R = Math.max(44, Math.min(W, H) * 0.1);
  }

  function slotY(s) { return yTop + (s + 0.5) * gap; }
  function ease(t) { return t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t); }

  function startShuffle() {
    var h = N / 2;
    for (var s = 0; s < N; s++) {
      var c = deck[s];
      fromSlot[c] = s;
      toSlot[c] = s < h ? 2 * s : 2 * (s - h) + 1;
    }
    phase = 'shuffle'; pt = 0;
    SFX.play('tick');
  }

  function endShuffle() {
    for (var c = 0; c < N; c++) { deck[toSlot[c]] = c; slotOf[c] = toSlot[c]; fromSlot[c] = toSlot[c]; }
    count++;
    phase = 'rest'; pt = 0;
    if (count % order === 0) {
      restFor = 2.6;
      SFX.play('grow');
    } else {
      restFor = 0.7;
    }
  }

  ctx = P.fit(canvas, function (w, h) { W = w; H = h; if (!deck) build(SIZES[0]); else layout(); });

  /* 1 枚の今の位置。y はスロット、dx は分けたときの左右のずれ、tilt は動いている間の傾き */
  function cardPose(c, out) {
    var y, dx = 0, tilt = 0;
    if (phase !== 'shuffle') {
      y = slotY(slotOf[c]);
    } else {
      var u = pt, fs = fromSlot[c], ts = toSlot[c];
      var side = fs < N / 2 ? -1 : 1;
      var split = ease(u / 0.22);
      /* 下から順に 1 枚ずつ落ちる */
      var s0 = 0.18 + 0.56 * (N - 1 - ts) / N, p = ease((u - s0) / 0.24);
      var ya = slotY(fs), yb = slotY(ts);
      y = ya + (yb - ya) * p;
      dx = side * sep * split * (1 - p);
      tilt = (yb - ya) * 0.09 * Math.sin(Math.PI * Math.max(0, Math.min(1, (u - s0) / 0.24)));
    }
    out.y = y; out.dx = dx; out.tilt = tilt;
  }

  var pose = { y: 0, dx: 0, tilt: 0 };

  function update(dt) {
    if (fading) {
      deckA -= dt / 0.7;
      if (deckA <= 0) {
        deckA = 0; fading = 0;
        sizeIdx = (sizeIdx + 1) % SIZES.length;
        build(SIZES[sizeIdx]);
        phase = 'rest'; pt = 0; restFor = 0.8;
      }
    } else if (deckA < 1) {
      deckA = Math.min(1, deckA + dt / 0.7);
    }

    if (!fading) {
      pt += dt * speed / (phase === 'shuffle' ? 2.4 : restFor);
      if (phase === 'shuffle' && pt >= 1) endShuffle();
      else if (phase === 'rest' && pt >= 1) {
        /* 元に戻ったあと、ときどき枚数を替える */
        if (count > 0 && count % order === 0 && count >= order * (N > 100 ? 1 : 2)) fading = 1;
        else startShuffle();
      }
    }

    open += ((down ? 1 : 0) - open) * Math.min(1, dt * (down ? 9 : 4));
    var cx = (x0 + x1) / 2;
    for (var c = 0; c < N; c++) {
      cardPose(c, pose);
      var d = (pose.y - py) / R, g = Math.exp(-d * d);
      var tx = 0, ty = 0;
      if (open > 0.001) {
        ty = d * g * 2.3 * R * 0.42 * open;
        tx = (px - cx) * 0.45 * g * open;
      }
      /* ばね。離すと少し揺れて戻る */
      var k = 70, damp = down ? 14 : 7;
      vx[c] += ((tx - ox[c]) * k - vx[c] * damp) * dt;
      vy[c] += ((ty - oy[c]) * k - vy[c] * damp) * dt;
      ox[c] += vx[c] * dt; oy[c] += vy[c] * dt;
      if (down && Math.abs(d) < 0.7) mark[c] = Math.max(mark[c], 1 - Math.abs(d) / 0.7);
      mark[c] = Math.max(0, mark[c] - dt * 0.05);
    }
  }

  function draw() {
    P.fill(ctx, W, H, 1);
    P.grid(ctx, W, H, { alpha: 0.7 });

    /* 束の置き場の角だけを細く描く */
    var cl = Math.min(24, (x1 - x0) * 0.06), fy0 = yTop - 10, fy1 = yTop + N * gap + 10, fx0 = x0 - 12, fx1 = x1 + 12;
    ctx.strokeStyle = P.rgba(P.steel, 0.45);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(fx0, fy0 + cl); ctx.lineTo(fx0, fy0); ctx.lineTo(fx0 + cl, fy0);
    ctx.moveTo(fx1 - cl, fy0); ctx.lineTo(fx1, fy0); ctx.lineTo(fx1, fy0 + cl);
    ctx.moveTo(fx0, fy1 - cl); ctx.lineTo(fx0, fy1); ctx.lineTo(fx0 + cl, fy1);
    ctx.moveTo(fx1 - cl, fy1); ctx.lineTo(fx1, fy1); ctx.lineTo(fx1, fy1 - cl);
    ctx.stroke();

    ctx.lineCap = 'round';
    ctx.lineWidth = lw;
    for (var c = 0; c < N; c++) {
      cardPose(c, pose);
      var y = pose.y + oy[c], dx = pose.dx + ox[c], t = pose.tilt;
      var base = P.ramp(0.16 + 0.84 * c / (N - 1));
      var col = mark[c] > 0.01 ? P.mix(base, P.accent, Math.min(1, mark[c]) * 0.75) : base;
      ctx.strokeStyle = P.rgba(col, 0.95 * deckA);
      ctx.beginPath();
      ctx.moveTo(x0 + dx, y - t);
      ctx.lineTo(x1 + dx, y + t);
      ctx.stroke();
      /* 端の小さな刻み（カードの縁） */
      if (lw >= 2) {
        ctx.strokeStyle = P.rgba(P.line, 0.18 * deckA);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x1 + dx + lw, y + t - lw * 0.5);
        ctx.lineTo(x1 + dx + lw, y + t + lw * 0.5);
        ctx.stroke();
        ctx.lineWidth = lw;
      }
    }
  }

  /* ---------------------------------------------------------- 操作 */
  var pid = null;   /* 操作を始めた指。ほかの指の押す・動かす・離すは無視する */
  canvas.addEventListener('pointerdown', function (e) {
    if (pid !== null) return;
    pid = e.pointerId;
    down = true; px = e.clientX; py = e.clientY; lastMove = { x: px, y: py };
    open = Math.max(open, 0.35);   /* 押した瞬間から開き始める */
    SFX.play('spawn');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== pid) return;
    if (!down) return;
    px = e.clientX; py = e.clientY;
    if (Math.hypot(px - lastMove.x, py - lastMove.y) > 12) {
      lastMove = { x: px, y: py };
      SFX.play('move', 140);
    }
  });
  function up(e) {
    if (e.pointerId !== pid) return;
    pid = null; down = false;
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  var ks = document.getElementById('k-speed');
  function readSpeed() { speed = 0.4 + ks.value / 100 * 1.4; }
  ks.addEventListener('input', readSpeed);
  readSpeed();

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));
    lastT = now;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
