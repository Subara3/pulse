<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('mirrorball');

$pageName = 'mirrorball';
$pageTitle = 'MIRROR BALL - PULSE';
$pageDesc = '天井から下がったミラーボールがゆっくり回り、はね返った四角い光が壁と床と天井を流れていく。押すとまわりの光が水色になって指に集まり、玉からそこへ光の筋が伸びる。なぞると玉が回って、部屋じゅうの光が指の向きに流れる。';
$pageCanonical = 'https://pulse.subara3.com/mirrorball.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-speed">SPEED</label><input type="range" id="k-speed" min="0" max="100" value="40"></div>
  <div class="ctl-row"><label for="k-haze">HAZE</label><input type="range" id="k-haze" min="0" max="100" value="50"></div>
  <div class="ctl-btns"><button type="button" data-lamps="1">ONE</button><button type="button" data-lamps="2">TWO</button><button type="button" class="active" data-lamps="3">THREE</button></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;
  var TAU = Math.PI * 2;

  /* ---------------------------------------------------------- 状態
     玉は原点の半径 1 の球。x は右、y は下、z は手前。カメラは z = ZC から奥を見る */
  var ZC = 7, ZB = -5, ZN = 5.2;      /* カメラ・奥の壁・手前で打ち切る位置 */
  var XW = 4, YH = 2;                 /* 部屋の半分の幅と高さ。画面の形に合わせて決める */
  var RP = 200, F = 1400, CX = 0, CY = 0, minWH = 1;
  var ROWS = 40;
  var nF = 0, FN, FC, FK, heat;       /* 鏡: 法線・中心・四隅・触られた明るさ */
  var rot = 0, omega = 0, tilt = 0, vtilt = 0, T = 0;
  var speedK = 0.07, haze = 0.5, nLamp = 3, sndT = 0;
  var lampI = [1, 1, 1], LD = [[0, 0, 1], [0, 0, 1], [0, 0, 1]], LP = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  var ptr = { down: false, id: -1, x: 0, y: 0, k: 0, ball: false, lt: 0 };
  var room = null;
  var LV = 24, SPOT = [], FACE = [], FACEC = [];
  var q = new Float32Array(8), R3 = new Float32Array(3);

  (function tables() {
    for (var i = 0; i <= LV; i++) {
      var t = i / LV;
      FACE.push(P.rgba(P.ramp(0.1 + 0.9 * t), 1));
      FACEC.push(P.rgba(P.rampAccent(0.25 + 0.75 * t), 1));
    }
    /* 光の色: 白から水色まで 6 段 × 濃さ */
    for (var j = 0; j <= 5; j++) {
      SPOT.push([]);
      for (i = 0; i <= LV; i++) SPOT[j].push(P.rgba(P.mix(P.line, P.accent, j / 5), i / LV));
    }
  })();
  function lv(a) { return a <= 0 ? 0 : a >= 1 ? LV : Math.round(a * LV); }

  /* 球を緯度の帯に分け、帯ごとに四角い鏡を並べる。向きをわずかにばらつかせる */
  function makeBall() {
    var list = [], r, c;
    for (r = 0; r < ROWS; r++) {
      var a0 = -Math.PI / 2 + Math.PI * r / ROWS, a1 = a0 + Math.PI / ROWS, am = (a0 + a1) / 2;
      var n = Math.max(4, Math.round(2 * ROWS * Math.cos(am)));
      for (c = 0; c < n; c++) list.push([a0, a1, TAU * c / n, TAU * (c + 1) / n]);
    }
    nF = list.length;
    FN = new Float32Array(nF * 3); FC = new Float32Array(nF * 3); FK = new Float32Array(nF * 12); heat = new Float32Array(nF);
    for (var i = 0; i < nF; i++) {
      var L = list[i], g = 0.07;
      var la0 = L[0] + (L[1] - L[0]) * g, la1 = L[1] - (L[1] - L[0]) * g;
      var lo0 = L[2] + (L[3] - L[2]) * g, lo1 = L[3] - (L[3] - L[2]) * g;
      var cs = [[la0, lo0], [la0, lo1], [la1, lo1], [la1, lo0]];
      for (var k = 0; k < 4; k++) put(FK, i * 12 + k * 3, cs[k][0], cs[k][1]);
      var ma = (la0 + la1) / 2, mo = (lo0 + lo1) / 2;
      put(FC, i * 3, ma, mo);
      put(FN, i * 3, ma + (Math.random() - 0.5) * 0.05, mo + (Math.random() - 0.5) * 0.05);
    }
  }
  function put(A, o, la, lo) {
    A[o] = Math.cos(la) * Math.sin(lo); A[o + 1] = Math.sin(la); A[o + 2] = Math.cos(la) * Math.cos(lo);
  }

  function layout() {
    minWH = Math.min(W, H);
    CX = W / 2; CY = H * 0.47;
    RP = W > H ? 0.25 * H : Math.min(0.31 * W, 0.25 * H);
    F = RP * ZC;
    var sb = F / (ZC - ZB);
    XW = Math.max(1.5, 0.33 * W / sb);
    YH = Math.max(1.5, 0.31 * H / sb);
    ptr.down = false; ptr.k = 0;
    drawRoom();
  }
  function sx(x, z) { return CX + x * F / (ZC - z); }
  function sy(y, z) { return CY + y * F / (ZC - z); }

  /* 部屋は動かないので 1 度だけ描いておく */
  function drawRoom() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    room = document.createElement('canvas');
    room.width = Math.round(W * dpr); room.height = Math.round(H * dpr);
    var c = room.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    P.fill(c, W, H, 1);
    var x0 = sx(-XW, ZB), x1 = sx(XW, ZB), y0 = sy(-YH, ZB), y1 = sy(YH, ZB);
    var X0 = sx(-XW, ZN), X1 = sx(XW, ZN), Y0 = sy(-YH, ZN), Y1 = sy(YH, ZN);
    function quad(a, b, d, e, f, g, h, i, st) {
      c.fillStyle = st; c.beginPath(); c.moveTo(a, b); c.lineTo(d, e); c.lineTo(f, g); c.lineTo(h, i); c.fill();
    }
    quad(X0, Y0, X1, Y0, x1, y0, x0, y0, P.rgba(P.deep, 0.75));
    quad(X0, Y0, x0, y0, x0, y1, X0, Y1, P.rgba(P.deep, 0.4));
    quad(X1, Y0, x1, y0, x1, y1, X1, Y1, P.rgba(P.deep, 0.4));
    quad(X0, Y1, x0, y1, x1, y1, X1, Y1, P.rgba(P.steel, 0.1));
    var g = c.createRadialGradient(CX, CY, RP * 0.6, CX, CY, Math.max(W, H) * 0.6);
    g.addColorStop(0, P.rgba(P.steel, 0.26)); g.addColorStop(1, P.rgba(P.steel, 0));
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    /* 床板と壁の継ぎ目 */
    c.lineWidth = 1;
    c.strokeStyle = P.rgba(P.line, 0.09);
    c.beginPath();
    var n = Math.max(4, Math.round(XW * 2)), i, x, y, z;
    for (i = 1; i < n; i++) {
      x = -XW + 2 * XW * i / n;
      c.moveTo(sx(x, ZB), y1); c.lineTo(sx(x, ZN), Y1);
      c.moveTo(sx(x, ZB), y0); c.lineTo(sx(x, ZB), y1);
    }
    for (i = 0; i < 9; i++) {
      z = ZB + (ZN - ZB) * i / 9;
      c.moveTo(sx(-XW, z), sy(-YH, z)); c.lineTo(sx(-XW, z), sy(YH, z)); c.lineTo(sx(XW, z), sy(YH, z)); c.lineTo(sx(XW, z), sy(-YH, z));
    }
    c.stroke();
    c.strokeStyle = P.rgba(P.line, 0.3);
    c.strokeRect(x0, y0, x1 - x0, y1 - y0);
    c.beginPath();
    c.moveTo(x0, y0); c.lineTo(X0, Y0); c.moveTo(x1, y0); c.lineTo(X1, Y0);
    c.moveTo(x0, y1); c.lineTo(X0, Y1); c.moveTo(x1, y1); c.lineTo(X1, Y1);
    c.stroke();
    /* 床に落ちる玉の影 */
    var fy = sy(YH, 0), fr = RP * 1.1;
    c.save();
    c.translate(CX, Math.min(fy, H * 1.2)); c.scale(1, 0.22);
    g = c.createRadialGradient(0, 0, 0, 0, 0, fr);
    g.addColorStop(0, P.rgba(P.deep, 0.7)); g.addColorStop(1, P.rgba(P.deep, 0));
    c.fillStyle = g; c.fillRect(-fr, -fr, 2 * fr, 2 * fr);
    c.restore();
  }

  /* 玉の向き: 縦の軸で回してから、手前奥に傾ける */
  var cr = 1, sr = 0, ct = 1, st = 0;
  function turn(A, o) {
    var x = A[o], y = A[o + 1], z = A[o + 2];
    var X = x * cr + z * sr, Z = z * cr - x * sr;
    R3[0] = X; R3[1] = y * ct - Z * st; R3[2] = y * st + Z * ct;
  }

  function path(m, cx, cy) {
    ctx.beginPath();
    ctx.moveTo(cx + (q[0] - cx) * m, cy + (q[1] - cy) * m);
    ctx.lineTo(cx + (q[2] - cx) * m, cy + (q[3] - cy) * m);
    ctx.lineTo(cx + (q[4] - cx) * m, cy + (q[5] - cy) * m);
    ctx.lineTo(cx + (q[6] - cx) * m, cy + (q[7] - cy) * m);
    ctx.fill();
  }

  var VX, VY, VZ, KX = new Float32Array(4), KY = new Float32Array(4), KZ = new Float32Array(4);

  /* 鏡 1 枚と灯り 1 つから、壁・床・天井に映る四角を描く */
  function spot(i, l, nx, ny, nz, dt) {
    var L = LD[l], nl = nx * L[0] + ny * L[1] + nz * L[2];
    if (nl < 0.04) return;
    var rx = 2 * nl * nx - L[0], ry = 2 * nl * ny - L[1], rz = 2 * nl * nz - L[2];
    /* 最初に当たる面 */
    var tx = rx > 0 ? (XW - VX) / rx : rx < 0 ? (-XW - VX) / rx : 1e9;
    var ty = ry > 0 ? (YH - VY) / ry : ry < 0 ? (-YH - VY) / ry : 1e9;
    var tz = rz < 0 ? (ZB - VZ) / rz : 1e9;
    var t = Math.min(tx, ty, tz);
    if (t > 60) return;
    var hz = VZ + rz * t;
    if (hz > ZN - 0.6) return;
    var hx = VX + rx * t, hy = VY + ry * t;
    var px = sx(hx, hz), py = sy(hy, hz);
    if (px < -60 || px > W + 60 || py < -60 || py > H + 60) return;
    var inc = t === tx ? Math.abs(rx) : t === ty ? Math.abs(ry) : Math.abs(rz);

    /* 四隅。光は少しずつ広がるので、遠いほど大きい */
    var sp = 0.5;
    for (var k = 0; k < 4; k++) {
      var ox = KX[k] - VX, oy = KY[k] - VY, oz = KZ[k] - VZ;
      var ax = rx + ox * sp, ay = ry + oy * sp, az = rz + oz * sp, u;
      if (t === tx) u = ((rx > 0 ? XW : -XW) - KX[k]) / ax;
      else if (t === ty) u = ((ry > 0 ? YH : -YH) - KY[k]) / ay;
      else u = (ZB - KZ[k]) / az;
      if (!(u > 0) || u > 2.5 * t + 1) return;
      var ez = Math.min(ZN, KZ[k] + az * u);
      q[k * 2] = sx(KX[k] + ax * u, ez); q[k * 2 + 1] = sy(KY[k] + ay * u, ez);
    }

    /* 指のまわりの光は、指に寄って水色になる */
    var h = heat[i], m = 1;
    if (ptr.k > 0.01) {
      var dx = ptr.x - px, dy = ptr.y - py, rg = 0.34 * minWH, dd = Math.sqrt(dx * dx + dy * dy);
      if (dd < rg) {
        var f = 1 - dd / rg; f = f * (2 - f);
        if (ptr.down) heat[i] = h = Math.max(h, Math.min(1, h + dt * 9 * f));
        var pull = ptr.k * f * 0.55;
        dx *= pull; dy *= pull; px += dx; py += dy;
        for (k = 0; k < 8; k += 2) { q[k] += dx; q[k + 1] += dy; }
        m = 1 + 0.25 * ptr.k * f;
      }
    }
    var near = 1 / (1 + t * t * 0.018);
    var a = lampI[l] * (0.25 + 0.75 * nl) * (0.45 + 0.55 * inc) * near * 1.15;
    if (a < 0.02) return;
    var hot = h > 0.12, C = SPOT[Math.min(5, Math.round(h * 9))];
    if (hot) a = Math.max(a, Math.min(0.95, 1.1 * h));

    /* 霧に浮かぶ光の筋。全部描くと白くなるので、一部の鏡だけ */
    var hz2 = haze * (hot ? 0.2 * h * h : (i * 7 + l) % 5 === 0 ? 0.17 * a : 0);
    if (hz2 > 0.012) {
      var x0 = sx(VX, VZ), y0 = sy(VY, VZ);
      ctx.fillStyle = P.rgba(hot ? P.accent : P.line, hz2);
      var wx = -(py - y0), wy = px - x0, wl = Math.sqrt(wx * wx + wy * wy) || 1;
      var half = 0.3 * Math.sqrt(Math.abs((q[4] - q[0]) * (q[7] - q[3]) - (q[6] - q[2]) * (q[5] - q[1])));
      half = Math.min(half, 26) * m;
      wx *= half / wl; wy *= half / wl;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(px + wx, py + wy); ctx.lineTo(px - wx, py - wy); ctx.fill();
    }
    ctx.fillStyle = C[lv(a * 0.22)];
    path(1.55 * m, px, py);
    ctx.fillStyle = C[lv(a)];
    path(m, px, py);
  }

  function step(dt) {
    T += dt;
    var ease = Math.min(1, dt * (ptr.down ? 9 : 2.5));
    ptr.k += ((ptr.down ? 1 : 0) - ptr.k) * ease;
    if (!ptr.down) {
      omega += (speedK - omega) * Math.min(1, dt * 0.7);
      rot += omega * dt;
      vtilt += (-tilt * 1.2 - vtilt * 1.6) * dt;
      tilt += vtilt * dt;
    } else {
      omega *= Math.exp(-dt * 4);
      rot += speedK * 0.4 * dt;
    }
    if (rot > TAU) rot -= TAU; else if (rot < 0) rot += TAU;
    var cool = Math.exp(-dt * 1.5);
    for (var i = 0; i < nF; i++) heat[i] *= cool;
    /* 灯りは 3 つ。場所も明るさもゆっくり変わる */
    for (var l = 0; l < 3; l++) {
      var on = l < nLamp ? 0.82 + 0.18 * Math.sin(T * 0.37 + l * 2.1) : 0;
      lampI[l] += (on - lampI[l]) * Math.min(1, dt * 3);
      var p = LP[l];
      p[0] = (l === 0 ? -1 : l === 1 ? 1 : 0.1) * XW * 0.9 + 0.7 * Math.sin(T * 0.11 + l * 1.9);
      p[1] = -YH * (l === 2 ? 0.2 : 0.85) + 0.3 * Math.sin(T * 0.13 + l);
      p[2] = l === 2 ? 6 : 3.6;
      var d = Math.hypot(p[0], p[1], p[2]);
      LD[l][0] = p[0] / d; LD[l][1] = p[1] / d; LD[l][2] = p[2] / d;
    }
    if (T - sndT > 5) { sndT = T; SFX.play('ripple'); }
  }

  function render(dt) {
    var i, k, l;
    ctx.drawImage(room, 0, 0, W, H);
    var tl = tilt + 0.05 * Math.sin(T * 0.23);
    cr = Math.cos(rot); sr = Math.sin(rot); ct = Math.cos(tl); st = Math.sin(tl);

    /* 灯りから玉へ届く光の束 */
    for (l = 0; l < 2; l++) {
      var a = lampI[l] * haze * 0.3;
      if (a < 0.01) continue;
      var ex = sx(LP[l][0], LP[l][2]), ey = sy(LP[l][1], LP[l][2]);
      var g = ctx.createLinearGradient(ex, ey, CX, CY);
      g.addColorStop(0, P.rgba(P.line, a)); g.addColorStop(1, P.rgba(P.line, a * 0.25));
      var nx = -(CY - ey), ny = CX - ex, nm = Math.hypot(nx, ny) || 1;
      nx /= nm; ny /= nm;
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(ex + nx * 6, ey + ny * 6); ctx.lineTo(CX + nx * RP * 0.98, CY + ny * RP * 0.98);
      ctx.lineTo(CX - nx * RP * 0.98, CY - ny * RP * 0.98); ctx.lineTo(ex - nx * 6, ey - ny * 6); ctx.fill();
    }

    /* 部屋に散る光 */
    for (i = 0; i < nF; i++) {
      turn(FC, i * 3); VX = R3[0]; VY = R3[1]; VZ = R3[2];
      for (k = 0; k < 4; k++) { turn(FK, i * 12 + k * 3); KX[k] = R3[0]; KY[k] = R3[1]; KZ[k] = R3[2]; }
      turn(FN, i * 3);
      var n0 = R3[0], n1 = R3[1], n2 = R3[2];
      for (l = 0; l < 3; l++) if (lampI[l] > 0.02) spot(i, l, n0, n1, n2, dt);
    }

    /* 吊り金具 */
    var top = sy(-YH, 0);
    ctx.strokeStyle = P.rgba(P.line, 0.75); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(CX, Math.min(0, top)); ctx.lineTo(CX, CY - RP * 1.05); ctx.stroke();
    ctx.fillStyle = P.rgba(P.steel, 1);
    ctx.fillRect(CX - RP * 0.1, CY - RP * 1.07, RP * 0.2, RP * 0.1);

    /* 玉。隙間は暗く、鏡は部屋と灯りを映した明るさで塗る */
    ctx.fillStyle = P.rgba(P.deep, 1);
    ctx.beginPath(); ctx.arc(CX, CY, RP * 1.012, 0, TAU); ctx.fill();
    for (i = 0; i < nF; i++) {
      turn(FC, i * 3); VX = R3[0]; VY = R3[1]; VZ = R3[2];
      var vx = -VX, vy = -VY, vz = ZC - VZ;
      if (VX * vx + VY * vy + VZ * vz <= 0) continue;
      var vl = Math.sqrt(vx * vx + vy * vy + vz * vz); vx /= vl; vy /= vl; vz /= vl;
      for (k = 0; k < 4; k++) {
        turn(FK, i * 12 + k * 3);
        q[k * 2] = sx(R3[0], R3[2]); q[k * 2 + 1] = sy(R3[1], R3[2]);
      }
      turn(FN, i * 3);
      var nv = R3[0] * vx + R3[1] * vy + R3[2] * vz;
      var rx = 2 * nv * R3[0] - vx, ry = 2 * nv * R3[1] - vy, rz = 2 * nv * R3[2] - vz;
      var b = 0.2 + 0.13 * Math.sin(rx * 4.1 + 0.6) * Math.cos(ry * 3.3) + 0.1 * rz - 0.1 * ry + ((i * 37) % 11) * 0.012;
      for (l = 0; l < 3; l++) {
        var s = rx * LD[l][0] + ry * LD[l][1] + rz * LD[l][2];
        if (s > 0.4) { s *= s; s *= s; b += lampI[l] * (0.22 * s + 0.85 * s * s * s * s); }
      }
      if (ptr.down) {
        var dx = q[0] - ptr.x, dy = q[1] - ptr.y, d2 = Math.sqrt(dx * dx + dy * dy) / (0.42 * RP);
        if (d2 < 1) heat[i] = Math.min(1, heat[i] + dt * 9 * (1 - d2 * d2));
      }
      var h = heat[i];
      ctx.fillStyle = h > 0.12 ? FACEC[lv(b * 0.75 + 0.45 * h)] : FACE[lv(b)];
      path(1, 0, 0);
    }
    ctx.strokeStyle = P.rgba(P.line, 0.35); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(CX, CY, RP * 1.012, 0, TAU); ctx.stroke();
  }

  speedK = document.getElementById('k-speed').value / 100 * 0.175;
  haze = document.getElementById('k-haze').value / 100;
  var act = document.querySelector('[data-lamps].active');
  if (act) nLamp = +act.dataset.lamps;
  omega = speedK;
  makeBall();
  /* 状態をすべて宣言してから呼ぶ。P.fit はその場で一度コールバックを走らせる */
  ctx = P.fit(canvas, function (w, h) { W = w; H = h; layout(); });

  /* ---------------------------------------------------------- 操作 */
  canvas.addEventListener('pointerdown', function (e) {
    if (ptr.down) return;
    ptr.down = true; ptr.id = e.pointerId;
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.lt = performance.now();
    ptr.ball = Math.hypot(ptr.x - CX, ptr.y - CY) < RP;
    ptr.k = Math.max(ptr.k, 0.25);
    vtilt = 0;
    canvas.setPointerCapture(e.pointerId);
    SFX.play('spawn');
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!ptr.down || e.pointerId !== ptr.id) return;
    var now = performance.now(), dt = Math.max(0.008, (now - ptr.lt) / 1000);
    var dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
    /* 玉をつかんだときは表面が、壁をなぞったときは壁の光が、指の向きに動く */
    var g = ptr.ball ? 1 / RP : -0.5 / (F / (ZC - ZB) * 5.5);
    var cap = 0.09, dr = Math.max(-cap, Math.min(cap, dx * g));
    rot += dr;
    omega += (Math.max(-0.9, Math.min(0.9, dr / dt)) - omega) * 0.35;
    tilt = Math.max(-0.7, Math.min(0.7, tilt - dy * g));
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.lt = now;
    SFX.play('move', 150);
  });
  function up(e) {
    if (!ptr.down || e.pointerId !== ptr.id) return;
    ptr.down = false;
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  document.getElementById('k-speed').addEventListener('input', function () { speedK = this.value / 100 * 0.175; });
  document.getElementById('k-haze').addEventListener('input', function () { haze = this.value / 100; });
  document.querySelectorAll('[data-lamps]').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('[data-lamps]').forEach(function (o) { o.classList.toggle('active', o === b); });
      nLamp = +b.dataset.lamps;
      SFX.play('toggle');
    });
  });

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));   /* 最初の数フレームは負になることがある */
    lastT = now;
    step(dt);
    render(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
