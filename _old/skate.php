<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('skate');

$pageName = 'skate';
$pageTitle = 'SKATE - PULSE';
$pageDesc = '氷のリンクをスケーターが何人も滑り、弧や8の字や渦巻きを描く。曲がったところには何本もの細い線と薄い膜でできた幅のある跡が扇の形に残り、整氷車がそれを帯の形に消していく。押すとそこでスケーターが回りはじめ、まわりのスケーターが水色になって指のまわりを滑り、なぞるとスケーターが指についてきて水色の跡を残す。';
$pageCanonical = 'https://pulse.subara3.com/skate.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-speed">SPEED</label><input type="range" id="k-speed" min="0" max="100" value="45"></div>
  <div class="ctl-row"><label for="k-crowd">CROWD</label><input type="range" id="k-crowd" min="0" max="100" value="50"></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, DPR = 1, ctx;
  var TAU = Math.PI * 2;

  /* 刃の跡は透明な別の canvas に描きためる。整氷車がそこを帯の形に消す */
  var marks = null, mctx = null, rinkImg = null;
  var sk = [], S = 1;
  var rk = { x0: 0, y0: 0, x1: 0, y1: 0, r: 0, cx: 0, cy: 0, hw: 0, hh: 0 };
  var z = { horiz: true, u: 0, c: 0, row: 0, rows: 4, dir: 1, vdir: 1, b: 60, sp: 80, turning: false, L0: 0, L1: 0, C0: 0, C1: 0 };
  var spd = 1, crowd = 0.5, clock = 0, fadeAcc = 0;
  var down = false, held = null, fx = 0, fy = 0, ax = 0, ay = 0, spinPh = 0;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function angDiff(a, b) { var d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; }

  /* リンク（角の丸い長方形）までの符号つき距離。内側が負 */
  function sdf(x, y) {
    var px = Math.abs(x - rk.cx) - (rk.hw - rk.r), py = Math.abs(y - rk.cy) - (rk.hh - rk.r);
    return Math.hypot(Math.max(px, 0), Math.max(py, 0)) + Math.min(Math.max(px, py), 0) - rk.r;
  }
  function grad(x, y) {
    var gx = sdf(x + 1, y) - sdf(x - 1, y), gy = sdf(x, y + 1) - sdf(x, y - 1), l = Math.hypot(gx, gy) || 1;
    return [gx / l, gy / l];
  }

  /* ---------------------------------------------------------- スケーター */
  function makeSkater(x, y, h, spawned) {
    var s = {
      x: x, y: y, h: h, v: 0, k: 0, prog: 'glide', pt: 0, pdur: 0, sgn: 1, R: 200, turned: 0,
      spin: 0, lx: NaN, ly: NaN, nx: 0, ny: 0, wd: 0, tx: 0, ty: 0, look: Math.random() * TAU, heat: 0, sr: 0,
      orbit: false, orbitT: 0, orR: 0, osg: 1,
      spawned: !!spawned, born: clock, fade: 0, dying: false, base: 85 + Math.random() * 45
    };
    pickProg(s, true);
    s.v = progV(s);
    return s;
  }

  function pickProg(s, quiet, force) {
    var r = force != null ? force : Math.random();
    s.pt = 0; s.sgn = Math.random() < 0.5 ? -1 : 1; s.turned = 0;
    if (r < 0.2) { s.prog = 'glide'; s.R = (190 + Math.random() * 160) * S; s.pdur = 4 + Math.random() * 4; }
    else if (r < 0.52) { s.prog = 'eight'; s.R = (62 + Math.random() * 40) * S; s.pdur = 6 * TAU * s.R / (s.base * S); }
    else if (r < 0.76) { s.prog = 'spiral'; s.R = (210 + Math.random() * 80) * S; s.pdur = 7 + Math.random() * 3; }
    else if (r < 0.93) { s.prog = 'serp'; s.R = (62 + Math.random() * 30) * S; s.pdur = 6 + Math.random() * 5; }
    else {
      s.prog = 'spin'; s.pdur = 2.5 + Math.random() * 1.5;
      if (!quiet) SFX.play('tick', 3500);
    }
  }
  function progK(s) {
    switch (s.prog) {
      case 'glide': return s.sgn / s.R * (1 + 0.35 * Math.sin(s.pt * 0.6));
      case 'eight': return s.sgn / s.R;
      case 'spiral': return s.sgn / Math.max(30 * S, s.R * Math.exp(-s.pt / 3.6));
      case 'serp': return Math.sin(s.pt * 1.3) / s.R;
      case 'turn': return s.sgn / s.R;
      default: return s.sgn / (13 * S);
    }
  }
  function progV(s) {
    if (s.prog === 'spin') return 62 * S;
    return s.base * S * (s.prog === 'spiral' ? 0.85 : 1);
  }

  function randomInside() {
    for (var i = 0; i < 40; i++) {
      var x = rk.x0 + Math.random() * (rk.x1 - rk.x0), y = rk.y0 + Math.random() * (rk.y1 - rk.y0);
      if (sdf(x, y) < -40 * S) return [x, y];
    }
    return [rk.cx, rk.cy];
  }
  function targetCount() {
    return Math.round(clamp(W * H / (S * S * 92000) * (0.4 + crowd * 1.2), 3, 20));
  }
  function syncCount(instant) {
    var N = targetCount(), base = [], spawned = [];
    for (var i = 0; i < sk.length; i++) {
      if (sk[i].dying) continue;
      (sk[i].spawned ? spawned : base).push(sk[i]);
    }
    while (base.length < N) {
      var p = randomInside(), s = makeSkater(p[0], p[1], Math.random() * TAU, false);
      if (instant) s.fade = 1;
      sk.push(s); base.push(s);
    }
    for (var j = N; j < base.length; j++) base[j].dying = true;
    spawned.sort(function (a, b) { return a.born - b.born; });
    for (var m = 0; m < spawned.length - 5; m++) if (spawned[m] !== held) spawned[m].dying = true;
  }

  /* 刃の跡: 弧の内側へ向かって何本もの細い線を平行に引き、あいだに薄い膜を張る。
     まっすぐ滑ると帯は細く、深く傾いて曲がるほど幅が広がるので、弧は扇、小回りは花の形になる */
  var BL = 8;
  function carve(s, dt) {
    if (s.dying || s.fade < 0.3) { s.lx = NaN; return; }
    var spin = s.prog === 'spin' && !s.orbit && s !== held;
    var dx = s.x - s.lx, dy = s.y - s.ly;
    if (s.lx === s.lx && dx * dx + dy * dy < (spin ? 2 : 9) * S * S) return;
    /* 帯の幅は、曲がりのきつさ（と向き）にゆっくりついていく */
    var k = s.v > 5 ? s.k : 0, want = clamp(k * 130 * S, -1, 1) * 62 * S;
    if (Math.abs(k) > 1e-4) want = clamp(want, -0.8 / Math.abs(k), 0.8 / Math.abs(k));
    if (s === held) want = (18 + Math.min(30, s.v * 0.05)) * S;
    s.wd += (want - s.wd) * 0.09;
    var nx = -Math.sin(s.h) * s.wd, ny = Math.cos(s.h) * s.wd;
    if (s.lx === s.lx && dx * dx + dy * dy < 14400 * S * S) {
      var hot = clamp(s.heat * 1.4, 0, 1), col = P.mix(P.line, P.accent, hot);
      mctx.fillStyle = P.rgba(col, (0.05 + hot * 0.11) * s.fade);
      mctx.beginPath(); mctx.moveTo(s.lx, s.ly); mctx.lineTo(s.x, s.y); mctx.lineTo(s.x + nx, s.y + ny); mctx.lineTo(s.lx + s.nx, s.ly + s.ny); mctx.fill();
      for (var i = 0; i < BL; i++) {
        var f = i / (BL - 1), f2 = f * f * 0.45 + f * 0.55;
        mctx.lineWidth = (i ? 0.9 : 2.2) * Math.max(1, S * 0.9);
        mctx.strokeStyle = P.rgba(col, (i ? 0.42 * (1 - f * 0.75) : 0.85) * (0.75 + hot * 0.25) * s.fade);
        mctx.beginPath(); mctx.moveTo(s.lx + s.nx * f2, s.ly + s.ny * f2); mctx.lineTo(s.x + nx * f2, s.y + ny * f2); mctx.stroke();
      }
    }
    s.lx = s.x; s.ly = s.y; s.nx = nx; s.ny = ny;
  }

  function steerAway(s, kt, lookX, lookY, d, M, awayX, awayY, sharp) {
    var w = clamp((d + M) / M, 0, 1);
    if (w <= 0) return kt;
    var cr = Math.cos(s.h) * awayY - Math.sin(s.h) * awayX;
    return kt * (1 - w) + (cr >= 0 ? 1 : -1) * w / sharp;
  }

  function updateSkater(s, dt, warm) {
    if (s.dying) { s.fade -= dt / 1.5; } else if (s.fade < 1) s.fade = Math.min(1, s.fade + dt / 1.2);

    if (s === held) {
      var a = 1 - Math.exp(-dt * 16);
      var oax = ax, oay = ay;
      ax += (fx - ax) * a; ay += (fy - ay) * a;
      var mv = Math.hypot(ax - oax, ay - oay) / Math.max(dt, 1e-3);
      var srT = mv < 40 * S ? 24 * S : 0;
      s.sr += (srT - s.sr) * (1 - Math.exp(-dt * 5));
      spinPh += 4.2 * dt;
      var nx = ax + Math.cos(spinPh) * s.sr, ny = ay + Math.sin(spinPh) * s.sr;
      var dx = nx - s.x, dy = ny - s.y, dl = Math.hypot(dx, dy);
      if (dl > 0.2) { s.h = Math.atan2(dy, dx); s.v = s.v * 0.7 + dl / Math.max(dt, 1e-3) * 0.3; }
      s.x = nx; s.y = ny; s.heat = 1;
      carve(s, dt);
      return;
    }

    s.pt += dt;
    var kt = progK(s), vt = progV(s);

    if (s.orbit) {
      if (!down) { s.orbitT -= dt; if (s.orbitT <= 0) { s.orbit = false; pickProg(s, true, 0); } }
      var ox = s.x - fx, oy = s.y - fy, r = Math.hypot(ox, oy) || 1;
      var tx = -oy / r * s.osg, ty = ox / r * s.osg;
      var corr = clamp((r - s.orR) / s.orR, -1, 1) * 0.9;
      var want = Math.atan2(ty - oy / r * corr, tx - ox / r * corr);
      var lim = 1 / (18 * S);
      kt = clamp(angDiff(want, s.h) * 3 / Math.max(s.v, 20 * S), -lim, lim);
      vt = s.base * S * 1.1;
      s.heat = Math.max(s.heat, down ? 1 : s.heat);
    } else if (s.pt >= s.pdur) {
      pickProg(s, warm);
      kt = progK(s); vt = progV(s);
    }
    /* 壁に向かっていたら、リンクの内側の一点へ向くまで大きく回り込む */
    if (!s.orbit) {
      var ah = 95 * S, wall = sdf(s.x + Math.cos(s.h) * ah, s.y + Math.sin(s.h) * ah);
      if (s.prog !== 'turn' && s.prog !== 'spin' && wall > -14 * S) {
        var q = randomInside(), rel = angDiff(Math.atan2(rk.cy + (q[1] - rk.cy) * 0.7 - s.y, rk.cx + (q[0] - rk.cx) * 0.7 - s.x), s.h);
        s.prog = 'turn'; s.pt = 0; s.pdur = 6; s.sgn = rel < 0 ? -1 : 1; s.R = (58 + Math.random() * 26) * S;
        s.tx = rk.cx + (q[0] - rk.cx) * 0.7; s.ty = rk.cy + (q[1] - rk.cy) * 0.7;
      }
      if (s.prog === 'turn') {
        if (Math.abs(angDiff(Math.atan2(s.ty - s.y, s.tx - s.x), s.h)) < 0.25) pickProg(s, warm);
        kt = progK(s);
      }
    }

    /* 整氷車をよける */
    var L = Math.max(20 * S, s.v * 0.4), M = 62 * S;
    var lx = s.x + Math.cos(s.h) * L, ly = s.y + Math.sin(s.h) * L;
    var zp = zamPos(), zr = z.b * 0.8;
    var zdx = lx - zp[0], zdy = ly - zp[1], zd = Math.hypot(zdx, zdy) || 1;
    if (zd - zr < M) {
      if (s.prog === 'spin' && !s.orbit && Math.hypot(s.x - zp[0], s.y - zp[1]) < zr + M) pickProg(s, true, 0);
      kt = steerAway(s, kt, lx, ly, zr - zd, M, zdx / zd, zdy / zd, 40 * S);
    }
    /* 壁をよける */
    var dw = sdf(lx, ly);
    if (dw > -M) {
      var g = grad(lx, ly);
      kt = steerAway(s, kt, lx, ly, dw, M, -g[0], -g[1], 32 * S);
    }

    s.k += (kt - s.k) * (1 - Math.exp(-dt * 5));
    s.v += (vt - s.v) * (1 - Math.exp(-dt * 1.5));
    var turn = s.k * s.v * dt;
    s.h += turn;
    if (s.prog === 'eight') {
      s.turned += turn;
      if (Math.abs(s.turned) >= TAU * 1.06) { s.sgn = -s.sgn; s.turned = 0; }
    }
    s.x += Math.cos(s.h) * s.v * dt;
    s.y += Math.sin(s.h) * s.v * dt;

    var d0 = sdf(s.x, s.y);
    if (d0 > -3) {
      var g0 = grad(s.x, s.y);
      s.x -= g0[0] * (d0 + 3); s.y -= g0[1] * (d0 + 3);
      var vx = Math.cos(s.h), vy = Math.sin(s.h), dn = vx * g0[0] + vy * g0[1];
      if (dn > 0) { vx -= g0[0] * dn * 1.6; vy -= g0[1] * dn * 1.6; s.h = Math.atan2(vy, vx); }
    }
    if (!s.orbit || !down) s.heat = Math.max(0, s.heat - dt * 0.33);
    carve(s, dt);
  }

  /* ---------------------------------------------------------- 整氷車 */
  function zamSetup() {
    z.horiz = W >= H;
    z.L0 = z.horiz ? rk.x0 : rk.y0; z.L1 = z.horiz ? rk.x1 : rk.y1;
    z.C0 = z.horiz ? rk.y0 : rk.x0; z.C1 = z.horiz ? rk.y1 : rk.x1;
    z.rows = Math.max(2, Math.round((z.C1 - z.C0) / Math.max(46, Math.min(W, H) * 0.11)));
    z.b = (z.C1 - z.C0) / z.rows;
    z.sp = (z.L1 - z.L0) * z.rows / 170;
    z.row = Math.floor(Math.random() * z.rows); z.c = rowC(z.row);
    z.dir = Math.random() < 0.5 ? -1 : 1; z.vdir = Math.random() < 0.5 ? -1 : 1;
    var rg = uRange(z.c);
    z.u = rg[0] + Math.random() * (rg[1] - rg[0]);
    z.turning = false;
  }
  function rowC(r) { return z.C0 + (r + 0.5) * z.b; }
  function uRange(c) {
    var cc = (z.C0 + z.C1) / 2, hC = (z.C1 - z.C0) / 2;
    var d = Math.min(rk.r, Math.abs(c - cc) + z.b / 2 - (hC - rk.r)), inset = 0;
    if (d > 0) inset = rk.r - Math.sqrt(Math.max(0, rk.r * rk.r - d * d));
    var lo = z.L0 + inset + z.b * 0.5, hi = z.L1 - inset - z.b * 0.5;
    return hi > lo ? [lo, hi] : [(lo + hi) / 2, (lo + hi) / 2];
  }
  function zamPos() { return z.horiz ? [z.u, z.c] : [z.c, z.u]; }
  function updateZam(dt) {
    var rg;
    if (z.turning) {
      var tc = rowC(z.row), st = z.sp * 0.5 * dt;
      rg = uRange(tc);
      z.u += (clamp(z.u, rg[0], rg[1]) - z.u) * (1 - Math.exp(-dt * 3));
      if (Math.abs(tc - z.c) <= st) { z.c = tc; z.turning = false; z.dir = -z.dir; }
      else z.c += (tc > z.c ? 1 : -1) * st;
    } else {
      z.u += z.dir * z.sp * dt;
      rg = uRange(z.c);
      if ((z.dir > 0 && z.u >= rg[1]) || (z.dir < 0 && z.u <= rg[0])) {
        z.u = clamp(z.u, rg[0], rg[1]);
        if (z.row + z.vdir < 0 || z.row + z.vdir >= z.rows) z.vdir = -z.vdir;
        z.row += z.vdir; z.turning = true;
      }
    }
    var p = zamPos(), hb = z.b * 0.5 + 1;
    mctx.clearRect(p[0] - hb, p[1] - hb, hb * 2, hb * 2);
  }
  function drawZam() {
    var p = zamPos(), b = z.b, l = b * 0.95, w = b * 0.82;
    var ang = z.horiz ? (z.dir > 0 ? 0 : Math.PI) : (z.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    ctx.save();
    ctx.translate(p[0], p[1]); ctx.rotate(ang);
    /* 後ろに残る、濡れて光る氷 */
    var gr = ctx.createLinearGradient(-l / 2, 0, -l / 2 - b * 1.6, 0);
    gr.addColorStop(0, P.rgba(P.line, 0.07)); gr.addColorStop(1, P.rgba(P.line, 0));
    ctx.fillStyle = gr;
    ctx.fillRect(-l / 2 - b * 1.6, -b / 2, b * 1.6, b);
    ctx.fillStyle = P.rgba(P.deep, 0.9);
    ctx.strokeStyle = P.rgba(P.line, 0.5);
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.rect(-l / 2, -w / 2, l, w); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = P.rgba(P.steel, 0.7);
    ctx.beginPath();
    ctx.rect(l * 0.1, -w * 0.3, l * 0.26, w * 0.6);
    ctx.moveTo(-l * 0.05, -w / 2); ctx.lineTo(-l * 0.05, w / 2);
    ctx.moveTo(-l * 0.3, -w / 2); ctx.lineTo(-l * 0.3, w / 2);
    ctx.stroke();
    ctx.strokeStyle = P.rgba(P.line, 0.6);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-l / 2 - 3, -b / 2 + 2); ctx.lineTo(-l / 2 - 3, b / 2 - 2); ctx.stroke();
    ctx.restore();
  }

  /* ---------------------------------------------------------- リンクの線（サイズが変わったときだけ描く） */
  function drawRink() {
    rinkImg = document.createElement('canvas');
    rinkImg.width = Math.round(W * DPR); rinkImg.height = Math.round(H * DPR);
    var c = rinkImg.getContext('2d');
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    P.fill(c, W, H, 1);
    P.grid(c, W, H, { alpha: 0.6 });
    c.lineWidth = 1.5;
    c.strokeStyle = P.rgba(P.steel, 0.6);
    rr(c, rk.x0, rk.y0, rk.x1 - rk.x0, rk.y1 - rk.y0, rk.r); c.stroke();
    c.lineWidth = 1;
    c.strokeStyle = P.rgba(P.steel, 0.22);
    rr(c, rk.x0 - 5, rk.y0 - 5, rk.x1 - rk.x0 + 10, rk.y1 - rk.y0 + 10, rk.r + 5); c.stroke();
    var mn = Math.min(rk.hw, rk.hh), horiz = W >= H;
    c.strokeStyle = P.rgba(P.steel, 0.3);
    c.beginPath();
    if (horiz) { c.moveTo(rk.cx, rk.y0); c.lineTo(rk.cx, rk.y1); }
    else { c.moveTo(rk.x0, rk.cy); c.lineTo(rk.x1, rk.cy); }
    c.stroke();
    c.beginPath(); c.arc(rk.cx, rk.cy, mn * 0.3, 0, TAU); c.stroke();
    c.strokeStyle = P.rgba(P.steel, 0.18);
    for (var i = -1; i <= 1; i += 2) {
      var ex = horiz ? rk.cx + i * rk.hw * 0.62 : rk.cx, ey = horiz ? rk.cy : rk.cy + i * rk.hh * 0.62;
      c.beginPath(); c.arc(ex, ey, mn * 0.22, 0, TAU); c.stroke();
      c.beginPath();
      if (horiz) { c.moveTo(rk.cx + i * rk.hw * 0.36, rk.y0); c.lineTo(rk.cx + i * rk.hw * 0.36, rk.y1); }
      else { c.moveTo(rk.x0, rk.cy + i * rk.hh * 0.36); c.lineTo(rk.x1, rk.cy + i * rk.hh * 0.36); }
      c.stroke();
    }
  }
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  /* 真上から見たスケーター。広がったスカート、伸ばした腕、頭、後ろへなびくマフラー */
  function drawSkater(s, dt) {
    var a = clamp(s.fade, 0, 1), i;
    if (a <= 0) return;
    var hot = clamp(s.heat, 0, 1), col = P.mix(P.line, P.accent, hot), dark = P.mix(P.deep, P.steel, 0.35 + hot * 0.15);
    var spinning = (s.prog === 'spin' && !s.orbit) || (s === held && s.sr > 3 * S);
    s.spin += ((spinning ? 1 : 0) - s.spin) * (1 - Math.exp(-dt * 4));
    s.look += dt * (1 + s.spin * 9) * (s.k < 0 ? -1 : 1);
    var u = 13 * S, lean = clamp(s.k * 70 * S, -1, 1) * u * 0.4, sw = Math.sin(clock * 3 + s.base);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(s.x, s.y);
    /* 氷に落ちる影 */
    ctx.fillStyle = P.rgba(P.deep, 0.5);
    ctx.beginPath(); ctx.arc(u * 0.45, u * 0.6, u * 1.25, 0, TAU); ctx.fill();
    ctx.rotate(s.h + s.spin * s.look);
    ctx.translate(0, lean);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    /* 後ろへ上げた足 */
    ctx.strokeStyle = P.rgba(col, 0.95); ctx.lineWidth = u * 0.24;
    ctx.beginPath(); ctx.moveTo(-u * 0.6, 0); ctx.lineTo(-u * (1.75 - s.spin * 0.6), -lean * 0.8 + sw * u * 0.25); ctx.stroke();
    /* スカート: ひだのある円。回るほど広がる */
    var R = u * (1.02 + s.spin * 0.35), n = 9;
    ctx.fillStyle = P.rgba(dark, 1); ctx.strokeStyle = P.rgba(col, 0.95); ctx.lineWidth = Math.max(1.2, u * 0.11);
    ctx.beginPath();
    for (i = 0; i <= n * 4; i++) {
      var th = i / (n * 4) * TAU, rr0 = R * (1 + 0.09 * Math.cos(th * n)) * (1 + 0.16 * Math.max(0, -Math.cos(th)) * (1 - s.spin));
      if (i) ctx.lineTo(Math.cos(th) * rr0, Math.sin(th) * rr0); else ctx.moveTo(rr0, 0);
    }
    ctx.fill(); ctx.stroke();
    ctx.lineWidth = Math.max(0.8, u * 0.06); ctx.strokeStyle = P.rgba(col, 0.55);
    ctx.beginPath();
    for (i = 0; i < n; i++) { var t2 = i / n * TAU; ctx.moveTo(Math.cos(t2) * R * 0.45, Math.sin(t2) * R * 0.45); ctx.lineTo(Math.cos(t2) * R, Math.sin(t2) * R); }
    ctx.stroke();
    /* 腕: 滑るときは左右に広げ、回るときは胸の前に寄せる */
    var ar = u * (1.75 - s.spin * 0.75), fw = u * (0.25 + s.spin * 0.35);
    ctx.strokeStyle = P.rgba(col, 1); ctx.lineWidth = u * 0.26;
    ctx.beginPath(); ctx.moveTo(fw + sw * u * 0.12, -ar); ctx.quadraticCurveTo(u * 0.05, -u * 0.6, u * 0.1, 0); ctx.quadraticCurveTo(u * 0.05, u * 0.6, fw - sw * u * 0.12, ar); ctx.stroke();
    /* マフラー */
    ctx.strokeStyle = P.rgba(P.mix(P.steel, P.line, 0.45), 1); ctx.lineWidth = u * 0.2;
    ctx.beginPath(); ctx.moveTo(u * 0.05, 0); ctx.quadraticCurveTo(-u * 0.7, sw * u * 0.45, -u * 1.35, -sw * u * 0.35); ctx.stroke();
    /* 頭 */
    ctx.fillStyle = P.rgba(col, 1); ctx.strokeStyle = P.rgba(P.deep, 0.8); ctx.lineWidth = Math.max(1, u * 0.08);
    ctx.beginPath(); ctx.arc(u * 0.16, 0, u * 0.42, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  /* ---------------------------------------------------------- 全体 */
  function step(dt, warm) {
    clock += dt;
    updateZam(dt);
    mctx.lineWidth = 1;
    for (var i = sk.length - 1; i >= 0; i--) {
      var s = sk[i];
      updateSkater(s, dt, warm);
      if (s.dying && s.fade <= 0) { sk.splice(i, 1); }
    }
    /* 整氷車が来る前でも、古い跡はほんの少しずつ薄れる */
    fadeAcc += dt;
    if (fadeAcc > 0.5) {
      fadeAcc = 0;
      mctx.save();
      mctx.setTransform(1, 0, 0, 1, 0, 0);
      mctx.globalCompositeOperation = 'destination-out';
      mctx.fillStyle = P.rgba(P.bg, 0.012);
      mctx.fillRect(0, 0, marks.width, marks.height);
      mctx.restore();
    }
  }

  function layout(w, h, dpr) {
    W = w; H = h; DPR = dpr || 1;
    S = clamp(Math.min(W, H) / 700, 0.68, 2.4);
    var m = Math.max(8, Math.min(W, H) * 0.02);
    rk.x0 = m; rk.y0 = m; rk.x1 = W - m; rk.y1 = H - m;
    rk.cx = W / 2; rk.cy = H / 2; rk.hw = (rk.x1 - rk.x0) / 2; rk.hh = (rk.y1 - rk.y0) / 2;
    rk.r = Math.min(rk.hw, rk.hh) * 0.3;
    marks = document.createElement('canvas');
    marks.width = Math.round(W * DPR); marks.height = Math.round(H * DPR);
    mctx = marks.getContext('2d');
    mctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    mctx.lineCap = 'butt';
    /* 跡はリンクの外へはみ出さない */
    rr(mctx, rk.x0 + 1, rk.y0 + 1, rk.x1 - rk.x0 - 2, rk.y1 - rk.y0 - 2, rk.r); mctx.clip();
    drawRink();
    zamSetup();
    sk = []; held = null; down = false;
    syncCount(true);
    /* 開いた瞬間から氷に跡が残っているように、先にしばらく滑らせておく */
    for (var t = 0; t < 60; t += 1 / 30) step(1 / 30, true);
  }

  ctx = P.fit(canvas, layout);

  /* ---------------------------------------------------------- 操作 */
  function nearest(x, y, r) {
    var best = null, bd = r;
    for (var i = 0; i < sk.length; i++) {
      var s = sk[i];
      if (s.dying) continue;
      var d = Math.hypot(s.x - x, s.y - y);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }
  var pid = null;   /* 操作を始めた指。ほかの指の押す・動かす・離すは無視する */
  canvas.addEventListener('pointerdown', function (e) {
    if (pid !== null) return;
    pid = e.pointerId;
    down = true; fx = ax = e.clientX; fy = ay = e.clientY;
    var s = nearest(fx, fy, 60 * S);
    if (!s) {
      s = makeSkater(fx, fy, Math.random() * TAU, true);
      s.fade = 1;
      sk.push(s);
      syncCount(false);
    } else { ax = s.x; ay = s.y; }
    held = s; s.orbit = false; s.wd = 20 * S; s.sr = 24 * S; s.heat = 1; s.lx = NaN; spinPh = Math.atan2(s.y - fy, s.x - fx);
    var R = 330 * S;
    for (var i = 0; i < sk.length; i++) {
      var o = sk[i];
      if (o === held || o.dying) continue;
      var dx = o.x - fx, dy = o.y - fy, d = Math.hypot(dx, dy);
      if (d > R) continue;
      o.orbit = true; o.orbitT = 2.5; o.heat = 1;
      o.orR = clamp(d, 90 * S, 190 * S);
      o.osg = (Math.cos(o.h) * -dy + Math.sin(o.h) * dx) >= 0 ? 1 : -1;
    }
    SFX.play('spawn');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== pid) return;
    if (!down) return;
    var nx = e.clientX, ny = e.clientY;
    if (Math.hypot(nx - fx, ny - fy) > 4) SFX.play('move', 130);
    fx = nx; fy = ny;
  });
  function up(e) {
    if (e.pointerId !== pid) return;
    pid = null;
    if (!down) return;
    down = false;
    if (held) {
      var s = held;
      held = null;
      s.v = clamp(s.v, 50 * S, 180 * S);
      s.k = 0;
      pickProg(s, true, 0);
      SFX.play('ripple');
    }
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  var kSpeed = document.getElementById('k-speed'), kCrowd = document.getElementById('k-crowd');
  function readSpeed() { spd = 0.35 + kSpeed.value / 100 * 1.45; }
  kSpeed.addEventListener('input', readSpeed);
  kCrowd.addEventListener('input', function () { crowd = this.value / 100; syncCount(false); });
  /* 共有リンクから開いたとき、復元された値を拾う */
  readSpeed();
  if (Math.abs(kCrowd.value / 100 - crowd) > 1e-6) { crowd = kCrowd.value / 100; syncCount(false); }

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));
    lastT = now;
    var sdt = dt * spd;
    if (held) { var hs = held; step(sdt, false); if (spd < 1 && held === hs) updateSkater(hs, dt - sdt, false); }
    else step(sdt, false);
    ctx.drawImage(rinkImg, 0, 0, W, H);
    ctx.drawImage(marks, 0, 0, W, H);
    drawZam();
    for (var i = 0; i < sk.length; i++) drawSkater(sk[i], dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
