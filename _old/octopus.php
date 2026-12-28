<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('octopus');

$pageName = 'octopus';
$pageTitle = 'OCTOPUS - PULSE';
$pageDesc = '大きなタコが8本の腕を伸ばして、海底の石を1つずつ探っていく。腕の先は巻いたりほどけたりしながら石の縁をたどり、しばらくすると次の石へ移る。押すと近くの腕が3本、水色に光って指のまわりに集まり、なぞると腕が指についてくる。';
$pageCanonical = 'https://pulse.subara3.com/octopus.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-speed">SPEED</label><input type="range" id="k-speed" min="0" max="100" value="45"></div>
  <div class="ctl-row"><label for="k-curl">CURL</label><input type="range" id="k-curl" min="0" max="100" value="55"></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, G = 1, ctx;      /* G = 画面の面積の平方根。体の大きさはこれで決める */

  /* 腕は短い節をつないだ鎖。節ごとの曲がり具合 a[i] だけを持ち、根元から足し合わせて形にする。
     先から 3 割ほど手前（節 E）が行き先を追い、その先は自分で巻く */
  var ARMS = 8, N = 36, E = 25;
  var arms = [], stones = [], ripples = [], waves = [], motes = [];
  var AL = 1, AW = 1, BR = 1;        /* 腕の長さ・根元の半幅・胴の半径 */
  var speed = 0.45, curl = 0.55, clock = 0;
  var body = { x: 0, y: 0, vx: 0, vy: 0, h: -1.2, tx: 0, ty: 0, next: 0, glow: 0 };
  var fx = 0, fy = 0, down = false, activeId = null, regrab = 0;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function wrap(a) { while (a > Math.PI) a -= 6.2832; while (a < -Math.PI) a += 6.2832; return a; }
  function halfW(s) { return AW * (Math.pow(1 - s, 1.15) * 0.94 + 0.06); }

  /* ---------------------------------------------------------- 用意 */
  function placeStones() {
    stones = [];
    var want = Math.round(9 + W * H / 52000), tries = 0;
    want = Math.min(34, want);
    while (stones.length < want && tries++ < 3000) {
      var r = G * (Math.random() < 0.35 ? rnd(0.04, 0.062) : rnd(0.018, 0.036));
      var x = rnd(-r * 0.3, W + r * 0.3), y = rnd(-r * 0.3, H + r * 0.3), ok = true;
      for (var i = 0; i < stones.length && ok; i++) {
        if (Math.hypot(stones[i].x - x, stones[i].y - y) < stones[i].r + r + G * 0.05) ok = false;
      }
      if (!ok) continue;
      /* 石の輪郭: 円を少しだけゆがませる */
      var pts = [], p1 = rnd(0, 6.28), p2 = rnd(0, 6.28), sq = rnd(0.72, 0.95), rot = rnd(0, 3.14);
      for (var k = 0; k < 28; k++) {
        var t = k / 28 * 6.2832, q = 1 + 0.07 * Math.sin(2 * t + p1) + 0.045 * Math.sin(3 * t + p2);
        var ex = Math.cos(t) * q, ey = Math.sin(t) * q * sq;
        pts.push(ex * Math.cos(rot) - ey * Math.sin(rot), ex * Math.sin(rot) + ey * Math.cos(rot));
      }
      stones.push({ x: x, y: y, hx: x, hy: y, r: r, pts: pts, busy: 0, rot: 0, lit: 0, tone: rnd(0.12, 0.34) });
    }
    motes = [];
    for (var m = 0; m < 70; m++) motes.push({ x: rnd(0, W), y: rnd(0, H), z: Math.random(), p: rnd(0, 6.28) });
  }

  function reset() {
    G = Math.sqrt(W * H);
    AL = Math.hypot(W, H) * 0.5;
    AW = G * 0.033; BR = G * 0.082;
    body.x = body.tx = W * 0.5; body.y = body.ty = H * 0.5; body.vx = body.vy = 0; body.next = 5;
    ripples = []; waves = []; down = false; activeId = null;
    placeStones();
    arms = [];
    for (var k = 0; k < ARMS; k++) {
      var m = {
        k: k, base: (k + 0.5) / ARMS * 6.2832, sg: Math.random() < 0.5 ? 1 : -1, side: 0,
        a: new Float32Array(N + 1), x: new Float32Array(N + 1), y: new Float32Array(N + 1), d: new Float32Array(N + 1),
        glow: new Float32Array(N + 1),
        tx: 0, ty: 0, gx: 0, gy: 0, stone: null, ang: 0, spin: 1, dwell: 0, ph: rnd(0, 6.28), hold: 0, lift: 0
      };
      m.side = m.sg;
      arms.push(m);
      pickStone(m);
      m.gx = m.tx; m.gy = m.ty;
    }
    /* 開いたときにはもう探っている形にしておく */
    for (var i = 0; i < 260; i++) simulate(0.033, true);
  }

  /* 次にさわる石。腕ごとに受け持ちの方角があり、横長でも縦長でも隅まで届くように画面の形に合わせる */
  function pickStone(m) {
    var best = null, bs = 1e9;
    for (var i = 0; i < stones.length; i++) {
      var s = stones[i];
      if (s === m.stone || s.x < 6 || s.y < 6 || s.x > W - 6 || s.y > H - 6) continue;
      var dx = s.x - body.x, dy = s.y - body.y, d = Math.hypot(dx, dy);
      if (d > AL * 0.6 || d < BR * 1.7) continue;
      var off = Math.abs(wrap(Math.atan2(dy / H, dx / W) - dirOf(m)));
      var sc = off * 2.2 - d / AL * 1.3 + s.busy * 1.5 + Math.random() * 0.8;
      if (sc < bs) { bs = sc; best = s; }
    }
    if (m.stone) m.stone.busy = Math.max(0, m.stone.busy - 1);
    m.stone = best;
    m.dwell = rnd(3.5, 8);
    if (best) {
      best.busy++;
      m.ang = Math.atan2(body.y - best.y, body.x - best.x) + rnd(-0.8, 0.8);
      m.spin = Math.random() < 0.5 ? 1 : -1;
      m.sg = m.spin;
    } else {
      var a = Math.atan2(Math.sin(m.base) * H, Math.cos(m.base) * W);
      m.tx = body.x + Math.cos(a) * AL * 0.45; m.ty = body.y + Math.sin(a) * AL * 0.45;
    }
  }
  function dirOf(m) { return wrap(m.base); }

  /* ---------------------------------------------------------- 動き */
  function simulate(dt, quiet) {
    var sp = 0.35 + speed * 1.45, t;
    clock += dt * sp; t = clock;

    /* 胴はときどき場所を変え、指があるとそちらへ少し寄る */
    body.next -= dt * sp;
    if (body.next <= 0) {
      body.next = rnd(7, 13);
      body.tx = W * rnd(0.34, 0.66); body.ty = H * rnd(0.36, 0.64);
    }
    var gx = body.tx, gy = body.ty;
    if (down) { gx = body.x + (fx - body.x) * 0.5; gy = body.y + (fy - body.y) * 0.5; }
    gx = Math.max(W * 0.2, Math.min(W * 0.8, gx)); gy = Math.max(H * 0.22, Math.min(H * 0.78, gy));
    var top = G * (down ? 0.16 : 0.03 * sp), ddx = gx - body.x, ddy = gy - body.y, dd = Math.hypot(ddx, ddy) + 0.01;
    var pulse = 0.65 + 0.35 * Math.sin(t * 1.5);
    var want = Math.min(top, dd * 0.8) * pulse;
    body.vx += (ddx / dd * want - body.vx) * Math.min(1, dt * 1.6);
    body.vy += (ddy / dd * want - body.vy) * Math.min(1, dt * 1.6);
    body.x += body.vx * dt; body.y += body.vy * dt;
    /* 頭は進む向きと反対へなびく */
    var aim = -1.25 + Math.sin(t * 0.13) * 0.9;
    if (Math.hypot(body.vx, body.vy) > G * 0.01) aim = Math.atan2(-body.vy, -body.vx);
    body.h += Math.max(-0.35, Math.min(0.35, wrap(aim - body.h))) * dt * (down ? 2 : 0.7);
    body.glow = Math.max(0, body.glow - dt * 0.7);

    /* 指が別の腕のほうへ移ったら、近い腕に持ち替える */
    if (down) { regrab -= dt; if (regrab <= 0) { regrab = 0.18; grab(); } }

    for (var k = 0; k < arms.length; k++) stepArm(arms[k], dt, sp, t, quiet);

    /* 腕の先にふれた石は少し押され、ゆっくり戻る */
    for (var i = 0; i < stones.length; i++) {
      var s = stones[i], px = 0, py = 0;
      for (var q = 0; q < arms.length; q++) {
        var m = arms[q];
        for (var j = E - 3; j <= N; j += 3) {
          var ex = s.x - m.x[j], ey = s.y - m.y[j], ed = Math.hypot(ex, ey) + 0.01, lim = s.r * 0.92;
          if (ed < lim) { px += ex / ed * (lim - ed); py += ey / ed * (lim - ed); }
        }
      }
      s.x += (px * 1.4 + (s.hx - s.x) * 0.25) * dt; s.y += (py * 1.4 + (s.hy - s.y) * 0.25) * dt;
      s.rot += (px - py) * dt * 0.012;
      s.lit = Math.max(0, s.lit - dt * 0.6);
    }
    for (var w = waves.length - 1; w >= 0; w--) { waves[w].t += dt; if (waves[w].t > 2.2) waves.splice(w, 1); }
    for (var r = ripples.length - 1; r >= 0; r--) { ripples[r].t += dt; if (ripples[r].t > 1.6) ripples.splice(r, 1); }
  }

  function stepArm(m, dt, sp, t, quiet) {
    var i, gain;
    if (m.hold) {
      /* 指のまわりに巻きつく: 腕ごとに少しずつ違う側へ回りこむ */
      var ra = Math.atan2(body.y - fy, body.x - fx) + (m.hold - 2) * 0.75 + Math.sin(t * 1.1 + m.ph) * 0.3;
      m.tx = fx + Math.cos(ra) * AW * 1.1; m.ty = fy + Math.sin(ra) * AW * 1.1;
      gain = 11;
    } else {
      gain = 4.5 * sp;
      m.dwell -= dt * sp;
      if (m.stone) {
        var st = m.stone;
        m.ang += m.spin * dt * sp * 0.38;
        var rr = st.r + AW * 0.35;
        m.tx = st.x + Math.cos(m.ang) * rr; m.ty = st.y + Math.sin(m.ang) * rr;
        if (Math.hypot(st.x - body.x, st.y - body.y) > AL * 0.72) m.dwell = 0;
      }
      if (m.dwell <= 0) { pickStone(m); if (!quiet && Math.random() < 0.5) SFX.play('move', 2600); }
    }
    /* 行き先そのものもなめらかに動かす（移る途中は持ち上がって弧を描く） */
    var fol = Math.min(1, dt * (m.hold ? 16 : 1.3 * sp));
    m.gx += (m.tx - m.gx) * fol; m.gy += (m.ty - m.gy) * fol;

    var ex = m.gx - m.x[E], ey = m.gy - m.y[E], el = Math.hypot(ex, ey) + 0.01;
    if (el > AL * 0.3) { ex *= AL * 0.3 / el; ey *= AL * 0.3 / el; }
    m.side += (m.sg - m.side) * Math.min(1, dt * 1.6);

    /* 腕の先が画面の外へ出たら、内側へ巻き戻す */
    var pad = AW * 0.8, ox = 0, oy = 0;
    if (m.x[N] < pad) ox = pad - m.x[N]; else if (m.x[N] > W - pad) ox = W - pad - m.x[N];
    if (m.y[N] < pad) oy = pad - m.y[N]; else if (m.y[N] > H - pad) oy = H - pad - m.y[N];
    var out = ox !== 0 || oy !== 0, inv2 = 9 * sp * dt / (AL * AL);
    if (out && !m.hold) {
      var cr = Math.cos(m.d[E]) * oy - Math.sin(m.d[E]) * ox;
      if (Math.abs(cr) > pad) m.sg = cr > 0 ? 1 : -1;
    }

    var inv = gain * dt / (AL * AL) * 0.32;
    for (i = 1; i <= N; i++) {
      var s = i / N;
      /* 根元から先へ波が伝わる */
      var wv = Math.sin(6.2832 * (s * 1.35 - t * 0.17) + m.ph) * (0.07 + 0.08 * s);
      var tail = s > 0.6 ? m.side * curl * (s - 0.6) * (1.5 + 0.55 * Math.sin(t * 0.7 + m.ph)) * 1.5 : 0;
      var rel = i <= E ? 0.6 * sp : 2.6;
      m.a[i] += (wv + tail - m.a[i]) * Math.min(1, dt * rel);
      if (i <= E) {
        var c = (m.x[E] - m.x[i - 1]) * ey - (m.y[E] - m.y[i - 1]) * ex;
        m.a[i] += c * inv;
      }
      if (out && i > 12) m.a[i] += ((m.x[N] - m.x[i - 1]) * oy - (m.y[N] - m.y[i - 1]) * ox) * inv2 * 1.6;
      var lim = 0.13 + 0.3 * s;
      if (m.a[i] > lim) m.a[i] = lim; else if (m.a[i] < -lim) m.a[i] = -lim;
    }
    /* となりの節となじませる */
    for (i = 2; i < N; i++) m.a[i] += ((m.a[i - 1] + m.a[i + 1]) * 0.5 - m.a[i]) * Math.min(0.5, dt * 5);

    solve(m);

    /* 指の近くの節は水色に光る */
    for (i = 0; i <= N; i++) {
      var g = 0;
      if (down) { var fd = Math.hypot(m.x[i] - fx, m.y[i] - fy) / (G * (m.hold ? 0.34 : 0.17)); if (fd < 1) g = (1 - fd) * 1.5; }
      if (g > 1) g = 1;
      m.glow[i] = g > m.glow[i] ? m.glow[i] + (g - m.glow[i]) * Math.min(1, dt * 14) : Math.max(g, m.glow[i] - dt * 0.8);
    }
  }

  function solve(m) {
    var ba = Math.atan2(Math.sin(m.base) * Math.pow(H / W, 0.35), Math.cos(m.base) * Math.pow(W / H, 0.35));
    var seg = AL / N, d = ba;
    m.x[0] = body.x + Math.cos(ba) * BR * 0.45; m.y[0] = body.y + Math.sin(ba) * BR * 0.45;
    m.d[0] = d;
    for (var i = 1; i <= N; i++) {
      d += m.a[i];
      m.d[i] = d;
      /* 先のほうほど節を詰める（細かく巻ける） */
      var l = seg * (1.22 - 0.44 * i / N);
      m.x[i] = m.x[i - 1] + Math.cos(d) * l; m.y[i] = m.y[i - 1] + Math.sin(d) * l;
    }
  }

  /* 肌の斑: ゆっくり流れる帯と、押したところから広がる輪で大きさが変わる */
  function skin(x, y) {
    var v = 0.5 + 0.5 * Math.sin(x / G * 9 + Math.sin(y / G * 7 + clock * 0.3) * 1.4 - clock * 0.55);
    return v * v;
  }
  function flash(x, y) {
    var g = 0;
    for (var w = 0; w < waves.length; w++) {
      var q = waves[w], d = (Math.hypot(x - q.x, y - q.y) - q.t * G * 0.62) / (G * 0.085);
      var v = Math.exp(-d * d) * (1 - q.t / 2.2);
      if (v > g) g = v;
    }
    return g;
  }

  /* ---------------------------------------------------------- 描く */
  var FILL = P.mix(P.bg, P.steel, 0.4), EDGE = P.mix(P.steel, P.line, 0.75);

  function drawFloor() {
    P.fill(ctx, W, H);
    P.grid(ctx, W, H, { alpha: 0.8 });
    /* 砂の筋 */
    ctx.lineWidth = 1;
    ctx.strokeStyle = P.rgba(P.steel, 0.2);
    ctx.beginPath();
    var gap = G * 0.043;
    for (var y = -gap; y < H + gap * 2; y += gap) {
      for (var x = 0; x <= W + 16; x += 16) {
        var yy = y + Math.sin(x / G * 5 + y / G * 3.1) * gap * 0.5 + Math.sin(x / G * 13 - y / G * 8 + clock * 0.12) * gap * 0.22;
        if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
    }
    ctx.stroke();
  }

  function stonePath(s, k, ox, oy) {
    var c = Math.cos(s.rot) * s.r * k, n = Math.sin(s.rot) * s.r * k, p = s.pts;
    ctx.beginPath();
    for (var i = 0; i <= 56; i += 2) {
      var j = i % 56, x = s.x + p[j] * c - p[j + 1] * n + ox, y = s.y + p[j] * n + p[j + 1] * c + oy;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
  }
  function drawStones() {
    for (var i = 0; i < stones.length; i++) {
      var s = stones[i], f = flash(s.x, s.y);
      stonePath(s, 1.04, s.r * 0.12, s.r * 0.2);
      ctx.fillStyle = P.rgba(P.deep, 0.55); ctx.fill();
      stonePath(s, 1, 0, 0);
      ctx.fillStyle = P.rgba(P.mix(P.bg, P.steel, s.tone), 1); ctx.fill();
      ctx.strokeStyle = P.rgba(P.mix(P.steel, P.accent, f), 0.85); ctx.lineWidth = 1.1; ctx.stroke();
      ctx.lineWidth = 0.8; ctx.strokeStyle = P.rgba(P.steel, 0.38);
      stonePath(s, 0.74, -s.r * 0.05, -s.r * 0.07); ctx.stroke();
      stonePath(s, 0.46, -s.r * 0.1, -s.r * 0.14); ctx.stroke();
    }
  }

  var LX = new Float32Array(N + 1), LY = new Float32Array(N + 1), RX = new Float32Array(N + 1), RY = new Float32Array(N + 1);
  function edges(m, ox, oy, grow) {
    for (var i = 0; i <= N; i++) {
      var d = i < N ? (m.d[i] + m.d[i + 1]) * 0.5 : m.d[N], w = halfW(i / N) + grow;
      var nx = -Math.sin(d) * w, ny = Math.cos(d) * w;
      LX[i] = m.x[i] + nx + ox; LY[i] = m.y[i] + ny + oy; RX[i] = m.x[i] - nx + ox; RY[i] = m.y[i] - ny + oy;
    }
  }
  function armPath() {
    ctx.beginPath(); ctx.moveTo(LX[0], LY[0]);
    var i;
    for (i = 1; i < N; i++) ctx.quadraticCurveTo(LX[i], LY[i], (LX[i] + LX[i + 1]) / 2, (LY[i] + LY[i + 1]) / 2);
    ctx.lineTo(LX[N], LY[N]); ctx.lineTo(RX[N], RY[N]);
    for (i = N - 1; i > 0; i--) ctx.quadraticCurveTo(RX[i], RY[i], (RX[i] + RX[i - 1]) / 2, (RY[i] + RY[i - 1]) / 2);
    ctx.lineTo(RX[0], RY[0]);
  }

  function drawArm(m) {
    var i;
    edges(m, G * 0.008, G * 0.014, 1.5); armPath();
    ctx.fillStyle = P.rgba(P.deep, 0.5); ctx.fill();
    edges(m, 0, 0, 0); armPath();
    ctx.fillStyle = P.rgba(FILL, 1); ctx.fill();
    /* 光っている節の塗り */
    for (i = 0; i < N; i++) {
      var g = m.glow[i];
      if (g < 0.03) continue;
      ctx.fillStyle = P.rgba(P.accent, g * 0.4);
      ctx.beginPath(); ctx.moveTo(LX[i], LY[i]); ctx.lineTo(LX[i + 1], LY[i + 1]); ctx.lineTo(RX[i + 1], RY[i + 1]); ctx.lineTo(RX[i], RY[i]); ctx.fill();
    }
    armPath(); ctx.strokeStyle = P.rgba(EDGE, 0.95); ctx.lineWidth = 1.3; ctx.stroke();
    /* 輪郭の光る部分だけ上からなぞる */
    ctx.lineWidth = 2;
    for (i = 0; i < N; i++) {
      if (m.glow[i] < 0.05) continue;
      ctx.strokeStyle = P.rgba(P.accent, m.glow[i]);
      ctx.beginPath(); ctx.moveTo(LX[i], LY[i]); ctx.lineTo(LX[i + 1], LY[i + 1]); ctx.moveTo(RX[i], RY[i]); ctx.lineTo(RX[i + 1], RY[i + 1]); ctx.stroke();
    }
    /* 吸盤: 巻く側に 2 列。先へ行くほど小さく詰まる */
    var s = 0.1, sd = m.side, n = 0;
    ctx.lineWidth = 1;
    while (s < 0.985) {
      var fi = s * N, j = Math.min(N - 1, fi | 0), u = fi - j, w = halfW(s);
      var x = m.x[j] + (m.x[j + 1] - m.x[j]) * u, y = m.y[j] + (m.y[j + 1] - m.y[j]) * u, d = m.d[j + 1];
      var off = sd * w * (n % 2 ? 0.66 : 0.18), r = w * 0.29 * Math.min(1, 0.35 + (s - 0.1) * 6);
      var qx = x - Math.sin(d) * off, qy = y + Math.cos(d) * off, gl = m.glow[j];
      if (r > 0.7) {
        ctx.beginPath(); ctx.arc(qx, qy, r, 0, 6.2832);
        ctx.fillStyle = P.rgba(gl > 0.05 ? P.mix(P.line, P.accent, gl * 0.7) : P.line, 0.2 + 0.4 * gl); ctx.fill();
        ctx.strokeStyle = P.rgba(gl > 0.05 ? P.mix(P.line, P.accent, gl * 0.5) : P.line, 0.85); ctx.stroke();
        if (r > 2) { ctx.fillStyle = P.rgba(P.deep, 0.75); ctx.beginPath(); ctx.arc(qx, qy, r * 0.42, 0, 6.2832); ctx.fill(); }
      }
      /* 反対側の背には斑 */
      var kx = x + Math.sin(d) * sd * w * 0.55, ky = y - Math.cos(d) * sd * w * 0.55, f = flash(kx, ky);
      var dr = w * (0.07 + 0.2 * skin(kx, ky) + 0.16 * f);
      if (dr > 0.5) { ctx.fillStyle = P.rgba(P.mix(P.line, P.accent, Math.min(1, f * 1.6)), 0.35 + 0.6 * f); ctx.beginPath(); ctx.arc(kx, ky, dr, 0, 6.2832); ctx.fill(); }
      s += (w * 0.36) / AL * 1.0 + 0.0022; n++;
    }
  }

  /* となり合う腕の根元に張った膜 */
  function drawWeb() {
    ctx.fillStyle = P.rgba(P.mix(P.bg, P.steel, 0.3), 0.92);
    ctx.strokeStyle = P.rgba(EDGE, 0.55); ctx.lineWidth = 1;
    for (var k = 0; k < arms.length; k++) {
      var a = arms[k], b = arms[(k + 1) % arms.length], w = 5;
      var mx = (a.x[w] + b.x[w]) / 2, my = (a.y[w] + b.y[w]) / 2;
      ctx.beginPath(); ctx.moveTo(body.x, body.y);
      for (var i = 0; i <= w; i++) ctx.lineTo(a.x[i], a.y[i]);
      ctx.quadraticCurveTo(mx * 0.62 + body.x * 0.38, my * 0.62 + body.y * 0.38, b.x[w], b.y[w]);
      for (i = w; i >= 0; i--) ctx.lineTo(b.x[i], b.y[i]);
      ctx.fill();
      ctx.beginPath(); ctx.moveTo(a.x[w], a.y[w]);
      ctx.quadraticCurveTo(mx * 0.62 + body.x * 0.38, my * 0.62 + body.y * 0.38, b.x[w], b.y[w]); ctx.stroke();
    }
  }

  /* 胴: 息をするようにふくらむ丸い頭と、両わきの目 */
  var SP = [];
  (function () { for (var i = 0; i < 150; i++) { var r = Math.sqrt((i + 0.5) / 150), a = i * 2.39996; SP.push(r * Math.cos(a), r * Math.sin(a)); } })();
  function mantle(k) {
    /* 首から頭の先へ。x が頭の先の向き */
    var br = 1 + 0.045 * Math.sin(clock * 1.5), L = BR * 2.35 * (2 - br) * k, w = BR * 1.02 * br * k, x0 = -BR * 0.75 * k;
    ctx.beginPath(); ctx.moveTo(x0, 0);
    ctx.bezierCurveTo(x0, -w * 0.95, BR * 0.1, -w * 0.62, BR * 0.45, -w * 0.86);
    ctx.bezierCurveTo(BR * 1.2, -w * 1.35, L, -w * 0.95, L, 0);
    ctx.bezierCurveTo(L, w * 0.95, BR * 1.2, w * 1.35, BR * 0.45, w * 0.86);
    ctx.bezierCurveTo(BR * 0.1, w * 0.62, x0, w * 0.95, x0, 0);
  }
  function drawBody() {
    ctx.save();
    ctx.translate(body.x + G * 0.01, body.y + G * 0.02); ctx.rotate(body.h);
    mantle(1.03); ctx.fillStyle = P.rgba(P.deep, 0.5); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(body.x, body.y); ctx.rotate(body.h);
    mantle(1); ctx.fillStyle = P.rgba(P.mix(P.bg, P.steel, 0.52), 1); ctx.fill();
    ctx.save(); ctx.clip();
    var c = Math.cos(body.h), n = Math.sin(body.h);
    for (var i = 0; i < SP.length; i += 2) {
      var x = BR * 0.95 + SP[i] * BR * 1.65, y = SP[i + 1] * BR * 1.12;
      var gx = body.x + x * c - y * n, gy = body.y + x * n + y * c, f = flash(gx, gy);
      ctx.fillStyle = P.rgba(P.mix(P.line, P.accent, Math.min(1, f * 1.6)), 0.28 + 0.6 * f);
      ctx.beginPath(); ctx.arc(x, y, BR * (0.018 + 0.055 * skin(gx, gy) + 0.04 * f), 0, 6.2832); ctx.fill();
    }
    ctx.restore();
    mantle(1); ctx.strokeStyle = P.rgba(P.line, 0.95); ctx.lineWidth = 1.6; ctx.stroke();
    for (var e = -1; e <= 1; e += 2) {
      var ey = e * BR * 0.6, ex = -BR * 0.02;
      ctx.beginPath(); ctx.arc(ex, ey, BR * 0.24, 0, 6.2832);
      ctx.fillStyle = P.rgba(P.mix(P.bg, P.steel, 0.75), 1); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(ex, ey, BR * 0.15, BR * 0.055, 0, 0, 6.2832);
      ctx.fillStyle = P.rgba(P.deep, 1); ctx.fill();
    }
    ctx.restore();
  }

  function draw() {
    drawFloor(); drawStones();
    for (var r = 0; r < ripples.length; r++) {
      var q = ripples[r], k = q.t / 1.6;
      ctx.strokeStyle = P.rgba(P.accent, (1 - k) * 0.5); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(q.x, q.y, G * 0.03 + k * G * 0.2, 0, 6.2832); ctx.stroke();
    }
    var i;
    drawWeb();
    for (i = 0; i < arms.length; i++) if (!arms[i].hold) drawArm(arms[i]);
    for (i = 0; i < arms.length; i++) if (arms[i].hold) drawArm(arms[i]);
    drawBody();
    /* 水中を漂う細かな粒 */
    for (i = 0; i < motes.length; i++) {
      var m = motes[i], x = (m.x + clock * (4 + m.z * 9)) % W, y = m.y + Math.sin(clock * 0.4 + m.p) * 8;
      ctx.fillStyle = P.rgba(P.line, 0.12 + m.z * 0.25);
      ctx.beginPath(); ctx.arc(x, y, 0.7 + m.z * 0.8, 0, 6.2832); ctx.fill();
    }
  }

  /* 状態をすべて宣言してから呼ぶ。P.fit はその場で一度コールバックを走らせる */
  ctx = P.fit(canvas, function (w, h) { W = w; H = h; reset(); });

  /* ---------------------------------------------------------- 操作 */
  function letGo(m) {
    m.hold = 0; m.dwell = rnd(0.4, 1.6);
    if (m.stone) { m.stone.busy = Math.max(0, m.stone.busy - 1); m.stone = null; }
    m.tx = m.gx; m.ty = m.gy;
  }
  function grab() {
    /* 指に近い 3 本が伸びてくる。いま届いている腕は少し優先して、行ったり来たりさせない */
    var fa = Math.atan2((fy - body.y) / H, (fx - body.x) / W);
    var o = arms.map(function (m) {
      var near = 1e9;
      for (var i = 6; i <= N; i += 3) near = Math.min(near, Math.hypot(m.x[i] - fx, m.y[i] - fy));
      return { m: m, s: Math.abs(wrap(fa - m.base)) * 0.7 + near / AL - (m.hold ? 0.35 : 0) };
    }).sort(function (p, q) { return p.s - q.s; });
    for (var i = 0; i < o.length; i++) {
      var m = o[i].m;
      if (i > 2) { if (m.hold) letGo(m); continue; }
      if (m.hold) continue;
      var c = Math.cos(m.d[E]) * (fy - m.y[E]) - Math.sin(m.d[E]) * (fx - m.x[E]);
      m.hold = i + 1; m.sg = c >= 0 ? 1 : -1;
    }
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (activeId !== null) return;
    activeId = e.pointerId; down = true; fx = e.clientX; fy = e.clientY;
    grab();
    waves.push({ x: fx, y: fy, t: 0 }); if (waves.length > 5) waves.shift();
    ripples.push({ x: fx, y: fy, t: 0 });
    SFX.play('ripple');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== activeId) return;
    fx = e.clientX; fy = e.clientY;
    SFX.play('move', 160);
  });
  function up(e) {
    if (e.pointerId !== activeId) return;
    activeId = null; down = false;
    for (var i = 0; i < arms.length; i++) if (arms[i].hold) letGo(arms[i]);
    SFX.play('pop', 300);
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  function read() {
    speed = document.getElementById('k-speed').value / 100;
    curl = document.getElementById('k-curl').value / 100;
  }
  document.getElementById('k-speed').addEventListener('input', read);
  document.getElementById('k-curl').addEventListener('input', read);
  read();   /* 共有リンクから開いたとき、復元された値を拾う */

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));   /* 最初の数フレームは負になることがある */
    lastT = now;
    simulate(dt * 0.5, false); simulate(dt * 0.5, false);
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
