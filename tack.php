<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('tack');

$pageName = 'tack';
$pageTitle = 'TACK - PULSE';
$pageDesc = '風の吹く海を小さな帆船が何隻も走り、風上にある目印へは向きを左右に切り替えながらジグザグに進んで、通った跡にV字の航跡が重なる。押すとそこに水色のブイが浮かんで近くの船が向かい、なぞるとブイが指についてきて、船が向きを切り替えながら追いかける。';
$pageCanonical = 'https://pulse.subara3.com/tack.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-wind">WIND</label><input type="range" id="k-wind" min="0" max="100" value="50"></div>
  <div class="ctl-row"><label for="k-boats">BOATS</label><input type="range" id="k-boats" min="0" max="100" value="50"></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;

  var TAU = Math.PI * 2;
  var NOGO = 0.80;          /* 風上からこの角度より内側へは帆走できない（約 46 度） */
  var TRAIL_T = 13;         /* 航跡が消えるまでの秒数 */
  var S = 1;                /* 画面の大きさに合わせた倍率 */
  var wind = 0.5, boatK = 0.5;
  var windBase = Math.random() * TAU, windA = 0, clock = Math.random() * 100;
  var marks = [], boats = [], crests = [], pings = [];
  var touch = { x: 0, y: 0, on: false, life: 0 };
  var markTimer = 0;

  function angDiff(a, b) { var d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
  function up() { return windA + Math.PI; }   /* 風上の向き */

  /* 目印: 画面に散らす。どれも端から少し離す */
  function placeMark(m) {
    var mx = Math.max(50, W * 0.12), my = Math.max(50, H * 0.12);
    for (var tries = 0; tries < 30; tries++) {
      var x = mx + Math.random() * (W - 2 * mx), y = my + Math.random() * (H - 2 * my), ok = true;
      for (var i = 0; i < marks.length; i++) {
        if (marks[i] !== m && Math.hypot(marks[i].x - x, marks[i].y - y) < Math.min(W, H) * 0.3) { ok = false; break; }
      }
      if (ok || tries === 29) { m.x = x; m.y = y; return; }
    }
  }

  function makeBoat(x, y) {
    var b = {
      x: x, y: y, h: Math.random() * TAU, v: 0,
      tgt: (Math.random() * marks.length) | 0, chase: 0,
      side: Math.random() < 0.5 ? -1 : 1, tackT: 0,
      slack: 0.18 + Math.random() * 0.35,     /* どこまで行き過ぎてから向きを切り替えるか。船ごとに違う */
      trail: [], acc: 0
    };
    return b;
  }

  function boatCount() {
    var area = Math.max(0.7, Math.min(1.4, W * H / (1280 * 720)));
    return Math.max(3, Math.round((4 + boatK * 20) * area));
  }

  function syncBoats() {
    var n = boatCount();
    while (boats.length < n) boats.push(makeBoat(Math.random() * W, Math.random() * H));
    if (boats.length > n) boats.length = n;
  }

  function alloc() {
    S = Math.max(0.7, Math.min(1.4, Math.min(W, H) / 700));
    marks = [];
    var k = W * H > 500000 ? 5 : 4;
    for (var i = 0; i < k; i++) { var m = { x: 0, y: 0, fade: 1 }; marks.push(m); placeMark(m); }
    boats = [];
    syncBoats();
    crests = [];
    var nc = Math.round(W * H / 3400);
    for (var c = 0; c < nc; c++) {
      crests.push({ x: Math.random() * W, y: Math.random() * H, ph: Math.random() * TAU,
        sp: 0.25 + Math.random() * 0.5, len: (7 + Math.random() * 11) * S, ox: 0, oy: 0, g: 0 });
    }
    /* 開いた瞬間から航跡が見えるように、先に十数秒走らせておく */
    for (var s = 0; s < 260; s++) simulate(0.05, true);
  }

  /* ---------------------------------------------------------- 船の動き */
  function speedFor(rel) {
    var a = Math.abs(rel);
    if (a < NOGO - 0.12) return 0.12;                       /* 風に向かってしまうと帆がばたついて止まる */
    if (a < NOGO) return 0.12 + (a - (NOGO - 0.12)) / 0.12 * 0.6;
    return 0.72 + 0.28 * Math.sin((a - NOGO) / (Math.PI - NOGO) * Math.PI * 0.8);
  }

  function steer(b, dt, quiet) {
    var tx, ty;
    if (b.chase > 0 && touch.life > 0) { tx = touch.x; ty = touch.y; }
    else { b.chase = 0; var m = marks[b.tgt]; tx = m.x; ty = m.y; }
    var dx = tx - b.x, dy = ty - b.y, dist = Math.hypot(dx, dy);
    var brg = Math.atan2(dy, dx), U = up();
    var relB = angDiff(brg, U), want;

    if (Math.abs(relB) < NOGO) {
      /* 目印が風上にある: 斜めに走り、行き過ぎたら反対の斜めへ切り替える */
      if (b.tackT > 2.2 && (relB * b.side < 0) && Math.abs(relB) > b.slack * (dist > 150 * S ? 1 : 0.35)) {
        b.side = -b.side; b.tackT = 0;
        if (!quiet) SFX.play('tick', 2200);
      }
      /* 画面の外へ出そうなら早めに切り替える */
      var hx = Math.cos(U + b.side * NOGO), hy = Math.sin(U + b.side * NOGO), mg = 40 * S;
      if (b.tackT > 1 && ((b.x < mg && hx < 0) || (b.x > W - mg && hx > 0) || (b.y < mg && hy < 0) || (b.y > H - mg && hy > 0))) {
        b.side = -b.side; b.tackT = 0;
      }
      want = U + b.side * (NOGO + 0.04);
    } else {
      want = brg;
      b.side = relB > 0 ? 1 : -1;
    }

    /* となりの船とぶつからないように少しよける */
    for (var i = 0; i < boats.length; i++) {
      var o = boats[i];
      if (o === b) continue;
      var ex = b.x - o.x, ey = b.y - o.y, d2 = ex * ex + ey * ey, r = 22 * S;
      if (d2 < r * r && d2 > 0.01) {
        var d = Math.sqrt(d2), f = (1 - d / r) * 18 * S * dt;
        b.x += ex / d * f; b.y += ey / d * f;
      }
    }

    var dh = angDiff(want, b.h), rate = (b.chase ? 2.4 : 1.6) * dt;
    b.h += Math.max(-rate, Math.min(rate, dh));
    var rel = angDiff(b.h, U);
    var vt = speedFor(rel) * (22 + 46 * wind) * S * (b.chase ? 1.25 : 1);
    b.v += (vt - b.v) * Math.min(1, dt * 1.4);
    b.x += Math.cos(b.h) * b.v * dt;
    b.y += Math.sin(b.h) * b.v * dt;
    /* 風に押されて少し流される */
    b.x += Math.cos(windA) * 3 * S * wind * dt;
    b.y += Math.sin(windA) * 3 * S * wind * dt;
    b.x = Math.max(4, Math.min(W - 4, b.x)); b.y = Math.max(4, Math.min(H - 4, b.y));
    b.tackT += dt;

    if (dist < 16 * S) {
      if (b.chase) { b.chase = 0; }
      var nt = b.tgt;
      while (nt === b.tgt && marks.length > 1) nt = (Math.random() * marks.length) | 0;
      b.tgt = nt;
      if (!quiet) SFX.play('ripple', 2600);
    }

    b.acc += dt;
    if (b.acc > 0.1) {
      b.acc = 0;
      b.trail.push({ x: b.x, y: b.y, h: b.h, v: b.v, t: 0, c: b.chase ? 1 : 0 });
    }
    for (var k = 0; k < b.trail.length; k++) b.trail[k].t += dt;
    while (b.trail.length && b.trail[0].t > TRAIL_T) b.trail.shift();
  }

  function simulate(dt, quiet) {
    clock += dt;
    windA = windBase + 0.45 * Math.sin(clock * 0.021) + 0.18 * Math.sin(clock * 0.067 + 1.3);
    for (var i = 0; i < boats.length; i++) steer(boats[i], dt, quiet);
  }

  /* ---------------------------------------------------------- 描く */
  function drawCrests(dt) {
    var wx = Math.cos(windA), wy = Math.sin(windA), px = -wy, py = wx;
    var drift = (6 + 26 * wind) * S;
    ctx.lineWidth = 1;
    ctx.strokeStyle = P.rgba(P.steel, 0.26);
    ctx.beginPath();
    var lit = [];
    for (var i = 0; i < crests.length; i++) {
      var c = crests[i];
      c.ph += dt * c.sp;
      c.x += wx * drift * c.sp * dt; c.y += wy * drift * c.sp * dt;
      if (c.x < -20) c.x += W + 40; else if (c.x > W + 20) c.x -= W + 40;
      if (c.y < -20) c.y += H + 40; else if (c.y > H + 20) c.y -= H + 40;
      c.ox *= Math.max(0, 1 - dt * 0.9); c.oy *= Math.max(0, 1 - dt * 0.9);
      c.g = Math.max(0, c.g - dt * 0.6);
      var a = Math.sin(c.ph); a = a * a;
      if (a < 0.08 && c.g < 0.05) continue;
      var x = c.x + c.ox, y = c.y + c.oy, L = c.len * (0.5 + a * 0.5);
      if (c.g > 0.05) { lit.push(c); continue; }
      /* 波頭は風と直角に、少し弓なりに */
      ctx.moveTo(x - px * L, y - py * L);
      ctx.quadraticCurveTo(x + wx * L * 0.7, y + wy * L * 0.7, x + px * L, y + py * L);
    }
    ctx.stroke();
    for (var j = 0; j < lit.length; j++) {
      var q = lit[j], X = q.x + q.ox, Y = q.y + q.oy, LL = q.len * 1.2;
      ctx.strokeStyle = P.rgba(P.mix(P.steel, P.accent, q.g), 0.3 + q.g * 0.55);
      ctx.beginPath();
      ctx.moveTo(X - px * LL, Y - py * LL);
      ctx.quadraticCurveTo(X + wx * LL * 0.7, Y + wy * LL * 0.7, X + px * LL, Y + py * LL);
      ctx.stroke();
    }
  }

  function drawWake(b) {
    var tr = b.trail, n = tr.length;
    if (n < 2) return;
    var CH = 8;
    for (var part = 0; part < CH; part++) {
      var i0 = Math.floor(part * (n - 1) / CH), i1 = Math.floor((part + 1) * (n - 1) / CH);
      if (i1 <= i0) continue;
      var age = tr[i0].t, fa = Math.max(0, 1 - age / TRAIL_T), col = tr[i1].c ? P.mix(P.line, P.accent, 0.8) : P.line;
      /* 船の通った線 */
      ctx.strokeStyle = P.rgba(col, 0.45 * fa);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tr[i0].x, tr[i0].y);
      for (var k = i0 + 1; k <= i1; k++) ctx.lineTo(tr[k].x, tr[k].y);
      if (part === CH - 1) ctx.lineTo(b.x, b.y);
      ctx.stroke();
      /* 両側に開いていく波（V 字の航跡） */
      if (age < 7) {
        var fa2 = Math.max(0, 1 - age / 7);
        ctx.strokeStyle = P.rgba(col, 0.3 * fa2);
        for (var s = -1; s <= 1; s += 2) {
          ctx.beginPath();
          for (var m = i0; m <= i1; m++) {
            var p = tr[m], off = Math.min(34 * S, p.t * p.v * 0.36) + 2 * S;
            var ox = -Math.sin(p.h) * off * s, oy = Math.cos(p.h) * off * s;
            if (m === i0) ctx.moveTo(p.x + ox, p.y + oy); else ctx.lineTo(p.x + ox, p.y + oy);
          }
          ctx.stroke();
        }
      }
    }
  }

  function drawBoat(b) {
    var L = 21 * S, B = 6.2 * S;
    var col = b.chase ? P.accent : P.line;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.h);
    ctx.fillStyle = P.rgba(P.deep, 0.9);
    ctx.strokeStyle = P.rgba(col, 0.95);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(L * 0.55, 0);
    ctx.quadraticCurveTo(L * 0.1, -B, -L * 0.45, -B * 0.75);
    ctx.lineTo(-L * 0.45, B * 0.75);
    ctx.quadraticCurveTo(L * 0.1, B, L * 0.55, 0);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    /* 帆は風下側へ開く。風上へ向かうほど船の中心線に寄せる */
    var rel = angDiff(b.h, up());
    var lee = rel > 0 ? -1 : 1;
    var open = 0.12 + Math.max(0, Math.abs(rel) - NOGO) / (Math.PI - NOGO) * 1.15;
    if (Math.abs(rel) < NOGO - 0.1) open = 0.05 * Math.sin(clock * 9 + b.slack * 20);   /* 向きを替える途中は帆がばたつく */
    var mx = L * 0.18, bl = L * 0.62, ang = Math.PI + lee * open;
    var ex = mx + Math.cos(ang) * bl, ey = Math.sin(ang) * bl;
    var bulge = Math.min(1, Math.abs(rel) / 1.2) * 3 * S * lee;
    ctx.strokeStyle = P.rgba(col, 1);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(mx, 0);
    ctx.quadraticCurveTo((mx + ex) / 2 - Math.sin(ang) * bulge, ey / 2 + Math.cos(ang) * bulge, ex, ey);
    ctx.stroke();
    ctx.fillStyle = P.rgba(col, 1);
    ctx.beginPath(); ctx.arc(mx, 0, 1.4, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawMarks() {
    ctx.lineWidth = 1;
    for (var i = 0; i < marks.length; i++) {
      var m = marks[i], f = m.fade;
      ctx.strokeStyle = P.rgba(P.line, 0.75 * f);
      ctx.beginPath(); ctx.arc(m.x, m.y, 4.5 * S, 0, TAU); ctx.stroke();
      ctx.fillStyle = P.rgba(P.line, 0.6 * f);
      ctx.beginPath(); ctx.arc(m.x, m.y, 1.6 * S, 0, TAU); ctx.fill();
      var r = (clock * 6 + i * 7) % 26;
      ctx.strokeStyle = P.rgba(P.steel, 0.35 * (1 - r / 26) * f);
      ctx.beginPath(); ctx.arc(m.x, m.y, 6 * S + r * S, 0, TAU); ctx.stroke();
    }
  }

  function drawTouch(dt) {
    if (touch.on) touch.life = 1;
    else touch.life = Math.max(0, touch.life - dt / 7);
    if (touch.life > 0) {
      var a = Math.min(1, touch.life * 2);
      ctx.strokeStyle = P.rgba(P.accent, 0.9 * a);
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(touch.x, touch.y, 6 * S, 0, TAU); ctx.stroke();
      ctx.fillStyle = P.rgba(P.accent, 0.9 * a);
      ctx.beginPath(); ctx.arc(touch.x, touch.y, 2 * S, 0, TAU); ctx.fill();
      for (var k = 0; k < 2; k++) {
        var r = ((clock * 0.9 + k * 0.5) % 1);
        ctx.strokeStyle = P.rgba(P.accent, 0.4 * (1 - r) * a);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(touch.x, touch.y, 8 * S + r * 40 * S, 0, TAU); ctx.stroke();
      }
    }
    for (var i = pings.length - 1; i >= 0; i--) {
      var p = pings[i]; p.t += dt;
      var q = p.t / 1.4;
      if (q >= 1) { pings.splice(i, 1); continue; }
      ctx.strokeStyle = P.rgba(P.accent, 0.6 * (1 - q));
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(p.x, p.y, 8 * S + (1 - Math.pow(1 - q, 2)) * 120 * S, 0, TAU); ctx.stroke();
    }
  }

  /* 状態をすべて宣言してから呼ぶ。P.fit はその場で一度コールバックを走らせる */
  ctx = P.fit(canvas, function (w, h) { W = w; H = h; alloc(); });

  /* ---------------------------------------------------------- 操作 */
  /* 指のまわりの波頭を押しのけて光らせる */
  function stir(x, y, R, push, vx, vy) {
    for (var i = 0; i < crests.length; i++) {
      var c = crests[i], dx = c.x + c.ox - x, dy = c.y + c.oy - y, d = Math.hypot(dx, dy);
      if (d > R) continue;
      var f = 1 - d / R;
      if (vx != null) { c.ox += vx * f * 0.6; c.oy += vy * f * 0.6; }
      else if (d > 0.1) { c.ox += dx / d * push * f; c.oy += dy / d * push * f; }
      c.g = Math.max(c.g, f);
    }
  }

  function callBoats(x, y) {
    var R = Math.max(220 * S, Math.min(W, H) * 0.4);
    var list = boats.map(function (b) { return { b: b, d: Math.hypot(b.x - x, b.y - y) }; })
      .sort(function (a, c) { return a.d - c.d; });
    for (var i = 0; i < list.length; i++) {
      if (i < 3 || (i < 6 && list[i].d < R)) { list[i].b.chase = 1; list[i].b.tackT = 3; }
    }
  }

  var down = false, last = null;
  var pid = null;   /* 操作を始めた指。ほかの指の押す・動かす・離すは無視する */
  canvas.addEventListener('pointerdown', function (e) {
    if (pid !== null) return;
    pid = e.pointerId;
    down = true; last = { x: e.clientX, y: e.clientY };
    touch.x = last.x; touch.y = last.y; touch.on = true; touch.life = 1;
    pings.push({ x: last.x, y: last.y, t: 0 });
    stir(last.x, last.y, 140 * S, 36 * S);
    callBoats(last.x, last.y);
    SFX.play('spawn');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== pid) return;
    if (!down) return;
    var p = { x: e.clientX, y: e.clientY }, vx = p.x - last.x, vy = p.y - last.y;
    if (Math.hypot(vx, vy) < 3) return;
    touch.x = p.x; touch.y = p.y;
    stir(p.x, p.y, 70 * S, 0, vx, vy);
    last = p;
    SFX.play('move', 160);
  });
  function release(e) {
    if (e.pointerId !== pid) return;
    pid = null; down = false; touch.on = false;
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  document.getElementById('k-wind').addEventListener('input', function () { wind = this.value / 100; });
  document.getElementById('k-boats').addEventListener('input', function () { boatK = this.value / 100; syncBoats(); });
  /* 共有リンクから開いたとき、復元された値を拾う */
  wind = document.getElementById('k-wind').value / 100;
  boatK = document.getElementById('k-boats').value / 100;
  syncBoats();

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));   /* 最初の数フレームは負になることがある */
    lastT = now;
    simulate(dt, false);

    /* 目印はときどき 1 つずつ場所を変える。消えてから別の場所に浮かぶ */
    markTimer += dt;
    for (var i = 0; i < marks.length; i++) {
      var m = marks[i];
      if (m.moving) {
        m.fade -= dt / 1.5;
        if (m.fade <= 0) { placeMark(m); m.moving = false; m.fade = 0; }
      } else if (m.fade < 1) m.fade = Math.min(1, m.fade + dt / 2);
    }
    if (markTimer > 32) { markTimer = 0; marks[(Math.random() * marks.length) | 0].moving = true; }

    P.fill(ctx, W, H, 1);
    P.grid(ctx, W, H, { step: 40, major: 4, alpha: 0.6 });
    drawCrests(dt);
    for (var b = 0; b < boats.length; b++) drawWake(boats[b]);
    drawMarks();
    drawTouch(dt);
    for (var c = 0; c < boats.length; c++) drawBoat(boats[c]);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
