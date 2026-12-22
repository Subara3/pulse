<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('ink');

$pageName = 'ink';
$pageTitle = 'INK - PULSE';
$pageDesc = '水の中にインクのしずくが落ちて輪になって沈む。遅くなった輪は3つか4つの小さな輪に分かれ、それがまた分かれて、枝分かれした房になって薄れていく。押すとそこに水色のしずくが落ちてまわりの輪が押しのけられ、なぞると水が指の向きに流れて輪がついてくる。';
$pageCanonical = 'https://pulse.subara3.com/ink.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-rate">DROPS</label><input type="range" id="k-rate" min="0" max="100" value="50"></div>
  <div class="ctl-row"><label for="k-pace">PACE</label><input type="range" id="k-pace" min="0" max="100" value="45"></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, M = 1, ctx;

  /* 輪は 3 次元のドーナツ。少し上から見下ろすので、奥行き z は画面の下へずらして描く */
  var TILT = 0.32, TAU = 2.4, DIS_T = 3.6, MAX_DEPTH = 3, PER_DROP = 2600;
  var NP = 26000, NS = 1024;
  var pRing = new Int16Array(NP), pPhi = new Float32Array(NP), pTh = new Float32Array(NP);
  var pR = new Float32Array(NP), pJit = new Float32Array(NP);
  var pSX = new Float32Array(NP), pSY = new Float32Array(NP), pAl = new Float32Array(NP), pAcc = new Uint8Array(NP);
  var slots = new Array(NS), slotFreed = new Int32Array(NS);
  var drops = [], frameNo = 1, spawnAcc = 0, recentX = [];
  var rate = 0.5, pace = 0.45;
  var finger = { on: false, x: 0, y: 0, vx: 0, vy: 0, t: 0 };
  var NB = 8, bucketW = [], bucketA = [], cntW = new Int32Array(NB), cntA = new Int32Array(NB);
  for (var b = 0; b < NB; b++) { bucketW.push(new Float32Array(NP * 2)); bucketA.push(new Float32Array(NP * 2)); }
  for (var i0 = 0; i0 < NP; i0++) { pRing[i0] = -1; pJit[i0] = Math.random(); }
  for (var s0 = 0; s0 < NS; s0++) slots[s0] = null;

  function isFree(k) { return pRing[k] < 0 || slots[pRing[k]] === null; }

  function newSlot() {
    for (var s = 0; s < NS; s++) if (slots[s] === null && slotFreed[s] < frameNo) return s;
    return -1;
  }
  function freeRing(r) { slots[r.id] = null; slotFreed[r.id] = frameNo; r.drop.rings--; }

  function makeRing(drop, depth, X, Y, Z, R0, v0, life, path) {
    var s = newSlot();
    if (s < 0) return null;
    var r = {
      id: s, drop: drop, depth: depth, X: X, Y: Y, Z: Z, R0: R0, R: R0, a: R0 * 0.32,
      v0: v0, life: life, age: 0, ux: 0, uy: 0, uz: 0, om: -(2.2 + Math.random() * 1.2),
      n: Math.random() < 0.5 ? 3 : 4, phi0: Math.random() * 6.2832, bunch: 0, dis: 0, path: path
    };
    slots[s] = r; drop.rings++;
    return r;
  }

  function sweep() { for (var k = 0; k < NP; k++) if (pRing[k] >= 0 && slots[pRing[k]] === null) pRing[k] = -1; }
  function killDrop(d) {
    for (var s = 0; s < NS; s++) if (slots[s] && slots[s].drop === d) freeRing(slots[s]);
    sweep();
    var i = drops.indexOf(d); if (i >= 0) drops.splice(i, 1);
  }

  /* しずくを 1 つ落とす。粒が足りなければいちばん古いしずくを消して空ける */
  function spawn(x, y, acc) {
    var d = { acc: acc, age: 0, rings: 0, paths: [], endAge: -1 };
    var path = [x, y - M * 0.03];
    d.paths.push(path);
    var r = makeRing(d, 0, x, y, 0, M * 0.085, H * 0.14, 3.0 + Math.random() * 0.6, path);
    if (!r) return null;
    drops.push(d);
    var need = M < 500 ? 1500 : PER_DROP, got = 0, guard = 0;
    while (got < need && guard++ < 4) {
      for (var k = 0; k < NP && got < need; k++) {
        if (!isFree(k)) continue;
        pRing[k] = r.id; pPhi[k] = Math.random() * 6.2832; pTh[k] = Math.random() * 6.2832;
        pR[k] = r.a * Math.random(); got++;
      }
      if (got < need) {
        var old = null;
        for (var j = 0; j < drops.length; j++) if (drops[j] !== d && (!old || drops[j].age > old.age)) old = drops[j];
        if (!old) break;
        killDrop(old);
      }
    }
    return r;
  }

  /* 遅くなった輪を n 個の小さな輪に分ける。粒は見えている位置のまま、近い子の輪へ移る */
  function split(p) {
    var kids = [], n = p.n, step = 6.2832 / n;
    var yOff = p.R * 0.25;
    for (var i = 0; i < n; i++) {
      var ph = p.phi0 + i * step;
      var X = p.X + p.R * Math.cos(ph), Z = p.Z + p.R * Math.sin(ph), Y = p.Y + yOff;
      var last = p.path;
      var path = [last[last.length - 2], last[last.length - 1]];
      p.drop.paths.push(path);
      var c = makeRing(p.drop, p.depth + 1, X, Y, Z, p.R * (0.44 + Math.random() * 0.1),
        H * (0.1 + Math.random() * 0.06), p.life * (0.75 + Math.random() * 0.5), path);
      if (c) {
        var out = p.R * (0.45 + Math.random() * 0.3);
        c.ux = p.ux * 0.6 + Math.cos(ph) * out; c.uz = p.uz * 0.6 + Math.sin(ph) * out; c.uy = p.uy * 0.5;
      }
      kids.push(c);
    }
    for (var k = 0; k < NP; k++) {
      if (pRing[k] !== p.id) continue;
      var w = worldOf(k, p);
      var idx = Math.round((pPhi[k] - p.phi0) / step);
      idx = ((idx % n) + n) % n;
      var c2 = kids[idx];
      if (!c2) { pRing[k] = -1; continue; }
      var dx = w[0] - c2.X, dy = w[1] - c2.Y, dz = w[2] - c2.Z;
      var rho = Math.hypot(dx, dz);
      pRing[k] = c2.id; pPhi[k] = Math.atan2(dz, dx);
      pTh[k] = Math.atan2(dy, rho - c2.R); pR[k] = Math.hypot(dy, rho - c2.R);
    }
    p.path.gone = true;
    freeRing(p);
    SFX.play('ripple', 2600);
  }

  var tmpW = [0, 0, 0];
  function worldOf(k, r) {
    var ph = pPhi[k], th = pTh[k], rr = pR[k];
    var rho = r.R + rr * Math.cos(th);
    tmpW[0] = r.X + rho * Math.cos(ph);
    tmpW[2] = r.Z + rho * Math.sin(ph);
    tmpW[1] = r.Y + rr * Math.sin(th) + r.R * 0.25 * r.bunch * 0.5 * (1 + Math.cos(r.n * (ph - r.phi0)));
    return tmpW;
  }

  function pickX() {
    var best = W / 2, bestD = -1;
    for (var t = 0; t < 8; t++) {
      var x = W * (0.12 + Math.random() * 0.76), dmin = 1e9;
      for (var j = 0; j < recentX.length; j++) dmin = Math.min(dmin, Math.abs(x - recentX[j]));
      if (dmin > bestD) { bestD = dmin; best = x; }
    }
    recentX.push(best); if (recentX.length > 2) recentX.shift();
    return best;
  }

  function update(dt) {
    frameNo++;
    /* 自動のしずく。横に広い画面ほど間隔を詰める */
    var cols = Math.max(1, W / (M * 0.55));
    var interval = (5.2 - rate * 3.2) * 2.2 / cols;
    spawnAcc += dt;
    if (spawnAcc > interval) { spawnAcc = 0; spawn(pickX(), H * 0.055, false); }

    finger.vx *= Math.exp(-dt * 5); finger.vy *= Math.exp(-dt * 5);
    var rad = M * 0.15, rad2 = rad * rad;
    for (var s = 0; s < NS; s++) {
      var r = slots[s];
      if (!r) continue;
      r.age += dt;
      if (finger.on) {
        var dx = r.X - finger.x, dy = r.Y + r.Z * TILT - finger.y;
        var wgt = Math.exp(-(dx * dx + dy * dy) / rad2), kk = Math.min(1, dt * 9) * wgt;
        r.ux += (finger.vx - r.ux) * kk; r.uy += (finger.vy - r.uy) * kk;
      }
      var damp = Math.exp(-dt * 0.55);
      r.ux *= damp; r.uy *= damp; r.uz *= damp;
      var v = r.v0 * Math.exp(-r.age / TAU) * (r.dis > 0 ? 0.3 : 1);
      r.X += r.ux * dt; r.Z += r.uz * dt; r.Y += (v + r.uy) * dt;
      r.R = r.R0 * (1 + 0.6 * Math.min(1, r.age / r.life)) * (r.dis > 0 ? 1 + r.dis * 0.15 : 1);
      r.a = r.R * 0.32; r.path.R = r.R;
      r.bunch = r.depth < MAX_DEPTH ? Math.max(0, Math.min(1, (r.age / r.life - 0.5) / 0.5)) : 0;
      var sx = r.X, sy = r.Y + r.Z * TILT, pa = r.path;
      if (Math.hypot(sx - pa[pa.length - 2], sy - pa[pa.length - 1]) > 5 && pa.length < 400) pa.push(sx, sy);
      if (r.dis > 0) {
        r.dis += dt;
        if (r.dis > DIS_T) freeRing(r);
      } else if (r.age >= r.life) {
        if (r.depth < MAX_DEPTH && r.Y < H * 0.92) split(r);
        else { r.dis = 1e-4; if (r.drop.endAge < 0) r.drop.endAge = r.drop.age; }
      } else if (r.Y > H * 1.02) {
        r.dis = 1e-4; if (r.drop.endAge < 0) r.drop.endAge = r.drop.age;
      }
    }
    for (var j = drops.length - 1; j >= 0; j--) {
      var d = drops[j]; d.age += dt;
      if (d.rings <= 0) drops.splice(j, 1);
    }
    moveParticles(dt);
  }

  /* 粒を輪のまわりで回し、見える位置と明るさを決めておく（消えた輪の粒はここで空きに戻す） */
  function moveParticles(dt) {
    for (var k = 0; k < NP; k++) {
      var id = pRing[k];
      pAl[k] = 0;
      if (id < 0) continue;
      var r = slots[id];
      if (r === null) { pRing[k] = -1; continue; }
      var j = pJit[k];
      pTh[k] += r.om * dt * (0.6 + 0.8 * j);
      var target = r.a * (0.2 + 0.8 * j) * (r.dis > 0 ? 1 + r.dis * 0.9 : 1);
      pR[k] += (target - pR[k]) * Math.min(1, dt * 1.6);
      if (r.bunch > 0) pPhi[k] -= Math.sin(r.n * (pPhi[k] - r.phi0)) * r.bunch * dt * 1.4;
      pPhi[k] += (j - 0.5) * dt * (r.depth ? 1.6 : 0.12);   /* 分かれた直後の片寄りを、輪のまわりへならしていく */
      var w = worldOf(k, r);
      pSX[k] = w[0]; pSY[k] = w[1] + w[2] * TILT;
      var near = 0.5 + 0.5 * Math.sin(pPhi[k]);
      var al = (r.depth === 0 ? Math.min(1, r.age / 0.5) : 1) * (r.dis > 0 ? 1 - r.dis / DIS_T : 1);
      pAl[k] = al * (0.3 + 0.6 * near) * (0.55 + 0.45 * j);
      pAcc[k] = r.drop.acc && r.drop.age < 7 ? 1 : 0;
    }
  }

  /* 明るさの段ごとに振り分けて描く */
  function drawParticles() {
    var k, b;
    for (b = 0; b < NB; b++) { cntW[b] = 0; cntA[b] = 0; }
    for (k = 0; k < NP; k++) {
      if (pAl[k] <= 0) continue;
      var sx = pSX[k], sy = pSY[k];
      if (sx < -4 || sx > W + 4 || sy < -4 || sy > H + 4) continue;
      b = Math.min(NB - 1, (pAl[k] * NB) | 0);
      if (b <= 0) continue;
      if (pAcc[k]) { bucketA[b][cntA[b] * 2] = sx; bucketA[b][cntA[b] * 2 + 1] = sy; cntA[b]++; }
      else { bucketW[b][cntW[b] * 2] = sx; bucketW[b][cntW[b] * 2 + 1] = sy; cntW[b]++; }
    }
    var sz = M > 700 ? 1.6 : 1.3;
    for (b = 1; b < NB; b++) {
      drawBucket(bucketW[b], cntW[b], P.rgba(P.line, (b + 0.5) / NB * 0.9), sz);
      drawBucket(bucketA[b], cntA[b], P.rgba(P.accent, (b + 0.5) / NB), sz);
    }
  }
  function drawBucket(arr, n, style, sz) {
    if (!n) return;
    ctx.fillStyle = style;
    ctx.beginPath();
    for (var i = 0; i < n; i++) ctx.rect(arr[i * 2] - sz / 2, arr[i * 2 + 1] - sz / 2, sz, sz);
    ctx.fill();
  }

  /* 輪の輪郭を細い線で重ねる。分かれる前には、かたまりのところが下へ垂れる */
  var HOOPS = [[1, 0], [0.78, -0.16], [1.22, -0.16], [0.86, 0.2], [1.14, 0.2]];
  function drawHoops() {
    ctx.lineWidth = 0.9;
    for (var s = 0; s < NS; s++) {
      var r = slots[s];
      if (!r) continue;
      var al = (r.depth === 0 ? Math.min(1, r.age / 0.5) : Math.min(1, 0.35 + r.age)) * (r.dis > 0 ? Math.max(0, 1 - r.dis / DIS_T * 1.6) : 1);
      if (al <= 0.02) continue;
      var N = r.R > 24 ? 36 : r.R > 10 ? 22 : 14, H5 = r.R > 10 ? 5 : 3;
      ctx.strokeStyle = r.drop.acc && r.drop.age < 7 ? P.rgba(P.accent, 0.6 * al) : P.rgba(P.line, 0.42 * al);
      ctx.beginPath();
      for (var q = 0; q < H5; q++) for (var i = 0; i <= N; i++) {
        var ph = i / N * 6.2832, R = r.R * HOOPS[q][0];
        var x = r.X + R * Math.cos(ph);
        var y = r.Y + r.R * HOOPS[q][1] + (r.Z + R * Math.sin(ph)) * TILT + r.R * 0.125 * r.bunch * (1 + Math.cos(r.n * (ph - r.phi0)));
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
  }

  /* 輪の中心が通った道。しずくから枝分かれした房の骨になる */
  function drawPaths() {
    ctx.lineWidth = 1;
    ctx.lineJoin = 'round';
    for (var j = 0; j < drops.length; j++) {
      var d = drops[j];
      var fade = d.endAge < 0 ? 1 : Math.max(0, 1 - (d.age - d.endAge) / DIS_T);
      fade *= Math.min(1, d.age / 0.6);
      if (fade <= 0) continue;
      ctx.strokeStyle = d.acc && d.age < 7 ? P.rgba(P.accent, 0.42 * fade) : P.rgba(P.line, 0.19 * fade);
      ctx.beginPath();
      for (var q = 0; q < d.paths.length; q++) {
        var pa = d.paths[q];
        /* 輪が引いてくる幕。上は 1 本に細く、下は輪の幅まで開く。5 本の線で輪郭と厚みを出す */
        if (pa.gone) pa.R *= 0.965;                     /* 輪が分かれたあとは、幕が閉じて 1 本のすじになる */
        var nP = pa.length / 2, Rq = pa.R || 0, NQ = 14, vx = 0, vy = 0;
        for (var f = -2; f <= 2; f++) {
          if (Rq < 1.5 && f) continue;
          for (var i = 0; i <= NQ; i++) {
            var u = i / NQ, w = f / 2 * Rq * u * u * u, i2 = Math.round(u * (nP - 1)) * 2;
            var nx = pa[i2] + w, ny = pa[i2 + 1];
            if (i) ctx.quadraticCurveTo(vx, vy, (vx + nx) / 2, (vy + ny) / 2); else ctx.moveTo(nx, ny);
            vx = nx; vy = ny;
          }
          ctx.lineTo(vx, vy);
        }
      }
      ctx.stroke();
    }
  }

  function drawWater() {
    P.fill(ctx, W, H, 1);
    P.grid(ctx, W, H, { alpha: 0.8 });
    /* 水面: 鋼色の細い線を 2 本 */
    var y = H * 0.035;
    ctx.strokeStyle = P.rgba(P.steel, 0.55);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); ctx.stroke();
    ctx.strokeStyle = P.rgba(P.steel, 0.22);
    ctx.beginPath(); ctx.moveTo(0, y + 4.5); ctx.lineTo(W, y + 4.5); ctx.stroke();
  }

  function reset() {
    for (var s = 0; s < NS; s++) { slots[s] = null; slotFreed[s] = 0; }
    pRing.fill(-1); drops.length = 0; recentX.length = 0;
    /* 開いた瞬間から房が育っているように、先に 12 秒ぶん進めておく */
    spawnAcc = 1e9;
    for (var t = 0; t < 240; t++) update(0.05);
  }

  /* 状態をすべて宣言してから呼ぶ。P.fit はその場で一度コールバックを走らせる */
  ctx = P.fit(canvas, function (w, h) { W = w; H = h; M = Math.min(W, H); reset(); });

  /* ---------------------------------------------------------- 操作 */
  var activeId = null;
  canvas.addEventListener('pointerdown', function (e) {
    if (activeId !== null) return;
    activeId = e.pointerId;
    var x = e.clientX, y = e.clientY;
    finger.on = true; finger.x = x; finger.y = y; finger.vx = 0; finger.vy = 0; finger.t = performance.now();
    /* まわりの輪を押しのけてから、水色のしずくを落とす */
    var rad = M * 0.2;
    for (var s = 0; s < NS; s++) {
      var r = slots[s];
      if (!r) continue;
      var dx = r.X - x, dy = r.Y + r.Z * TILT - y, d = Math.hypot(dx, dy) + 1;
      var push = M * 0.5 * Math.exp(-(d * d) / (rad * rad));
      r.ux += dx / d * push; r.uy += dy / d * push * 0.6;
    }
    spawn(x, y, true);
    SFX.play('spawn');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== activeId) return;
    var now = performance.now(), dtm = Math.max(0.008, (now - finger.t) / 1000);
    var vx = (e.clientX - finger.x) / dtm, vy = (e.clientY - finger.y) / dtm, cap = M * 2.5;
    vx = Math.max(-cap, Math.min(cap, vx)); vy = Math.max(-cap, Math.min(cap, vy));
    finger.vx = finger.vx * 0.5 + vx * 0.5; finger.vy = finger.vy * 0.5 + vy * 0.5;
    finger.x = e.clientX; finger.y = e.clientY; finger.t = now;
    SFX.play('move', 150);
  });
  function up(e) {
    if (e.pointerId !== activeId) return;
    activeId = null;
    finger.on = false;
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  function readRate() { rate = document.getElementById('k-rate').value / 100; }
  function readPace() { pace = document.getElementById('k-pace').value / 100; }
  document.getElementById('k-rate').addEventListener('input', readRate);
  document.getElementById('k-pace').addEventListener('input', readPace);
  readRate(); readPace();

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));   /* 最初の数フレームは負になることがある */
    lastT = now;
    var sdt = dt * (0.55 + pace);
    update(sdt);
    drawWater();
    drawPaths();
    drawParticles();
    drawHoops();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
