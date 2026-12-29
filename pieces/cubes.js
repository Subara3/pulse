/* CUBES — 赤い壁と水色の池の段々。柱の高さは JS の格子、絵は 光線を格子にそって進める シェーダー。転がる箱も同じ光線で当てる */
PULSE.piece('cubes', {
  pal: ['#08040f', '#241038', '#6a2a72', '#f0503f', '#ffab86', '#16c4cc', '#ffd95a', '#fff3dc'],
  look: { bloom: 0.65, thr: 0.85, grain: 0.035, vig: 0.4 },
  music: { mood: 'wood', touch: 'mallet' },
  tex: ['cel'],
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'relief', label: 'RELIEF', v: 0.55 },
    { k: 'crowd', label: 'CROWD', v: 0.5 }
  ],
  frag: `
uniform float uN, uS, uTop; uniform vec2 uOrg; uniform int uCn;
uniform vec4 uCa[40]; uniform vec4 uCb[40];
vec4 cel(vec2 c) { return texelFetch(u_cel, ivec2(clamp(c, vec2(0.), vec2(uN - 1.))), 0); }
/* 転がる箱と光線。当たれば手前の距離 */
float cube(vec3 o, vec3 d, int i, out vec3 nw, out vec3 pl) {
  vec3 v = o - uCa[i].xyz; nw = vec3(0.); pl = vec3(0.);
  float b = dot(v, d);
  if (dot(v, v) - b * b > .76) return 1e5;
  vec2 e = uCb[i].xy, q = vec2(-e.y, e.x); float c = cos(uCb[i].z), s = sin(uCb[i].z);
  vec3 a = vec3(dot(v.xy, e), dot(v.xy, q), v.z), r = vec3(dot(d.xy, e), dot(d.xy, q), d.z);
  a = vec3(a.x * c - a.z * s, a.y, a.x * s + a.z * c); r = vec3(r.x * c - r.z * s, r.y, r.x * s + r.z * c) + 1e-5;
  vec3 n = a / r, k = abs(1. / r) * .48, t1 = -n - k, t2 = -n + k;
  float tn = max(max(t1.x, t1.y), t1.z), tf = min(min(t2.x, t2.y), t2.z);
  if (tn > tf || tf < 0.) return 1e5;
  vec3 l = -sign(r) * step(t1.yzx, t1.xyz) * step(t1.zxy, t1.xyz);
  pl = a + r * tn;
  nw = vec3(e * (l.x * c + l.z * s) + q * l.y, -l.x * s + l.z * c);
  return tn;
}
/* 日ざしが届くか（格子を一歩ずつ） */
float sun(vec3 o, vec3 L) {
  vec2 c = floor(o.xy), st = sign(L.xy), iv = 1. / abs(L.xy);
  vec2 tm = (st * (c - o.xy) + max(st, 0.)) * iv;
  for (int i = 0; i < 13; i++) {
    float t;
    if (tm.x < tm.y) { t = tm.x; tm.x += iv.x; c.x += st.x; } else { t = tm.y; tm.y += iv.y; c.y += st.y; }
    float z = o.z + L.z * t;
    if (z > uTop) break;
    if (cel(c).r > z) return 0.;
  }
  return 1.;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 g = (xy - uOrg) / uS;
  float a = g.x / .8660254, b = g.y * 2.;
  vec2 ij = vec2(b + a, b - a) * .5;
  float t = uTop; vec2 c = floor(ij + t); vec4 q; vec3 N = vec3(0., 0., 1.);
  for (int i = 0; i < 28; i++) {
    q = cel(c);
    if (q.r >= t) break;
    vec2 e = c - ij; float te = max(e.x, e.y);
    if (q.r >= te) { t = q.r; N = vec3(0., 0., 1.); break; }
    t = te;
    if (e.x > e.y) { c.x -= 1.; N = vec3(1., 0., 0.); } else { c.y -= 1.; N = vec3(0., 1., 0.); }
  }
  const float R3 = 1.7320508;
  vec3 rd = -vec3(1.) / R3, ro = vec3(ij, 0.) + 14., nw, pl, bn, bp;
  float best = (14. - t) * R3; int id = -1;
  for (int i = 0; i < 40; i++) {
    if (i >= uCn) break;
    float d = cube(ro, rd, i, nw, pl);
    if (d < best) { best = d; id = i; bn = nw; bp = pl; }
  }
  vec3 P3 = ro + rd * best, L = normalize(vec3(-.42, .5, .78)), col, em = vec3(0.);
  vec2 f = P3.xy - c; float ao = 1., spec = 0.;
  if (id >= 0) {
    N = bn; vec3 k = abs(bp) / .48; float ed = max(min(k.x, k.y), max(min(k.y, k.z), min(k.x, k.z)));
    col = mix(uPal[6], uPal[7], .5 * smoothstep(.8, .9, ed));
    em = uPal[6] * (.16 + .25 * uCb[id].w);
  } else {
    float hh = q.r * .13 + (q.b - .5) * .35;   // 低いところは赤紫、高いところは桃色
    vec3 wall = mix(mix(uPal[2] * 1.7, uPal[3], sat(hh * 2.2 + .1)), uPal[4], sat(hh * 1.5 - .45));
    if (q.b > .82) wall = mix(uPal[2], uPal[3], .25) * 1.5;
    float ln;
    if (N.z > .5) {
      vec2 m = min(f, 1. - f); ln = min(m.x, m.y);
      /* 高い隣のすぐそばは暗くなる */
      ao -= .42 * exp(-f.x * 3.2) * sat(cel(c - vec2(1., 0.)).r - q.r) + .42 * exp(-f.y * 3.2) * sat(cel(c - vec2(0., 1.)).r - q.r);
      ao -= .34 * exp(-(1. - f.x) * 3.2) * sat(cel(c + vec2(1., 0.)).r - q.r) + .34 * exp(-(1. - f.y) * 3.2) * sat(cel(c + vec2(0., 1.)).r - q.r);
      col = mix(wall, uPal[4], .28);
      if (q.a > .5 && ln > .1) {
        /* いちばん低いところは池 */
        vec2 w = P3.xy * 2.6;
        float r = sin(w.x + 1.7 * sin(w.y * .8 + uT * .7) + uT * .5) + sin(w.y * 1.3 - uT * .6 + 1.4 * sin(w.x * .9 - uT * .4));
        col = uPal[5] * (.8 + .12 * r); em = uPal[5] * .22 + uPal[7] * .3 * smoothstep(1.35, 1.95, r);
        ao *= .55 + .45 * smoothstep(.1, .3, min(f.x, f.y));
      }
    } else {
      float u = N.x > .5 ? f.y : f.x, z = fract(P3.z - q.r), below = cel(c + N.xy).r;
      ln = min(min(u, 1. - u), min(z, 1. - z));
      ao = .5 + .5 * smoothstep(0., 1.3, P3.z - below);
      col = wall;
    }
    /* 箱と箱の継ぎ目と、角の明るい縁 */
    float w = 1.2 / uS;
    col *= 1. - .38 * smoothstep(w * 1.6, w * .4, ln);
    col += uPal[7] * .22 * smoothstep(w * 3.4, w * 2., ln) * smoothstep(w * 1.2, w * 2., ln) * step(.5, N.z);
    col *= .93 + .14 * n2(P3.xy * 9. + P3.z * 7.);
    em += (uPal[6] * .55 + col * .4) * q.g * q.g * (N.z > .5 ? .62 : .3);
  }
  float dif = max(dot(N, L), 0.), sh = 0.;
  if (dif > 0.) {
    vec3 o = P3 + N * .004;
    sh = sun(o, L);
    if (sh > 0.) for (int i = 0; i < 40; i++) { if (i >= uCn) break; if (i != id && cube(o, L, i, nw, pl) < 1e4) { sh = 0.; break; } }
  }
  /* 空の光は紫、日ざしは暖かい */
  vec3 amb = mix(uPal[2] * 1.15, vec3(.34, .3, .52), N.z * .6 + .1);
  vec3 C = col * (amb * ao * .85 + vec3(1.05, .93, .76) * dif * sh * (.55 + .45 * ao)) + em * (.5 + .5 * ao);
  C *= .5 + .5 * smoothstep(-1., 5., P3.z);
  float d = length(xy - uPtr.xy) / uS;
  C += col * uPal[6] * .5 * exp(-d * d * .12) * uPtr.w;
  return vec4(C, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, U = Math.max(30, Math.min(64, Math.sqrt(W * H) / 24)), A = U * 0.8660254, TOP = 11;
    var over = 3;
    var N = Math.ceil(H / U + TOP + W / (2 * A)) + over * 2, NN = N * N;
    /* 画面の左上から右下までが格子に入るように原点を決める */
    var off = over + W / (4 * A);
    var ox = W / 2, oy = -off * U;
    var h = new Int8Array(NN), lift = new Float32Array(NN), heat = new Float32Array(NN), rnd = new Float32Array(NN);
    var occ = new Uint8Array(NN), vis = [], data = new Float32Array(NN * 4);
    var ca = new Float32Array(160), cb = new Float32Array(160), cubes = [], T = S.rand(0, 500), pt = 0;
    var DX = [1, -1, 0, 0], DY = [0, 0, 1, -1];
    var sd = S.rand(0, 90);
    function sx(i, j) { return ox + (i - j) * A; }
    function sy(i, j, z) { return oy + (i + j) * U * 0.5 - z * U; }
    /* 地形の目標。ゆっくり動く山と谷 */
    function want(i, j) {
      var t = T * 0.012, a = i * 0.33 + sd, b = j * 0.33 - sd;
      var v = Math.sin(a + 0.8 * Math.sin(b * 0.7 + t) + t) + Math.sin(b * 1.1 - t * 0.8 + 0.9 * Math.sin(a * 0.6)) + 0.7 * Math.sin((a + b) * 0.9 + t * 1.3);
      return 2.7 + v * (0.6 + S.k.relief * 2.1);
    }
    function top(k) { return h[k] + lift[k]; }
    function seed() {
      for (var j = 0; j < N; j++) for (var i = 0; i < N; i++) {
        var k = j * N + i;
        h[k] = Math.max(0, Math.min(7, Math.round(want(i, j) + (rnd[k] - 0.5) * 1.1)));
      }
    }
    for (var k0 = 0; k0 < NN; k0++) {
      rnd[k0] = Math.random();
      var i0 = k0 % N, j0 = (k0 / N) | 0, x0 = sx(i0 + 0.5, j0 + 0.5), y0 = sy(i0 + 0.5, j0 + 0.5, 3);
      if (i0 > 1 && j0 > 1 && i0 < N - 2 && j0 < N - 2 && x0 > -U && x0 < W + U && y0 > -U && y0 < H + U) vis.push(k0);
    }
    seed();
    /* 目標より高すぎる（sg=1）/ 低すぎる（sg=-1）場所を探す */
    function find(sg, near) {
      var best = -1, bs = -1e9;
      for (var n = 0; n < 26; n++) {
        var k = vis[(Math.random() * vis.length) | 0];
        if (occ[k] || (sg > 0 && h[k] < 1)) continue;
        var i = k % N, j = (k / N) | 0, s = sg * (h[k] - want(i, j)) + Math.random();
        if (near >= 0) s -= Math.hypot(i - near % N, j - ((near / N) | 0)) * 0.25;
        if (s > bs) { bs = s; best = k; }
      }
      return best;
    }
    function born(c) {
      var k = find(1, -1); if (k < 0) return false;
      h[k]--; occ[k] = 1;
      c.a = k; c.b = -1; c.ph = 0; c.d = 0; c.wait = Math.random() * 0.8; c.n = 0; c.to = find(-1, k); c.z = top(k) + 0.5; c.vz = 0; c.on = 1; c.glow = 0;
      c.x = k % N + 0.5; c.y = ((k / N) | 0) + 0.5; c.th = 0; c.max = 7 + Math.random() * 14;
      return true;
    }
    var hold = -1;
    function goal(c) { return hold >= 0 && Math.hypot(c.a % N - hold % N, ((c.a / N) | 0) - ((hold / N) | 0)) < 14 ? hold : c.to; }
    function choose(c) {
      var i = c.a % N, j = (c.a / N) | 0, g = goal(c), gi = g % N, gj = (g / N) | 0, best = -1, bs = 1e9;
      for (var d = 0; d < 4; d++) {
        var ni = i + DX[d], nj = j + DY[d];
        if (ni < 1 || nj < 1 || ni > N - 2 || nj > N - 2) continue;
        var k = nj * N + ni, dz = top(k) - top(c.a);
        if (occ[k] || dz > 1.6 || dz < -4) continue;
        var s = Math.abs(ni - gi) + Math.abs(nj - gj) + Math.random() * 1.9 + Math.abs(dz) * 0.15;
        if (c.b === k) s += 2;
        if (s < bs) { bs = s; best = d; }
      }
      return best;
    }
    function move(c, dt) {
      var sp = 0.55 + S.k.speed * 2.1;
      c.glow += ((goal(c) === hold && hold >= 0 ? 1 : 0) - c.glow) * Math.min(1, dt * 5);
      if (c.on === 1) {
        /* 止まっているあいだも、足もとの柱の上下についていく */
        var fl = top(c.a) + 0.5;
        if (c.z > fl + 0.01) { c.vz += 16 * dt; c.z = Math.max(fl, c.z - c.vz * dt); } else { c.z = fl; c.vz = 0; }
        c.x = c.a % N + 0.5; c.y = ((c.a / N) | 0) + 0.5; c.th = 0;
        c.wait -= dt;
        if (c.wait > 0 || c.z > fl + 0.01) return;
        if (hold < 0 && (c.a === c.to || c.n > c.max)) {
          occ[c.a] = 0; if (h[c.a] < 8) h[c.a]++;
          if (pt <= 0) { pt = 2.5; S.ping(sx(c.x, c.y), sy(c.x, c.y, c.z), 0.35); }
          c.on = 0; c.wait = 0.2; return;
        }
        var d = choose(c);
        if (d < 0) { c.wait = 0.3; c.n++; return; }
        c.d = d; c.t = ((c.a / N) | 0) * N + c.a % N + DX[d] + DY[d] * N; occ[c.t] = 1;
        c.up = top(c.t) - top(c.a) > 0.4; c.z0 = top(c.a); c.ph = 0; c.on = 2; c.n++;
      } else if (c.on === 2) {
        c.ph = Math.min(1, c.ph + dt * sp * (c.up ? 0.62 : 1) * (0.55 + c.ph * 1.1));
        var th = c.ph * (c.up ? Math.PI : Math.PI / 2), cs = Math.cos(th), sn = Math.sin(th), z = c.up ? -0.5 : 0.5;
        var u = -0.5 * cs + z * sn, v = 0.5 * sn + z * cs;
        c.x = c.a % N + 0.5 + DX[c.d] * (0.5 + u); c.y = ((c.a / N) | 0) + 0.5 + DY[c.d] * (0.5 + u);
        c.z = c.z0 + (c.up ? 1 : 0) + v; c.th = th;
        if (c.ph >= 1) { occ[c.a] = 0; c.b = c.a; c.a = c.t; c.on = 1; c.vz = 0; c.wait = 0.1 / sp; }
      } else { c.wait -= dt; if (c.wait <= 0 && !born(c)) c.wait = 0.5; }
    }
    /* 指の下の柱を、絵と同じ道筋で探す */
    function pick(x, y) {
      var a = (x - ox) / A, b = (y - oy) / U * 2, i = (b + a) / 2, j = (b - a) / 2, t = TOP;
      var ci = Math.floor(i + t), cj = Math.floor(j + t);
      for (var n = 0; n < 40; n++) {
        var k = Math.max(0, Math.min(N - 1, cj)) * N + Math.max(0, Math.min(N - 1, ci));
        var te = Math.max(ci - i, cj - j);
        if (top(k) - lift[k] >= te || te < 0) return k;
        if (ci - i > cj - j) ci--; else cj--;
      }
      return 0;
    }
    function tick(dt) {
      T += dt; pt -= dt;
      var n = Math.round(8 + S.k.crowd * 30), p = S.ptr[0];
      hold = p ? pick(p.x, p.y) : -1;
      while (cubes.length < n) { var c = { on: 0, wait: Math.random() * 0.5 }; cubes.push(c); born(c); }
      while (cubes.length > n) { var q = cubes.pop(); if (q.on) { occ[q.a] = 0; h[q.a] = Math.min(8, h[q.a] + 1); if (q.on === 2) occ[q.t] = 0; } }
      var up = 1 - Math.exp(-dt * 9), dn = 1 - Math.exp(-dt * 1.3);
      for (var k = 0; k < NN; k++) {
        var g = 0;
        for (var m = 0; m < picks.length; m++) {
          var di = k % N - picks[m] % N, dj = ((k / N) | 0) - ((picks[m] / N) | 0), dd = di * di + dj * dj;
          if (dd < 60) g = Math.max(g, Math.exp(-dd / 11));
        }
        lift[k] += (g * 3 - lift[k]) * (g * 3 > lift[k] ? up : dn);
        heat[k] += (g - heat[k]) * (g > heat[k] ? up : dn);
        if (lift[k] < 0.002) lift[k] = 0;
      }
      for (var i = 0; i < cubes.length; i++) move(cubes[i], dt);
    }
    var picks = [];
    for (var s0 = 0; s0 < 90; s0++) tick(1 / 30);
    return {
      frame: function (dt) {
        picks.length = 0;
        for (var i = 0; i < S.ptr.length; i++) picks.push(pick(S.ptr[i].x, S.ptr[i].y));
        tick(dt);
        for (var k = 0; k < NN; k++) { var o = k * 4; data[o] = h[k] + lift[k]; data[o + 1] = heat[k]; data[o + 2] = rnd[k]; data[o + 3] = h[k] === 0 ? 1 : 0; }
        S.tex('cel', N, N, data, { fmt: 'rgba32f', linear: false });
        for (i = 0; i < cubes.length; i++) {
          var c = cubes[i]; o = i * 4;
          ca[o] = c.on ? c.x : -99; ca[o + 1] = c.y; ca[o + 2] = c.z;
          cb[o] = DX[c.d || 0]; cb[o + 1] = DY[c.d || 0]; cb[o + 2] = c.th; cb[o + 3] = c.glow;
          if (c.on) S.g.dot(sx(c.x, c.y), sy(c.x, c.y, c.z), U * 1.9, S.pal[6], 0.03 + 0.05 * c.glow);
        }
      },
      uniforms: function () { return { uN: N, uS: U, uTop: TOP, uOrg: [ox, oy], uCn: cubes.length, uCa: ca, uCb: cb }; }
    };
  }
});
