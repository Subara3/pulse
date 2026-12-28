<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('skein');

$pageName = 'skein';
$pageTitle = 'SKEIN - PULSE';
$pageDesc = '畑と川の上を、白い雁の群れがいくつもV字に並んで渡っていく。羽ばたきは先頭から後ろへ順に伝わり、先頭の鳥はしばらくすると列の後ろへ下がって次の鳥と替わる。押すとまわりの鳥が水色になって列を離れ、指を先頭にしたV字に並び直し、なぞるとその列が指についてくる。';
$pageCanonical = 'https://pulse.subara3.com/skein.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-speed">SPEED</label><input type="range" id="k-speed" min="0" max="100" value="45"></div>
  <div class="ctl-row"><label for="k-count">COUNT</label><input type="range" id="k-count" min="0" max="100" value="50"></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;
  var TAU = Math.PI * 2;

  /* ---------------------------------------------------------- 状態 */
  var MAXB = 420;
  var bx = new Float32Array(MAXB), by = new Float32Array(MAXB);
  var bvx = new Float32Array(MAXB), bvy = new Float32Array(MAXB);
  var bh = new Float32Array(MAXB);     /* 向き */
  var bs = new Float32Array(MAXB);     /* 奥行き（大きさ） */
  var heat = new Float32Array(MAXB);   /* 触られた明るさ */
  var ph = new Float32Array(MAXB), fr = new Float32Array(MAXB);   /* 羽ばたき */
  var bSk = new Array(MAXB);
  var nB = 0, skeins = [], G = null;
  var gT = 0, gAng = 0;
  var minWH = 1, ws0 = 20, M = 100, PX = 1, PY = 1, base = 60, Rorb = 40;
  var speedK = 1, density = 0.5;
  var tc = null, tctx = null, land = null, LT = 1200, lx0 = 0, ly0 = 0, puffs = [], puff = null, fadeAcc = 0, mergeAcc = 0, sndT = 0;
  var ptr = { down: false, id: -1, x: 0, y: 0, vx: 0, vy: 0, lt: 0 };
  var VL = { x: 0, y: 0, vx: 0, vy: 0, th: 0, orb: 0 };

  speedK = 0.3 + document.getElementById('k-speed').value / 100 * 1.4;
  density = document.getElementById('k-count').value / 100;

  function wd(d, p) { return d - p * Math.round(d / p); }
  function wa(a) { return a - TAU * Math.round(a / TAU); }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  function newSkein(depth, ang) {
    return { lead: -1, L: [], R: [], ang: ang, off: 0, depth: depth, cone: rnd(0.38, 0.6),
             timer: rnd(8, 22), retarget: rnd(6, 18), seed: rnd(0, 100), ptr: false, age: 9 };
  }
  function count(s) { return (s.lead >= 0 ? 1 : 0) + s.L.length + s.R.length; }

  /* V の腕の 1 つ前の鳥から見た、自分の場所 */
  function slot(s, px, py, h, side, i) {
    var sp = ws0 * s.depth * 1.15 * (1 + 0.05 * Math.sin(gT * 0.6 + i * 1.7));
    var cb = Math.cos(s.cone) * sp, sb = Math.sin(s.cone) * sp * side;
    var c = Math.cos(h), n = Math.sin(h);
    return [px - c * cb - n * sb, py - n * cb + c * sb];
  }

  function addBird(x, y, h, s) {
    var i = nB++;
    bx[i] = x; by[i] = y; bh[i] = h; bs[i] = s.depth; heat[i] = 0;
    var v = base * speedK * s.depth;
    bvx[i] = Math.cos(h) * v; bvy[i] = Math.sin(h) * v;
    ph[i] = Math.random() * TAU; fr[i] = rnd(1.4, 2.0) * TAU;
    bSk[i] = s;
    return i;
  }

  function build() {
    minWH = Math.min(W, H);
    ws0 = 0.062 * minWH + 16;
    M = ws0 * 2 + 0.04 * Math.max(W, H);
    PX = W + 2 * M; PY = H + 2 * M;
    base = 0.035 * Math.max(W, H) + 28;
    Rorb = 0.08 * minWH;
    nB = 0; skeins = []; G = null; ptr.down = false;
    gAng = Math.random() * TAU;
    var N = Math.min(MAXB, Math.round(Math.max(48, W * H / 7200) * (0.5 + density)));
    while (nB < N) {
      var n = Math.min(N - nB, 7 + Math.floor(Math.random() * Math.min(12, N / 5)));
      var s = newSkein(rnd(0.6, 1.25), gAng + rnd(-0.6, 0.6));
      s.off = s.ang - gAng;
      var lx = rnd(0, W), ly = rnd(0, H);
      s.lead = addBird(lx, ly, s.ang, s);
      var nL = Math.floor((n - 1) * rnd(0.3, 0.7));
      for (var k = 0; k < n - 1; k++) {
        var arm = k < nL ? s.L : s.R, side = k < nL ? 1 : -1;
        var p = arm.length ? arm[arm.length - 1] : s.lead;
        var q = slot(s, bx[p], by[p], s.ang, side, nB);
        arm.push(addBird(q[0], q[1], s.ang, s));
      }
      skeins.push(s);
    }
    tc = document.createElement('canvas');
    tc.width = Math.max(1, Math.round(W)); tc.height = Math.max(1, Math.round(H));
    tctx = tc.getContext('2d');
    makeLand();
    for (var t = 0; t < 110; t++) step(1 / 30);
  }

  /* はるか下の地面: 畑の区画と川。上下左右でつながる 1 枚を作り、ずらしながら敷く */
  function makeLand() {
    LT = Math.round(Math.max(900, Math.min(1700, Math.max(W, H) * 0.95)));
    land = document.createElement('canvas');
    land.width = land.height = LT;
    var c = land.getContext('2d'), n = 7, cell = LT / n, vx = [], vy = [], i, j, k;
    c.fillStyle = P.rgba(P.bg, 1); c.fillRect(0, 0, LT, LT);
    for (i = 0; i < n * n; i++) { vx.push(rnd(-0.27, 0.27) * cell); vy.push(rnd(-0.27, 0.27) * cell); }
    function V(a, b) { var q = ((b + n) % n) * n + (a + n) % n; return [a * cell + vx[q], b * cell + vy[q]]; }
    function mixp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
    /* 端の区画は反対側にも描いてつなげる */
    function tiled(fn) {
      for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b++) { c.save(); c.translate(a * LT, b * LT); fn(); c.restore(); }
    }
    function poly(p) { c.beginPath(); c.moveTo(p[0][0], p[0][1]); for (var q = 1; q < p.length; q++) c.lineTo(p[q][0], p[q][1]); c.closePath(); }
    for (j = 0; j < n; j++) for (i = 0; i < n; i++) {
      var A = V(i, j), B = V(i + 1, j), C = V(i + 1, j + 1), D = V(i, j + 1);
      if (Math.random() < 0.5) { var t0 = A; A = B; B = C; C = D; D = t0; }
      var m = 1 + Math.floor(Math.random() * 3.4);
      for (k = 0; k < m; k++) {
        var p = [mixp(A, B, k / m), mixp(A, B, (k + 1) / m), mixp(D, C, (k + 1) / m), mixp(D, C, k / m)];
        var tone = Math.random(), rows = Math.random() < 0.6 ? 5 + Math.floor(Math.random() * 8) : 0;
        tiled(function () {
          poly(p);
          c.fillStyle = tone < 0.45 ? P.rgba(P.deep, 0.25 + tone) : P.rgba(P.steel, (tone - 0.45) * 0.42);
          c.fill();
          c.lineWidth = 1.4; c.strokeStyle = P.rgba(P.steel, 0.3); c.stroke();
          c.lineWidth = 1; c.strokeStyle = P.rgba(P.steel, 0.15);
          c.beginPath();
          for (var r = 1; r < rows; r++) {
            var a = mixp(p[0], p[1], r / rows), b = mixp(p[3], p[2], r / rows);
            c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]);
          }
          c.stroke();
        });
      }
    }
    /* 川 */
    var ph1 = rnd(0, TAU), ph2 = rnd(0, TAU), wd0 = cell * 0.2;
    function river(off) {
      c.beginPath();
      for (var x = -20; x <= LT + 20; x += 8) {
        var u = x / LT * TAU;
        var y = LT * (0.5 + 0.13 * Math.sin(u + ph1) + 0.05 * Math.sin(3 * u + ph2)) + off * (1 + 0.5 * Math.sin(2 * u + ph2));
        if (x < 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
    }
    c.lineJoin = 'round';
    c.lineWidth = wd0 * 1.5; c.strokeStyle = P.rgba(P.mix(P.bg, P.steel, 0.42), 1); river(0); c.stroke();
    c.lineWidth = wd0 * 1.25; c.strokeStyle = P.rgba(P.deep, 1); river(0); c.stroke();
    c.lineWidth = 1; c.strokeStyle = P.rgba(P.steel, 0.35);
    for (k = -2; k <= 2; k++) { river(k * wd0 * 0.2); c.stroke(); }
    /* 木立 */
    for (k = 0; k < 26; k++) {
      var g0 = Math.floor(Math.random() * n), g1 = Math.floor(Math.random() * n), e0 = V(g0, g1), e1 = Math.random() < 0.5 ? V(g0 + 1, g1) : V(g0, g1 + 1);
      for (i = 0; i < 9; i++) {
        var o = mixp(e0, e1, i / 9), rr = rnd(3, 7), jx = rnd(-4, 4), jy = rnd(-4, 4);
        tiled(function () {
          c.beginPath(); c.arc(o[0] + jx, o[1] + jy, rr, 0, TAU);
          c.fillStyle = P.rgba(P.deep, 0.9); c.fill();
          c.strokeStyle = P.rgba(P.steel, 0.4); c.stroke();
        });
      }
    }
    /* 雲: ぼんやりした丸を集めた 1 枚を何度も使う */
    puff = document.createElement('canvas'); puff.width = 512; puff.height = 320;
    var pc = puff.getContext('2d');
    for (k = 0; k < 46; k++) {
      var an = rnd(0, TAU), q0 = Math.sqrt(Math.random()), r0 = rnd(35, 85) * (1 - q0 * 0.45);
      var cx = 256 + Math.cos(an) * q0 * 165, cy = 160 + Math.sin(an) * q0 * 70;
      var g = pc.createRadialGradient(cx, cy, 0, cx, cy, r0);
      g.addColorStop(0, P.rgba(P.mix(P.steel, P.line, 0.4), 0.13)); g.addColorStop(1, P.rgba(P.steel, 0));
      pc.fillStyle = g; pc.fillRect(cx - r0, cy - r0, 2 * r0, 2 * r0);
    }
    puffs = [];
    for (k = 0; k < 6; k++) puffs.push({ x: Math.random(), y: (k + Math.random()) / 6, s: rnd(0.7, 1.5), a: rnd(0.35, 0.75) });
  }

  /* 列から外す。先頭なら長いほうの腕の先頭が繰り上がる */
  function detach(i) {
    var s = bSk[i], k;
    if (s.lead === i) {
      var arm = s.L.length >= s.R.length ? s.L : s.R;
      s.lead = arm.length ? arm.shift() : -1;
    } else if ((k = s.L.indexOf(i)) >= 0) s.L.splice(k, 1);
    else if ((k = s.R.indexOf(i)) >= 0) s.R.splice(k, 1);
  }
  function prune() {
    skeins = skeins.filter(function (s) { return s.ptr || count(s) > 0; });
  }

  function rotateLead(s) {
    if (s.L.length + s.R.length < 3) return;
    var old = s.lead;
    var A = s.L.length > s.R.length ? s.L : s.R.length > s.L.length ? s.R : (Math.random() < 0.5 ? s.L : s.R);
    var B = A === s.L ? s.R : s.L;
    s.lead = A.shift();
    B.push(old);
    if (gT - sndT > 3.5) { sndT = gT; SFX.play('tick'); }
  }

  /* 小さくなった列は、近くを同じ向きに飛ぶ列に加わる */
  function mergeSmall() {
    for (var a = 0; a < skeins.length; a++) {
      var A = skeins[a];
      if (A.ptr || count(A) >= 4 || A.lead < 0) continue;
      for (var b = 0; b < skeins.length; b++) {
        var B = skeins[b];
        if (b === a || B.ptr || B.lead < 0 || count(B) < count(A) || count(A) + count(B) > 30) continue;
        if (Math.abs(A.depth - B.depth) > 0.35 || Math.abs(wa(A.ang - B.ang)) > 1.3) continue;
        var dx = wd(bx[A.lead] - bx[B.lead], PX), dy = wd(by[A.lead] - by[B.lead], PY);
        if (dx * dx + dy * dy > Math.pow(0.32 * minWH, 2)) continue;
        var list = [A.lead].concat(A.L, A.R);
        for (var k = 0; k < list.length; k++) {
          (B.L.length <= B.R.length ? B.L : B.R).push(list[k]);
          bSk[list[k]] = B;
        }
        A.lead = -1; A.L = []; A.R = [];
        prune();
        return;
      }
    }
  }

  /* 画面の外に出きった列は、進む向きと直角にずらして入り直す（同じ所ばかり通らないように） */
  function reseat() {
    for (var a = 0; a < skeins.length; a++) {
      var s = skeins[a];
      if (s.ptr || s.lead < 0) continue;
      var list = [s.lead].concat(s.L, s.R), k, i, out = true;
      for (k = 0; k < list.length && out; k++) {
        i = list[k];
        if (bx[i] > -ws0 && bx[i] < W + ws0 && by[i] > -ws0 && by[i] < H + ws0) out = false;
      }
      if (!out) continue;
      var d = rnd(-0.5, 0.5) * (Math.abs(Math.sin(s.ang)) * PX + Math.abs(Math.cos(s.ang)) * PY);
      var sx = -Math.sin(s.ang) * d, sy = Math.cos(s.ang) * d;
      var ok = true;
      for (k = 0; k < list.length && ok; k++) {
        i = list[k];
        var nx = ((bx[i] + sx + M) % PX + PX) % PX - M, ny = ((by[i] + sy + M) % PY + PY) % PY - M;
        if (nx > -ws0 && nx < W + ws0 && ny > -ws0 && ny < H + ws0) ok = false;
      }
      if (!ok) continue;
      for (k = 0; k < list.length; k++) {
        i = list[k];
        bx[i] = ((bx[i] + sx + M) % PX + PX) % PX - M;
        by[i] = ((by[i] + sy + M) % PY + PY) % PY - M;
      }
    }
  }

  function follow(i, p, s, side, maxC, rate, dt) {
    var px, py, pvx, pvy, h;
    if (p < 0) { px = VL.x; py = VL.y; pvx = VL.vx; pvy = VL.vy; h = s.ang; }
    else { px = bx[p]; py = by[p]; pvx = bvx[p]; pvy = bvy[p]; h = bh[p]; }
    var q = slot(s, px, py, h, side, i);
    var ex = wd(q[0] - bx[i], PX) * 1.5, ey = wd(q[1] - by[i], PY) * 1.5;
    var m = Math.hypot(ex, ey);
    if (m > maxC) { ex *= maxC / m; ey *= maxC / m; }
    var k = Math.min(1, rate * dt);
    bvx[i] += (pvx + ex - bvx[i]) * k;
    bvy[i] += (pvy + ey - bvy[i]) * k;
    /* 前の鳥に少し遅れて羽ばたく。羽の波が列を後ろへ伝わる */
    if (p >= 0) ph[i] += wa(ph[p] - 0.75 - ph[i]) * Math.min(1, 1.6 * dt);
  }

  var ox = new Float32Array(MAXB), oy = new Float32Array(MAXB);
  function step(dt) {
    gT += dt;
    gAng += dt * 0.03 * Math.sin(gT * 0.031 + 1.3);
    var v0 = base * speedK;
    lx0 -= Math.cos(gAng) * v0 * 0.35 * dt; ly0 -= Math.sin(gAng) * v0 * 0.35 * dt;

    /* 指が先頭の列: 指が止まっていると、そのまわりを小さく回る */
    if (G && ptr.down) {
      var pv = Math.hypot(ptr.vx, ptr.vy);
      var to = Rorb * Math.max(0, 1 - pv / (base * 1.2));
      VL.orb += (to - VL.orb) * Math.min(1, 2 * dt);
      VL.th += dt * 1.3;
      var tx = ptr.x + Math.cos(VL.th) * VL.orb, ty = ptr.y + Math.sin(VL.th) * VL.orb;
      var nvx = (tx - VL.x) * 10, nvy = (ty - VL.y) * 10, nm = Math.hypot(nvx, nvy), cap = 8 * base;
      if (nm > cap) { nvx *= cap / nm; nvy *= cap / nm; nm = cap; }
      VL.vx = nvx; VL.vy = nvy;
      VL.x += VL.vx * dt; VL.y += VL.vy * dt;
      if (nm > 6) G.ang += wa(Math.atan2(nvy, nvx) - G.ang) * Math.min(1, 6 * dt);
    }

    for (var a = 0; a < skeins.length; a++) {
      var s = skeins[a], i, j;
      var v = v0 * s.depth;
      if (!s.ptr) {
        s.retarget -= dt;
        if (s.retarget < 0) { s.retarget = rnd(8, 20); s.off = rnd(-0.6, 0.6); }
        var tang = gAng + s.off + 0.3 * Math.sin(gT * 0.11 + s.seed);
        var da = wa(tang - s.ang), mt = 0.14 * dt;
        s.ang += da > mt ? mt : da < -mt ? -mt : da;
        s.timer -= dt;
        if (s.timer < 0) { s.timer = rnd(12, 26); rotateLead(s); }
        i = s.lead;
        if (i >= 0) {
          var kk = Math.min(1, 2 * dt);
          bvx[i] += (Math.cos(s.ang) * v - bvx[i]) * kk;
          bvy[i] += (Math.sin(s.ang) * v - bvy[i]) * kk;
        }
      }
      /* 押した直後の 1 秒は、急いで指のまわりに集まる */
      s.age += dt;
      var rush = s.ptr ? Math.max(0, 1 - s.age) : 0;
      var maxC = s.ptr ? (4 + 9 * rush) * base : 0.8 * v + 20, rate = s.ptr ? 6 + 8 * rush : 4;
      for (j = 0; j < s.L.length; j++) follow(s.L[j], j ? s.L[j - 1] : s.lead, s, 1, maxC, rate, dt);
      for (j = 0; j < s.R.length; j++) follow(s.R[j], j ? s.R[j - 1] : s.lead, s, -1, maxC, rate, dt);
    }

    for (var b = 0; b < nB; b++) {
      var sk0 = bSk[b];
      ox[b] = bx[b]; oy[b] = by[b];
      bx[b] += bvx[b] * dt; by[b] += bvy[b] * dt;
      if (bx[b] < -M) bx[b] += PX; else if (bx[b] >= W + M) bx[b] -= PX;
      if (by[b] < -M) by[b] += PY; else if (by[b] >= H + M) by[b] -= PY;
      if (bvx[b] * bvx[b] + bvy[b] * bvy[b] > 4) bh[b] += wa(Math.atan2(bvy[b], bvx[b]) - bh[b]) * Math.min(1, (sk0.ptr ? 9 : 5) * dt);
      ph[b] += fr[b] * dt;
      var sk = bSk[b];
      if (sk.ptr) heat[b] += (1 - heat[b]) * Math.min(1, 4 * dt);
      else heat[b] *= Math.exp(-dt * 0.45);
      bs[b] += (sk.depth - bs[b]) * Math.min(1, 0.5 * dt);
    }

    /* 通った跡: 薄い線を別の板に描き、少しずつ消す */
    fadeAcc += dt;
    if (fadeAcc > 0.12) {
      fadeAcc = 0;
      tctx.globalCompositeOperation = 'destination-out';
      tctx.fillStyle = P.rgba(P.deep, 0.07);
      tctx.fillRect(0, 0, tc.width, tc.height);
      tctx.globalCompositeOperation = 'source-over';
    }
    /* 触られた鳥だけが、水色の跡を引く */
    tctx.lineWidth = 2;
    tctx.strokeStyle = P.rgba(P.accent, 0.4);
    tctx.beginPath();
    for (b = 0; b < nB; b++) {
      if (heat[b] < 0.35) continue;
      if (Math.abs(bx[b] - ox[b]) > W * 0.5 || Math.abs(by[b] - oy[b]) > H * 0.5) continue;
      tctx.moveTo(ox[b], oy[b]); tctx.lineTo(bx[b], by[b]);
    }
    tctx.stroke();

    mergeAcc += dt;
    if (mergeAcc > 2.5) { mergeAcc = 0; mergeSmall(); reseat(); }
  }

  /* 雁を上から見た形。長さは羽を広げた幅を 1 として描く。k は羽ばたきで縮む羽の幅、f は羽先の前後 */
  function wing(side, k, f) {
    ctx.beginPath();
    ctx.moveTo(0.13, side * 0.03);
    ctx.quadraticCurveTo(0.17 + 0.02 * f, side * 0.15 * k, 0.12 + 0.03 * f, side * 0.27 * k);
    ctx.quadraticCurveTo(0.05 + 0.02 * f, side * 0.44 * k, -0.13 - 0.05 * f, side * 0.6 * k);
    ctx.quadraticCurveTo(-0.13 - 0.02 * f, side * 0.42 * k, -0.07, side * 0.28 * k);
    ctx.quadraticCurveTo(-0.1, side * 0.14 * k, -0.11, side * 0.03);
    ctx.fill();
  }
  function shadow(i) {
    var s = bs[i], w = ws0 * s, x = bx[i] + w * 0.75, y = by[i] + w * 1.05;
    if (x < -w || x > W + w || y < -w || y > H + w) return;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(bh[i]); ctx.scale(w * 0.8, w * 0.8);
    var k = 0.8 + 0.2 * Math.cos(ph[i]), f = Math.sin(ph[i]);
    wing(1, k, f); wing(-1, k, f);
    ctx.beginPath(); ctx.ellipse(0.06, 0, 0.32, 0.05, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function drawBird(i) {
    var s = bs[i], w = ws0 * s, x = bx[i], y = by[i];
    if (x < -w || x > W + w || y < -w || y > H + w) return;
    var f = Math.sin(ph[i]), k = 0.8 + 0.2 * Math.cos(ph[i]), h = Math.min(1, heat[i]);
    var t = 0.72 + 0.28 * Math.max(0, Math.min(1, (s - 0.6) / 0.5));
    var body = P.mix(P.mix(P.steel, P.line, t), P.accent, h * 0.75);
    var arm = P.mix(P.mix(P.steel, P.line, t * (0.62 + 0.14 * f)), P.accent, h * 0.9);
    ctx.save();
    ctx.translate(x, y); ctx.rotate(bh[i]); ctx.scale(w, w);
    for (var side = -1; side <= 1; side += 2) {
      ctx.fillStyle = P.rgba(arm, 1);
      wing(side, k, f);
      /* 暗い羽先と、羽の重なりの線 */
      ctx.fillStyle = P.rgba(P.deep, 0.82);
      ctx.beginPath();
      ctx.moveTo(0.035 + 0.025 * f, side * 0.41 * k);
      ctx.quadraticCurveTo(-0.03, side * 0.52 * k, -0.13 - 0.05 * f, side * 0.6 * k);
      ctx.quadraticCurveTo(-0.13 - 0.02 * f, side * 0.48 * k, -0.095 - 0.01 * f, side * 0.37 * k);
      ctx.fill();
      ctx.strokeStyle = P.rgba(P.bg, 0.45); ctx.lineWidth = 0.012;
      ctx.beginPath();
      ctx.moveTo(0.03, side * 0.05); ctx.quadraticCurveTo(0.03, side * 0.17 * k, 0.02, side * 0.28 * k); ctx.lineTo(-0.03, side * 0.4 * k);
      for (var j = 1; j < 5; j++) { ctx.moveTo(0.02, side * (0.03 + 0.06 * j) * k); ctx.lineTo(-0.075, side * (0.03 + 0.062 * j) * k); }
      ctx.stroke();
    }
    /* 尾・胴・長い首・頭・くちばし */
    ctx.fillStyle = P.rgba(body, 1);
    ctx.beginPath(); ctx.moveTo(-0.13, -0.03); ctx.lineTo(-0.3, -0.065); ctx.lineTo(-0.32, 0); ctx.lineTo(-0.3, 0.065); ctx.lineTo(-0.13, 0.03); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-0.24, 0);
    ctx.bezierCurveTo(-0.12, -0.1, 0.12, -0.1, 0.2, -0.028);
    ctx.lineTo(0.38, -0.02); ctx.lineTo(0.38, 0.02); ctx.lineTo(0.2, 0.028);
    ctx.bezierCurveTo(0.12, 0.1, -0.12, 0.1, -0.24, 0);
    ctx.fill();
    ctx.beginPath(); ctx.ellipse(0.4, 0, 0.045, 0.032, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = P.rgba(P.steel, 1);
    ctx.beginPath(); ctx.moveTo(0.43, -0.02); ctx.lineTo(0.49, 0); ctx.lineTo(0.43, 0.02); ctx.fill();
    ctx.restore();
  }

  function render() {
    P.fill(ctx, W, H, 1);
    var ax = ((lx0 % LT) + LT) % LT - LT, ay = ((ly0 % LT) + LT) % LT - LT, x, y;
    for (x = ax; x < W; x += LT) for (y = ay; y < H; y += LT) ctx.drawImage(land, x, y);
    /* 地面に落ちる影。高く飛ぶ鳥ほど離れる */
    ctx.fillStyle = P.rgba(P.deep, 0.5);
    for (var i = 0; i < nB; i++) shadow(i);
    /* 低い雲 */
    for (i = 0; i < puffs.length; i++) {
      var pf = puffs[i], cw = 0.62 * Math.max(W, H) * pf.s, ch = cw * 0.625, sw = W + cw, sh = H + ch;
      x = (((pf.x * sw + lx0 * 1.7) % sw) + sw) % sw - cw; y = (((pf.y * sh + ly0 * 1.7) % sh) + sh) % sh - ch;
      ctx.globalAlpha = pf.a;
      ctx.drawImage(puff, x, y, cw, ch);
    }
    ctx.globalAlpha = 1;
    ctx.drawImage(tc, 0, 0, W, H);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    var order = skeins.slice().sort(function (a, b) { return a.depth - b.depth; });
    for (var a = 0; a < order.length; a++) {
      var s = order[a];
      if (s.lead >= 0) drawBird(s.lead);
      for (var j = 0; j < s.L.length; j++) drawBird(s.L[j]);
      for (j = 0; j < s.R.length; j++) drawBird(s.R[j]);
    }
  }

  /* 状態をすべて宣言してから呼ぶ。P.fit はその場で一度コールバックを走らせる */
  ctx = P.fit(canvas, function (w, h) { W = w; H = h; build(); });

  /* ---------------------------------------------------------- 操作 */
  canvas.addEventListener('pointerdown', function (e) {
    if (ptr.down) return;
    ptr.down = true; ptr.id = e.pointerId;
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.vx = ptr.vy = 0; ptr.lt = performance.now();
    canvas.setPointerCapture(e.pointerId);
    var R = 0.24 * minWH, list = [];
    for (var i = 0; i < nB; i++) list.push([Math.hypot(bx[i] - ptr.x, by[i] - ptr.y), i]);
    list.sort(function (a, b) { return a[0] - b[0]; });
    var grab = [];
    for (var k = 0; k < list.length && grab.length < 36; k++) {
      if (list[k][0] < R || (grab.length < 10 && list[k][0] < 0.7 * minWH)) grab.push(list[k][1]);
      else if (list[k][0] < 1.8 * R) {
        var o = list[k][1], d = list[k][0] || 1;
        heat[o] = Math.max(heat[o], 0.5);
        bvx[o] += (bx[o] - ptr.x) / d * base * 0.8; bvy[o] += (by[o] - ptr.y) / d * base * 0.8;
      }
    }
    var hx = 0, hy = 0;
    for (k = 0; k < grab.length; k++) { hx += Math.cos(bh[grab[k]]); hy += Math.sin(bh[grab[k]]); }
    G = newSkein(1, Math.atan2(hy, hx));
    G.ptr = true; G.cone = 0.55; G.age = 0;
    VL.x = ptr.x; VL.y = ptr.y; VL.vx = VL.vy = 0; VL.orb = 0; VL.th = G.ang - Math.PI / 2;
    var c = Math.cos(G.ang), n = Math.sin(G.ang);
    for (k = 0; k < grab.length; k++) {
      var b = grab[k];
      detach(b);
      bSk[b] = G; heat[b] = 1;
      var dx = bx[b] - ptr.x, dy = by[b] - ptr.y, dd = Math.hypot(dx, dy) || 1;
      bvx[b] -= dx / dd * base * 0.8; bvy[b] -= dy / dd * base * 0.8;
      var left = (c * dy - n * dx) > 0;
      if (left && G.L.length > G.R.length + 1) left = false;
      if (!left && G.R.length > G.L.length + 1) left = true;
      (left ? G.L : G.R).push(b);
    }
    skeins.push(G);
    prune();
    SFX.play('spawn');
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!ptr.down || e.pointerId !== ptr.id) return;
    var now = performance.now(), dt = Math.max(0.008, (now - ptr.lt) / 1000);
    var x = e.clientX, y = e.clientY;
    var k = Math.min(1, dt * 12);
    ptr.vx += ((x - ptr.x) / dt - ptr.vx) * k;
    ptr.vy += ((y - ptr.y) / dt - ptr.vy) * k;
    ptr.x = x; ptr.y = y; ptr.lt = now;
    SFX.play('move', 150);
  });
  function up(e) {
    if (!ptr.down || (e && e.pointerId !== ptr.id)) return;
    ptr.down = false;
    if (G) {
      G.ptr = false;
      var A = G.L.length >= G.R.length ? G.L : G.R;
      G.lead = A.length ? A.shift() : -1;
      G.off = wa(G.ang - gAng);
      G.timer = rnd(12, 24);
      G = null;
      prune();
      SFX.play('ripple');
    }
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  document.getElementById('k-speed').addEventListener('input', function () { speedK = 0.3 + this.value / 100 * 1.4; });
  document.getElementById('k-count').addEventListener('change', function () { density = this.value / 100; build(); SFX.play('click'); });

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));   /* 最初の数フレームは負になることがある */
    lastT = now;
    ptr.vx *= Math.exp(-dt * 5); ptr.vy *= Math.exp(-dt * 5);
    step(dt);
    render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
