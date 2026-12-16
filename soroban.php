<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('soroban');

$pageName = 'soroban';
$pageTitle = 'SOROBAN - PULSE';
$pageDesc = '何段も並んだそろばんの玉がひとりでに上下に滑り、1つずつ数えたり、倍にしたり、前の2つを足したりして、繰り上がるたびに玉の動きが左の桁へ走っていく。押すとその桁に玉が足されて水色に光って繰り上がりが左へ伝わり、なぞると指が通った桁に次々と玉が足される。';
$pageCanonical = 'https://pulse.subara3.com/soroban.php';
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

  /* 段ごとの数え方。値は下の桁から順に 1 桁ずつ持つ（10^桁数 で一周する） */
  var OPS = ['count', 'add', 'double', 'tri', 'fib', 'add'];
  var STEP = { count: 0.55, add: 0.95, double: 1.7, tri: 0.85, fib: 1.5 };
  var ADDS = [7, 37, 123, 999, 4321];
  var CARRY = 0.05;                     /* 繰り上がりが 1 桁進むのにかかる秒 */

  var rows = [], n = 0, R = 0;
  var s = 40, hb = 16, bw = 34, x0 = 0, y0 = 0, gap = 0, frameH = 0;
  var f = null;                          /* 玉の位置 0=離れている 1=梁に寄っている。rod*5: 天, +1..4: 地 */
  var cy = null, gl = null;              /* 桁ごとの水色（触った）と明るさ（動いた） */
  var speed = 1, now = 0;

  function digits() { return new Int8Array(n); }
  function randomize(A) { for (var i = 0; i < n; i++) A[i] = (Math.random() * 10) | 0; }
  function isZero(A) { for (var i = 0; i < n; i++) if (A[i]) return false; return true; }
  function addSmall(A, pos, v) {
    for (var i = pos; v && i < n; i++) { var t = A[i] + v; A[i] = t % 10; v = (t / 10) | 0; }
  }
  function addInto(A, B) {
    var c = 0;
    for (var i = 0; i < n; i++) { var t = A[i] + B[i] + c; A[i] = t % 10; c = t >= 10 ? 1 : 0; }
  }

  function makeRow(r) {
    var row = {
      op: OPS[r % OPS.length], k: ADDS[(Math.random() * ADDS.length) | 0], tri: 1 + ((Math.random() * 40) | 0),
      val: digits(), a: digits(), tgt: digits(), cur: digits(), due: new Float32Array(n), touch: new Uint8Array(n),
      t: Math.random() * 0.8, life: 25 + Math.random() * 25
    };
    randomize(row.val); randomize(row.a);
    if (row.op === 'double' && isZero(row.val)) row.val[0] = 1;
    row.tgt.set(row.val); row.cur.set(row.val); row.due.fill(-1);
    return row;
  }

  function layout() {
    s = Math.max(30, Math.min(54, W / 26));
    bw = s * 0.84;
    R = Math.max(2, Math.round(H / (s * 0.42 * 10.25)));
    hb = H / (R * 8.95 + (R - 1) * 1.3 + 1.6);
    hb = Math.max(s * 0.28, Math.min(s * 0.6, hb));
    frameH = hb * 8.95;
    gap = R > 1 ? (H - R * frameH - hb * 1.6) / (R - 1) : 0;
    gap = Math.max(hb * 0.6, Math.min(hb * 3, gap));
    y0 = (H - (R * frameH + (R - 1) * gap)) / 2;
    n = Math.max(6, Math.floor((W - s * 1.2) / s));
    x0 = (W - n * s) / 2;
  }

  function alloc() {
    layout();
    rows = [];
    for (var r = 0; r < R; r++) rows.push(makeRow(r));
    f = new Float32Array(R * n * 5);
    cy = new Float32Array(R * n);
    gl = new Float32Array(R * n);
    for (r = 0; r < R; r++) for (var c = 0; c < n; c++) {
      var d = rows[r].cur[n - 1 - c], b = (r * n + c) * 5;
      f[b] = d >= 5 ? 1 : 0;
      for (var k = 0; k < 4; k++) f[b + 1 + k] = k < d % 5 ? 1 : 0;
    }
  }

  /* 新しい値を、下の桁から順に時間差で見せる。from は動き始める桁 */
  function show(row, from, touched) {
    for (var i = from; i < n; i++) {
      if (row.val[i] === row.tgt[i]) continue;
      row.tgt[i] = row.val[i];
      var t = now + (i - from) * CARRY;
      row.due[i] = row.due[i] >= 0 ? Math.min(row.due[i], t) : t;
      if (touched) row.touch[i] = 1;
    }
  }

  function advance(row) {
    switch (row.op) {
      case 'count': addSmall(row.val, 0, 1); break;
      case 'add': addSmall(row.val, 0, row.k); break;
      case 'tri': addSmall(row.val, 0, row.tri); row.tri = row.tri > 9000 ? 1 : row.tri + 1; break;
      case 'double': addInto(row.val, row.val); if (isZero(row.val)) row.val[0] = 1; break;
      case 'fib':
        var t = new Int8Array(row.val);
        addInto(row.val, row.a); row.a = t;
        if (isZero(row.val) && isZero(row.a)) row.val[0] = 1;
        break;
    }
    show(row, 0, false);
  }

  function update(dt) {
    now += dt;
    for (var r = 0; r < R; r++) {
      var row = rows[r];
      row.t += dt * speed;
      var st = STEP[row.op];
      if (row.t >= st) { row.t -= st; advance(row); }
      row.life -= dt;
      if (row.life <= 0) {
        /* しばらくごとに数え方を替える。値はそのまま続ける */
        var o = row.op;
        while (o === row.op) o = OPS[(Math.random() * OPS.length) | 0];
        row.op = o; row.life = 25 + Math.random() * 25;
        row.k = ADDS[(Math.random() * ADDS.length) | 0];
        row.a.set(row.val); addSmall(row.a, 0, 1);
        if (o === 'double' && isZero(row.val)) row.val[0] = 1;
      }
      for (var i = 0; i < n; i++) {
        var c = n - 1 - i, g = r * n + c;
        if (row.due[i] >= 0 && now >= row.due[i]) {
          row.due[i] = -1; row.cur[i] = row.tgt[i];
          gl[g] = 1;
          if (row.touch[i]) { cy[g] = 1; row.touch[i] = 0; }
          if (i >= 4 && Math.random() < 0.5) SFX.play('tick', 2600);
        }
        var d = row.cur[i], b = g * 5, e = 1 - Math.exp(-dt * 11);
        f[b] += ((d >= 5 ? 1 : 0) - f[b]) * e;
        for (var k = 0; k < 4; k++) f[b + 1 + k] += ((k < d % 5 ? 1 : 0) - f[b + 1 + k]) * e;
        gl[g] = Math.max(0, gl[g] - dt * 1.4);
        cy[g] = Math.max(0, cy[g] - dt * 0.55);
      }
    }
  }

  /* ---------------------------------------------------------- 描く */
  function bead(x, y, w, h) {
    var e = w * 0.3;
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.lineTo(x - w / 2 + e, y - h / 2);
    ctx.lineTo(x + w / 2 - e, y - h / 2);
    ctx.lineTo(x + w / 2, y);
    ctx.lineTo(x + w / 2 - e, y + h / 2);
    ctx.lineTo(x - w / 2 + e, y + h / 2);
    ctx.closePath();
  }

  function draw() {
    P.fill(ctx, W, H, 1);
    P.grid(ctx, W, H, { alpha: 0.7 });
    var fb = hb * 0.5, pad = hb * 0.3, tb = hb * 0.35, bh = hb * 0.94;
    var left = x0 - s * 0.35, right = x0 + n * s + s * 0.35;
    for (var r = 0; r < R; r++) {
      var top = y0 + r * (frameH + gap), yi = top + fb;
      var barTop = yi + pad + 2 * hb, barBot = barTop + tb, bot = top + frameH;

      /* 枠 */
      ctx.fillStyle = P.rgba(P.deep, 0.55);
      ctx.fillRect(left, top, right - left, frameH);
      ctx.lineWidth = 1;
      ctx.strokeStyle = P.rgba(P.line, 0.5);
      ctx.strokeRect(left + 0.5, top + 0.5, right - left - 1, frameH - 1);
      ctx.strokeStyle = P.rgba(P.steel, 0.55);
      ctx.beginPath();
      ctx.moveTo(left, yi); ctx.lineTo(right, yi);
      ctx.moveTo(left, bot - fb); ctx.lineTo(right, bot - fb);
      ctx.stroke();

      /* 軸 */
      for (var c = 0; c < n; c++) {
        var x = x0 + (c + 0.5) * s, g = r * n + c;
        ctx.strokeStyle = P.rgba(P.mix(P.steel, P.line, gl[g] * 0.6), 0.45 + gl[g] * 0.4);
        ctx.beginPath(); ctx.moveTo(x, yi); ctx.lineTo(x, bot - fb); ctx.stroke();
      }

      /* 梁と定位点 */
      ctx.fillStyle = P.rgba(P.bg, 1);
      ctx.fillRect(left, barTop, right - left, tb);
      ctx.strokeStyle = P.rgba(P.line, 0.7);
      ctx.strokeRect(left + 0.5, barTop + 0.5, right - left - 1, tb - 1);
      ctx.fillStyle = P.rgba(P.line, 0.8);
      for (c = n - 1; c >= 0; c -= 3) {
        ctx.beginPath(); ctx.arc(x0 + (c + 0.5) * s, barTop + tb / 2, Math.max(1, tb * 0.18), 0, 6.2832); ctx.fill();
      }

      /* 玉 */
      ctx.lineWidth = 1.2;
      for (c = 0; c < n; c++) {
        x = x0 + (c + 0.5) * s; g = r * n + c;
        var b = g * 5, glow = gl[g], cyan = cy[g];
        for (var k = 0; k < 5; k++) {
          var a = f[b + k], y;
          if (k === 0) y = yi + pad + hb / 2 + a * hb;
          else y = barBot + hb / 2 + (k - 1) * hb + (1 - a) * hb;
          var fill = P.mix(P.bg, P.line, 0.08 + 0.3 * a + 0.18 * glow);
          var edge = P.mix(P.steel, P.line, 0.25 + 0.6 * a + 0.15 * glow);
          if (cyan > 0) { fill = P.mix(fill, P.accent, cyan * 0.55); edge = P.mix(edge, P.accent, cyan * 0.85); }
          bead(x, y, bw, bh);
          ctx.fillStyle = P.rgba(fill, 1);
          ctx.fill();
          ctx.strokeStyle = P.rgba(edge, 0.55 + 0.45 * Math.max(a, cyan));
          ctx.stroke();
        }
      }
    }
  }

  /* 状態をすべて宣言してから呼ぶ。P.fit はその場で一度コールバックを走らせる */
  ctx = P.fit(canvas, function (w, h) { W = w; H = h; alloc(); });

  /* ---------------------------------------------------------- 操作 */
  /* 指の下の段と桁。天（梁より上）なら 5、地なら 1 を足す */
  function hit(x, y) {
    var r = Math.floor((y - y0 + gap / 2) / (frameH + gap));
    if (r < 0 || r >= R) return null;
    var c = Math.floor((x - x0) / s);
    if (c < 0 || c >= n) return null;
    var top = y0 + r * (frameH + gap);
    var barMid = top + hb * 0.5 + hb * 0.3 + 2 * hb + hb * 0.175;
    return { r: r, c: c, v: y < barMid ? 5 : 1 };
  }
  function poke(h) {
    var row = rows[h.r], i = n - 1 - h.c;
    addSmall(row.val, i, h.v);
    show(row, i, true);
    cy[h.r * n + h.c] = 1;
    /* 押した桁はすぐ動かす */
    if (row.due[i] >= 0) { row.due[i] = -1; row.cur[i] = row.tgt[i]; gl[h.r * n + h.c] = 1; row.touch[i] = 0; }
  }

  var finger = null;
  canvas.addEventListener('pointerdown', function (e) {
    if (finger) return;
    var h = hit(e.clientX, e.clientY);
    finger = { id: e.pointerId, key: h ? h.r * 1000 + h.c : -1 };
    if (h) poke(h);
    SFX.play('tick');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!finger || e.pointerId !== finger.id) return;
    var h = hit(e.clientX, e.clientY);
    if (!h) { finger.key = -1; return; }
    var key = h.r * 1000 + h.c;
    if (key === finger.key) return;
    finger.key = key;
    poke(h);
    SFX.play('move', 110);
  });
  function up(e) {
    if (!finger || e.pointerId !== finger.id) return;
    finger = null;
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  var ks = document.getElementById('k-speed');
  function readSpeed() { speed = 0.3 + ks.value / 100 * 1.75; }
  ks.addEventListener('input', readSpeed);
  readSpeed();

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(t) {
    var dt = Math.max(0, Math.min(0.05, (t - lastT) / 1000));   /* 最初の数フレームは負になることがある */
    lastT = t;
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
