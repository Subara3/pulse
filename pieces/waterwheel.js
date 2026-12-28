/* WATERWHEEL — 上から水を受けて、右へ左へ決まった順番なしに回る 3 台の水車（マルカスの水車）。
   木の水車とガラスの器は 2D キャンバス、落ちる水としぶきは光の層（残像）、奥の明かりと池はシェーダー */
PULSE.piece('waterwheel', {
  pal: ['#03090b', '#0c2a2e', '#4a2a14', '#9a5a2c', '#e0a85c', '#4fd3cf', '#e6ffff', '#ffd66b'],
  look: { bloom: 0.85, thr: 0.6, grain: 0.035, vig: 0.36, trail: 0.78, emit: 0.35 },
  music: { mood: 'rain', touch: 'drop' },
  ink: true,
  tex: ['pool'],
  ctl: [
    { k: 'flow', label: 'FLOW', v: 0.5 },
    { k: 'leak', label: 'LEAK', v: 0.5 },
    { k: 'still', label: 'STILL', act: true }
  ],
  frag: `
uniform float uPoolY;
uniform vec2 uPool;      // 水面の表の 1 マスの幅（px）, マスの数
uniform vec3 uWheel[3];  // 中心 x, y, 半径
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 pl = texture(u_pool, vec2((xy.x / uPool.x + .5) / uPool.y, .5)).rg;
  float sy = uPoolY - pl.r;
  if (xy.y > sy) {
    /* 池: 深いほど暗く、水車が揺らいで映る */
    float dep = sat((xy.y - sy) / max(uRes.y - uPoolY, 1.));
    vec3 w = mix(uPal[1] * 1.7 + uPal[5] * .1, uPal[0] * 1.5, sat(dep * 1.15));
    vec2 m = vec2(xy.x + sn2(vec2(xy.x * .018, xy.y * .12 - uT * .45)) * 9. * (.3 + dep), 2. * uPoolY - xy.y - pl.r * 2.);
    for (int i = 0; i < 3; i++) {
      float d = length(m - uWheel[i].xy) / uWheel[i].z;
      w += uPal[3] * (.5 * smoothstep(.1, 0., abs(d - .94)) + .1 * smoothstep(1., .1, d)) * (1. - dep);
    }
    float gl = pow(sat(sn2(vec2(xy.x * .014 + uT * .05, xy.y * .22 - uT * .28))), 3.);
    w += uPal[5] * gl * .35 * (1. - dep * .7);
    vec3 top = mix(uPal[6], uPal[7], sat(pl.g * 1.5));
    w += top * (smoothstep(3., 0., xy.y - sy) * .7 + smoothstep(22., 0., xy.y - sy) * (.08 + pl.g * .5));
    return vec4(w, 1.);
  }
  /* 水車のうしろの明かりと、池の上の霧 */
  vec3 c = vec3(0.);
  for (int i = 0; i < 3; i++) {
    vec2 d = (xy - uWheel[i].xy) / uWheel[i].z;
    c += uPal[1] * .7 * exp(-dot(d, d) * .42) + uPal[5] * .05 * exp(-dot(d, d) * 1.4);
  }
  float mist = fbm2(vec2(p.x * 1.3 + uT * .025, p.y * 2.4 - uT * .01));
  c += uPal[5] * .09 * mist * smoothstep(uPoolY * .35, uPoolY, xy.y);
  vec2 f = xy - uPtr.xy;
  c += uPal[7] * exp(-dot(f, f) / 8000.) * uPtr.w * .08;
  return vec4(c, 0.);
}`,
  make: function (S) {
    var c = S.c, g = S.g, W = S.W, H = S.H;
    /* 水車は半径 1 の単位で解く。器は縁の 14 か所に吊ってあり、上の口から水を受け、底から少しずつ漏れる。
       重い側が下がって回るので、受ける・漏れるの釣り合いで回る向きが入れ替わる */
    var N = 14, CW = 0.19, CTOP = 0.07, CH = 0.27, G = 4, NU = 5, I0 = 1;
    var TN = 40, EMIT = 0.04, STEP = 7, DN = 420;
    var flow = 1.5, leak = 0.1, wheels = [], pipeY = 0, lowPipeY = 0, poolY = H * 0.9, GR = H;
    var PN = Math.ceil(W / STEP) + 2, ph = new Float32Array(PN), pv = new Float32Array(PN), pd = new Float32Array(PN), poolTex = new Float32Array(PN * 4);
    var dx = new Float32Array(DN), dy = new Float32Array(DN), dvx = new Float32Array(DN), dvy = new Float32Array(DN), dl = new Float32Array(DN), da = new Uint8Array(DN), dNext = 0;
    var act = null, pourEnd = 0, grab = null, moved = 0, revCool = 0, wheelU = new Float32Array(9);
    function readCtl() { flow = 0.8 + S.k.flow * 1.1; leak = 0.04 + S.k.leak * 0.1; }
    readCtl();

    function makeWheel(x, y, r, spout, th) {
      var o = { cx: x, cy: y, R: r, spout: spout, th: th, om: 0, ts: 0.8, end: spout, sign: 1, sway: 0, lom: 0,
        mass: new Float32Array(N), dye: new Float32Array(N), glow: new Float32Array(N),
        tx: new Float32Array(N * TN), ty: new Float32Array(N * TN), tvx: new Float32Array(N * TN), tvy: new Float32Array(N * TN),
        tw: new Float32Array(N * TN).fill(-1), head: 0, acc: 0, eom: 0, t: 0, phase: S.rand(0, 6.28), floor: poolY };
      return o;
    }
    function cupX(o, i) { return Math.sin(o.th + 6.2832 * i / N); }
    function cupTop(o, i) { return -Math.cos(o.th + 6.2832 * i / N) + CTOP; }
    /* 画面の (x, y) から真下に落ちる水が、最初に入る器 */
    function cupBelow(o, x, y, tol) {
      var lim = tol || CW, ux = (x - o.cx) / o.R, uy = (y - o.cy) / o.R, best = -1, bt = 1e9, bw = 0;
      for (var i = 0; i < N; i++) {
        var d = Math.abs(cupX(o, i) - ux), t = cupTop(o, i);
        if (d < lim && t > uy && t < bt) { bt = t; best = i; bw = Math.min(1, 0.4 + (lim - d) / (lim * 0.3)); }
      }
      return best < 0 ? null : { o: o, i: best, w: bw, y: o.cy + (bt + CH * 0.55) * o.R };
    }
    function underFinger(x, y) {
      var b = null;
      for (var k = 0; k < wheels.length; k++) { var q = cupBelow(wheels[k], x, y); if (q && (!b || q.y < b.y)) b = q; }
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
    function splash(x, y, n, sp, gold) {
      for (var q = 0; q < n; q++) {
        var k = dNext; dNext = (dNext + 1) % DN;
        var a = -1.57 + (Math.random() - 0.5) * 2.2, v = sp * (0.4 + Math.random() * 0.8);
        dx[k] = x; dy[k] = y; dvx[k] = Math.cos(a) * v; dvy[k] = Math.sin(a) * v; dl[k] = 1; da[k] = gold ? 1 : 0;
      }
    }
    function push(x, v, dye) {
      var q = x / STEP;
      for (var i = Math.max(1, Math.floor(q - 3)); i <= Math.min(PN - 2, q + 3); i++) {
        var e = Math.exp(-(i - q) * (i - q) * 0.4);
        pv[i] += v * e;
        if (dye) pd[i] = Math.min(1, pd[i] + dye * e);
      }
    }
    /* 漏れた水の糸・注ぎ口の水・池の波・しぶきを進める */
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
        /* 注ぎ口の水の先: 器が離れると、次の器まで落ちていく */
        var b = cupBelow(o, o.cx, o.spout, 0.24), ey = b ? b.y : o.floor;
        o.end = ey > o.end ? Math.min(ey, o.end + H * 0.9 * dt) : ey;
        if (Math.random() < dt * 26) splash(o.cx, o.end, 1, o.R * 0.55, false);
        if (!b && o.end >= poolY - 1) push(o.cx, -14, 0);
        var ac = (o.om - o.lom) / Math.max(dt, 0.001); o.lom = o.om;
        o.sway += (Math.max(-0.3, Math.min(0.3, -ac * 0.12 - o.om * 0.05)) - o.sway) * Math.min(1, dt * 4);
      }
      for (var r = 0; r < 2; r++) {
        for (i = 1; i < PN - 1; i++) pv[i] = (pv[i] + ((ph[i - 1] + ph[i + 1]) * 0.5 - ph[i]) * 260 * dt - ph[i] * 9 * dt) * (1 - 1.3 * dt);
        for (i = 1; i < PN - 1; i++) { ph[i] += pv[i] * dt; if (ph[i] > 16) ph[i] = 16; else if (ph[i] < -16) ph[i] = -16; }
        ph[0] = ph[1]; ph[PN - 1] = ph[PN - 2];
      }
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

    /* 並べ方: 横長は大きい 1 台の左右に小さい 2 台、縦長は上に 1 台・樋をはさんで下に 2 台 */
    (function layout() {
      var th = S.rand(0, 6.28), r, r2, x;
      if (W > H * 1.1) {
        pipeY = H * 0.035;
        r = Math.min(H * 0.305, W * 0.2);
        wheels.push(makeWheel(W * 0.5, H * 0.485, r, H * 0.485 - r * 1.34, th));
        r2 = Math.min(H * 0.225, (W * 0.5 - r * 1.25) / 2.45);
        x = Math.max(r * 1.22 + r2 * 1.25, W * 0.335);
        wheels.push(makeWheel(W * 0.5 - x, H * 0.565, r2, H * 0.565 - r2 * 1.4, th + 0.02));
        wheels.push(makeWheel(W * 0.5 + x, H * 0.565, r2, H * 0.565 - r2 * 1.4, th - 0.02));
      } else {
        pipeY = H * 0.03;
        r = Math.min(W * 0.385, H * 0.2);
        wheels.push(makeWheel(W * 0.5, H * 0.06 + r * 1.4, r, H * 0.06, th));
        lowPipeY = H * 0.09 + r * 2.85;
        wheels[0].floor = lowPipeY - Math.max(5, H * 0.012);   /* 上の水車の水は下の樋で受ける */
        r2 = Math.min(W * 0.2, (poolY - lowPipeY) / 3);
        var y2 = Math.min(poolY - r2 * 1.35, lowPipeY + r2 * 1.75);
        wheels.push(makeWheel(W * 0.25, y2, r2, y2 - r2 * 1.4, th + 0.02));
        wheels.push(makeWheel(W * 0.75, y2, r2, y2 - r2 * 1.4, th - 0.02));
      }
      /* 開いた瞬間から回っているように、先に回しておく */
      for (var k = 0; k < wheels.length; k++) {
        var o = wheels[k];
        for (var s = 0; s < 5200; s++) physics(o, 1 / 120);
        o.lom = o.om; o.sign = o.om >= 0 ? 1 : -1;
        wheelU.set([o.cx, o.cy, o.R], k * 3);
      }
      for (var q = 0; q < 60; q++) water(1 / 30);
    })();

    /* ------------------------------------------------------------ 描く */
    function bar(x, y, w, h) {
      var gr = c.createLinearGradient(x, y, x + (w > h ? 0 : w), y + (w > h ? h : 0));
      gr.addColorStop(0, S.mixc(4, 3, 0.2)); gr.addColorStop(0.35, S.col(3)); gr.addColorStop(1, S.mixc(2, 0, 0.35));
      c.fillStyle = gr; c.fillRect(x, y, w, h);
    }
    function pipes() {
      var t = Math.max(6, H * 0.014), big = wheels[0], a = wheels[1], b = wheels[2];
      function branch(o, from) {
        var hw = o.R * 0.075;
        bar(o.cx - hw * 0.8, from, hw * 1.6, o.spout - from - hw * 0.6);
        bar(o.cx - hw * 1.25, o.spout - hw * 0.8, hw * 2.5, hw * 0.8);
      }
      if (lowPipeY) { branch(a, lowPipeY); branch(b, lowPipeY); bar(-4, lowPipeY - t, W + 8, t * 2); branch(big, pipeY); }
      else { branch(a, pipeY); branch(b, pipeY); branch(big, pipeY); }
      bar(-4, pipeY - t, W + 8, t * 2);
    }
    function stand(o) {
      var R = o.R, y = o.floor + 8;
      for (var s = -1; s <= 1; s += 2) {
        c.beginPath();
        c.moveTo(o.cx - s * R * 0.04, o.cy); c.lineTo(o.cx + s * R * 0.06, o.cy);
        c.lineTo(o.cx + s * R * 0.64, y); c.lineTo(o.cx + s * R * 0.52, y);
        c.fillStyle = S.mixc(2, 0, s > 0 ? 0.45 : 0.25); c.fill();
      }
    }
    function wheel(o) {
      var R = o.R, cx = o.cx, cy = o.cy, i, q, s, k;
      var wg = c.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      wg.addColorStop(0, S.mixc(3, 4, 0.3)); wg.addColorStop(0.5, S.col(3)); wg.addColorStop(1, S.mixc(2, 0, 0.2));
      /* 輻: 影 → 木 → つや */
      c.lineCap = 'butt';
      for (k = 0; k < 3; k++) {
        c.beginPath();
        for (i = 0; i < N; i += 2) {
          q = o.th + 6.2832 * i / N; s = Math.sin(q); var co = -Math.cos(q), off = k === 0 ? R * 0.02 : k === 2 ? -R * 0.012 : 0;
          c.moveTo(cx + s * R * 0.1 + off, cy + co * R * 0.1 + off); c.lineTo(cx + s * R * 0.9 + off, cy + co * R * 0.9 + off);
        }
        c.strokeStyle = k === 0 ? 'rgba(0,0,0,0.4)' : k === 1 ? wg : S.col(4, 0.3);
        c.lineWidth = k === 2 ? R * 0.012 : R * 0.06; c.stroke();
      }
      c.strokeStyle = S.mixc(2, 3, 0.4); c.lineWidth = R * 0.04;
      c.beginPath(); c.arc(cx, cy, R * 0.48, 0, 6.2832); c.stroke();
      /* 縁の板 */
      c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = R * 0.15;
      c.beginPath(); c.arc(cx + R * 0.015, cy + R * 0.025, R * 0.94, 0, 6.2832); c.stroke();
      c.strokeStyle = wg; c.lineWidth = R * 0.14;
      c.beginPath(); c.arc(cx, cy, R * 0.94, 0, 6.2832); c.stroke();
      c.strokeStyle = S.mixc(2, 0, 0.3, 0.8); c.lineWidth = Math.max(1, R * 0.008);
      c.beginPath();
      for (i = 0; i < N * 2; i++) {
        q = o.th + 6.2832 * (i + 0.5) / (N * 2); s = Math.sin(q); co = -Math.cos(q);
        c.moveTo(cx + s * R * 0.875, cy + co * R * 0.875); c.lineTo(cx + s * R * 1.005, cy + co * R * 1.005);
      }
      c.stroke();
      c.strokeStyle = S.col(4, 0.55); c.lineWidth = Math.max(1, R * 0.01);
      c.beginPath(); c.arc(cx, cy, R * 1.008, 3.4, 5.2); c.stroke();
      c.strokeStyle = S.mixc(2, 0, 0.5); c.lineWidth = Math.max(1, R * 0.012);
      c.beginPath(); c.arc(cx, cy, R * 1.01, 0, 6.2832); c.moveTo(cx + R * 0.87, cy); c.arc(cx, cy, R * 0.87, 0, 6.2832); c.stroke();
      /* 軸 */
      var hg = c.createRadialGradient(cx - R * 0.04, cy - R * 0.05, R * 0.01, cx, cy, R * 0.14);
      hg.addColorStop(0, S.mixc(4, 6, 0.4)); hg.addColorStop(0.5, S.col(4)); hg.addColorStop(1, S.mixc(3, 0, 0.4));
      c.fillStyle = hg; c.beginPath(); c.arc(cx, cy, R * 0.14, 0, 6.2832); c.fill();
      c.fillStyle = S.mixc(2, 0, 0.5); c.beginPath(); c.arc(cx, cy, R * 0.045, 0, 6.2832); c.fill();
      for (i = 0; i < N; i++) cup(o, i);
    }
    /* 器: 縁の点から吊り下がり、勢いで少し揺れる */
    function cup(o, i) {
      var R = o.R, q = o.th + 6.2832 * i / N, hw = CW * R, top = CTOP * R, h = CH * R, lo = hw * 0.74;
      var full = 1 - Math.exp(-o.mass[i] / 1.1), dye = Math.min(1, o.dye[i] * 1.6), gl = o.glow[i];
      var x = o.cx + Math.sin(q) * R, y = o.cy - Math.cos(q) * R;
      function jar() {
        c.beginPath(); c.moveTo(-hw, top); c.lineTo(-lo, top + h * 0.86);
        c.quadraticCurveTo(-lo, top + h, -lo * 0.75, top + h); c.lineTo(lo * 0.75, top + h);
        c.quadraticCurveTo(lo, top + h, lo, top + h * 0.86); c.lineTo(hw, top);
      }
      c.save();
      c.translate(x, y);
      c.rotate(o.sway * (0.7 + 0.3 * Math.sin(i * 2.4)));
      c.strokeStyle = S.col(4, 0.9); c.lineWidth = Math.max(1, R * 0.009);
      c.beginPath(); c.moveTo(-hw, top); c.lineTo(0, 0); c.lineTo(hw, top); c.stroke();
      jar(); c.fillStyle = S.col(0, 0.5); c.fill();
      if (full > 0.02) {
        var wy = top + h - h * 0.92 * full, u = 1 - (wy - top) / h, ww = lo + (hw - lo) * u - 1.2;
        var tilt = -o.sway * ww * 0.9 + Math.sin(S.t * 3 + i * 1.7) * h * 0.025;
        c.beginPath(); c.moveTo(-ww, wy + tilt); c.quadraticCurveTo(0, wy - tilt * 0.3, ww, wy - tilt);
        c.lineTo(lo - 1.2, top + h * 0.86); c.quadraticCurveTo(lo - 1.2, top + h - 1, lo * 0.75, top + h - 1);
        c.lineTo(-lo * 0.75, top + h - 1); c.quadraticCurveTo(-lo + 1.2, top + h - 1, -lo + 1.2, top + h * 0.86);
        c.fillStyle = S.mixc(5, 7, dye, 0.78); c.fill();
        /* 水の上は明るく、底は暗く */
        var sg = c.createLinearGradient(0, wy, 0, top + h);
        sg.addColorStop(0, 'rgba(255,255,255,0.3)'); sg.addColorStop(0.35, 'rgba(255,255,255,0)'); sg.addColorStop(1, 'rgba(0,24,34,0.5)');
        c.fillStyle = sg; c.fill();
        c.strokeStyle = S.mixc(6, 7, dye * 0.6); c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(-ww, wy + tilt); c.quadraticCurveTo(0, wy - tilt * 0.3, ww, wy - tilt); c.stroke();
      }
      jar(); c.strokeStyle = S.mixc(6, 7, Math.max(gl, dye * 0.7), 0.5 + 0.45 * gl); c.lineWidth = 1.2 + gl * 1.4; c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.3)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(-hw * 0.7, top + h * 0.14); c.lineTo(-lo * 0.82, top + h * 0.7); c.stroke();
      c.fillStyle = S.col(4); c.beginPath(); c.arc(0, 0, Math.max(1.8, R * 0.02), 0, 6.2832); c.fill();
      c.restore();
      /* 器の水はうっすら光り、回ると弧の尾を引く */
      if (full > 0.05) g.dot(x, y + top + h * 0.62, hw * 1.2, dye > 0.05 ? S.mix(5, 7, dye) : S.pal[5], 0.012 + 0.03 * full + 0.05 * gl);
    }
    function threads(o) {
      var bot = (CTOP + CH) * o.R;
      for (var i = 0; i < N; i++) {
        var w = Math.min(1, o.mass[i] / 1.6);
        if (w < 0.03) continue;
        var dye = Math.min(1, o.dye[i] * 1.8), col = dye > 0.05 ? S.mix(5, 7, dye) : S.pal[5];
        var q = o.th + 6.2832 * i / N, lx = o.cx + Math.sin(q) * o.R, ly = o.cy - Math.cos(q) * o.R + bot;
        var wd = 1.4 + o.R * 0.024 * w, a = 0.05 + 0.1 * w;
        for (var j = 0; j < TN; j++) {
          var k = i * TN + (o.head - j + TN) % TN;
          if (o.tw[k] < 0) break;
          g.line(lx, ly, o.tx[k], o.ty[k], wd, col, a);
          lx = o.tx[k]; ly = o.ty[k];
        }
      }
    }
    /* 注がれる水: 太いぼんやりした筋・細い芯・流れ落ちる粒 */
    function stream(x, y0, y1, hw, col, a) {
      if (y1 - y0 < 2) return;
      g.line(x, y0, x, y1, hw * 2.4, col, a * 0.45, 1);
      g.line(x, y0, x, y1, hw * 0.8, S.pal[6], a);
      for (var k = 0; k < 7; k++) {
        var u = (S.t * 1.5 + k / 7) % 1;
        g.dot(x + Math.sin(k * 5.1 + S.t * 9) * hw * 0.35, y0 + u * u * (y1 - y0), hw * 0.9, S.pal[6], a * 1.3);
      }
    }
    function wheelAt(x, y) {
      for (var k = 0; k < wheels.length; k++) {
        var o = wheels[k], r = Math.hypot(x - o.cx, y - o.cy) / o.R;
        if (r > 0.15 && r < 1.35) return o;
      }
      return null;
    }

    return {
      frame: function (dt) {
        var i, k, o, n = Math.max(1, Math.ceil(dt * 120));
        if (act) {
          /* 指の下の器へ、金色の水が注がれる */
          var b = underFinger(act.x, act.y), fl = floorAt(act.y), ey = b ? b.y : fl;
          pourEnd = ey > pourEnd ? Math.min(ey, Math.max(act.y, pourEnd) + H * 1.6 * dt) : ey;
          if (b && pourEnd >= ey - 1) { addDye(b, 2.6 * b.w * dt); b.o.glow[b.i] = 1; }
          if (!b && fl === poolY && pourEnd >= poolY - 1) push(act.x, -900 * dt, 3 * dt);
          if (Math.random() < dt * 40) splash(act.x, Math.min(pourEnd, poolY), 1, H * 0.12, true);
          /* 水車の上をなぞっているあいだは、指の速さで水車を回す */
          if (grab) {
            var rx = act.x - grab.o.cx, ry = act.y - grab.o.cy, r2 = rx * rx + ry * ry, far = Math.sqrt(r2) / grab.o.R;
            if (far > 1.6 || far < 0.1) grab = null;
            else grab.w += (Math.max(-5, Math.min(5, (rx * act.vy - ry * act.vx) / r2 / grab.o.ts)) - grab.w) * Math.min(1, dt * 14);
          }
        }
        revCool -= dt;
        for (k = 0; k < wheels.length; k++) {
          o = wheels[k];
          for (i = 0; i < n; i++) physics(o, dt / n);
          for (i = 0; i < N; i++) {
            o.glow[i] = Math.max(0, o.glow[i] - dt * 1.2);
            if (grab && grab.o === o) {
              var q = o.th + 6.2832 * i / N, near = 1 - Math.hypot(o.cx + Math.sin(q) * o.R - act.x, o.cy - Math.cos(q) * o.R - act.y) / (o.R * 0.7);
              if (near > 0) o.glow[i] = Math.max(o.glow[i], Math.min(1, near * 2));
            }
          }
          /* 向きが変わったら小さく鳴らす（数秒に 1 回まで） */
          var sg = o.om >= 0 ? 1 : -1;
          if (sg !== o.sign && Math.abs(o.om) > 0.02) { if (revCool <= 0) { S.ping(o.cx, o.cy, 0.35); revCool = 3; } o.sign = sg; }
        }
        if (dt > 0) water(dt);

        for (k = 0; k < wheels.length; k++) stand(wheels[k]);
        for (k = 0; k < wheels.length; k++) {
          o = wheels[k];
          wheel(o);
          threads(o);
          stream(o.cx, o.spout, o.end, o.R * 0.06 * (0.6 + flow * 0.3), S.pal[5], 0.07);
        }
        pipes();
        if (act) stream(act.x, act.y, Math.min(pourEnd, poolY), Math.max(6, H * 0.014), S.pal[7], 0.1);
        for (k = 0; k < DN; k++) {
          if (dl[k] <= 0) continue;
          g.dot(dx[k], dy[k], 2.6, da[k] ? S.pal[7] : S.pal[6], Math.min(1, dl[k] * 1.4) * 0.22, 0.4);
        }
        for (i = 0; i < PN; i++) { poolTex[i * 4] = ph[i]; poolTex[i * 4 + 1] = pd[i]; }
        S.tex('pool', PN, 1, poolTex, { fmt: 'rgba32f', linear: true });
      },
      uniforms: function () { return { uPoolY: poolY, uPool: [STEP, PN], uWheel: wheelU }; },
      down: function (p) {
        if (act) return;
        act = p; moved = 0; grab = null; pourEnd = p.y;
        /* 指の真下の器には、押した瞬間にまとめて水が入る */
        var b = underFinger(p.x, p.y - CH * wheels[0].R);
        if (b) { addDye(b, 1.6); b.o.glow[b.i] = 1; }
        if (p.y > poolY - 12) push(p.x, -260, 1);
        splash(p.x, p.y, 12, H * 0.22, true);
      },
      drag: function (p) {
        if (act !== p) return;
        var step = Math.hypot(p.dx, p.dy);
        moved += step;
        if (!grab && moved > 8) { var o = wheelAt(p.x, p.y); if (o) grab = { o: o, w: o.om }; }
        if (p.y > poolY - 12) push(p.x, -Math.min(120, step * 6), 0.5);
      },
      up: function (p) { if (act === p) { act = null; grab = null; } },
      set: function (k) {
        if (k === 'still') {
          for (var q = 0; q < wheels.length; q++) { var o = wheels[q]; o.mass.fill(0); o.dye.fill(0); o.om = 0; o.th += S.rand(-0.1, 0.1); }
        } else readCtl();
      }
    };
  }
});
