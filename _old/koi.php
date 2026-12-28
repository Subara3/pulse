<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('koi');

$pageName = 'koi';
$pageTitle = 'KOI - PULSE';
$pageDesc = '池の中で何十匹もの鯉が体をくねらせてゆっくり泳ぎ、近くの鯉どうしで向きをそろえて列や大きな輪になって回る。押すとそこに水色の波紋が広がって近くの鯉が集まって口を水面に出し、なぞると鯉の列が指の後をついてくる。';
$pageCanonical = 'https://pulse.subara3.com/koi.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-speed">SPEED</label><input type="range" id="k-speed" min="0" max="100" value="40"></div>
  <div class="ctl-row"><label for="k-count">FISH</label><input type="range" id="k-count" min="0" max="100" value="50"></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, M = 1, G = 1, ctx;   /* G = 画面の面積の平方根。大きさはこれで決める */

  var NS = 14;                 /* 背骨の節の数 */
  var fish = [], pads = [], stones = [], rings = [], lures = [], pellets = [];
  var centers = [];
  var speed = 0.4, count = 0.5, clock = 0, nextBug = 4;
  var finger = null;           /* 押している指の餌場（lures の 1 つ） */

  function rnd(a, b) { return a + Math.random() * (b - a); }

  /* ---------------------------------------------------------- 鯉 */
  function makeFish(x, y, a) {
    var L = Math.min(130, G * rnd(0.065, 0.1));
    var f = {
      x: x, y: y, a: a, v: 0, L: L, ds: L / (NS - 1),
      ph: Math.random() * 6.28, ph2: Math.random() * 6.28,
      z: Math.random(), home: (Math.random() * centers.length) | 0,
      glow: 0, sip: 0,
      sx: new Float32Array(NS), sy: new Float32Array(NS),
      pl: new Float32Array(NS), pr: new Float32Array(NS)
    };
    for (var i = 0; i < NS; i++) {
      f.sx[i] = x - Math.cos(a) * f.ds * i;
      f.sy[i] = y - Math.sin(a) * f.ds * i;
    }
    /* 模様: 左右で別々に、なめらかな斑を 1〜3 個置く。白一色の鯉もいる */
    var white = Math.random() < 0.2;
    var blobs = [];
    for (var b = 0, nb = 1 + ((Math.random() * 3) | 0); b < nb; b++) blobs.push([rnd(0.05, 0.85), rnd(0.08, 0.22), Math.random() < 0.5 ? 1 : (Math.random() < 0.5 ? 2 : 3)]);
    for (var k = 0; k < NS; k++) {
      var s = k / (NS - 1), l = 0, r = 0;
      for (var q = 0; q < blobs.length; q++) {
        var e = Math.exp(-Math.pow((s - blobs[q][0]) / blobs[q][1], 2));
        if (blobs[q][2] & 1) l = Math.max(l, e);
        if (blobs[q][2] & 2) r = Math.max(r, e);
      }
      f.pl[k] = white ? 0.62 : l * 0.62;
      f.pr[k] = white ? 0.62 : r * 0.62;
    }
    return f;
  }

  function wantCount() {
    var area = Math.max(0.75, Math.min(1.6, W * H / (960 * 540)));
    return Math.round((10 + count * 28) * area);
  }
  function syncCount() {
    var n = wantCount();
    while (fish.length < n) fish.push(makeFish(rnd(0.1, 0.9) * W, rnd(0.1, 0.9) * H, rnd(0, 6.28)));
    if (fish.length > n) fish.length = n;
    fish.sort(function (p, q) { return p.z - q.z; });
  }

  function placeCenters(t) {
    for (var k = 0; k < centers.length; k++) {
      var c = centers[k];
      c.x = W * (0.5 + 0.3 * Math.sin(t * 0.043 + k * 2.09 + 1));
      c.y = H * (0.5 + 0.3 * Math.sin(t * 0.031 + k * 2.09));
      c.R = Math.min(M * 0.4, G * (0.15 + 0.05 * Math.sin(t * 0.07 + k)));
    }
  }

  function reset() {
    M = Math.min(W, H); G = Math.sqrt(W * H);
    centers = [];
    var K = 3;
    for (var k = 0; k < K; k++) centers.push({ x: 0, y: 0, R: 0, sg: k % 2 ? -1 : 1 });
    placeCenters(clock);
    fish = []; rings = []; lures = []; pellets = [];
    finger = null; activeId = null;
    syncCount();
    pads = [];
    var np = Math.round(4 + W * H / 160000);
    for (var p = 0; p < np; p++) {
      pads.push({ x: rnd(0, W), y: rnd(0, H), r: G * rnd(0.03, 0.055), rot: rnd(0, 6.28),
        vx: rnd(-3, 3), vy: rnd(-2, 2), spin: rnd(-0.03, 0.03) });
    }
    stones = [];
    for (var s = 0, ns = Math.round(6 + W * H / 90000); s < ns; s++) {
      stones.push({ x: rnd(0, W), y: rnd(0, H), rx: M * rnd(0.03, 0.09), ry: M * rnd(0.02, 0.06), rot: rnd(0, 3.14) });
    }
    /* 開いたときにはもう泳いでいるように、少し先まで進めておく */
    for (var i = 0; i < 160; i++) simulate(0.05, true);
  }

  /* ---------------------------------------------------------- 動き */
  function ring(x, y, maxR, life, acc, a) {
    rings.push({ x: x, y: y, t: 0, maxR: maxR, life: life, acc: acc, a: a });
  }

  function simulate(dt, quiet) {
    clock += dt;
    placeCenters(clock);
    var base = G * (0.03 + speed * 0.07);
    var n = fish.length;
    var nR = G * 0.12;
    for (var i = 0; i < n; i++) {
      var f = fish[i];
      var dx = Math.cos(f.a) * 1.2, dy = Math.sin(f.a) * 1.2;

      /* 見えない渦のまわりを回る。ときどき別の渦へ移る */
      if (Math.random() < dt / 22) f.home = (Math.random() * centers.length) | 0;
      var c = centers[f.home % centers.length];
      var rx = f.x - c.x, ry = f.y - c.y, rd = Math.hypot(rx, ry) + 1;
      var corr = Math.max(-1.5, Math.min(1.5, (c.R - rd) / c.R));
      dx += -ry / rd * c.sg * 0.8 + rx / rd * corr * 1.1;
      dy += rx / rd * c.sg * 0.8 + ry / rd * corr * 1.1;

      /* となりの鯉と向きをそろえ、寄り、ぶつからない */
      var ax = 0, ay = 0, cx = 0, cy = 0, cnt = 0, sep = f.L * 0.85;
      for (var j = 0; j < n; j++) {
        if (j === i) continue;
        var g = fish[j];
        var ex = g.x - f.x, ey = g.y - f.y;
        if (ex > nR || ex < -nR || ey > nR || ey < -nR) continue;
        var d = Math.hypot(ex, ey) + 0.01;
        if (d > nR) continue;
        cnt++; ax += Math.cos(g.a); ay += Math.sin(g.a); cx += ex; cy += ey;
        if (d < sep) { var k2 = (sep - d) / sep * 2.6; dx -= ex / d * k2; dy -= ey / d * k2; }
      }
      if (cnt) {
        dx += ax / cnt * 0.9; dy += ay / cnt * 0.9;
        dx += cx / cnt / nR * 0.4; dy += cy / cnt / nR * 0.4;
      }

      /* 池の縁 */
      var m = M * 0.07;
      if (f.x < m) dx += (m - f.x) / m * 3;
      if (f.x > W - m) dx -= (f.x - W + m) / m * 3;
      if (f.y < m) dy += (m - f.y) / m * 3;
      if (f.y > H - m) dy -= (f.y - H + m) / m * 3;

      /* 餌場（指・落ちた虫）へ向かう */
      var pull = 0, near = 0, accNear = false;
      for (var q = 0; q < lures.length; q++) {
        var lu = lures[q], Rf = G * (lu.acc ? 0.45 : 0.25);
        var lx = lu.x - f.x, ly = lu.y - f.y, ld = Math.hypot(lx, ly) + 0.01;
        if (ld > Rf) continue;
        var w = lu.s * (0.5 + 0.5 * (1 - ld / Rf));
        var stop = ld < f.L * 0.7 ? 0.25 : 1;     /* 着いたら押し合わない程度に弱める */
        dx += lx / ld * 4.5 * w * stop; dy += ly / ld * 4.5 * w * stop;
        pull = Math.max(pull, w);
        if (ld < f.L * 1.2) near = Math.max(near, lu.s);
        if (lu.acc && ld < Rf * 0.55) accNear = true;
      }

      var ta = Math.atan2(dy, dx), da = ta - f.a;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      /* 体より小さな輪では曲がらない（丸まって見えるのを防ぐ） */
      var turn = Math.min(1.3 + pull * 3.5, 0.5 + f.v / (f.L * 0.45)) * dt;
      f.a += Math.max(-turn, Math.min(turn, da));

      f.ph2 += dt * 0.4;
      var tv = base * (0.7 + 0.3 * Math.sin(f.ph2)) * (1 + pull * 1.6) * (1 - near * 0.55);
      f.v += (tv - f.v) * Math.min(1, dt * (2 + pull * 4));
      f.ph += dt * (3 + f.v / base * 4.5);
      var ma = f.a + Math.sin(f.ph) * 0.2;
      f.x += Math.cos(ma) * f.v * dt;
      f.y += Math.sin(ma) * f.v * dt;

      f.glow = accNear ? Math.min(1, f.glow + dt * 5) : Math.max(0, f.glow - dt * 0.3);

      /* 水面に口を出す: 餌場ではひんぱんに、ふだんはまれに */
      f.sip -= dt;
      if (f.sip <= 0) {
        var hx = f.x + Math.cos(f.a) * f.L * 0.05, hy = f.y + Math.sin(f.a) * f.L * 0.05;
        if (near > 0.2) {
          f.sip = rnd(0.35, 0.9);
          if (!quiet) { ring(hx, hy, f.L * 0.5, 1.1, f.glow > 0.5, 0.7); SFX.play('pop', 650); }
        } else {
          f.sip = rnd(8, 30);
          if (!quiet) ring(hx, hy, f.L * 0.4, 1.4, false, 0.35);
        }
      }

      /* 背骨: 頭の通った道を体がたどる */
      f.sx[0] = f.x; f.sy[0] = f.y;
      for (var s = 1; s < NS; s++) {
        var bx = f.sx[s] - f.sx[s - 1], by = f.sy[s] - f.sy[s - 1], bd = Math.hypot(bx, by) || 1;
        f.sx[s] = f.sx[s - 1] + bx / bd * f.ds;
        f.sy[s] = f.sy[s - 1] + by / bd * f.ds;
      }
    }

    /* 餌場の寿命 */
    for (var u = lures.length - 1; u >= 0; u--) {
      var lr = lures[u];
      if (lr === finger) continue;
      lr.life -= dt;
      if (lr.life < 1.5) lr.s = Math.max(0, lr.s - dt / 1.5);
      if (lr.life <= 0) lures.splice(u, 1);
    }

    /* 餌の粒は少し広がって沈み、鯉の口に入ると消える */
    for (var e = pellets.length - 1; e >= 0; e--) {
      var pe = pellets[e];
      pe.t += dt; pe.x += pe.vx * dt; pe.y += pe.vy * dt; pe.vx *= 0.96; pe.vy *= 0.96;
      var eaten = pe.t > 6;
      for (var h = 0; h < n && !eaten; h++) {
        if (Math.abs(fish[h].x - pe.x) < fish[h].L * 0.12 && Math.abs(fish[h].y - pe.y) < fish[h].L * 0.12) eaten = true;
      }
      if (eaten) {
        if (pe.t <= 6 && !quiet) ring(pe.x, pe.y, M * 0.03, 0.8, true, 0.6);
        pellets.splice(e, 1);
      }
    }

    /* 浮き葉はゆっくり流れ、端から出たら反対から戻る */
    for (var p = 0; p < pads.length; p++) {
      var pd = pads[p];
      pd.x += pd.vx * dt; pd.y += pd.vy * dt; pd.rot += pd.spin * dt;
      pd.vx += (Math.sin(clock * 0.05 + p) * 3 - pd.vx) * dt * 0.3;
      pd.vy += (Math.cos(clock * 0.04 + p * 1.3) * 2 - pd.vy) * dt * 0.3;
      var pm = pd.r * 1.2;
      if (pd.x < -pm) pd.x = W + pm; if (pd.x > W + pm) pd.x = -pm;
      if (pd.y < -pm) pd.y = H + pm; if (pd.y > H + pm) pd.y = -pm;
    }

    /* ときどき虫が水面に落ちて、近くの鯉が見に来る */
    nextBug -= dt;
    if (nextBug <= 0) {
      nextBug = rnd(5, 10);
      var bx2 = rnd(0.15, 0.85) * W, by2 = rnd(0.15, 0.85) * H;
      lures.push({ x: bx2, y: by2, s: 0.6, life: 4.5, acc: false });
      if (!quiet) { ring(bx2, by2, M * 0.1, 2.2, false, 0.6); SFX.play('ripple', 3000); }
    }
  }

  /* ---------------------------------------------------------- 描く */
  var LX = new Float32Array(NS), LY = new Float32Array(NS), RX = new Float32Array(NS), RY = new Float32Array(NS);
  var NX = new Float32Array(NS), NY = new Float32Array(NS);

  function width(s) {
    return s < 0.28 ? 0.72 + 0.28 * (s / 0.28) : 1 - Math.pow((s - 0.28) / 0.72, 1.3) * 0.86;
  }

  function outline(f, ox, oy) {
    var wmax = f.L * 0.13;
    for (var i = 0; i < NS; i++) {
      var i0 = Math.max(0, i - 1), i1 = Math.min(NS - 1, i + 1);
      var tx = f.sx[i0] - f.sx[i1], ty = f.sy[i0] - f.sy[i1], td = Math.hypot(tx, ty) || 1;
      var nx = -ty / td, ny = tx / td, w = wmax * width(i / (NS - 1));
      NX[i] = tx / td; NY[i] = ty / td;
      LX[i] = f.sx[i] + nx * w + ox; LY[i] = f.sy[i] + ny * w + oy;
      RX[i] = f.sx[i] - nx * w + ox; RY[i] = f.sy[i] - ny * w + oy;
    }
  }

  function bodyPath(f) {
    var hx = f.sx[0] + NX[0] * f.L * 0.13 + (LX[0] - f.sx[0] + RX[0] - f.sx[0]) * 0.5;
    var hy = f.sy[0] + NY[0] * f.L * 0.13 + (LY[0] - f.sy[0] + RY[0] - f.sy[0]) * 0.5;
    ctx.beginPath();
    ctx.moveTo(RX[0], RY[0]);
    ctx.quadraticCurveTo(hx + (RX[0] - LX[0]) * 0.1, hy + (RY[0] - LY[0]) * 0.1, (RX[0] + LX[0]) * 0.5 + NX[0] * f.L * 0.08, (RY[0] + LY[0]) * 0.5 + NY[0] * f.L * 0.08);
    ctx.quadraticCurveTo(hx + (LX[0] - RX[0]) * 0.1, hy + (LY[0] - RY[0]) * 0.1, LX[0], LY[0]);
    for (var i = 1; i < NS; i++) ctx.lineTo(LX[i], LY[i]);
    for (var k = NS - 1; k >= 0; k--) ctx.lineTo(RX[k], RY[k]);
    ctx.closePath();
  }

  function drawShadow(f) {
    var off = 4 + (1 - f.z) * 3 + f.L * 0.08;
    outline(f, off * 0.6, off);
    bodyPath(f);
    ctx.fillStyle = P.rgba(P.deep, 0.45);
    ctx.fill();
  }

  function drawFish(f) {
    outline(f, 0, 0);
    var dim = 0.6 + 0.4 * f.z;
    var edge = P.mix(P.line, P.accent, f.glow);
    var e = NS - 1;
    var bx = -NX[e], by = -NY[e], nx = -by, ny = bx;
    var flap = Math.sin(f.ph - 1.2) * 0.35;

    /* 尾びれ */
    var tx = f.sx[e], ty = f.sy[e], tl = f.L * 0.24, tw = f.L * 0.15;
    ctx.beginPath();
    ctx.moveTo((LX[e] + tx) * 0.5, (LY[e] + ty) * 0.5);
    ctx.quadraticCurveTo(tx + bx * tl * 0.6 + nx * tw * 0.5, ty + by * tl * 0.6 + ny * tw * 0.5,
      tx + bx * tl + nx * tw * (1 + flap), ty + by * tl + ny * tw * (1 + flap));
    ctx.lineTo(tx + bx * tl * 0.55, ty + by * tl * 0.55);
    ctx.lineTo(tx + bx * tl - nx * tw * (1 - flap), ty + by * tl - ny * tw * (1 - flap));
    ctx.quadraticCurveTo(tx + bx * tl * 0.6 - nx * tw * 0.5, ty + by * tl * 0.6 - ny * tw * 0.5,
      (RX[e] + tx) * 0.5, (RY[e] + ty) * 0.5);
    ctx.fillStyle = P.rgba(P.line, 0.12 * dim);
    ctx.fill();
    ctx.strokeStyle = P.rgba(edge, 0.55 * dim);
    ctx.lineWidth = 0.9;
    ctx.stroke();

    /* 胸びれ */
    var fi = 3, fl = f.L * 0.16, fa = 0.9 + Math.sin(f.ph * 0.6) * 0.3;
    for (var sd = -1; sd <= 1; sd += 2) {
      var px = sd < 0 ? LX[fi] : RX[fi], py = sd < 0 ? LY[fi] : RY[fi];
      var ox = px - f.sx[fi], oy = py - f.sy[fi], od = Math.hypot(ox, oy) || 1;
      ox /= od; oy /= od;
      var dxp = ox * Math.sin(fa) - NX[fi] * Math.cos(fa), dyp = oy * Math.sin(fa) - NY[fi] * Math.cos(fa);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.quadraticCurveTo(px + ox * fl * 0.7, py + oy * fl * 0.7, px + dxp * fl, py + dyp * fl);
      ctx.quadraticCurveTo(px + dxp * fl * 0.3 - NX[fi] * fl * 0.1, py + dyp * fl * 0.3 - NY[fi] * fl * 0.1, px - NX[fi] * fl * 0.35, py - NY[fi] * fl * 0.35);
      ctx.fillStyle = P.rgba(P.line, 0.1 * dim);
      ctx.fill();
      ctx.stroke();
    }

    /* 胴 */
    bodyPath(f);
    ctx.fillStyle = P.rgba(P.mix(P.bg, P.steel, 0.38), 0.95);
    ctx.fill();
    /* 斑: 左右の半身ごとに塗る */
    for (var i = 0; i < NS - 1; i++) {
      var aL = (f.pl[i] + f.pl[i + 1]) * 0.5 * dim, aR = (f.pr[i] + f.pr[i + 1]) * 0.5 * dim;
      if (aL > 0.04) {
        ctx.fillStyle = P.rgba(P.line, aL);
        ctx.beginPath();
        ctx.moveTo(f.sx[i], f.sy[i]); ctx.lineTo(LX[i], LY[i]); ctx.lineTo(LX[i + 1], LY[i + 1]); ctx.lineTo(f.sx[i + 1], f.sy[i + 1]);
        ctx.fill();
      }
      if (aR > 0.04) {
        ctx.fillStyle = P.rgba(P.line, aR);
        ctx.beginPath();
        ctx.moveTo(f.sx[i], f.sy[i]); ctx.lineTo(RX[i], RY[i]); ctx.lineTo(RX[i + 1], RY[i + 1]); ctx.lineTo(f.sx[i + 1], f.sy[i + 1]);
        ctx.fill();
      }
    }
    bodyPath(f);
    ctx.strokeStyle = P.rgba(edge, (0.6 + 0.4 * f.glow) * dim);
    ctx.lineWidth = 1 + f.glow * 0.6;
    ctx.stroke();

    /* 背筋と目 */
    ctx.strokeStyle = P.rgba(P.deep, 0.35);
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(f.sx[1], f.sy[1]);
    for (var b = 2; b < NS - 2; b++) ctx.lineTo(f.sx[b], f.sy[b]);
    ctx.stroke();
    ctx.fillStyle = P.rgba(P.deep, 0.9);
    var er = Math.max(1, f.L * 0.018);
    ctx.beginPath();
    ctx.arc(f.sx[0] * 0.55 + LX[1] * 0.45 + NX[0] * f.L * 0.02, f.sy[0] * 0.55 + LY[1] * 0.45 + NY[0] * f.L * 0.02, er, 0, 6.2832);
    ctx.arc(f.sx[0] * 0.55 + RX[1] * 0.45 + NX[0] * f.L * 0.02, f.sy[0] * 0.55 + RY[1] * 0.45 + NY[0] * f.L * 0.02, er, 0, 6.2832);
    ctx.fill();
  }

  function drawPad(pd) {
    var notch = 0.32;
    ctx.beginPath();
    ctx.moveTo(pd.x, pd.y);
    ctx.arc(pd.x, pd.y, pd.r, pd.rot + notch * 0.5, pd.rot + Math.PI * 2 - notch * 0.5);
    ctx.closePath();
    ctx.fillStyle = P.rgba(P.mix(P.bg, P.deep, 0.4), 0.96);
    ctx.fill();
    ctx.strokeStyle = P.rgba(P.line, 0.5);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = P.rgba(P.steel, 0.3);
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (var v = 1; v < 9; v++) {
      var a = pd.rot + notch * 0.5 + (Math.PI * 2 - notch) * v / 9;
      ctx.moveTo(pd.x, pd.y);
      ctx.lineTo(pd.x + Math.cos(a) * pd.r * 0.88, pd.y + Math.sin(a) * pd.r * 0.88);
    }
    ctx.stroke();
  }

  function draw(dt) {
    P.fill(ctx, W, H);
    /* 池の底: 方眼と石 */
    P.grid(ctx, W, H, { step: 32, major: 4, alpha: 0.7 });
    for (var s = 0; s < stones.length; s++) {
      var st = stones[s];
      ctx.beginPath();
      ctx.ellipse(st.x, st.y, st.rx, st.ry, st.rot, 0, 6.2832);
      ctx.fillStyle = P.rgba(P.deep, 0.35);
      ctx.fill();
      ctx.strokeStyle = P.rgba(P.steel, 0.16);
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    var i;
    for (i = 0; i < fish.length; i++) drawShadow(fish[i]);
    for (i = 0; i < fish.length; i++) drawFish(fish[i]);

    /* 餌の粒 */
    for (i = 0; i < pellets.length; i++) {
      var pe = pellets[i], pa = Math.min(1, (6 - pe.t) / 2);
      ctx.fillStyle = P.rgba(P.accent, 0.85 * pa);
      ctx.beginPath(); ctx.arc(pe.x, pe.y, 2, 0, 6.2832); ctx.fill();
    }

    for (i = 0; i < pads.length; i++) drawPad(pads[i]);

    /* 波紋 */
    for (i = rings.length - 1; i >= 0; i--) {
      var rg = rings[i];
      rg.t += dt;
      var k = rg.t / rg.life;
      if (k >= 1) { rings.splice(i, 1); continue; }
      var r = rg.maxR * (1 - (1 - k) * (1 - k)), a = (1 - k) * rg.a;
      var col = rg.acc ? P.accent : P.line;
      ctx.strokeStyle = P.rgba(col, a * 0.8);
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(rg.x, rg.y, Math.max(0, r), 0, 6.2832); ctx.stroke();
      ctx.strokeStyle = P.rgba(col, a * 0.45);
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.arc(rg.x, rg.y, Math.max(0, r * 0.68), 0, 6.2832); ctx.stroke();
    }
  }

  /* 状態をすべて宣言してから呼ぶ。P.fit はその場で一度コールバックを走らせる */
  var activeId = null, lastX = 0, lastY = 0;
  ctx = P.fit(canvas, function (w, h) { W = w; H = h; reset(); });

  /* ---------------------------------------------------------- 操作 */
  function nudgePads(x, y, rad, k) {
    for (var p = 0; p < pads.length; p++) {
      var pd = pads[p], dx = pd.x - x, dy = pd.y - y, d = Math.hypot(dx, dy) + 1;
      if (d < rad) { pd.vx += dx / d * k * (1 - d / rad); pd.vy += dy / d * k * (1 - d / rad); }
    }
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (activeId !== null) return;
    activeId = e.pointerId;
    var x = e.clientX, y = e.clientY;
    lastX = x; lastY = y;
    finger = { x: x, y: y, s: 1, life: 1.5, acc: true };
    lures.push(finger);
    /* 近くの鯉はその場で指のほうへ向きを変えて速くなる */
    for (var j = 0; j < fish.length; j++) {
      var f = fish[j], dx = x - f.x, dy = y - f.y, d = Math.hypot(dx, dy);
      if (d > G * 0.45) continue;
      var da = Math.atan2(dy, dx) - f.a;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      f.a += da * 0.45 * (1 - d / (G * 0.45));
      f.v *= 1.8;
      if (d < G * 0.25) f.glow = Math.max(f.glow, 0.6);
    }
    ring(x, y, M * 0.22, 1.8, true, 0.9);
    ring(x, y, M * 0.12, 1.2, true, 0.7);
    for (var i = 0; i < 9; i++) {
      var a = rnd(0, 6.28), v = rnd(6, 28);
      pellets.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0 });
    }
    nudgePads(x, y, M * 0.25, 40);
    SFX.play('ripple');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== activeId || !finger) return;
    finger.x = e.clientX; finger.y = e.clientY;
    var d = Math.hypot(finger.x - lastX, finger.y - lastY);
    if (d > M * 0.05) {
      ring(finger.x, finger.y, M * 0.06, 0.9, true, 0.6);
      nudgePads(finger.x, finger.y, M * 0.15, 25);
      lastX = finger.x; lastY = finger.y;
      SFX.play('move', 150);
    }
  });
  function up(e) {
    if (e.pointerId !== activeId) return;
    activeId = null;
    finger = null;     /* 餌場はそのまま残り、1.5 秒かけて薄れる */
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  function readSpeed() { speed = document.getElementById('k-speed').value / 100; }
  function readCount() { count = document.getElementById('k-count').value / 100; syncCount(); }
  document.getElementById('k-speed').addEventListener('input', readSpeed);
  document.getElementById('k-count').addEventListener('input', readCount);
  /* 共有リンクから開いたとき、復元された値を拾う */
  readSpeed(); readCount();

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));   /* 最初の数フレームは負になることがある */
    lastT = now;
    simulate(dt, false);
    draw(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
