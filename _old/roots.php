<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('roots');

$pageName = 'roots';
$pageTitle = 'ROOTS - PULSE';
$pageDesc = '地面の草から土の中へ根が枝分かれしながら伸びる。湿ったところへ向かって曲がり、吸って乾いたらまた別の湿ったところを探して伸びていく。押すとそこに水がしみこんで水色に光り、近くの根から新しい根がそこへ向かって伸び、なぞると根の先が指についてくる。';
$pageCanonical = 'https://pulse.subara3.com/roots.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-speed">SPEED</label><input type="range" id="k-speed" min="0" max="100" value="45"></div>
  <div class="ctl-row"><label for="k-branch">BRANCH</label><input type="range" id="k-branch" min="0" max="100" value="50"></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;

  /* 土の湿り・触った水・根の混み具合・石は、粗い格子で持つ */
  var G = 8, GX = 0, GY = 0, SY = 0;
  var mo, wet, occ, rock, img, buf, bctx;
  var pockets = [], stones = [], plants = [], tips = [];
  var speedK = 1, branchK = 1, T = 0;
  var finger = null;
  var MAX_TIPS = 260;
  var WIDTH = [2.3, 1.45, 1.0, 0.7], ALPHA = [0.92, 0.78, 0.62, 0.5];
  var SOIL = P.mix(P.bg, P.deep, 0.3), ST = P.steel, AC = P.accent;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function cell(x, y) {
    var i = x / G | 0, j = y / G | 0;
    if (i < 0) i = 0; else if (i >= GX) i = GX - 1;
    if (j < 0) j = 0; else if (j >= GY) j = GY - 1;
    return j * GX + i;
  }
  function wrap(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }

  /* ---------------------------------------------------------- 土 */
  function addBlob(field, x, y, r, amt, cap) {
    var i0 = Math.max(0, (x - r) / G | 0), i1 = Math.min(GX - 1, (x + r) / G | 0);
    var j0 = Math.max(0, (y - r) / G | 0), j1 = Math.min(GY - 1, (y + r) / G | 0);
    for (var j = j0; j <= j1; j++) {
      for (var i = i0; i <= i1; i++) {
        var d = Math.hypot(i * G + G / 2 - x, j * G + G / 2 - y) / r;
        if (d >= 1) continue;
        var k = j * GX + i, f = (1 - d) * (1 - d);
        field[k] = Math.min(cap, field[k] + amt * f);
      }
    }
  }
  function newPocket() {
    return {
      x: rnd(0.04, 0.96) * W, y: SY + 50 + Math.random() * Math.max(40, H - SY - 80),
      r: rnd(45, 95), vx: rnd(-6, 6), vy: rnd(-3, 3), life: rnd(16, 38), s: rnd(0.5, 1)
    };
  }
  function makeStones() {
    var n = Math.max(3, Math.min(14, Math.round(W * H / 95000)));
    for (var s = 0; s < n; s++) {
      var st = { x: rnd(0.05, 0.95) * W, y: rnd(SY + 70, H - 30), rx: rnd(14, 38), rot: rnd(0, Math.PI) };
      st.ry = st.rx * rnd(0.5, 0.85);
      stones.push(st);
      var c = Math.cos(st.rot), sn = Math.sin(st.rot), m = st.rx + 6;
      for (var j = Math.max(0, (st.y - m) / G | 0); j <= Math.min(GY - 1, (st.y + m) / G | 0); j++) {
        for (var i = Math.max(0, (st.x - m) / G | 0); i <= Math.min(GX - 1, (st.x + m) / G | 0); i++) {
          var dx = i * G + G / 2 - st.x, dy = j * G + G / 2 - st.y;
          var u = (dx * c + dy * sn) / (st.rx + 3), v = (-dx * sn + dy * c) / (st.ry + 3);
          if (u * u + v * v < 1) rock[j * GX + i] = 1;
        }
      }
    }
  }

  function soilStep(dt) {
    var n, k, i, j;
    for (n = 0; n < pockets.length; n++) {
      var p = pockets[n];
      p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
      if (p.x < 0 || p.x > W) p.vx = -p.vx;
      if (p.y < SY + 40 || p.y > H - 20) p.vy = -p.vy;
      if (p.life < 0) { pockets[n] = newPocket(); continue; }
      addBlob(mo, p.x, p.y, p.r, p.s * dt * 0.7, 1.3);
    }
    var ev = 1 - dt * 0.015, wd = 1 - dt * 0.3;
    for (j = 1; j < GY - 1; j++) {
      for (i = 1; i < GX - 1; i++) {
        k = j * GX + i;
        if (rock[k]) { mo[k] = 0; wet[k] = 0; continue; }
        mo[k] += ((mo[k - 1] + mo[k + 1] + mo[k - GX] + mo[k + GX]) * 0.25 - mo[k]) * 0.15;
        mo[k] *= ev;
        var w = wet[k];
        if (w > 0.002) {
          w += ((wet[k - 1] + wet[k + 1] + wet[k - GX] + wet[k + GX]) * 0.25 - w) * 0.1;
          mo[k] = Math.min(1.3, mo[k] + w * dt * 0.2);
          wet[k] = w * wd;
        } else wet[k] = 0;
        if (occ[k] > 0) occ[k] = Math.max(0, occ[k] - dt * 0.012);
      }
    }
  }

  /* ---------------------------------------------------------- 根 */
  function newRoot(plant, order, x, y) {
    var r = { pts: [x, y], order: order, c: 0 };
    plant.roots[order].push(r);
    return r;
  }
  function maxLen(order) {
    var b = Math.min(W, H);
    if (order === 0) return (H - SY) * rnd(0.75, 1.1);
    if (order === 1) return b * rnd(0.18, 0.46);
    if (order === 2) return b * rnd(0.08, 0.2);
    return b * rnd(0.04, 0.1);
  }
  function addTip(plant, root, x, y, a, order, max, seek) {
    var t = { plant: plant, root: root, x: x, y: y, a: a, order: order, len: 0, max: max,
              seek: !!seek, wob: 0, lb: 0, stuck: 0, k: -1, hairs: 1 };
    tips.push(t);
    return t;
  }
  function spawnPlant(x, age) {
    if (x == null) {
      x = rnd(0.05, 0.95) * W;
      for (var tries = 0; tries < 12; tries++) {
        var ok = true, gap = Math.max(60, W / (plantCap() * 1.6));
        for (var n = 0; n < plants.length; n++) if (Math.abs(plants[n].x - x) < gap) ok = false;
        if (ok) break;
        x = rnd(0.05, 0.95) * W;
      }
    }
    var pl = { x: x, age: age || 0, max: rnd(55, 90), life: 1, dying: false, roots: [[], [], [], []], sw: rnd(0, 6) };
    plants.push(pl);
    var r = newRoot(pl, 0, x, SY);
    addTip(pl, r, x, SY, Math.PI / 2 + rnd(-0.25, 0.25), 0, maxLen(0), false);
    return pl;
  }
  function plantCap() { return Math.max(4, Math.min(12, Math.round(W / 150))); }

  function score(x, y) {
    if (x < 4 || x > W - 4 || y < SY + 4 || y > H - 2) return -3;
    var k = cell(x, y);
    return mo[k] + wet[k] * 3 - occ[k] * 0.9 - rock[k] * 4;
  }

  function growTip(t, dt) {
    var k = cell(t.x, t.y);
    var here = mo[k] + wet[k] * 2;
    var turn;
    if (t.seek && finger) {
      var tx = finger.x, ty = Math.max(finger.y, SY + 10);
      var dd = Math.hypot(tx - t.x, ty - t.y);
      turn = wrap(Math.atan2(ty - t.y, tx - t.x) - t.a) * 6;
      var v = Math.min(120 * (0.6 + speedK * 0.5), dd * 5);
    } else {
      var L = 26;
      var sl = score(t.x + Math.cos(t.a - 0.5) * L, t.y + Math.sin(t.a - 0.5) * L);
      var sr = score(t.x + Math.cos(t.a + 0.5) * L, t.y + Math.sin(t.a + 0.5) * L);
      var sc = score(t.x + Math.cos(t.a) * L * 0.6, t.y + Math.sin(t.a) * L * 0.6);
      turn = Math.max(-1.6, Math.min(1.6, (sr - sl) * 2.4));
      turn += Math.cos(t.a) * (t.order === 0 ? 0.5 : 0.1);   /* 下へ向かう癖。主根ほど強い */
      if (sc < -0.4) turn += (sr > sl ? 1 : -1) * 3;
      t.wob += rnd(-1, 1) * dt * 2; t.wob *= 0.97;
      turn += t.wob;
      if (t.y < SY + 14) turn += wrap(Math.PI / 2 - t.a) * 3;
      if (t.x < 14 || t.x > W - 14) turn += wrap((t.x < 14 ? 0.5 : Math.PI - 0.5) - t.a) * 3;
      turn = Math.max(-1.3, Math.min(1.3, turn));   /* 小さな輪を描かないように、曲がる速さに上限 */
      v = 36 * speedK * (0.45 + Math.min(1.2, here) * 0.8) + wet[k] * 70;
    }
    t.a += turn * dt;
    var nx = t.x + Math.cos(t.a) * v * dt, ny = t.y + Math.sin(t.a) * v * dt;
    if (rock[cell(nx, ny)]) {
      t.a += (Math.random() < 0.5 ? 1 : -1) * 0.9;
      if (++t.stuck > 30) return false;
      return true;
    }
    t.x = Math.max(2, Math.min(W - 2, nx)); t.y = Math.max(SY + 2, ny);
    t.len += v * dt;
    if (t.y > H - 3 || t.len > t.max) return false;

    var pts = t.root.pts, lx = pts[pts.length - 2], ly = pts[pts.length - 1];
    if ((t.x - lx) * (t.x - lx) + (t.y - ly) * (t.y - ly) > 16) pts.push(t.x, t.y);

    k = cell(t.x, t.y);
    if (k !== t.k) { occ[k] = Math.min(1, occ[k] + 0.6); t.k = k; }
    mo[k] = Math.max(0, mo[k] - dt * (t.order === 0 ? 0.3 : 0.22));
    wet[k] = Math.max(0, wet[k] - dt * 0.3);

    /* 湿ったところほど脇根を出す */
    t.lb += dt;
    if (!t.seek && t.order < 3 && tips.length < MAX_TIPS && t.lb > 1.1) {
      var rate = branchK * (0.14 + Math.min(1, here) * 0.5) * (t.order === 0 ? 1.4 : 1);
      if (Math.random() < rate * dt) {
        t.lb = 0;
        var side = Math.random() < 0.5 ? -1 : 1;
        var r = newRoot(t.plant, t.order + 1, t.x, t.y);
        addTip(t.plant, r, t.x, t.y, t.a + side * rnd(0.9, 1.4), t.order + 1, maxLen(t.order + 1), false);
        if (!warming) SFX.play('grow', 3500);
      }
    }
    return true;
  }

  function simStep(dt) {
    T += dt;
    soilStep(dt);
    for (var n = tips.length - 1; n >= 0; n--) {
      var t = tips[n];
      if (t.plant.dying || !growTip(t, dt)) { t.root.done = true; tips.splice(n, 1); }
    }
    for (var p = plants.length - 1; p >= 0; p--) {
      var pl = plants[p];
      pl.age += dt;
      if (!pl.dying && pl.age > pl.max) pl.dying = true;
      if (pl.dying) {
        pl.life -= dt / 12;
        if (pl.life <= 0) { plants.splice(p, 1); }
      }
      for (var o = 0; o < 4; o++) {
        var rs = pl.roots[o];
        for (var q = 0; q < rs.length; q++) if (rs[q].c > 0) rs[q].c = Math.max(0, rs[q].c - dt / 7);
      }
    }
    var alive = 0;
    for (p = 0; p < plants.length; p++) if (!plants[p].dying) alive++;
    if (alive < plantCap()) spawnPlant(null, 0);
  }

  /* ---------------------------------------------------------- 触る */
  function nearestRoots(x, y, maxD, count) {
    var best = [];
    for (var p = 0; p < plants.length; p++) {
      var pl = plants[p];
      if (pl.dying) continue;
      for (var o = 0; o < 3; o++) {
        var rs = pl.roots[o];
        for (var q = 0; q < rs.length; q++) {
          var pts = rs[q].pts, bd = maxD * maxD, bi = -1;
          for (var i = 0; i < pts.length; i += 4) {
            var d = (pts[i] - x) * (pts[i] - x) + (pts[i + 1] - y) * (pts[i + 1] - y);
            if (d < bd) { bd = d; bi = i; }
          }
          if (bi >= 0) best.push({ pl: pl, r: rs[q], x: pts[bi], y: pts[bi + 1], d: Math.sqrt(bd) });
        }
      }
    }
    best.sort(function (a, b) { return a.d - b.d; });
    var out = [];
    for (var n = 0; n < best.length && out.length < count; n++) {
      var ok = true;
      for (var m = 0; m < out.length; m++) if (Math.hypot(out[m].x - best[n].x, out[m].y - best[n].y) < 30) ok = false;
      if (ok) out.push(best[n]);
    }
    return out;
  }
  function seekFrom(x, y, count) {
    var near = nearestRoots(x, y, 340, count);
    for (var n = 0; n < near.length; n++) {
      var b = near[n], ord = Math.min(3, b.r.order + 1);
      var r = newRoot(b.pl, ord, b.x, b.y);
      r.c = 1;
      addTip(b.pl, r, b.x, b.y, Math.atan2(y - b.y, x - b.x), ord, b.d + 220, true);
    }
    return near.length;
  }
  function press(x, y) {
    var yy = Math.max(y, SY + 12);
    addBlob(wet, x, yy, 60, 1.4, 1.6);
    addBlob(mo, x, yy, 60, 0.4, 1.3);
    if (!seekFrom(x, yy, 4)) {
      var pl = spawnPlant(x, 0);
      pl.roots[0][0].c = 1;
    }
    /* 近くで伸びている根の先も、指のほうへ向ける */
    var c = 0;
    for (var n = 0; n < tips.length && c < 4; n++) {
      var t = tips[n];
      if (!t.seek && Math.hypot(t.x - x, t.y - yy) < 220) { t.seek = true; t.max = t.len + 300; t.root.c = 1; c++; }
    }
  }

  canvas.addEventListener('pointerdown', function (e) {
    if (finger) return;
    finger = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, acc: 0 };
    press(e.clientX, e.clientY);
    SFX.play('ripple');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!finger || e.pointerId !== finger.id) return;
    var x = e.clientX, y = e.clientY;
    var dist = Math.hypot(x - finger.lx, y - finger.ly);
    finger.x = x; finger.y = y;
    if (dist < 8) return;
    var n = Math.ceil(dist / 12);
    for (var i = 1; i <= n; i++) {
      var px = finger.lx + (x - finger.lx) * i / n, py = Math.max(SY + 10, finger.ly + (y - finger.ly) * i / n);
      addBlob(wet, px, py, 26, 0.5, 1.6);
    }
    finger.lx = x; finger.ly = y;
    finger.acc += dist;
    if (finger.acc > 130) {
      finger.acc = 0;
      var s = 0;
      for (var m = 0; m < tips.length; m++) if (tips[m].seek) s++;
      if (s < 8) seekFrom(x, Math.max(y, SY + 10), 1);
    }
    SFX.play('move', 150);
  });
  function up(e) {
    if (!finger || e.pointerId !== finger.id) return;
    finger = null;
    for (var n = 0; n < tips.length; n++) {
      var t = tips[n];
      if (t.seek) { t.seek = false; t.max = Math.min(t.max, t.len + 70); }
    }
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  /* ---------------------------------------------------------- 描く */
  function drawSoil() {
    var d = img.data;
    for (var k = 0, o = 0; k < GX * GY; k++, o += 4) {
      var m = Math.min(1, mo[k]) * 0.34, w = Math.min(1, wet[k]) * 0.6;
      var r = SOIL[0] + (ST[0] - SOIL[0]) * m, g = SOIL[1] + (ST[1] - SOIL[1]) * m, b = SOIL[2] + (ST[2] - SOIL[2]) * m;
      d[o] = r + (AC[0] - r) * w; d[o + 1] = g + (AC[1] - g) * w; d[o + 2] = b + (AC[2] - b) * w; d[o + 3] = 255;
    }
    bctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    ctx.drawImage(buf, 0, 0, GX * G, GY * G);
    ctx.fillStyle = P.rgba(P.bg, 1);
    ctx.fillRect(0, 0, W, SY);
    P.grid(ctx, W, H, { step: 32, major: 4, alpha: 0.45 });
  }

  function drawStones() {
    for (var s = 0; s < stones.length; s++) {
      var st = stones[s];
      ctx.beginPath();
      ctx.ellipse(st.x, st.y, st.rx, st.ry, st.rot, 0, Math.PI * 2);
      ctx.fillStyle = P.rgba(P.deep, 0.85);
      ctx.fill();
      ctx.strokeStyle = P.rgba(P.steel, 0.75);
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(st.x - st.rx * 0.12, st.y - st.ry * 0.1, st.rx * 0.6, st.ry * 0.55, st.rot, 0, Math.PI * 2);
      ctx.strokeStyle = P.rgba(P.steel, 0.25);
      ctx.stroke();
    }
  }

  function drawGround() {
    ctx.strokeStyle = P.rgba(P.steel, 0.8);
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, SY + 0.5); ctx.lineTo(W, SY + 0.5); ctx.stroke();
    ctx.strokeStyle = P.rgba(P.steel, 0.3);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var x = 4; x < W; x += 12) { ctx.moveTo(x, SY + 2); ctx.lineTo(x - 5, SY + 8); }
    ctx.stroke();
  }

  function drawPlants() {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (var p = 0; p < plants.length; p++) {
      var pl = plants[p], a = pl.life;
      /* 根: 太さごとにまとめて引く */
      for (var o = 0; o < 4; o++) {
        var rs = pl.roots[o];
        if (!rs.length) continue;
        ctx.strokeStyle = P.rgba(P.line, ALPHA[o] * a);
        ctx.lineWidth = WIDTH[o];
        ctx.beginPath();
        for (var q = 0; q < rs.length; q++) {
          var pts = rs[q].pts;
          ctx.moveTo(pts[0], pts[1]);
          for (var i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
        }
        ctx.stroke();
      }
      /* 触って伸びた根は水色 */
      for (o = 0; o < 4; o++) {
        rs = pl.roots[o];
        for (q = 0; q < rs.length; q++) {
          var r = rs[q];
          if (r.c <= 0) continue;
          pts = r.pts;
          ctx.strokeStyle = P.rgba(P.accent, r.c * a);
          ctx.lineWidth = WIDTH[o] + 0.6;
          ctx.beginPath();
          ctx.moveTo(pts[0], pts[1]);
          for (i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
          ctx.stroke();
        }
      }
      /* 地上の芽 */
      var h = Math.min(30, 6 + pl.age * 1.4) * (0.4 + 0.6 * a);
      var sw = Math.sin(T * 0.9 + pl.sw) * 3;
      var tx = pl.x + sw, ty = SY - h;
      ctx.strokeStyle = P.rgba(P.line, 0.8 * a);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(pl.x, SY);
      ctx.quadraticCurveTo(pl.x, SY - h * 0.5, tx, ty);
      ctx.moveTo(tx, ty);
      ctx.quadraticCurveTo(tx - 7, ty - 7, tx - 12, ty - 2);
      ctx.quadraticCurveTo(tx - 6, ty + 2, tx, ty);
      ctx.moveTo(tx, ty);
      ctx.quadraticCurveTo(tx + 7, ty - 8, tx + 12, ty - 4);
      ctx.quadraticCurveTo(tx + 6, ty + 1, tx, ty);
      ctx.stroke();
    }
    /* 伸びている根の先: 根毛と先端の点 */
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = P.rgba(P.line, 0.28);
    ctx.beginPath();
    for (var n = 0; n < tips.length; n++) {
      var t = tips[n], c = Math.cos(t.a), s = Math.sin(t.a);
      for (var j = 2; j <= 5; j++) {
        var bx = t.x - c * j * 4, by = t.y - s * j * 4, l = 2 + j * 0.6;
        ctx.moveTo(bx, by); ctx.lineTo(bx - s * l - c * 2, by + c * l - s * 2);
        ctx.moveTo(bx, by); ctx.lineTo(bx + s * l - c * 2, by - c * l - s * 2);
      }
    }
    ctx.stroke();
    for (n = 0; n < tips.length; n++) {
      t = tips[n];
      var lit = t.seek || wet[cell(t.x, t.y)] > 0.25;
      ctx.fillStyle = lit ? P.rgba(P.accent, 0.95) : P.rgba(P.line, 0.9);
      ctx.beginPath(); ctx.arc(t.x, t.y, lit ? 2 : 1.4, 0, Math.PI * 2); ctx.fill();
    }
  }

  /* ---------------------------------------------------------- 用意 */
  var warming = false;
  function alloc() {
    GX = Math.ceil(W / G) + 1; GY = Math.ceil(H / G) + 1;
    SY = Math.round(Math.max(40, H * 0.09));
    mo = new Float32Array(GX * GY); wet = new Float32Array(GX * GY);
    occ = new Float32Array(GX * GY); rock = new Uint8Array(GX * GY);
    img = new ImageData(GX, GY);
    buf = document.createElement('canvas');
    buf.width = GX; buf.height = GY;
    bctx = buf.getContext('2d');
    pockets = []; stones = []; plants = []; tips = [];
    makeStones();
    var np = Math.max(4, Math.min(12, Math.round(W * H / 110000)));
    for (var n = 0; n < np; n++) {
      var p = newPocket();
      p.life *= Math.random();
      pockets.push(p);
      addBlob(mo, p.x, p.y, p.r * 1.3, p.s, 1.3);
    }
    var cap = plantCap();
    for (n = 0; n < cap; n++) spawnPlant((n + 0.5 + rnd(-0.25, 0.25)) / cap * W, rnd(0, 30));
    /* 開いたときにはもう根が張っているように、先に育てておく */
    warming = true;
    for (n = 0; n < 560; n++) simStep(0.05);
    warming = false;
  }

  ctx = P.fit(canvas, function (w, h) { W = w; H = h; alloc(); });

  function readKnobs() {
    speedK = 0.35 + document.getElementById('k-speed').value / 100 * 1.5;
    branchK = 0.2 + document.getElementById('k-branch').value / 100 * 1.8;
  }
  document.getElementById('k-speed').addEventListener('input', readKnobs);
  document.getElementById('k-branch').addEventListener('input', readKnobs);
  readKnobs();

  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));
    lastT = now;
    simStep(dt);
    drawSoil();
    drawStones();
    drawGround();
    drawPlants();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
