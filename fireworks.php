<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('fireworks');

$pageName = 'fireworks';
$pageTitle = 'FIREWORKS - PULSE';
$pageDesc = '夜空に花火が開き、火の粉の1つ1つがまた同じ形の小さな花火になって開く。それがもう一度くり返されて消え、下の川に光が逆さに映る。押すとそこで水色の花火が開いてまわりの火の粉が押しのけられ、なぞると指の跡に沿って小さな花火が次々に開く。';
$pageCanonical = 'https://pulse.subara3.com/fireworks.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-rate">RATE</label><input type="range" id="k-rate" min="0" max="100" value="50"></div>
  <div class="ctl-row"><label for="k-size">SIZE</label><input type="range" id="k-size" min="0" max="100" value="50"></div>
  <div class="ctl-row"><label for="k-wind">WIND</label><input type="range" id="k-wind" min="0" max="100" value="35"></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;
  var TAU = 6.283185, U = 1, HZ = 0;      /* HZ: 水面の高さ */
  var rate = 0.5, size = 0.5, wind = 0.35;
  var time = 0, nextShot = 0, lastX = 0.5, shot = 0;

  /* 火の粉。詰めて並べ、消えたら最後の 1 つを移す */
  var MAX = 9000, HL = 5, n = 0;
  var X = new Float32Array(MAX), Y = new Float32Array(MAX), VX = new Float32Array(MAX), VY = new Float32Array(MAX);
  var AGE = new Float32Array(MAX), LIFE = new Float32Array(MAX), RAD = new Float32Array(MAX), ANG = new Float32Array(MAX);
  var TAP = new Float32Array(MAX), GLOW = new Float32Array(MAX);
  var OX = new Float32Array(MAX), OY = new Float32Array(MAX);   /* 開いたところ。ここから薄い枝を引く */
  var LV = new Uint8Array(MAX), SHP = new Uint8Array(MAX), WET = new Uint8Array(MAX);
  var TR = new Float32Array(MAX * HL * 2);   /* 通った跡 */
  /* 開き終えた火の粉が残す枝。輪になった入れ物に書き、数秒で薄れる */
  var SM = 3000, sN = 0, SX = new Float32Array(SM * 4), ST = new Float32Array(SM).fill(9), SC = new Uint8Array(SM), SL = new Uint8Array(SM);
  var shells = [], smokes = [], ripples = [], stars = [];
  var hills = null, puff = null, buf = null, bctx = null, sky = null, river = null;

  /* 段ごとの、開く数・空気の重さ・次に開くまで */
  var COUNT = [52, 14, 4], DRAG = [1.5, 2.0, 2.6];
  var ROUND = 0, RING = 1, WILLOW = 2, PETAL = 3;

  /* 線は明るさごとに束ねて一度に引く */
  var NB = 10, CAP = 6000;
  var seg = [], segN = new Int32Array(NB * 2), dot = [], dotN = new Int32Array(NB * 2);
  for (var bi = 0; bi < NB * 2; bi++) { seg.push(new Float32Array(CAP * 4)); dot.push(new Float32Array(1600)); }

  function rnd(a, b) { return a + Math.random() * (b - a); }

  function add(x, y, vx, vy, lv, shp, rad, life, ang, tap, wet) {
    if (n >= MAX) return;
    var i = n++;
    X[i] = OX[i] = x; Y[i] = OY[i] = y; VX[i] = vx; VY[i] = vy; AGE[i] = 0; LIFE[i] = life; RAD[i] = rad; ANG[i] = ang;
    TAP[i] = tap; GLOW[i] = 0; LV[i] = lv; SHP[i] = shp; WET[i] = wet;
    for (var k = 0, o = i * HL * 2; k < HL; k++) { TR[o++] = x; TR[o++] = y; }
  }
  function drop(i) {
    var j = --n;
    if (i === j) return;
    X[i] = X[j]; Y[i] = Y[j]; OX[i] = OX[j]; OY[i] = OY[j]; VX[i] = VX[j]; VY[i] = VY[j]; AGE[i] = AGE[j]; LIFE[i] = LIFE[j]; RAD[i] = RAD[j];
    ANG[i] = ANG[j]; TAP[i] = TAP[j]; GLOW[i] = GLOW[j]; LV[i] = LV[j]; SHP[i] = SHP[j]; WET[i] = WET[j];
    TR.copyWithin(i * HL * 2, j * HL * 2, j * HL * 2 + HL * 2);
  }

  /* 開く。子も孫も、親と同じ形で小さく開く */
  function burst(x, y, R, lv, shp, ang, tap, wet, bx, by, few) {
    var m = few || COUNT[lv], k = DRAG[lv], v = R * k;
    var ca = Math.cos(ang), sa = Math.sin(ang), turn = Math.random() * TAU;
    for (var i = 0; i < m; i++) {
      var dx, dy, f = i / m;
      if (shp === RING) {
        /* 傾けた輪。1 段目だけ中に小さな輪をもう 1 本 */
        var in2 = lv === 0 && i % 3 === 0, a = f * TAU + turn, r = in2 ? 0.5 : 1;
        var ex = Math.cos(a) * r, ey = Math.sin(a) * r * 0.42;
        dx = ex * ca - ey * sa; dy = ex * sa + ey * ca;
      } else if (shp === PETAL) {
        var b = f * TAU, q = 0.5 + 0.5 * Math.abs(Math.cos(b * 2.5));
        dx = Math.cos(b + ang) * q; dy = Math.sin(b + ang) * q;
      } else if (lv === 2) {
        var c = f * TAU + turn; dx = Math.cos(c); dy = Math.sin(c);
      } else {
        /* 球の表面に均等に置いた向きを、正面から見る */
        var z = 1 - 2 * (i + 0.5) / m, s = Math.sqrt(1 - z * z), g = i * 2.39996 + turn;
        var px = Math.cos(g) * s, py = z, pz = Math.sin(g) * s;
        dx = px; dy = py * 0.8 + pz * 0.6;
      }
      if (wet && lv === 0) dy = -Math.abs(dy) * 1.05;   /* 水の上では上半分だけ開く */
      var life = lv === 0 ? (shp === WILLOW ? 2.5 : 1.55) : lv === 1 ? (shp === WILLOW ? 1.5 : 1.25) : 0.95;
      if (tap && lv === 0) life *= 0.72;
      /* 次に開く順番は、輪をぐるりと回っていく */
      if (lv === 0) life += (Math.atan2(dy, dx) / TAU + 0.5) * 0.9;
      life *= rnd(0.93, 1.08);
      add(x, y, dx * v * rnd(0.95, 1.04) + bx, dy * v * rnd(0.95, 1.04) + by, lv, shp, R, life, ang, tap, wet);
    }
    if (lv === 0) {
      smokes.push({ x: x, y: y, r: R * 0.5, t: 0, tap: tap, s: R });
      if (smokes.length > 14) smokes.shift();
    }
  }

  function bigR() {
    return Math.min(HZ * 0.42, W * 0.4) * (0.74 + size * 0.7);
  }
  function launch() {
    /* 前の花火から離れた場所へ。大きいものと小さいものを交ぜる */
    var fx = lastX + rnd(0.27, 0.6); fx -= Math.floor(fx); lastX = fx;
    var kind = [ROUND, WILLOW, RING, ROUND, PETAL][shot++ % 5];
    var R = bigR() * (shot % 3 === 2 ? rnd(0.6, 0.75) : rnd(0.9, 1.1));
    var x = W * (0.1 + 0.8 * fx), y = Math.max(R * 0.72, HZ * rnd(0.26, 0.52));
    shells.push({ x0: x + rnd(-0.06, 0.06) * W, x1: x, y1: y, t: 0, d: rnd(1.3, 1.7), R: R, k: kind });
  }

  function step(dt) {
    time += dt;
    nextShot -= dt;
    if (nextShot <= 0) { nextShot = rnd(0.8, 1.2) * (2.6 - rate * 2.3); launch(); }
    for (var s = shells.length - 1; s >= 0; s--) {
      var h = shells[s];
      h.t += dt / h.d;
      if (h.t < 1) continue;
      burst(h.x1, h.y1, h.R, 0, h.k, rnd(-0.7, 0.7), 0, 0, 0, 0);
      SFX.play('spawn', 2600);
      shells.splice(s, 1);
    }
    var blow = (wind * 34 + Math.sin(time * 0.23) * 8) * U * dt;
    var e0 = Math.exp(-DRAG[0] * dt), e1 = Math.exp(-DRAG[1] * dt), e2 = Math.exp(-DRAG[2] * dt);
    for (var i = n - 1; i >= 0; i--) {
      AGE[i] += dt;
      var lv = LV[i];
      if (AGE[i] >= LIFE[i]) {
        if (lv < 2) {
          var o = sN * 4;
          SX[o] = OX[i]; SX[o + 1] = OY[i]; SX[o + 2] = X[i]; SX[o + 3] = Y[i];
          ST[sN] = 0; SC[sN] = TAP[i] || GLOW[i] > 0.4 ? 1 : 0; SL[sN] = lv; sN = (sN + 1) % SM;
          var R = RAD[i] * (lv === 0 ? 0.3 : 0.36);
          burst(X[i], Y[i], R, lv + 1, SHP[i], ANG[i] + (SHP[i] === RING ? i * 0.7 : 0), Math.max(TAP[i], GLOW[i] > 0.4 ? 1 : 0), WET[i], VX[i] * 0.5, VY[i] * 0.5);
        }
        drop(i);
        continue;
      }
      var e = lv === 0 ? e0 : lv === 1 ? e1 : e2;
      VX[i] *= e;
      VY[i] = VY[i] * e + (SHP[i] === WILLOW ? 62 : 24) * U * dt;
      X[i] += VX[i] * dt + blow;
      Y[i] += VY[i] * dt;
      OX[i] += blow * 0.9; OY[i] += 5 * U * dt;
      if (GLOW[i] > 0) GLOW[i] = Math.max(0, GLOW[i] - dt * 0.5);
      /* 水に触れた火の粉は消える */
      if (!WET[i] && Y[i] > HZ) { drop(i); continue; }
      if (WET[i] && Y[i] > H) { drop(i); continue; }
    }
    for (var c = 0; c < SM; c++) {
      if (ST[c] > 2) continue;
      ST[c] += dt;
      SX[c * 4] += blow * 0.9; SX[c * 4 + 2] += blow * 0.9; SX[c * 4 + 1] += 6 * U * dt; SX[c * 4 + 3] += 9 * U * dt;
    }
    for (var m = smokes.length - 1; m >= 0; m--) {
      var k = smokes[m];
      k.t += dt; k.x += blow * 0.8; k.r += k.s * 0.12 * dt;
      if (k.t > 7) smokes.splice(m, 1);
    }
    for (var p = ripples.length - 1; p >= 0; p--) { ripples[p].t += dt; if (ripples[p].t > 2.2) ripples.splice(p, 1); }
  }

  /* 跡は 1/28 秒ごとに 1 コマずらす */
  var trailAcc = 0;
  function trails(dt) {
    trailAcc += dt;
    if (trailAcc < 0.036) return;
    trailAcc = 0;
    var L = HL * 2;
    for (var i = 0; i < n; i++) {
      var o = i * L;
      for (var q = o + L - 1; q > o + 1; q--) TR[q] = TR[q - 2];
      TR[o] = X[i]; TR[o + 1] = Y[i];
    }
  }

  /* ---------------------------------------------------------- 下絵 */
  function layer(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function scene() {
    var i;
    sky = ctx.createLinearGradient(0, 0, 0, HZ);
    sky.addColorStop(0, P.rgba(P.deep)); sky.addColorStop(0.55, P.rgba(P.mix(P.deep, P.bg, 0.7)));
    sky.addColorStop(1, P.rgba(P.mix(P.bg, P.steel, 0.24)));
    river = ctx.createLinearGradient(0, HZ, 0, H);
    river.addColorStop(0, P.rgba(P.mix(P.bg, P.steel, 0.14))); river.addColorStop(1, P.rgba(P.deep));
    stars = [];
    for (i = 0; i < Math.min(220, W * HZ / 5200); i++) stars.push({ x: Math.random() * W, y: Math.random() * HZ * 0.85, r: rnd(0.4, 1.1), a: rnd(0.12, 0.5) });
    /* 岸の山なみ 2 枚 */
    hills = [];
    for (var k = 0; k < 2; k++) {
      var p1 = Math.random() * 9, p2 = Math.random() * 9, pts = [], hh = HZ * (k ? 0.055 : 0.13);
      for (var x = 0; x <= W + 8; x += 8) {
        pts.push(HZ - hh * (0.55 + 0.3 * Math.sin(x / (210 * U) + p1) + 0.18 * Math.sin(x / (83 * U) + p2) + 0.05 * Math.sin(x / (17 * U)) * (k + 0.4)));
      }
      hills.push(pts);
    }
    puff = [P.steel, P.accent].map(function (col) {
      var c = layer(128, 128), g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, P.rgba(col, 0.5)); r.addColorStop(0.45, P.rgba(col, 0.2)); r.addColorStop(1, P.rgba(col, 0));
      g.fillStyle = r; g.fillRect(0, 0, 128, 128);
      return c;
    });
    buf = layer(Math.min(760, W * 0.5), Math.min(360, HZ * 0.4)); bctx = buf.getContext('2d');
  }

  /* ---------------------------------------------------------- 描く */
  function put(b, x0, y0, x1, y1) {
    var m = segN[b];
    if (m >= CAP) return;
    var A = seg[b], q = m * 4;
    A[q] = x0; A[q + 1] = y0; A[q + 2] = x1; A[q + 3] = y1;
    segN[b] = m + 1;
  }
  /* 枝: 根元は薄く、先は濃く */
  function branch(x0, y0, x1, y1, a, c) {
    var mx = x0 + (x1 - x0) * 0.5, my = y0 + (y1 - y0) * 0.5 - Math.abs(x1 - x0) * 0.03;
    if (a < 0.03) return;
    put(Math.min(NB - 1, (a * 0.55 * NB) | 0) + c, x0, y0, mx, my);
    put(Math.min(NB - 1, (a * NB) | 0) + c, mx, my, x1, y1);
  }
  function collect(wet) {
    segN.fill(0); dotN.fill(0);
    if (!wet) for (var t = 0; t < SM; t++) {
      if (ST[t] > 2) continue;
      var h = 1 - ST[t] / 2;
      branch(SX[t * 4], SX[t * 4 + 1], SX[t * 4 + 2], SX[t * 4 + 3], (SL[t] ? 0.34 : 0.42) * h, SC[t] ? NB : 0);
    }
    for (var i = 0; i < n; i++) {
      if (WET[i] !== wet) continue;
      var lv = LV[i], f = AGE[i] / LIFE[i];
      var a = lv === 0 ? 0.95 - 0.3 * f : lv === 1 ? 0.95 - 0.35 * f * f : 0.85 * (1 - f * f);
      a *= Math.min(1, AGE[i] * 8 + 0.3);
      var c = TAP[i] || GLOW[i] > 0.15 ? NB : 0;
      if (lv < 2) branch(OX[i], OY[i], X[i], Y[i], lv === 0 ? 0.42 : 0.34, c);
      var len = lv === 0 ? HL : lv === 1 ? 3 : 2;
      var o = i * HL * 2, x = X[i], y = Y[i];
      for (var k = 0; k < len; k++) {
        var tx = TR[o + k * 2], ty = TR[o + k * 2 + 1];
        var b = (a * (1 - k / len) * NB) | 0;
        if (b >= NB) b = NB - 1;
        b += c;
        var m = segN[b];
        if (m < CAP && (tx !== x || ty !== y)) {
          var A = seg[b], q = m * 4;
          A[q] = x; A[q + 1] = y; A[q + 2] = tx; A[q + 3] = ty;
          segN[b] = m + 1;
        }
        x = tx; y = ty;
      }
      if (lv < 2) {
        var d = Math.min(NB - 1, (a * NB) | 0) + c, dn = dotN[d];
        if (dn < 533) { var D = dot[d]; D[dn * 3] = X[i]; D[dn * 3 + 1] = Y[i]; D[dn * 3 + 2] = (lv === 0 ? 2.1 : 1.35) * U; dotN[d] = dn + 1; }
      }
    }
  }
  function strokeSparks(fat) {
    ctx.lineCap = 'butt';
    for (var b = 0; b < NB * 2; b++) {
      var m = segN[b], col = b >= NB ? P.accent : P.line, al = ((b % NB) + 0.6) / NB;
      if (m) {
        var A = seg[b];
        ctx.strokeStyle = P.rgba(b >= NB && b % NB > 7 ? P.mix(P.accent, P.line, 0.35) : col, al);
        ctx.lineWidth = (0.8 + al * 0.75) * U * fat;
        for (var s = 0; s < m; s += 400) {      /* 長いパスは遅いので小分けにする */
          ctx.beginPath();
          for (var i = s, e = Math.min(m, s + 400); i < e; i++) { var q = i * 4; ctx.moveTo(A[q], A[q + 1]); ctx.lineTo(A[q + 2], A[q + 3]); }
          ctx.stroke();
        }
      }
      if (dotN[b]) {
        var D = dot[b];
        ctx.fillStyle = P.rgba(col, Math.min(1, al + 0.1));
        ctx.beginPath();
        for (var j = 0; j < dotN[b]; j++) { ctx.moveTo(D[j * 3] + D[j * 3 + 2] * fat, D[j * 3 + 1]); ctx.arc(D[j * 3], D[j * 3 + 1], D[j * 3 + 2] * fat, 0, TAU); }
        ctx.fill();
      }
    }
  }

  function drawSmoke() {
    var i, k;
    /* 煙。花火の明かりでぼんやり見え、風に流される */
    for (i = 0; i < smokes.length; i++) {
      k = smokes[i];
      var a = Math.min(1, k.t * 1.6) * Math.pow(1 - k.t / 7, 1.5) * 0.62, r = k.r * 2.1;
      ctx.globalAlpha = a;
      ctx.drawImage(puff[k.tap ? 1 : 0], k.x - r, k.y - r, r * 2, r * 2);
      ctx.globalAlpha = a * 0.5;
      ctx.drawImage(puff[0], k.x - r * 1.5 + r * 0.7, k.y - r * 0.4, r * 1.5, r * 1.3);
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    var i, k;
    haze();
    ctx.drawImage(buf, 0, 0, W, HZ + 1);
    for (i = 0; i < stars.length; i++) {
      var s = stars[i];
      ctx.fillStyle = P.rgba(P.line, s.a);
      ctx.fillRect(s.x, s.y, s.r * 1.6, s.r * 1.6);
    }
    /* 昇っていく玉 */
    ctx.lineCap = 'round';
    for (i = 0; i < shells.length; i++) {
      var h = shells[i];
      for (k = 0; k < 9; k++) {
        var t0 = h.t - k * 0.022, t1 = t0 - 0.022;
        if (t1 < 0) break;
        var z0 = 1 - (1 - t0) * (1 - t0), z1 = 1 - (1 - t1) * (1 - t1), w = Math.sin(t0 * 26) * 1.6 * U;
        ctx.strokeStyle = P.rgba(P.line, (1 - k / 9) * 0.85 * (1.15 - h.t * 0.6));
        ctx.lineWidth = (2.2 - k * 0.17) * U;
        ctx.beginPath();
        ctx.moveTo(h.x0 + (h.x1 - h.x0) * t0 + w, HZ + (h.y1 - HZ) * z0);
        ctx.lineTo(h.x0 + (h.x1 - h.x0) * t1 + Math.sin(t1 * 26) * 1.6 * U, HZ + (h.y1 - HZ) * z1);
        ctx.stroke();
      }
    }
    collect(0);
    strokeSparks(1);
    mirror();
    /* 山なみ */
    for (k = 0; k < 2; k++) {
      var pts = hills[k];
      ctx.beginPath(); ctx.moveTo(0, HZ + 1);
      for (i = 0; i < pts.length; i++) ctx.lineTo(i * 8, pts[i]);
      ctx.lineTo(W + 8, HZ + 1);
      ctx.fillStyle = P.rgba(k ? P.deep : P.mix(P.deep, P.bg, 0.75)); ctx.fill();
      ctx.beginPath();
      for (i = 0; i < pts.length; i++) ctx.lineTo(i * 8, pts[i]);
      ctx.strokeStyle = P.rgba(P.steel, k ? 0.5 : 0.35); ctx.lineWidth = 1; ctx.stroke();
    }
    water();
    collect(1);
    strokeSparks(1);
  }

  /* 空と煙は小さな絵に描き、拡大して敷く。その上に同じ花火を重ねると、水面の映り込みのもとになる */
  function small(fn) {
    var main = ctx;
    ctx = bctx;
    ctx.setTransform(buf.width / W, 0, 0, buf.height / HZ, 0, 0);
    fn();
    ctx = main;
  }
  function haze() { small(function () { ctx.fillStyle = sky; ctx.fillRect(0, 0, W, HZ); drawSmoke(); }); }
  function mirror() { small(function () { strokeSparks(1.5); }); }

  /* 水面: 小さな絵を横の帯ごとに揺らして、逆さに置く */
  function water() {
    var hgt = H - HZ, bw = buf.width, bh = buf.height;
    ctx.fillStyle = river; ctx.fillRect(0, HZ, W, hgt);
    var st = Math.max(2, hgt / 54);
    for (var y = 0; y < hgt; y += st) {
      var f = y / hgt, sy = bh * (1 - f) - bh * st / hgt;
      if (sy < 0) break;
      var off = (Math.sin(y * 0.32 / U + time * 1.7) * (1.5 + f * 7) + Math.sin(y * 0.11 / U - time * 1.1) * (1 + f * 6)) * U;
      for (var r = 0; r < ripples.length; r++) {
        var q = ripples[r], d = Math.abs(HZ + y - q.y);
        if (d < 70 * U) off += Math.sin(d * 0.2 / U - q.t * 9) * 9 * U * (1 - d / (70 * U)) * (1 - q.t / 2.2);
      }
      ctx.globalAlpha = 0.78 - f * 0.3;
      ctx.drawImage(buf, 0, sy, bw, bh * st / hgt, off - 12 * U, HZ + y, W + 24 * U, st + 0.6);
    }
    ctx.globalAlpha = 1;
    /* さざ波の細い筋 */
    ctx.lineWidth = 1;
    ctx.strokeStyle = P.rgba(P.line, 0.13);
    ctx.beginPath();
    for (var k = 0; k < 46; k++) {
      var ff = (k + 0.5) / 46, yy = HZ + hgt * ff * ff, L = (14 + 60 * ff) * U;
      for (var c = 0; c < 4; c++) {
        var xx = ((k * 0.381 + c * 0.25 + 0.03 * Math.sin(k + c) + time * 0.004 * (1 + ff)) % 1) * (W + L * 2) - L;
        ctx.moveTo(xx - L * (0.6 + 0.4 * Math.sin(time * 0.8 + k * 2 + c)), yy); ctx.lineTo(xx + L * 0.8, yy);
      }
    }
    ctx.stroke();
    ctx.strokeStyle = P.rgba(P.line, 0.35);
    ctx.beginPath(); ctx.moveTo(0, HZ + 0.5); ctx.lineTo(W, HZ + 0.5); ctx.stroke();
    ctx.lineWidth = 1.4 * U;
    for (var i = 0; i < ripples.length; i++) {
      var p = ripples[i];
      for (var j = 0; j < 3; j++) {
        var rr = (p.t * 90 - j * 22) * U;
        if (rr < 2) continue;
        ctx.strokeStyle = P.rgba(P.accent, 0.75 * (1 - p.t / 2.2) * (1 - j * 0.25));
        ctx.beginPath(); ctx.ellipse(p.x, p.y, rr, rr * 0.3, 0, 0, TAU); ctx.stroke();
      }
    }
  }

  /* 状態をすべて宣言してから呼ぶ。P.fit はその場で一度コールバックを走らせる */
  ctx = P.fit(canvas, function (w, h) {
    W = w; H = h; ctx = canvas.getContext('2d');
    U = Math.max(0.85, Math.min(1.9, Math.sqrt(W * H) / 900));
    HZ = Math.round(H * (H > W ? 0.8 : 0.78));
    n = 0; ST.fill(9); shells.length = smokes.length = ripples.length = 0; nextShot = 0; press = null;
    scene();
    /* 開いた瞬間に、もう花火が上がっているように少し進めておく */
    for (var i = 0; i < 150; i++) { step(0.036); trailAcc = 1; trails(0); }
  });

  /* ---------------------------------------------------------- 操作 */
  var press = null, tapKind = 0;
  function shove(x, y, r, pow, dx, dy) {
    for (var i = 0; i < n; i++) {
      var ex = X[i] - x, ey = Y[i] - y, d2 = ex * ex + ey * ey;
      if (d2 > r * r) continue;
      var d = Math.sqrt(d2) || 1, f = 1 - d / r;
      if (!pow && TAP[i]) f *= 0.12;      /* なぞって開いた花火は、その場に残す */
      VX[i] += ex / d * pow * f + dx * f; VY[i] += ey / d * pow * f + dy * f;
      GLOW[i] = 1;
    }
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (press) return;      /* 操作を始めた指だけを扱う */
    var x = e.clientX, y = e.clientY, wet = y > HZ ? 1 : 0;
    press = { id: e.pointerId, x: x, y: y, sx: x, sy: y, left: 0 };
    shove(x, y, 230 * U, 420 * U, 0, 0);
    burst(x, y, bigR() * 0.8, 0, [ROUND, PETAL, RING][tapKind++ % 3], 0.3, 1, wet, 0, 0);
    if (wet) ripples.push({ x: x, y: y, t: 0 });
    SFX.play('ripple');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!press || e.pointerId !== press.id) return;
    var x = e.clientX, y = e.clientY, dx = x - press.x, dy = y - press.y, d = Math.hypot(dx, dy);
    if (d < 5) return;
    var m = Math.min(1, 60 / d);
    shove(x, y, 130 * U, 0, dx * 3 * m, dy * 3 * m);
    /* 指の跡に、間をあけて小さな花火を置く */
    var gap = 52 * U;
    press.left += d;
    while (press.left >= gap) {
      press.left -= gap;
      var f = 1 - press.left / d, bx = press.x + dx * f, by = press.y + dy * f, wet = by > HZ ? 1 : 0;
      if (n < MAX - 2500) burst(bx, by, bigR() * 0.34, 0, ROUND, 0, 1, wet, 0, 0, 13);
      if (wet && ripples.length < 8) ripples.push({ x: bx, y: by, t: 0.2 });
    }
    press.x = x; press.y = y;
    SFX.play('move', 140);
  });
  function up(e) { if (press && e.pointerId === press.id) press = null; }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  function bind(id, fn) {
    var el = document.getElementById(id);
    el.addEventListener('input', function () { fn(el.value / 100); });
    fn(el.value / 100);      /* 共有リンクから開いたとき、復元された値を拾う */
  }
  bind('k-rate', function (v) { rate = v; nextShot = Math.min(nextShot, 1.2); });
  bind('k-size', function (v) { size = v; });
  bind('k-wind', function (v) { wind = v; });

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));   /* 最初の数フレームは負になることがある */
    lastT = now;
    step(dt);
    trails(dt);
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
