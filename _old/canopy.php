<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('canopy');

$pageName = 'canopy';
$pageTitle = 'CANOPY - PULSE';
$pageDesc = '木の下から見上げると、画面の縁から伸びた幹が2本ずつに何度も分かれて細い枝になって空を覆っている。風で揺れながらゆっくり育っては薄れて、別の場所からまた伸びてくる。押すとまわりの枝が指をよけて広がり水色に光り、なぞると枝の分かれ目が指についてきて、離すと揺れながら元に戻る。';
$pageCanonical = 'https://pulse.subara3.com/canopy.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-wind">WIND</label><input type="range" id="k-wind" min="0" max="100" value="45"></div>
  <div class="ctl-row"><label for="k-fall">FALL</label><input type="range" id="k-fall" min="0" max="100" value="35"></div>
  <div class="ctl-btns"><button type="button" class="active" data-look="leaf">LEAF</button><button type="button" data-look="bare">BARE</button></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;

  /* 木は 2 分岐を DEPTH 段くり返す。節は配列の番号で持つ（k の子は 2k+1, 2k+2） */
  var DEPTH = 9, NODES = (1 << (DEPTH + 1)) - 1, NTREE = 7;
  var GROW = 22;                     /* 生えてから枝先まで伸びきるまでの秒数 */
  var trees = [], leaves = [], pushes = [], hold = null;
  var R = 1, T = 0, windAmt = 0.45, fallAmt = 0.35, look = 'leaf';
  var LN = P.line, ST = P.steel, AC = P.accent;

  function makeTree(old) {
    /* 根元は画面の縁のすぐ外。いまある木からなるべく離れた位置を選ぶ */
    var best = null, bestD = -1;
    for (var c = 0; c < 10; c++) {
      var u = Math.random(), per = 2 * (W + H), s = u * per, x, y;
      if (s < W) { x = s; y = -8; }
      else if (s < W + H) { x = W + 8; y = s - W; }
      else if (s < 2 * W + H) { x = 2 * W + H - s; y = H + 8; }
      else { x = -8; y = per - s; }
      var d = 1e9;
      for (var i = 0; i < trees.length; i++) {
        if (trees[i] === old) continue;
        d = Math.min(d, Math.hypot(trees[i].x - x, trees[i].y - y));
      }
      if (d > bestD) { bestD = d; best = { x: x, y: y }; }
    }
    var toC = Math.atan2(H / 2 - best.y, W / 2 - best.x);
    var r = new Float32Array(NODES * 3);
    for (var k = 0; k < r.length; k++) r[k] = Math.random();
    return {
      x: best.x, y: best.y, a: toC + (Math.random() - 0.5) * 0.7,
      len: R * (0.15 + Math.random() * 0.05), spread: 0.32 + Math.random() * 0.2,
      ratio: 0.74 + Math.random() * 0.05, ph: Math.random() * 6.28,
      age: 0, life: 70 + Math.random() * 40, r: r,
      X0: new Float32Array(NODES), Y0: new Float32Array(NODES),
      X1: new Float32Array(NODES), Y1: new Float32Array(NODES),
      A: new Float32Array(NODES), L: new Float32Array(NODES), HL: new Float32Array(NODES),
      bend: new Float32Array(NODES)     /* 指でよけた角度。ばねで 0 に戻る */
    };
  }

  function reseed() {
    trees.length = 0;
    for (var i = 0; i < NTREE; i++) {
      var t = makeTree(null);
      /* 開いた瞬間から林になっているように、年齢をずらしておく */
      t.age = i === 0 ? GROW * 0.35 : GROW + Math.random() * (t.life - GROW - 15);
      trees.push(t);
    }
  }

  function resize(w, h) {
    W = w; H = h;
    R = 0.5 * Math.hypot(W, H);
    reseed();
    leaves.length = 0; pushes.length = 0; hold = null;
  }

  /* 1 本の木の節を、根元から順に組み立てる */
  function build(t) {
    var g = Math.min(1, t.age / GROW), gD = g * g * (3 - 2 * g) * (DEPTH + 1);
    var gust = windAmt * (0.6 * Math.sin(T * 0.42 - (t.x + t.y) * 0.003) + 0.4 * Math.sin(T * 0.23 + t.ph));
    var rad = Math.min(W, H) * 0.2 + 40;
    var rr = t.r, np = pushes.length;
    for (var k = 0; k < NODES; k++) {
      var d = 31 - Math.clz32(k + 1);          /* 段の番号 */
      var grow = Math.max(0, Math.min(1, gD - d));
      var px, py, pa, pl;
      if (k === 0) { px = t.x; py = t.y; pa = t.a; pl = t.len / t.ratio; }
      else {
        var p = (k - 1) >> 1;
        if (t.L[p] <= 0) { t.L[k] = 0; t.HL[k] = 0; continue; }
        px = t.X1[p]; py = t.Y1[p]; pa = t.A[p]; pl = t.L[p] / Math.max(0.05, Math.min(1, gD - d + 1));
      }
      var side = k === 0 ? 0 : (k & 1 ? -1 : 1);
      var r1 = rr[k * 3], r2 = rr[k * 3 + 1], r3 = rr[k * 3 + 2];
      if (d >= 3 && r3 < 0.07) { t.L[k] = 0; t.HL[k] = 0; continue; }   /* ところどころ枝が欠ける */
      var dd = d / DEPTH;
      var a = pa + side * t.spread * (0.65 + 0.7 * r1) + (r2 - 0.5) * 0.32;
      a += windAmt * 0.05 * dd * Math.sin(T * (1.1 + r1 * 0.8) + t.ph + r2 * 6.28);
      a += gust * 0.035 * (0.3 + dd);
      var l = pl * t.ratio * (0.85 + 0.3 * r3) * grow;
      if (grow <= 0) { t.L[k] = 0; t.HL[k] = 0; continue; }
      /* 指の近くの枝先は、指から遠ざかる向きへ回る */
      var hl = 0, ex = px + Math.cos(a) * l, ey = py + Math.sin(a) * l, want = 0;
      for (var n = 0; n < np; n++) {
        var q = pushes[n];
        var qx = ex - q.x, qy = ey - q.y, qd = Math.hypot(qx, qy);
        if (qd > rad) continue;
        var f = q.s * (1 - qd / rad); f *= f;
        var cr = Math.cos(a) * (q.y - py) - Math.sin(a) * (q.x - px);
        want -= (cr > 0 ? 1 : -1) * f * (0.25 + dd * 0.55);
        if (f > hl) hl = f;
      }
      t.bend[k] += (want - t.bend[k]) * 0.35;
      a += t.bend[k];
      t.X0[k] = px; t.Y0[k] = py; t.A[k] = a; t.L[k] = l;
      t.X1[k] = px + Math.cos(a) * l; t.Y1[k] = py + Math.sin(a) * l;
      t.HL[k] = k === 0 ? hl : Math.max(hl, t.HL[(k - 1) >> 1] * 0.55);
    }
  }

  function alphaOf(t) {
    var fin = Math.max(0, Math.min(1, (t.life - t.age) / 10));
    var st = Math.min(1, t.age / 3 + 0.2);
    return fin * st;
  }

  function drawTree(t) {
    var al = alphaOf(t);
    if (al <= 0) return;
    var base = Math.max(1, R * 0.008);
    for (var d = 0; d <= DEPTH; d++) {
      var k0 = (1 << d) - 1, k1 = (1 << (d + 1)) - 1;
      ctx.lineWidth = Math.max(0.6, base * Math.pow(0.7, d));
      ctx.strokeStyle = P.rgba(d < 4 ? LN : P.mix(LN, ST, Math.min(1, (d - 3) / 5)), al * (0.92 - d * 0.035));
      ctx.beginPath();
      for (var k = k0; k < k1; k++) {
        if (t.L[k] <= 0) continue;
        ctx.moveTo(t.X0[k], t.Y0[k]); ctx.lineTo(t.X1[k], t.Y1[k]);
      }
      ctx.stroke();
    }
    /* 枝先の葉: 枝の向きから少し開いた短い線を 2 本 */
    if (look === 'leaf') {
      ctx.lineWidth = 1;
      ctx.strokeStyle = P.rgba(LN, al * 0.42);
      ctx.beginPath();
      var kk0 = (1 << (DEPTH - 1)) - 1;
      for (k = kk0; k < NODES; k++) {
        if (t.L[k] <= 0) continue;
        var a = t.A[k], x = t.X1[k], y = t.Y1[k], s = 3 + t.r[k * 3] * 3;
        ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a + 0.7) * s, y + Math.sin(a + 0.7) * s);
        ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a - 0.7) * s, y + Math.sin(a - 0.7) * s);
      }
      ctx.stroke();
    }
    /* 指が触れている枝だけ水色で上から重ねる（強さを 3 段に分けてまとめて描く） */
    for (var b = 0; b < 3; b++) {
      var lo = 0.06 + b * 0.22, hi = b === 2 ? 9 : lo + 0.22;
      ctx.strokeStyle = P.rgba(AC, al * (0.35 + b * 0.3));
      ctx.lineWidth = 1 + b * 0.4;
      ctx.beginPath();
      var any = false;
      for (k = 0; k < NODES; k++) {
        var h = t.HL[k];
        if (h < lo || h >= hi || t.L[k] <= 0) continue;
        ctx.moveTo(t.X0[k], t.Y0[k]); ctx.lineTo(t.X1[k], t.Y1[k]);
        any = true;
      }
      if (any) ctx.stroke();
    }
  }

  /* 落ち葉: 見上げているので、落ちてくる葉は近づいて大きくなりながら抜けていく */
  function dropLeaf(x, y, cyan) {
    leaves.push({
      x: x, y: y, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30,
      rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 4, s: 3 + Math.random() * 2,
      age: 0, life: 3 + Math.random() * 2.5, cyan: cyan
    });
  }

  function drawLeaves(dt) {
    ctx.lineWidth = 1.2;
    for (var i = leaves.length - 1; i >= 0; i--) {
      var f = leaves[i];
      f.age += dt;
      if (f.age > f.life) { leaves.splice(i, 1); continue; }
      f.x += (f.vx + windAmt * 25 * Math.sin(T * 0.42)) * dt; f.y += f.vy * dt; f.rot += f.vr * dt;
      var u = f.age / f.life, s = f.s * (1 + u * 2.2);
      var a = Math.sin(u * Math.PI) * (f.cyan ? 0.9 : 0.55);
      var cx = Math.cos(f.rot) * s, cy = Math.sin(f.rot) * s * Math.abs(Math.cos(f.age * 2.3 + f.rot));
      ctx.strokeStyle = P.rgba(f.cyan ? AC : LN, a);
      ctx.beginPath();
      ctx.moveTo(f.x - cx, f.y - cy);
      ctx.quadraticCurveTo(f.x + cy * 0.6, f.y - cx * 0.6, f.x + cx, f.y + cy);
      ctx.quadraticCurveTo(f.x - cy * 0.6, f.y + cx * 0.6, f.x - cx, f.y - cy);
      ctx.stroke();
    }
  }

  ctx = P.fit(canvas, function (w, h) { resize(w, h); });

  /* ---------------------------------------------------------- 操作 */
  var last = null;
  function pos(e) { return { x: e.clientX, y: e.clientY }; }
  var pid = null;   /* 操作を始めた指。ほかの指の押す・動かす・離すは無視する */
  canvas.addEventListener('pointerdown', function (e) {
    if (pid !== null) return;
    pid = e.pointerId;
    var p = pos(e);
    hold = { x: p.x, y: p.y, s: 0.55, target: 1, trail: false };
    pushes.push(hold);
    last = p;
    for (var i = 0; i < 9; i++) dropLeaf(p.x + (Math.random() - 0.5) * 40, p.y + (Math.random() - 0.5) * 40, true);
    SFX.play('spawn');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== pid) return;
    if (!hold) return;
    var p = pos(e);
    hold.x = p.x; hold.y = p.y;
    if (Math.hypot(p.x - last.x, p.y - last.y) > 46) {
      /* なぞった跡にも少しのあいだ枝の分かれ目を残す */
      pushes.push({ x: last.x, y: last.y, s: 0.7, target: 0, trail: true });
      if (pushes.length > 24) {
        for (var i = 0; i < pushes.length; i++) if (pushes[i].trail) { pushes.splice(i, 1); break; }
      }
      if (Math.random() < 0.5) dropLeaf(p.x, p.y, true);
      last = p;
      SFX.play('move', 140);
    }
  });
  function up(e) {
    if (e.pointerId !== pid) return;
    pid = null; if (hold) { hold.target = 0; hold.trail = true; hold = null; }
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  document.getElementById('k-wind').addEventListener('input', function () { windAmt = this.value / 100; });
  document.getElementById('k-fall').addEventListener('input', function () { fallAmt = this.value / 100; });
  document.querySelectorAll('[data-look]').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('[data-look]').forEach(function (o) { o.classList.toggle('active', o === b); });
      look = b.dataset.look;
      SFX.play('toggle');
    });
  });
  windAmt = document.getElementById('k-wind').value / 100;
  fallAmt = document.getElementById('k-fall').value / 100;
  var act = document.querySelector('[data-look].active');
  if (act) look = act.dataset.look;

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now(), fallAcc = 0;
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));
    lastT = now;
    T += dt;

    for (var i = pushes.length - 1; i >= 0; i--) {
      var q = pushes[i];
      q.s += (q.target - q.s) * Math.min(1, dt * (q.target > q.s ? 9 : 1.3));
      if (q.target === 0 && q.s < 0.01) pushes.splice(i, 1);
    }

    for (i = 0; i < trees.length; i++) {
      var t = trees[i];
      t.age += dt;
      if (t.age > t.life) { trees[i] = t = makeTree(t); SFX.play('grow', 3000); }
      build(t);
    }

    /* 風が強いときほど、枝先から葉がときどき落ちる */
    if (look === 'leaf') {
      fallAcc += dt * fallAmt * (1.2 + windAmt * 2.5);
      while (fallAcc > 1) {
        fallAcc -= 1;
        var tt = trees[(Math.random() * trees.length) | 0];
        var k = NODES - 1 - ((Math.random() * (1 << DEPTH)) | 0);
        if (tt.L[k] > 0) dropLeaf(tt.X1[k], tt.Y1[k], false);
      }
    }

    P.fill(ctx, W, H, 1);
    var sky = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, R);
    sky.addColorStop(0, P.rgba(ST, 0.16));
    sky.addColorStop(1, P.rgba(P.deep, 0.5));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    ctx.lineCap = 'round';
    for (i = 0; i < trees.length; i++) drawTree(trees[i]);
    drawLeaves(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
