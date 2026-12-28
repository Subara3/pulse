<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('symicon');

$pageName = 'symicon';
$pageTitle = 'SYMICON - PULSE';
$pageDesc = '回転対称の模様が画面の中央でゆっくり回りながら、少しずつ形を変える。押すとそこの模様が押し広げられて水色に光り、なぞると模様が指の向きに流される。';
$pageCanonical = 'https://pulse.subara3.com/symicon.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-spin">SPIN</label><input type="range" id="k-spin" min="0" max="100" value="15"></div>
  <div class="ctl-row"><label for="k-drift">DRIFT</label><input type="range" id="k-drift" min="0" max="100" value="50"></div>
  <div class="ctl-btns"><button type="button" id="k-next">NEXT</button></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0;
  var ctx = P.fit(canvas, function (w, h) { W = w; H = h; alloc(); });

  /*
   * 対称カオス写像（Field & Golubitsky）:
   *   z' = (λ + α|z|² + β Re(zⁿ) + iω) z + γ z̄ⁿ⁻¹
   * n 回の回転対称を持つ。1 点を何百万回も跳ねさせ、落ちた場所の濃さを描く。
   * 係数を少しだけ揺らすと、紋章の形がゆっくり呼吸する。
   */
  /* l=λ, a=α, b=β（Re(zⁿ) の係数）, g=γ（z̄ⁿ⁻¹ の係数）, w=ω。どれも点が 1 か所に固まらない組だけを選んである */
  var ICONS = [
    { n: 6, l: -2.7, a: 5, b: 1.5, g: 1, w: 0 },
    { n: 7, l: -2.08, a: 1, b: -0.1, g: 0.167, w: 0 },
    { n: 3, l: 1.56, a: -1, b: 0.1, g: -0.82, w: 0 },
    { n: 5, l: 2.6, a: -2, b: 0, g: -0.5, w: 0 },
    { n: 5, l: -2.5, a: 5, b: -1.9, g: 1, w: 0.188 },
    { n: 23, l: 2.409, a: -2.5, b: 0, g: 0.9, w: 0 },
    { n: 9, l: -2.05, a: 3, b: -16.79, g: 1, w: 0 },
    { n: 5, l: -2.34, a: 2, b: 0.2, g: 0.1, w: 0 },
    { n: 4, l: -1.86, a: 2, b: 0, g: 1, w: 0.1 },
    { n: 16, l: 2.39, a: -2.5, b: -0.1, g: 0.9, w: -0.15 },
    { n: 6, l: -2.42, a: 1, b: -0.04, g: 0.14, w: 0.088 }
  ];
  var cur = ICONS[Math.floor(Math.random() * ICONS.length)];

  var n = 5, lam = 0, alp = 0, gam = 0, bet = 0, omg = 0;
  var zx = 0.1, zy = 0.01, resets = 0, warm = 0, probe = [];
  function iter() {
    var r2 = zx * zx + zy * zy;
    if (r2 > 100 || r2 !== r2) { zx = (Math.random() - 0.5) * 0.2; zy = (Math.random() - 0.5) * 0.2; resets++; warm = 40; return; }
    /* zⁿ⁻¹ を極形式でなく掛け算で作る（atan2 を避けて速く） */
    var pr = 1, pi = 0;
    for (var k = 1; k < n; k++) { var t = pr * zx - pi * zy; pi = pr * zy + pi * zx; pr = t; }
    var znr = pr * zx - pi * zy;                 // Re(zⁿ)
    var s = lam + alp * r2 + bet * znr;
    var nx = s * zx - omg * zy + gam * pr;       // z̄ⁿ⁻¹ = conj(zⁿ⁻¹)
    var ny = s * zy + omg * zx - gam * pi;
    zx = nx; zy = ny;
  }

  /* 形の大きさを測る（中央の 99% が収まる半径） */
  function measure(ic) {
    n = ic.n; lam = ic.l; alp = ic.a; gam = ic.g; bet = ic.b; omg = ic.w;
    zx = 0.01; zy = 0.003;
    var rs = [];
    for (var i = 0; i < 30000; i++) { iter(); if (i > 300) rs.push(Math.sqrt(zx * zx + zy * zy)); }
    rs.sort(function (a, b) { return a - b; });
    return rs[Math.floor(rs.length * 0.995)] || 1;
  }
  ICONS.forEach(function (ic) { ic.r = measure(ic); });

  /* ---------------------------------------------------------- 濃度の格子 */
  var den, dbit, px32, img, buf, bctx, NX, NY, peak = 6;
  /* 画面を 64×32 画素の区画に分け、何か描かれた区画だけを塗り直す。空いた所は前に塗った地の色のまま */
  var HOT, BW, BH;   /* 値は入れない（この行より先に alloc() が走っている） */
  function blocks(w, h) { BW = Math.ceil(w / 64) + 1; BH = Math.ceil(h / 32) + 1; HOT = new Uint8Array(BW * BH).fill(1); }
  function alloc() {
    NX = Math.round(W); NY = Math.round(H);
    if (NX * NY > 1400000) { var s = Math.sqrt(1400000 / (NX * NY)); NX = Math.round(NX * s); NY = Math.round(NY * s); }
    den = new Float32Array(NX * NY);
    img = new ImageData(NX, NY);
    blocks(NX, NY);
    dbit = new Int32Array(den.buffer); px32 = new Uint32Array(img.data.buffer);
    buf = document.createElement('canvas'); buf.width = NX; buf.height = NY;
    bctx = buf.getContext('2d');
  }
  var LUT = new Uint8Array(256 * 3), LUTA = new Uint8Array(256 * 3);
  for (var i = 0; i < 256; i++) {
    var c = P.ramp(0.04 + Math.pow(i / 255, 0.85) * 0.96), ca = P.rampAccent(0.08 + i / 255 * 0.92);
    LUT[i * 3] = c[0]; LUT[i * 3 + 1] = c[1]; LUT[i * 3 + 2] = c[2];
    LUTA[i * 3] = ca[0]; LUTA[i * 3 + 1] = ca[1]; LUTA[i * 3 + 2] = ca[2];
  }
  var BG = P.bg, DEEP = P.deep;
  /* 濃さ → 色の表。画素ごとに対数を計算すると重いので、Float32 の上位ビット（指数 + 仮数 8 桁）を番号にして引く */
  var fbit = new Float32Array(1), ibit = new Int32Array(fbit.buffer);
  function bin(v) { fbit[0] = v; return ibit[0] >> 15; }
  var B0 = bin(0.01), B1 = bin(4194304), BLOG = new Float32Array(65536);
  for (var bi = B0; bi <= B1; bi++) { ibit[0] = (bi << 15) | 0x4000; BLOG[bi] = Math.log(1 + fbit[0]); }
  var T32 = new Uint32Array(65536), TIX = new Uint8Array(65536);
  var BVIS = bin(0.05), BGW = (255 << 24 | BG[2] << 16 | BG[1] << 8 | BG[0]) >>> 0;
  T32.fill(BGW);

  /* ---------------------------------------------------------- 状態 */
  var t = 0, rot = 0, spin = 0.35, drift = 0.5, driftK = 1;
  var scale = 1, scaleT = 1;
  var lens = { x: 0, y: 0, s: 0, on: false };
  var fade = 1;        // 入れ替え中は 0 → 1

  function setParams() {
    var d = drift * driftK;
    n = cur.n;
    lam = cur.l + d * 0.014 * Math.sin(t * 0.11);
    bet = cur.b + d * 0.012 * Math.sin(t * 0.083 + 1.3);
    gam = cur.g + d * 0.012 * Math.sin(t * 0.067 + 2.1);
    alp = cur.a; omg = cur.w;
  }

  function scatter(cnt) {
    var cx = NX / 2, cy = NY / 2, sc = Math.min(NX, NY) * 0.45 / cur.r * scale;
    var cs = Math.cos(rot) * sc, sn = Math.sin(rot) * sc;
    var r0 = resets;
    /* iter() と同じ計算。1 フレームに 5 万回回るので、ここに開いて書く */
    var X = zx, Y = zy, L = lam, A = alp, B = bet, G = gam, O = omg, NN = n, D = den, w = NX, h = NY, HB = HOT, bw = BW;
    for (var i = 0; i < cnt; i++) {
      var r2 = X * X + Y * Y;
      if (r2 > 100 || r2 !== r2) { X = (Math.random() - 0.5) * 0.2; Y = (Math.random() - 0.5) * 0.2; resets++; warm = 40; }
      else {
        var pr = 1, pi = 0;
        for (var k = 1; k < NN; k++) { var tt = pr * X - pi * Y; pi = pr * Y + pi * X; pr = tt; }
        var s = L + A * r2 + B * (pr * X - pi * Y), nx = s * X - O * Y + G * pr;
        Y = s * Y + O * X - G * pi; X = nx;
      }
      if (warm > 0) { warm--; continue; }      // 振り出し直後の飛び散りは描かない
      var x = cx + X * cs - Y * sn, y = cy - (X * sn + Y * cs);
      var ix = x | 0, iy = y | 0;
      if (ix >= 0 && iy >= 0 && ix < w && iy < h) { D[iy * w + ix] += 1; HB[(iy >> 5) * bw + (ix >> 6)] = 1; }
      if ((i & 511) === 0 && probe.length < 160) probe.push(((X / cur.r * 40) | 0) * 1000 + ((Y / cur.r * 40) | 0));
    }
    zx = X; zy = Y;
    /* 点が数か所に固まってしまったら（周期軌道に落ちた）、揺らしを止めて振り出しからやり直す */
    var uniq = {}, nu = 0;
    for (var p = 0; p < probe.length; p++) if (!uniq[probe[p]]) { uniq[probe[p]] = 1; nu++; }
    if (probe.length > 60 && nu < 30) { driftK = 0; zx = 0.01 + Math.random() * 0.05; zy = 0.003; warm = 200; }
    probe.length = 0;
    /* 揺らしすぎて点が逃げるなら、揺らしを弱める */
    if (resets - r0 > cnt * 0.01) driftK = Math.max(0, driftK - 0.1);
    else driftK = Math.min(1, driftK + 0.002);
  }

  /* レンズの中だけを塗り直す。画素ごとに回るので、配列は引数で受け取る */
  function lensPass(x0, x1, y0, y1, lx, ly, lr, ls, den, dbit, px32, d, LENS, LUT, LUTA, TIX, BGW, BVIS, NX, NY) {
    var lr2 = lr * lr, q = 1024 / lr;
    for (var py = y0; py <= y1; py++) for (var px = x0; px <= x1; px++) {
      var dx = px - lx, dy = py - ly, r2 = dx * dx + dy * dy;
      if (r2 >= lr2) continue;
      var f = LENS[(Math.sqrt(r2) * q + 0.5) | 0], k = py * NX + px;
      var sx = (lx + dx * f + 0.5) | 0, sy = (ly + dy * f + 0.5) | 0;
      var b = sx < NX && sy < NY ? dbit[sy * NX + sx] >> 15 : 0;
      if (b < BVIS) { px32[k] = BGW; continue; }
      var wa = Math.min(1, (1 - r2 / lr2) * 1.6) * ls * 0.75, li = TIX[b] * 3, o = k * 4;
      d[o] = LUT[li] + (LUTA[li] - LUT[li]) * wa; d[o + 1] = LUT[li + 1] + (LUTA[li + 1] - LUT[li + 1]) * wa;
      d[o + 2] = LUT[li + 2] + (LUTA[li + 2] - LUT[li + 2]) * wa;
    }
  }
  var LENS = new Float32Array(1025);
  /* 全画素を回る部分だけを小さな関数に分け、1 行ぶんずつ呼ぶ（大きな関数の中だと、ブラウザの最適化が効きにくい） */
  function tone(k, end, den, dbit, px32, T32, decay) {
    var mx = 0;
    for (; k < end; k++) {
      /* 点のある所とない所が細かく混ざるので、if で分けず全画素を同じ手順で処理する */
      var v = den[k];
      mx = Math.max(mx, v);
      px32[k] = T32[dbit[k] >> 15];
      den[k] = Math.max(0, v * decay - 1e-5);
    }
    return mx;
  }
  /* 何十万回も回る計算なので、外側の変数は引数で受け取ってから使う（毎回読みに行くより数倍速い） */
  function shade() { return shadeIn(den, dbit, px32, img, NX, NY, LUT, LUTA, LENS, T32, TIX, BLOG, BG, BGW, B0, B1, BVIS, fade); }
  function shadeIn(den, dbit, px32, img, NX, NY, LUT, LUTA, LENS, T32, TIX, BLOG, BG, BGW, B0, B1, BVIS, fade) {
    var d = img.data, len = NX * NY, mx = 0, decay = 0.97;
    var inv = 1 / Math.log(1 + peak);
    var lx = lens.x / W * NX, ly = lens.y / H * NY, lr = Math.min(NX, NY) * 0.26, lr2 = lr * lr, ls = lens.s;
    var ex = 1 + 0.7 * ls, b, li, l;
    for (b = BVIS; b <= B1; b++) {
      l = BLOG[b] * inv;
      l = l < 0.14 ? 0 : (l - 0.14) / 0.86 * fade;     // ぽつんと落ちた点は地に沈める
      if (l > 1) l = 1;
      TIX[b] = l * 255; li = TIX[b] * 3;
      T32[b] = 255 << 24 | LUT[li + 2] << 16 | LUT[li + 1] << 8 | LUT[li];
    }
    for (var tb = 0; tb < BH; tb++) for (var ta = 0; ta < BW; ta++) {
      if (!HOT[tb * BW + ta]) continue;
      var bx1 = Math.min(NX, ta * 64 + 64), by1 = Math.min(NY, tb * 32 + 32), bm = 0;
      for (var by = tb * 32; by < by1; by++) bm = Math.max(bm, tone(by * NX + ta * 64, by * NX + bx1, den, dbit, px32, T32, decay));
      if (bm < 0.05) HOT[tb * BW + ta] = 0;
      if (bm > mx) mx = bm;
    }
    if (ls > 0.01) {
      /* レンズ: 指の下を拡大して見せる（描いた後の見え方だけを曲げるので、押した瞬間に効く） */
      var x0 = Math.max(0, Math.ceil(lx - lr)), x1 = Math.min(NX - 1, Math.floor(lx + lr));
      var y0 = Math.max(0, Math.ceil(ly - lr)), y1 = Math.min(NY - 1, Math.floor(ly + lr));
      for (var q = 0; q <= 1024; q++) LENS[q] = q ? Math.pow(q / 1024, ex - 1) : 0;
      for (var hb = y0 >> 5; hb <= y1 >> 5; hb++) for (var ha = x0 >> 6; ha <= x1 >> 6; ha++) HOT[hb * BW + ha] = 1;
      lensPass(x0, x1, y0, y1, lx, ly, lr, ls, den, dbit, px32, d, LENS, LUT, LUTA, TIX, BGW, BVIS, NX, NY);
    }
    peak += (Math.max(4, mx * 0.6) - peak) * 0.04;
    warpPass(function (v, o, w) {
      if (v < 0.05) { d[o] = BG[0]; d[o + 1] = BG[1]; d[o + 2] = BG[2]; return; }
      var l = BLOG[bin(v)] * inv; l = l < 0.14 ? 0 : (l - 0.14) / 0.86 * fade; l = Math.min(1, l * (1 + 2.6 * w) + 0.4 * w * (l > 0 ? 1 : 0));
      var q = ((l * 255) | 0) * 3, ww = w * 0.8;
      d[o] = LUT[q] + (LUTA[q] - LUT[q]) * ww; d[o + 1] = LUT[q + 1] + (LUTA[q + 1] - LUT[q + 1]) * ww; d[o + 2] = LUT[q + 2] + (LUTA[q + 2] - LUT[q + 2]) * ww;
    });
    bctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(buf, 0, 0, W, H);
  }

  var hold = 0, swapping = false;
  function next() {
    if (swapping) return;
    swapping = true;
    SFX.play('grow', 3000);
  }

  /* ---------------------------------------------------------- 指でずらす場（描いた後の見え方だけを動かす） */
  /* 粗い格子の各点に「ずらし量」を持たせる。押すとそこが押し広げられ、なぞると点が指の向きに流される。
     ずらしは 1 秒ほどで元に戻る。描き終えた濃さの画像を読み替えるだけなので、押した瞬間に効く */
  var FS = 12, FW = 0, FH = 0, FDX = null, FDY = null, FG = null, fLast = performance.now(), fActive = false;
  function fieldFit() {
    var w = Math.ceil(NX / FS) + 2, h = Math.ceil(NY / FS) + 2;
    if (w !== FW || h !== FH) { FW = w; FH = h; FDX = new Float32Array(FW * FH); FDY = new Float32Array(FW * FH); FG = new Float32Array(FW * FH); }
  }
  function fieldAdd(sx, sy, vx, vy, bulge) {
    fieldFit();
    var gx = sx / W * NX, gy = sy / H * NY, sc = NX / W, R = 130 * sc;
    var kx = vx * sc, ky = vy * sc;
    for (var j = 0; j < FH; j++) for (var i = 0; i < FW; i++) {
      var dx = i * FS - gx, dy = j * FS - gy, r = Math.sqrt(dx * dx + dy * dy);
      if (r >= R) continue;
      var f = 1 - r / R; f *= f;
      var k = j * FW + i, tx = FDX[k] + kx * f, ty = FDY[k] + ky * f;
      if (bulge && r > 0.5) { tx += dx / r * bulge * sc * f; ty += dy / r * bulge * sc * f; }
      var m = Math.sqrt(tx * tx + ty * ty), lim = 55 * sc;
      if (m > lim) { tx *= lim / m; ty *= lim / m; }
      FDX[k] = tx; FDY[k] = ty;
      FG[k] = Math.min(1, FG[k] + Math.sqrt(f) * 1.6);          // 触ったところの模様を明るく灯す
    }
    fActive = true;
  }
  /* 何十万回も回る計算なので、外側の変数は引数で受け取ってから使う（毎回読みに行くより数倍速い） */
  function warpPass(paint) { fieldFit(); return warpPassIn(paint, FDX, FDY, FG, FW, FH, FS, den, NX, NY); }
  function warpPassIn(paint, FDX, FDY, FG, FW, FH, FS, den, NX, NY) {
    var now = performance.now(), dt = Math.min(0.05, (now - fLast) / 1000); fLast = now;
    if (!fActive) return;
    fieldFit();
    var dec = Math.exp(-dt * 1.5), any = false;
    var gdec = Math.exp(-dt * 0.6);
    for (var n = 0; n < FW * FH; n++) { FDX[n] *= dec; FDY[n] *= dec; FG[n] *= gdec; if (FDX[n] * FDX[n] + FDY[n] * FDY[n] > 0.09 || FG[n] > 0.01) any = true; }
    if (!any) { fActive = false; return; }
    var lim = 55 * NX / W;
    for (var cj = 0; cj < FH - 1; cj++) for (var ci = 0; ci < FW - 1; ci++) {
      var k0 = cj * FW + ci, k1 = k0 + 1, k2 = k0 + FW, k3 = k2 + 1;
      var big = Math.max(Math.abs(FDX[k0]), Math.abs(FDY[k0]), Math.abs(FDX[k1]), Math.abs(FDY[k1]),
                         Math.abs(FDX[k2]), Math.abs(FDY[k2]), Math.abs(FDX[k3]), Math.abs(FDY[k3]));
      var gmax = Math.max(FG[k0], FG[k1], FG[k2], FG[k3]);
      if (big < 0.3 && gmax < 0.01) continue;
      var x0 = ci * FS, y0 = cj * FS;
      HOT[(y0 >> 5) * BW + (x0 >> 6)] = HOT[(y0 >> 5) * BW + (x0 + FS - 1 >> 6)] = HOT[(y0 + FS - 1 >> 5) * BW + (x0 >> 6)] = HOT[(y0 + FS - 1 >> 5) * BW + (x0 + FS - 1 >> 6)] = 1;
      for (var yy = y0; yy < y0 + FS && yy < NY; yy++) {
        var v = (yy - y0) / FS;
        for (var xx = x0; xx < x0 + FS && xx < NX; xx++) {
          var u = (xx - x0) / FS;
          var ddx = (FDX[k0] * (1 - u) + FDX[k1] * u) * (1 - v) + (FDX[k2] * (1 - u) + FDX[k3] * u) * v;
          var ddy = (FDY[k0] * (1 - u) + FDY[k1] * u) * (1 - v) + (FDY[k2] * (1 - u) + FDY[k3] * u) * v;
          var qx = Math.round(xx - ddx), qy = Math.round(yy - ddy);
          var val = (qx >= 0 && qy >= 0 && qx < NX && qy < NY) ? den[qy * NX + qx] : 0;
          var gg = (FG[k0] * (1 - u) + FG[k1] * u) * (1 - v) + (FG[k2] * (1 - u) + FG[k3] * u) * v;
          paint(val, (yy * NX + xx) * 4, gg);
        }
      }
    }
  }

  /* ---------------------------------------------------------- 操作 */
  canvas.addEventListener('pointerdown', function (e) {
    lens.on = true; lens.x = e.clientX; lens.y = e.clientY;
    fieldAdd(e.clientX, e.clientY, 0, 0, 75);
    canvas.setPointerCapture(e.pointerId);
    SFX.play('ripple', 250);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!lens.on) return;
    fieldAdd(e.clientX, e.clientY, (e.clientX - lens.x) * 0.9, (e.clientY - lens.y) * 0.9, 6);
    lens.x = e.clientX; lens.y = e.clientY;
    SFX.play('move', 220);
  });
  function up() { lens.on = false; }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  document.getElementById('k-spin').addEventListener('input', function () { spin = this.value / 100; });
  document.getElementById('k-drift').addEventListener('input', function () { drift = this.value / 100; });
  spin = document.getElementById('k-spin').value / 100;
  drift = document.getElementById('k-drift').value / 100;
  document.getElementById('k-next').addEventListener('click', function () { next(); SFX.play('click'); });

  /* ---------------------------------------------------------- 回す */
  setParams(); zx = 0.01; zy = 0.003;
  for (var w = 0; w < 6; w++) scatter(60000);
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    t += dt;
    rot += dt * (0.004 + spin * 0.05);
    lens.s += ((lens.on ? 1 : 0) - lens.s) * Math.min(1, dt * (lens.on ? 14 : 0.9));
    if (!swapping) { hold += dt; if (hold > 42) next(); }
    if (swapping) {
      /* 薄れて縮み、次の紋章が広がって出てくる */
      fade = Math.max(0, fade - dt / 1.6);
      if (fade === 0) {
        var c2; do { c2 = ICONS[Math.floor(Math.random() * ICONS.length)]; } while (c2 === cur);
        cur = c2; swapping = false; hold = 0; driftK = 1; scale = 0.85;
        zx = 0.01; zy = 0.003; warm = 300;
      }
    } else if (fade < 1) fade = Math.min(1, fade + dt / 2.2);
    scale += (1 - scale) * Math.min(1, dt * 0.6);
    setParams();
    scatter(52000);
    shade();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
