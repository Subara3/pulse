/* BONFIRE — 夜の森の焚き火。熱い空気ほど速く昇る流れを GPU の上で解き、熱が冷めきったところが炎の縁になる。
   薪・石・木立は frag で描いて、炎の明かりで照らす。火の粉だけ光の点 */
(function () {
  var HEAD = `
uniform float uInit;
uniform vec4 uFi;       // 火の中心 x, 根元の y, 半分の幅, 長さの単位
uniform vec4 uWi;       // 風, 火の勢い, はぜた場所 x, はぜた強さ
#define DT clamp(uDT, .004, .034)
`;
  PULSE.piece('bonfire', {
    /*     0 闇      1 夜の藍    2 おき火   3 朱       4 橙       5 黄       6 青い根元  7 苔 */
    pal: ['#03050b', '#14304a', '#6a1206', '#e8370c', '#ff8b1e', '#ffd583', '#4d74ff', '#3f6b4c'],
    look: { bloom: 0.75, thr: 0.72, grain: 0.03, vig: 0.34 },
    music: { mood: 'warm', touch: 'soft' },
    ctl: [
      { k: 'fire', label: 'FIRE', v: 0.55 },
      { k: 'wind', label: 'WIND', v: 0.35 }
    ],
    sims: [{
      name: 'p', scale: 0.3, max: 400, steps: 18,
      frag: HEAD + `
vec4 pix(vec2 xy, vec2 uv, vec2 q) {
  if (uInit > .5) return vec4(0.);
  vec2 e = uPx;
  float s = texture(uSelf, uv - vec2(e.x, 0.)).r + texture(uSelf, uv + vec2(e.x, 0.)).r
          + texture(uSelf, uv - vec2(0., e.y)).r + texture(uSelf, uv + vec2(0., e.y)).r;
  float dv = .5 * (texture(u_v, uv + vec2(e.x, 0.)).x - texture(u_v, uv - vec2(e.x, 0.)).x
                 + texture(u_v, uv + vec2(0., e.y)).y - texture(u_v, uv - vec2(0., e.y)).y);
  return vec4((s - dv) * .25 * smoothstep(0., .03, uv.y), 0., 0., 1.);
}`
    }, {
      name: 'v', scale: 0.3, max: 400,
      frag: HEAD + `
vec2 proj(vec2 c) {
  vec2 e = 1. / vec2(textureSize(u_p, 0));
  return texture(uSelf, c).xy - .5 * vec2(texture(u_p, c + vec2(e.x, 0.)).r - texture(u_p, c - vec2(e.x, 0.)).r,
                                          texture(u_p, c + vec2(0., e.y)).r - texture(u_p, c - vec2(0., e.y)).r);
}
vec4 pix(vec2 xy, vec2 uv, vec2 q) {
  if (uInit > .5) return vec4(0., 0., 0., 1.);
  vec2 e = uPx; float u = uFi.w;
  vec2 v = proj(uv - proj(uv) * DT / uRes);
  /* 渦がぼやけて消えないように巻き直す。炎の舌はここから生まれる */
  float cc = texture(uSelf, uv).z;
  vec2 gw = vec2(abs(texture(uSelf, uv + vec2(e.x, 0.)).z) - abs(texture(uSelf, uv - vec2(e.x, 0.)).z),
                 abs(texture(uSelf, uv + vec2(0., e.y)).z) - abs(texture(uSelf, uv - vec2(0., e.y)).z));
  v += .13 * vec2(gw.y, -gw.x) / (length(gw) + .8 * u) * cc;
  float curl = texture(uSelf, uv + vec2(e.x, 0.)).y - texture(uSelf, uv - vec2(e.x, 0.)).y
             - texture(uSelf, uv + vec2(0., e.y)).x + texture(uSelf, uv - vec2(0., e.y)).x;
  float T = texture(u_t, uv).r;
  v.y -= 1050. * u * T * DT;
  /* 風と、炎のまわりの細かい乱れ */
  float n = n3(vec3(xy / u * .012, uT * .7)) - .5, m = n3(vec3(xy / u * .03 + 40., uT * 1.6)) - .5;
  v.x += u * DT * (uWi.x * 260. * smoothstep(uFi.y, uFi.y - 300. * u, xy.y) + (n * 420. + m * 620.) * smoothstep(.02, .3, T));
  for (int i = 0; i < 5; i++) {
    vec4 f = uPtrs[i];
    if (f.z < .5) continue;
    vec2 r = xy - f.xy;
    if (i == 0) v = mix(v, clamp(uPv, -620. * u, 620. * u), exp(-dot(r, r) / (4200. * u * u)) * min(1., length(uPv) / (140. * u)) * .4);
  }
  v *= exp(-DT * .85);
  v *= smoothstep(0., .02, uv.x) * smoothstep(1., .98, uv.x);
  v.y *= smoothstep(1., .95, uv.y);
  return vec4(clamp(v, -900. * u, 900. * u), curl, 1.);
}`
    }, {
      /* 熱: r = 温度, g = 指でともした火 */
      name: 't', scale: 0.7, max: 960,
      frag: HEAD + `
vec4 pix(vec2 xy, vec2 uv, vec2 q) {
  float u = uFi.w;
  vec2 d = (xy - uFi.xy) / uFi.z;
  if (uInit > .5) {
    float h = -d.y / 2.;
    float w = .95 * pow(sat(1. - h), .7);
    return vec4(sat(1.2 - abs(d.x + .3 * h * sin(h * 7.)) / max(w, .05)) * step(0., h) * step(h, 1.) * (.5 + .7 * n2(xy / u * .02)), 0., 0., 1.);
  }
  vec2 b = uv - texture(u_v, uv).xy * DT / uRes;
  vec4 s = texture(uSelf, b);
  /* 冷めかけたところほど早く冷める。だから炎の縁がはっきりする */
  s.r = max(0., s.r - DT * (.4 + .62 * (1. - sat(s.r))));
  /* 薪の上で燃える。燃える場所は少しずつ移る */
  float g = exp(-pow(abs(d.x) * 1.22, 4.)) * exp(-pow((d.y + .12 + .16 * (1. - d.x * d.x)) * 5.5, 2.));
  float fl = smoothstep(.34, .72, n2(vec2(xy.x / u * .021 + uT * .23, uT * 1.1)) * .65 + n2(vec2(xy.x / u * .055, uT * 2.3 + 9.)) * .4);
  float px = (xy.x - uWi.z) / (60. * u);
  /* 燃えている場所の熱へ近づける（足し続けると白い塊になる） */
  float hot = g * (.46 + .56 * fl) * (.55 + .45 * uWi.y) + g * uWi.w * .5 * exp(-px * px);
  s.r += max(0., hot - s.r) * (1. - exp(-DT * 11.));
  for (int i = 0; i < 5; i++) {
    vec4 f = uPtrs[i];
    if (f.z < .5) continue;
    float r = length((xy - f.xy) / u);
    s.r += max(0., 1.05 * exp(-r * r / 900.) - s.r) * (1. - exp(-DT * 14.));
  }
  s.r = min(s.r, 1.25);
  return vec4(s.r, 0., 0., 1.);
}`
    }],
    frag: `
uniform vec4 uFi;
uniform vec4 uWi;
uniform float uGl;      // 明かりの強さ（ゆっくり揺れる）
vec3 fireC(float t) {
  vec3 c = mix(uPal[2] * .9, uPal[3] * 1.05, smoothstep(.08, .32, t));
  c = mix(c, uPal[4] * .95, smoothstep(.3, .62, t));
  return mix(c, uPal[5] * .92, smoothstep(.62, 1., t));
}
/* 薪 1 本。a, b = 両端, r = 太さ（火の幅を 1 とした座標） */
vec4 wood(vec2 q, vec2 a, vec2 b, float r, float k) {
  vec2 ab = b - a; float L = length(ab); vec2 ax = ab / L, nr = vec2(-ax.y, ax.x);
  if (nr.y > 0.) nr = -nr;                     // nr は上向き
  float s = dot(q - a, ax), h = dot(q - a, nr) / r;
  h += .1 * (n2(vec2(s * 9., k * 7.)) - .5);
  float px = PS(1.5) * uRes.y / uFi.z * .5 / r;
  float en = .28 * r * sqrt(max(0., 1. - h * h));
  float m = smoothstep(1. + px, 1. - px, abs(h)) * smoothstep(-en - .01, -en + .01, s) * smoothstep(L + en + .01, L + en - .01, s);
  if (m <= 0.) return vec4(0.);
  float bark = n2(vec2(s * 10., h * 7. + k * 11.)) * .6 + n2(vec2(s * 34., h * 15. + k * 5.)) * .4;
  float ck = abs(n2(vec2(s * 5., h * 3.4 + k * 9.)) - .5) + .5 * abs(n2(vec2(s * 13. + 7., h * 1.6 + k * 4.)) - .5);
  float mid = exp(-pow(length(q * vec2(.95, 1.)), 4.));     // 火の芯に近いほど焼けている
  vec3 c = vec3(.05, .032, .024) * (.3 + bark);
  c += uPal[4] * .3 * bark * smoothstep(-.2, 1., h) * uGl * exp(-abs(q.x) * .9);
  float puls = .55 + .45 * n2(vec2(s * 4. + k * 3., uT * .35));
  c += (uPal[3] * 1.3 + uPal[4] * .5 * puls) * smoothstep(.085, .0, ck) * mid * puls;
  c += uPal[3] * .25 * smoothstep(.45, .8, bark) * mid * puls;
  /* 切り口 */
  float cut = length(vec2((s - L) / max(.28, .01) / r, h));
  if (s > L - .28 * r * sqrt(max(0., 1. - h * h)) && k < 3.5) c = mix(vec3(.2, .1, .045), vec3(.09, .04, .02), .5 + .5 * sin(cut * 24.)) * (.6 + .6 * uGl * smoothstep(-1., 1., h));
  return vec4(c * m, m);
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float u = uFi.w, gy = uFi.y;
  vec2 f = (xy - uFi.xy) / uFi.z;
  vec2 lp = f - vec2(0., -.75);
  float near = uGl / (1. + dot(lp, lp) * .55);
  /* 夜空 */
  vec3 c = mix(uPal[0], uPal[1] * .42, smoothstep(-.1, .8, uv.y));
  vec2 sg = xy / (26. * u), si = floor(sg); vec2 sr = h22(si);
  c += uPal[5] * .5 * smoothstep(.07, .02, length(fract(sg) - .2 - .6 * sr)) * step(.82, h21(si + 3.)) * smoothstep(.7, .1, uv.y);
  /* 木立: 奥から手前へ 3 列。火に向いた側だけ明るい */
  for (int i = 0; i < 3; i++) {
    float z = float(i), w = (105. + z * 85.) * u, x = (xy.x - uFi.x) / w + z * 3.37 + .5;
    float id = floor(x), r = h21(vec2(id, z + 2.));
    float hw = (.085 + .06 * r) * (1. + .5 * smoothstep(-.25, .25, f.y) + .12 * (n2(vec2(xy.y / u * .03, id)) - .5));
    float cx = (fract(x) - .5) - (r - .5) * .45 - .05 * sin(xy.y / u * .006 + r * 20.);
    float a = smoothstep(hw + 1.5 / w, hw - 1.5 / w, abs(cx));
    /* 梢 */
    float lf = smoothstep(.0, .12, fbm2(xy / u * (.016 - z * .003) + z * 17.) - .3 - uv.y * (1.15 - z * .1));
    float side = cx / hw * -sign(f.x + .001);
    float bk = .45 + .9 * n2(vec2(cx * 60., xy.y / u * .035 + id * 5.));
    vec3 tc = uPal[1] * (.055 - z * .015) + mix(uPal[4], uPal[3], .4) * near * near * (.1 + .16 * z) * bk * smoothstep(-.7, 1., side);
    vec3 lc = uPal[7] * (.035 - .008 * z) + mix(uPal[7], uPal[4], .45) * near * near * (.16 + .06 * z) * (.2 + 1.1 * fbm2(rot(.6 + z) * xy / u * .07 + z * 9.));
    c = mix(c, tc, a);
    c = mix(c, lc, lf);
  }
  /* 地面 */
  float gr = smoothstep(-.2, -.12, f.y + .05 * n2(vec2(xy.x / u * .02, 3.)));
  vec2 gp = vec2(f.x, (f.y - .1) * 2.6);
  float gd = .35 + .8 * fbm2(vec2(f.x * 9., f.y * 26.)) ;
  vec3 gc = mix(uPal[7] * .02, uPal[4] * .26, exp(-dot(gp, gp) * .32) * uGl) * gd + uPal[1] * .02;
  c = mix(c, gc, gr);
  /* 炎のうしろの明るい空気 */
  c += uPal[3] * .1 * uGl * exp(-dot(lp, lp) * .7);
  /* 奥の石 */
  float T = texture(u_t, uv).r;
  vec2 q = f;
  vec4 k;
  k = wood(q, vec2(-.75, .16), vec2(.5, -.34), .11, 4.); c = c * (1. - k.a) + k.rgb;
  k = wood(q, vec2(.72, .16), vec2(-.42, -.38), .105, 5.); c = c * (1. - k.a) + k.rgb;
  /* 炎。薄いところは赤く透け、根元に青 */
  float op = smoothstep(.07, .2, T);
  c = c * (1. - .75 * op) + fireC(T) * op * (.65 + .6 * T);
  c += uPal[6] * .2 * smoothstep(.02, .14, T) * smoothstep(.4, .14, T) * exp(-pow((f.y + .05) * 5., 2.));
  k = wood(q, vec2(-1., .2), vec2(.42, -.1), .125, 1.); c = c * (1. - k.a) + k.rgb;
  k = wood(q, vec2(.98, .24), vec2(-.5, -.02), .13, 2.); c = c * (1. - k.a) + k.rgb;
  k = wood(q, vec2(-.62, .33), vec2(.6, .25), .125, 3.); c = c * (1. - k.a) + k.rgb;
  /* 手前の石の輪 */
  for (int i = 0; i < 9; i++) {
    float t = float(i) / 8., an = (t - .5) * 2.9, r = h11(float(i) + 4.);
    vec2 o = vec2(sin(an) * 1.32, .14 + .4 * cos(an)), sz = vec2(.17 + .05 * r, .115 + .035 * r);
    vec2 d = (q - o) / sz;
    d *= 1. + .16 * (n2(vec2(atan(d.y, d.x) * 1.3 + 9., float(i) * 5.)) - .5);
    float l = length(d), a = smoothstep(1.03, .97, l);
    c *= 1. - .55 * smoothstep(1.5, .8, length((q - o - vec2(.0, .05)) / sz)) * (1. - a);
    if (a <= 0.) continue;
    vec3 nn = vec3(d, sqrt(max(0., 1. - l * l)));
    vec2 to = normalize(vec2(0., -.45) - o);
    float li = max(0., dot(nn, normalize(vec3(to, .5))) + .12);
    float tx = .55 + .7 * fbm2(q * 16. + float(i));
    c = mix(c, (uPal[1] * .1 * (.4 + nn.z) + uPal[4] * .5 * li * li * uGl + uPal[3] * .05) * tx, a);
  }
  /* 指の明かり */
  for (int i = 0; i < 5; i++) {
    vec4 t = uPtrs[i];
    if (t.z < .5) continue;
    vec2 d = (xy - t.xy) / u;
    c += uPal[4] * .13 * exp(-dot(d, d) / 26000.) * min(1., t.w * 4.);
  }
  return vec4(max(c, 0.), 1.);
}`,
    make: function (S) {
      var W = S.W, H = S.H, g = S.g, pal = S.pal;
      var R = Math.min(W * 0.33, H * 0.34), u = R / 245, FX = W / 2, FY = H * (H > W ? 0.8 : 0.8);
      var fi = [FX, FY, R, u], wi = [0, 1, FX, 0], gl = 1, pop = 3, popA = 0, seed = Math.random() * 100;
      /* 火の粉 */
      var N = 260, X = new Float32Array(N), Y = new Float32Array(N), VX = new Float32Array(N), VY = new Float32Array(N),
        L = new Float32Array(N), D = new Float32Array(N), Z = new Float32Array(N), at = 0, acc = 0, col = [0, 0, 0];
      function spark(x, y, vx, vy, life) {
        X[at] = x; Y[at] = y; VX[at] = vx; VY[at] = vy; L[at] = 1; D[at] = 1 / life; Z[at] = 0.6 + Math.random() * Math.random() * 1.9;
        at = (at + 1) % N;
      }
      function burst(x, y, n, k) {
        for (var i = 0; i < n; i++) {
          var a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, v = (60 + Math.random() * 260) * u * k;
          spark(x + S.rand(-14, 14) * u, y + S.rand(-10, 10) * u, Math.cos(a) * v, Math.sin(a) * v, S.rand(1.6, 4.2));
        }
      }
      for (var i0 = 0; i0 < 70; i0++) spark(FX + S.rand(-0.7, 0.7) * R, S.rand(0, FY), S.rand(-20, 20), -S.rand(60, 160) * u, S.rand(1.5, 5));
      function wind(t) { return Math.sin(t * 0.23 + seed) * 0.6 + Math.sin(t * 0.61 + seed * 2) * 0.4; }
      return {
        frame: function (dt) {
          var t = S.t, i, power = 0.55 + S.k.fire * 0.9;
          wi[0] = wind(t) * S.k.wind * 2.4;
          wi[1] = power * (0.92 + 0.14 * Math.sin(t * 0.37 + seed));
          pop -= dt; popA *= Math.exp(-dt * 2.2);
          if (pop < 0) {
            /* 薪がはぜる */
            pop = S.rand(5, 10); popA = 1.3; wi[2] = FX + S.rand(-0.6, 0.6) * R;
            burst(wi[2], FY - 0.15 * R, 34, 1); S.ping(wi[2], FY, 0.35);
          }
          wi[3] = popA;
          var tg = 0.8 + 0.28 * power * (0.85 + 0.15 * Math.sin(t * 2.1) * Math.sin(t * 1.3 + 1)) + popA * 0.08;
          gl += (tg - gl) * Math.min(1, dt * 4);
          acc += dt * (12 + 20 * S.k.fire);
          while (acc > 1) { acc--; spark(FX + S.rand(-0.75, 0.75) * R, FY - S.rand(0.05, 0.6) * R, S.rand(-30, 30) * u, -S.rand(80, 220) * u, S.rand(1.8, 5)); }
          for (i = 0; i < S.ptr.length; i++) {
            var q = S.ptr[i];
            if (Math.random() < dt * 24) spark(q.x + S.rand(-12, 12) * u, q.y - 14 * u, S.rand(-50, 50) * u, -S.rand(60, 220) * u, S.rand(1.2, 3));
          }
          for (i = 0; i < N; i++) {
            if (L[i] <= 0) continue;
            L[i] -= dt * D[i];
            var a = Math.sin(Y[i] / u * 0.013 + t * 0.9 + i) + Math.sin(X[i] / u * 0.017 - t * 0.7 + i * 0.37);
            VX[i] += (a * 95 * u + wi[0] * 80 * u - VX[i] * 0.9) * dt;
            VY[i] += (-(130 + 40 * Math.sin(i)) * u - VY[i]) * 0.9 * dt;
            X[i] += VX[i] * dt; Y[i] += VY[i] * dt;
            var l = Math.max(0, L[i]), k = l > 0.5 ? 1 : l * 2, m = (0.5 + 1.6 * l) * Math.min(1, l * 5);
            for (var c = 0; c < 3; c++) col[c] = (pal[3][c] + (pal[4][c] - pal[3][c]) * k) * m;
            var z = Z[i] * Math.max(0.8, u);
            g.line(X[i] - VX[i] * 0.045, Y[i] - VY[i] * 0.045, X[i], Y[i], 1.5 * z, col, 0.9, 0.4);
            if (Z[i] > 1.5) g.dot(X[i], Y[i], 6 * z, col, 0.05);
          }
        },
        uniforms: function () { return { uFi: fi, uWi: wi, uGl: gl }; },
        down: function (p) { burst(p.x, p.y, 26, 0.8); },
        up: function (p) { burst(p.x, p.y, 12, 0.5); }
      };
    }
  });
})();
