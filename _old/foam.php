<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('foam');

$pageName = 'foam';
$pageTitle = 'FOAM - PULSE';
$pageDesc = '泡が押し合い、境目の膜が少しずつ曲がって、小さな泡から縮んで消え、大きくなりすぎた泡の中には新しい小さな泡がまとまって湧く。押さえるとその泡が水色の膜でふくらんでまわりの泡を押しのけ、なぞると指のまわりの泡が膜ごと指についてきて、離すと元の大きさに戻っていく。';
$pageCanonical = 'https://pulse.subara3.com/foam.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-pace">PACE</label><input type="range" id="k-pace" min="0" max="100" value="40"></div>
  <div class="ctl-row"><label for="k-froth">FROTH</label><input type="range" id="k-froth" min="0" max="100" value="45"></div>
  <div class="ctl-btns"><button type="button" id="k-fresh">FRESH</button></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;

  /* 泡 i は中心 c と重み w を持ち、点 x は |x − c| − w がいちばん小さい泡に属する。
     重みの差が境目を曲げ、小さい泡は外へふくらんだ膜で囲まれる */
  var S = 2.5, NX, NY, LAB, GAP, img, buf, bctx;
  var MAXB = 320, n = 0;
  var bx = new Float32Array(MAXB), by = new Float32Array(MAXB), bw = new Float32Array(MAXB);
  var vx = new Float32Array(MAXB), vy = new Float32Array(MAXB), vw = new Float32Array(MAXB);
  var tint = new Float32Array(MAXB), born = new Float32Array(MAXB);
  var area = new Float32Array(MAXB), sx = new Float32Array(MAXB), sy = new Float32Array(MAXB), sides = new Uint8Array(MAXB);
  var adj = new Uint8Array(MAXB * MAXB);
  var TS = 8, BS = 4, TX, TY, CS, CI = new Int16Array(65536), CD = new Float32Array(65536), LI = new Int16Array(MAXB), LD = new Float32Array(MAXB), TD = new Float32Array(MAXB);
  var pace = 0.4, froth = 0.45;

  function alloc() {
    S = Math.max(2.5, Math.sqrt(W * H / 400000));   /* とても大きな画面では格子の数に上限を置く */
    NX = Math.ceil(W / S); NY = Math.ceil(H / S);
    LAB = new Int16Array(NX * NY);
    LAB2 = new Int16Array(NX * NY);
    GAP = new Float32Array(NX * NY);
    PB = new Float32Array(NX * NY);
    img = new ImageData(NX, NY);
    buf = document.createElement('canvas');
    buf.width = NX; buf.height = NY;
    bctx = buf.getContext('2d');
    TX = Math.ceil(NX / TS); TY = Math.ceil(NY / TS);
    CS = new Int32Array(TX * TY * 2);
    px32 = new Uint32Array(img.data.buffer);
    fresh();
  }
  var px32, PB, LAB2, bigA = 0, bigX = 0, bigY = 0;
  var fade = new Float32Array(MAXB), ext = new Float32Array(MAXB);

  function add(x, y, w, t) {
    if (n >= MAXB) return -1;
    bx[n] = x; by[n] = y; bw[n] = w; vx[n] = vy[n] = vw[n] = 0;
    tint[n] = t || 0; born[n] = 1; fade[n] = 1; ext[n] = 0;
    return n++;
  }
  function remove(i) {
    n--;
    if (grab === n) grab = i; else if (grab === i) grab = -1;
    bx[i] = bx[n]; by[i] = by[n]; bw[i] = bw[n]; vx[i] = vx[n]; vy[i] = vy[n]; vw[i] = vw[n];
    tint[i] = tint[n]; born[i] = born[n]; fade[i] = fade[n]; ext[i] = ext[n];
  }
  function fresh() {
    n = 0;
    var count = Math.round(NX * NY / 700);
    for (var i = 0; i < count; i++) add(Math.random() * NX, Math.random() * NY, Math.random() * 5, 0);
    for (i = 0; i < n; i++) born[i] = 0;
  }
  /* 点 (x, y) でいちばん小さいスコア */
  function bestScore(x, y) {
    var b = 1e9;
    for (var i = 0; i < n; i++) {
      var s = Math.hypot(x - bx[i], y - by[i]) - bw[i];
      if (s < b) b = s;
    }
    return b;
  }
  /* 半径 rho（格子単位）ほどの泡の群れを吹きこむ */
  function blow(x, y, count, spread, rmin, rmax, t) {
    for (var k = 0; k < count; k++) {
      var a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * spread;
      var px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
      if (px < 1 || py < 1 || px > NX - 1 || py > NY - 1) continue;
      var rho = rmin + Math.random() * (rmax - rmin);
      add(px, py, rho - bestScore(px, py), t);
    }
  }

  /* ---------------------------------------------------------- 塗り分け */
  /* 画面を小さな区画に分け、区画ごとに関係しうる泡を「近い順」に並べておく。
     先に大きな区画で大まかに絞り、その中から小さな区画の分を選ぶ */
  var REACH = 30;   /* これより離れた泡は、膜の明るさにも効かない */
  function candidates() {
    var hd = TS * 0.7072, hb = TS * BS * 0.7072, pos = 0, i, d, dx, dy;
    for (var by0 = 0; by0 < TY; by0 += BS) for (var bx0 = 0; bx0 < TX; bx0 += BS) {
      var cx = (bx0 + BS / 2) * TS, cy = (by0 + BS / 2) * TS, up = 1e9, m = 0;
      for (i = 0; i < n; i++) {
        dx = cx - bx[i]; dy = cy - by[i];
        d = TD[i] = Math.sqrt(dx * dx + dy * dy) - bw[i];
        if (d < up) up = d;
      }
      var lim = up + hb * 2 + REACH;
      for (i = 0; i < n; i++) if (TD[i] <= lim) LI[m++] = i;
      for (var ty = by0; ty < by0 + BS && ty < TY; ty++) for (var tx = bx0; tx < bx0 + BS && tx < TX; tx++) {
        var fx = (tx + 0.5) * TS, fy = (ty + 0.5) * TS, q;
        up = 1e9;
        for (q = 0; q < m; q++) {
          i = LI[q]; dx = fx - bx[i]; dy = fy - by[i];
          d = LD[q] = Math.sqrt(dx * dx + dy * dy) - bw[i];
          if (d < up) up = d;
        }
        if (pos + m > CI.length) {
          var ni = new Int16Array(CI.length * 2), nd = new Float32Array(CI.length * 2);
          ni.set(CI); nd.set(CD); CI = ni; CD = nd;
        }
        lim = up + hd * 2 + REACH;
        var s0 = pos;
        for (q = 0; q < m; q++) {
          d = LD[q];
          if (d > lim) continue;
          var z = pos++;
          while (z > s0 && CD[z - 1] > d) { CD[z] = CD[z - 1]; CI[z] = CI[z - 1]; z--; }
          CD[z] = d; CI[z] = LI[q];
        }
        CS[(ty * TX + tx) * 2] = s0; CS[(ty * TX + tx) * 2 + 1] = pos;
      }
    }
  }
  /* 何十万回も回る計算なので、外側の変数は引数で受け取ってから使う（毎回読みに行くより数倍速い） */
  function label() { candidates(); return labelIn(bx, by, bw, CS, CI, CD, LAB, LAB2, GAP, PB, TX, TY, TS, NX, NY); }
  function labelIn(bx, by, bw, CS, CI, CD, LAB, LAB2, GAP, PB, TX, TY, TS, NX, NY) {
    var hd = TS * 0.7072;
    for (var ty = 0; ty < TY; ty++) for (var tx = 0; tx < TX; tx++) {
      var c0 = CS[(ty * TX + tx) * 2], c1 = CS[(ty * TX + tx) * 2 + 1];
      var x1 = Math.min(NX, (tx + 1) * TS), y1 = Math.min(NY, (ty + 1) * TS);
      for (var j = ty * TS; j < y1; j++) for (var i = tx * TS; i < x1; i++) {
        var s1 = 1e9, s2 = 1e9, s3 = 1e9, l1 = 0, l2 = 0;
        for (var q = c0; q < c1; q++) {
          /* 近い順なので、残りの泡がもう 2 番手にも角の点にも届かないと分かれば打ち切れる */
          var low = CD[q] - hd;
          if (low >= s2 && low >= s1 + 3.2) break;
          var b = CI[q], dx = i - bx[b], dy = j - by[b];
          var s = Math.sqrt(dx * dx + dy * dy) - bw[b];
          if (s < s1) { s3 = s2; s2 = s1; s1 = s; l2 = l1; l1 = b; }
          else if (s < s2) { s3 = s2; s2 = s; l2 = b; }
          else if (s < s3) s3 = s;
        }
        var k = j * NX + i;
        LAB[k] = l1; LAB2[k] = l2; GAP[k] = s2 - s1; PB[k] = s3 - s1;
      }
    }
  }

  /* 面積・重心・隣の数を数え、泡の動きを決める */
  function measure(span) {
    var i, k;
    area.fill(0, 0, n); sx.fill(0, 0, n); sy.fill(0, 0, n);
    adj.fill(0, 0, n * MAXB);
    for (var j = 0; j < NY; j++) for (i = 0; i < NX; i++) {
      k = j * NX + i;
      var l = LAB[k];
      area[l]++; sx[l] += i; sy[l] += j;
      if (i < NX - 1) { var r = LAB[k + 1]; if (r !== l) { adj[l * MAXB + r] = 1; adj[r * MAXB + l] = 1; } }
      if (j < NY - 1) { var dn = LAB[k + NX]; if (dn !== l) { adj[l * MAXB + dn] = 1; adj[dn * MAXB + l] = 1; } }
    }
    for (i = 0; i < n; i++) {
      var c = 0, row = i * MAXB;
      for (k = 0; k < n; k++) c += adj[row + k];
      /* 画面の縁に触れている泡は、縁も 1 辺と数える */
      var cx = sx[i] / Math.max(1, area[i]), cy = sy[i] / Math.max(1, area[i]);
      var rr = Math.sqrt(area[i] / Math.PI);
      if (cx < rr || cy < rr || cx > NX - rr || cy > NY - rr) c += 1;
      sides[i] = c;
    }
    var rate = 0.35 + pace * 1.6;
    /* いちばん大きい泡を覚えておく。大きくなりすぎたら、その中に新しい泡が湧く */
    bigA = 0;
    for (i = 0; i < n; i++) if (area[i] > bigA) { bigA = area[i]; bigX = sx[i] / area[i]; bigY = sy[i] / area[i]; }
    for (i = n - 1; i >= 0; i--) {
      if (area[i] < 9 && born[i] <= 0) { remove(i); popped++; continue; }
      /* 消えかけの泡は膜ごと薄れていく */
      fade[i] = born[i] > 0 ? 1 : Math.min(1, (area[i] - 9) / 32);
      if (area[i] < 1) continue;
      var gx = sx[i] / area[i], gy = sy[i] / area[i];
      /* 重心へ少し寄る（膜の張力で形が整う） */
      vx[i] = (gx - bx[i]) * 0.25 * rate; vy[i] = (gy - by[i]) * 0.25 * rate;
      /* 辺が 6 より少ない泡は縮み、多い泡は育つ */
      vw[i] = (sides[i] - 6) * 0.3 * rate;
    }
  }

  var BG = P.bg, DEEP = P.deep, LN = P.line, ST = P.steel, AC = P.accent;
  /* 膜からの離れ具合 → 明るさの表（1/16 格子ごと）と、膜でも色つきでもない所の色 */
  var FILM = new Float32Array(1024), F32 = new Uint32Array(1024);
  for (var fi = 0; fi < 1024; fi++) {
    var fv = FILM[fi] = Math.exp(-fi / 16 * 0.12) * 0.3, fc = P.mix(P.bg, P.steel, fv);
    F32[fi] = 255 << 24 | Math.round(fc[2]) << 16 | Math.round(fc[1]) << 8 | Math.round(fc[0]);
  }
  /* 何十万回も回る計算なので、外側の変数は引数で受け取ってから使う（毎回読みに行くより数倍速い） */
  function shade() { return shadeIn(GAP, PB, LAB, LAB2, tint, fade, FILM, F32, px32, img, NX, NY, BG, ST, LN, AC); }
  function shadeIn(GAP, PB, LAB, LAB2, tint, fade, FILM, F32, px32, img, NX, NY, BG, ST, LN, AC) {
    var d = img.data;
    for (var k = 0, len = NX * NY; k < len; k++) {
      var o = k * 4, g = GAP[k];
      var wall = 1 - g / 1.45; wall = wall < 0 ? 0 : wall;
      var node = 1 - PB[k] / 3.2; node = node < 0 ? 0 : node;
      /* 膜のすぐ内側をうっすら明るく。泡に厚みが出る */
      var l = LAB[k], l2 = LAB2[k], tn = Math.max(tint[l], tint[l2] * 0.5);
      var gi = g < 63.9 ? (g * 16 + 0.5) | 0 : 1023, film = FILM[gi];
      if (tn === 0 && wall === 0 && node === 0) { px32[k] = F32[gi]; continue; }
      var r = BG[0] + (ST[0] - BG[0]) * film, gg = BG[1] + (ST[1] - BG[1]) * film, b = BG[2] + (ST[2] - BG[2]) * film;
      var a = Math.min(1, wall * 0.62 + node * 0.3) * Math.min(fade[l], fade[l2]);
      if (a > 0) {
        var lc0 = LN[0], lc1 = LN[1], lc2 = LN[2];
        if (tn > 0) { lc0 += (AC[0] - lc0) * tn; lc1 += (AC[1] - lc1) * tn; lc2 += (AC[2] - lc2) * tn; }
        r += (lc0 - r) * a; gg += (lc1 - gg) * a; b += (lc2 - b) * a;
      } else if (tn > 0) {
        var ti = tn * (0.05 + film * 0.7);
        r += (AC[0] - r) * ti; gg += (AC[1] - gg) * ti; b += (AC[2] - b) * ti;
      }
      d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = 255;
    }
    bctx.putImageData(img, 0, 0);
  }
  function blit() {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';   /* 'high' はソフト描画（撮影環境）で極端に重い */
    ctx.drawImage(buf, 0, 0, NX * S, NY * S);
  }

  /* ---------------------------------------------------------- 操作 */
  var down = false, last = null, popped = 0, grab = -1, grown = 0;
  /* 指の下の泡（いちばんスコアの小さい泡） */
  function under(x, y) {
    var b = -1, best = 1e9;
    for (var i = 0; i < n; i++) {
      var sc = Math.hypot(x - bx[i], y - by[i]) - bw[i];
      if (sc < best) { best = sc; b = i; }
    }
    return b;
  }
  /* 指のまわりの泡を、指の動きといっしょに動かす。近いほどよくついてくる */
  function drag(gx, gy, dx, dy) {
    var R = 46;
    for (var i = 0; i < n; i++) {
      var d = Math.hypot(bx[i] - gx, by[i] - gy);
      if (d >= R) continue;
      var f = 1 - d / R; f *= f;
      bx[i] += dx * f; by[i] += dy * f;
      if (tint[i] < f) tint[i] = f;
    }
  }
  canvas.addEventListener('pointerdown', function (e) {
    down = true; last = { x: e.clientX, y: e.clientY };
    var gx = last.x / S, gy = last.y / S;
    grab = under(gx, gy);
    if (grab >= 0) {
      /* 押した泡はその場で一回りふくらみ、押しているあいだもふくらみ続ける */
      bx[grab] = gx; by[grab] = gy;
      bw[grab] += 10; ext[grab] += 10; tint[grab] = 1; born[grab] = 0.6; grown = 10;
    }
    SFX.play('spawn');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!down) return;
    var p = { x: e.clientX, y: e.clientY };
    var dx = (p.x - last.x) / S, dy = (p.y - last.y) / S;
    if (dx * dx + dy * dy < 0.5) return;
    drag(last.x / S, last.y / S, dx, dy);
    if (grab >= 0 && grab < n) { bx[grab] = p.x / S; by[grab] = p.y / S; tint[grab] = 1; }
    last = p;
    SFX.play('move', 140);
  });
  function up() { down = false; grab = -1; }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  var kp = document.getElementById('k-pace'), kf = document.getElementById('k-froth');
  kp.addEventListener('input', function () { pace = this.value / 100; });
  kf.addEventListener('input', function () { froth = this.value / 100; });
  pace = kp.value / 100; froth = kf.value / 100;
  document.getElementById('k-fresh').addEventListener('click', function () { fresh(); SFX.play('click'); });

  ctx = P.fit(canvas, function (w, h) { W = w; H = h; alloc(); });

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now(), tick = 0, frothT = 4, ready = false;
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));
    lastT = now;
    for (var i = 0; i < n; i++) {
      bx[i] += vx[i] * dt; by[i] += vy[i] * dt; bw[i] += vw[i] * dt;
      if (tint[i] > 0) tint[i] = Math.max(0, tint[i] - dt * 0.25);
      /* 指を離したら、押してふくらませた分は数秒でしぼんで元の泡の大きさに戻る */
      if (ext[i] > 0 && !(down && i === grab)) { var dd = ext[i] * Math.min(1, dt * 0.5); bw[i] -= dd; ext[i] -= dd; }
      if (born[i] > 0) born[i] -= dt;
      if (bx[i] < 0) bx[i] = 0; if (by[i] < 0) by[i] = 0;
      if (bx[i] > NX) bx[i] = NX; if (by[i] > NY) by[i] = NY;
    }
    /* 押さえているあいだ、指の下の泡がふくらんでまわりの泡を押しのける */
    if (down && grab >= 0 && grab < n && grown < Math.min(NX, NY) * 0.16) {
      var inc = dt * 18;
      bw[grab] += inc; ext[grab] += inc; grown += inc; tint[grab] = 1;
      if (born[grab] < 0.2) born[grab] = 0.2;
    }
    /* 泡が減ってきたら、どこかに新しい泡の群れが湧く */
    frothT -= dt;
    var floor = NX * NY / (1300 - froth * 700);
    var tooBig = bigA > NX * NY / (14 + froth * 14);
    if (frothT <= 0 && (n < floor || tooBig)) {
      frothT = 2.5 + Math.random() * 3;
      var fx0 = tooBig ? bigX : NX * (0.15 + Math.random() * 0.7), fy0 = tooBig ? bigY : NY * (0.15 + Math.random() * 0.7);
      blow(fx0, fy0, 10 + Math.round(froth * 14), 19 + froth * 16, 3, 9, 0);
      SFX.play('grow', 3000);
    }
    tick++;
    /* 塗り分けの計算と色塗りを交互に行い、1 フレームの重さを分ける */
    if (tick % 2 === 1) { if (ready) shade(); }
    else {
      ready = true;
      label();
      if (tick % 6 === 0) {
        measure();
        /* 重みは差だけが効く。平均を引いて数値が大きくならないようにする */
        var mw = 0;
        for (i = 0; i < n; i++) mw += bw[i];
        mw /= Math.max(1, n);
        for (i = 0; i < n; i++) bw[i] -= mw;
        if (popped) { SFX.play('pop', 1500); popped = 0; }
      }
    }
    blit();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
