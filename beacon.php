<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('beacon');

$pageName = 'beacon';
$pageTitle = 'BEACON - PULSE';
$pageDesc = '夜の海に霧が流れ、灯台の光の帯がゆっくり回って、通ったところの霧と小舟を照らしていく。押すと光の帯が指のほうへ向いてそこの霧が水色に光り、なぞると霧が指の動いた向きに流されて、光の帯が指についてくる。';
$pageCanonical = 'https://pulse.subara3.com/beacon.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-speed">SPEED</label><input type="range" id="k-speed" min="0" max="100" value="40"></div>
  <div class="ctl-row"><label for="k-fog">FOG</label><input type="range" id="k-fog" min="0" max="100" value="55"></div>
  <div class="ctl-btns"><button type="button" class="active" data-beams="2">TWO</button><button type="button" data-beams="3">THREE</button></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;

  /* 霧は粗い格子で解き、拡大して描く。
     den: 霧の濃さ / lit: 照らされた明るさ（光が去ってもしばらく残る）/ acc: 触ったところの水色
     ox, oy: 指で流された霧のずれ / puff: 押したところに足した霧 */
  var CS = 5, NX = 0, NY = 0, den, lit, acc, ox, oy, puff, AT, WR, FALL, img, buf, bctx;
  var LX = 0, LY = 0, REACH = 1, island = [];
  var ang = 0, spin = 0.42, beams = 2, fogAmt = 0.55, clock = 0;
  var held = false, aim = 0, activeId = null, finger = null;
  var boats = [];

  /* 濃淡の表（藍→鋼→白 と 藍→シアン→白）を先に作っておく */
  var LUT = new Uint8Array(256 * 3), LUTA = new Uint8Array(256 * 3);
  for (var q = 0; q < 256; q++) {
    var c1 = P.ramp(q / 255), c2 = P.rampAccent(q / 255);
    LUT[q * 3] = c1[0]; LUT[q * 3 + 1] = c1[1]; LUT[q * 3 + 2] = c1[2];
    LUTA[q * 3] = c2[0]; LUTA[q * 3 + 1] = c2[1]; LUTA[q * 3 + 2] = c2[2];
  }

  /* 値ノイズ */
  var PERM = new Uint8Array(512), GRAD = new Float32Array(256);
  for (var p0 = 0; p0 < 256; p0++) { PERM[p0] = p0; GRAD[p0] = Math.random(); }
  for (var p1 = 255; p1 > 0; p1--) { var r0 = Math.floor(Math.random() * (p1 + 1)), t0 = PERM[p1]; PERM[p1] = PERM[r0]; PERM[r0] = t0; }
  for (var p2 = 0; p2 < 256; p2++) PERM[p2 + 256] = PERM[p2];
  function noise(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    xi &= 255; yi &= 255;
    var a = GRAD[PERM[PERM[xi] + yi]], b = GRAD[PERM[PERM[xi + 1] + yi]];
    var c = GRAD[PERM[PERM[xi] + yi + 1]], d = GRAD[PERM[PERM[xi + 1] + yi + 1]];
    var u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  function alloc() {
    CS = Math.max(W * H > 1400000 ? 6 : 5, Math.sqrt(W * H / 90000));   /* とても大きな画面では格子の数に上限を置く */
    NX = Math.ceil(W / CS) + 1; NY = Math.ceil(H / CS) + 1;
    var n = NX * NY;
    den = new Float32Array(n); lit = new Float32Array(n); acc = new Float32Array(n);
    ox = new Float32Array(n); oy = new Float32Array(n); puff = new Float32Array(n);
    img = new ImageData(NX, NY);
    buf = document.createElement('canvas'); buf.width = NX; buf.height = NY;
    bctx = buf.getContext('2d');
    /* 灯台は画面の中ほど。光の帯がどの向きでも画面の端まで届く */
    LX = W * (W > H ? 0.44 : 0.5); LY = H * (W > H ? 0.56 : 0.6);
    REACH = Math.hypot(Math.max(LX, W - LX), Math.max(LY, H - LY));
    /* 灯台から見た各点の角度・帯の太り方・距離による弱まりは動かないので、先に計算しておく */
    AT = new Float32Array(n); WR = new Float32Array(n); FALL = new Float32Array(n);
    for (var aj = 0; aj < NY; aj++) for (var ai = 0; ai < NX; ai++) {
      var ak = aj * NX + ai, adx = ai * CS - LX, ady = aj * CS - LY, ar = Math.sqrt(adx * adx + ady * ady) + 1;
      AT[ak] = Math.atan2(ady, adx);
      WR[ak] = 1 + 14 / (ar * 0.05 + 1);   /* 根元は太く見える */
      FALL[ak] = 1 / (1 + ar / (REACH * 0.8));
    }
    var R = Math.min(W, H) * 0.055 + 14;
    island = [];
    for (var i = 0; i < 48; i++) {
      var a = i / 48 * Math.PI * 2;
      island.push(R * (0.8 + 0.35 * noise(Math.cos(a) * 1.6 + 40, Math.sin(a) * 1.6 + 40)), a);
    }
    boats = [];
    var nb = Math.max(4, Math.round(W * H / 160000));
    for (var b = 0; b < nb; b++) boats.push(newBoat(true));
  }

  function newBoat(anywhere) {
    var dir = Math.random() < 0.5 ? 1 : -1;
    var y = H * (0.08 + Math.random() * 0.84);
    if (Math.abs(y - LY) < 50) y += 90;
    return { x: anywhere ? Math.random() * W : (dir > 0 ? -20 : W + 20), y: y,
      vx: dir * (7 + Math.random() * 9), vy: (Math.random() - 0.5) * 2, glow: 0, seen: 0 };
  }

  /* 光の帯: 最寄りの帯との角度差 */
  function beamGap(a) {
    var per = Math.PI * 2 / beams, d = (a - ang) % per;
    if (d < 0) d += per;
    if (d > per / 2) d -= per;
    return d;
  }

  function update(dt) {
    clock += dt;
    /* 帯の向き。押している間は指へ、離すとそこから回り続ける */
    if (held) {
      var d = beamGap(aim);
      ang += d * Math.min(1, dt * 9);
    } else {
      ang += spin * dt;
    }
    var thr = 0.62 - fogAmt * 0.32, gain = 2.4;
    var wx = clock * 11, wy = clock * 3.5, wx2 = -clock * 6, wy2 = clock * 7;
    var keepLit = Math.exp(-dt / 0.7), keepAcc = Math.exp(-dt / 1.3);
    var keepOff = Math.exp(-dt / 3.2), keepPuff = Math.exp(-dt / 3.5);
    var width = 0.085 + 0.03 * (3 - beams);
    var heldBoost = held ? 1.25 : 1;
    for (var j = 0; j < NY; j++) {
      var y = j * CS;
      for (var i = 0; i < NX; i++) {
        var k = j * NX + i, x = i * CS;
        ox[k] *= keepOff; oy[k] *= keepOff; puff[k] *= keepPuff; acc[k] *= keepAcc;
        var sx = x - ox[k], sy = y - oy[k];
        var f = noise((sx + wx) / 190, (sy + wy) / 190) * 0.62 + noise((sx + wx2) / 64 + 50, (sy + wy2) / 64) * 0.38;
        f = (f - thr) * gain;
        f = f < 0 ? 0 : f > 1 ? 1 : f;
        f = Math.min(1, f + puff[k]);
        den[k] = f;
        /* 照らす量 = 帯の中か × 距離で弱まる × 霧の濃さ */
        var e = beamGap(AT[k]) / (width * WR[k]);
        var b = e > 5 || e < -5 ? 0 : Math.exp(-e * e) * FALL[k] * (0.18 + 0.95 * f) * heldBoost;
        var l = lit[k] * keepLit;
        lit[k] = b > l ? b : l;
      }
    }
  }

  function shade() {
    var d = img.data, n = NX * NY;
    for (var k = 0; k < n; k++) {
      var v = den[k] * 0.11 + lit[k] * 0.92;
      var t = v >= 1 ? 255 : (v * 255) | 0;
      var a = acc[k] > 1 ? 1 : acc[k], o = k * 4, s = t * 3;
      if (a > 0.01) {
        d[o] = LUT[s] + (LUTA[s] - LUT[s]) * a;
        d[o + 1] = LUT[s + 1] + (LUTA[s + 1] - LUT[s + 1]) * a;
        d[o + 2] = LUT[s + 2] + (LUTA[s + 2] - LUT[s + 2]) * a;
      } else {
        d[o] = LUT[s]; d[o + 1] = LUT[s + 1]; d[o + 2] = LUT[s + 2];
      }
      d[o + 3] = 255;
    }
    bctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    ctx.drawImage(buf, 0, 0, NX * CS, NY * CS);
  }

  function litAt(x, y) {
    var i = Math.round(x / CS), j = Math.round(y / CS);
    if (i < 0 || j < 0 || i >= NX || j >= NY) return 0;
    return lit[j * NX + i];
  }

  function drawBoats(dt) {
    for (var n = 0; n < boats.length; n++) {
      var b = boats[n];
      b.x += b.vx * dt; b.y += b.vy * dt + Math.sin(clock * 0.7 + n) * 2 * dt;
      if (b.x < -40 || b.x > W + 40) { boats[n] = newBoat(false); continue; }
      var g = Math.min(1, litAt(b.x, b.y) * 1.6);
      if (g > 0.5 && b.seen <= 0) { SFX.play('tick', 2600); b.seen = 4; }
      b.seen -= dt;
      var al = 0.25 + g * 0.7, s = b.vx > 0 ? 1 : -1;
      /* 船体と、後ろに開く航跡 */
      ctx.strokeStyle = P.rgba(P.steel, 0.25 + g * 0.35);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(b.x - s * 6, b.y); ctx.lineTo(b.x - s * 34, b.y - 7);
      ctx.moveTo(b.x - s * 6, b.y); ctx.lineTo(b.x - s * 34, b.y + 7);
      ctx.stroke();
      ctx.strokeStyle = P.rgba(P.line, al);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(b.x - s * 7, b.y); ctx.lineTo(b.x + s * 6, b.y); ctx.stroke();
      if (g > 0.2) {
        ctx.fillStyle = P.rgba(P.line, (g - 0.2) * 0.8);
        ctx.beginPath(); ctx.arc(b.x, b.y, 1.6, 0, 6.2832); ctx.fill();
      }
    }
  }

  function drawIsland() {
    for (var ring = 3; ring >= 0; ring--) {
      var sc = 1 + ring * 0.45;
      ctx.beginPath();
      for (var i = 0; i < island.length; i += 2) {
        var r = island[i] * sc, a = island[i + 1];
        var x = LX + Math.cos(a) * r, y = LY + Math.sin(a) * r * 0.82;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      if (ring === 0) { ctx.fillStyle = P.rgba(P.deep, 0.95); ctx.fill(); }
      ctx.strokeStyle = P.rgba(ring === 0 ? P.line : P.steel, ring === 0 ? 0.55 : 0.32 - ring * 0.07);
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    /* 灯台の灯。帯の向きに短い光の芯を引く */
    var core = held ? P.accent : P.line;
    for (var m = 0; m < beams; m++) {
      var a2 = ang + m * Math.PI * 2 / beams;
      var len = REACH * 0.5;
      var gr = ctx.createLinearGradient(LX, LY, LX + Math.cos(a2) * len, LY + Math.sin(a2) * len);
      gr.addColorStop(0, P.rgba(core, 0.55));
      gr.addColorStop(1, P.rgba(core, 0));
      ctx.strokeStyle = gr;
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(LX, LY); ctx.lineTo(LX + Math.cos(a2) * len, LY + Math.sin(a2) * len); ctx.stroke();
    }
    ctx.fillStyle = P.rgba(P.line, 0.9);
    ctx.beginPath(); ctx.arc(LX, LY, 4.5, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = P.rgba(core, 0.6);
    ctx.beginPath(); ctx.arc(LX, LY, 9, 0, 6.2832); ctx.stroke();
  }

  /* 指のまわりに霧を足す・流す・水色にする */
  function touch(x, y, rad, vx, vy, add, tint) {
    var ci = x / CS, cj = y / CS, rr = rad / CS;
    var i0 = Math.max(0, Math.floor(ci - rr)), i1 = Math.min(NX - 1, Math.ceil(ci + rr));
    var j0 = Math.max(0, Math.floor(cj - rr)), j1 = Math.min(NY - 1, Math.ceil(cj + rr));
    for (var j = j0; j <= j1; j++) {
      for (var i = i0; i <= i1; i++) {
        var d2 = ((i - ci) * (i - ci) + (j - cj) * (j - cj)) / (rr * rr);
        if (d2 >= 1) continue;
        var w = (1 - d2) * (1 - d2), k = j * NX + i;
        ox[k] += vx * w; oy[k] += vy * w;
        puff[k] = Math.min(0.9, puff[k] + add * w);
        acc[k] = Math.min(1, acc[k] + tint * w);
        lit[k] = Math.max(lit[k], 0.45 * w * tint);
      }
    }
  }

  ctx = P.fit(canvas, function (w, h) { W = w; H = h; alloc(); });

  /* ---------------------------------------------------------- 操作 */
  function setAim(x, y) { aim = Math.atan2(y - LY, x - LX); }
  canvas.addEventListener('pointerdown', function (e) {
    if (activeId !== null) return;
    activeId = e.pointerId;
    held = true;
    finger = { x: e.clientX, y: e.clientY };
    setAim(finger.x, finger.y);
    touch(finger.x, finger.y, 70, 0, 0, 0.55, 1);
    SFX.play('spawn');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== activeId) return;
    var x = e.clientX, y = e.clientY, dx = x - finger.x, dy = y - finger.y;
    var dist = Math.hypot(dx, dy);
    if (dist < 4) return;
    var n = Math.ceil(dist / 12);
    for (var i = 1; i <= n; i++) {
      touch(finger.x + dx * i / n, finger.y + dy * i / n, 60, dx / n * 1.6, dy / n * 1.6, 0.06, 0.35);
    }
    finger = { x: x, y: y };
    setAim(x, y);
    SFX.play('move', 160);
  });
  function up(e) {
    if (e.pointerId !== activeId) return;
    activeId = null; held = false; finger = null;
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  var kSpeed = document.getElementById('k-speed'), kFog = document.getElementById('k-fog');
  function readSpeed() { spin = 0.12 + kSpeed.value / 100 * 0.75; }
  function readFog() { fogAmt = kFog.value / 100; }
  kSpeed.addEventListener('input', readSpeed);
  kFog.addEventListener('input', readFog);
  var beamBtns = document.querySelectorAll('[data-beams]');
  beamBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      beamBtns.forEach(function (o) { o.classList.toggle('active', o === b); });
      beams = +b.dataset.beams;
      SFX.play('toggle');
    });
  });
  /* 共有リンクから開いたとき、復元された値を拾う */
  readSpeed(); readFog();
  beamBtns.forEach(function (b) { if (b.classList.contains('active')) beams = +b.dataset.beams; });

  /* 開いた瞬間から霧が照らされているように、少し回しておく */
  for (var w0 = 0; w0 < 24; w0++) update(0.05);

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));
    lastT = now;
    update(dt);
    shade();
    P.grid(ctx, W, H, { alpha: 0.6 });
    drawBoats(dt);
    drawIsland();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
