/* PENDULUM — 二重振り子の束。ほぼ同じ角度から放した 32 本が、少しずつずれてばらばらに回る。
   腕は 2D キャンバス、先端の光の尾は光の層（残像）、目盛りの輪と奥の明かりはシェーダー */
PULSE.piece('pendulum', {
  pal: ['#05040d', '#17103a', '#3f6bff', '#a46bff', '#ff5fb8', '#ffd27a', '#fff6e0'],
  look: { bloom: 0.95, thr: 0.5, trail: 0.985, grain: 0.03, vig: 0.36, emit: 0.35 },
  music: { mood: 'night', touch: 'pluck' },
  ink: true,
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.3 },
    { k: 'spread', label: 'SPREAD', v: 0.15 },
    { k: 'again', label: 'AGAIN', act: true }
  ],
  frag: `
uniform vec2 uC;      // 支点（CSS px）
uniform float uL;     // 腕 1 本の長さ
uniform float uOpen;  // 束がどれだけばらけたか 0..1
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 q = (xy - uC) / uL;
  float d = length(q), a = atan(q.y, q.x);
  vec3 c = uPal[1] * (.5 * exp(-d * d * .3));
  c += uPal[2] * .07 * fbm2(p * 1.7 + vec2(uT * .013, -uT * .01)) * smoothstep(3.6, .6, d);
  /* 届く範囲の輪と、その外の目盛り */
  c += uPal[3] * smoothstep(.016, 0., abs(d - 2.)) * .3;
  c += uPal[2] * smoothstep(.012, 0., abs(d - 1.)) * .12;
  float k = fract(a / TAU * 72.), big = step(abs(fract(a / TAU * 12.) - .5), .5 - .5 / 6.) ;
  float len = mix(.12, .06, big);
  float tk = smoothstep(.1, .03, abs(k - .5)) * smoothstep(2.035, 2.045, d) * smoothstep(2.05 + len, 2.04 + len, d);
  c += mix(uPal[5], uPal[3], big) * tk * mix(.3, .16, big);
  /* ばらけるほど、奥の明かりが紫から桃へ移る */
  c += mix(uPal[2], uPal[4], uOpen) * .05 * exp(-abs(d - 1.4) * 1.6);
  float f = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 9000.) * uPtr.w;
  c += uPal[5] * f * .14;
  return vec4(c, 0.);
}`,
  make: function (S) {
    var c = S.c, g = S.g, W = S.W, H = S.H;
    var N = 32, G = 6.4;
    var L = Math.min(W * 0.245, H * 0.26), OX = W / 2, OY = H * 0.5;
    var t1 = new Float64Array(N), t2 = new Float64Array(N), w1 = new Float64Array(N), w2 = new Float64Array(N);
    var PX = new Float32Array(N), PY = new Float32Array(N);
    var tipCol = [], tipCss = [], i;
    for (i = 0; i < N; i++) {
      var u = i / (N - 1);
      tipCol.push(u < 0.5 ? S.mix(2, 3, u * 2) : S.mix(3, 4, u * 2 - 1));
      tipCss.push(u < 0.5 ? S.mixc(2, 3, u * 2) : S.mixc(3, 4, u * 2 - 1));
    }

    /* 同じ長さ・同じ重さの二重振り子。角度は真下から測る */
    var K1 = [0, 0], K2 = [0, 0], K3 = [0, 0], K4 = [0, 0];
    function acc(a1, a2, v1, v2, out) {
      var d = a1 - a2, den = 2 - Math.cos(2 * d);
      out[0] = (-3 * G * Math.sin(a1) - G * Math.sin(a1 - 2 * a2) - 2 * Math.sin(d) * (v2 * v2 + v1 * v1 * Math.cos(d))) / den;
      out[1] = (2 * Math.sin(d) * (2 * v1 * v1 + 2 * G * Math.cos(a1) + v2 * v2 * Math.cos(d))) / den;
    }
    function rk4(i, h) {
      var a1 = t1[i], a2 = t2[i], v1 = w1[i], v2 = w2[i];
      acc(a1, a2, v1, v2, K1);
      var b1 = v1 + K1[0] * h / 2, b2 = v2 + K1[1] * h / 2;
      acc(a1 + v1 * h / 2, a2 + v2 * h / 2, b1, b2, K2);
      var c1 = v1 + K2[0] * h / 2, c2 = v2 + K2[1] * h / 2;
      acc(a1 + b1 * h / 2, a2 + b2 * h / 2, c1, c2, K3);
      var d1 = v1 + K3[0] * h, d2 = v2 + K3[1] * h;
      acc(a1 + c1 * h, a2 + c2 * h, d1, d2, K4);
      t1[i] = a1 + h / 6 * (v1 + 2 * b1 + 2 * c1 + d1);
      t2[i] = a2 + h / 6 * (v2 + 2 * b2 + 2 * c2 + d2);
      w1[i] = v1 + h / 6 * (K1[0] + 2 * K2[0] + 2 * K3[0] + K4[0]);
      w2[i] = v2 + h / 6 * (K1[1] + 2 * K2[1] + 2 * K3[1] + K4[1]);
    }

    function spread() { return Math.pow(10, -5.5 + S.k.spread * 3.5); }
    function setAll(a1, a2) {
      var sp = spread();
      for (var i = 0; i < N; i++) {
        var e = (i - N / 2) * sp;
        t1[i] = a1 + e; t2[i] = a2 + e * 0.5; w1[i] = 0; w2[i] = 0;
      }
      PX.fill(NaN);
    }
    var STARTS = [[2.3, 2.9], [1.9, -2.6], [-2.5, 2.2], [2.7, 0.4], [-1.8, -3.0], [3.0, 1.6]], startI = 0;
    function fresh() {
      startI = (startI + 1 + Math.floor(Math.random() * (STARTS.length - 1))) % STARTS.length;
      var s = STARTS[startI];
      setAll(s[0] + S.rand(-0.1, 0.1), s[1] + S.rand(-0.1, 0.1));
    }

    /* 指のたどった道。i 本目は道を i×14px 戻った所を追うので、なぞると腕が扇のように後を引く */
    var held = null, linger = 0, HIST = 200, hx = new Float32Array(HIST), hy = new Float32Array(HIST), hn = 0;
    function pushHist(x, y) {
      if (hn > 0 && Math.hypot(x - hx[hn - 1], y - hy[hn - 1]) < 2) return;
      if (hn === HIST) { hx.copyWithin(0, 1); hy.copyWithin(0, 1); hn--; }
      hx[hn] = x; hy[hn] = y; hn++;
    }
    function ik(i, x, y) {
      var dx = x - OX, dy = y - OY, d = Math.hypot(dx, dy);
      d = Math.max(L * 0.1, Math.min(L * 1.98, d));
      var phi = Math.atan2(dx, dy), al = Math.acos(d / (2 * L)), e = (i - N / 2) * spread();
      t1[i] = phi + al + e; t2[i] = phi - al + e * 0.5; w1[i] = 0; w2[i] = 0;
    }
    function follow() {
      pushHist(held.x, held.y);
      var j = hn - 1, run = 0, want, cx = hx[j], cy = hy[j];
      for (var i = 0; i < N; i++) {
        want = i * 14;
        while (j > 0) {
          var seg = Math.hypot(hx[j] - hx[j - 1], hy[j] - hy[j - 1]);
          if (run + seg >= want) { var t = seg > 0 ? (want - run) / seg : 0; cx = hx[j] + (hx[j - 1] - hx[j]) * t; cy = hy[j] + (hy[j - 1] - hy[j]) * t; break; }
          run += seg; j--; cx = hx[j]; cy = hy[j];
        }
        if (j === 0 && run < want) {
          /* 道が足りない分は、指のまわりに渦の形で散らす（押しただけでも開く） */
          var ga = i * 2.39996, gr = 56 * Math.sqrt((want - run) / (N * 14));
          cx = hx[0] + Math.cos(ga) * gr; cy = hy[0] + Math.sin(ga) * gr;
        }
        ik(i, cx, cy);
      }
    }

    var phase = 'run', runT = 0, fade = 1, open = 0, hot = 0;
    setAll(2.3, 2.9);
    /* 最初の数秒は 1 本に見えるだけなので、少し進めた所から始める */
    for (var s0 = 0; s0 < 300; s0++) for (i = 0; i < N; i++) rk4(i, 0.01);

    return {
      frame: function (dt) {
        var i;
        if (held) follow();
        else if (linger > 0) linger -= dt;
        else {
          var sub = 6, h = dt * (0.35 + S.k.speed * 1.1) / sub;
          for (var s = 0; s < sub; s++) for (i = 0; i < N; i++) rk4(i, h);
          runT += dt;
          /* 30 秒ほどで静かに消えて、別の角度から始め直す */
          if (phase === 'run' && runT > 30) phase = 'out';
          if (phase === 'out') { fade -= dt * 0.6; if (fade <= 0) { fade = 0; fresh(); phase = 'in'; S.ping(OX, OY, 0.3); } }
          if (phase === 'in') { fade += dt * 0.8; if (fade >= 1) { fade = 1; phase = 'run'; runT = 0; } }
        }
        hot = Math.max(0, hot - dt * 0.5);

        /* 先端がどれだけ散ったか。重なっているあいだは 1 本ずつを暗くして、白く飛ばさない */
        var mx = 0, my = 0, vs = 0;
        for (i = 0; i < N; i++) { mx += Math.sin(t1[i]) + Math.sin(t2[i]); my += Math.cos(t1[i]) + Math.cos(t2[i]); }
        mx /= N; my /= N;
        for (i = 0; i < N; i++) {
          var ex = Math.sin(t1[i]) + Math.sin(t2[i]) - mx, ey = Math.cos(t1[i]) + Math.cos(t2[i]) - my;
          vs += ex * ex + ey * ey;
        }
        var q = Math.min(1, Math.sqrt(vs / N) / 0.9);
        open += (q - open) * Math.min(1, dt * 3);
        var la = (0.07 + 0.6 * open) * fade;

        c.lineCap = 'round'; c.lineJoin = 'round';
        c.lineWidth = Math.max(1.2, L * 0.011);
        c.strokeStyle = S.col(5, (0.14 + 0.1 * open) * fade);
        for (i = 0; i < N; i++) {
          var x1 = OX + Math.sin(t1[i]) * L, y1 = OY + Math.cos(t1[i]) * L;
          var x2 = x1 + Math.sin(t2[i]) * L, y2 = y1 + Math.cos(t2[i]) * L;
          c.beginPath(); c.moveTo(OX, OY); c.lineTo(x1, y1); c.lineTo(x2, y2); c.stroke();
          var px = PX[i], py = PY[i];
          if (px === px) {
            var sp = Math.hypot(x2 - px, y2 - py);
            /* 止まっている先端は描かない（残像の中で積もって白く飛ぶ） */
            if (sp > 0.3 && sp < L * 1.2) {
              g.seg(px, py, x2, y2, 3, tipCol[i], Math.min(la, la * (0.3 + sp * 0.12)));
              g.seg(px, py, x2, y2, 16, tipCol[i], la * 0.06, 1);
            }
          }
          PX[i] = x2; PY[i] = y2;
        }
        /* ひじと先端のおもり */
        c.fillStyle = S.col(5, (0.3 + 0.4 * open) * fade);
        c.beginPath();
        for (i = 0; i < N; i++) {
          x1 = OX + Math.sin(t1[i]) * L; y1 = OY + Math.cos(t1[i]) * L;
          c.moveTo(x1 + 3, y1); c.arc(x1, y1, 3, 0, 6.283);
        }
        c.fill();
        var br = Math.max(4, L * 0.028) + hot * 2;
        for (i = 0; i < N; i++) {
          c.fillStyle = tipCss[i].replace(',1)', ',' + (0.35 + 0.55 * open) * fade + ')');
          c.beginPath(); c.arc(PX[i], PY[i], br, 0, 6.283); c.fill();
        }
        c.fillStyle = S.col(6, (0.25 + 0.6 * open) * fade);
        c.beginPath();
        for (i = 0; i < N; i++) { c.moveTo(PX[i] + br * 0.4, PY[i]); c.arc(PX[i], PY[i], br * 0.4, 0, 6.283); }
        c.fill();
        /* 支点の金具 */
        var pr = Math.max(7, L * 0.045), pg = c.createRadialGradient(OX - pr * 0.3, OY - pr * 0.3, pr * 0.1, OX, OY, pr);
        pg.addColorStop(0, S.col(6)); pg.addColorStop(0.45, S.col(5)); pg.addColorStop(1, S.mixc(5, 0, 0.7));
        c.fillStyle = pg; c.beginPath(); c.arc(OX, OY, pr, 0, 6.283); c.fill();
        if (held) g.dot(held.x, held.y, 70, S.pal[5], 0.006);
      },
      uniforms: function () { return { uC: [OX, OY], uL: L, uOpen: open }; },
      down: function (p) {
        if (held) return;
        held = { id: p.id, x: p.x, y: p.y }; hn = 0; hot = 1; fade = 1; phase = 'run'; runT = 0;
        follow();
      },
      drag: function (p) { if (held && held.id === p.id) { held.x = p.x; held.y = p.y; } },
      /* 放してもすぐには落とさず、ひと呼吸その形で止めてから落とす */
      up: function (p) { if (held && held.id === p.id) { held = null; linger = 0.45; } },
      set: function (k) { if (k === 'again') { fresh(); fade = 1; phase = 'run'; runT = 0; } }
    };
  }
});
