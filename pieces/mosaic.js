/* MOSAIC — 曲線にそって並ぶ色石。石 1 個ずつを JS で列に寄せ、絵は シェーダー（近い石を番号の地図から探し、欠けと傾きのある四角として照らす） */
PULSE.piece('mosaic', {
  pal: ['#070409', '#20101e', '#d9587a', '#7a1640', '#a3cf62', '#fff0ea', '#f7b233', '#1f7480'],
  look: { bloom: 0.6, thr: 0.85, grain: 0.03, vig: 0.4 },
  music: { mood: 'warm', touch: 'mallet' },
  tex: ['map', 'pos', 'mat'],
  ctl: [
    { k: 'size', label: 'SIZE', v: 0.45 },
    { k: 'drift', label: 'DRIFT', v: 0.45 }
  ],
  frag: `
uniform float uSz; uniform vec2 uMap;
const ivec2 I0 = ivec2(0);
vec2 seek(vec2 xy, out vec2 q, out vec4 a, out vec4 m) {
  vec2 g = xy / (uSz * .5) + 3.5, b = floor(g); float best = 1e4, id = -1.; q = vec2(0.); a = vec4(0.); m = vec4(0.);
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    float k = texelFetch(u_map, ivec2(clamp(b + vec2(float(i), float(j)), vec2(0.), uMap - 1.)), 0).r;
    if (k < 0. || k == id) continue;
    ivec2 t = ivec2(int(k) % 64, int(k) / 64);
    vec4 A = texelFetch(u_pos, t, 0);
    vec2 v = xy - A.xy; float c = cos(A.z), s = sin(A.z);
    v = vec2(v.x * c + v.y * s, v.y * c - v.x * s);
    vec4 r = fract(k * vec4(.7549, .5698, .3247, .9151));
    vec2 mm = texelFetch(u_mat, t, 0).zw, h = A.w * mm * (.94 + .1 * r.xy) + v.yx * (r.zw - .5) * .22;   // 少しゆがんだ四角
    vec2 e = abs(v) - h + uSz * .07;
    float d = length(max(e, 0.)) + min(max(e.x, e.y), 0.) - uSz * .07;
    if (d < best) { best = d; id = k; q = v / (A.w * mm); a = A; m = texelFetch(u_mat, t, 0); }
  }
  return vec2(best, id);
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 q, q2; vec4 a, m, a2, m2;
  vec2 lp = vec2(sin(uT * .13) * .9, -.55 + .35 * cos(uT * .1)) * max(uRes / min(uRes.x, uRes.y), 1.);   // ゆっくり動く明かり
  vec2 s = seek(xy, q, a, m), sh = seek(xy + (lp - p) * uSz * .1 - vec2(0., uSz * .06), q2, a2, m2);
  /* 目地: ざらついた暗い漆喰。石の影が落ちる */
  vec3 c = mix(uPal[0], uPal[1], .5 + .6 * n2(xy * .5)) * (.35 + .65 * smoothstep(-1., uSz * .16, sh.x)) * .9;
  float on = smoothstep(.7, -.7, s.x);
  if (on > 0.) {
    vec4 r = fract(s.y * vec4(.6180, .4142, .7320, .2360) + .13);
    vec3 b = uPal[int(m.x + .5)];
    b *= .62 + .62 * r.x; b = mix(b, uPal[2 + int(r.y * 3.9) % 2], .13 * r.z);
    /* 1 個ごとに傾きが違うので、明かりが動くと順に光る */
    float co = cos(a.z), si = sin(a.z); vec2 e = abs(q);
    vec2 t = (r.zw - .5) * .5 + q * .16 + (e.x > e.y ? vec2(sign(q.x), 0.) : vec2(0., sign(q.y))) * .75 * smoothstep(-uSz * .13, 0., s.x);
    vec3 N = normalize(vec3(t.x * co - t.y * si, t.x * si + t.y * co, 1.));
    vec3 L = normalize(vec3(lp - p, .85)); float dist = length(lp - p);
    float dif = max(dot(N, L), 0.), sp = pow(max(dot(N, normalize(L + vec3(0., 0., 1.))), 0.), 70.);
    float glass = m.x > 5.5 && m.x < 6.5 ? 1. : .4;
    c = mix(c, b * (.2 + 1.15 * dif / (1. + .22 * dist * dist)) * (.88 + .24 * n2(xy * .35 + r.xy * 40.)) + mix(b, uPal[5], .5) * sp * glass * 1.5, on);
    float g = m.y;
    c += on * (b * .75 + uPal[6] * .07) * g * g * (.65 + .35 * r.x);
  }
  float f = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / (uSz * uSz * 26.)) * uPtr.w;
  c += (c * .55 + uPal[6] * .02) * f;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, M = Math.min(W, H), TAU = Math.PI * 2;
    var D, CAP, N, X, Y, A, G, F, C, NC, FL, OV, AG, DE, WD, head, next, HC, HR, pos, mat, map, md, MW, MH, ROWS;
    var gs = [], clock = S.rand(0, 200), autoT = 3, eD = 0, ex = 0, ey = 1, eG = null, eIn = false, users = {};
    /* 列の色。外側と内側（番号は pal） */
    var OUT = [[5, 3, 3, 6, 5, 7], [6, 7, 7, 5, 4, 3], [5, 4, 4, 3, 5, 6], [3, 6, 5, 7, 7, 5]];
    var INN = [[4, 4, 5, 3, 6], [3, 3, 5, 6, 2], [7, 7, 6, 5, 3], [4, 5, 3, 3, 6]];

    function near(x, y) {
      var best = 1e9;
      for (var n = 0; n < gs.length; n++) {
        var g = gs[n], raw, mx, my, h, inn = false;
        if (g.pts) {
          var p = g.pts, m = 1e18; mx = 0; my = 1;
          for (var i = 0; i + 3 < p.length; i += 2) {
            var ax = p[i], ay = p[i + 1], bx = p[i + 2] - ax, by = p[i + 3] - ay, l = bx * bx + by * by;
            var t = l > 0 ? ((x - ax) * bx + (y - ay) * by) / l : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
            var qx = x - ax - bx * t, qy = y - ay - by * t, q = qx * qx + qy * qy;
            if (q < m) { m = q; mx = qx; my = qy; }
          }
          raw = h = Math.sqrt(m);
        } else {
          mx = x - g.x; my = y - g.y; h = Math.sqrt(mx * mx + my * my); inn = h < g.r; raw = Math.abs(h - g.r);
        }
        if (raw + g.off < best) {
          best = raw + g.off; eD = raw; eG = g; eIn = inn;
          if (h < 1e-5) { ex = 1; ey = 0; } else { var s = inn ? -1 / h : 1 / h; ex = mx * s; ey = my * s; }
        }
      }
    }
    function tone() {
      var k = Math.max(0, Math.round(eD / D - 0.5)), a = (eIn ? INN : OUT)[eG.th];
      if (k < a.length) return a[k];
      return eIn ? (k % 3 === 2 ? 5 : a[k % 2]) : k % 7 === 6 ? 3 : 2;
    }
    function lev() { return D * (Math.max(0, Math.round(eD / D - 0.5)) + 0.5); }
    function glow() { return eG.gl ? eG.gl * Math.max(0, Math.min(1, 1.5 - eD / (D * 5))) : 0; }
    function cell(x, y) { return Math.max(0, Math.min(HR - 1, Math.floor(y / D) + 1)) * HC + Math.max(0, Math.min(HC - 1, Math.floor(x / D) + 1)); }
    function hash() { head.fill(-1); for (var i = 0; i < N; i++) { var c = cell(X[i], Y[i]); next[i] = head[c]; head[c] = i; } }
    function put(x, y, f) {
      if (N >= CAP) return;
      near(x, y); var l = lev(); x -= ex * (eD - l); y -= ey * (eD - l);
      if (x < -D || x > W + D || y < -D || y > H + D) return;
      var c = cell(x, y), lim = D * D * 0.66;
      for (var o = 0; o < 9; o++) {
        var z = c + (o % 3) - 1 + (((o / 3) | 0) - 1) * HC; if (z < 0 || z >= HC * HR) continue;
        for (var j = head[z]; j >= 0; j = next[j]) { var dx = X[j] - x, dy = Y[j] - y; if (dx * dx + dy * dy < lim) return; }
      }
      var i = N++;
      X[i] = x; Y[i] = y; A[i] = Math.atan2(ey, ex) + S.rand(-0.06, 0.06); F[i] = f; C[i] = NC[i] = tone(); FL[i] = 1; G[i] = glow(); OV[i] = AG[i] = DE[i] = 0; WD[i] = 1;
      next[i] = head[c]; head[c] = i;
    }
    function relax(dt) {
      for (var i = 0; i < N; i++) {
        var x = X[i], y = Y[i]; near(x, y);
        var nx = ex, ny = ey, l = lev(), kn = Math.min(1, (5 + G[i] * 9) * dt), gl = glow();
        if (gl > G[i]) G[i] += (gl - G[i]) * Math.min(1, dt * 9); else G[i] = Math.max(0, G[i] - dt * 0.4);
        var mx = -nx * (eD - l) * kn, my = -ny * (eD - l) * kn, fu = 0, lo = D * 1.45, hi = lo, over = false, c = cell(x, y);
        /* 色が変わる石は、いったん縮んで裏返る */
        var tn = tone(); if (tn !== NC[i]) NC[i] = tn;
        if (NC[i] !== C[i]) { FL[i] -= dt * 3.5; if (FL[i] <= 0) { FL[i] = 0; C[i] = NC[i]; } } else if (FL[i] < 1) FL[i] = Math.min(1, FL[i] + dt * 3.5);
        for (var o = 0; o < 9; o++) {
          var z = c + (o % 3) - 1 + (((o / 3) | 0) - 1) * HC; if (z < 0 || z >= HC * HR) continue;
          for (var j = head[z]; j >= 0; j = next[j]) {
            if (j === i || DE[j]) continue;
            var dx = X[j] - x, dy = Y[j] - y, u = dy * nx - dx * ny, v = Math.abs(dx * nx + dy * ny), au = Math.abs(u);
            if (v < D * 0.55 && au < D * 0.98) fu += (u < 0 ? 1 : -1) * (D * 0.98 - au);
            if (v < D * 0.5) { if (u < 0) { if (au < lo) lo = au; } else if (au < hi) hi = au; }
            if (au < D * 0.62 && v < D * 0.62 && AG[i] <= AG[j]) over = true;
          }
        }
        /* 列の中ですきまを均し、残ったぶんは石の幅を広げて埋める */
        fu = (fu + (hi - lo) * 0.35) * Math.min(0.5, 2 * dt);
        WD[i] += (Math.max(0.8, Math.min(1.42, Math.min(lo, hi) / D)) - WD[i]) * Math.min(1, dt * 5);
        X[i] = x + mx - ny * fu; Y[i] = y + my + nx * fu;
        var da = Math.atan2(ny, nx) - A[i]; da -= Math.round(da / (Math.PI / 2)) * Math.PI / 2;
        A[i] += da * Math.min(1, 5 * dt);
        OV[i] = over ? OV[i] + dt : Math.max(0, OV[i] - dt * 2);
        if (OV[i] > 0.4) DE[i] = 1;
        F[i] = DE[i] ? F[i] - dt * 4 : Math.min(1, F[i] + dt * 3);
        AG[i] += dt;
      }
      var arrs = [X, Y, A, G, F, C, NC, FL, OV, AG, DE, WD], n = 0;
      for (i = 0; i < N; i++) {
        if ((DE[i] && F[i] <= 0) || X[i] < -D * 1.6 || X[i] > W + D * 1.6 || Y[i] < -D * 1.6 || Y[i] > H + D * 1.6) continue;
        if (n !== i) for (var b = 0; b < 12; b++) arrs[b][n] = arrs[b][i];
        n++;
      }
      N = n;
    }
    function guides(dt) {
      clock += dt * (0.3 + S.k.drift * 1.6);
      for (var i = gs.length - 1; i >= 0; i--) {
        var g = gs[i];
        if (g.base) {
          g.x = g.ox + M * 0.09 * Math.sin(clock * g.f + g.ph); g.y = g.oy + M * 0.09 * Math.sin(clock * g.f * 1.2 + g.ph * 1.7);
          g.r = g.r0 * (0.85 + 0.2 * Math.sin(clock * 0.3 + g.ph * 2.3));
        } else if (g.auto) {
          g.t += dt; var k = g.t / g.T; if (k >= 1) { gs.splice(i, 1); continue; }
          var e = Math.min(1, k / 0.3, (1 - k) / 0.3); e = e * e * (3 - 2 * e); g.off = D * 4 - (g.R + D * 4) * e;
        } else if (g.held) { g.gl = 1; g.off = Math.max(-g.R, g.off - dt * D * 9); }
        else { g.gl = Math.max(0, g.gl - dt * 0.5); g.t += dt; if (g.t > 5) g.off += dt * D * (1 + (g.t - 5)); if (g.off > M * 0.6) gs.splice(i, 1); }
      }
      autoT -= dt * (0.4 + S.k.drift * 1.2);
      if (autoT < 0) {
        autoT = S.rand(6, 10);
        var n = { auto: 1, x: S.rand(0.1, 0.9) * W, y: S.rand(0.1, 0.9) * H, r: M * S.rand(0.02, 0.07), t: 0, T: S.rand(16, 22), R: M * S.rand(0.12, 0.2), off: D * 4, th: (Math.random() * 4) | 0 };
        gs.push(n); S.ping(n.x, n.y, 0.3);
      }
    }
    function init() {
      D = Math.max(12, Math.min(36, Math.sqrt(W * H / (5600 - S.k.size * 5000))));
      CAP = Math.ceil(W * H / (D * D) * 1.7) + 400; ROWS = Math.ceil(CAP / 64);
      var f = function () { return new Float32Array(CAP); };
      X = f(); Y = f(); A = f(); G = f(); F = f(); C = f(); NC = f(); FL = f(); OV = f(); AG = f(); DE = f(); WD = f(); next = new Int32Array(CAP);
      HC = Math.ceil(W / D) + 3; HR = Math.ceil(H / D) + 3; head = new Int32Array(HC * HR);
      pos = new Float32Array(ROWS * 256); mat = new Float32Array(ROWS * 256);
      MW = Math.ceil(W / D * 2) + 8; MH = Math.ceil(H / D * 2) + 8; map = new Float32Array(MW * MH); md = new Float32Array(MW * MH);
      N = 0; hash();
      for (var y = -D / 2; y < H + D; y += D * 0.45) for (var x = -D / 2; x < W + D; x += D * 0.45) put(x + S.rand(-0.2, 0.2) * D, y + S.rand(-0.2, 0.2) * D, 1);
      for (var i = 0; i < 14; i++) { hash(); relax(0.04); }
      for (i = 0; i < N; i++) AG[i] = S.rand(5, 10);
    }
    /* 大きな円飾りを、画面の長いほうに並べて置く */
    var ln = Math.max(W, H) / M, nb = Math.max(3, Math.min(5, Math.round(ln * 2.2)));
    for (var b0 = 0; b0 < nb; b0++) {
      var al = (b0 + 0.5) / nb, ac = b0 % 2 ? 0.74 : 0.27;
      gs.push({ base: 1, off: 0, ox: W * (W > H ? al : ac), oy: H * (W > H ? ac : al), f: S.rand(0.2, 0.36), ph: S.rand(0, TAU), r0: M * (b0 % 2 ? 0.13 : 0.2), x: 0, y: 0, r: 0, th: b0 % 4 });
    }
    guides(0.001); init();
    function upload() {
      map.fill(-1); md.fill(1e9);
      var h = D * 0.5;
      for (var i = 0; i < N; i++) {
        var o = i * 4, gx = X[i] / h + 3, gy = Y[i] / h + 3, cx = Math.round(gx), cy = Math.round(gy);
        pos[o] = X[i]; pos[o + 1] = Y[i]; pos[o + 2] = A[i]; pos[o + 3] = D * 0.455 * Math.max(0.02, F[i]) * (0.25 + 0.75 * FL[i]);
        mat[o] = C[i]; mat[o + 1] = G[i];
        /* 石のどちらの辺が列の向きか */
        near(X[i], Y[i]);
        var al = Math.abs(Math.cos(A[i]) * ex + Math.sin(A[i]) * ey) > 0.707;
        mat[o + 2] = al ? 1 : WD[i]; mat[o + 3] = al ? WD[i] : 1;
        for (var y = Math.max(0, cy - 1); y <= Math.min(MH - 1, cy + 1); y++) for (var x = Math.max(0, cx - 1); x <= Math.min(MW - 1, cx + 1); x++) {
          var dd = (x - gx) * (x - gx) + (y - gy) * (y - gy), k = y * MW + x;
          if (dd < md[k]) { md[k] = dd; map[k] = i; }
        }
      }
      S.tex('map', MW, MH, map, { fmt: 'r32f', linear: false });
      S.tex('pos', 64, ROWS, pos, { fmt: 'rgba32f', linear: false });
      S.tex('mat', 64, ROWS, mat, { fmt: 'rgba32f', linear: false });
    }
    return {
      frame: function (dt) {
        guides(dt); hash();
        for (var i = 0; i < N / 8; i++) put(Math.random() * (W + D) - D / 2, Math.random() * (H + D) - D / 2, 0);
        for (var id in users) { var u = users[id]; for (i = 0; i < 40; i++) put(u.lx + S.rand(-6, 6) * D, u.ly + S.rand(-6, 6) * D, 0); }
        relax(dt); upload();
      },
      uniforms: function () { return { uSz: D, uMap: [MW, MH] }; },
      down: function (p) {
        var g = { x: p.x, y: p.y, r: 0, off: -D * 3, R: Math.max(M * 0.17, D * 5), gl: 1, held: 1, t: 0, th: (Math.random() * 4) | 0, lx: p.x, ly: p.y };
        users[p.id] = g; gs.push(g);
        if (gs.length > nb + 8) for (var i = 0; i < gs.length; i++) if (!gs[i].base && !gs[i].held) { gs.splice(i, 1); break; }
      },
      drag: function (p) {
        var g = users[p.id]; if (!g || Math.hypot(p.x - g.lx, p.y - g.ly) < D * 1.2) return;
        if (!g.pts) { g.pts = [g.x, g.y]; g.R = D * 5; g.off = Math.max(g.off, -g.R); }
        g.pts.push(p.x, p.y); if (g.pts.length > 90) g.pts.splice(0, 2);
        g.lx = p.x; g.ly = p.y;
      },
      up: function (p) { if (users[p.id]) { users[p.id].held = 0; delete users[p.id]; } },
      set: function (k) { if (k === 'size') init(); }
    };
  }
});
