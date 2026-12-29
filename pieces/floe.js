/* FLOE — 海を流れる流氷。氷の割れ方は 3 段のボロノイを シェーダー で解き、触った跡（水路と割れ）は sim に残して氷と一緒に流す */
PULSE.piece('floe', {
  pal: ['#02060b', '#052036', '#14b9c8', '#e4f4fb', '#7fa9cc', '#ff9466'],
  look: { bloom: 0.75, thr: 0.78, grain: 0.035, vig: 0.42 },
  music: { mood: 'deep', touch: 'glass' },
  bg: 'flat',
  ctl: [
    { k: 'drift', label: 'DRIFT', v: 0.4 },
    { k: 'swell', label: 'SWELL', v: 0.55 },
    { k: 'freeze', label: 'FREEZE', act: true }
  ],
  sims: [{
    /* r=開いた水路 g=細かく割れた度合い。どちらも氷と一緒に横へ流れ、時間が経つと凍って戻る */
    name: 'm', scale: 0.25, max: 420,
    frag: `
uniform float uInit;
uniform vec3 uG;      // 氷の大きさ, 流れた距離, 時刻
uniform float uVel;   // 流れる速さ px/秒
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  if (uInit > .5) return vec4(0.);
  vec4 m = texture(uSelf, uv + vec2(uVel * uDT / uRes.x, 0.));
  float r = max(0., m.r - uDT * .12), c = max(0., m.g - uDT * .04);
  float S2 = uG.x * uG.x;
  for (int i = 0; i < 5; i++) {
    if (uPtrs[i].z < .5) continue;
    vec2 d = xy - uPtrs[i].xy;
    float d2 = dot(d, d), born = uPtrs[i].w < .12 ? 9. : 0.;
    r = min(1.15, r + uDT * (9. * exp(-d2 / (S2 * .09)) + born * exp(-d2 / (S2 * .3))));
    c = min(1., c + uDT * (2.5 * exp(-d2 / (S2 * .8)) + born * exp(-d2 / (S2 * 3.2))));
  }
  return vec4(r, c, 0., 1.);
}`
  }],
  frag: `
uniform vec3 uG;      // 氷の大きさ, 流れた距離, 時刻
const vec2 SUN = vec2(-.76, -.65);

/* 角の丸いボロノイ。x=境目までの距離 y=その氷の乱数。nr は境目の向き（外向き） */
vec2 vor(vec2 q, out vec2 nr) {
  vec2 n = floor(q), f = fract(q), mg = vec2(0.), mr = vec2(0.);
  float md = 8.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(i, j), r = g + h22(n + g) - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  float acc = 0.; nr = vec2(0.);
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = mg + vec2(i, j), dv = g + h22(n + g) - f - mr;
    float l = dot(dv, dv);
    if (l < 1e-5) continue;
    dv *= inversesqrt(l);
    float w = exp(-dot(mr + .5 * dv * sqrt(l), dv) * 26.);
    acc += w; nr += dv * w;
  }
  return vec2(-log(acc) / 26., h21(n + mg + 3.));
}

vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float S = uG.x, T = uG.z;
  vec4 m = texture(u_m, uv);
  vec2 e = 7. / uRes;
  vec2 gr = vec2(texture(u_m, uv + vec2(e.x, 0.)).r - texture(u_m, uv - vec2(e.x, 0.)).r,
                 texture(u_m, uv + vec2(0., e.y)).r - texture(u_m, uv - vec2(0., e.y)).r) / 14.;
  vec2 w = xy + vec2(uG.y, 0.);
  /* うねり: 氷が波に乗って揺れ、縮むところではすき間が閉じ、伸びるところで開く */
  vec2 d1 = vec2(-.94, .34), d2 = vec2(-.5, .86);
  float f1 = dot(w, d1) * 6.2832 / (7. * S) - T * .63, f2 = dot(w, d2) * 6.2832 / (11. * S) - T * .45;
  float amp = uK[1] * .13 * S;
  float open = .5 + .5 * (.65 * cos(f1) + .35 * cos(f2));
  /* 水路のまわりの氷は、外へ押しのけられる */
  vec2 s = w - amp * (sin(f1) * d1 + .55 * sin(f2) * d2) + gr * S * 7.5;

  vec2 nA, nB, nC;
  vec2 A = vor(s / (S * 2.) + 5., nA), B = vor(s / (S * .92) + 17., nB), C = vor(s / (S * .4) + 41., nC);
  /* 大きな氷は、ときどき割れて小さな氷の集まりになり、また凍って 1 枚に戻る */
  float sB = max(smoothstep(.5, .72, A.y + .34 * sin(T * .045 + A.y * 40.)), smoothstep(.04, .45, m.g));
  float sC = max(smoothstep(.62, .85, B.y * sB + .2 * sin(T * .06 + B.y * 31.)), smoothstep(.3, .9, m.g));
  /* 氷の混み具合。まばらなところでは氷が縮んで、暗い海が広く見える */
  float pack = smoothstep(.47, .74, fbm2(s / (S * 5.5) + 11.));
  float gap = S * (.035 + .085 * uK[1] * open + .24 * pack + .17 * smoothstep(.05, .42, m.r));
  float far = S * .3;
  float dA = A.x * S * 2. - gap;
  float dB = B.x * S * .92 - sB * gap * .8 + (1. - smoothstep(0., .25, sB)) * far;
  float dC = C.x * S * .4 - sC * gap * .45 + (1. - smoothstep(0., .25, sC)) * far;
  float d = dA; vec2 nr = nA;
  if (dB < d) { d = dB; nr = nB; }
  if (dC < d) { d = dC; nr = nC; }
  float dR = (.42 + .3 * (fbm2(s / S * 2.6) - .5) - m.r) * S * .9;
  if (dR < d) { d = dR; nr = gr / (length(gr) + 1e-5); }
  nr = normalize(nr + 1e-5);
  float id = A.y, tone = A.y + (B.y - .5) * smoothstep(.1, .4, sB) + (C.y - .5) * smoothstep(.1, .4, sC);
  float lit = dot(nr, SUN);

  /* 海: 氷のきわは水の下の氷が青緑に透け、離れると暗い。さざ波が低い日を拾う */
  float rp = sn2(xy * .012 + vec2(T * .11, T * .05)) + .6 * sn2(xy * .031 - vec2(T * .13, -T * .17));
  float shelf = exp(min(d, 0.) / (S * .062));
  vec3 wat = mix(uPal[0], uPal[1], .35 + .5 * fbm2(xy * .004 + T * .02)) * (.85 + .3 * rp);
  shelf *= 1. - .55 * pack;
  wat += uPal[2] * shelf * (.28 - .17 * max(-lit, 0.)) + uPal[2] * shelf * shelf * .2;
  /* 氷: 雪の積もった面と、低い日の当たる縁 */
  float sn = fbm2(s / S * 1.7 + id * 9.);
  vec2 rq = s / S * 2.6 + id * 9., ro = SUN * .16;
  float rel = n2(rq + ro) - n2(rq) + .5 * (n2(rq * 2.3 + ro * 2.3) - n2(rq * 2.3));   // 雪の起伏に当たる日
  vec3 top = mix(uPal[4], uPal[3], .5 + .7 * sn) * (.47 + .2 * tone) * (1. + 1.1 * rel) + uPal[5] * max(rel, 0.) * 1.1;
  /* 低い日は左上から。日に近い氷は暖かく、遠い氷は青い */
  top *= mix(vec3(.7, .9, 1.14), vec3(1.14, .94, .96), smoothstep(-1.1, 1.1, dot(p, SUN) + .5 * sin(T * .05)));
  /* 凍ってふさがった割れ目が、うっすら残る */
  float healed = smoothstep(2., 0., B.x * S * .92) * (1. - smoothstep(0., .25, sB));
  top = mix(top, uPal[4] * .6, healed * .4);
  /* とけた水たまり */
  float pond = smoothstep(.58, .7, fbm2(s / S * .8 + 31.)) * smoothstep(S * .12, S * .32, d);
  top = mix(top, mix(uPal[2], uPal[3], .4) * (.5 + .3 * sn), pond * .8);
  float rim = 1. - smoothstep(0., S * .07, d);
  top = mix(top, uPal[4] * .22, rim * max(-lit, 0.) * .8);
  top = mix(top, uPal[5] * 1.15 + uPal[3] * .12, rim * max(lit, 0.) * .85);
  vec3 col = mix(wat, top, smoothstep(0., 1.7, d));
  /* 割れたばかりの縁は青緑に光る */
  col += uPal[2] * m.g * exp(-abs(d) / 4.) * .6;
  return vec4(col, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g;
    var size = Math.max(62, Math.min(128, Math.min(W, H) / 5.8));
    var scroll = S.rand(0, 9000), T = S.rand(0, 100), vel = 8, chime = 0;
    /* 風に流される雪 */
    var N = Math.min(260, Math.round(W * H / 6500)), X = new Float32Array(N), Y = new Float32Array(N), Z = new Float32Array(N);
    for (var i = 0; i < N; i++) { X[i] = S.rand(0, W); Y[i] = S.rand(0, H); Z[i] = S.rand(0.3, 1); }
    return {
      frame: function (dt) {
        vel = 2 + S.k.drift * 16;
        scroll += vel * dt; T += dt;
        for (var i = 0; i < N; i++) {
          var z = Z[i];
          X[i] -= (vel + 26 + 60 * z) * dt; Y[i] += (10 + 22 * z + 6 * Math.sin(T * 0.7 + i)) * dt;
          if (X[i] < -8) { X[i] = W + 8; Y[i] = S.rand(-40, H); }
          if (Y[i] > H + 8) { Y[i] = -8; X[i] = S.rand(0, W + 60); }
          g.dot(X[i], Y[i], 1.2 + 2.6 * z, S.pal[3], 0.1 + 0.16 * z);
        }
        var ps = S.ptr;
        for (i = 0; i < ps.length; i++) g.dot(ps[i].x, ps[i].y, size * 0.6, S.pal[2], 0.1);
        chime += dt;
        if (chime > 9) { chime = 0; S.ping(S.rand(0.2, 0.8) * W, S.rand(0.2, 0.8) * H, 0.2); }
      },
      uniforms: function () { return { uG: [size, scroll, T], uVel: vel }; },
      set: function (k) { if (k === 'freeze') S.resetSim('m'); }
    };
  }
});
