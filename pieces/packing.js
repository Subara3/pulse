/* CIRCLE PACKING — すき間に生まれた円が、隣に触れるまでふくらむ。円は JS で動かし、焼けたガラス玉の質感は シェーダー で描く */
PULSE.piece('packing', {
  pal: ['#070305', '#1b070d', '#4c102c', '#bb2130', '#ff6c1f', '#ffc44a', '#fff3d2'],
  look: { bloom: 0.9, thr: 0.74, grain: 0.035, vig: 0.36 },
  music: { mood: 'warm', touch: 'mallet' },
  tex: ['circ'],
  ctl: [
    { k: 'pace', label: 'PACE', v: 0.4 },
    { k: 'size', label: 'SIZE', v: 0.5 }
  ],
  /* 粗いマス目ごとに、近い円を 4 つ選んでおく（本番の絵はその 4 つだけを調べる） */
  sims: [{
    name: 'near', scale: 0.25, max: 480, filter: 'nearest',
    frag: `
uniform float uN;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec4 best = vec4(1e9), idx = vec4(0.);
  int n = int(uN);
  for (int i = 0; i < 448; i++) {
    if (i >= n) break;
    vec4 c = texelFetch(u_circ, ivec2(i, 0), 0);
    float d = length(xy - c.xy) - c.z, f = float(i);
    if (d < best.x) { best = vec4(d, best.xyz); idx = vec4(f, idx.xyz); }
    else if (d < best.y) { best.yzw = vec3(d, best.yz); idx.yzw = vec3(f, idx.yz); }
    else if (d < best.z) { best.zw = vec2(d, best.z); idx.zw = vec2(f, idx.z); }
    else if (d < best.w) { best.w = d; idx.w = f; }
  }
  return idx;
}`
  }],
  frag: `
/* 熱さ → 色。冷めるにつれて白 → 黄 → 橙 → 赤 → 葡萄色 */
vec3 heat(float t) {
  vec3 c = mix(uPal[2], uPal[3], smoothstep(.03, .3, t));
  c = mix(c, uPal[4], smoothstep(.26, .56, t));
  c = mix(c, uPal[5], smoothstep(.54, .86, t));
  return mix(c, uPal[6], smoothstep(.9, 1.3, t));
}
const vec2 Ld = vec2(-.6, -.8);
/* 玉 1 つ。rgb=色, a=覆っている割合 */
vec4 ball(int i, vec2 xy) {
  vec4 a = texelFetch(u_circ, ivec2(i, 0), 0), b = texelFetch(u_circ, ivec2(i, 1), 0);
  vec2 d = xy - a.xy;
  float l = length(d), sd = l - a.z, T = a.w;
  if (sd > 1. || a.z < .5) return vec4(0.);
  vec3 hc = heat(T);
  vec2 q = d / a.z, qn = d / max(l, 1e-3);
  float rr = min(l / a.z, 1.), z = sqrt(1. - rr * rr);
  float big = smoothstep(5., 22., a.z);
  /* 玉の中: 芯ほど明るく、ゆっくり動くむらがある */
  float mot = fbm2(q * 1.6 + b.x * 31. + vec2(uT * .025, -uT * .018));
  float body = (.2 + .8 * pow(z, 1.3)) * mix(1., .55 + .9 * mot, big);
  vec3 col = hc * body * (.42 + T * .62 + T * T * T * .36);
  /* ガラスの縁の照り返しと、左上のつや */
  float fres = pow(1. - z, 2.4), lit = max(dot(qn, Ld), 0.);
  col += mix(hc, uPal[6], .45) * fres * (.2 + 1.0 * lit) * (.45 + T);
  col *= 1. - .6 * smoothstep(.72, 1., rr) * max(dot(qn, -Ld), 0.);
  vec2 hq = q - Ld * .5;
  col += uPal[6] * exp(-dot(hq, hq) / .026) * (.3 + .55 * T) * big;
  col += uPal[5] * b.y * (.4 + .6 * z) * .45;          // 生まれた瞬間・押されている間の光
  return vec4(col, sat(.5 - sd));
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec4 id = texture(u_near, uv);
  vec3 spill = vec3(0.);
  float s1 = 1e9, s2 = 1e9;
  int i1 = -1, i2 = -1;
  /* 候補の 4 つから、この画素でいちばん内側にいる円と、その次を選ぶ */
  for (int j = 0; j < 4; j++) {
    int i = int(id[j] + .5);
    vec4 a = texelFetch(u_circ, ivec2(i, 0), 0);
    if (a.z < .5) continue;
    float sd = length(xy - a.xy) - a.z;
    spill += heat(a.w) * a.w * a.w * exp(-max(sd, 0.) / min(5. + a.z * .14, 10.));   // すき間にもれる灯り
    if (sd < s1) { s2 = s1; i2 = i1; s1 = sd; i1 = i; }
    else if (sd < s2) { s2 = sd; i2 = i; }
  }
  vec3 c = vec3(0.);
  float cov = 0.;
  if (i2 >= 0 && i2 != i1) { vec4 t = ball(i2, xy); c = t.rgb * t.a; cov = t.a; }
  if (i1 >= 0) { vec4 t = ball(i1, xy); c = mix(c, t.rgb, t.a); cov = max(cov, t.a); }
  return vec4(c + spill * .13 * (1. - cov), cov);
}`,
  make: function (S) {
    var W = S.W, H = S.H, NMAX = 440;
    var unit = Math.max(0.6, Math.min(1.25, Math.min(W, H) / 720));
    var cs = [], held = {}, data = new Float32Array(NMAX * 8), ping = 0;

    function rmax() { var u = Math.random(); return (12 + 175 * Math.pow(u, 1.8) * (0.45 + S.k.size * 1.1)) * unit; }
    function life() { return S.rand(16, 46); }
    /* 計算用の写し（型付き配列）。RS は育つ先まで含めた半径 */
    var CAP = NMAX + 16, X = new Float32Array(CAP), Y = new Float32Array(CAP), R = new Float32Array(CAP), RS = new Float32Array(CAP);
    var L = new Float32Array(CAP), G = new Float32Array(CAP), HD = new Uint8Array(CAP), ord = new Uint16Array(CAP), hitI = -1;
    function put(i) { var c = cs[i]; X[i] = c.x; Y[i] = c.y; R[i] = c.r; RS[i] = c.r > c.rm ? c.r : c.rm; HD[i] = c.held ? 1 : 0; }
    function sync() { for (var i = 0; i < cs.length; i++) put(i); }
    /* (x, y) から、いちばん近い円の縁までの距離（中なら負）。その円の番号は hitI に入る */
    function gapAt(x, y, now) {
      var g = 1e9, rad = now ? R : RS, n = cs.length;
      hitI = -1;
      for (var i = 0; i < n; i++) {
        var dx = x - X[i], dy = y - Y[i], d = Math.sqrt(dx * dx + dy * dy) - rad[i];
        if (d < g) { g = d; hitI = i; }
      }
      return g;
    }
    function add(x, y, r, age) {
      var c = { x: x, y: y, r: r, rm: rmax(), age: 0, life: life(), seed: Math.random(), flash: 1, held: false, dying: false, gap: 0 };
      if (age) { c.age = c.life * age; c.flash = 0; }
      if (cs.length >= CAP) return cs[Math.max(0, hitI)];
      cs.push(c); put(cs.length - 1);
      return c;
    }
    /* はじめから詰まった状態にしておく */
    (function fill() {
      for (var k = 0; k < 5200 && cs.length < NMAX - 60; k++) {
        var x = S.rand(-20, W + 20), y = S.rand(-20, H + 20), g = gapAt(x, y);
        if (g < 3.5 * unit) continue;
        var c = add(x, y, 2, Math.random() * 0.92);
        c.r = c.rm = Math.min(c.rm, g); put(cs.length - 1);
      }
    })();

    return {
      frame: function (dt) {
        var pace = 0.35 + S.k.pace * 1.7, n = cs.length, i, j, a, b;
        /* となりとのすき間を測る。左端の順に並べて、届く相手だけを調べる */
        sync();
        for (i = 0; i < n; i++) { L[i] = X[i] - R[i]; G[i] = 40; ord[i] = i; }
        ord.subarray(0, n).sort(function (p, q) { return L[p] - L[q]; });
        for (var ii = 0; ii < n; ii++) {
          i = ord[ii];
          var xi = X[i], yi = Y[i], ri = R[i], reach = xi + ri + 40;
          for (var jj = ii + 1; jj < n; jj++) {
            j = ord[jj];
            if (L[j] > reach) break;
            var dy = Y[j] - yi, lim = ri + R[j] + 40;
            if (dy > lim || dy < -lim) continue;
            var dx = X[j] - xi, g = Math.sqrt(dx * dx + dy * dy) - ri - R[j];
            if (g < 40) {
              /* 押されている円は縮まない。ぶつかった相手だけが縮む */
              if (g < G[i] && !(HD[i] && g < 0)) G[i] = HD[j] && g < 0 ? g * 2 : g;
              if (g < G[j] && !(HD[j] && g < 0)) G[j] = HD[i] && g < 0 ? g * 2 : g;
            }
          }
        }
        for (i = 0; i < n; i++) cs[i].gap = G[i];
        for (i = n - 1; i >= 0; i--) {
          a = cs[i];
          a.age += dt * pace; a.flash = Math.max(0, a.flash - dt * 1.6);
          if (a.held) {
            a.r = Math.min(a.r + dt * 70 * unit, Math.min(W, H) * 0.3);
            a.age = 0; a.flash = Math.min(0.45, a.flash + dt * 4);
          } else if (a.gap < 0) {
            a.r += a.gap * 0.5; a.rm = a.r; a.age += dt * 2;
          } else if (a.age > a.life) {
            /* 消えるあいだも場所は取っておく。消えきると、空いた広さに大きな円が生まれる */
            if (!a.dying) { a.dying = true; a.rm = a.r; }
            a.r -= dt * pace * (3 + a.r * 0.5);
          } else if (a.r < a.rm) {
            a.r += Math.min(dt * 16 * pace * unit, a.gap * 0.5);
          }
          if (a.r < 1.2) { cs[i] = cs[cs.length - 1]; cs.pop(); }
        }
        /* 空いた場所に、新しい円が生まれる */
        sync();
        for (var rep = 0; rep < 2 && cs.length < NMAX; rep++) {
          var bx = 0, by = 0, bg = 0;
          for (i = 0; i < 9; i++) {
            var x = S.rand(-10, W + 10), y = S.rand(-10, H + 10), fg = gapAt(x, y);
            if (fg > bg) { bg = fg; bx = x; by = y; }
          }
          /* となりから離れる向きへ少しずつ寄せて、すき間の真ん中を探す */
          for (i = 0; i < 6 && bg > 5 * unit; i++) {
            gapAt(bx, by);
            var hx = bx - X[hitI], hy = by - Y[hitI], hl = Math.sqrt(hx * hx + hy * hy) || 1, st = Math.min(bg * 0.5 + 2, 26);
            var ng = gapAt(bx + hx / hl * st, by + hy / hl * st);
            if (ng <= bg) break;
            bx += hx / hl * st; by += hy / hl * st; bg = ng;
          }
          /* いちばん広く空いている場所に生まれ、その広さまで育つ */
          if (bg > 5 * unit) { a = add(bx, by, 1.6, 0); a.rm = Math.min(a.rm, bg); a.life *= 0.45 + Math.min(1, a.rm / (40 * unit)) * 0.75; put(cs.length - 1); }
        }
        ping += dt;
        if (ping > 4 && cs.length) { ping = 0; a = cs[cs.length - 1]; if (a.flash > 0.3) S.ping(a.x, a.y, 0.2); }
        /* シェーダーへ渡す */
        data.fill(0);
        n = Math.min(NMAX, cs.length);
        for (i = 0; i < n; i++) {
          a = cs[i];
          var t = a.held ? 1.02 : Math.exp(-a.age / (a.life * 0.36)) * (a.dying ? Math.max(0.2, a.r / (a.r + 6)) : 1);
          data[i * 4] = a.x; data[i * 4 + 1] = a.y; data[i * 4 + 2] = a.r; data[i * 4 + 3] = t;
          data[(NMAX + i) * 4] = a.seed; data[(NMAX + i) * 4 + 1] = a.flash;
        }
        S.tex('circ', NMAX, 2, data, { fmt: 'rgba32f', linear: false });
      },
      uniforms: function () { return { uN: Math.min(NMAX, cs.length) }; },
      /* 押したところの円がふくらむ。すき間を押したら、そこに新しい円ができる */
      down: function (p) {
        sync();
        var g = gapAt(p.x, p.y, true), c = g < 0 ? cs[hitI] : add(p.x, p.y, 3, 0);
        c.held = true; c.dying = false; c.life = life() + 14; c.rm = c.r;
        held[p.id] = c;
      },
      drag: function (p) { var c = held[p.id]; if (c) { c.x += p.dx; c.y += p.dy; } },
      up: function (p) {
        var c = held[p.id];
        if (c) { c.held = false; c.rm = c.r; c.age = 0; c.flash = 0.5; }
        delete held[p.id];
      },
      set: function (k) { if (k === 'size') for (var i = 0; i < cs.length; i++) if (!cs[i].held) cs[i].rm = Math.max(cs[i].r * 0.6, rmax()); }
    };
  }
});
