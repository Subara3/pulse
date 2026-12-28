<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('topple');

$pageName = 'topple';
$pageTitle = 'TOPPLE - PULSE';
$pageDesc = '格子に並んだドミノが、となりに倒されては次を倒していく。倒れた列が曲がりくねった筋になって広がり、しばらくするとまた1枚ずつ起き上がる。押すとまわりのドミノが水色になって起き上がり、指から外へ向かって一斉に倒れ、なぞると指の動いた向きにドミノが倒れていく。';
$pageCanonical = 'https://pulse.subara3.com/topple.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-speed">SPEED</label><input type="range" id="k-speed" min="0" max="100" value="45"></div>
  <div class="ctl-row"><label for="k-rest">REST</label><input type="range" id="k-rest" min="0" max="100" value="50"></div>
  <div class="ctl-btns"><button type="button" id="k-stand">STAND</button></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;

  /* ドミノは格子の 1 マスに 1 枚。状態: 0 立っている / 1 倒れていく / 2 倒れた / 3 起き上がる */
  var C = 24, NX = 0, NY = 0, N = 0;
  var ax, fd, st, pr, tm, rest, acc, pushed;
  var T = 0, speed = 0.45, restK = 0.5, kickAcc = 0;
  var ph = [Math.random() * 6, Math.random() * 6, Math.random() * 6];

  /* ゆっくり動く向きの場。倒れる道筋はこれに沿って流れる */
  function field(x, y, t) {
    var k = 2 * Math.PI / 900;
    return 1.5 * Math.sin(x * k + ph[0] + t * 0.03)
         + 1.2 * Math.cos(y * k * 1.3 + ph[1] - t * 0.025)
         + 0.8 * Math.sin((x - y) * k * 0.7 + ph[2] + t * 0.02);
  }

  function alloc() {
    C = Math.max(18, Math.min(32, Math.min(W, H) / 24));
    NX = Math.ceil(W / C) + 1; NY = Math.ceil(H / C) + 1; N = NX * NY;
    ax = new Float32Array(N); fd = new Float32Array(N); pr = new Float32Array(N);
    tm = new Float32Array(N); rest = new Float32Array(N); acc = new Float32Array(N);
    st = new Uint8Array(N); pushed = new Uint8Array(N);
    for (var j = 0; j < NY; j++) for (var i = 0; i < NX; i++) {
      var k = j * NX + i;
      ax[k] = field(i * C, j * C, 0);
      rest[k] = Math.random();
    }
    /* 開いた瞬間から筋が見えるよう、裏で少し進めておく */
    for (var n = 0; n < 4; n++) kick();
    for (var s = 0; s < 420; s++) step(1 / 60, true);
  }

  function tip(k, dir, mark) {
    st[k] = 1; pr[k] = 0; pushed[k] = 0; fd[k] = dir; tm[k] = 0;
    if (mark) acc[k] = 1;
  }

  /* 押された向きに近いほうへ倒す。向きが合わないドミノは倒れない */
  function push(k, dir) {
    if (st[k] !== 0) return;
    var c = Math.cos(ax[k] - dir);
    if (Math.abs(c) < 0.3) return;
    tip(k, c > 0 ? ax[k] : ax[k] + Math.PI, acc[k] > 0.3);
  }

  function kick() {
    for (var tries = 0; tries < 30; tries++) {
      var k = (Math.random() * N) | 0;
      if (st[k] === 0) { tip(k, ax[k] + (Math.random() < 0.5 ? 0 : Math.PI), false); return true; }
    }
    return false;
  }

  var SIDE = 0.62;
  function step(dt, quiet) {
    T += dt;
    var fall = 1.4 + speed * 3.2, restBase = 3 + restK * 9;
    for (var j = 0; j < NY; j++) {
      for (var i = 0; i < NX; i++) {
        var k = j * NX + i, s = st[k];
        if (acc[k] > 0 && s !== 1) acc[k] = Math.max(0, acc[k] - dt * 0.35);
        if (s === 0) {
          /* 立っているドミノは、場の向きへゆっくり回る */
          var tgt = field(i * C, j * C, T), d = tgt - ax[k];
          d = Math.atan2(Math.sin(d), Math.cos(d));
          ax[k] += d * Math.min(1, dt * 0.15);
        } else if (s === 1) {
          pr[k] += dt * fall * (0.6 + pr[k]);
          if (!pushed[k] && pr[k] > 0.55) {
            pushed[k] = 1;
            for (var o = -1; o <= 1; o++) {
              if (o !== 0 && Math.random() > 0.38) continue;
              var a = fd[k] + o * SIDE;
              var ti = Math.round(i + Math.cos(a)), tj = Math.round(j + Math.sin(a));
              if (ti < 0 || tj < 0 || ti >= NX || tj >= NY) continue;
              var t2 = tj * NX + ti;
              if (acc[k] > 0.3 && st[t2] === 0) acc[t2] = Math.max(acc[t2], acc[k] * 0.9);
              push(t2, a);
            }
          }
          if (pr[k] >= 1) { pr[k] = 1; st[k] = 2; tm[k] = 0; }
        } else if (s === 2) {
          tm[k] += dt;
          if (tm[k] > restBase * (0.7 + rest[k] * 0.9)) st[k] = 3;
        } else {
          pr[k] -= dt * 0.55;
          if (pr[k] <= 0) { pr[k] = 0; st[k] = 0; ax[k] = field(i * C, j * C, T); }
        }
      }
    }
    kickAcc += dt * (0.4 + speed * 0.5);
    while (kickAcc > 1) {
      kickAcc -= 1;
      if (kick() && !quiet && Math.random() < 0.35) SFX.play('tick', 1800);
    }
  }

  /* ---------------------------------------------------------- 描く */
  var BUCKETS = 6;
  var paths = [], apaths = [];
  function rect(path, x, y, dir, p) {
    var cs = Math.cos(dir), sn = Math.sin(dir);
    var w = C * 0.32, back = C * 0.08;
    var front = C * 0.08 + C * 0.84 * Math.sin(p * Math.PI * 0.5);
    var px = -sn * w, py = cs * w;
    var bx = x - cs * back, by = y - sn * back, fx = x + cs * front, fy = y + sn * front;
    path.moveTo(bx + px, by + py); path.lineTo(fx + px, fy + py);
    path.lineTo(fx - px, fy - py); path.lineTo(bx - px, by - py);
    /* closePath() は長いパスに何千回も使うと極端に遅い。最初の辺をもう一度なぞって角を閉じる */
    path.lineTo(bx + px, by + py); path.lineTo(fx + px, fy + py);
  }

  function draw() {
    P.fill(ctx, W, H, 1);
    P.grid(ctx, W, H, { step: C, major: 4, alpha: 0.6 });
    var b, i, j;
    for (b = 0; b < BUCKETS; b++) { paths[b] = new Path2D(); apaths[b] = new Path2D(); }
    var ox = (W - (NX - 1) * C) / 2, oy = (H - (NY - 1) * C) / 2;
    for (j = 0; j < NY; j++) {
      for (i = 0; i < NX; i++) {
        var k = j * NX + i;
        var p = st[k] === 0 ? 0 : st[k] === 2 ? 1 : pr[k];
        var dir = st[k] === 0 ? ax[k] : fd[k];
        var x = ox + i * C, y = oy + j * C;
        if (acc[k] > 0.08) {
          b = Math.min(BUCKETS - 1, (acc[k] * BUCKETS) | 0);
          rect(apaths[b], x, y, dir, p);
        } else {
          b = Math.min(BUCKETS - 1, Math.round(p * (BUCKETS - 1)));
          rect(paths[b], x, y, dir, p);
        }
      }
    }
    for (b = 0; b < BUCKETS; b++) {
      var t = b / (BUCKETS - 1);
      ctx.fillStyle = P.rgba(P.mix(P.line, P.steel, t), 0.92 - t * 0.55);
      ctx.fill(paths[b]);
      ctx.strokeStyle = P.rgba(P.line, 0.12 + t * 0.18);
      ctx.lineWidth = 1;
      if (t > 0.5) ctx.stroke(paths[b]);
      var at = (b + 0.5) / BUCKETS;
      ctx.fillStyle = P.rgba(P.mix(P.steel, P.accent, at), 0.45 + at * 0.5);
      ctx.fill(apaths[b]);
    }
  }

  /* 状態をすべて宣言してから呼ぶ。P.fit はその場で一度コールバックを走らせる */
  ctx = P.fit(canvas, function (w, h) { W = w; H = h; alloc(); });

  /* ---------------------------------------------------------- 操作 */
  function cellNear(x, y, r, fn) {
    var ox = (W - (NX - 1) * C) / 2, oy = (H - (NY - 1) * C) / 2;
    var ci = (x - ox) / C, cj = (y - oy) / C, rr = r / C;
    for (var j = Math.max(0, Math.floor(cj - rr)); j <= Math.min(NY - 1, Math.ceil(cj + rr)); j++) {
      for (var i = Math.max(0, Math.floor(ci - rr)); i <= Math.min(NX - 1, Math.ceil(ci + rr)); i++) {
        var dx = i - ci, dy = j - cj, d = Math.hypot(dx, dy);
        if (d <= rr) fn(j * NX + i, d * C, Math.atan2(dy, dx));
      }
    }
  }

  var down = false, last = null;
  function pos(e) { return { x: e.clientX, y: e.clientY }; }
  var pid = null;   /* 操作を始めた指。ほかの指の押す・動かす・離すは無視する */
  canvas.addEventListener('pointerdown', function (e) {
    if (pid !== null) return;
    pid = e.pointerId;
    down = true; last = pos(e);
    /* まわりを起こして外向きに並べ、内側から倒す。輪になって外へ広がる */
    cellNear(last.x, last.y, C * 3.6, function (k, d, a) {
      if (d < C * 1.3) { ax[k] = a; tip(k, a, true); }
      else { st[k] = 0; pr[k] = 0; ax[k] = a; acc[k] = 1; }
    });
    SFX.play('spawn');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== pid) return;
    if (!down) return;
    var p = pos(e), dist = Math.hypot(p.x - last.x, p.y - last.y);
    if (dist < C * 0.4) return;
    var dir = Math.atan2(p.y - last.y, p.x - last.x);
    var n = Math.ceil(dist / (C * 0.5));
    for (var s = 1; s <= n; s++) {
      cellNear(last.x + (p.x - last.x) * s / n, last.y + (p.y - last.y) * s / n, C * 1.1, function (k) {
        if (st[k] === 1 && acc[k] > 0.9) return;
        ax[k] = dir; tip(k, dir, true);
      });
    }
    last = p;
    SFX.play('move', 130);
  });
  function up(e) {
    if (e.pointerId !== pid) return;
    pid = null; down = false;
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  document.getElementById('k-speed').addEventListener('input', function () { speed = this.value / 100; });
  document.getElementById('k-rest').addEventListener('input', function () { restK = this.value / 100; });
  document.getElementById('k-stand').addEventListener('click', function () {
    for (var k = 0; k < N; k++) if (st[k] === 2 || st[k] === 1) { st[k] = 3; if (pr[k] === 0) pr[k] = 1; }
    SFX.play('click');
  });
  /* 共有リンクから開いたとき、復元された値を拾う */
  speed = document.getElementById('k-speed').value / 100;
  restK = document.getElementById('k-rest').value / 100;

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));   /* 最初の数フレームは負になることがある */
    lastT = now;
    step(dt, false);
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
