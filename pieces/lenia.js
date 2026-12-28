/* LENIA — なめらかなライフゲーム。濃さの場を GPU で進め、透きとおった生きものとして光を当てて描く */
PULSE.piece('lenia', {
  pal: ['#010605', '#06231b', '#128a62', '#6fe04e', '#ffd166', '#ff5fa2', '#8ff7e4'],
  look: { bloom: 0.9, thr: 0.7, grain: 0.035, vig: 0.4 },
  music: { mood: 'night', touch: 'soft' },
  tex: ['ker', 'orb'],
  ctl: [
    { k: 'pace', label: 'PACE', v: 0.5 },
    { k: 'crowd', label: 'CROWD', v: 0.5 },
    { k: 'clear', label: 'CLEAR', act: true }
  ],
  sims: [{
    /* r=濃さ g=通った跡 b=まわりから受ける力 a=触った印 */
    name: 'l', scale: 0.15, max: 150, steps: 1, wrap: 'repeat', fmt: 'rgba32f',
    frag: `
uniform float uInit;
uniform float uStepL;     // 1 回で進める時間
uniform float uGo;        // このフレームで進めるか
uniform vec2 uCap;        // 近く・広くのどちらかがこれより混んだところは溶かす（ぶつかって広がった塊）
uniform float uFree;      // 近くがこれより空いているところにだけ、ひとりでに生まれる
uniform float uPop;       // 全体がこれより混んでいたら生まれない
uniform vec4 uOrb[4];     // x, y（CSS px）, 向き, 種類（1=空いていれば生まれる 2=指が置く 3=最初に置く）
uniform vec4 uDust[6];    // x, y, 半径, 量
const int R = 13;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  if (uInit > .5) return vec4(0.);
  ivec2 sz = textureSize(uSelf, 0), ic = ivec2(gl_FragCoord.xy);
  vec4 s = texelFetch(uSelf, ic, 0);
  if (uGo < .5) return s;
  /* まわりの輪の中の濃さを、重みをつけて足し合わせる */
  float u = 0.;
  for (int j = -R; j <= R; j++) for (int i = -R; i <= R; i++) {
    float w = texelFetch(u_ker, ivec2(i + R, j + R), 0).r;
    if (w > 0.) u += w * texelFetch(uSelf, (ic + ivec2(i, j) + sz) % sz, 0).r;
  }
  /* 受ける力がちょうどよいときだけ増え、少なすぎても多すぎても減る */
  float d = u - .15;
  float a = s.r + uStepL * (2. * exp(-d * d / .00045) - 1.);
  vec2 dn = texture(u_m, uv).rg;
  float kill = max(smoothstep(uCap.x, uCap.x * 1.5, dn.r), smoothstep(uCap.y, uCap.y * 1.6, dn.g));
  a -= kill * uStepL * 1.6;
  float h = 0.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) h = max(h, texelFetch(uSelf, (ic + ivec2(i, j) + sz) % sz, 0).a);
  /* 印は生きものについて動く。水に残った分はその場でゆっくり薄れる */
  h = max(s.a * .99, h * step(.03, a) * (1. - kill) * .9985);
  vec2 fb = vec2(sz), cp = uv * fb;
  for (int k = 0; k < 4; k++) {
    vec4 o = uOrb[k];
    if (o.w <= 0.) continue;
    vec2 dl = cp - o.xy / uRes * fb;
    dl -= fb * round(dl / fb);
    if (dot(dl, dl) > 200.) continue;
    vec2 mm = texture(u_m, o.xy / uRes).rg;
    if (o.w < 1.5 && (mm.r > uFree || mm.g > uPop)) continue;
    float cs = cos(o.z), sn = sin(o.z);
    vec2 q = vec2(cs * dl.x + sn * dl.y, -sn * dl.x + cs * dl.y) + 9.5;
    if (q.x < 0. || q.y < 0. || q.x > 19. || q.y > 19.) continue;
    float v = texture(u_orb, (q + .5) / 20.).r;
    a = max(a, v);
    if (o.w > 1.5 && o.w < 2.5) h = max(h, step(.05, v));
  }
  for (int k = 0; k < 6; k++) {
    vec4 o = uDust[k];
    if (o.z <= 0.) continue;
    vec2 dl = cp - o.xy / uRes * fb;
    dl -= fb * round(dl / fb);
    float q = length(dl) / (o.z / uRes.x * fb.x);
    if (q < 1.) { float c = .5 + .5 * cos(q * PI); a += o.w * c; h = max(h, c); }
  }
  a = sat(a);
  return vec4(a, max(a * (1. - kill), s.g * .986), u, h);
}`
  }, {
    /* ぼかした濃さ。r=近く（11 マスほど） g=広く（25 マスほど）。混み具合を見るのに使う */
    name: 'm', scale: 0.0375, max: 38, steps: 1, wrap: 'repeat',
    frag: `
uniform float uInit;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  if (uInit > .5) return vec4(0.);
  vec2 e = uPx * .5, le = 1. / vec2(textureSize(u_l, 0));
  vec2 bl = (texture(uSelf, uv + e).rg + texture(uSelf, uv - e).rg + texture(uSelf, uv + vec2(e.x, -e.y)).rg + texture(uSelf, uv + vec2(-e.x, e.y)).rg) * .25;
  float src = (texture(u_l, uv + le).r + texture(u_l, uv - le).r + texture(u_l, uv + vec2(le.x, -le.y)).r + texture(u_l, uv + vec2(-le.x, le.y)).r) * .25;
  return vec4(mix(bl.r, src, .06), mix(bl.g, src, .012), 0., 1.);
}`
  }],
  frag: `
vec4 lf(vec2 uv, vec2 e) {   // 4 点をならして、拡大したときの角を取る
  return (texture(u_l, uv + e * .5) + texture(u_l, uv - e * .5) + texture(u_l, uv + e * vec2(.5, -.5)) + texture(u_l, uv + e * vec2(-.5, .5))) * .25;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 e = 1. / vec2(textureSize(u_l, 0));
  vec4 s = lf(uv, e);
  float a = s.r, tr = s.g, u = s.b, h = sat(s.a * 1.4);
  vec2 g = vec2(lf(uv + vec2(e.x, 0.), e).r - lf(uv - vec2(e.x, 0.), e).r, lf(uv + vec2(0., e.y), e).r - lf(uv - vec2(0., e.y), e).r);
  float body = smoothstep(.02, .16, a);
  /* 地: 暗い水 */
  vec3 c = mix(uPal[0], uPal[1], sat(.1 + .8 * fbm2(p * 1.2 + vec2(uT * .015, uT * .01))));
  /* 通った跡と、まわりへ届いている力の光 */
  c += uPal[2] * smoothstep(.02, .7, tr) * .24;
  c += uPal[5] * h * h * .1 * (1. - body);
  c += mix(uPal[2], uPal[5], h) * smoothstep(.0, .16, u) * (.1 + .16 * smoothstep(.1, .16, u));
  /* 体: 縁は水色の薄い膜、中は緑、芯は金色に光る */
  vec3 nrm = normalize(vec3(-g * 5., 1.));
  vec3 L = normalize(vec3(-.5, -.6, .62));
  float dif = sat(dot(nrm, L)), rim = 1. - nrm.z;
  float spec = pow(sat(reflect(-L, nrm).z), 26.);
  vec3 skin = mix(uPal[3], uPal[5], h);
  vec3 col = mix(uPal[2], skin, smoothstep(.08, .5, a));
  col = mix(col, uPal[4], smoothstep(.5, .92, a));
  col *= .3 + .95 * dif;
  col += mix(uPal[6], uPal[5], h) * rim * rim * 1.05 + uPal[6] * spec * 1.1;
  col += uPal[4] * smoothstep(.75, 1., a) * .5;
  c = mix(c, col, body * .93);
  float t = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 9000.) * uPtr.w;
  c += uPal[5] * t * .1;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, i, j;
    /* 滑るように進む形（Orbium）。20×20 の濃さの表を 100 倍した整数 */
    var ORB = [0,0,0,0,0,0,10,14,10,0,0,3,3,0,0,30,0,0,0,0,0,0,0,0,0,8,24,30,30,18,14,15,16,15,9,20,0,0,0,0,0,0,0,0,0,15,34,44,46,38,18,14,11,13,19,18,45,0,0,0,0,0,0,0,6,13,39,50,50,37,6,0,0,0,2,16,68,0,0,0,0,0,0,11,17,17,33,40,38,28,14,0,0,0,0,0,18,42,0,0,0,0,9,18,13,6,8,26,32,32,27,0,0,0,0,0,0,82,0,0,27,0,16,12,0,0,0,25,38,44,45,34,0,0,0,0,0,22,17,0,0,7,20,2,0,0,0,31,48,57,60,57,0,0,0,0,0,0,49,0,0,59,19,0,0,0,0,20,57,69,76,76,49,0,0,0,0,0,36,0,0,58,19,0,0,0,0,0,67,83,90,92,87,12,0,0,0,0,22,7,0,0,46,0,0,0,0,0,70,93,100,100,100,61,0,0,0,0,18,11,0,0,82,0,0,0,0,0,47,100,100,98,100,96,27,0,0,0,19,10,0,0,46,0,0,0,0,0,25,100,100,84,92,97,54,14,4,10,21,5,0,0,0,40,0,0,0,0,9,80,100,82,80,85,63,31,18,19,20,1,0,0,0,36,10,0,0,0,5,54,86,79,74,72,60,39,28,24,13,0,0,0,0,1,30,7,0,0,8,36,64,70,64,60,51,39,29,19,4,0,0,0,0,0,10,24,14,10,15,29,45,53,52,46,40,31,21,8,0,0,0,0,0,0,0,8,21,21,22,29,36,39,37,33,26,18,9,0,0,0,0,0,0,0,0,0,3,13,19,22,24,24,23,18,13,5,0,0,0,0,0,0,0,0,0,0,0,0,2,6,8,9,7,5,1,0,0,0,0,0];
    var ob = new Uint8Array(400), mass = 0;
    for (i = 0; i < 400; i++) { ob[i] = Math.round(ORB[i] * 2.55); mass += ORB[i] / 100; }
    S.tex('orb', 20, 20, ob, { fmt: 'r8', linear: true });
    /* 輪の形の重み。合計が 1 になるようにする */
    var R = 13, KN = 2 * R + 1, ker = new Float32Array(KN * KN), sum = 0;
    for (j = -R; j <= R; j++) for (i = -R; i <= R; i++) {
      var r = Math.hypot(i, j) / R;
      if (r <= 0 || r >= 1) continue;
      var w = Math.exp(4 - 1 / (r * (1 - r)));
      ker[(j + R) * KN + i + R] = w; sum += w;
    }
    for (i = 0; i < ker.length; i++) ker[i] /= sum;
    S.tex('ker', KN, KN, ker, { fmt: 'r32f', linear: false });

    /* sim の 1 マスが画面の何 px か（エンジンと同じ決め方） */
    var sw = Math.round(W * 0.15), sh = Math.round(H * 0.15), m = Math.max(sw, sh);
    if (m > 150) { sh = Math.round(sh * 150 / m); sw = Math.round(sw * 150 / m); }
    var cell = W / sw;
    var unit = mass / 75, go = 1, acc = 0;
    var orbs = new Float32Array(16), dusts = new Float32Array(24), oo = new Float32Array(16), od = new Float32Array(24), nd = 0;
    var queue = [], hold = 2, next = 3;
    /* ひとりでに生まれるものは、だいたい同じ向きへ進む（ぶつかりにくい）。指で置いたものは好きな向きへ進む */
    var head = S.rand(0, 6.283);
    function orb(x, y, kind) { queue.push(x, y, kind === 2 ? S.rand(0, 6.283) : head + S.rand(-0.3, 0.3), kind); }
    function seed() {
      /* 開いたときに、離れた場所へ何匹か置く */
      var n = Math.max(3, Math.min(6, Math.round(sw * sh / 2600))), pts = [];
      for (var t = 0; t < 300 && pts.length < n; t++) {
        var x = S.rand(0, W), y = S.rand(0, H), ok = true;
        for (var q = 0; q < pts.length; q++) {
          /* 場は上下左右がつながっているので、回りこんだ距離でも測る */
          var dx = Math.abs(pts[q][0] - x), dy = Math.abs(pts[q][1] - y);
          if (Math.hypot(Math.min(dx, W - dx), Math.min(dy, H - dy)) < cell * 38) ok = false;
        }
        if (ok) { pts.push([x, y]); orb(x, y, 3); }
      }
    }
    seed();
    /* 手前を漂う、ぼやけた光の粒 */
    var NB = 14, bx = new Float32Array(NB), by = new Float32Array(NB), bz = new Float32Array(NB);
    for (i = 0; i < NB; i++) { bx[i] = S.rand(0, W); by[i] = S.rand(0, H); bz[i] = S.rand(0.2, 1); }
    var bokeh = S.mix(2, 3, 0.4);
    return {
      frame: function (dt) {
        /* 1 回で進める時間は変えず（変えると形が保てない）、進める回数で速さを決める */
        acc += Math.min(2, dt * 60) * (0.3 + S.k.pace * 0.6);
        go = acc >= 1 ? 1 : 0;
        if (go) acc -= Math.floor(acc);
        head += dt * 0.012;
        next -= dt;
        if (next < 0) { next = 0.8 + 3.4 * (1 - S.k.crowd); orb(S.rand(0, W), S.rand(0, H), 1); }
        for (var i = 0; i < NB; i++) {
          var z = bz[i];
          bx[i] += (4 + 9 * z) * dt; by[i] -= (2 + 5 * z) * dt + Math.sin(S.t * 0.3 + i) * 3 * dt;
          if (bx[i] > W + 60) bx[i] = -60;
          if (by[i] < -60) by[i] = H + 60;
          g.dot(bx[i], by[i], 14 + 50 * z * z, bokeh, 0.018 + 0.03 * (1 - z));
        }
      },
      uniforms: function () {
        oo.fill(0); od.fill(0);
        if (hold > 0) hold--;
        else if (go) {
          for (var k = 0; k < 4 && queue.length; k++) oo.set(queue.splice(0, 4), k * 4);
          od.set(dusts); dusts.fill(0); nd = 0;
        }
        return {
          uOrb: oo, uDust: od, uGo: go, uStepL: 0.08,
          /* 1 匹なら、ぼかした濃さは中心でも近く 0.15・広く 0.05 ほど。広がった塊はどちらも 0.25 を超える */
          uCap: [0.2 * unit, 0.075 * unit], uFree: 0.005 * unit, uPop: mass / (sw * sh) * (2 + 7 * S.k.crowd)
        };
      },
      down: function (p) { orb(p.x, p.y, 2); },
      drag: function (p) {
        var d = Math.hypot(p.x - p.px, p.y - p.py), n = Math.min(2, Math.ceil(d / (cell * 4)));
        for (var i = 1; i <= n && nd < 6; i++, nd++) dusts.set([p.px + (p.x - p.px) * i / n, p.py + (p.y - p.py) * i / n, cell * 3.2, 0.3], nd * 4);
      },
      set: function (k) { if (k === 'clear') { S.resetSim('l'); S.resetSim('m'); queue.length = 0; hold = 2; next = 1.5; } }
    };
  }
});
