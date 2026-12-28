<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('harp');

$pageName = 'harp';
$pageTitle = 'HARP - PULSE';
$pageDesc = '縦に張った何十本もの弦が、吹き抜ける風を受けてひとりでに震え、ふくらみとくびれが並んだ形で揺れる。押すといちばん近い弦が水色になって指のところまで引かれ、離すとはじかれて震え、なぞると指が横切った弦が次々にはじかれる。';
$pageCanonical = 'https://pulse.subara3.com/harp.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-wind">WIND</label><input type="range" id="k-wind" min="0" max="100" value="60"></div>
  <div class="ctl-row"><label for="k-ring">RING</label><input type="range" id="k-ring" min="0" max="100" value="55"></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;

  /* 弦 1 本 = 両端を留めた M 区間の点列。横ずれ y を 1 次元の波の式で動かす */
  var M = 48;
  var n = 0, gap = 24, maxPull = 40;
  var ax, ay, bx, by, freq, phase;   /* 弦ごとの上端・下端・基本の振動数 */
  var Y, V, ENV, glow;               /* 横ずれ・速さ・揺れ幅の包絡（n*(M+1)）・水色の残り */
  var lastOff;
  var gusts = [];
  var wind = 0.6, gamma = 0.75, T = 0;
  var held = -1, hu = 0.5, hd = 0;
  var activeId = null;

  function build() {
    var mx = Math.max(18, W * 0.06);
    gap = Math.max(18, Math.min(30, (W - 2 * mx) / 50 + 6));
    n = Math.max(12, Math.round((W - 2 * mx) / gap) + 1);
    gap = (W - 2 * mx) / (n - 1);
    maxPull = Math.max(26, Math.min(64, gap * 2.2));
    ax = new Float32Array(n); ay = new Float32Array(n);
    bx = new Float32Array(n); by = new Float32Array(n);
    freq = new Float32Array(n); phase = new Float32Array(n);
    Y = new Float32Array(n * (M + 1)); V = new Float32Array(n * (M + 1));
    ENV = new Float32Array(n * (M + 1));
    glow = new Float32Array(n); lastOff = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var u = n > 1 ? i / (n - 1) : 0.5;
      ax[i] = mx + u * (W - 2 * mx);
      /* 上の横木は左が高く右へ下がりながら、ゆるく波打つ。右ほど弦が短い */
      ay[i] = H * (0.05 + 0.2 * u + 0.05 * Math.sin(u * Math.PI * 1.6));
      bx[i] = ax[i] - W * 0.025 * (0.5 - u);
      by[i] = H * (0.95 - 0.03 * u);
      freq[i] = 0.9 * Math.pow(2.3, u) * (0.97 + Math.random() * 0.06);
      phase[i] = Math.random() * 6.283;
    }
    /* 開いたときからいくつかの弦が鳴っている */
    for (var j = 0; j < n; j++) if (Math.random() < 0.35) pluck(j, 0.2 + Math.random() * 0.6, (Math.random() - 0.5) * gap * 1.2, false);
    gusts.length = 0;
    for (var g0 = 0; g0 < 3; g0++) { var G0 = newGust(true); G0.x = W * (0.18 + 0.32 * g0); gusts.push(G0); }
    held = -1;
  }

  function newGust(mid) {
    var dir = Math.random() < 0.5 ? 1 : -1;
    var w = W * (0.12 + Math.random() * 0.16);
    return {
      x: mid ? W * (0.3 + Math.random() * 0.4) : (dir > 0 ? -w : W + w),
      vx: dir * W * (0.035 + Math.random() * 0.04),
      w: w, m: 1 + Math.floor(Math.random() * 3), age: mid ? 3 : 0, life: 9 + Math.random() * 6
    };
  }

  /* 三角形に引いた形を置いて放す（はじく） */
  function tri(t, k) {
    var k0 = Math.max(1, Math.min(M - 1, Math.round(t * M)));
    return k <= k0 ? k / k0 : (M - k) / (M - k0);
  }
  function pluck(i, t, d, lit) {
    if (i < 0 || i >= n) return;
    var o = i * (M + 1);
    for (var k = 0; k <= M; k++) { Y[o + k] = tri(t, k) * d; V[o + k] = 0; }
    if (lit) glow[i] = Math.max(glow[i], 0.85);
  }

  /* 今の揺れを消さずに、三角形の向きに速さだけ足す */
  function nudge(i, t, d) {
    if (i < 0 || i >= n || i === held) return;
    var o = i * (M + 1);
    for (var k = 1; k < M; k++) V[o + k] += tri(t, k) * d * 6;
  }

  /* 指の位置が弦 i の静止線からどれだけ横にずれているか */
  var offT = 0;
  function offset(i, px, py) {
    var t = (py - ay[i]) / (by[i] - ay[i]);
    t = Math.max(0.05, Math.min(0.95, t));
    offT = t;
    return px - (ax[i] + (bx[i] - ax[i]) * t);
  }

  function step(dt) {
    var sub = Math.max(1, Math.ceil(dt * 2 * freq[n - 1] * M * 1.3));
    var h = dt / sub, M2 = M * M, nu = 0.0015;
    for (var s = 0; s < sub; s++) {
      T += h;
      for (var i = 0; i < n; i++) {
        var o = i * (M + 1);
        if (i === held) {
          var a = Math.min(1, h * 22);
          for (var k = 1; k < M; k++) { Y[o + k] += (tri(hu, k) * hd - Y[o + k]) * a; V[o + k] = 0; }
          continue;
        }
        var c = 2 * freq[i], c2 = c * c * M2;
        /* 風: 弦の揺れの形（m 番目の節の並び）に合わせた周期で押す。共鳴して、ふくらみとくびれが育つ */
        var F = 0, m = 1;
        for (var g = 0; g < gusts.length; g++) {
          var G = gusts[g], dx = (ax[i] - G.x) / G.w;
          var e = Math.exp(-dx * dx) * Math.sin(Math.PI * Math.min(1, G.age / G.life));
          if (e > F) { F = e; m = G.m; }
        }
        var om = 2 * Math.PI * freq[i] * m;
        var drive = F * wind * gap * 2.6 * gamma * om * Math.sin(om * T + phase[i]);
        for (var k2 = 1; k2 < M; k2++) {
          var q = o + k2;
          var lap = Y[q - 1] - 2 * Y[q] + Y[q + 1];
          var lv = V[q - 1] - 2 * V[q] + V[q + 1];
          V[q] += h * (c2 * lap - gamma * V[q] + nu * M2 * lv + drive * Math.sin(m * Math.PI * k2 / M));
        }
        for (var k3 = 1; k3 < M; k3++) Y[o + k3] += h * V[o + k3];
      }
    }
  }

  /* 状態をすべて宣言してから呼ぶ。P.fit はその場で一度コールバックを走らせる */
  ctx = P.fit(canvas, function (w, h) { W = w; H = h; build(); });

  /* ---------------------------------------------------------- 描く */
  function frameLine(xs, ys, w, a) {
    ctx.strokeStyle = P.rgba(P.steel, a);
    ctx.lineWidth = w;
    ctx.beginPath();
    for (var i = 0; i < n; i++) { if (i) ctx.lineTo(xs[i], ys[i]); else ctx.moveTo(xs[i], ys[i]); }
    ctx.stroke();
  }

  function draw(dt) {
    P.fill(ctx, W, H, 1);
    P.grid(ctx, W, H, { step: 32, major: 4, alpha: 0.8 });

    /* 上の横木と下の響板: 弦の端をつなぐ二重線 */
    var ay2 = new Float32Array(n), by2 = new Float32Array(n);
    for (var i = 0; i < n; i++) { ay2[i] = ay[i] - 7; by2[i] = by[i] + 7; }
    frameLine(ax, ay2, 1, 0.55); frameLine(ax, ay, 1.4, 0.7);
    frameLine(bx, by, 1.4, 0.7); frameLine(bx, by2, 1, 0.55);

    var dec = Math.exp(-dt * 2.2);
    for (var s = 0; s < n; s++) {
      var o = s * (M + 1), gl = glow[s];
      glow[s] = s === held ? 1 : gl * Math.exp(-dt * 0.9);
      var col = P.mix(P.line, P.accent, Math.min(1, gl));
      /* 揺れ幅の包絡を薄く塗る。ふくらみとくびれが帯になって見える */
      var amp = 0;
      for (var k = 0; k <= M; k++) {
        var e = Math.abs(Y[o + k]);
        ENV[o + k] = Math.max(e, ENV[o + k] * dec);
        if (ENV[o + k] > amp) amp = ENV[o + k];
      }
      if (amp > 0.6) {
        ctx.fillStyle = P.rgba(P.mix(P.steel, P.accent, Math.min(1, gl)), 0.1 + 0.08 * Math.min(1, gl));
        ctx.beginPath();
        for (var k1 = 0; k1 <= M; k1++) {
          var t1 = k1 / M;
          var x1 = ax[s] + (bx[s] - ax[s]) * t1 + ENV[o + k1], y1 = ay[s] + (by[s] - ay[s]) * t1;
          if (k1) ctx.lineTo(x1, y1); else ctx.moveTo(x1, y1);
        }
        for (var k2 = M; k2 >= 0; k2--) {
          var t2 = k2 / M;
          ctx.lineTo(ax[s] + (bx[s] - ax[s]) * t2 - ENV[o + k2], ay[s] + (by[s] - ay[s]) * t2);
        }
        ctx.fill();
        /* 揺れの幅を細い弦の束で見せる。隣の束と重なったところに網目が出る */
        ctx.strokeStyle = P.rgba(P.mix(P.line, P.accent, Math.min(1, gl)), 0.3 * Math.min(1, amp / (gap * 0.25)));
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        for (var f = -4; f <= 4; f++) {
          if (!f) continue;
          for (var k4 = 0; k4 <= M; k4 += 2) {
            var t4 = k4 / M, x4 = ax[s] + (bx[s] - ax[s]) * t4 + ENV[o + k4] * f / 4, y4 = ay[s] + (by[s] - ay[s]) * t4;
            if (k4) ctx.lineTo(x4, y4); else ctx.moveTo(x4, y4);
          }
        }
        ctx.stroke();
      }
      /* 弦そのもの */
      ctx.strokeStyle = P.rgba(col, 0.62 + 0.3 * Math.min(1, amp / gap + gl));
      ctx.lineWidth = 1 + 0.6 * Math.min(1, gl);
      ctx.beginPath();
      for (var k3 = 0; k3 <= M; k3++) {
        var t3 = k3 / M;
        var x3 = ax[s] + (bx[s] - ax[s]) * t3 + Y[o + k3], y3 = ay[s] + (by[s] - ay[s]) * t3;
        if (k3) ctx.lineTo(x3, y3); else ctx.moveTo(x3, y3);
      }
      ctx.stroke();
      /* 端の留め具 */
      ctx.fillStyle = P.rgba(P.steel, 0.9);
      ctx.beginPath(); ctx.arc(ax[s], ay[s], 2.2, 0, 6.283); ctx.fill();
      ctx.beginPath(); ctx.arc(bx[s], by[s], 2.2, 0, 6.283); ctx.fill();
    }
  }

  /* ---------------------------------------------------------- 操作 */
  function allOffsets(px, py) { for (var i = 0; i < n; i++) lastOff[i] = offset(i, px, py); }

  function release() {
    if (held < 0) return;
    glow[held] = 1;
    held = -1;
    SFX.play('tick', 70);
  }

  canvas.addEventListener('pointerdown', function (e) {
    if (activeId !== null) return;
    activeId = e.pointerId;
    canvas.setPointerCapture(e.pointerId);
    var px = e.clientX, py = e.clientY, best = -1, bd = 1e9, bt = 0.5;
    for (var i = 0; i < n; i++) {
      var d = offset(i, px, py);
      if (Math.abs(d) < Math.abs(bd)) { bd = d; best = i; bt = offT; }
    }
    if (best >= 0) {
      held = best; hu = bt; hd = Math.max(-maxPull, Math.min(maxPull, bd));
      if (Math.abs(hd) < gap * 0.8) hd = (hd < 0 ? -1 : 1) * gap * 0.8;   /* 弦の真上を押しても、引かれたのが見える */
      glow[best] = 1;
      /* 両隣の弦も小さく震える */
      for (var j = 1; j <= 3; j++) {
        pluck(best - j, bt, -gap * 0.5 / j, true);
        pluck(best + j, bt, gap * 0.5 / j, true);
      }
    }
    allOffsets(px, py);
    SFX.play('spawn');
  });

  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== activeId) return;
    var px = e.clientX, py = e.clientY;
    if (held >= 0) {
      var d = offset(held, px, py);
      hu = offT;
      if (Math.abs(d) > maxPull) release(); else hd = d;
    }
    /* 指が横切った弦: いちばん近いものをつかみ、残りははじく */
    var grab = -1, gd = 1e9, gt = 0.5;
    for (var i = 0; i < n; i++) {
      if (i === held) { lastOff[i] = offset(i, px, py); continue; }
      var o = offset(i, px, py), t = offT;
      if (o * lastOff[i] < 0) {
        if (held < 0 && Math.abs(o) < Math.abs(gd)) {
          if (grab >= 0) pluck(grab, gt, (gd < 0 ? -1 : 1) * gap * 0.7, true);
          grab = i; gd = o; gt = t;
        } else {
          pluck(i, t, (o < 0 ? -1 : 1) * gap * 0.7, true);
        }
        SFX.play('tick', 70);
      }
      lastOff[i] = o;
    }
    if (grab >= 0) { held = grab; hu = gt; hd = gd; glow[grab] = 1; }
  });

  function up(e) {
    if (e.pointerId !== activeId) return;
    activeId = null;
    release();
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  function readWind() { wind = document.getElementById('k-wind').value / 100; }
  function readRing() { gamma = 0.25 + (1 - document.getElementById('k-ring').value / 100) * 1.1; }
  document.getElementById('k-wind').addEventListener('input', readWind);
  document.getElementById('k-ring').addEventListener('input', readRing);
  /* 共有リンクから開いたとき、復元された値を拾う */
  readWind(); readRing();

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now(), gustAcc = 0, flick = 1.5;
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));   /* 最初の数フレームは負になることがある */
    lastT = now;
    for (var g = gusts.length - 1; g >= 0; g--) {
      var G = gusts[g];
      G.age += dt; G.x += G.vx * dt;
      if (G.age > G.life) gusts.splice(g, 1);
    }
    gustAcc += dt * (0.2 + wind * 0.5);
    if (gusts.length < 5 && gustAcc > 1) {
      gustAcc = 0;
      gusts.push(newGust(false));
      if (wind > 0.05) SFX.play('ripple', 3000);
    }
    /* ときどき 1 本が小さくはじかれる */
    flick -= dt * (0.3 + wind);
    if (flick < 0) {
      flick = 1 + Math.random() * 1.5;
      nudge(Math.floor(Math.random() * n), 0.15 + Math.random() * 0.7, (Math.random() - 0.5) * gap * 0.9);
    }
    step(dt);
    draw(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
