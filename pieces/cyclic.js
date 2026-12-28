/* CYCLIC — 循環セルオートマトン。マスの状態を GPU で進め、なめらかな位相にならして、波の面に沿った短い線の群れで描く */
PULSE.piece('cyclic', {
  pal: ['#05030d', '#0e0a2a', '#2a1b86', '#7b2ee0', '#ff3fa0', '#ffd9ec', '#ffb14a'],
  look: { bloom: 0.75, thr: 0.8, grain: 0.035, vig: 0.36 },
  music: { mood: 'glass', touch: 'keys' },
  ctl: [
    { k: 'pace', label: 'PACE', v: 0.3 },
    { k: 'net', opts: ['ROUND', 'SQUARE'] },
    { k: 'shuffle', label: 'SHUFFLE', act: true }
  ],
  sims: [{
    /* r=いまの状態 g=1 つ前の状態 b=触った印 */
    name: 'c', scale: 0.14, max: 150, steps: 1, filter: 'nearest', wrap: 'repeat',
    frag: `
uniform float uInit;
uniform float uGo;       // このフレームで 1 世代進める
uniform float uN;        // 状態の数
uniform vec4 uWave[3];   // 最初の模様: 波の向き x, y・強さ・ずれ
uniform vec4 uCore[5];   // 最初の模様: 渦の芯 x, y（0..1）・巻く向き
uniform vec4 uVort[4];   // 押した場所: x, y（CSS px）・半径・巻く向き
uniform vec4 uLine[6];   // なぞった場所: x, y・半径
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  ivec2 sz = textureSize(uSelf, 0), ic = ivec2(gl_FragCoord.xy);
  vec2 fb = vec2(sz), cp = uv * fb;
  if (uInit > .5) {
    /* なめらかな位相の場に渦の芯を埋めこんで始める。でたらめから始めるより早く渦がそろう */
    float ph = 0.;
    for (int i = 0; i < 3; i++) ph += uWave[i].z * sin(dot(cp, uWave[i].xy) + uWave[i].w);
    ph *= uN * .6;
    for (int i = 0; i < 5; i++) { vec2 d = cp - uCore[i].xy * fb; ph += uCore[i].z * atan(d.y, d.x) / TAU * uN; }
    float st0 = mod(floor(ph), uN);
    return vec4(st0, st0, 0., 1.);
  }
  vec4 s = texelFetch(uSelf, ic, 0);
  float st = s.r, pv = s.g, mk = s.b * .988;
  if (uGo > .5) {
    /* まわりに「次の状態」のマスが足りていれば、1 つ進む */
    pv = st;
    float nx = mod(st + 1., uN);
    int hit = 0, lim = uK[1] > .5 ? 2 : 5;
    for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
      int d2 = i * i + j * j;
      if (d2 == 0 || d2 > lim) continue;
      if (abs(texelFetch(uSelf, (ic + ivec2(i, j) + sz) % sz, 0).r - nx) < .5) hit++;
    }
    if (hit >= (uK[1] > .5 ? 1 : 2)) st = nx;
  }
  float cell = uRes.x / fb.x;
  for (int i = 0; i < 4; i++) {
    vec4 v = uVort[i];
    if (v.z <= 0.) continue;
    vec2 d = (xy - v.xy) / cell;
    float q = length(d) / (v.z / cell);
    if (q < 1.) { st = mod(floor(atan(d.y, d.x) / TAU * uN * v.w) + uN * 2., uN); pv = st; mk = max(mk, 1. - q * .4); }
  }
  for (int i = 0; i < 6; i++) {
    vec4 v = uLine[i];
    if (v.z <= 0.) continue;
    float d = length(xy - v.xy) / cell;
    if (d < v.z / cell) { st = d < 1.3 ? 0. : uN - 1.; pv = st; mk = 1.; }
  }
  return vec4(st, pv, mk, 1.);
}`
  }, {
    /* 状態を向き（cos, sin）にして、場所と時間でならしたもの。rg=向き b=触った印 */
    name: 'v', scale: 0.28, max: 300, steps: 1, wrap: 'repeat',
    frag: `
uniform float uInit;
uniform float uMix;      // 前の世代 → 今の世代（0..1）
uniform float uN;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 sz = vec2(textureSize(u_c, 0));
  vec2 gp = uv * sz - .5, id = floor(gp), f = gp - id;
  vec2 acc = vec2(0.); float mk = 0.;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    vec4 t = texelFetch(u_c, ivec2(mod(id + vec2(float(i), float(j)), sz)), 0);
    float d = t.r - t.g; d -= uN * round(d / uN);
    float ph = (t.g + d * uMix) / uN * TAU;
    float w = (i == 0 ? 1. - f.x : f.x) * (j == 0 ? 1. - f.y : f.y);
    acc += w * vec2(cos(ph), sin(ph)); mk += w * t.b;
  }
  if (uInit > .5) return vec4(acc, mk, 1.);
  vec2 e = uPx;
  vec4 s = (texture(uSelf, uv + e * .5) + texture(uSelf, uv - e * .5) + texture(uSelf, uv + e * vec2(.5, -.5)) + texture(uSelf, uv + e * vec2(-.5, .5))) * .25;
  return vec4(mix(s.rg, acc, .4), mix(s.b, mk, .3), 1.);
}`
  }],
  frag: `
vec3 band(float t) {   // 波の後ろ（暗い藍）→ 波の先頭（白に近い桃色）
  vec3 c = mix(uPal[1], uPal[2], smoothstep(0., .3, t));
  c = mix(c, uPal[3], smoothstep(.25, .58, t));
  c = mix(c, uPal[4], smoothstep(.52, .9, t));
  return mix(c, uPal[5], smoothstep(.9, 1., t) * .35);
}
float phase(vec2 uv) { vec2 v = texture(u_v, uv).rg; return atan(v.y, v.x) / TAU; }
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 sz = vec2(textureSize(u_c, 0)), e = 1. / sz;
  vec4 s = texture(u_v, uv);
  float amp = sat(length(s.rg) * 1.15), mk = sat(s.b * 1.3);
  /* 状態が 0 に戻った直後がいちばん明るく、進むにつれて暗くなる */
  float w = fract(atan(s.g, s.r) / TAU + 1.);
  float t = pow(1. - w, 1.55) * amp;
  vec3 base = band(t);
  /* マスごとに、波の面に沿った短い線を 1 本置く。明るいところほど太く長い */
  vec2 gp = uv * sz, id = floor(gp), cg = gp - id - .5, cu = (id + .5) * e;
  vec4 sc = texture(u_v, cu);
  float wc = fract(atan(sc.g, sc.r) / TAU + 1.), ac = sat(length(sc.rg) * 1.15);
  float tc = pow(1. - wc, 1.55) * ac;
  float dx = phase(cu + vec2(e.x, 0.)) - phase(cu - vec2(e.x, 0.)), dy = phase(cu + vec2(0., e.y)) - phase(cu - vec2(0., e.y));
  vec2 dir = vec2(dx - round(dx), dy - round(dy));
  float gl = length(dir);
  dir = gl > 1e-4 ? dir / gl : vec2(1., 0.);
  float along = dot(cg, vec2(-dir.y, dir.x)), across = dot(cg, dir);
  float len = .2 + .34 * tc, wid = .07 + .16 * tc;
  float dash = smoothstep(wid + .07, wid - .05, abs(across)) * smoothstep(len + .08, len - .04, abs(along));
  vec3 lit = band(sat(tc * 1.08 + .05));
  /* 左上から光が当たっているように、光へ向いた波の面を明るくする */
  float face = dot(dir, normalize(vec2(-.6, -.8))) * sat(gl * 14.);
  vec3 c = base * (.34 + .1 * face);
  c = mix(c, lit * (1.05 + .35 * face), dash * (.35 + .65 * ac));
  /* 波の先頭は細く光る */
  float crest = (smoothstep(.045, 0., w) + smoothstep(.975, 1., w) * .5) * amp;
  c += mix(uPal[5], uPal[4], .4) * crest * .55;
  /* 触ったところは金色に染まり、波に乗って薄れる */
  c = mix(c, uPal[6] * (lum(c) * 1.9 + .06 + crest * .5), mk * .9) + uPal[6] * mk * mk * .12;
  float pt = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 9000.) * uPtr.w;
  c += uPal[6] * pt * .06;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H;
    /* sim の 1 マスが画面の何 px か（エンジンと同じ決め方） */
    var sw = Math.round(W * 0.14), sh = Math.round(H * 0.14), m = Math.max(sw, sh);
    if (m > 150) sw = Math.round(sw * 150 / m);
    var cell = W / sw;
    var waves = new Float32Array(12), cores = new Float32Array(20);
    var vort = new Float32Array(16), line = new Float32Array(24), ov = new Float32Array(16), ol = new Float32Array(24), nv = 0, nl = 0;
    var acc = 0, mix = 0, go = 0, next = 14;
    function init() {
      var i;
      for (i = 0; i < 3; i++) waves.set([S.rand(-0.07, 0.07), S.rand(-0.07, 0.07), S.rand(0.5, 1.4), S.rand(0, 6.283)], i * 4);
      for (i = 0; i < 5; i++) cores.set([S.rand(0.08, 0.92), S.rand(0.1, 0.9), Math.random() < 0.5 ? 1 : -1, 0], i * 4);
      S.resetSim('c'); S.resetSim('v');
    }
    function vortex(x, y, r) { if (nv < 4) { vort.set([x, y, r, Math.random() < 0.5 ? 1 : -1], nv * 4); nv++; } }
    init();
    return {
      frame: function (dt) {
        var per = 1 / (3 + S.k.pace * 11);
        acc += dt; go = 0;
        if (acc >= per) { acc = 0; go = 1; }
        mix = go ? 0 : Math.min(1, acc / per);
        /* ときどき、どこかに新しい渦の芯ができる */
        next -= dt;
        if (next < 0) { next = S.rand(16, 28); var x = S.rand(0.1, 0.9) * W, y = S.rand(0.1, 0.9) * H; vortex(x, y, cell * 5); S.ping(x, y, 0.3); }
      },
      uniforms: function () {
        ov.set(vort); ol.set(line); vort.fill(0); line.fill(0); nv = nl = 0;
        return { uGo: go, uMix: mix, uN: S.k.net ? 14 : 12, uWave: waves, uCore: cores, uVort: ov, uLine: ol };
      },
      down: function (p) { vortex(p.x, p.y, cell * 7); },
      drag: function (p) {
        var d = Math.hypot(p.x - p.px, p.y - p.py), n = Math.min(3, Math.ceil(d / (cell * 1.6)));
        for (var i = 1; i <= n && nl < 6; i++, nl++) line.set([p.px + (p.x - p.px) * i / n, p.py + (p.y - p.py) * i / n, cell * 2.3, 0], nl * 4);
      },
      set: function (k) { if (k === 'shuffle' || k === 'net') init(); }
    };
  }
});
