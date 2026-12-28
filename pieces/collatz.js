/* COLLATZ — 数が 1 へ下りていく道を束ねると、海藻の林になる。水は シェーダー、枝と光の粒は光の層 */
PULSE.piece('collatz', {
  /*     0 地      1 深い水    2 海藻の緑  3 黄緑     4 金       5 白       6 水の青緑 */
  pal: ['#01070a', '#052229', '#146046', '#a6e048', '#ffd35e', '#eefff4', '#1c96a0'],
  look: { bloom: 0.85, thr: 0.62, grain: 0.035, vig: 0.42 },
  music: { mood: 'deep', touch: 'drop' },
  ctl: [
    { k: 'sway', label: 'SWAY', v: 0.5 },
    { k: 'fall', label: 'FALL', v: 0.45 },
    { k: 'regrow', label: 'REGROW', act: true }
  ],
  frag: `
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 上から斜めに差す光の筋 */
  float sx = p.x + p.y * .42;
  float n = fbm2(vec2(sx * 2.4 + uT * .025, uT * .04)) * .65 + .35 * n2(vec2(sx * 9. - uT * .05, 3.));
  float ray = smoothstep(.42, .78, n) * smoothstep(1.15, -.9, p.y);
  vec3 c = uPal[6] * ray * .3;
  c += uPal[6] * .22 * exp(-uv.y * 3.2);                                   // 水面に近いほど明るい
  c += uPal[1] * .5 * fbm2(p * 1.4 + vec2(uT * .02, -uT * .012)) * uv.y;  // 底のもや
  vec2 d = xy - uPtr.xy;
  c += uPal[3] * uPtr.w * .1 * exp(-dot(d, d) / 15000.);
  return vec4(c, 0.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, pal = S.pal, TAU = Math.PI * 2;
    var unit = Math.max(0.75, Math.min(1.6, Math.min(W, H) / 720));

    /* 1 から n までの道を逆向きにたどると、どの道も 1 を根にした 1 本の木に合流する */
    var NMAX = W * H > 500000 ? 5000 : 3000;
    var index = new Map(), val = [], par = [], dep = [];
    function addNode(v, p) { var i = val.length; val.push(v); par.push(p); dep.push(p < 0 ? 0 : dep[p] + 1); index.set(v, i); return i; }
    addNode(1, -1);
    for (var n = 2; n <= NMAX; n++) {
      if (index.has(n)) continue;
      var chain = [], v = n;
      while (!index.has(v)) { chain.push(v); v = (v % 2 === 0) ? v / 2 : 3 * v + 1; }
      var p0 = index.get(v);
      for (var c = chain.length - 1; c >= 0; c--) p0 = addNode(chain[c], p0);
    }
    var M = val.length, i;
    var parent = Int32Array.from(par), depth = Int32Array.from(dep), odd = new Uint8Array(M);
    for (i = 0; i < M; i++) odd[i] = val[i] % 2;
    index = val = par = dep = null;
    /* その枝を通る数の多さ（太さと色に使う） */
    var weight = new Float32Array(M), kids = new Int32Array(M), thick = new Float32Array(M), maxDepth = 0;
    for (i = M - 1; i > 0; i--) { weight[i] += 1; weight[parent[i]] += weight[i]; kids[parent[i]]++; if (depth[i] > maxDepth) maxDepth = depth[i]; }
    weight[0] += 1;
    var leaves = [];
    for (i = 0; i < M; i++) { thick[i] = Math.log(weight[i]) / Math.log(M); if (!kids[i] && i) leaves.push(i); }

    var X = new Float32Array(M), Y = new Float32Array(M), A = new Float32Array(M);
    var SX = new Float32Array(M), SY = new Float32Array(M), NEAR = new Float32Array(M), lit = new Float32Array(M);
    var ea = 0.15, oa = -0.272, base = 0, baseTo = 0;
    var reveal = 92, mode = 0, wait = 0;   // mode: 0=伸びる 1=待つ 2=縮む

    function layout(b, t, sw, rv) {
      X[0] = 0; Y[0] = 0; A[0] = b;
      for (var i = 1; i < M; i++) {
        var p = parent[i], d = depth[i];
        if (d > rv + 1) { X[i] = X[p]; Y[i] = Y[p]; A[i] = A[p]; continue; }
        /* 偶数で少し右へ、奇数で大きく左へ曲がる。根元から先へ、波が伝わるように揺らす */
        var a = A[p] + (odd[i] ? oa : ea) + sw * (Math.sin(t * 0.55 - d * 0.075) + 0.5 * Math.sin(t * 0.31 - d * 0.19 + 2));
        var len = rv - d + 1; if (len > 1) len = 1; else if (len < 0) len = 0;
        A[i] = a; X[i] = X[p] + Math.cos(a) * len; Y[i] = Y[p] + Math.sin(a) * len;
      }
    }
    /* 画面にいちばん大きく収まり、根が下のほうに来る向きを選ぶ */
    function pickBase() {
      layout(0, 0, 0, 1e9);
      var best = 0, bs = -1;
      for (var q = 0; q < 36; q++) {
        var th = q / 36 * TAU, cs = Math.cos(th), sn = Math.sin(th), x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        for (var i = 0; i < M; i += 2) {
          var x = X[i] * cs - Y[i] * sn, y = X[i] * sn + Y[i] * cs;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
        var s = Math.min(W * 0.9 / (x1 - x0), H * 0.86 / (y1 - y0));
        var rootY = -(y0 + y1) / 2 * s;            // 根の高さ（画面の中心から）
        if (rootY < H * 0.12) s *= 0.6;
        if (s > bs) { bs = s; best = th; }
      }
      return best;
    }
    base = baseTo = pickBase();

    var view = { cx: 0, cy: 0, s: 4, init: false };
    function fitView(dt) {
      var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (var i = 0; i < M; i += 2) {
        if (depth[i] > reveal) continue;
        if (X[i] < x0) x0 = X[i]; if (X[i] > x1) x1 = X[i];
        if (Y[i] < y0) y0 = Y[i]; if (Y[i] > y1) y1 = Y[i];
      }
      var s = Math.min(W * 0.94 / Math.max(10, x1 - x0), H * 0.9 / Math.max(10, y1 - y0));
      var k = view.init ? Math.min(1, dt * 0.9) : 1;
      view.init = true;
      view.s += (s - view.s) * k; view.cx += ((x0 + x1) / 2 - view.cx) * k; view.cy += ((y0 + y1) / 2 - view.cy) * k;
    }

    /* 指。近くの枝の束が指のほうへ寄る */
    var holds = [];
    function held(id) { for (var q = 0; q < holds.length; q++) if (holds[q].id === id && holds[q].on) return holds[q]; return null; }
    function nearest(x, y) {
      var best = -1, bd = 120 * 120;
      for (var i = 1; i < M; i++) {
        if (depth[i] > reveal) continue;
        var dx = SX[i] - x, dy = SY[i] - y, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = i; }
      }
      return best;
    }
    /* 枝を根まで下りていく光の粒 */
    var BN = 90, bnode = new Int32Array(BN).fill(-1), bu = new Float32Array(BN), bsp = new Float32Array(BN), bi = 0;
    function bead(node) { bnode[bi] = node; bu[bi] = 0; bsp[bi] = 26 + Math.random() * 22; bi = (bi + 1) % BN; }
    var beadAcc = 0, rootGlow = 0, pingT = 0;
    /* 水に浮かぶ細かい粒 */
    var PN = 80, px = new Float32Array(PN), py = new Float32Array(PN), pz = new Float32Array(PN);
    for (i = 0; i < PN; i++) { px[i] = Math.random() * W; py[i] = Math.random() * H; pz[i] = Math.random(); }
    var col = [0, 0, 0], back = [pal[6][0] * 0.55, pal[6][1] * 0.55, pal[6][2] * 0.55];

    return {
      frame: function (dt) {
        var q, h, k;
        /* 伸びきったらしばらく揺れ、根元まで縮んで、少し違う形でまた伸びる */
        if (mode === 0) { reveal += dt * 3.2; if (reveal > maxDepth + 2) { mode = 1; wait = 45; } }
        else if (mode === 1) { wait -= dt; if (wait < 0) mode = 2; }
        else {
          reveal -= dt * 16;
          if (reveal < 22) { mode = 0; ea = 0.15 + S.rand(-0.022, 0.022); oa = -0.272 + S.rand(-0.03, 0.03); baseTo = pickBase(); }
        }
        var db = Math.atan2(Math.sin(baseTo - base), Math.cos(baseTo - base));
        base += db * Math.min(1, dt * 0.8);
        layout(base, S.t, 0.0015 + S.k.sway * 0.011, reveal);
        fitView(dt);

        for (q = holds.length - 1; q >= 0; q--) {
          h = holds[q];
          h.e += ((h.on ? 1 : 0) - h.e) * Math.min(1, dt * (h.on ? 8 : 1.6));
          if (!h.on && h.e < 0.01) holds.splice(q, 1);
        }
        var vs = view.s, R2 = 130 * 130 * unit * unit, x, y, nr;
        for (i = 0; i < M; i++) {
          x = W / 2 + (X[i] - view.cx) * vs; y = H / 2 + (Y[i] - view.cy) * vs; nr = 0;
          for (q = 0; q < holds.length; q++) {
            h = holds[q];
            var dx = h.x - x, dy = h.y - y, d2 = dx * dx + dy * dy;
            if (d2 < R2 * 5) {
              var e = Math.exp(-d2 / R2) * h.e;
              x += dx * 0.45 * e; y += dy * 0.45 * e;
              nr = Math.max(nr, Math.exp(-d2 / (R2 * 1.8)) * h.e);
            }
          }
          SX[i] = x; SY[i] = y; NEAR[i] = nr;
        }
        /* 触れた枝から根元までの道が光り、そこから光の粒が下りていく */
        for (q = 0; q < holds.length; q++) {
          h = holds[q];
          if (!h.on) continue;
          var nd = nearest(h.x, h.y);
          if (nd < 0) continue;
          for (k = nd; k > 0; k = parent[k]) if (lit[k] < 0.85) lit[k] = 0.85;
          h.acc += dt;
          if (h.acc > 0.11) { h.acc = 0; bead(nd); }
        }
        beadAcc += dt * (0.5 + S.k.fall * 9);
        while (beadAcc > 1) { beadAcc -= 1; k = leaves[Math.floor(Math.random() * leaves.length)]; if (depth[k] <= reveal) bead(k); }

        /* 奥の林: 同じ枝を左右逆に大きく、ぼかして置く */
        var zs = 1.45, ox = W / 2 + Math.sin(S.t * 0.07) * 12, oy = H * 0.56, wz = Math.max(0.95, Math.min(2.4, vs / 4.5)) * unit;
        for (i = 1; i < M; i++) {
          if (depth[i] > reveal + 1 || thick[i] < 0.12) continue;
          k = parent[i];
          g.line(ox - (SX[k] - W / 2) * zs, oy + (SY[k] - H / 2) * zs, ox - (SX[i] - W / 2) * zs, oy + (SY[i] - H / 2) * zs, (3 + 9 * thick[i]) * wz, back, 0.07, 1);
        }
        /* 手前の林。太い幹は深い緑、細い枝先は黄緑に光る */
        var fall = Math.exp(-dt * 2.4), t = S.t;
        for (i = 1; i < M; i++) {
          var li = lit[i];
          if (li > 0.003) lit[i] = li * fall;
          var d = depth[i];
          if (d > reveal + 1) continue;
          k = parent[i];
          var th = thick[i], thin = 1 - th; thin *= thin;
          var sh = (0.8 + 0.2 * Math.sin(d * 0.12 - t * 1.0)) * (0.5 + 0.8 * thin) * (1 + NEAR[i] * 1.2);
          col[0] = (pal[2][0] + (pal[3][0] - pal[2][0]) * thin) * sh + pal[4][0] * li * 2.2;
          col[1] = (pal[2][1] + (pal[3][1] - pal[2][1]) * thin) * sh + pal[4][1] * li * 2.2;
          col[2] = (pal[2][2] + (pal[3][2] - pal[2][2]) * thin) * sh + pal[4][2] * li * 2.2;
          g.bar(SX[k], SY[k], SX[i], SY[i], (1.5 + 7 * th * Math.sqrt(th) + li * 1.6 + NEAR[i] * 0.8) * wz, col, 1);
          if (!kids[i] && d <= reveal) g.dot(SX[i], SY[i], 3.2 * wz, pal[3], 0.36 + 0.26 * Math.sin(t * 1.3 + i));
        }
        /* 光の粒 */
        rootGlow *= Math.exp(-dt * 1.6); pingT += dt;
        for (q = 0; q < BN; q++) {
          var bn = bnode[q];
          if (bn < 0) continue;
          bu[q] += dt * bsp[q];
          while (bu[q] >= 1 && bn > 0) { bu[q] -= 1; bn = parent[bn]; lit[bn] = Math.max(lit[bn], 0.7); }
          if (bn <= 0 || depth[bn] > reveal + 1) {
            if (bn === 0) { rootGlow = Math.min(1.5, rootGlow + 0.5); if (pingT > 3.5) { pingT = 0; S.ping(SX[0], SY[0], 0.3); } }
            bnode[q] = -1; continue;
          }
          bnode[q] = bn; k = parent[bn];
          x = SX[bn] + (SX[k] - SX[bn]) * bu[q]; y = SY[bn] + (SY[k] - SY[bn]) * bu[q];
          g.dot(x, y, 13 * unit, pal[4], 0.22); g.dot(x, y, 3.6 * unit, pal[5], 1, 0.4);
        }
        /* 根（1）は、粒が着くたびに明るくなる */
        g.dot(SX[0], SY[0], 30 * unit, pal[4], 0.12 + 0.2 * rootGlow); g.dot(SX[0], SY[0], 6 * unit, pal[5], 0.7 + 0.2 * rootGlow, 0.4);
        /* 浮かぶ粒 */
        for (i = 0; i < PN; i++) {
          var z = 0.4 + pz[i];
          py[i] -= dt * 9 * z; px[i] += dt * (6 * z + 5 * Math.sin(t * 0.4 + i));
          if (py[i] < -10) { py[i] = H + 10; px[i] = Math.random() * W; }
          if (px[i] > W + 10) px[i] = -10;
          g.dot(px[i], py[i], (1.2 + 2.2 * pz[i]) * unit, pal[i % 4 === 0 ? 5 : 6], (0.16 + 0.2 * Math.sin(t * 0.9 + i * 1.7)) * (0.5 + 0.5 * pz[i]) + 0.1);
        }
        for (q = 0; q < holds.length; q++) g.dot(holds[q].x, holds[q].y, 50 * unit, pal[3], 0.07 * holds[q].e);
      },
      down: function (p) { holds.push({ id: p.id, x: p.x, y: p.y, e: 0, on: true, acc: 1 }); if (holds.length > 6) holds.shift(); },
      drag: function (p) { var h = held(p.id); if (h) { h.x = p.x; h.y = p.y; } },
      up: function (p) { var h = held(p.id); if (h) h.on = false; },
      set: function (k) { if (k === 'regrow') { mode = 2; } }
    };
  }
});
