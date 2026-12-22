<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('bloom');

$pageName = 'bloom';
$pageTitle = 'BLOOM - PULSE';
$pageDesc = '画面を埋めた大小の花が、つぼみから花びらを1枚ずつ開き、開ききると外側の花びらから散っていく。押すとそこで水色の花が開いてまわりの花が押しのけられ、なぞると指の跡に沿って花が次々に開き、散った花びらが指の向きに流される。';
$pageCanonical = 'https://pulse.subara3.com/bloom.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-speed">SPEED</label><input type="range" id="k-speed" min="0" max="100" value="40"></div>
  <div class="ctl-row"><label for="k-wind">WIND</label><input type="range" id="k-wind" min="0" max="100" value="40"></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, DPR = 1, ctx;

  var GOLD = Math.PI * (3 - Math.sqrt(5));
  var COUNT = 34;            /* 自分で咲く花の数。大きさのほうを画面に合わせるので、広い画面でも増やさない */
  var MAXTOUCH = 16;         /* 触って咲かせた花の上限 */
  var MAXF = 420;            /* 散って流れる花びらの上限 */
  var flowers = [], loose = [];
  var base = 100, T = 0, speed = 1, wind = 0.4;
  var finger = { on: false, x: 0, y: 0, vx: 0, vy: 0, t: 0, lx: 0, ly: 0 };

  /* 花の種類。n: 花びらの数 / w: 幅 / tip: 先のとがり方 / inner: いちばん内側の長さ / cup: 開ききったときの内側の立ち方 */
  var KINDS = [
    { n: 44, w: 0.17, tip: 0, inner: 0.20, cup: 0.50 },
    { n: 26, w: 0.27, tip: 0, inner: 0.34, cup: 0.55 },
    { n: 34, w: 0.31, tip: 1, inner: 0.22, cup: 0.45 },
    { n: 30, w: 0.23, tip: 2, inner: 0.30, cup: 0.60 }
  ];

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function smooth(t) { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }

  /* 花びらの塗り。根元が暗く先が明るい。明るさ 8 段 × 水色 5 段を先に作っておく */
  var SH = 8, CY = 5, fills = [], edges = [];
  function makeFills() {
    fills = []; edges = [];
    for (var c = 0; c < CY; c++) {
      for (var s = 0; s < SH; s++) {
        var k = s / (SH - 1), q = c / (CY - 1);
        var tip = P.mix(P.mix(P.bg, P.steel, 0.42 + k * 0.58), P.line, k * 0.42);
        var root = P.mix(P.deep, P.bg, 0.3 + k * 0.7);
        tip = P.mix(tip, P.mix(P.bg, P.accent, 0.5 + k * 0.5), q);
        root = P.mix(root, P.mix(P.deep, P.accent, 0.22), q);
        var g = ctx.createLinearGradient(0, 0, 1, 0);
        g.addColorStop(0, P.rgba(root, 1)); g.addColorStop(0.35, P.rgba(P.mix(root, tip, 0.35), 1)); g.addColorStop(1, P.rgba(tip, 1));
        fills.push(g);
        edges.push(P.rgba(P.mix(P.mix(P.steel, P.line, 0.25 + k * 0.75), P.mix(P.accent, P.line, 0.35), q), 0.9));
      }
    }
  }

  /* 長さ 1 の花びら。根元が原点、先が (1, 0) */
  function petalPath(w, tip) {
    ctx.moveTo(0, 0);
    if (tip === 0) {
      ctx.bezierCurveTo(0.28, w * 0.9, 0.68, w * 1.25, 1, 0);
      ctx.bezierCurveTo(0.68, -w * 1.25, 0.28, -w * 0.9, 0, 0);
    } else if (tip === 1) {
      ctx.bezierCurveTo(0.25, w * 0.5, 0.45, w * 1.3, 0.78, w * 1.0);
      ctx.bezierCurveTo(1.03, w * 0.7, 1.03, -w * 0.7, 0.78, -w * 1.0);
      ctx.bezierCurveTo(0.45, -w * 1.3, 0.25, -w * 0.5, 0, 0);
    } else {
      ctx.bezierCurveTo(0.3, w * 0.7, 0.6, w * 1.45, 1, w * 0.42);
      ctx.quadraticCurveTo(0.95, w * 0.12, 0.9, 0);
      ctx.quadraticCurveTo(0.95, -w * 0.12, 1, -w * 0.42);
      ctx.bezierCurveTo(0.6, -w * 1.45, 0.3, -w * 0.7, 0, 0);
    }
  }

  function makeFlower(x, y, r, touched) {
    var kind = KINDS[Math.floor(Math.random() * KINDS.length)];
    return {
      x: x, y: y, r: r, kind: kind, rot: rnd(0, 6.283), ph: rnd(0, 6.283),
      t: 0, open: touched ? 1.7 : rnd(8, 13), hold: touched ? 7 : rnd(7, 15), shed: rnd(7, 10),
      gone: 0, cy: touched ? 1 : 0, touched: !!touched, puff: 0, lx: 0, ly: 0,
      tone: rnd(-0.16, 0.2), cv: null, half: 0
    };
  }
  /* 空いているところを探して、次のつぼみを置く */
  function place(r) {
    var bx = 0, by = 0, best = -1e9;
    for (var i = 0; i < 26; i++) {
      var x = rnd(-0.02, 1.02) * W, y = rnd(-0.02, 1.02) * H, m = 1e9;
      for (var j = 0; j < flowers.length; j++) {
        var f = flowers[j], d = Math.hypot(f.x - x, f.y - y) - f.r * 0.85;
        if (d < m) m = d;
      }
      if (m > best) { best = m; bx = x; by = y; }
    }
    return makeFlower(bx, by, r, false);
  }
  function size() { var u = Math.random(); return base * (0.68 + u * u * 0.72); }

  function layout() {
    base = Math.sqrt(W * H) * 0.122;
    flowers = []; loose = [];
    makeFills();
    for (var i = 0; i < COUNT; i++) {
      var f = place(size());
      /* 開いた瞬間から、つぼみ・咲きかけ・満開・散りかけが混ざっているようにする */
      f.t = (i + Math.random()) / COUNT * (f.open + f.hold + f.shed * 0.5);
      flowers.push(f);
    }
    flowers.sort(function () { return Math.random() - 0.5; });
    for (var q = 0; q < 40; q++) push(0.05);
    for (var n = 0; n < 40; n++) step(0.05);
  }

  /* いまの大きさ。つぼみは小さく、開くにつれて広がる */
  function grown(f) { return 0.2 + 0.8 * smooth(f.t / (f.open * 0.9)); }

  /* 重なりすぎた花どうしを、ゆっくり離す。触って咲いた花は強く押しのける */
  function push(dt) {
    for (var i = 0; i < flowers.length; i++) {
      var a = flowers[i], ra = a.r * grown(a);
      for (var j = i + 1; j < flowers.length; j++) {
        var b = flowers[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
        var need = (ra + b.r * grown(b)) * 0.8;
        if (d >= need) continue;
        var hot = (a.touched || b.touched) ? 5 : 1.1;
        var m = (need - d) / d * Math.min(0.5, hot * dt);
        var wa = a.touched && !b.touched ? 0.12 : b.touched && !a.touched ? 0.88 : 0.5;
        a.x -= dx * m * wa; a.y -= dy * m * wa;
        b.x += dx * m * (1 - wa); b.y += dy * m * (1 - wa);
      }
      a.x += (Math.max(0, Math.min(W, a.x)) - a.x) * Math.min(1, dt * 2);
      a.y += (Math.max(0, Math.min(H, a.y)) - a.y) * Math.min(1, dt * 2);
    }
  }

  /* 風: ゆるい波が画面を渡る */
  function gust(x, y) { return (Math.sin(x / base * 0.32 - T * 0.7 + y / base * 0.17) + 0.6 * Math.sin(T * 0.43 + y / base * 0.4)) * wind; }

  /* 花びら k（0 がいちばん外）の、いまの向き・長さ・立ち具合 */
  var pose = { a: 0, len: 0, th: 0, u: 0 };
  function posePetal(f, k, o) {
    var K = f.kind, u = k / (K.n - 1);
    var ok = smooth(o * 1.75 - u * 0.75);
    pose.u = u;
    pose.a = f.rot + k * GOLD + (1 - ok) * 0.7;
    pose.th = ok;
    pose.len = f.r * grown(f) * (1 - (1 - K.inner) * Math.pow(u, 0.85)) * (0.2 + 0.8 * ok * (1 - K.cup * 0.35 * u)) * (1 + f.puff * 0.16);
  }

  function shedPetal(f, k, vx, vy) {
    if (loose.length >= MAXF) loose.shift();
    posePetal(f, k, 1);
    loose.push({
      x: f.x, y: f.y, a: pose.a, len: pose.len, w: f.kind.w, tip: f.kind.tip,
      vx: Math.cos(pose.a) * f.r * 0.75 + vx, vy: Math.sin(pose.a) * f.r * 0.75 + vy, va: rnd(-0.7, 0.7),
      t: 0, life: rnd(4.5, 7.5), cy: f.cy, ph: rnd(0, 6.283)
    });
  }

  function step(dt) {
    var i, f, sd = dt * speed;
    T += dt;
    var auto = 0;
    for (i = flowers.length - 1; i >= 0; i--) {
      f = flowers[i];
      f.t += f.touched ? dt : sd;
      f.puff *= Math.exp(-1.6 * dt);
      if (!f.touched) f.cy = Math.max(0, f.cy - dt * 0.35);
      /* 風と指のほうへ傾く */
      var g = gust(f.x, f.y), tx = g * 0.75, ty = Math.sin(T * 0.5 + f.ph) * wind * 0.35;
      if (finger.on) {
        var dx = finger.x - f.x, dy = finger.y - f.y, d = Math.hypot(dx, dy) || 1, near = Math.max(0, 1 - d / (base * 2.6));
        tx += dx / d * near * 1.5; ty += dy / d * near * 1.5;
        if (near > 0.25) f.cy = Math.max(f.cy, Math.min(0.75, (near - 0.25) * 1.2));
      }
      var e = 1 - Math.exp(-5 * dt);
      f.lx += (tx - f.lx) * e; f.ly += (ty - f.ly) * e;
      /* 開ききってしばらくすると、外側の花びらから散る */
      var s = (f.t - f.open - f.hold) / f.shed;
      if (s > 0) {
        var want = Math.min(f.kind.n, Math.floor(s * f.kind.n));
        while (f.gone < want) { shedPetal(f, f.gone, g * 20, 6); f.gone++; }
        if (f.gone >= f.kind.n) { flowers.splice(i, 1); continue; }
      }
      if (!f.touched) auto++;
    }
    if (auto < COUNT) {
      f = place(size());
      flowers.unshift(f);       /* 新しいつぼみは葉の近く、いちばん下から育つ */
      if (Math.random() < 0.5) SFX.play('grow', 3500);
    }
    push(dt);

    for (i = loose.length - 1; i >= 0; i--) {
      var q = loose[i];
      q.t += dt;
      if (q.t > q.life) { loose.splice(i, 1); continue; }
      var w = gust(q.x, q.y), drag = 1 - Math.exp(-1.1 * dt);
      q.vx += (w * 60 + 10 * wind - q.vx) * drag;
      q.vy += (Math.sin(T * 1.1 + q.ph) * 14 + 9 - q.vy) * drag;
      if (finger.on) {
        var fx = q.x - finger.x, fy = q.y - finger.y, fd = Math.hypot(fx, fy), R = base * 1.7;
        if (fd < R) { var p = (1 - fd / R) * Math.min(1, dt * 7); q.vx += (finger.vx * 0.7 - q.vx) * p; q.vy += (finger.vy * 0.7 - q.vy) * p; }
      }
      q.x += q.vx * dt; q.y += q.vy * dt; q.a += q.va * dt;
    }
    var fade = Math.exp(-5 * dt);
    finger.vx *= fade; finger.vy *= fade;
  }

  /* 変形して道を作り、線は元の座標で引く（縮めても線の太さが変わらない） */
  function petal(x, y, a, len, wid, w, tip, fill, edge, vein) {
    var c = Math.cos(a), s = Math.sin(a);
    ctx.setTransform(c * len * DPR, s * len * DPR, -s * wid * DPR, c * wid * DPR, x * DPR, y * DPR);
    ctx.beginPath();
    petalPath(w, tip);
    ctx.fillStyle = fill;
    ctx.fill();
    if (vein) { ctx.moveTo(0.3, 0); ctx.lineTo(0.8, 0); }
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.strokeStyle = edge;
    ctx.stroke();
  }

  /* 花は 1 輪ずつ別の canvas に描いておき、毎フレームは貼るだけにする。
     描き直しは順番に数輪ずつ。触って開いている途中の花だけは毎フレーム描き直す */
  var turnAt = 0, PER = 8;
  function refresh() {
    var n = flowers.length, i, f;
    for (i = 0; i < n; i++) { f = flowers[i]; if (!f.cv || (f.touched && f.t < f.open + 0.3)) render(f); }
    for (i = 0; i < PER && i < n; i++) { turnAt = (turnAt + 1) % n; render(flowers[turnAt]); }
  }
  function render(f) {
    if (!f.cv) {
      f.half = Math.ceil(f.r * 1.34);
      f.cv = document.createElement('canvas');
      f.cv.width = f.cv.height = Math.ceil(f.half * 2 * DPR);
      f.c = f.cv.getContext('2d');
      f.c.lineJoin = 'round';
    }
    var main = ctx, x = f.x, y = f.y;
    ctx = f.c; f.x = f.y = f.half;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, f.half * 2, f.half * 2);
    paint(f);
    ctx = main; f.x = x; f.y = y;
  }
  function paint(f) {
    var K = f.kind, o = Math.min(1, f.t / f.open), sz = f.r * grown(f), k;
    var cy = Math.min(CY - 1, Math.round(f.cy * (CY - 1)));
    var fadeAll = f.gone ? 1 - f.gone / K.n : 1;
    ctx.lineWidth = Math.max(0.7, Math.min(1.3, base * 0.009));
    /* 花の下の影と葉 */
    ctx.fillStyle = P.rgba(P.deep, 0.5 * fadeAll);
    ctx.beginPath(); ctx.arc(f.x + sz * 0.05, f.y + sz * 0.09, sz * 0.96, 0, 6.2832); ctx.fill();
    ctx.globalAlpha = Math.min(1, f.t / 1.5) * Math.min(1, fadeAll * 2);
    for (k = 0; k < 5; k++) {
      petal(f.x, f.y, f.rot + k * 1.2566 + 0.4, f.r * (0.55 + 0.63 * grown(f)), f.r * 1.05, 0.24, 0, leafFill, leafEdge, true);
    }
    ctx.globalAlpha = 1;
        for (k = f.gone; k < K.n; k++) {
      posePetal(f, k, o);
      /* 内側ほど手前に立つので、傾いたぶんだけ大きくずれる */
      var lift = pose.u * sz * 0.2;
      var x = f.x + f.lx * lift, y = f.y + f.ly * lift;
      /* 左上から光が当たる */
      var lit = 0.5 + 0.3 * Math.cos(pose.a + 2.2) + 0.28 * pose.u + 0.1 * (pose.th - 1) + f.tone;
      var s = Math.max(0, Math.min(SH - 1, Math.round(lit * (SH - 1))));
      var wid = f.r * grown(f) * (0.62 + 0.38 * pose.th) * (1 - 0.5 * pose.u) * (1 + f.puff * 0.1);
      petal(x, y, pose.a, pose.len, wid * 1.05, K.w, K.tip, fills[cy * SH + s], edges[cy * SH + s], pose.u < 0.55);
    }
  }
  var leafFill = P.rgba(P.mix(P.bg, P.steel, 0.16), 1), leafEdge = P.rgba(P.steel, 0.6);

  function draw() {
    var i;
    P.fill(ctx, W, H, 1);
    P.grid(ctx, W, H, { step: 32, major: 4, alpha: 0.7 });
    ctx.lineJoin = 'round';
    refresh();
    ctx.lineWidth = Math.max(0.7, Math.min(1.3, base * 0.009));
    /* 散ったばかりの花びらは花の下から出てきて、離れてから上を流れる */
    for (i = 0; i < loose.length; i++) if (loose[i].t < 1.6) drawLoose(loose[i], 1);
    for (i = 0; i < flowers.length; i++) {
      var f = flowers[i];
      ctx.drawImage(f.cv, f.x - f.half, f.y - f.half, f.half * 2, f.half * 2);
    }
    for (i = 0; i < loose.length; i++) if (loose[i].t > 1) drawLoose(loose[i], Math.min(1, (loose[i].t - 1) / 0.6));
    ctx.globalAlpha = 1;
  }
  function drawLoose(q, k) {
    var turn = Math.cos(q.t * 1.3), cy = Math.min(CY - 1, Math.round(q.cy * (CY - 1)));
    var s = Math.round((0.68 + 0.3 * turn) * (SH - 1)), len = q.len * (0.55 + 0.45 * Math.exp(-q.t * 1.2));
    ctx.globalAlpha = k * Math.min(1, (q.life - q.t) / 1.6);
    petal(q.x, q.y, q.a, len, len * (0.55 + 0.45 * Math.abs(turn)), q.w * 1.1, q.tip, fills[cy * SH + s], edges[cy * SH + s], true);
  }

  /* 状態をすべて宣言してから呼ぶ。P.fit はその場で一度コールバックを走らせる */
  ctx = canvas.getContext('2d');
  P.fit(canvas, function (w, h, dpr) { W = w; H = h; DPR = dpr; layout(); });

  /* ---------------------------------------------------------- 操作 */
  function touchBloom(x, y, r) {
    var n = 0, oldest = null, i;
    for (i = 0; i < flowers.length; i++) if (flowers[i].touched && flowers[i].gone === 0) { n++; if (!oldest) oldest = flowers[i]; }
    if (n >= MAXTOUCH && oldest) oldest.t = Math.max(oldest.t, oldest.open + oldest.hold);
    var f = makeFlower(x, y, r, true);
    f.t = 0.3;
    flowers.push(f);
    /* まわりの花は一度ふくらんで、花びらを 2、3 枚飛ばす */
    for (i = 0; i < flowers.length - 1; i++) {
      var g = flowers[i], dx = g.x - x, dy = g.y - y, d = Math.hypot(dx, dy) || 1;
      if (d > base * 2.4) continue;
      g.puff = Math.max(g.puff, 1 - d / (base * 2.4));
      if (g.t > g.open && !g.touched && g.gone < g.kind.n - 6) {
        for (var k = 0; k < 2; k++) { shedPetal(g, g.gone, dx / d * 70 + finger.vx * 0.3, dy / d * 70 + finger.vy * 0.3); g.gone++; }
        g.t = Math.max(g.t, g.open + g.hold + g.gone / g.kind.n * g.shed);
      }
    }
  }
  var pid = null;   /* 操作を始めた指。ほかの指の押す・動かす・離すは無視する */
  canvas.addEventListener('pointerdown', function (e) {
    if (pid !== null) return;
    pid = e.pointerId;
    finger.on = true; finger.x = finger.lx = e.clientX; finger.y = finger.ly = e.clientY;
    finger.vx = finger.vy = 0; finger.t = performance.now();
    touchBloom(finger.x, finger.y, base * 1.25);
    SFX.play('spawn');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== pid) return;
    var now = performance.now(), dtm = Math.max(8, now - finger.t) / 1000;
    finger.vx = finger.vx * 0.6 + (e.clientX - finger.x) / dtm * 0.4;
    finger.vy = finger.vy * 0.6 + (e.clientY - finger.y) / dtm * 0.4;
    finger.x = e.clientX; finger.y = e.clientY; finger.t = now;
    if (Math.hypot(finger.x - finger.lx, finger.y - finger.ly) > base * 0.95) {
      finger.lx = finger.x; finger.ly = finger.y;
      touchBloom(finger.x, finger.y, base * rnd(0.6, 0.85));
      SFX.play('grow', 120);
    }
    SFX.play('move', 180);
  });
  function up(e) {
    if (e.pointerId !== pid) return;
    pid = null; finger.on = false;
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  function bind(id, fn) {
    var el = document.getElementById(id);
    el.addEventListener('input', function () { fn(el.value / 100); });
    fn(el.value / 100);   /* 共有リンクから開いたとき、復元された値を拾う */
  }
  bind('k-speed', function (v) { speed = 0.35 + v * 1.7; });
  bind('k-wind', function (v) { wind = v; });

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
