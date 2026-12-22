<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('rings');

$pageName = 'rings';
$pageTitle = 'RINGS - PULSE';
$pageDesc = '惑星のまわりを何万もの小さな粒が回って斜めから見た何本もの環になり、環の中を回る小さな月のそばでは環の線がよけて曲がる。押すとそこに水色の月が置かれてまわりの環が円くよけ、なぞると月が指についてきて環に溝が引かれ、離すと溝が波打ちながら閉じていく。';
$pageCanonical = 'https://pulse.subara3.com/rings.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-speed">SPEED</label><input type="range" id="k-speed" min="0" max="100" value="40"></div>
  <div class="ctl-row"><label for="k-tilt">TILT</label><input type="range" id="k-tilt" min="0" max="100" value="50"></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, DPR = 1, ctx;

  /* 環の平面の単位: 惑星の半径 = 1。粒は何本もの細い輪（リングレット）に並んで回る。
     内側ほど速く回る。月に押されると輪の半径がずれ、ずれは輪ごとに揺れながら戻る */
  var GM = 0.4, R_IN = 1.34, R_OUT = 4.4;
  var NR = 150, NP = 220, N = NR * NP;
  var ringA = new Float32Array(NR), ringW = new Float32Array(NR), ringOm = new Float32Array(NR);
  var th = new Float32Array(N), dl = new Float32Array(N), du = new Float32Array(N);
  var lit = new Float32Array(N), clump = new Uint8Array(N);

  /* 半径ごとの濃さ。内側は薄く、真ん中が濃く、すき間をはさんで外の帯と細い輪 */
  function profile(r) {
    var d;
    if (r < 1.95) d = 0.25 + (r - R_IN) * 0.5;
    else if (r < 2.78) d = 0.95;
    else if (r < 2.98) d = 0.08;
    else if (r < 3.74) d = 0.75;
    else if (r < 3.9) d = 0.06;
    else if (r < 3.99) d = 0.9;
    else d = 0.16;
    var fine = 0.7 + 0.3 * Math.sin(r * 41) * Math.sin(r * 11.3 + 1);
    return Math.max(0.04, d * fine);
  }
  for (var r0 = 0; r0 < NR; r0++) {
    var a0 = R_IN + (r0 + 0.5) / NR * (R_OUT - R_IN);
    ringA[r0] = a0; ringW[r0] = profile(a0); ringOm[r0] = Math.sqrt(GM / (a0 * a0 * a0));
    var ph = Math.random() * 6.283, cl = 3 + Math.floor(Math.random() * 4);
    for (var j0 = 0; j0 < NP; j0++) {
      var i0 = r0 * NP + j0, t0 = j0 / NP * Math.PI * 2;
      th[i0] = t0;
      /* 輪の上の粒の濃淡。いくつかの塊になって回るので、回っているのが見える */
      clump[i0] = Math.sin(t0 * cl + ph) + Math.sin(t0 * 2 * cl + ph * 1.7) * 0.6 > 0.7 ? 2 : (Math.random() < 0.5 ? 1 : 0);
    }
  }

  /* 月: 環の中を回る小さな重り。訪問者が置く月は水色で、まわりの輪をはっきり押しのける */
  function moon(r, ang, mu, reach, user) {
    return { r: r, a: ang, x: 0, y: 0, mu: mu, reach: reach, w: user ? 0 : 1, user: user,
      held: false, age: 0, tx: 0, ty: 0, ecc: 0, pre: 0, rr: r };
  }
  var moons = [moon(3.38, 0.4, 1.6e-4, 0.07, false), moon(2.36, 2.6, 1e-4, 0.05, false), moon(2.88, 4.4, 1.3e-4, 0.06, false)];
  moons[1].ecc = 0.012; moons[2].ecc = 0.008;

  var stars = [];
  var speed = 1, tiltK = 1;

  /* 見え方: 横長の画面に合わせて組み、縦長では全体を 90 度回して描く */
  var portrait = false, VW = 0, VH = 0, cx = 0, cy = 0, S = 1, k = 0.6;
  function layout() {
    portrait = H > W * 1.05;
    VW = portrait ? H : W; VH = portrait ? W : H;
    cx = VW / 2; cy = VH / 2;
    k = Math.max(0.3, Math.min(0.92, VH / VW * 1.1 * tiltK));
    S = Math.sqrt(cx * cx + (cy / k) * (cy / k)) / R_OUT;
  }
  function build() {
    layout();
    stars = [];
    var n = Math.round(VW * VH / 5000);
    for (var i = 0; i < n; i++) stars.push({ x: Math.random() * VW, y: Math.random() * VH, a: 0.08 + Math.random() * 0.22 });
  }
  function toPlane(sx, sy) {
    var vx = portrait ? sy : sx, vy = portrait ? W - sx : sy;
    var x = (vx - cx) / S, y = (vy - cy) / (S * k), r = Math.hypot(x, y);
    if (r < 1.3) { var f = 1.3 / Math.max(r, 1e-3); x *= f; y *= f; }
    return { x: x, y: y };
  }

  /* ---------------------------------------------------------- 動かす */
  function stepMoons(dt) {
    for (var m = 0; m < moons.length; m++) {
      var o = moons[m];
      if (o.held) {
        o.x += (o.tx - o.x) * Math.min(1, dt * 16); o.y += (o.ty - o.y) * Math.min(1, dt * 16);
        o.r = o.rr = Math.hypot(o.x, o.y); o.a = Math.atan2(o.y, o.x);
        continue;
      }
      o.a += Math.sqrt(GM / (o.r * o.r * o.r)) * dt;
      o.pre += dt * 0.05;
      o.rr = o.r * (1 + o.ecc * Math.cos(o.a - o.pre));
      o.x = o.rr * Math.cos(o.a); o.y = o.rr * Math.sin(o.a);
    }
  }
  /* 何十万回も回る計算なので、外側の変数は引数で受け取ってから使う（毎回読みに行くより数倍速い） */
  function step(dt) { return stepIn(dt, th, dl, du, lit, ringA, ringOm, moons, NP); }
  function stepIn(dt, th, dl, du, lit, ringA, ringOm, moons, NP) {
    var M = moons.length, m;
    for (m = 0; m < M; m++) moons[m].cut = Math.asin(Math.min(1, (moons[m].reach + 0.2) / moons[m].rr)) + 0.002;
    for (var r = 0; r < NR; r++) {
      var A = ringA[r], om = ringOm[r], k2 = om * om, c = 0.06, dth = om * dt;
      var near = false;
      for (m = 0; m < M; m++) if (moons[m].w > 0 && Math.abs(moons[m].rr - A) < moons[m].reach + 0.2) near = true;
      for (var j = 0, i = r * NP; j < NP; j++, i++) {
        var t = th[i] + dth;
        if (t > 6.2832) t -= 6.2832;
        th[i] = t;
        var acc = -k2 * dl[i] - c * du[i];
        if (near) {
          var cs = 2, sn = 0, x = 0, y = 0;
          for (m = 0; m < M; m++) {
            var o = moons[m];
            if (o.w <= 0) continue;
            /* 月から見て角度が離れた粒は、距離を測るまでもなく届かない */
            var da = t - o.a;
            da -= Math.round(da / 6.2832) * 6.2832;
            if (da > o.cut || da < -o.cut) continue;
            if (cs === 2) { var R = A + dl[i]; cs = Math.cos(t); sn = Math.sin(t); x = R * cs; y = R * sn; }
            var dx = o.x - x, dy = o.y - y, d2 = dx * dx + dy * dy, lim = o.reach + 0.2;
            if (d2 > lim * lim) continue;
            var radial = dx * cs + dy * sn;            /* 月へ向かう向きの、半径方向の成分 */
            var g = GM * o.mu * o.w / ((d2 + 0.0144) * Math.sqrt(d2 + 0.0144));
            acc += g * radial;
            /* 月のまわりの円には粒が入れない。輪は円の縁に沿ってよけ、月が去ると揺れながら戻る */
            var sA = A * da, q = A - o.rr, rc = o.reach * Math.min(1, o.w * 1.5);
            if (sA < rc && sA > -rc && q < rc && q > -rc) {
              var hh = Math.sqrt(rc * rc - sA * sA);
              if (q < hh && q > -hh) {
                var tgt = q >= 0 ? hh - q : -hh - q;
                dl[i] += (tgt - dl[i]) * Math.min(1, dt * 22); du[i] = 0;
                if (o.user) lit[i] = 1;
              }
            } else if (o.user && d2 < rc * rc * 2.2 && lit[i] < 0.5) lit[i] = 0.5;
          }
        }
        var u = du[i] + acc * dt, d = dl[i] + u * dt;
        if (d > 0.45) { d = 0.45; u = 0; } else if (d < -0.45) { d = -0.45; u = 0; }
        du[i] = u; dl[i] = d;
      }
    }
  }
  function settle(dt) {
    var f = Math.exp(-dt * 0.4);
    for (var i = 0; i < N; i++) if (lit[i] > 0) lit[i] = lit[i] * f < 0.02 ? 0 : lit[i] * f;
    for (var m = moons.length - 1; m >= 0; m--) {
      var o = moons[m];
      if (!o.user) continue;
      if (o.held) { o.w = Math.min(1, o.w + dt * 6); continue; }
      o.age += dt;
      if (o.age < 24) o.w = Math.min(1, o.w + dt * 4);
      else o.w -= dt / 6;
      if (o.w <= 0) moons.splice(m, 1);
    }
  }

  /* ---------------------------------------------------------- 描く */
  var SUN = [-0.62, -0.78];   /* 環の平面での日の向き（奥・左から） */
  var XS = new Float32Array(N), YS = new Float32Array(N), SH = new Uint8Array(N);
  /* 何十万回も回る計算なので、外側の変数は引数で受け取ってから使う（毎回読みに行くより数倍速い） */
  function project() { return projectIn(th, dl, ringA, XS, YS, SH, cx, cy, S, k, NP); }
  function projectIn(th, dl, ringA, XS, YS, SH, cx, cy, S, k, NP) {
    for (var r = 0; r < NR; r++) {
      var A = ringA[r];
      for (var j = 0, i = r * NP; j < NP; j++, i++) {
        var R = A + dl[i], x = R * Math.cos(th[i]), y = R * Math.sin(th[i]);
        XS[i] = cx + x * S; YS[i] = cy + y * S * k;
        var along = x * SUN[0] + y * SUN[1], across = Math.abs(x * SUN[1] - y * SUN[0]);
        SH[i] = along < 0 && across < 1 ? 1 : 0;   /* 惑星の影 */
      }
    }
  }
  function lines(back) {
    ctx.lineWidth = 1;
    for (var r = 0; r < NR; r++) {
      var w = ringW[r];
      ctx.strokeStyle = P.rgba(P.ramp(0.45 + w * 0.5), 0.1 + w * 0.3);
      ctx.beginPath();
      var i0 = r * NP;
      /* 粒は角度の順に並んだまま回るので、配列の順につなげば輪になる */
      var start = 0, best = 99, was = false;
      for (var j = 0; j < NP; j++) if (th[i0 + j] < best) { best = th[i0 + j]; start = j; }
      for (var n = 0; n <= NP; n++) {
        var i = i0 + (start + n) % NP;
        /* 切り取られて見えない側は線を引かない */
        var y = YS[i], off = back ? y > cy + 3 : y < cy - 3;
        if (n === 0 || (off && was)) ctx.moveTo(XS[i], y); else ctx.lineTo(XS[i], y);
        was = off;
      }
      ctx.stroke();
    }
  }
  /* 何十万回も回る計算なので、外側の変数は引数で受け取ってから使う（毎回読みに行くより数倍速い） */
  function dots(back) { return dotsIn(back, XS, YS, SH, lit, clump, ringW, cy, NP); }
  function dotsIn(back, XS, YS, SH, lit, clump, ringW, cy, NP) {
    var lv = [[P.line, 0.85, 1.9], [P.line, 0.45, 1.3], [P.steel, 0.35, 1.3], [P.accent, 0.9, 2.2]];
    for (var p = 0; p < lv.length; p++) {
      ctx.fillStyle = P.rgba(lv[p][0], lv[p][1]);
      var s = lv[p][2], h = s / 2;
      ctx.beginPath();
      for (var r = 0; r < NR; r++) {
        if (ringW[r] < 0.12 && p < 3) continue;
        for (var j = 0, i = r * NP; j < NP; j++, i++) {
          if (back ? YS[i] > cy + 3 : YS[i] < cy - 3) continue;
          var cls = lit[i] > 0.15 ? 3 : SH[i] ? 2 : clump[i] === 2 ? 0 : clump[i] === 1 ? 1 : -1;
          if (cls === p) ctx.rect(XS[i] - h, YS[i] - h, s, s);
        }
      }
      ctx.fill();
    }
  }
  var spin = 0;
  function planet() {
    var R = S, e = Math.sqrt(1 - k * k);
    var g = ctx.createRadialGradient(cx - R * 0.45, cy - R * 0.5, R * 0.05, cx, cy, R);
    g.addColorStop(0, P.rgba(P.mix(P.steel, P.bg, 0.25)));
    g.addColorStop(0.55, P.rgba(P.mix(P.steel, P.bg, 0.72)));
    g.addColorStop(1, P.rgba(P.deep));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
    ctx.lineWidth = 1;
    /* 緯線の帯 */
    for (var la = -5; la <= 5; la++) {
      var phi = la * 0.24, rr = R * Math.cos(phi), oy = -R * Math.sin(phi) * e;
      ctx.strokeStyle = P.rgba(P.line, la % 2 === 0 ? 0.13 : 0.06);
      ctx.beginPath(); ctx.ellipse(cx, cy + oy, rr, rr * k, 0, 0, Math.PI); ctx.stroke();
    }
    /* 自転に合わせて流れる経線 */
    ctx.strokeStyle = P.rgba(P.steel, 0.28);
    for (var lo = 0; lo < 12; lo++) {
      var lam = lo / 12 * Math.PI * 2 + spin;
      if (Math.cos(lam) < 0) continue;
      ctx.beginPath();
      for (var t = -12; t <= 12; t++) {
        var pp = t / 12 * Math.PI / 2, X = Math.cos(pp) * Math.sin(lam), Z = Math.cos(pp) * Math.cos(lam), Y = Math.sin(pp);
        var sx = cx + X * R, sy = cy - Y * R * e + Z * R * k;
        if (t === -12) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }
    /* 夜の側を暗くする */
    var sh = ctx.createLinearGradient(cx - R * 0.6, cy - R * 0.7, cx + R * 0.8, cy + R * 0.9);
    sh.addColorStop(0, P.rgba(P.deep, 0));
    sh.addColorStop(1, P.rgba(P.deep, 0.75));
    ctx.fillStyle = sh; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    ctx.restore();
    ctx.strokeStyle = P.rgba(P.line, 0.35);
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
  }
  function drawMoons(back) {
    for (var m = 0; m < moons.length; m++) {
      var o = moons[m];
      if ((o.y < 0) !== back) continue;
      var sx = cx + o.x * S, sy = cy + o.y * S * k;
      if (o.user) {
        var a = Math.max(0, Math.min(1, o.w));
        ctx.fillStyle = P.rgba(P.accent, 0.95 * a);
        ctx.beginPath(); ctx.arc(sx, sy, 4.5, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = P.rgba(P.line, 0.95);
        ctx.beginPath(); ctx.arc(sx, sy, 2.8, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  function half(back) {
    ctx.save();
    ctx.beginPath();
    if (back) ctx.rect(-10, -10, VW + 20, cy + 10); else ctx.rect(-10, cy, VW + 20, VH - cy + 10);
    ctx.clip();
    lines(back); dots(back); drawMoons(back);
    ctx.restore();
  }
  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    P.fill(ctx, W, H, 1);
    P.grid(ctx, W, H, { alpha: 0.5 });
    if (portrait) { ctx.translate(W, 0); ctx.rotate(Math.PI / 2); }
    for (var s = 0; s < stars.length; s++) { ctx.fillStyle = P.rgba(P.steel, stars[s].a); ctx.fillRect(stars[s].x, stars[s].y, 1.2, 1.2); }
    project();
    half(true);
    planet();
    half(false);
  }

  /* 状態をすべて宣言してから呼ぶ。P.fit はその場で一度コールバックを走らせる */
  ctx = P.fit(canvas, function (w, h, dpr) { W = w; H = h; DPR = dpr || 1; build(); });

  /* ---------------------------------------------------------- 操作 */
  var held = false, activeId = null, mine = null;
  canvas.addEventListener('pointerdown', function (e) {
    if (held) return;
    held = true; activeId = e.pointerId;
    var p = toPlane(e.clientX, e.clientY);
    var users = moons.filter(function (o) { return o.user; });
    if (users.length >= 3) users[0].age = Math.max(users[0].age, 24);
    mine = moon(Math.hypot(p.x, p.y), Math.atan2(p.y, p.x), 8e-4, 0.32, true);
    mine.held = true; mine.x = mine.tx = p.x; mine.y = mine.ty = p.y; mine.w = 0.7;
    moons.push(mine);
    SFX.play('spawn');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!held || e.pointerId !== activeId || !mine) return;
    var p = toPlane(e.clientX, e.clientY);
    if (Math.hypot(p.x - mine.tx, p.y - mine.ty) > 0.02) SFX.play('move', 140);
    mine.tx = p.x; mine.ty = p.y;
  });
  function up(e) {
    if (e.pointerId !== activeId) return;
    held = false; activeId = null;
    if (mine) {
      /* 離した月は、その半径の円軌道に乗って回り続け、しばらく溝を掘ってから消える */
      mine.held = false; mine.age = 0;
      SFX.play('ripple');
    }
    mine = null;
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  function readSpeed() { speed = 0.25 + document.getElementById('k-speed').value / 100 * 1.9; }
  function readTilt() { tiltK = 0.55 + document.getElementById('k-tilt').value / 100 * 0.9; layout(); }
  document.getElementById('k-speed').addEventListener('input', readSpeed);
  document.getElementById('k-tilt').addEventListener('input', readTilt);
  /* 共有リンクから開いたとき、復元された値を拾う */
  readSpeed(); readTilt();

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now(), tickAcc = 0;
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));
    lastT = now;
    var h = dt * speed / 2;
    stepMoons(h); step(h); stepMoons(h); step(h);
    settle(dt * speed);
    spin += dt * speed * 0.12;
    tickAcc += dt;
    if (tickAcc > 7) { tickAcc = 0; SFX.play('tick'); }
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
