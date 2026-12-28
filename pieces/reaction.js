/* REACTION — 反応拡散。2 つの物質の濃さを GPU で解き、濃いところを珊瑚の起伏として光を当てて描く */
PULSE.piece('reaction', {
  pal: ['#02070b', '#08303a', '#b3262f', '#ff7a55', '#ffe6c8', '#35e3cf', '#ff7f9c'],
  look: { bloom: 0.75, thr: 0.74, grain: 0.035, vig: 0.36 },
  music: { mood: 'deep', touch: 'drop' },
  ctl: [
    { k: 'pace', label: 'PACE', v: 0.5 },
    { k: 'form', opts: ['CORAL', 'CELLS'] },
    { k: 'clear', label: 'CLEAR', act: true }
  ],
  sims: [{
    name: 'rd', scale: 0.2, max: 320, steps: 14, wrap: 'repeat',
    frag: `
uniform float uInit;
uniform float uDense;    // 最初にまく種の多さ
uniform float uStep;     // 1 回で進める量
uniform vec2 uSeed;
uniform vec4 uDab[8];    // x, y（CSS px）, 半径, 種類（1=指が置く 2=まわりを空けて置く 3=ひとりでに落ちる 4=なぞった跡）
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  if (uInit > .5) {
    vec3 v = voro(p * 5. + uSeed);
    float b = smoothstep(.2, .06, v.x) * step(1. - uDense, v.z);
    return vec4(1. - .6 * b, .9 * b, 0., 1.);
  }
  vec4 s = texture(uSelf, uv);
  vec2 e = uPx;
  vec4 n0 = texture(uSelf, uv + vec2(e.x, 0.)), n1 = texture(uSelf, uv - vec2(e.x, 0.));
  vec4 n2v = texture(uSelf, uv + vec2(0., e.y)), n3 = texture(uSelf, uv - vec2(0., e.y));
  vec4 dg = texture(uSelf, uv + e) + texture(uSelf, uv - e) + texture(uSelf, uv + vec2(e.x, -e.y)) + texture(uSelf, uv + vec2(-e.x, e.y));
  vec4 lap = (n0 + n1 + n2v + n3) * .2 + dg * .05 - s;
  float a = s.r, b = s.g;
  /* 場所ごとに性質が違い、その分布がゆっくり流れる: 枝になるところ、粒に分かれるところ、消えるところ */
  float w = fbm2(p * .85 + uSeed + vec2(uT * .012, -uT * .008));
  float cells = smoothstep(.5, .68, w);
  if (uK[1] > .5) cells = 1. - smoothstep(.36, .5, w);
  float F = mix(.0545, .0367, cells), K = mix(.062, .0649, cells);
  float tide = smoothstep(.65, .73, fbm2(p * .75 + 31.7 - uSeed + vec2(-uT * .022, uT * .016)));
  K += tide * .007 * (1. - sat(s.b * 1.6));   // 触ったところは消えない
  float abb = a * b * b;
  float na = a + (lap.r - abb + F * (1. - a)) * uStep;
  float nb = b + (.5 * lap.g + abb - (K + F) * b) * uStep;
  /* 触った印は、育っている向きへ一緒に広がってから薄れる */
  float hn = max(max(n0.b, n1.b), max(n2v.b, n3.b));
  float h = max(s.b, hn * step(.0004, nb - b)) * .9993;
  for (int i = 0; i < 8; i++) {
    vec4 d = uDab[i];
    if (d.z <= 0.) continue;
    float q = length(xy - d.xy) / d.z;
    if (q >= 1.) continue;
    if (d.w > 1.5 && d.w < 2.5) {
      float keep = smoothstep(.45, 1., q), c = smoothstep(.2, .08, q);
      nb = max(nb * keep, .9 * c); na = min(mix(1., na, keep), 1. - .6 * c);
      h = max(h, 1. - q * q * .4);
    } else if (d.w > 3.5) {
      /* なぞった跡: まわりを空けて、芯に 1 本の筋を置く。置いたばかりの筋は消さない */
      float keep = max(smoothstep(.6, 1., q), sat(h * 1.3)), c = smoothstep(.56, .22, q);
      nb = max(nb * keep, .55 * c); na = min(mix(1., na, keep), 1. - .5 * c);
      h = max(h, sat(c * 1.5));
    } else {
      float c = .5 + .5 * cos(q * PI);
      nb = max(nb, .9 * c); na = min(na, 1. - .6 * c);
      if (d.w < 2.5) h = max(h, sat(c * 1.6));
    }
  }
  return vec4(sat(na), sat(nb), h, 1.);
}`
  }],
  frag: `
vec4 rd(vec2 uv, vec2 e) {   // 4 点をならして、拡大したときの角を取る
  return (texture(u_rd, uv + e * vec2(.5, .5)) + texture(u_rd, uv + e * vec2(-.5, .5))
        + texture(u_rd, uv + e * vec2(.5, -.5)) + texture(u_rd, uv - e * vec2(.5, .5))) * .25;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 e = 1. / vec2(textureSize(u_rd, 0));
  vec4 s = rd(uv, e);
  float a = s.r, b = s.g, h = s.b;
  vec2 g = vec2(rd(uv + vec2(e.x, 0.), e).g - rd(uv - vec2(e.x, 0.), e).g,
                rd(uv + vec2(0., e.y), e).g - rd(uv - vec2(0., e.y), e).g);
  float body = smoothstep(.09, .17, b);
  /* 左上からの光。縁は丸く立ち上がり、背はなだらか */
  vec3 nrm = normalize(vec3(-g * 11., 1.));
  vec3 L = normalize(vec3(-.55, -.62, .56));
  float dif = sat(dot(nrm, L));
  float spec = pow(sat(reflect(-L, nrm).z), 22.);
  /* 地: 深い水。珊瑚のそばは物質が減って青緑に明るむ */
  vec3 water = mix(uPal[0], uPal[1], sat(.1 + .7 * fbm2(p * 1.3 + vec2(uT * .02, -uT * .015))));
  /* もっと深いところにも同じ模様が大きくぼんやり見える */
  float deep = rd(uv * .5 + vec2(.21, .13), e * 3.).g;
  water += uPal[1] * smoothstep(.08, .3, deep) * .55;
  float halo = sat((1. - a) * 1.5 - b * 1.2);
  water += uPal[5] * (halo * halo * .3 + h * .42);
  float shade = smoothstep(.06, .22, rd(uv + vec2(-.55, -.62) * e * 3.2, e).g);
  water *= 1. - .75 * shade;
  /* 珊瑚: 縁は暗い赤、背は橙、いちばん高い尾根は淡い色 */
  vec3 col = mix(uPal[2], mix(uPal[3], uPal[6], smoothstep(.4, .65, fbm2(p * 1.1 + 9.))), smoothstep(.14, .34, b));
  col = mix(col, uPal[4], smoothstep(.36, .5, b) * .45);
  col *= .86 + .22 * n2(xy * .5);
  col *= .14 + 1.15 * dif;
  col += uPal[4] * spec * 1.3;
  /* 触ったところから育った分は白く熱を持ち、まわりの水が青緑に光る */
  col = mix(col, uPal[4] * (.3 + 1.25 * dif) + uPal[4] * spec, sat(h * 1.5) * .85);
  vec3 c = mix(water, col, body);
  float t2 = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 9000.) * uPtr.w;
  c += uPal[5] * t2 * .12;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g;
    var dabs = new Float32Array(32), out = new Float32Array(32), nd = 0;
    /* sim の 1 マスが画面の何 px か（エンジンと同じ決め方） */
    var sw = Math.round(W * 0.2), sh = Math.round(H * 0.2), m = Math.max(sw, sh);
    if (m > 320) sw = Math.round(sw * 320 / m);
    var cell = W / sw;
    var seed = [S.rand(0, 40), S.rand(0, 40)], dense = 0.62, next = 5;
    function dab(x, y, r, kind) { if (nd < 8) { dabs.set([x, y, r, kind], nd * 4); nd++; } }
    /* 手前を漂う細かい粒 */
    var NM = Math.min(90, Math.round(W * H / 16000)), mx = new Float32Array(NM), my = new Float32Array(NM), mz = new Float32Array(NM);
    for (var i = 0; i < NM; i++) { mx[i] = S.rand(0, W); my[i] = S.rand(0, H); mz[i] = S.rand(0.3, 1); }
    var moteCol = S.mix(5, 4, 0.5);
    return {
      frame: function (dt) {
        var i;
        /* 押している間は、指の下に物質を足し続ける */
        for (i = 0; i < S.ptr.length; i++) dab(S.ptr[i].x, S.ptr[i].y, cell * 2.6, 1);
        next -= dt;
        if (next < 0) {
          next = S.rand(3, 6);
          var x = S.rand(0, W), y = S.rand(0, H);
          dab(x, y, cell * 3, 3); S.ping(x, y, 0.3);
        }
        for (i = 0; i < NM; i++) {
          var z = mz[i];
          mx[i] += (6 + 10 * z) * dt + Math.sin(S.t * 0.4 + i) * 4 * dt;
          my[i] -= (3 + 7 * z) * dt + Math.cos(S.t * 0.33 + i * 1.7) * 3 * dt;
          if (mx[i] > W + 10) mx[i] = -10;
          if (my[i] < -10) my[i] = H + 10;
          g.dot(mx[i], my[i], 1.2 + 3.2 * z, moteCol, 0.05 + 0.1 * z * (0.6 + 0.4 * Math.sin(S.t * 0.8 + i * 2.3)));
        }
      },
      uniforms: function () {
        out.set(dabs); dabs.fill(0); nd = 0;
        return { uDab: out, uSeed: seed, uDense: dense, uStep: 0.6 + S.k.pace * 0.4 };
      },
      down: function (p) { dab(p.x, p.y, Math.max(64, cell * 13), 2); },
      drag: function (p) {
        var d = Math.hypot(p.x - p.px, p.y - p.py), n = Math.min(3, Math.ceil(d / (cell * 2.5)));
        for (var i = 1; i <= n; i++) dab(p.px + (p.x - p.px) * i / n, p.py + (p.y - p.py) * i / n, cell * 7, 4);
      },
      /* 消したあとは種をまばらにまく。何もない水に枝が伸びていくのが見える */
      set: function (k) { if (k === 'clear') { dense = 0.1; seed = [S.rand(0, 40), S.rand(0, 40)]; S.resetSim('rd'); } }
    };
  }
});
