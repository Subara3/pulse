<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('rake');

$pageName = 'rake';
$pageTitle = 'RAKE - PULSE';
$pageDesc = '白い砂に平行な筋が引かれ、石のまわりでは筋が何重もの輪になってよけている。熊手がゆっくり往復しながら、通ったあとの筋をまっすぐや波の形に引き直していく。押すとそこに石が置かれて水色の輪ができ、まわりの筋がよけて曲がり、なぞると石が指についてきて筋もいっしょに曲がる。';
$pageCanonical = 'https://pulse.subara3.com/rake.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-pace">PACE</label><input type="range" id="k-pace" min="0" max="100" value="50"></div>
  <div class="ctl-row"><label for="k-rings">RINGS</label><input type="range" id="k-rings" min="0" max="100" value="40"></div>
  <div class="ctl-btns"><button type="button" id="k-clear">CLEAR</button></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;

  /* 砂の筋は「場」の等高線として引く。
     筋 = 基本の形（まっすぐ・波）に、石ごとの円柱まわりの流れ（二重湧き出し）を足した値の等高線。
     石のすぐまわりは、石の縁からの距離の等高線（輪）に切り替える。 */
  var S = 10, CS = 6, M = 400;            /* 筋の間隔・格子の目・画面の短辺 */
  var cols = 0, rows = 0;
  var Fo, Fn, Fr, Ni;                      /* 角ごと: 古い筋 / 新しい筋 / 輪 / いちばん近い石 */
  var stones = [];
  var patO = null, patN = null;            /* 熊手が通る前 / 通ったあと */
  var front = 0, dir = 1, pace = 0.5, nR = 4;
  var grain = null;
  var activeId = null, grab = -1, tx = 0, ty = 0;
  var lastKind = -1;

  function rnd(a, b) { return a + Math.random() * (b - a); }

  function randPattern() {
    var kind;
    do { kind = Math.floor(Math.random() * 3); } while (kind === lastKind);
    lastKind = kind;
    var p = { amp: 0, k: 0, ph: rnd(0, 6.28), tilt: 0, off: Math.random() };
    if (kind === 0) { p.tilt = rnd(-0.07, 0.07); }
    else if (kind === 1) { p.amp = S * rnd(0.7, 1.5); p.k = 6.2832 / (M * rnd(0.22, 0.45)); }
    else { p.amp = S * rnd(2.4, 4); p.k = 6.2832 / (M * rnd(0.8, 1.4)); p.tilt = rnd(-0.04, 0.04); }
    return p;
  }
  function base(p, x, y) {
    return y + p.amp * Math.sin(x * p.k + p.ph) + p.tilt * (x - W * 0.5) + p.off * S;
  }

  function makeStone(x, y, r, user) {
    return { x: x, y: y, r: r, sc: user ? 0.35 : 1, to: 1, glow: user ? 1 : 0, user: user,
             a: rnd(0, 6.28), b: rnd(0, 6.28), born: performance.now() };
  }
  function edge(st, ang) {
    return st.r * st.sc * (1 + 0.13 * Math.sin(3 * ang + st.a) + 0.07 * Math.sin(5 * ang + st.b));
  }

  function init() {
    M = Math.min(W, H);
    S = Math.max(9, Math.min(13, M / 64));
    CS = S * 0.7;
    cols = Math.ceil(W / CS) + 1; rows = Math.ceil(H / CS) + 1;
    var n = (cols + 1) * (rows + 1);
    Fo = new Float32Array(n); Fn = new Float32Array(n); Fr = new Float32Array(n); Ni = new Int8Array(n);
    /* 石: 大小の 2 つを寄せ、1 つを離して置く */
    var tall = H > W;
    stones = [
      makeStone(W * (tall ? 0.38 : 0.3), H * (tall ? 0.3 : 0.42), M * 0.075, false),
      makeStone(W * (tall ? 0.6 : 0.39), H * (tall ? 0.38 : 0.62), M * 0.042, false),
      makeStone(W * (tall ? 0.55 : 0.72), H * (tall ? 0.72 : 0.5), M * 0.06, false)
    ];
    grab = -1;
    if (!patO) { patO = { amp: 0, k: 0, ph: 0, tilt: 0, off: 0.3 }; lastKind = 0; patN = randPattern(); }
    front = dir > 0 ? W * 0.32 : W * 0.68;
    /* 砂の粒: 一度だけ点を打っておく */
    grain = document.createElement('canvas');
    grain.width = Math.max(1, Math.round(W)); grain.height = Math.max(1, Math.round(H));
    var g = grain.getContext('2d');
    for (var i = 0, cnt = Math.round(W * H / 55); i < cnt; i++) {
      g.fillStyle = P.rgba(Math.random() < 0.5 ? P.line : P.steel, rnd(0.03, 0.09));
      g.fillRect(Math.random() * W, Math.random() * H, 1, 1);
    }
  }

  /* 場を角ごとに計算する */
  function field() {
    var Z = nR * S, n = stones.length, k, st;
    for (k = 0; k < n; k++) {
      st = stones[k];
      st.R = st.r * st.sc * 1.05 + Z + S * 0.35;
      st.bo = base(patO, st.x, st.y);
      st.bn = base(patN, st.x, st.y);
    }
    var idx = 0;
    for (var j = 0; j <= rows; j++) {
      var y = j * CS;
      for (var i = 0; i <= cols; i++, idx++) {
        var x = i * CS;
        var bo = base(patO, x, y), bn = base(patN, x, y), so = bo, sn = bn, rmin = 1e9, ni = -1;
        for (k = 0; k < n; k++) {
          st = stones[k];
          if (st.sc < 0.02) continue;
          var dx = x - st.x, dy = y - st.y, d2 = dx * dx + dy * dy, R2 = st.R * st.R;
          var f = R2 / (d2 > R2 ? d2 : R2);
          so -= (bo - st.bo) * f; sn -= (bn - st.bn) * f;
          var d = Math.sqrt(d2), rho;
          if (d < st.R * 1.4) rho = d - edge(st, Math.atan2(dy, dx));
          else rho = d - st.r * st.sc;
          if (rho < rmin) { rmin = rho; ni = k; }
        }
        Fo[idx] = so / S; Fn[idx] = sn / S; Fr[idx] = rmin / S - 0.6; Ni[idx] = ni;
      }
    }
  }

  /* 1 つの目に、値 a b c d（左上・右上・右下・左下）の整数の等高線を足す */
  function cell(path, x, y, a, b, c, d, lo, hi) {
    var mn = Math.min(a, b, c, d), mx = Math.max(a, b, c, d);
    var L0 = Math.max(Math.ceil(mn), lo), L1 = Math.min(Math.floor(mx), hi);
    for (var L = L0; L <= L1; L++) {
      var px = [], py = [];
      if ((a - L) * (b - L) < 0) { px.push(x + CS * (L - a) / (b - a)); py.push(y); }
      if ((b - L) * (c - L) < 0) { px.push(x + CS); py.push(y + CS * (L - b) / (c - b)); }
      if ((d - L) * (c - L) < 0) { px.push(x + CS * (L - d) / (c - d)); py.push(y + CS); }
      if ((a - L) * (d - L) < 0) { px.push(x); py.push(y + CS * (L - a) / (d - a)); }
      if (px.length >= 2) { path.moveTo(px[0], py[0]); path.lineTo(px[1], py[1]); }
      if (px.length === 4) { path.moveTo(px[2], py[2]); path.lineTo(px[3], py[3]); }
    }
  }

  function wob(y) { return 7 * Math.sin(y * 0.021 + front * 0.004); }

  var paths = [];
  function bucket(b) { return paths[b] || (paths[b] = new Path2D()); }

  function draw() {
    P.fill(ctx, W, H, 1);
    ctx.drawImage(grain, 0, 0, W, H);
    paths = [];
    var C1 = cols + 1, Zl = nR - 0.6 + 0.4, span = W * 0.4;
    for (var j = 0; j < rows; j++) {
      var y = j * CS, cy = y + CS * 0.5, fw = front + wob(cy);
      for (var i = 0; i < cols; i++) {
        var x = i * CS, cx = x + CS * 0.5;
        var k0 = j * C1 + i, k1 = k0 + 1, k2 = k0 + C1 + 1, k3 = k0 + C1;
        var raked = dir > 0 ? cx < fw : cx > fw;
        var fresh = raked ? Math.max(0, 1 - Math.abs(cx - fw) / span) : 0;
        var b = raked ? 1 + Math.min(3, Math.floor(fresh * 4)) : 0;
        var r0 = Fr[k0], r1 = Fr[k1], r2 = Fr[k2], r3 = Fr[k3];
        var rmx = Math.max(r0, r1, r2, r3), rmn = Math.min(r0, r1, r2, r3);
        if (rmx < Zl) {
          if (rmx < -0.6) continue;                       /* 石の中 */
          var s = stones[Ni[k0]];
          var bb = (s && s.glow > 0.03) ? 5 + Ni[k0] : b;
          cell(bucket(bb), x, y, r0, r1, r2, r3, 0, nR - 1);
        } else if (rmn >= Zl) {
          var F = raked ? Fn : Fo;
          cell(bucket(b), x, y, F[k0], F[k1], F[k2], F[k3], -1e9, 1e9);
        }
      }
    }
    ctx.lineWidth = 1;
    ctx.lineCap = 'butt';
    var NEW = [0.5, 0.62, 0.75, 0.9];
    for (var n = 0; n < paths.length; n++) {
      if (!paths[n]) continue;
      if (n === 0) ctx.strokeStyle = P.rgba(P.steel, 0.62);
      else if (n <= 4) ctx.strokeStyle = P.rgba(P.line, NEW[n - 1]);
      else {
        var st = stones[n - 5];
        ctx.strokeStyle = P.rgba(P.mix(P.line, P.accent, st ? Math.min(1, st.glow * 1.3) : 0), 0.9);
      }
      ctx.stroke(paths[n]);
    }
    drawRake();
    for (var q = 0; q < stones.length; q++) drawStone(stones[q]);
  }

  /* 熊手: 筋の切りかわる位置に細い柄と歯を引く */
  function drawRake() {
    ctx.strokeStyle = P.rgba(P.line, 0.32);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var y = 0; y <= H + 8; y += 8) {
      var x = front + wob(y) + dir * 3;
      if (y === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.strokeStyle = P.rgba(P.line, 0.5);
    ctx.beginPath();
    for (var t = S * 0.5; t < H; t += S) {
      var xx = front + wob(t) + dir * 3;
      ctx.moveTo(xx, t); ctx.lineTo(xx + dir * 6, t);
    }
    ctx.stroke();
  }

  function stonePath(st, ox, oy) {
    ctx.beginPath();
    for (var i = 0; i <= 32; i++) {
      var a = i / 32 * 6.2832, r = edge(st, a);
      var px = st.x + ox + Math.cos(a) * r, py = st.y + oy + Math.sin(a) * r * 0.92;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
  function drawStone(st) {
    if (st.sc < 0.03) return;
    stonePath(st, 3, 4);
    ctx.fillStyle = P.rgba(P.deep, 0.6); ctx.fill();
    stonePath(st, 0, 0);
    ctx.fillStyle = P.rgba(P.deep, 1); ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = P.rgba(P.steel, 0.3);
    ctx.lineWidth = 1;
    ctx.beginPath();
    var r = st.r * st.sc * 1.3;
    for (var h = -r * 2; h < r * 2; h += 5) { ctx.moveTo(st.x + h - r, st.y + r); ctx.lineTo(st.x + h + r, st.y - r); }
    ctx.stroke();
    ctx.restore();
    stonePath(st, 0, 0);
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = P.rgba(P.mix(P.line, P.accent, Math.min(1, st.glow * 1.3)), 0.85);
    ctx.stroke();
  }

  /* 状態をすべて宣言してから呼ぶ */
  ctx = P.fit(canvas, function (w, h) { W = w; H = h; init(); });

  /* ---------------------------------------------------------- 操作 */
  function hit(x, y) {
    var best = -1, bd = 1e9;
    for (var i = 0; i < stones.length; i++) {
      var st = stones[i];
      if (st.to === 0) continue;
      var d = Math.hypot(x - st.x, y - st.y) - st.r * st.sc;
      if (d < 14 && d < bd) { bd = d; best = i; }
    }
    return best;
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (activeId !== null) return;
    activeId = e.pointerId;
    var x = e.clientX, y = e.clientY;
    tx = x; ty = y;
    grab = hit(x, y);
    if (grab < 0) {
      var users = stones.filter(function (s) { return s.user && s.to > 0; });
      if (users.length >= 3) users[0].to = 0;            /* いちばん古い石を砂に沈める */
      stones.push(makeStone(x, y, M * rnd(0.035, 0.055), true));
      grab = stones.length - 1;
      SFX.play('spawn');
    } else {
      SFX.play('tick');
    }
    stones[grab].glow = 1;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== activeId || grab < 0) return;
    tx = e.clientX; ty = e.clientY;
    SFX.play('move', 160);
  });
  function up(e) {
    if (e.pointerId !== activeId) return;
    activeId = null; grab = -1;
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  function readPace() { pace = document.getElementById('k-pace').value / 100; }
  function readRings() { nR = 2 + Math.round(document.getElementById('k-rings').value / 100 * 5); }
  document.getElementById('k-pace').addEventListener('input', readPace);
  document.getElementById('k-rings').addEventListener('input', readRings);
  document.getElementById('k-clear').addEventListener('click', function () {
    for (var i = 0; i < stones.length; i++) if (stones[i].user) stones[i].to = 0;
    grab = -1;
    SFX.play('click');
  });
  readPace(); readRings();

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));
    lastT = now;
    var T = 28 - pace * 18;
    var prev = front;
    front += dir * (W + 80) / T * dt;
    if ((dir > 0 && front > W + 40) || (dir < 0 && front < -40)) {
      patO = patN; patN = randPattern(); dir = -dir;
      front = dir > 0 ? -40 : W + 40;
      prev = front;
    }
    for (var i = stones.length - 1; i >= 0; i--) {
      var st = stones[i];
      st.sc += (st.to - st.sc) * Math.min(1, dt * (st.to > 0 ? 9 : 3));
      if (st.to === 0 && st.sc < 0.03) {
        stones.splice(i, 1);
        if (grab === i) grab = -1; else if (grab > i) grab--;
        continue;
      }
      if (i === grab) {
        st.x += (tx - st.x) * Math.min(1, dt * 18);
        st.y += (ty - st.y) * Math.min(1, dt * 18);
        st.glow = 1;
      } else if (st.glow > 0) {
        st.glow = Math.max(0, st.glow - dt / 4);
      }
      /* 熊手が石を回りこむときに 1 音 */
      if ((prev - st.x) * (front - st.x) < 0) SFX.play('ripple', 2500);
    }
    field();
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
