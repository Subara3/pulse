<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('balloons');

$pageName = 'balloons';
$pageTitle = 'BALLOONS - PULSE';
$pageDesc = '地面の杭に糸で結ばれた何十もの風船が浮かんでいる。風が吹くたびに束ごと傾いてとなりとぶつかり、ときどき糸がほどけた1つが空へ昇って、杭のところで新しい風船がふくらむ。押すといちばん近い風船が指のほうへ引かれて水色に光り、まわりの風船は押しのけられ、なぞると風船が指についてくる。';
$pageCanonical = 'https://pulse.subara3.com/balloons.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-wind">WIND</label><input type="range" id="k-wind" min="0" max="100" value="45"></div>
  <div class="ctl-row"><label for="k-lift">LIFT</label><input type="range" id="k-lift" min="0" max="100" value="50"></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;

  /* 風船 1 つ = 糸の節 S+1 個（0 が杭、S が風船）。Verlet で解く */
  var S = 8, MAXN = 170;
  var N = 0, scale = 1;
  var px = new Float32Array(MAXN * (S + 1)), py = new Float32Array(MAXN * (S + 1));
  var ox = new Float32Array(MAXN * (S + 1)), oy = new Float32Array(MAXN * (S + 1));
  var R = new Float32Array(MAXN), R0 = new Float32Array(MAXN), Z = new Float32Array(MAXN);
  var L = new Float32Array(MAXN), GLOW = new Float32Array(MAXN), FREE = new Uint8Array(MAXN);
  var AX = new Float32Array(MAXN), AY = new Float32Array(MAXN), GROW = new Float32Array(MAXN);
  var anchors = [], order = [];
  var wind = 0.45, lift = 0.5, windK = 130, time = 0, nextLoose = 6;
  var grab = -1, fx = 0, fy = 0, fvx = 0, fvy = 0, down = false;
  var FIXED = 1 / 60;

  function rnd(a, b) { return a + Math.random() * (b - a); }

  function place(i, ax, ay, len, r, spread) {
    AX[i] = ax; AY[i] = ay; L[i] = len; R0[i] = r; R[i] = r;
    var ang = -Math.PI / 2 + rnd(-spread, spread);
    var bx = ax + Math.cos(ang) * len, by = ay + Math.sin(ang) * len;
    for (var s = 0; s <= S; s++) {
      var k = i * (S + 1) + s, t = s / S;
      px[k] = ox[k] = ax + (bx - ax) * t;
      py[k] = oy[k] = ay + (by - ay) * t;
    }
    FREE[i] = 0; GLOW[i] = 0; GROW[i] = 1;
  }

  function newLen(r) { return rnd(0.34, 0.9) * H - r; }

  function alloc() {
    windK = 130 * Math.min(1, 1.3 * Math.pow(W / H, 1.5));   /* 縦長では糸が長いぶん、風を弱めて束が片側に寄りすぎないようにする */
    scale = Math.max(0.55, Math.min(1.25, Math.sqrt(W * H) / 960));
    var K = Math.max(2, Math.min(7, Math.round(W / 250)));
    anchors = [];
    for (var a = 0; a < K; a++) anchors.push({ x: (a + 0.5) / K * W + rnd(-0.12, 0.12) * W / K, y: H + 6 });
    var rAvg = 30 * scale;
    N = Math.max(30, Math.min(MAXN, Math.round((W < H ? 0.27 : 0.36) * W * H / (Math.PI * rAvg * rAvg))));
    for (var i = 0; i < N; i++) {
      var an = anchors[i % K];
      var r = rnd(22, 38) * scale;
      Z[i] = Math.random();
      place(i, an.x, an.y, newLen(r), r, 0.6);
    }
    order = [];
    for (var j = 0; j < N; j++) order.push(j);
    order.sort(function (p, q) { return Z[p] - Z[q]; });
    /* 開いた瞬間から落ち着いた束に見えるよう、先に少し回しておく */
    for (var n = 0; n < 200; n++) step(FIXED);
  }

  /* 風: ゆっくり向きを変える基調 + 横切っていく突風の帯 */
  function windAt(x, y) {
    var base = 0.35 * Math.sin(time * 0.11) + 0.2 * Math.sin(time * 0.047 + 1.3);
    var g = 0;
    for (var n = 0; n < 3; n++) {
      var c = ((time * (70 + n * 23) + n * 777) % (W + 900)) - 450;
      var d = (x - c) / (260 + n * 60);
      g += Math.exp(-d * d) * (n === 0 ? 1 : n === 1 ? -1 : Math.sin(time * 0.05)) * (0.6 + 0.4 * Math.sin(time * 0.3 + n));
    }
    var turb = 0.25 * Math.sin(y * 0.012 + time * 0.9) * Math.cos(x * 0.009 - time * 0.6);
    return (base + g + turb) * wind * windK;
  }

  function step(dt) {
    time += dt;
    var up = (40 + lift * 110);
    var dt2 = dt * dt;
    for (var i = 0; i < N; i++) {
      var b0 = i * (S + 1);
      if (GROW[i] < 1) { GROW[i] = Math.min(1, GROW[i] + dt * 0.6); R[i] = R0[i] * (0.25 + 0.75 * GROW[i]); }
      for (var s = FREE[i] ? 0 : 1; s <= S; s++) {
        var k = b0 + s;
        var vx = (px[k] - ox[k]), vy = (py[k] - oy[k]);
        var isB = s === S;
        var w = windAt(px[k], py[k]);
        var damp = isB ? 0.985 : 0.95;
        var ax = (w - vx / dt) * (isB ? 0.9 : 1.4);
        var ay = isB ? -up * (0.7 + 0.6 * R[i] / R0[i] * GROW[i]) : 25;
        /* 指でなぞった流れ */
        if (down) {
          var dx = px[k] - fx, dy = py[k] - fy, d2 = dx * dx + dy * dy, rr = 170 * scale + 40;
          if (d2 < rr * rr) {
            var f = 1 - Math.sqrt(d2) / rr;
            ax += (fvx - vx / dt) * f * 6; ay += (fvy - vy / dt) * f * 6;
            if (isB && Math.abs(fvx) + Math.abs(fvy) > 60) GLOW[i] = Math.max(GLOW[i], f * 0.9);
          }
        }
        ox[k] = px[k]; oy[k] = py[k];
        px[k] += vx * damp + ax * dt2;
        py[k] += vy * damp + ay * dt2;
      }
      if (i === grab) {
        var kb = b0 + S;
        px[kb] += (fx - px[kb]) * 0.22; py[kb] += (fy - py[kb]) * 0.22;
        GLOW[i] = 1;
      }
    }
    /* 糸の長さを保つ。杭は動かない、風船は重め */
    for (var it = 0; it < 5; it++) {
      for (var j = 0; j < N; j++) {
        var seg = L[j] / S, c0 = j * (S + 1);
        for (var q = 0; q < S; q++) {
          var a = c0 + q, bb = a + 1;
          var wa = (q === 0 && !FREE[j]) ? 0 : 1, wb = q + 1 === S ? 0.35 : 1;
          var ddx = px[bb] - px[a], ddy = py[bb] - py[a], dd = Math.sqrt(ddx * ddx + ddy * ddy) || 1e-4;
          if (dd < seg && q + 1 < S) continue;   /* 糸はたるめる */
          var diff = (dd - seg) / dd / (wa + wb);
          px[a] += ddx * diff * wa; py[a] += ddy * diff * wa;
          px[bb] -= ddx * diff * wb; py[bb] -= ddy * diff * wb;
        }
      }
      /* 風船どうしはぶつかって押し合う */
      for (var m = 0; m < N; m++) {
        var km = m * (S + 1) + S;
        for (var n = m + 1; n < N; n++) {
          var kn = n * (S + 1) + S;
          var ex = px[kn] - px[km], ey = py[kn] - py[km], rs = (R[m] + R[n]) * 0.9;
          if (ex > rs || ex < -rs || ey > rs || ey < -rs) continue;
          var e2 = ex * ex + ey * ey;
          if (e2 >= rs * rs || e2 < 1e-6) continue;
          var e = Math.sqrt(e2), push = (rs - e) / e * 0.5;
          px[km] -= ex * push; py[km] -= ey * push;
          px[kn] += ex * push; py[kn] += ey * push;
          if (GLOW[m] > 0.6 && GLOW[n] < 0.5) GLOW[n] = 0.5;
          else if (GLOW[n] > 0.6 && GLOW[m] < 0.5) GLOW[m] = 0.5;
        }
      }
    }
    for (var g = 0; g < N; g++) {
      var kg = g * (S + 1) + S;
      if (!FREE[g]) {
        if (py[kg] < R[g] + 4) py[kg] += (R[g] + 4 - py[kg]) * 0.3;
        if (px[kg] < R[g]) px[kg] += (R[g] - px[kg]) * 0.2;
        if (px[kg] > W - R[g]) px[kg] -= (px[kg] - W + R[g]) * 0.2;
      }
      if (g !== grab) GLOW[g] = Math.max(0, GLOW[g] - dt * 0.55);
      /* ほどけた風船は空の外まで昇ったら、杭で新しくふくらませ直す */
      if (FREE[g] && py[g * (S + 1)] < -40) reborn(g);
    }
  }

  function reborn(i) {
    var an = anchors[(Math.random() * anchors.length) | 0];
    var r = rnd(22, 38) * scale;
    place(i, an.x, an.y, newLen(r), r, 0.05);
    var b0 = i * (S + 1);
    for (var s = 1; s <= S; s++) { py[b0 + s] = oy[b0 + s] = an.y - s * 3; px[b0 + s] = ox[b0 + s] = an.x; }
    GROW[i] = 0; R[i] = R0[i] * 0.25;
    SFX.play('grow', 1500);
  }

  function loosen() {
    var best = -1;
    for (var t = 0; t < 12; t++) {
      var i = (Math.random() * N) | 0;
      if (!FREE[i] && i !== grab && GROW[i] >= 1) { best = i; break; }
    }
    if (best < 0) return;
    FREE[best] = 1;
    SFX.play('pop', 2000);
  }

  /* ---------------------------------------------------------- 描く */
  var BG = P.bg, DEEP = P.deep, LN = P.line, ST = P.steel, AC = P.accent;

  function smoothPath(b0, from) {
    ctx.moveTo(px[b0 + from], py[b0 + from]);
    for (var s = from + 1; s < S; s++) {
      var mx = (px[b0 + s] + px[b0 + s + 1]) / 2, my = (py[b0 + s] + py[b0 + s + 1]) / 2;
      ctx.quadraticCurveTo(px[b0 + s], py[b0 + s], mx, my);
    }
    ctx.lineTo(px[b0 + S], py[b0 + S]);
  }

  function draw() {
    P.fill(ctx, W, H, 1);
    P.grid(ctx, W, H, { alpha: 0.8 });
    /* 糸 */
    ctx.lineWidth = 1;
    ctx.strokeStyle = P.rgba(ST, 0.55);
    ctx.beginPath();
    for (var i = 0; i < N; i++) if (GLOW[i] < 0.3) smoothPath(i * (S + 1), 0);
    ctx.stroke();
    for (var j = 0; j < N; j++) {
      if (GLOW[j] < 0.3) continue;
      ctx.strokeStyle = P.rgba(P.mix(ST, AC, GLOW[j]), 0.5 + 0.4 * GLOW[j]);
      ctx.beginPath(); smoothPath(j * (S + 1), 0); ctx.stroke();
    }
    /* 杭 */
    ctx.fillStyle = P.rgba(LN, 0.7);
    for (var a = 0; a < anchors.length; a++) {
      ctx.beginPath(); ctx.arc(anchors[a].x, H - 3, 3, 0, Math.PI * 2); ctx.fill();
    }
    /* 風船（奥から） */
    for (var o = 0; o < N; o++) {
      var b = order[o], k = b * (S + 1) + S, r = R[b], z = Z[b], gl = GLOW[b];
      var tx = px[k] - px[k - 1], ty = py[k] - py[k - 1];
      var ang = Math.atan2(ty, tx) + Math.PI / 2;
      if (ang > Math.PI) ang -= Math.PI * 2;
      ang = Math.max(-0.55, Math.min(0.55, ang));   /* 糸がたるんでも風船は横倒しにしない */
      ctx.save();
      ctx.translate(px[k], py[k]);
      ctx.rotate(ang);
      ctx.translate(0, -r * 0.92);
      var body = P.mix(P.mix(BG, DEEP, 0.3 + 0.7 * z), AC, gl * 0.22);
      var edge = P.mix(LN, AC, gl);
      ctx.fillStyle = P.rgba(body, 1);
      ctx.beginPath(); ctx.ellipse(0, 0, r * 0.86, r, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = P.rgba(edge, 0.45 + 0.5 * z + 0.3 * gl);
      ctx.lineWidth = 1.1 + 0.5 * z;
      ctx.stroke();
      /* ふくらみを示す縦の線と、光の当たる細い弧 */
      ctx.lineWidth = 1;
      ctx.strokeStyle = P.rgba(P.mix(ST, AC, gl), 0.22 + 0.2 * z);
      ctx.beginPath(); ctx.ellipse(0, 0, r * 0.4, r * 0.98, 0, -Math.PI * 0.45, Math.PI * 0.45); ctx.stroke();
      ctx.strokeStyle = P.rgba(edge, 0.35 + 0.45 * z);
      ctx.beginPath(); ctx.ellipse(0, 0, r * 0.62, r * 0.74, 0, Math.PI * 1.08, Math.PI * 1.42); ctx.stroke();
      /* 結び目 */
      ctx.fillStyle = P.rgba(edge, 0.5 + 0.4 * z);
      ctx.beginPath();
      ctx.moveTo(0, r * 0.98); ctx.lineTo(-r * 0.12, r * 1.12); ctx.lineTo(r * 0.12, r * 1.12); ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  ctx = P.fit(canvas, function (w, h) { W = w; H = h; alloc(); });

  /* ---------------------------------------------------------- 操作 */
  var lastMove = 0, lx = 0, ly = 0;
  var pid = null;   /* 操作を始めた指。ほかの指の押す・動かす・離すは無視する */
  canvas.addEventListener('pointerdown', function (e) {
    if (pid !== null) return;
    pid = e.pointerId;
    down = true;
    fx = lx = e.clientX; fy = ly = e.clientY; fvx = fvy = 0; lastMove = performance.now();
    var best = -1, bd = Infinity;
    for (var i = 0; i < N; i++) {
      if (FREE[i]) continue;
      var k = i * (S + 1) + S, d = Math.hypot(px[k] - fx, py[k] - fy);
      if (d < bd) { bd = d; best = i; }
    }
    grab = best;
    /* まわりの風船を外へ押しのける */
    var rr = 150 * scale + 50;
    for (var j = 0; j < N; j++) {
      if (j === grab) continue;
      var kk = j * (S + 1) + S, dx = px[kk] - fx, dy = py[kk] - fy, d2 = Math.hypot(dx, dy);
      if (d2 < rr && d2 > 0.1) {
        var f = (1 - d2 / rr) * 14;
        ox[kk] = px[kk] - dx / d2 * f; oy[kk] = py[kk] - dy / d2 * f;
        GLOW[j] = Math.max(GLOW[j], 1 - d2 / rr);
      }
    }
    SFX.play('ripple');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== pid) return;
    if (!down) return;
    var now = performance.now(), dtm = Math.max(0.008, (now - lastMove) / 1000);
    var vx = (e.clientX - lx) / dtm, vy = (e.clientY - ly) / dtm;
    fvx = fvx * 0.6 + Math.max(-900, Math.min(900, vx)) * 0.4;
    fvy = fvy * 0.6 + Math.max(-900, Math.min(900, vy)) * 0.4;
    fx = lx = e.clientX; fy = ly = e.clientY; lastMove = now;
    SFX.play('move', 160);
  });
  function up(e) {
    if (e.pointerId !== pid) return;
    pid = null; down = false; grab = -1; fvx = fvy = 0;
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  var kw = document.getElementById('k-wind'), kl = document.getElementById('k-lift');
  kw.addEventListener('input', function () { wind = this.value / 100; });
  kl.addEventListener('input', function () { lift = this.value / 100; });
  wind = kw.value / 100; lift = kl.value / 100;

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now(), acc = 0;
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));   /* 最初の数フレームは負になることがある */
    lastT = now;
    if (down && now - lastMove > 80) { fvx *= 0.8; fvy *= 0.8; }
    acc += dt;
    var n = 0;
    while (acc >= FIXED && n < 3) { step(FIXED); acc -= FIXED; n++; }
    if (n === 3) acc = 0;
    nextLoose -= dt;
    if (nextLoose <= 0) { loosen(); nextLoose = rnd(6, 11); }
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
