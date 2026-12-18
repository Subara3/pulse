<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('lantern');

$pageName = 'lantern';
$pageTitle = 'LANTERN - PULSE';
$pageDesc = '夜の川を何十もの灯籠が流れていき、岩のうしろでよどんでくるくる回り、灯りのまわりの水面だけがさざ波で光る。押すとそこに水色の灯籠が浮かんで輪が広がり、まわりの灯籠が押しのけられ、なぞると水が指の向きに流れて灯籠がついてくる。';
$pageCanonical = 'https://pulse.subara3.com/lantern.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-amount">AMOUNT</label><input type="range" id="k-amount" min="0" max="100" value="55"></div>
  <div class="ctl-row"><label for="k-current">CURRENT</label><input type="range" id="k-current" min="0" max="100" value="40"></div>
  <div class="ctl-row"><label for="k-glow">GLOW</label><input type="range" id="k-glow" min="0" max="100" value="60"></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx, DPR = 1;

  /* 川は「流れの向き u」と「横切る向き v」で解く。縦長の画面では上から下へ流す */
  var L = 0, VW = 0, portrait = false;
  var lanterns = [];           /* {u,v,vu,vv,ang,om,s,ph,ph2,acc,bob} */
  var rocks = [];              /* {u,v,a,sh:[]} */
  var vortices = [];           /* 岩のうしろに離れていく渦 {u,v,g,age,c} */
  var tracers = null, NT = 0;  /* 流れを見せる細い筋 */
  /* 水面のさざ波（粗い格子） */
  var NX = 0, NY = 0, CS = 1, cur = null, prev = null, lm = null, mask = null, img = null, buf = null, bctx = null;
  /* 指が起こす流れ（さらに粗い格子） */
  var GS = 28, GX = 0, GY = 0, fu = null, fv = null;
  var amount = 0.55, current = 0.4, glow = 0.6;
  var U0 = 40, time = 0, LS = 9, spawnAcc = 0, glowSprite = null;
  var tmp = [0, 0], tmp2 = [0, 0];
  var rings = [];              /* 押したところに一瞬だけ出る水色の輪 */

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }

  function makeGlow() {
    var n = 128, c = document.createElement('canvas');
    c.width = c.height = n;
    var g = c.getContext('2d'), gr = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    gr.addColorStop(0, P.rgba(P.line, 0.55));
    gr.addColorStop(0.25, P.rgba(P.line, 0.18));
    gr.addColorStop(0.6, P.rgba(P.line, 0.05));
    gr.addColorStop(1, P.rgba(P.line, 0));
    g.fillStyle = gr;
    g.fillRect(0, 0, n, n);
    return c;
  }

  function targetCount() {
    return Math.max(30, Math.round((0.35 + amount * 1.3) * L * VW / (125 * 125)));
  }

  function newLantern(u, v, acc) {
    return { u: u, v: v, vu: U0 * 0.6, vv: 0, ang: Math.random() * 6.283, om: (Math.random() - 0.5) * 0.4,
             s: LS * (0.85 + Math.random() * 0.3), ph: Math.random() * 6.283, ph2: Math.random() * 6.283,
             acc: acc || 0, bob: Math.random() * 2 };
  }

  function alloc() {
    portrait = H > W * 1.05;
    L = portrait ? H : W; VW = portrait ? W : H;
    LS = clamp(VW / 62, 8, 13);
    if (!glowSprite) glowSprite = makeGlow();

    /* 岩 */
    rocks = [];
    var nr = clamp(Math.round(L * VW / 300000) + 1, 2, 4);
    for (var i = 0; i < nr; i++) {
      var a = Math.max(16, VW * (0.045 + Math.random() * 0.025));
      var r = { u: L * (0.2 + 0.65 * (i + 0.5) / nr) + (Math.random() - 0.5) * L * 0.08,
                v: VW * ((i % 2) ? 0.3 + Math.random() * 0.12 : 0.58 + Math.random() * 0.12), a: a, sh: [], t: Math.random() * 2 };
      for (var k = 0; k < 3; k++) r.sh.push(Math.random() * 6.283);
      rocks.push(r);
    }
    vortices = [];

    /* さざ波の格子 */
    NX = clamp(Math.round(L / 5), 140, 300);
    CS = L / NX;
    NY = Math.max(40, Math.round(VW / CS));
    cur = new Float32Array(NX * NY); prev = new Float32Array(NX * NY);
    lm = new Float32Array(NX * NY); mask = new Uint8Array(NX * NY);
    for (var j = 0; j < NY; j++) for (var ii = 0; ii < NX; ii++) {
      var x = (ii + 0.5) * CS, y = (j + 0.5) * CS;
      for (var q = 0; q < rocks.length; q++) {
        if (Math.hypot(x - rocks[q].u, y - rocks[q].v) < rocks[q].a * 0.92) mask[j * NX + ii] = 1;
      }
    }
    img = new ImageData(NX, NY);
    buf = document.createElement('canvas'); buf.width = NX; buf.height = NY;
    bctx = buf.getContext('2d');

    /* 指の流れ */
    GX = Math.ceil(L / GS) + 1; GY = Math.ceil(VW / GS) + 1;
    fu = new Float32Array(GX * GY); fv = new Float32Array(GX * GY);

    /* 筋 */
    NT = clamp(Math.round(L * VW / 2600), 180, 520);
    tracers = new Float32Array(NT * 4);
    for (var t = 0; t < NT; t++) seedTracer(t, true);

    /* 開いたときから川いっぱいに流れている */
    lanterns = [];
    var n = targetCount();
    for (var m = 0; m < n; m++) {
      var l = newLantern(Math.random() * L, VW * (0.08 + Math.random() * 0.84));
      if (!insideRock(l.u, l.v, l.s * 1.5)) lanterns.push(l);
    }
  }

  function insideRock(u, v, pad) {
    for (var q = 0; q < rocks.length; q++) if (Math.hypot(u - rocks[q].u, v - rocks[q].v) < rocks[q].a + pad) return true;
    return false;
  }

  function seedTracer(t, anywhere) {
    var o = t * 4;
    tracers[o] = anywhere ? Math.random() * L : -Math.random() * 40;
    tracers[o + 1] = Math.random() * VW;
    tracers[o + 2] = 0;
    tracers[o + 3] = 3 + Math.random() * 5;
  }

  /* ---------------------------------------------------------- 流れ */
  function baseFlow(u, v, out) {
    var sv = Math.sin(Math.PI * clamp(v / VW, 0, 1));
    var U = U0 * (0.6 + 0.4 * sv);
    var uu = U, vv = U0 * 0.16 * Math.sin(u * 0.006 - time * 0.22 + 1.3) * sv
                   + U0 * 0.07 * Math.sin(u * 0.013 + v * 0.01 - time * 0.4);
    for (var q = 0; q < rocks.length; q++) {
      var r = rocks[q], dx = u - r.u, dy = v - r.v, r2 = dx * dx + dy * dy, a2 = r.a * r.a;
      if (r2 < a2) { var d = Math.sqrt(r2) + 0.01; uu = dx / d * U; vv = dy / d * U; continue; }
      var r4 = r2 * r2;
      uu -= U * a2 * (dx * dx - dy * dy) / r4;
      vv -= 2 * U * a2 * dx * dy / r4;
      if (dx > 0) uu -= U * 0.55 * Math.exp(-dy * dy / (a2 * 1.6)) * Math.exp(-dx / (r.a * 5));   /* 岩のうしろはよどむ */
    }
    out[0] = uu; out[1] = vv;
  }

  function flow(u, v, out) {
    baseFlow(u, v, out);
    for (var n = 0; n < vortices.length; n++) {
      var w = vortices[n], dx = u - w.u, dy = v - w.v, r2 = dx * dx + dy * dy + 1;
      var f = w.g * Math.exp(-w.age / 6) / (6.2832 * r2) * (1 - Math.exp(-r2 / (w.c * w.c)));
      out[0] -= f * dy; out[1] += f * dx;
    }
    var gx = clamp(u / GS, 0, GX - 1.001), gy = clamp(v / GS, 0, GY - 1.001);
    var i = gx | 0, j = gy | 0, fx = gx - i, fy = gy - j, k = j * GX + i;
    out[0] += (fu[k] * (1 - fx) + fu[k + 1] * fx) * (1 - fy) + (fu[k + GX] * (1 - fx) + fu[k + GX + 1] * fx) * fy;
    out[1] += (fv[k] * (1 - fx) + fv[k + 1] * fx) * (1 - fy) + (fv[k + GX] * (1 - fx) + fv[k + GX + 1] * fx) * fy;
  }

  function shedVortices(dt) {
    for (var q = 0; q < rocks.length; q++) {
      var r = rocks[q];
      r.t -= dt * (0.4 + U0 / 60);
      if (r.t <= 0) {
        r.t = 1.6 + Math.random() * 0.8;
        r.side = r.side ? -r.side : 1;
        vortices.push({ u: r.u + r.a * 1.4, v: r.v + r.side * r.a * 0.55, g: -r.side * 6.4 * U0 * r.a, age: 0, c: r.a * 0.8 });
      }
    }
    for (var n = vortices.length - 1; n >= 0; n--) {
      var w = vortices[n];
      baseFlow(w.u, w.v, tmp);
      w.u += tmp[0] * 0.75 * dt; w.v += tmp[1] * 0.75 * dt;
      w.age += dt; w.c += dt * 2.5;
      if (w.age > 14 || w.u > L + 120) vortices.splice(n, 1);
    }
  }

  /* ---------------------------------------------------------- さざ波 */
  function drop(u, v, power, rad) {
    var cx = u / CS, cy = v / CS, r = rad || 2.4;
    for (var j = Math.max(1, Math.floor(cy - r)); j < Math.min(NY - 1, Math.ceil(cy + r)); j++) {
      for (var i = Math.max(1, Math.floor(cx - r)); i < Math.min(NX - 1, Math.ceil(cx + r)); i++) {
        var d = Math.hypot(i - cx, j - cy) / r;
        if (d < 1) cur[j * NX + i] -= power * (Math.cos(d * Math.PI) + 1) * 0.5;
      }
    }
  }

  function stepWater() {
    for (var j = 1; j < NY - 1; j++) {
      var row = j * NX;
      for (var i = 1; i < NX - 1; i++) {
        var k = row + i;
        if (mask[k]) { prev[k] = 0; continue; }
        var v = (cur[k - 1] + cur[k + 1] + cur[k - NX] + cur[k + NX]) * 0.4
              + (cur[k - NX - 1] + cur[k - NX + 1] + cur[k + NX - 1] + cur[k + NX + 1]) * 0.1 - prev[k];
        prev[k] = v * 0.985;
      }
    }
    var t = prev; prev = cur; cur = t;
  }

  /* 灯りの届くところを格子に足す。さざ波はそこでだけ光る */
  function lightMap() {
    lm.fill(0);
    var gl = 0.5 + glow;
    for (var n = 0; n < lanterns.length; n++) {
      var l = lanterns[n], R = l.s * (5 + glow * 4) / CS, cx = l.u / CS, cy = l.v / CS, R2 = R * R;
      var b = flick(l) * gl;
      for (var j = Math.max(0, Math.floor(cy - R)); j < Math.min(NY, Math.ceil(cy + R)); j++) {
        var dy = j - cy, row = j * NX;
        for (var i = Math.max(0, Math.floor(cx - R)); i < Math.min(NX, Math.ceil(cx + R)); i++) {
          var dx = i - cx, d2 = (dx * dx + dy * dy) / R2;
          if (d2 < 1) { var w = 1 - d2; lm[row + i] += w * w * b; }
        }
      }
    }
  }

  var BG = P.bg, DEEP = P.deep, LN = P.line, ST = P.steel;
  function shade() {
    var d = img.data;
    for (var j = 0; j < NY; j++) {
      for (var i = 0; i < NX; i++) {
        var k = j * NX + i, o = k * 4;
        var gx = (i > 0 && i < NX - 1) ? cur[k + 1] - cur[k - 1] : 0;
        var gy = (j > 0 && j < NY - 1) ? cur[k + NX] - cur[k - NX] : 0;
        var lit = Math.min(1.6, lm[k]);
        var amb = Math.min(0.45, lit * 0.3);
        var r = BG[0] + (ST[0] - BG[0]) * amb, g = BG[1] + (ST[1] - BG[1]) * amb, b = BG[2] + (ST[2] - BG[2]) * amb;
        var s = (gx * 0.8 - gy * 0.6) * 10;
        if (s > 0) {
          var sk = s * (0.3 + lit * 0.8), hi = sk / (1 + sk), h2 = hi * hi * (0.3 + Math.min(0.45, lit * 0.45));
          r += (LN[0] - r) * h2; g += (LN[1] - g) * h2; b += (LN[2] - b) * h2;
        } else {
          var lk = -s * (0.3 + lit * 0.6), lo = lk / (1 + lk) * 0.6;
          r += (DEEP[0] - r) * lo; g += (DEEP[1] - g) * lo; b += (DEEP[2] - b) * lo;
        }
        d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
      }
    }
    bctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    ctx.drawImage(buf, 0, 0, L, VW);
  }

  /* ---------------------------------------------------------- 灯籠 */
  function flick(l) {
    return 0.86 + 0.09 * Math.sin(time * 1.3 + l.ph) + 0.05 * Math.sin(time * 2.7 + l.ph2);
  }

  var bumpT = 0;
  function stepLanterns(dt) {
    var k = Math.min(1, dt * 1.6), e = 2.5;
    for (var n = 0; n < lanterns.length; n++) {
      var l = lanterns[n];
      flow(l.u, l.v, tmp);
      var tu = tmp[0], tv = tmp[1] + Math.sin(time * 0.7 + l.ph) * U0 * 0.08;
      l.vu += (tu - l.vu) * k; l.vv += (tv - l.vv) * k;
      /* 流れの渦の強さで回る */
      flow(l.u, l.v - e, tmp); flow(l.u, l.v + e, tmp2);
      var dudv = (tmp2[0] - tmp[0]) / (2 * e);
      flow(l.u - e, l.v, tmp); flow(l.u + e, l.v, tmp2);
      var dvdu = (tmp2[1] - tmp[1]) / (2 * e);
      var wz = (dvdu - dudv) * 0.5;
      l.om += (clamp(wz, -2.5, 2.5) - l.om) * Math.min(1, dt * 1.2);
      l.ang += l.om * dt;
      l.u += l.vu * dt; l.v += l.vv * dt;
      if (l.acc > 0) l.acc = Math.max(0, l.acc - dt / 9);
      l.bob -= dt;
      if (l.bob < 0) { l.bob = 1.2 + Math.random() * 1.8; drop(l.u, l.v, 0.3 + l.acc * 0.4, 1.8); }
      /* 岸 */
      var m = l.s * 1.6;
      if (l.v < m) { l.v += (m - l.v) * 0.2; l.vv = Math.abs(l.vv) * 0.5; }
      if (l.v > VW - m) { l.v -= (l.v - VW + m) * 0.2; l.vv = -Math.abs(l.vv) * 0.5; }
      /* 岩 */
      for (var q = 0; q < rocks.length; q++) {
        var r = rocks[q], dx = l.u - r.u, dy = l.v - r.v, d = Math.hypot(dx, dy) + 0.001, mn = r.a + l.s * 1.2;
        if (d < mn) {
          var nx = dx / d, ny = dy / d;
          l.u = r.u + nx * mn; l.v = r.v + ny * mn;
          var vn = l.vu * nx + l.vv * ny;
          if (vn < 0) { l.vu -= vn * nx * 1.3; l.vv -= vn * ny * 1.3; l.om += (ny * l.vu - nx * l.vv) * 0.01; }
          /* 正面で止まらないよう、少しだけ横へ流す */
          l.vv += (ny >= 0 ? 1 : -1) * U0 * 0.4 * dt * 4;
        }
      }
    }
    /* 灯籠どうしがぶつかる */
    for (var a = 0; a < lanterns.length; a++) {
      var A = lanterns[a];
      for (var b = a + 1; b < lanterns.length; b++) {
        var B = lanterns[b], dx2 = B.u - A.u, dy2 = B.v - A.v, mn2 = (A.s + B.s) * 1.15;
        if (Math.abs(dx2) > mn2 || Math.abs(dy2) > mn2) continue;
        var d2 = Math.hypot(dx2, dy2) + 0.001;
        if (d2 < mn2) {
          var nx2 = dx2 / d2, ny2 = dy2 / d2, ov = (mn2 - d2) * 0.5;
          A.u -= nx2 * ov; A.v -= ny2 * ov; B.u += nx2 * ov; B.v += ny2 * ov;
          var rv = (B.vu - A.vu) * nx2 + (B.vv - A.vv) * ny2;
          if (rv < 0) {
            A.vu += rv * nx2 * 0.5; A.vv += rv * ny2 * 0.5; B.vu -= rv * nx2 * 0.5; B.vv -= rv * ny2 * 0.5;
            var tang = (B.vu - A.vu) * -ny2 + (B.vv - A.vv) * nx2;
            A.om -= tang * 0.004; B.om += tang * 0.004;
            if (rv < -30 && time > bumpT) { bumpT = time + 2.5; SFX.play('collide', 600); }
          }
        }
      }
    }
    /* 下流へ出たものを外し、上流から足す */
    for (var z = lanterns.length - 1; z >= 0; z--) {
      var lz = lanterns[z];
      if (lz.u > L + lz.s * 4 || lz.u < -L * 0.3) lanterns.splice(z, 1);
    }
    var want = targetCount();
    spawnAcc += dt * Math.max(0.3, want * U0 / L * 0.9);
    while (spawnAcc > 1) {
      spawnAcc -= 1;
      if (lanterns.length < want) lanterns.push(newLantern(-LS * 3, VW * (0.1 + Math.random() * 0.8)));
    }
    while (lanterns.length > want * 1.6 + 10) {
      var far = 0;
      for (var y = 1; y < lanterns.length; y++) if (lanterns[y].u > lanterns[far].u && !lanterns[y].acc) far = y;
      lanterns.splice(far, 1);
    }
  }

  function stepTracers(dt) {
    for (var t = 0; t < NT; t++) {
      var o = t * 4;
      flow(tracers[o], tracers[o + 1], tmp);
      tracers[o] += tmp[0] * dt; tracers[o + 1] += tmp[1] * dt;
      tracers[o + 2] += dt;
      if (tracers[o + 2] > tracers[o + 3] || tracers[o] > L + 20 || tracers[o + 1] < -10 || tracers[o + 1] > VW + 10 ||
          insideRock(tracers[o], tracers[o + 1], 0)) seedTracer(t, tracers[o] <= L + 20 && Math.random() < 0.8);
    }
  }

  function stepFinger(dt) {
    var dk = Math.exp(-dt * 1.3);
    for (var i = 0; i < fu.length; i++) { fu[i] *= dk; fv[i] *= dk; }
  }

  /* ---------------------------------------------------------- 描く */
  function drawTracers() {
    ctx.lineWidth = 1;
    ctx.strokeStyle = P.rgba(P.steel, 0.34);
    ctx.beginPath();
    for (var t = 0; t < NT; t++) {
      var o = t * 4, age = tracers[o + 2], life = tracers[o + 3];
      if (age < 0.4 || age > life - 0.4) continue;
      flow(tracers[o], tracers[o + 1], tmp);
      ctx.moveTo(tracers[o] - tmp[0] * 0.3, tracers[o + 1] - tmp[1] * 0.3);
      ctx.lineTo(tracers[o], tracers[o + 1]);
    }
    ctx.stroke();
  }

  function drawRocks() {
    for (var q = 0; q < rocks.length; q++) {
      var r = rocks[q];
      for (var ring = 0; ring < 3; ring++) {
        var sc = [1, 0.68, 0.38][ring];
        ctx.beginPath();
        for (var s = 0; s <= 48; s++) {
          var th = s / 48 * 6.2832;
          var rr = r.a * sc * (1 + 0.1 * Math.sin(3 * th + r.sh[0]) + 0.06 * Math.sin(5 * th + r.sh[1]) + 0.04 * Math.sin(2 * th + r.sh[2]));
          var x = r.u + Math.cos(th) * rr, y = r.v + Math.sin(th) * rr;
          if (s) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        }
        ctx.closePath();
        if (!ring) { ctx.fillStyle = P.rgba(P.deep, 0.95); ctx.fill(); ctx.strokeStyle = P.rgba(P.line, 0.55); ctx.lineWidth = 1.2; }
        else { ctx.strokeStyle = P.rgba(P.steel, 0.35); ctx.lineWidth = 1; }
        ctx.stroke();
      }
    }
  }

  function drawLanterns() {
    var gs = 0.5 + glow * 0.9;
    for (var n = 0; n < lanterns.length; n++) {
      var l = lanterns[n], f = flick(l), R = l.s * (5 + glow * 4);
      ctx.globalAlpha = Math.min(1, 0.55 * f * gs);
      ctx.drawImage(glowSprite, l.u - R, l.v - R, R * 2, R * 2);
    }
    ctx.globalAlpha = 1;
    for (var m = 0; m < lanterns.length; m++) {
      var L2 = lanterns[m], fl = flick(L2), s = L2.s * (1 + 0.03 * Math.sin(time * 1.7 + L2.ph));
      var col = L2.acc > 0 ? P.mix(P.line, P.accent, Math.min(1, L2.acc * 1.4)) : P.line;
      ctx.save();
      ctx.translate(L2.u, L2.v);
      ctx.rotate(L2.ang);
      ctx.fillStyle = P.rgba(col, 0.2);
      ctx.fillRect(-s, -s, s * 2, s * 2);
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = P.rgba(col, 0.9);
      ctx.strokeRect(-s, -s, s * 2, s * 2);
      ctx.lineWidth = 1;
      ctx.strokeStyle = P.rgba(col, 0.35);
      ctx.beginPath();
      ctx.moveTo(-s, -s); ctx.lineTo(s, s); ctx.moveTo(s, -s); ctx.lineTo(-s, s);
      ctx.stroke();
      var c = s * 0.48;
      ctx.fillStyle = P.rgba(col, 0.55 + 0.4 * fl);
      ctx.fillRect(-c, -c, c * 2, c * 2);
      ctx.restore();
    }
  }

  function drawRings(dt) {
    ctx.lineWidth = 1;
    for (var n = rings.length - 1; n >= 0; n--) {
      var rg = rings[n];
      rg.t += dt;
      var a = 1 - rg.t / 1.8;
      if (a <= 0) { rings.splice(n, 1); continue; }
      ctx.strokeStyle = P.rgba(P.accent, a * 0.5);
      ctx.beginPath();
      ctx.arc(rg.u, rg.v, 8 + rg.t * 80, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx = P.fit(canvas, function (w, h, dpr) { W = w; H = h; DPR = dpr || 1; alloc(); });

  /* ---------------------------------------------------------- 操作 */
  function toSim(e) { return portrait ? { u: e.clientY, v: e.clientX } : { u: e.clientX, v: e.clientY }; }
  var down = false, last = null, lastT = 0, held = null;

  function splatFlow(u, v, du, dv, rad, radial) {
    var gi = u / GS, gj = v / GS, R = rad / GS;
    for (var j = Math.max(0, Math.floor(gj - R)); j <= Math.min(GY - 1, Math.ceil(gj + R)); j++) {
      for (var i = Math.max(0, Math.floor(gi - R)); i <= Math.min(GX - 1, Math.ceil(gi + R)); i++) {
        var dx = i - gi, dy = j - gj, d = Math.hypot(dx, dy) / R;
        if (d >= 1) continue;
        var w = (1 - d * d), k = j * GX + i;
        if (radial) { var dd = Math.hypot(dx, dy) + 0.3; fu[k] += dx / dd * radial * w; fv[k] += dy / dd * radial * w; }
        else { fu[k] += (du - fu[k]) * w * 0.6; fv[k] += (dv - fv[k]) * w * 0.6; }
      }
    }
  }

  var pid = null;   /* 操作を始めた指。ほかの指の押す・動かす・離すは無視する */
  canvas.addEventListener('pointerdown', function (e) {
    if (pid !== null) return;
    pid = e.pointerId;
    down = true; last = toSim(e); lastT = performance.now();
    var p = last, R = Math.max(110, VW * 0.22);
    /* まわりの灯籠を押しのける */
    for (var n = 0; n < lanterns.length; n++) {
      var l = lanterns[n], dx = l.u - p.u, dy = l.v - p.v, d = Math.hypot(dx, dy) + 0.01;
      if (d < R) { var f = (1 - d / R) * 220; l.vu += dx / d * f; l.vv += dy / d * f; l.om += (Math.random() - 0.5) * 2; }
    }
    splatFlow(p.u, p.v, 0, 0, R * 0.8, 90);
    held = newLantern(p.u, p.v, 1);
    held.vu = 0;
    lanterns.push(held);
    drop(p.u, p.v, 1.6, 5);
    rings.push({ u: p.u, v: p.v, t: 0 });
    SFX.play('spawn');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== pid) return;
    if (!down) return;
    var p = toSim(e), now = performance.now(), dist = Math.hypot(p.u - last.u, p.v - last.v);
    if (dist < 4) return;
    var dts = Math.max(0.016, (now - lastT) / 1000);
    var du = clamp((p.u - last.u) / dts, -700, 700), dv = clamp((p.v - last.v) / dts, -700, 700);
    var n = Math.ceil(dist / 16);
    for (var i = 1; i <= n; i++) {
      var u = last.u + (p.u - last.u) * i / n, v = last.v + (p.v - last.v) * i / n;
      splatFlow(u, v, du, dv, 90, 0);
      if (i === n) drop(u, v, 0.9, 3);
    }
    /* 指のそばの灯籠は、指と同じ向きにすぐ動く */
    for (var m = 0; m < lanterns.length; m++) {
      var l = lanterns[m], d = Math.hypot(l.u - p.u, l.v - p.v);
      if (d < 80) { var w = (1 - d / 80) * 0.7; l.vu += (du - l.vu) * w; l.vv += (dv - l.vv) * w; }
    }
    if (held && held.acc > 0) { held.u += (p.u - held.u) * 0.5; held.v += (p.v - held.v) * 0.5; held.vu = du; held.vv = dv; held.acc = 1; }
    last = p; lastT = now;
    SFX.play('move', 140);
  });
  function up(e) {
    if (e.pointerId !== pid) return;
    pid = null; down = false; held = null;
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  function readCtl() {
    amount = document.getElementById('k-amount').value / 100;
    current = document.getElementById('k-current').value / 100;
    glow = document.getElementById('k-glow').value / 100;
    U0 = 18 + current * 80;
  }
  ['k-amount', 'k-current', 'k-glow'].forEach(function (id) {
    document.getElementById(id).addEventListener('input', readCtl);
  });
  readCtl();

  /* ---------------------------------------------------------- 回す */
  var prevT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - prevT) / 1000));
    prevT = now;
    time += dt;
    shedVortices(dt);
    stepFinger(dt);
    stepLanterns(dt);
    stepTracers(dt);
    stepWater(); stepWater();
    lightMap();

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (portrait) ctx.transform(0, 1, 1, 0, 0, 0);
    shade();
    drawTracers();
    drawRocks();
    drawLanterns();
    drawRings(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
