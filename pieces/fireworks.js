/* FIREWORKS — 川の上の花火。火の粉が開き終わると同じ形の小さな花火になり、もう一度くり返す。
   火の粉は残像つきの光の線、夜空の煙・町の灯り・川はシェーダーで描く */
(function () {
  PULSE.piece('fireworks', {
    pal: ['#03040c', '#161a44', '#ffae3a', '#ff4460', '#4dff9c', '#4f86ff', '#d470ff', '#fff0d0'],
    look: { bloom: 0.9, thr: 0.55, grain: 0.035, vig: 0.3, trail: 0.945 },
    music: { mood: 'night', touch: 'bell' },
    ctl: [
      { k: 'rate', label: 'RATE', v: 0.5 },
      { k: 'size', label: 'SIZE', v: 0.5 },
      { k: 'wind', label: 'WIND', v: 0.35 }
    ],
    frag: `
uniform float uHz;
uniform vec4 uB[8];    // 開いた花火: x, y, 半径, 明るさ
uniform vec4 uBc[8];   // その色
float ridge(float x, float s, float h) { return h * (.35 + .5 * n2(vec2(x * .0042 + s, s)) + .15 * n2(vec2(x * .021, s + 3.))); }
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float u = min(uRes.x, uRes.y) / 720., w = step(uHz, xy.y);
  float dep = (xy.y - uHz) / (uRes.y - uHz);
  vec2 q = xy;
  /* 川では、上下を返して波でずらした空を見る */
  float rip = sn2(vec2(xy.x / u * .006, xy.y / u * (.16 - .07 * sat(dep)) - uT * .9)) + .6 * sn2(vec2(xy.x / u * .017 + 4., xy.y / u * .26 + uT * 1.1));
  if (w > .5) { q.y = uHz - (xy.y - uHz) * 2.4; q.x += rip * u * (3. + 16. * dep); }
  float up = sat(1. - q.y / uHz);
  vec3 c = mix(uPal[1] * .85 + uPal[6] * .03, uPal[0], pow(sat(up * 1.25), .6));
  /* 星 */
  vec2 sg = floor(xy / (17. * u)), sf = fract(xy / (17. * u)) - .5;
  vec2 sr = h22(sg);
  c += (1. - w) * step(.93, sr.x) * exp(-dot(sf - (sr.yx - .5) * .7, sf - (sr.yx - .5) * .7) * 190.) * uPal[7] * (.12 + .3 * sr.y) * (.7 + .3 * sin(uT * (1. + sr.y) + sr.x * 90.));
  /* 花火に照らされた煙 */
  float sm = fbm2(q / u * .0062 + vec2(-uT * .02, uT * .012));
  sm = smoothstep(.3, .78, sm);
  vec3 lit = vec3(0.);
  for (int i = 0; i < 8; i++) {
    vec4 b = uB[i];
    if (b.w <= 0.) continue;
    vec2 d = (q - b.xy) / b.z;
    float r2 = dot(d, d);
    c += uBc[i].rgb * b.w * (exp(-r2 * 1.1) * (.018 + .15 * sm) + .02 / (1. + r2 * 1.4));
    lit += uBc[i].rgb * b.w / (1. + abs(q.x - b.x) / uRes.x * 4.);
  }
  /* 向こう岸の山と町 */
  float hy = uHz - q.y, h1 = ridge(q.x / u, 2., 120. * u), h2 = ridge(q.x / u + 900., 7., 58. * u);
  c = mix(c, uPal[1] * .22 + lit * .012, smoothstep(-1., 1., h1 - hy));
  c = mix(c, uPal[0] * .8 + lit * .004, smoothstep(-1., 1., h2 - hy));
  vec2 tg = vec2(q.x, hy) / (u * vec2(11., 8.)), ti = floor(tg), tf = (fract(tg) - .5) * vec2(11., 8.);
  vec2 tr = h22(ti + 40.);
  if (ti.y >= 0. && ti.y < 4. && hy < h2)
    c += step(.72 + ti.y * .06, tr.x) * exp(-dot(tf, tf) * .55) * mix(uPal[2], uPal[7], tr.y * .6) * (.35 + .5 * tr.y);
  if (w > .5) {
    c *= .62 - .2 * dep;
    /* 岸の灯りの長い映りこみ */
    float cx = floor(q.x / u / 26.), cr = h11(cx + 5.), fx = fract(q.x / u / 26.) - .5;
    c += step(.5, cr) * exp(-fx * fx * 60.) * mix(uPal[2], uPal[7], cr - .3) * exp(-dep * 3.2) * .1 * (.55 + .45 * rip);
    c += lit * .02 * smoothstep(.5, 1.4, rip) * (1. - .5 * dep);
    c += uPal[2] * .05 * exp(-dep * 60.);
  }
  return vec4(c, 1.);
}`,
    make: function (S) {
      var W = S.W, H = S.H, g = S.g, TAU = Math.PI * 2, wide = W > H;
      var u = Math.min(W, H) / 720, HZ = H * (wide ? 0.8 : 0.82);
      var MAX = 9000, n = 0;
      var F = function () { return new Float32Array(MAX); };
      var X = F(), Y = F(), VX = F(), VY = F(), AGE = F(), LIFE = F(), RAD = F(), ANG = F();
      var LV = new Uint8Array(MAX), SHP = new Uint8Array(MAX), CA = new Uint8Array(MAX), CB = new Uint8Array(MAX), HF = new Uint8Array(MAX);
      /* 段ごとの、開く数・空気の重さ・次に開くまで */
      var COUNT = [46, 13, 4], DRAG = [1.5, 2.1, 2.7], LIFES = [1.5, 1.15, 1.0];
      var ROUND = 0, RING = 1, WILLOW = 2, PETAL = 3;
      var PAIRS = [[2, 3], [3, 2], [4, 6], [5, 7], [6, 5], [2, 4], [3, 5], [6, 2], [7, 2]];
      var shells = [], lights = [], next = 0.9, turn = Math.floor(S.rand(0, 9)), side = 0;
      var uB = new Float32Array(32), uBc = new Float32Array(32), lastD = {};
      function base() { return Math.min(W * (wide ? 0.2 : 0.42), HZ * 0.34) * (0.65 + S.k.size * 0.7); }

      function burst(x, y, R, lv, shp, a, b, ang, vx, vy, half) {
        var cnt = COUNT[lv], i, k, th, sp, v = R * DRAG[lv];
        if (lv === 0 && R < base() * 0.6) cnt = 20;
        for (i = 0; i < cnt && n < MAX; i++) {
          k = n++;
          th = ang + i / cnt * TAU;
          if (lv === 0) {
            if (shp === RING) sp = i % 3 ? 1 : 0.5;
            else if (shp === PETAL) sp = 0.45 + 0.55 * Math.abs(Math.cos(th * 2.5 - ang * 2.5));
            else sp = i % 2 ? S.rand(0.88, 1) : S.rand(0.38, 0.72);
          } else sp = shp === PETAL ? 0.5 + 0.5 * Math.abs(Math.cos((th - ang) * 1.5)) : S.rand(0.8, 1);
          if (half) th = -Math.PI * (0.08 + 0.84 * i / cnt);
          X[k] = x; Y[k] = y; VX[k] = Math.cos(th) * v * sp + vx; VY[k] = Math.sin(th) * v * sp + vy;
          AGE[k] = 0; LIFE[k] = LIFES[lv] * S.rand(0.86, 1.14) * (shp === WILLOW ? 1.25 : 1);
          RAD[k] = R; ANG[k] = th; LV[k] = lv; SHP[k] = shp; CA[k] = a; CB[k] = b; HF[k] = half ? 1 : 0;
        }
        if (lv === 0) {
          lights.push({ x: x, y: y, r: R * 1.25, a: 0, e: 1, c: a });
          if (lights.length > 8) lights.shift();
        }
      }
      function fire(x, y, R, a, b, half) { burst(x, y, R, 0, Math.floor(S.rand(0, 4)), a, b, S.rand(0, TAU), 0, 0, half); }
      function pair() { turn = (turn + 1 + Math.floor(S.rand(0, 3))) % PAIRS.length; return PAIRS[turn]; }
      function spot() {
        side = (side + 0.382) % 1;
        return { x: W * (0.12 + 0.76 * side), y: HZ * S.rand(wide ? 0.24 : 0.16, wide ? 0.5 : 0.62) };
      }
      function step(dt) {
        var i, k, wx = (S.k.wind - 0.15) * 60 * u, G = 46 * u;
        for (i = n - 1; i >= 0; i--) {
          var lv = LV[i], d = Math.exp(-DRAG[lv] * (SHP[i] === WILLOW ? 0.8 : 1) * dt);
          AGE[i] += dt;
          VX[i] = VX[i] * d + wx * dt * 1.5; VY[i] = VY[i] * d + G * (SHP[i] === WILLOW ? 2.1 : 1) * dt;
          X[i] += VX[i] * dt; Y[i] += VY[i] * dt;
          var dead = AGE[i] >= LIFE[i];
          if (dead || (Y[i] > HZ && !HF[i])) {
            var x = X[i], y = Y[i], R = RAD[i], sh = SHP[i], a = CA[i], b = CB[i], an = ANG[i], vx = VX[i] * 0.3, vy = VY[i] * 0.3;
            k = --n;
            if (i !== k) {
              X[i] = X[k]; Y[i] = Y[k]; VX[i] = VX[k]; VY[i] = VY[k]; AGE[i] = AGE[k]; LIFE[i] = LIFE[k]; RAD[i] = RAD[k];
              ANG[i] = ANG[k]; LV[i] = LV[k]; SHP[i] = SHP[k]; CA[i] = CA[k]; CB[i] = CB[k]; HF[i] = HF[k];
            }
            if (dead && lv < 2) burst(x, y, R * (lv ? 0.42 : 0.3), lv + 1, sh, b, lv ? b : a, an, vx, vy, false);
          }
        }
      }
      /* 開いた時点で、もう何発か開いている */
      (function () {
        var i, s, p;
        for (i = 0; i < 3; i++) { s = spot(); p = pair(); fire(s.x, s.y, base() * S.rand(0.85, 1.1), p[0], p[1]); for (var j = 0; j < 14; j++) step(0.04); }
      })();

      function draw(dt) {
        var i, t = S.t, fr = Math.min(2, dt * 60), col, tmp = [0, 0, 0];
        for (i = 0; i < n; i++) {
          var q = AGE[i] / LIFE[i], lv = LV[i], x1 = X[i], y1 = Y[i], x0 = x1 - VX[i] * dt, y0 = y1 - VY[i] * dt;
          var sp = Math.hypot(x1 - x0, y1 - y0), A = S.pal[CA[i]], Z = S.pal[7];
          /* 開いた瞬間は白っぽく、すぐ色がつく */
          var wt = Math.max(0, 0.7 - q * 3.5) + (lv === 2 ? 0.25 : 0);
          tmp = [A[0] + (Z[0] - A[0]) * wt, A[1] + (Z[1] - A[1]) * wt, A[2] + (Z[2] - A[2]) * wt];
          var a = [0.95, 0.8, 0.7][lv] * (lv === 2 ? 1 - q * q : 1 - 0.45 * q) * Math.min(1, 0.12 + sp / (2.6 * u * fr));
          var w = [2.5, 1.7, 1.3][lv] * Math.max(u, 0.75);
          g.line(x0, y0, x1, y1, w, tmp, a, 0.5);
          if (HF[i] && y1 > HZ) continue;
          /* 川への映りこみ */
          var ry = HZ + (HZ - y1) * 0.417;
          if (ry > H) continue;
          var dp = (ry - HZ) / (H - HZ), wx = Math.sin(ry / u * 0.22 - t * 2.2 + Math.sin(x1 / u * 0.02) * 2) * (2 + 9 * dp) * u;
          g.line(x1 + wx - (2 + 3 * dp) * u, ry, x1 + wx + (2 + 3 * dp) * u, ry, 1.5 * u, tmp, a * 0.12, 0.8);
        }
        for (i = shells.length - 1; i >= 0; i--) {
          var s = shells[i], o = s.t; s.t += dt / s.T;
          if (s.t >= 1) { fire(s.x1, s.y1, s.R, s.p[0], s.p[1]); if (s.R > base() * 0.9) S.ping(s.x1, s.y1, 0.4); shells.splice(i, 1); continue; }
          var e0 = 1 - (1 - o) * (1 - o), e1 = 1 - (1 - s.t) * (1 - s.t), wb = Math.sin(s.t * 26) * 1.5 * u;
          col = S.pal[2];
          var ax = s.x0 + (s.x1 - s.x0) * e0, ay = HZ + (s.y1 - HZ) * e0, bx = s.x0 + (s.x1 - s.x0) * e1 + wb, by = HZ + (s.y1 - HZ) * e1;
          g.line(ax, ay, bx, by, 2.4 * u, col, 0.4 * (1 - s.t * 0.7), 0.6);
          g.line(bx - 4 * u, HZ + (HZ - by) * 0.417, bx + 4 * u, HZ + (HZ - by) * 0.417, 1.6 * u, col, 0.12, 0.8);
        }
      }

      return {
        frame: function (dt) {
          var i, l, s;
          next -= dt;
          if (next <= 0) {
            next = S.rand(0.75, 1.25) * (2.5 - S.k.rate * 2.1);
            s = spot();
            shells.push({ x0: s.x + S.rand(-0.06, 0.06) * W, x1: s.x, y1: s.y, t: 0, T: S.rand(1.1, 1.5), R: base() * S.rand(0.75, 1.15), p: pair() });
          }
          step(dt); draw(dt);
          uB.fill(0);
          for (i = lights.length - 1; i >= 0; i--) {
            l = lights[i]; l.a += dt;
            var e = Math.min(1, l.a * 5) * Math.exp(-l.a * 0.75);
            if (l.a > 6) { lights.splice(i, 1); continue; }
            uB.set([l.x, l.y + l.a * 8 * u, l.r * (0.7 + l.a * 0.12), e], i * 4);
            uBc.set(S.pal[l.c], i * 4);
          }
        },
        uniforms: function () { return { uHz: HZ, uB: uB, uBc: uBc }; },
        down: function (p) {
          var i, R = base(), half = p.y > HZ;
          for (i = 0; i < n; i++) {
            var dx = X[i] - p.x, dy = Y[i] - p.y, d = Math.hypot(dx, dy) || 1;
            if (d < R * 1.3) { var f = (1 - d / R / 1.3) * R * 2.6 / d; VX[i] += dx * f; VY[i] += dy * f; }
          }
          var c = pair(); fire(p.x, p.y, R, c[0], c[1], half);
          lastD[p.id] = { x: p.x, y: p.y };
        },
        drag: function (p) {
          var o = lastD[p.id];
          if (!o || Math.hypot(p.x - o.x, p.y - o.y) < 62 * u) return;
          o.x = p.x; o.y = p.y;
          var c = pair();
          fire(p.x, p.y, base() * 0.42, c[0], c[1], p.y > HZ);
        },
        up: function (p) { delete lastD[p.id]; }
      };
    }
  });
})();
