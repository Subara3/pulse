/* ORIGAMI — ミウラ折りの紙。山と谷の高さを シェーダー で解き、暖かい光と冷たい光を両側から当てて面を塗り分ける */
PULSE.piece('origami', {
  pal: ['#07060a', '#1b1c3a', '#ff6f96', '#fff0e0', '#4fcf83', '#ffd070'],
  look: { bloom: 0.8, thr: 0.8, grain: 0.045, vig: 0.4 },
  music: { mood: 'dawn', touch: 'soft' },
  bg: 'flat',
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'depth', label: 'DEPTH', v: 0.55 }
  ],
  sims: [{
    /* 触った跡。押している間たたみが深くなり、離すとゆっくり戻る */
    name: 't', scale: 0.125, max: 200,
    frag: `
uniform float uInit;
uniform vec2 uCell;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  if (uInit > .5) return vec4(0.);
  float v = texture(uSelf, uv).r * exp(-uDT * .42);
  float r2 = uCell.x * uCell.x * 3.2;
  for (int i = 0; i < 5; i++) {
    if (uPtrs[i].z < .5) continue;
    vec2 d = xy - uPtrs[i].xy;
    float rate = 2.4 + (uPtrs[i].w < .1 ? 7. : 0.) + (i == 0 ? length(uPv) * .012 : 3.);
    v = min(1., v + uDT * rate * exp(-dot(d, d) / r2));
  }
  return vec4(v, 0., 0., 1.);
}`
  }],
  frag: `
uniform vec2 uCell;      // 面の幅と高さ
uniform float uWT;       // 波の時刻
const float ROT = -.21;

/* たたみの深さ 0..1.25。紙の上を渡る波に、触った分を足す */
float foldAt(vec2 s, float tch) {
  vec2 k = s / uCell.x;
  float s1 = sin(k.x * .43 + k.y * .25 - uWT * .55);
  float s2 = sin(-k.x * .2 + k.y * .5 - uWT * .37 + 1.7);
  float s3 = sin(k.x * .105 - k.y * .125 + uWT * .21);
  return clamp((.5 + .24 * s1 + .14 * s2 + .08 * s3) * (.35 + uK[1] * 1.1) + tch * .95, 0., 1.25);
}
/* 紙の上の点の高さ。x=高さ y=横のジグザグ 0..1 z=縦の山谷 0..1（1 が山） */
vec3 hgt(vec2 s, float f) {
  float tu = abs(fract(s.x / uCell.x * .5) * 2. - 1.);
  float v = (s.y - uCell.y * (.3 + .4 * f) * (tu - .5)) / uCell.y;
  float tv = abs(fract(v * .5) * 2. - 1.);
  return vec3(uCell.y * .95 * f * (tv - .5), tu, tv);
}

vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float tch = texture(u_t, uv).r;
  vec2 q = rot(ROT) * (xy - .5 * uRes);
  /* 押している間、紙が指のほうへ寄る */
  vec2 pd = q - rot(ROT) * (uPtr.xy - .5 * uRes);
  q += pd * exp(-dot(pd, pd) / (uCell.x * uCell.x * 6.)) * uPtr.w * .3;
  /* 斜め上から見ているので、高いところほど奥へずれる。数回くり返して紙の上の点を求める */
  vec2 s = q; float f = 0.; vec3 g = vec3(0.);
  for (int i = 0; i < 6; i++) {
    f = foldAt(s, tch);
    g = hgt(s, f);
    s = q + vec2(-.18, .55) * g.x;
  }
  f = foldAt(s, tch); g = hgt(s, f);
  float su = fract(s.x / uCell.x * .5) < .5 ? -1. : 1.;
  float vv = (s.y - uCell.y * (.3 + .4 * f) * (g.y - .5)) / uCell.y;
  float sv = fract(vv * .5) < .5 ? -1. : 1.;
  float dzy = .95 * f * sv, dzx = -dzy * uCell.y * (.3 + .4 * f) * su / uCell.x;
  vec3 N = normalize(vec3(-dzx, -dzy, 1.));

  /* 染めのむら: 桜色 → 生成りでない白 → 若草色が、紙の上を斜めの帯になって移っていく */
  float fib = fbm2(s * vec2(.012, .05) + 3.) * .6 + n2(s * .9) * .14 + n2(s * vec2(.3, 2.2)) * .1;
  float dye = .5 + .5 * sin(dot(s, vec2(.6, .8)) / (uCell.x * 3.4) + 2.4 * fbm2(s / (uCell.x * 7.)) - 1.);
  vec3 paper = dye < .5 ? mix(uPal[4], uPal[3], smoothstep(.12, .5, dye)) : mix(uPal[3], uPal[2], smoothstep(.5, .88, dye));
  paper *= .8 + .32 * fib;
  /* 左上からの光。横の向きの差を強めにとって、平行四辺形の面を 1 枚ずつ見分けられるようにする */
  vec3 Ns = normalize(vec3(-dzx * 2.6, -dzy, 1.));
  vec3 Lw = normalize(vec3(-.62, -.6, .52));
  float dw = max(dot(Ns, Lw), 0.);
  float lamp = .82 + .26 * sin(uWT * .13 + s.x * .0016 - s.y * .0012);
  vec3 col = paper * (pow(dw, 1.7) * 1.5 * lamp + .07) + paper * uPal[1] * (1.6 + 2.4 * max(dot(Ns, vec3(.5, .62, .6)), 0.));
  /* 谷は暗く沈む */
  float fd = sat(f);
  col *= mix(1., .4 + .6 * smoothstep(0., .85, g.z), fd);

  /* 折り目。山は紙の白が出て光り、谷は細い影になる */
  float px = 1.3;
  float dm = (1. - g.z) * uCell.y, dv = g.z * uCell.y;
  float ridge = smoothstep(px * 1.8, 0., dm), vall = smoothstep(px * 2.2, 0., dv);
  float du = min(g.y, 1. - g.y) * uCell.x;
  float vert = smoothstep(px * 1.5, 0., du) * ((g.y > .5 ? 1. : -1.) * sv);
  col *= 1. - vall * (.45 + .3 * fd);
  col *= 1. + vert * .22;
  col += uPal[3] * ridge * (.1 + .3 * fd) * (.3 + dw);
  /* 金の切箔。光のほうを向いた面の上でだけ光る */
  vec2 fc = s / 8., fi = floor(fc);
  float fh = h21(fi);
  if (fh > .9) {
    vec2 fr = rot(fh * 40.) * (fract(fc) - .5 - (h22(fi + 9.) - .5) * .5);
    float sq = smoothstep(.2, .13, max(abs(fr.x), abs(fr.y)) + (1. - fh) * 1.2);
    float sp = pow(max(dot(normalize(Ns + vec3(h22(fi) - .5, 0.) * .5), normalize(Lw + vec3(0., 0., 1.))), 0.), 30.);
    col += uPal[5] * sq * sp * 2.6;
  }
  /* 触ったところは折り目が金色に光る */
  col += uPal[5] * tch * (ridge * 2.4 + smoothstep(px * 6., 0., dm) * .5 + .05);
  col += paper * tch * tch * .12;
  return vec4(col, 1.);
}`,
  make: function (S) {
    var cw = Math.max(50, Math.min(104, Math.min(S.W, S.H) / 7.2)), ch = cw * 0.72;
    var wt = S.rand(0, 60), chime = 0;
    return {
      frame: function (dt) {
        wt += dt * (0.15 + S.k.speed * 1.7);
        chime += dt;
        if (chime > 7.5) { chime = 0; S.ping(S.rand(0.2, 0.8) * S.W, S.rand(0.2, 0.8) * S.H, 0.2); }
      },
      uniforms: function () { return { uCell: [cw, ch], uWT: wt }; }
    };
  }
});
