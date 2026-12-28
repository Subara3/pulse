<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('waterwheel');

$pageName = 'waterwheel';
$pageTitle = 'WATERWHEEL - PULSE';
$pageDesc = '大小3台の水車が上から水を受け、右に回ったり左に回ったりを決まった順番なしにくり返す。カップの底からは水が糸になって漏れ、下の池に落ちて波を立てる。押すとそこから水色の水が落ちて下のカップにたまり、水車をなぞるとその向きに水車が回る。';
$pageCanonical = 'https://pulse.subara3.com/waterwheel.php';
$extraStyle = '';

require_once __DIR__ . '/includes/header.php';
require_once __DIR__ . '/includes/floating-nav.php';
?>
<canvas id="canvas"></canvas>

<div id="controls" class="drawer-controls">
  <div class="ctl-row"><label for="k-flow">FLOW</label><input type="range" id="k-flow" min="0" max="100" value="50"></div>
  <div class="ctl-row"><label for="k-leak">LEAK</label><input type="range" id="k-leak" min="0" max="100" value="50"></div>
  <div class="ctl-btns"><button type="button" id="k-still">STILL</button></div>
</div>
<?php require_once __DIR__ . '/includes/drawer-controls.php'; ?>
<?php require_once __DIR__ . '/includes/colors.php'; ?>
<script>
(function () {
  'use strict';
  var canvas = document.getElementById('canvas');
  var W = 0, H = 0, ctx;

  /* 水車は半径 1 の単位で解く。カップは縁の 14 か所に吊ってあり、上の口から水を受け、底から少しずつ漏れる。
     重い側が下がって回るので、受ける・漏れるの釣り合いで回る向きが入れ替わる（マルカスの水車 = ローレンツ方程式）。
     3 台はほとんど同じ角度から回し始めるが、すぐにばらばらになる */
  var N = 14, CW = 0.19, CTOP = 0.07, CH = 0.27;
  var G = 4, NU = 5, I0 = 1;
  var flow = 1.5, leak = 0.1;
  var wheels = [];
  var pipeY = 0, lowPipeY = 0, poolY = 0, GR = 600;

  /* 漏れた水: カップごとに、落ちていく点を順につないで 1 本の糸にする */
  var TN = 40, EMIT = 0.04;

  /* 池の水面 */
  var PN = 0, ph, pv, pd, STEP = 7;

  /* しぶき */
  var DN = 420, dx = new Float32Array(DN), dy = new Float32Array(DN), dvx = new Float32Array(DN), dvy = new Float32Array(DN);
  var dl = new Float32Array(DN), da = new Uint8Array(DN), dNext = 0;

  var activeId = null, px = 0, py = 0;
  var pourEnd = 0, grab = null;      /* grab = { o: 水車, w: 回す速さ } */
  var clock = 0, revCool = 0;

  function makeWheel(x, y, r, spout, th) {
    var o = {
      cx: x, cy: y, R: r, spout: spout, th: th, om: 0, ts: 0.8, end: spout, sign: 1, sway: 0, lom: 0,
      mass: new Float32Array(N), dye: new Float32Array(N), glow: new Float32Array(N),
      tx: new Float32Array(N * TN), ty: new Float32Array(N * TN), tvx: new Float32Array(N * TN), tvy: new Float32Array(N * TN),
      tw: new Float32Array(N * TN), head: 0, acc: 0, eom: 0, t: 0, phase: Math.random() * 6.28, floor: poolY
    };
    for (var k = 0; k < N * TN; k++) o.tw[k] = -1;
    return o;
  }

  function layout() {
    var th = Math.random() * 6.28, r, r2, x;
    wheels = [];
    if (W > H * 1.1) {
      poolY = H * 0.9; pipeY = H * 0.035; lowPipeY = 0;
      r = Math.min(H * 0.305, W * 0.2);
      wheels.push(makeWheel(W * 0.5, H * 0.485, r, H * 0.485 - r * 1.34, th));
      r2 = Math.min(H * 0.225, (W * 0.5 - r * 1.25) / 2.45);
      x = Math.max(r * 1.22 + r2 * 1.25, W * 0.335);
      wheels.push(makeWheel(W * 0.5 - x, H * 0.565, r2, H * 0.565 - r2 * 1.4, th + 0.02));
      wheels.push(makeWheel(W * 0.5 + x, H * 0.565, r2, H * 0.565 - r2 * 1.4, th - 0.02));
    } else {
      poolY = H * 0.9; pipeY = H * 0.03;
      r = Math.min(W * 0.385, H * 0.2);
      wheels.push(makeWheel(W * 0.5, H * 0.06 + r * 1.4, r, H * 0.06, th));
      lowPipeY = H * 0.09 + r * 2.85;
      wheels[0].floor = lowPipeY - Math.max(5, H * 0.012);   /* 上の水車の水は下の樋で受ける */
      r2 = Math.min(W * 0.2, (poolY - lowPipeY) / 3);
      x = W * 0.25;
      var y2 = Math.min(poolY - r2 * 1.35, lowPipeY + r2 * 1.75);
      wheels.push(makeWheel(W * 0.5 - x, y2, r2, y2 - r2 * 1.4, th + 0.02));
      wheels.push(makeWheel(W * 0.5 + x, y2, r2, y2 - r2 * 1.4, th - 0.02));
    }
    GR = H * 1.0;
    PN = Math.ceil(W / STEP) + 2;
    ph = new Float32Array(PN); pv = new Float32Array(PN); pd = new Float32Array(PN);
    dl.fill(0); activeId = null; grab = null;
    /* 開いた瞬間から回っているように、先に回しておく */
    for (var k = 0; k < wheels.length; k++) {
      var o = wheels[k];
      for (var s = 0; s < 5200; s++) physics(o, 1 / 120);
      o.lom = o.om; o.sign = o.om >= 0 ? 1 : -1;
    }
    for (var q = 0; q < 60; q++) water(1 / 30);
  }

  function cupX(o, i) { return Math.sin(o.th + 6.2832 * i / N); }
  function cupTop(o, i) { return -Math.cos(o.th + 6.2832 * i / N) + CTOP; }

  /* 画面の (x, y) から真下に落ちる水が、最初に入るカップ */
  function cupBelow(o, x, y, tol) {
    var lim = tol || CW;
    var ux = (x - o.cx) / o.R, uy = (y - o.cy) / o.R, best = -1, bt = 1e9, bw = 0;
    for (var i = 0; i < N; i++) {
      var d = Math.abs(cupX(o, i) - ux), t = cupTop(o, i);
      if (d < lim && t > uy && t < bt) { bt = t; best = i; bw = Math.min(1, 0.4 + (lim - d) / (lim * 0.3)); }
    }
    return best < 0 ? null : { o: o, i: best, w: bw, y: o.cy + (bt + CH * 0.55) * o.R };
  }
  function underFinger(x, y) {
    var b = null;
    for (var k = 0; k < wheels.length; k++) { var c = cupBelow(wheels[k], x, y); if (c && (!b || c.y < b.y)) b = c; }
    if (b && lowPipeY && y < lowPipeY && b.o !== wheels[0]) return null;
    return b;
  }
  function floorAt(y) { return lowPipeY && y < lowPipeY ? wheels[0].floor : poolY; }
  function addDye(b, m) {
    var o = b.o, i = b.i;
    o.dye[i] = (o.dye[i] * o.mass[i] + m) / (o.mass[i] + m);
    o.mass[i] += m;
  }

  function physics(o, h0) {
    var h = h0 * o.ts, a = cupBelow(o, o.cx, o.spout, 0.24), tq = 0, M = 0;
    if (a) {
      /* 水の勢いは台ごとにゆっくり強くなったり弱くなったりする。同じ向きに回り続けるのを防ぐ */
      o.t += h0;
      var add = flow * (1 + 0.35 * Math.sin(o.t * 0.21 + o.phase)) * a.w * h;
      o.dye[a.i] *= o.mass[a.i] / (o.mass[a.i] + add);
      o.mass[a.i] += add;
    }
    for (var i = 0; i < N; i++) {
      o.mass[i] -= leak * o.mass[i] * h;
      tq += o.mass[i] * Math.sin(o.th + 6.2832 * i / N);
      M += o.mass[i];
    }
    /* ごく小さな揺らぎ: 左右がちょうど釣り合ったまま止まるのを防ぐ */
    o.om += ((G * tq - NU * o.om) + (Math.random() - 0.5) * 2) / (I0 + M) * h;
    if (grab && grab.o === o) o.om += (grab.w - o.om) * Math.min(1, h * 16);
    o.th += o.om * h;
  }

  /* ---------------------------------------------------------- 水 */
  function splash(x, y, n, sp, acc) {
    for (var c = 0; c < n; c++) {
      var k = dNext; dNext = (dNext + 1) % DN;
      var a = -1.57 + (Math.random() - 0.5) * 2.2, v = sp * (0.4 + Math.random() * 0.8);
      dx[k] = x; dy[k] = y; dvx[k] = Math.cos(a) * v; dvy[k] = Math.sin(a) * v; dl[k] = 1; da[k] = acc ? 1 : 0;
    }
  }
  function push(x, v, dye) {
    var c = x / STEP;
    for (var i = Math.max(1, Math.floor(c - 3)); i <= Math.min(PN - 2, c + 3); i++) {
      var e = Math.exp(-(i - c) * (i - c) * 0.4);
      pv[i] += v * e;
      if (dye) pd[i] = Math.min(1, pd[i] + dye * e);
    }
  }

  function water(dt) {
    var i, j, k;
    for (var w = 0; w < wheels.length; w++) {
      var o = wheels[w];
      o.acc += dt;
      o.eom += (Math.max(-1.3, Math.min(1.3, o.om)) - o.eom) * Math.min(1, dt * 5);
      while (o.acc > EMIT) {
        o.acc -= EMIT; o.head = (o.head + 1) % TN;
        for (i = 0; i < N; i++) {
          var q = o.th + 6.2832 * i / N, s = i * TN + o.head;
          o.tx[s] = o.cx + Math.sin(q) * o.R; o.ty[s] = o.cy - Math.cos(q) * o.R + (CTOP + CH) * o.R;
          o.tvx[s] = Math.cos(q) * o.eom * o.ts * o.R * 0.7; o.tvy[s] = Math.sin(q) * o.eom * o.ts * o.R * 0.5 + 24;
          o.tw[s] = o.mass[i] > 0.12 ? Math.min(1, o.mass[i] / 1.6) : -1;
        }
      }
      for (i = 0; i < N; i++) {
        for (j = 0; j < TN; j++) {
          k = i * TN + j;
          if (o.tw[k] < 0) continue;
          o.tvy[k] += GR * dt; o.tx[k] += o.tvx[k] * dt; o.ty[k] += o.tvy[k] * dt;
          if (o.ty[k] > o.floor + 2) {
            if (o.floor === poolY) push(o.tx[k], -7 * o.tw[k], o.dye[i] > 0.2 ? o.dye[i] * 0.1 : 0);
            if (Math.random() < 0.12) splash(o.tx[k], o.floor - 2, 1, H * 0.13, o.dye[i] > 0.3);
            o.tw[k] = -1;
          }
        }
      }
      /* 注ぎ口の水の先: カップが離れると、次のカップまで落ちていく */
      var b = cupBelow(o, o.cx, o.spout, 0.24), ey = b ? b.y : o.floor;
      o.end = ey > o.end ? Math.min(ey, o.end + H * 0.9 * dt) : ey;
      if (Math.random() < dt * 26) splash(o.cx, o.end, 1, o.R * 0.55, false);
      if (!b && o.end >= poolY - 1) push(o.cx, -14, 0);
      var acc = (o.om - o.lom) / Math.max(dt, 0.001); o.lom = o.om;
      o.sway += (Math.max(-0.3, Math.min(0.3, -acc * 0.12 - o.om * 0.05)) - o.sway) * Math.min(1, dt * 4);
    }
    /* 池 */
    for (var r = 0; r < 2; r++) {
      for (i = 1; i < PN - 1; i++) pv[i] = (pv[i] + ((ph[i - 1] + ph[i + 1]) * 0.5 - ph[i]) * 260 * dt - ph[i] * 9 * dt) * (1 - 1.3 * dt);
      for (i = 1; i < PN - 1; i++) { ph[i] += pv[i] * dt; if (ph[i] > 16) ph[i] = 16; else if (ph[i] < -16) ph[i] = -16; }
      ph[0] = ph[1]; ph[PN - 1] = ph[PN - 2];
    }
    /* 水面の平均の高さは変えない */
    var mean = 0;
    for (i = 0; i < PN; i++) mean += ph[i];
    mean /= PN;
    for (i = 0; i < PN; i++) ph[i] -= mean;
    for (i = 1; i < PN - 1; i++) pd[i] = Math.max(0, pd[i] + ((pd[i - 1] + pd[i + 1]) * 0.5 - pd[i]) * 0.25 - dt * 0.12);
    for (k = 0; k < DN; k++) {
      if (dl[k] <= 0) continue;
      dl[k] -= dt * 1.5; dvy[k] += GR * 0.8 * dt; dx[k] += dvx[k] * dt; dy[k] += dvy[k] * dt;
      if (dy[k] > poolY + 3 || (lowPipeY && dvy[k] > 0 && Math.abs(dy[k] - lowPipeY) < H * 0.014)) dl[k] = 0;
    }
  }

  /* ---------------------------------------------------------- 描く */
  function drawPipes() {
    var t = Math.max(5, H * 0.012), big = wheels[0], a = wheels[1], b = wheels[2];
    ctx.fillStyle = P.rgba(P.mix(P.bg, P.steel, 0.35), 1);
    ctx.strokeStyle = P.rgba(P.line, 0.7); ctx.lineWidth = 1.1;
    function rect(x, y, w, h) { ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h); }
    function branch(o, from) {
      var hw = o.R * 0.07;
      rect(o.cx - hw * 0.8, from, hw * 1.6, o.spout - from);
      rect(o.cx - hw * 1.15, o.spout - hw * 0.7, hw * 2.3, hw * 0.7);
    }
    if (lowPipeY) {
      rect(-4, lowPipeY - t, W + 8, t * 2);
      branch(a, lowPipeY + t); branch(b, lowPipeY + t); branch(big, pipeY + t);
    } else {
      branch(a, pipeY + t); branch(b, pipeY + t); branch(big, pipeY + t);
    }
    rect(-4, pipeY - t, W + 8, t * 2);
  }

  /* 水車を支える脚 */
  function drawStand(o) {
    var R = o.R, y = o.floor + 6;
    ctx.strokeStyle = P.rgba(P.steel, 0.5); ctx.lineWidth = 1;
    ctx.fillStyle = P.rgba(P.mix(P.bg, P.steel, 0.16), 1);
    for (var s = -1; s <= 1; s += 2) {
      ctx.beginPath();
      ctx.moveTo(o.cx - s * R * 0.03, o.cy); ctx.lineTo(o.cx + s * R * 0.05, o.cy);
      ctx.lineTo(o.cx + s * R * 0.62, y); ctx.lineTo(o.cx + s * R * 0.52, y); ctx.lineTo(o.cx - s * R * 0.03, o.cy);
      ctx.fill(); ctx.stroke();
    }
  }

  /* 漏れた水の糸。太い薄い帯の上に細い明るい線を重ねる */
  function drawThreads(o) {
    for (var i = 0; i < N; i++) {
      var dye = o.dye[i], col = P.mix(P.line, P.accent, Math.min(1, dye * 1.8)), w = Math.min(1, o.mass[i] / 1.6);
      if (w < 0.03) continue;
      var q = o.th + 6.2832 * i / N, on = false, lx = 0, ly = 0;
      ctx.beginPath();
      for (var j = 0; j < TN; j++) {
        var k = i * TN + (o.head - j + TN) % TN;
        if (o.tw[k] < 0) break;
        if (!on) { ctx.moveTo(o.cx + Math.sin(q) * o.R, o.cy - Math.cos(q) * o.R + (CTOP + CH) * o.R); on = true; }
        ctx.lineTo(o.tx[k], o.ty[k]); lx = o.tx[k]; ly = o.ty[k];
      }
      if (!on) continue;
      if (ly < o.floor && ly > o.floor - H * 0.05) ctx.lineTo(lx, o.floor + (o.floor === poolY ? 16 : 0));
      ctx.strokeStyle = P.rgba(col, 0.1 + 0.1 * w + 0.15 * dye); ctx.lineWidth = 2 + o.R * 0.055 * w; ctx.stroke();
      ctx.strokeStyle = P.rgba(col, 0.35 + 0.4 * w); ctx.lineWidth = 0.8 + 0.9 * w; ctx.stroke();
    }
  }

  /* 注がれる水: 筋の入った膜 */
  function drawStream(x, y0, y1, hw, col, a) {
    if (y1 - y0 < 2) return;
    var n = Math.max(3, Math.ceil((y1 - y0) / 12)), i, s, y, w;
    function X(yy, u) {
      var d = (yy - y0) / H;
      w = hw * (0.62 + 0.38 * Math.exp(-d * 9)) * (1 + 0.1 * Math.sin(yy * 0.05 - clock * 11));
      return x + u * w + Math.sin(yy * 0.028 - clock * 8) * hw * 0.14 * Math.min(1, d * 8);
    }
    ctx.fillStyle = P.rgba(col, a * 0.32);
    ctx.beginPath();
    for (i = 0; i <= n; i++) { y = y0 + (y1 - y0) * i / n; ctx.lineTo(X(y, -1), y); }
    for (i = n; i >= 0; i--) { y = y0 + (y1 - y0) * i / n; ctx.lineTo(X(y, 1), y); }
    ctx.fill();
    ctx.lineWidth = 1.1;
    for (s = -2; s <= 2; s++) {
      ctx.strokeStyle = P.rgba(col, a * (s === 0 || Math.abs(s) === 2 ? 0.85 : 0.45));
      ctx.beginPath();
      for (i = 0; i <= n; i++) { y = y0 + (y1 - y0) * i / n; ctx.lineTo(X(y, s / 2), y); }
      ctx.stroke();
    }
  }

  function drawWheel(o) {
    var R = o.R, cx = o.cx, cy = o.cy, i, q, s, c;
    /* 縁の板 */
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.94, 0, 6.2832);
    ctx.strokeStyle = P.rgba(P.mix(P.bg, P.steel, 0.42), 1); ctx.lineWidth = R * 0.13; ctx.stroke();
    /* 輻: 2 本 1 組の梁 */
    ctx.fillStyle = P.rgba(P.mix(P.bg, P.steel, 0.3), 1);
    ctx.strokeStyle = P.rgba(P.steel, 0.95); ctx.lineWidth = 1;
    for (i = 0; i < N; i += 2) {
      q = o.th + 6.2832 * i / N; s = Math.sin(q); c = -Math.cos(q);
      var hx = -c * R * 0.026, hy = s * R * 0.026;
      ctx.beginPath();
      ctx.moveTo(cx + s * R * 0.12 + hx, cy + c * R * 0.12 + hy); ctx.lineTo(cx + s * R * 0.88 + hx, cy + c * R * 0.88 + hy);
      ctx.lineTo(cx + s * R * 0.88 - hx, cy + c * R * 0.88 - hy); ctx.lineTo(cx + s * R * 0.12 - hx, cy + c * R * 0.12 - hy);
      ctx.fill(); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.5, 0, 6.2832); ctx.strokeStyle = P.rgba(P.steel, 0.8); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.47, 0, 6.2832); ctx.stroke();
    /* 縁の継ぎ目と輪郭 */
    ctx.beginPath();
    for (i = 0; i < N * 3; i++) {
      q = o.th + 6.2832 * (i + 0.5) / (N * 3); s = Math.sin(q); c = -Math.cos(q);
      ctx.moveTo(cx + s * R * 0.875, cy + c * R * 0.875); ctx.lineTo(cx + s * R * 1.005, cy + c * R * 1.005);
    }
    ctx.stroke();
    ctx.strokeStyle = P.rgba(P.line, 0.95); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.005, 0, 6.2832); ctx.stroke();
    ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.875, 0, 6.2832); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.13, 0, 6.2832); ctx.fillStyle = P.rgba(P.mix(P.bg, P.steel, 0.5), 1); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.045, 0, 6.2832); ctx.fillStyle = P.rgba(P.deep, 1); ctx.fill(); ctx.stroke();

    /* 回っている向きと速さが分かるように、カップの通った弧を薄く残す */
    var sweep = Math.max(-0.9, Math.min(0.9, o.om * o.ts * 0.55));
    if (Math.abs(sweep) > 0.03) {
      ctx.lineWidth = R * 0.035;
      for (i = 0; i < N; i++) {
        q = o.th + 6.2832 * i / N - 1.5708;
        for (var g = 0; g < 4; g++) {
          ctx.strokeStyle = P.rgba(P.mix(P.line, P.accent, o.dye[i]), 0.3 - g * 0.07);
          ctx.beginPath(); ctx.arc(cx, cy, R * 1.05, q - sweep * g / 4, q - sweep * (g + 1) / 4, sweep > 0); ctx.stroke();
        }
      }
    }
    for (i = 0; i < N; i++) drawCup(o, i);
  }

  /* カップ: 縁の点から吊り下がり、勢いで少し揺れる */
  function drawCup(o, i) {
    var R = o.R, q = o.th + 6.2832 * i / N;
    var hw = CW * R, top = CTOP * R, h = CH * R, lo = hw * 0.74;
    var full = 1 - Math.exp(-o.mass[i] / 1.1), dye = Math.min(1, o.dye[i] * 1.6), g = o.glow[i];
    var edge = P.mix(P.line, P.accent, Math.max(g, dye * 0.7));
    ctx.save();
    ctx.translate(o.cx + Math.sin(q) * R, o.cy - Math.cos(q) * R);
    ctx.rotate(o.sway * (0.7 + 0.3 * Math.sin(i * 2.4)));
    ctx.strokeStyle = P.rgba(P.steel, 1); ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(-hw, top); ctx.lineTo(0, 0); ctx.lineTo(hw, top); ctx.stroke();
    function shape() {
      ctx.beginPath(); ctx.moveTo(-hw, top); ctx.lineTo(-lo, top + h * 0.86);
      ctx.quadraticCurveTo(-lo, top + h, -lo * 0.75, top + h); ctx.lineTo(lo * 0.75, top + h);
      ctx.quadraticCurveTo(lo, top + h, lo, top + h * 0.86); ctx.lineTo(hw, top);
    }
    shape(); ctx.fillStyle = P.rgba(P.mix(P.bg, P.deep, 0.35), 1); ctx.fill();
    if (full > 0.02) {
      var wy = top + h - h * 0.92 * full, u = 1 - (wy - top) / h, ww = lo + (hw - lo) * u - 1.2;
      var tilt = -o.sway * ww * 0.9 + Math.sin(clock * 3 + i * 1.7) * h * 0.025;
      ctx.beginPath(); ctx.moveTo(-ww, wy + tilt); ctx.quadraticCurveTo(0, wy - tilt * 0.3, ww, wy - tilt);
      ctx.lineTo(lo - 1.2, top + h * 0.86); ctx.quadraticCurveTo(lo - 1.2, top + h - 1, lo * 0.75, top + h - 1);
      ctx.lineTo(-lo * 0.75, top + h - 1); ctx.quadraticCurveTo(-lo + 1.2, top + h - 1, -lo + 1.2, top + h * 0.86);
      ctx.fillStyle = P.rgba(P.mix(P.mix(P.steel, P.line, 0.3), P.accent, dye), 0.72); ctx.fill();
      ctx.strokeStyle = P.rgba(P.mix(P.line, P.accent, dye * 0.4), 0.95); ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(-ww, wy + tilt); ctx.quadraticCurveTo(0, wy - tilt * 0.3, ww, wy - tilt); ctx.stroke();
    }
    shape(); ctx.strokeStyle = P.rgba(edge, 0.95); ctx.lineWidth = 1.4 + g * 1.2; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, Math.max(1.8, R * 0.018), 0, 6.2832); ctx.fillStyle = P.rgba(P.line, 1); ctx.fill();
    ctx.restore();
  }

  function drawPool() {
    var i, g = ctx.createLinearGradient(0, poolY, 0, H);
    g.addColorStop(0, P.rgba(P.mix(P.bg, P.steel, 0.5), 1)); g.addColorStop(1, P.rgba(P.deep, 1));
    ctx.beginPath(); ctx.moveTo(0, H);
    for (i = 0; i < PN; i++) ctx.lineTo(i * STEP, poolY - ph[i]);
    ctx.lineTo(W, H); ctx.fillStyle = g; ctx.fill();
    for (var l = 0; l < 5; l++) {
      var y = poolY + (H - poolY) * l * 0.2, k = 1 - l * 0.17;
      ctx.beginPath();
      for (i = 0; i < PN; i++) ctx.lineTo(i * STEP, y - ph[i] * k + (l ? Math.sin(i * 0.13 * STEP / 7 + l * 2 + clock * 0.6) * 2.2 : 0));
      ctx.strokeStyle = P.rgba(l ? P.steel : P.line, l ? 0.6 - l * 0.1 : 0.95); ctx.lineWidth = l ? 1 : 1.6; ctx.stroke();
    }
    ctx.lineWidth = 2.2;
    for (i = 0; i < PN - 1; i++) {
      if (pd[i] < 0.04) continue;
      ctx.strokeStyle = P.rgba(P.accent, pd[i]);
      ctx.beginPath(); ctx.moveTo(i * STEP, poolY - ph[i]); ctx.lineTo((i + 1) * STEP, poolY - ph[i + 1]); ctx.stroke();
    }
  }

  function drawSplash() {
    for (var k = 0; k < DN; k++) {
      if (dl[k] <= 0) continue;
      ctx.fillStyle = P.rgba(da[k] ? P.accent : P.line, Math.min(1, dl[k] * 1.4) * 0.8);
      ctx.beginPath(); ctx.arc(dx[k], dy[k], 1.3, 0, 6.2832); ctx.fill();
    }
  }

  /* 状態をすべて宣言してから呼ぶ。P.fit はその場で一度コールバックを走らせる */
  ctx = P.fit(canvas, function (w, h) { W = w; H = h; layout(); });

  /* ---------------------------------------------------------- 操作 */
  var lastT2 = 0, moved = 0;
  function wheelAt(x, y) {
    for (var k = 0; k < wheels.length; k++) {
      var o = wheels[k], r = Math.hypot(x - o.cx, y - o.cy) / o.R;
      if (r > 0.15 && r < 1.35) return o;
    }
    return null;
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (activeId !== null) return;
    activeId = e.pointerId; px = e.clientX; py = e.clientY; moved = 0; grab = null; pourEnd = py;
    /* 指の真下のカップには、押した瞬間にまとめて水が入る */
    var b = underFinger(px, py - CH * wheels[0].R);
    if (b) { addDye(b, 1.6); b.o.glow[b.i] = 1; }
    if (py > poolY - 12) push(px, -260, 1);
    splash(px, py, 12, H * 0.22, true);
    SFX.play('spawn');
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId !== activeId) return;
    var now = performance.now(), x = e.clientX, y = e.clientY, step = Math.hypot(x - px, y - py);
    moved += step;
    var o = grab ? grab.o : wheelAt(x, y);
    if (grab) { var far = Math.hypot(x - o.cx, y - o.cy) / o.R; if (far > 1.6 || far < 0.1) { grab = null; o = null; } }
    if (o && moved > 8) {
      /* なぞった角度の速さで水車を回す。指を止めれば水車も止まる */
      var a = Math.atan2(x - o.cx, -(y - o.cy)), a0 = Math.atan2(px - o.cx, -(py - o.cy)), d = a - a0;
      if (d > Math.PI) d -= 6.2832; else if (d < -Math.PI) d += 6.2832;
      var w = Math.max(-5, Math.min(5, d / Math.max(0.008, (now - lastT2) / 1000) / o.ts));
      grab = { o: o, w: grab ? grab.w * 0.4 + w * 0.6 : w };
      SFX.play('move', 140);
    }
    if (y > poolY - 12) push(x, -Math.min(120, step * 6), 0.5);
    lastT2 = now; px = x; py = y;
  });
  function up(e) { if (e.pointerId === activeId) { activeId = null; grab = null; } }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  function readFlow() { flow = 0.8 + document.getElementById('k-flow').value / 100 * 1.1; }
  function readLeak() { leak = 0.04 + document.getElementById('k-leak').value / 100 * 0.1; }
  document.getElementById('k-flow').addEventListener('input', readFlow);
  document.getElementById('k-leak').addEventListener('input', readLeak);
  document.getElementById('k-still').addEventListener('click', function () {
    for (var k = 0; k < wheels.length; k++) { var o = wheels[k]; o.mass.fill(0); o.dye.fill(0); o.om = 0; o.th += (Math.random() - 0.5) * 0.2; }
    SFX.play('click');
  });
  /* 共有リンクから開いたとき、復元された値を拾う */
  readFlow(); readLeak();

  /* ---------------------------------------------------------- 回す */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));   /* 最初の数フレームは負になることがある */
    lastT = now; clock += dt;
    var i, k, n = Math.max(1, Math.ceil(dt * 120));
    /* 指が止まったまま水車の上にあるとき、なぞりの速さを 0 へ戻す */
    if (grab && now - lastT2 > 80) grab.w *= Math.pow(0.02, dt);

    if (activeId !== null) {
      var b = underFinger(px, py), fl = floorAt(py), ey = b ? b.y : fl;
      pourEnd = ey > pourEnd ? Math.min(ey, Math.max(py, pourEnd) + H * 1.6 * dt) : ey;
      if (b && pourEnd >= ey - 1) { addDye(b, 2.6 * b.w * dt); b.o.glow[b.i] = 1; SFX.play('ripple', 450); }
      if (!b && fl === poolY && pourEnd >= poolY - 1) push(px, -900 * dt, 3 * dt);
      if (Math.random() < dt * 40) splash(px, Math.min(pourEnd, poolY), 1, H * 0.12, true);
    }
    revCool -= dt;
    for (k = 0; k < wheels.length; k++) {
      var o = wheels[k];
      for (i = 0; i < n; i++) physics(o, dt / n);
      for (i = 0; i < N; i++) {
        o.glow[i] = Math.max(0, o.glow[i] - dt * 1.2);
        if (grab && grab.o === o) {
          var q = o.th + 6.2832 * i / N, near = 1 - Math.hypot(o.cx + Math.sin(q) * o.R - px, o.cy - Math.cos(q) * o.R - py) / (o.R * 0.7);
          if (near > 0) o.glow[i] = Math.max(o.glow[i], Math.min(1, near * 2));
        }
      }
      /* 向きが変わったら小さく鳴らす（数秒に 1 回まで） */
      var sg = o.om >= 0 ? 1 : -1;
      if (sg !== o.sign && Math.abs(o.om) > 0.02) { if (revCool <= 0) { SFX.play('tick'); revCool = 3; } o.sign = sg; }
    }
    if (dt > 0) water(dt);

    P.fill(ctx, W, H, 1);
    P.grid(ctx, W, H);
    for (k = 0; k < wheels.length; k++) drawStand(wheels[k]);
    for (k = 0; k < wheels.length; k++) drawThreads(wheels[k]);
    for (k = 0; k < wheels.length; k++) {
      var v = wheels[k];
      drawWheel(v);
      drawStream(v.cx, v.spout, v.end, v.R * 0.06 * (0.6 + flow * 0.3), P.line, 0.9);
    }
    drawPipes();
    if (activeId !== null) drawStream(px, py, Math.min(pourEnd, poolY), Math.max(6, H * 0.014), P.accent, 1);
    drawPool();
    drawSplash();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
<?php require_once __DIR__ . '/includes/sfx.php'; ?>
<?php require_once __DIR__ . '/includes/page-end.php'; ?>
</body>
</html>
