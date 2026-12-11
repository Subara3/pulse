<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('snowfall');

$pageName = 'snowfall';
$pageTitle = 'SNOWFALL - PULSE';
$pageDesc = 'もみの木の枝に雪が降り積もって丸く盛り上がり、重くなった枝はしなって雪を塊で落とし、塊は下の枝に積もり直すか地面の雪になる。押すとまわりの枝が揺れて雪が水色に光りながら落ち、なぞると降る雪が指の向きに流され、触れた枝から雪が払い落とされる。';
$pageCanonical = 'https://pulse.subara3.com/snowfall.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-snow">SNOW</label><input type="range" id="k-snow" min="0" max="100" value="55"></div>
  <div class="ctl-row"><label for="k-wind">WIND</label><input type="range" id="k-wind" min="0" max="100" value="35"></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;

  var BG = P.bg, DEEP = P.deep, LN = P.line, ST = P.steel, AC = P.accent;
  var SNOWFILL = P.mix(BG, LN, 0.3), GROUNDFILL = P.mix(BG, LN, 0.16);

  function rnd(a, b) { return a + Math.random() * (b - a); }

  /* ---------------------------------------------------------- 状態 */
  var scale = 1, Hs = 10, time = 0;
  var snow = 0.55, windK = 0.35, wind = 0, gust = 0, gustT = 8;

  /* 木: 幹は縦の線。左右に枝が段になって出る */
  var trees = [];
  /* 枝: 3 本の線分をつないだもの。根元から先へ雪のマスが並ぶ */
  var NB = 0, BT, BDIR, BLEN, BBASE, BROOT, PHI, VPHI, GLOW, THR, CS, CN, PX, PY;
  var D, CSEG, CT;           /* 雪の深さ / マスの属する線分 / 線分内の位置 */
  var buckets = [], BKW = 40;

  /* 降る雪 */
  var NF = 0, MAXF = 1100, fx, fy, fs, fph, fex, fey, fg;
  /* 落ちる雪の塊 */
  var MAXC = 500, NC = 0, cx, cy, cvx, cvy, ca, cg, cfrom, cage;
  /* 舞う粉雪 */
  var MAXD = 1600, ND = 0, dx, dy, dvx, dvy, dl, dg;
  /* 地面の雪 */
  var GW = 4, NG = 0, GB, G;

  function alloc() {
    scale = Math.max(0.6, Math.min(1.4, Math.min(W, H) / 700));
    Hs = 9 * scale + 3;
    buildGround();
    buildTrees();
    fx = new Float32Array(MAXF); fy = new Float32Array(MAXF); fs = new Float32Array(MAXF);
    fph = new Float32Array(MAXF); fex = new Float32Array(MAXF); fey = new Float32Array(MAXF); fg = new Float32Array(MAXF);
    NF = Math.round(Math.max(260, Math.min(MAXF, W * H / 1500)));
    for (var i = 0; i < MAXF; i++) { newFlake(i); fy[i] = rnd(-10, H); }
    cx = new Float32Array(MAXC); cy = new Float32Array(MAXC); cvx = new Float32Array(MAXC); cvy = new Float32Array(MAXC);
    ca = new Float32Array(MAXC); cg = new Float32Array(MAXC); cfrom = new Int32Array(MAXC); cage = new Float32Array(MAXC); NC = 0;
    dx = new Float32Array(MAXD); dy = new Float32Array(MAXD); dvx = new Float32Array(MAXD); dvy = new Float32Array(MAXD);
    dl = new Float32Array(MAXD); dg = new Float32Array(MAXD); ND = 0;
  }

  function newFlake(i) {
    fx[i] = rnd(-40, W + 40); fy[i] = rnd(-30, -4);
    fs[i] = Math.pow(Math.random(), 1.8) * 1.6 + 0.6;
    fph[i] = rnd(0, 6.28); fex[i] = 0; fey[i] = 0; fg[i] = 0;
  }

  function buildGround() {
    NG = Math.ceil(W / GW) + 2;
    GB = new Float32Array(NG); G = new Float32Array(NG);
    var p1 = rnd(0, 6), p2 = rnd(0, 6);
    for (var i = 0; i < NG; i++) {
      var x = i * GW;
      GB[i] = H * 0.95 - H * 0.025 * (Math.sin(x / W * 3.1 + p1) + 0.6 * Math.sin(x / W * 7.3 + p2));
      G[i] = H * 0.03 * (1 + 0.5 * Math.sin(x / W * 11 + p2)) + 6;
    }
  }
  function groundAt(x) {
    var i = Math.max(0, Math.min(NG - 1, Math.round(x / GW)));
    return GB[i] - G[i];
  }

  function buildTrees() {
    trees = [];
    var nT = Math.max(2, Math.min(7, Math.round(W / 230)));
    var list = [];
    for (var t = 0; t < nT; t++) {
      var z = t % 2 === 0 ? rnd(0.65, 1) : rnd(0.15, 0.5);
      var x = (t + 0.5) / nT * W + rnd(-0.25, 0.25) * W / nT;
      var h = H * (0.5 + 0.36 * z) * rnd(0.92, 1.04);
      list.push({ x: x, z: z, h: h, base: groundAt(x) + 6, s: 0, vs: 0, br: [] });
    }
    list.sort(function (a, b) { return a.z - b.z; });
    trees = list;
    var specs = [];
    for (var k = 0; k < trees.length; k++) {
      var tr = trees[k], nTier = Math.max(7, Math.min(16, Math.round(tr.h / 40)));
      var maxL = Math.min(tr.h * 0.33, W / trees.length * 0.9);
      for (var j = 0; j < nTier; j++) {
        var u = j / (nTier - 1);
        var L = maxL * Math.pow(1 - u * 0.92, 0.95) + 8 * scale;
        for (var side = -1; side <= 1; side += 2) {
          var droop = 0.42 - 0.22 * u + rnd(-0.06, 0.06);
          specs.push({ tree: k, dir: side, yf: 0.14 + 0.82 * u + (side > 0 ? 0.012 : 0), L: L * rnd(0.86, 1.08),
            a: [droop, droop - 0.2, droop - 0.38] });
        }
      }
    }
    NB = specs.length;
    BT = new Int32Array(NB); BDIR = new Float32Array(NB); BLEN = new Float32Array(NB * 3); BBASE = new Float32Array(NB * 3);
    BROOT = new Float32Array(NB); PHI = new Float32Array(NB); VPHI = new Float32Array(NB); GLOW = new Float32Array(NB);
    THR = new Float32Array(NB); CS = new Int32Array(NB * 3 + 1); CN = new Int32Array(NB * 3);
    PX = new Float32Array(NB * 4); PY = new Float32Array(NB * 4);
    var total = 0;
    for (var b = 0; b < NB; b++) {
      var sp = specs[b];
      BT[b] = sp.tree; BDIR[b] = sp.dir; BROOT[b] = sp.yf; THR[b] = rnd(0.6, 1);
      trees[sp.tree].br.push(b);
      var lens = [0.4, 0.33, 0.27];
      for (var q = 0; q < 3; q++) {
        BLEN[b * 3 + q] = sp.L * lens[q];
        BBASE[b * 3 + q] = sp.a[q];
        CS[b * 3 + q] = total;
        CN[b * 3 + q] = Math.max(2, Math.round(BLEN[b * 3 + q] / 5));
        total += CN[b * 3 + q];
      }
    }
    CS[NB * 3] = total;
    D = new Float32Array(total); CSEG = new Int32Array(total); CT = new Float32Array(total);
    for (var bb = 0; bb < NB; bb++) {
      var load = rnd(0.25, 0.95);
      for (var s = 0; s < 3; s++) {
        var c0 = CS[bb * 3 + s], n = CN[bb * 3 + s];
        for (var c = 0; c < n; c++) {
          CSEG[c0 + c] = bb * 3 + s; CT[c0 + c] = (c + 0.5) / n;
          var along = (s + (c + 0.5) / n) / 3;
          D[c0 + c] = Hs * load * (1 - 0.55 * along * along);
        }
      }
    }
    var nbk = Math.ceil(W / BKW) + 2;
    buckets = [];
    for (var i = 0; i < nbk; i++) buckets.push([]);
    place();
  }

  /* 枝の線分の位置を、しなりと幹の揺れから決める */
  function place() {
    for (var i = 0; i < buckets.length; i++) buckets[i].length = 0;
    for (var b = 0; b < NB; b++) {
      var tr = trees[BT[b]], yf = BROOT[b];
      var x = tr.x + tr.s * Math.pow(yf, 1.5), y = tr.base - tr.h * yf;
      var o = b * 4, dir = BDIR[b];
      PX[o] = x; PY[o] = y;
      var mn = x, mx = x;
      for (var q = 0; q < 3; q++) {
        var th = BBASE[b * 3 + q] + PHI[b] * (1 + 0.6 * q);
        var L = BLEN[b * 3 + q];
        x += Math.cos(th) * L * dir; y += Math.sin(th) * L;
        PX[o + q + 1] = x; PY[o + q + 1] = y;
        if (x < mn) mn = x; if (x > mx) mx = x;
      }
      var k0 = Math.max(0, Math.floor(mn / BKW) + 1), k1 = Math.min(buckets.length - 1, Math.floor(mx / BKW) + 1);
      for (var k = k0; k <= k1; k++) buckets[k].push(b);
    }
  }

  /* x にある枝の雪の上面と、そのマス。見つからなければ -1 */
  var hitCell = -1, hitY = 0;
  function crossBranch(x, y0, y1, skip) {
    var k = Math.floor(x / BKW) + 1;
    if (k < 0 || k >= buckets.length) return false;
    var list = buckets[k], best = Infinity;
    hitCell = -1;
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (b === skip) continue;
      var o = b * 4;
      for (var q = 0; q < 3; q++) {
        var x0 = PX[o + q], x1 = PX[o + q + 1];
        if ((x - x0) * (x - x1) > 0) continue;
        var t = (x - x0) / (x1 - x0 || 1e-6);
        var c = CS[b * 3 + q] + Math.min(CN[b * 3 + q] - 1, Math.floor(t * CN[b * 3 + q]));
        var ys = PY[o + q] + t * (PY[o + q + 1] - PY[o + q]) - D[c] - 1;
        if (y0 <= ys && y1 >= ys && ys < best) { best = ys; hitCell = c; hitY = ys; }
      }
    }
    return hitCell >= 0;
  }

  function deposit(c, amt) {
    var b = (CSEG[c] / 3) | 0, c0 = CS[b * 3], c1 = CS[b * 3 + 3];
    D[c] += amt * 0.5;
    if (c > c0) D[c - 1] += amt * 0.25; else D[c] += amt * 0.25;
    if (c < c1 - 1) D[c + 1] += amt * 0.25; else D[c] += amt * 0.25;
  }

  function cellPos(c) {
    var sg = CSEG[c], b = (sg / 3) | 0, q = sg - b * 3, o = b * 4 + q, t = CT[c];
    cpX = PX[o] + (PX[o + 1] - PX[o]) * t; cpY = PY[o] + (PY[o + 1] - PY[o]) * t;
  }
  var cpX = 0, cpY = 0;

  function addClump(x, y, vx, vy, amt, glow, from) {
    if (NC >= MAXC) return;
    cx[NC] = x; cy[NC] = y; cvx[NC] = vx; cvy[NC] = vy; ca[NC] = amt; cg[NC] = glow; cfrom[NC] = from; cage[NC] = 0;
    NC++;
  }
  function addDust(x, y, vx, vy, life, glow) {
    if (ND >= MAXD) return;
    dx[ND] = x; dy[ND] = y; dvx[ND] = vx; dvy[ND] = vy; dl[ND] = life; dg[ND] = glow;
    ND++;
  }

  /* 枝の雪を n 分の frac だけ塊にして落とす */
  function shed(b, frac) {
    var acc = 0, gl = GLOW[b], cs = 5 + 3 * scale;
    var c0 = CS[b * 3], c1 = CS[b * 3 + 3], n = c1 - c0;
    for (var c = c0; c < c1; c++) {
      var w = 0.35 + 0.65 * (c - c0) / n;
      var take = D[c] * Math.min(1, frac * w);
      D[c] -= take; acc += take;
      if (acc >= cs || (c === c1 - 1 && acc > 1.5)) {
        cellPos(c);
        addClump(cpX + rnd(-2, 2), cpY - D[c] - 2, rnd(-15, 15) + BDIR[b] * VPHI[b] * 6, rnd(0, 20), acc, gl, b);
        if (Math.random() < 0.5) addDust(cpX, cpY - 3, rnd(-20, 20), rnd(-25, 5), rnd(0.6, 1.2), gl);
        acc = 0;
      }
    }
  }

  /* ---------------------------------------------------------- 進める */
  function step(dt) {
    time += dt;
    /* 風: ゆっくり変わる向きと、ときどきの突風 */
    gustT -= dt;
    if (gustT <= 0) { gust = rnd(0.6, 1.2) * (Math.random() < 0.5 ? -1 : 1); gustT = rnd(12, 20); }
    gust *= Math.exp(-dt * 0.35);
    wind = windK * 55 * (Math.sin(time * 0.11) * 0.7 + 0.3 + gust * 1.3);

    /* 幹の揺れ */
    for (var t = 0; t < trees.length; t++) {
      var tr = trees[t], tgt = wind * 0.12 * (0.5 + tr.z * 0.5);
      tr.vs += (-(tr.s - tgt) * 22 - tr.vs * 2.2) * dt;
      tr.s += tr.vs * dt;
    }

    /* 枝: 重さでしなり、ばねで戻る。速く揺れると雪が落ちる */
    for (var b = 0; b < NB; b++) {
      var c0 = CS[b * 3], c1 = CS[b * 3 + 3], n = c1 - c0, sum = 0;
      for (var c = c0; c < c1; c++) sum += D[c];
      var load = sum / (n * Hs);
      var noise = Math.sin(time * 1.7 + b * 1.3) * Math.abs(wind) * 0.004;
      VPHI[b] += (-(PHI[b] - load * 0.28 - noise) * 42 - VPHI[b] * 2.6) * dt;
      PHI[b] += VPHI[b] * dt;
      if (PHI[b] < -0.3) { PHI[b] = -0.3; if (VPHI[b] < 0) VPHI[b] *= -0.3; }
      else if (PHI[b] > 0.55) { PHI[b] = 0.55; if (VPHI[b] > 0) VPHI[b] *= -0.3; }
      GLOW[b] = Math.max(0, GLOW[b] - dt * 0.6);
      if (load > THR[b]) {
        VPHI[b] += 3.2; THR[b] = rnd(0.62, 1.05);
        if (Math.random() < 0.6) SFX.play('pop', 2600);
      }
      var sp = Math.abs(VPHI[b]);
      if (sp > 1.1) shed(b, Math.min(0.5, (sp - 1.1) * 1.1 * dt));
      /* 積もり方: となりと段差が大きいと崩れて均される。先端からはこぼれる */
      for (var k = c0; k < c1 - 1; k++) {
        var df = D[k] - D[k + 1], ex = Math.abs(df) - 2.2;
        if (ex > 0) { var m = ex * 0.3 * (df > 0 ? 1 : -1); D[k] -= m; D[k + 1] += m; }
        if (D[k] > Hs * 1.25) D[k] = Hs * 1.25;
      }
      var tip = c1 - 1;
      if (D[tip] > Hs * 0.45) {
        var spill = (D[tip] - Hs * 0.45) * 0.5;
        D[tip] -= spill;
        if (spill > 0.3 && Math.random() < 0.3) { cellPos(tip); addDust(cpX, cpY - 2, rnd(-8, 8) + wind * 0.3, rnd(5, 20), rnd(0.8, 1.6), GLOW[b]); }
      }
      /* 降る雪のうち、粒になって見えない細かい分 */
      var cont = 0.16 * snow * dt;
      for (var kk = c0; kk < c1; kk++) D[kk] += cont;
    }
    place();

    /* 降る雪 */
    var active = Math.round(NF * (0.25 + 0.75 * snow) * (snow > 0.01 ? 1 : 0));
    for (var i = 0; i < active; i++) {
      var s = fs[i];
      var vy = 22 + s * 18 + fey[i];
      var vx = wind * (0.6 + s * 0.25) + Math.sin(time * (0.8 + s * 0.3) + fph[i]) * 10 + fex[i];
      var ny = fy[i] + vy * dt, nx = fx[i] + vx * dt;
      fex[i] *= Math.exp(-dt * 1.6); fey[i] *= Math.exp(-dt * 1.6); fg[i] = Math.max(0, fg[i] - dt * 0.5);
      if (crossBranch(nx, fy[i], ny, -1)) { deposit(hitCell, 1.1 * s); newFlake(i); continue; }
      var gy = groundAt(nx);
      if (ny >= gy) {
        var gi = Math.round(nx / GW);
        if (gi >= 0 && gi < NG) G[gi] += 0.5 * s;
        newFlake(i); continue;
      }
      fx[i] = nx; fy[i] = ny;
      if (nx < -60) fx[i] += W + 100; else if (nx > W + 60) fx[i] -= W + 100;
      if (ny < -80) fy[i] = -10;
    }

    /* 雪の塊: 落ちて下の枝に積もり直すか、地面に当たって崩れる */
    for (var j = NC - 1; j >= 0; j--) {
      cage[j] += dt;
      cvy[j] = Math.min(330, cvy[j] + 420 * dt);
      cvx[j] += (wind * 0.4 - cvx[j]) * 0.8 * dt;
      var x1 = cx[j] + cvx[j] * dt, y1 = cy[j] + cvy[j] * dt;
      var gone = false;
      if (crossBranch(x1, cy[j], y1, cage[j] < 0.25 ? cfrom[j] : -1)) {
        deposit(hitCell, ca[j] * 0.7);
        var hb = (CSEG[hitCell] / 3) | 0;
        VPHI[hb] += Math.min(1.6, ca[j] * 0.05 * cvy[j] / 200);
        if (cg[j] > 0.2) GLOW[hb] = Math.max(GLOW[hb], cg[j] * 0.8);
        for (var p = 0; p < 3; p++) addDust(x1, hitY, rnd(-30, 30), rnd(-40, -5), rnd(0.5, 1), cg[j]);
        gone = true;
      } else if (y1 >= groundAt(x1)) {
        var g0 = Math.round(x1 / GW), r = Math.max(2, Math.round(Math.sqrt(ca[j]) * 1.2));
        for (var q = -r; q <= r; q++) {
          var gi2 = g0 + q;
          if (gi2 >= 0 && gi2 < NG) G[gi2] += ca[j] * 0.35 * (1 - Math.abs(q) / (r + 1)) / r;
        }
        for (var p2 = 0; p2 < 4; p2++) addDust(x1, groundAt(x1), rnd(-45, 45), rnd(-50, -10), rnd(0.5, 1.1), cg[j]);
        gone = true;
      } else if (x1 < -40 || x1 > W + 40) gone = true;
      if (gone) {
        NC--;
        cx[j] = cx[NC]; cy[j] = cy[NC]; cvx[j] = cvx[NC]; cvy[j] = cvy[NC];
        ca[j] = ca[NC]; cg[j] = cg[NC]; cfrom[j] = cfrom[NC]; cage[j] = cage[NC];
        continue;
      }
      cx[j] = x1; cy[j] = y1;
      if (Math.random() < 6 * dt) addDust(x1, y1, rnd(-10, 10) + wind * 0.3, rnd(-10, 10), rnd(0.4, 0.8), cg[j]);
    }

    /* 粉雪 */
    for (var e = ND - 1; e >= 0; e--) {
      dl[e] -= dt;
      if (dl[e] <= 0) {
        ND--;
        dx[e] = dx[ND]; dy[e] = dy[ND]; dvx[e] = dvx[ND]; dvy[e] = dvy[ND]; dl[e] = dl[ND]; dg[e] = dg[ND];
        continue;
      }
      dvx[e] += (wind * 0.6 - dvx[e]) * 1.2 * dt;
      dvy[e] += (18 - dvy[e]) * 1.5 * dt;
      dx[e] += dvx[e] * dt; dy[e] += dvy[e] * dt;
    }

    /* 地面の雪: 段差は均され、少しずつ締まって減る */
    for (var g = 0; g < NG - 1; g++) {
      var d2 = (GB[g] - G[g]) - (GB[g + 1] - G[g + 1]), ex2 = Math.abs(d2) - 1.6;
      if (ex2 > 0) { var m2 = ex2 * 0.25 * (d2 > 0 ? 1 : -1); G[g] += m2; G[g + 1] -= m2; }
    }
    var gmax = H * 0.09;
    for (var g2 = 0; g2 < NG; g2++) {
      G[g2] -= dt * (0.006 * G[g2] + (G[g2] > gmax ? (G[g2] - gmax) * 0.3 : 0));
      if (G[g2] < 2) G[g2] = 2;
    }
  }

  /* ---------------------------------------------------------- 描く */
  var tmp = new Float32Array(1024);
  function drawCaps(tr) {
    for (var bi = 0; bi < tr.br.length; bi++) {
      var b = tr.br[bi], c0 = CS[b * 3], c1 = CS[b * 3 + 3], n = c1 - c0, mxD = 0;
      for (var c = c0; c < c1; c++) if (D[c] > mxD) mxD = D[c];
      if (mxD < 0.6 || n * 4 > tmp.length) continue;
      for (var k = 0; k < n; k++) {
        cellPos(c0 + k);
        tmp[k * 4] = cpX; tmp[k * 4 + 1] = cpY + 0.5;
        tmp[k * 4 + 2] = cpX; tmp[k * 4 + 3] = cpY - D[c0 + k] - 0.6;
      }
      var gl = GLOW[b], a = 0.55 + 0.45 * tr.z;
      ctx.beginPath();
      ctx.moveTo(PX[b * 4], PY[b * 4]);
      ctx.lineTo(tmp[2], tmp[3]);
      for (var i = 1; i < n; i++) {
        var mx = (tmp[(i - 1) * 4 + 2] + tmp[i * 4 + 2]) / 2, my = (tmp[(i - 1) * 4 + 3] + tmp[i * 4 + 3]) / 2;
        ctx.quadraticCurveTo(tmp[(i - 1) * 4 + 2], tmp[(i - 1) * 4 + 3], mx, my);
      }
      ctx.lineTo(tmp[(n - 1) * 4 + 2], tmp[(n - 1) * 4 + 3]);
      ctx.lineTo(PX[b * 4 + 3], PY[b * 4 + 3]);
      for (var r = n - 1; r >= 0; r--) ctx.lineTo(tmp[r * 4], tmp[r * 4 + 1]);
      ctx.closePath();
      ctx.fillStyle = P.rgba(P.mix(P.mix(BG, SNOWFILL, 0.5 + 0.5 * tr.z), AC, gl * 0.35), 1);
      ctx.fill();
      ctx.strokeStyle = P.rgba(P.mix(LN, AC, gl), a);
      ctx.lineWidth = 1 + 0.3 * tr.z + gl * 0.6;
      ctx.stroke();
    }
  }

  function drawTree(tr) {
    var a = 0.35 + 0.55 * tr.z;
    /* 幹 */
    ctx.strokeStyle = P.rgba(LN, a);
    ctx.lineWidth = (1.6 + 1.6 * tr.z) * scale;
    ctx.beginPath();
    ctx.moveTo(tr.x, tr.base);
    for (var u = 0.1; u <= 1.001; u += 0.1) ctx.lineTo(tr.x + tr.s * Math.pow(u, 1.5), tr.base - tr.h * u);
    ctx.stroke();
    /* 葉: 枝から下へ垂れる短い線 */
    ctx.strokeStyle = P.rgba(ST, 0.3 + 0.35 * tr.z);
    ctx.lineWidth = 1;
    ctx.beginPath();
    var step = 6 * scale + 1;
    for (var bi = 0; bi < tr.br.length; bi++) {
      var b = tr.br[bi], o = b * 4, dir = BDIR[b];
      for (var q = 0; q < 3; q++) {
        var x0 = PX[o + q], y0 = PY[o + q], x1 = PX[o + q + 1], y1 = PY[o + q + 1];
        var L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.floor(L / step));
        for (var i = 0; i < n; i++) {
          var t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
          var len = (7 * scale + 2) * (1 - (q + t) / 3 * 0.55);
          ctx.moveTo(x, y); ctx.lineTo(x + dir * len * 0.45, y + len);
          ctx.moveTo(x, y); ctx.lineTo(x - dir * len * 0.15, y + len * 0.8);
        }
      }
    }
    ctx.stroke();
    /* 枝 */
    for (var w = 0; w < 3; w++) {
      ctx.strokeStyle = P.rgba(LN, a * (1 - w * 0.12));
      ctx.lineWidth = (1.9 - w * 0.5) * (0.7 + 0.3 * tr.z) * scale;
      ctx.beginPath();
      for (var bj = 0; bj < tr.br.length; bj++) {
        var bb = tr.br[bj], oo = bb * 4;
        ctx.moveTo(PX[oo + w], PY[oo + w]); ctx.lineTo(PX[oo + w + 1], PY[oo + w + 1]);
      }
      ctx.stroke();
    }
    drawCaps(tr);
  }

  function drawGround() {
    ctx.beginPath();
    ctx.moveTo(-2, H + 2);
    for (var i = 0; i < NG; i++) ctx.lineTo(i * GW, GB[i] - G[i]);
    ctx.lineTo(W + 2, H + 2);
    ctx.closePath();
    ctx.fillStyle = P.rgba(GROUNDFILL, 1);
    ctx.fill();
    ctx.strokeStyle = P.rgba(LN, 0.85);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (var j = 0; j < NG; j++) { if (j) ctx.lineTo(j * GW, GB[j] - G[j]); else ctx.moveTo(0, GB[0] - G[0]); }
    ctx.stroke();
    /* 雪の層 */
    ctx.strokeStyle = P.rgba(ST, 0.35);
    ctx.lineWidth = 1;
    for (var l = 1; l <= 3; l++) {
      ctx.beginPath();
      for (var k = 0; k < NG; k++) {
        var y = GB[k] - G[k] * (1 - l * 0.28) + l * 4;
        if (k) ctx.lineTo(k * GW, y); else ctx.moveTo(0, y);
      }
      ctx.stroke();
    }
  }

  function draw() {
    P.fill(ctx, W, H, 1);
    P.grid(ctx, W, H, { alpha: 0.6 });
    for (var t = 0; t < trees.length; t++) drawTree(trees[t]);
    drawGround();
    /* 塊 */
    for (var j = 0; j < NC; j++) {
      var r = 1.2 + Math.sqrt(ca[j]) * 0.8;
      ctx.fillStyle = P.rgba(P.mix(SNOWFILL, AC, cg[j] * 0.5), 1);
      ctx.strokeStyle = P.rgba(P.mix(LN, AC, cg[j]), 0.9);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx[j], cy[j], r, 0, 6.2832); ctx.fill(); ctx.stroke();
    }
    /* 粉雪 */
    for (var e = 0; e < ND; e++) {
      var al = Math.min(1, dl[e] * 1.5);
      ctx.fillStyle = P.rgba(P.mix(LN, AC, dg[e]), 0.75 * al);
      ctx.fillRect(dx[e] - 0.8, dy[e] - 0.8, 1.6, 1.6);
    }
    /* 降る雪 */
    var active = Math.round(NF * (0.25 + 0.75 * snow) * (snow > 0.01 ? 1 : 0));
    ctx.fillStyle = P.rgba(LN, 0.8);
    ctx.beginPath();
    for (var i = 0; i < active; i++) {
      if (fg[i] > 0.15) continue;
      ctx.moveTo(fx[i] + fs[i], fy[i]); ctx.arc(fx[i], fy[i], fs[i], 0, 6.2832);
    }
    ctx.fill();
    for (var k = 0; k < active; k++) {
      if (fg[k] <= 0.15) continue;
      ctx.fillStyle = P.rgba(P.mix(LN, AC, Math.min(1, fg[k])), 0.9);
      ctx.beginPath(); ctx.arc(fx[k], fy[k], fs[k] + 0.4, 0, 6.2832); ctx.fill();
    }
  }

  ctx = P.fit(canvas, function (w, h) { W = w; H = h; alloc(); });

  /* ---------------------------------------------------------- 操作 */
  var down = false, px0 = 0, py0 = 0, pvx = 0, pvy = 0, lastMove = 0;

  /* 点 (x, y) から枝までのいちばん近い距離 */
  function branchDist(b, x, y) {
    var o = b * 4, best = Infinity;
    for (var q = 0; q < 3; q++) {
      var ax = PX[o + q], ay = PY[o + q], bx = PX[o + q + 1], by = PY[o + q + 1];
      var vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy || 1;
      var t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / l2));
      var d = Math.hypot(ax + vx * t - x, ay + vy * t - y);
      if (d < best) best = d;
    }
    return best;
  }

  var pid = null;   /* 操作を始めた指。ほかの指の押す・動かす・離すは無視する */
  canvas.addEventListener('pointerdown', function (e) {
    if (pid !== null) return;
    pid = e.pointerId;
    down = true;
    px0 = e.clientX; py0 = e.clientY; pvx = pvy = 0; lastMove = performance.now();
    var R = 90 + 0.14 * Math.min(W, H);
    for (var b = 0; b < NB; b++) {
      var d = branchDist(b, px0, py0);
      if (d < R) {
        var f = 1 - d / R;
        GLOW[b] = Math.max(GLOW[b], 0.5 + 0.5 * f);
        VPHI[b] += 2.5 + 4 * f;
      }
    }
    for (var t = 0; t < trees.length; t++) {
      var tr = trees[t];
      if (Math.abs(tr.x - px0) < tr.h * 0.35 && py0 > tr.base - tr.h) tr.vs += (px0 < tr.x ? 1 : -1) * 70;
    }
    for (var i = 0; i < NF; i++) {
      var ddx = fx[i] - px0, ddy = fy[i] - py0, dd = Math.hypot(ddx, ddy);
      if (dd < R && dd > 0.5) {
        var g = 1 - dd / R;
        fex[i] += ddx / dd * 140 * g; fey[i] += ddy / dd * 140 * g; fg[i] = Math.max(fg[i], g * 1.4);
      }
    }
    for (var p = 0; p < 40; p++) {
      var an = rnd(0, 6.28), sp = rnd(40, 170);
      addDust(px0, py0, Math.cos(an) * sp, Math.sin(an) * sp - 20, rnd(0.8, 1.6), 1);
    }
    SFX.play('collide');
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== pid) return;
    if (!down) return;
    var now = performance.now(), dtm = Math.max(0.008, (now - lastMove) / 1000);
    var x = e.clientX, y = e.clientY;
    var vx = Math.max(-900, Math.min(900, (x - px0) / dtm)), vy = Math.max(-900, Math.min(900, (y - py0) / dtm));
    pvx = pvx * 0.5 + vx * 0.5; pvy = pvy * 0.5 + vy * 0.5;
    px0 = x; py0 = y; lastMove = now;
    var R = 60 + 0.1 * Math.min(W, H), spd = Math.hypot(pvx, pvy);
    /* 指のまわりの雪が指の動きに乗る */
    for (var i = 0; i < NF; i++) {
      var dd = Math.hypot(fx[i] - x, fy[i] - y);
      if (dd < R) {
        var g = 1 - dd / R;
        fex[i] += (pvx * 0.7 - fex[i]) * 0.5 * g; fey[i] += (pvy * 0.7 - fey[i]) * 0.5 * g;
        fg[i] = Math.max(fg[i], g * 1.2);
      }
    }
    /* 触れた枝は揺れて雪が払われる */
    for (var b = 0; b < NB; b++) {
      var d = branchDist(b, x, y);
      if (d < R * 0.7) {
        var f = 1 - d / (R * 0.7);
        GLOW[b] = Math.max(GLOW[b], 0.4 + 0.6 * f);
        if (VPHI[b] < 5) VPHI[b] += Math.min(1.2, spd / 500) * f * 1.4;
      }
    }
    for (var p = 0; p < 3; p++) addDust(x + rnd(-6, 6), y + rnd(-6, 6), pvx * 0.45 + rnd(-20, 20), pvy * 0.45 + rnd(-20, 20), rnd(0.6, 1.2), 1);
    SFX.play('move', 140);
  });
  function up(e) {
    if (e.pointerId !== pid) return;
    pid = null; down = false; pvx = pvy = 0;
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  var ks = document.getElementById('k-snow'), kw = document.getElementById('k-wind');
  ks.addEventListener('input', function () { snow = this.value / 100; });
  kw.addEventListener('input', function () { windK = this.value / 100; });
  snow = ks.value / 100; windK = kw.value / 100;

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));   /* 最初の数フレームは負になることがある */
    lastT = now;
    step(dt);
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
