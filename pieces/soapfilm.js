/* SOAPFILM — 枠に張った石けん膜。膜の厚さを GPU の上で流し、厚さから干渉の色（薄い順に 黒・銀・金・赤紫・青・緑…）を出す。
   薄いところは軽いので昇り、厚いところは沈む */
PULSE.piece('soapfilm', {
  pal: ['#020305', '#0a1222', '#ff5fa8', '#39d98a', '#ffd76a', '#6ab0ff'],
  look: { bloom: 0.5, thr: 0.78, grain: 0.03, vig: 0.3 },
  music: { mood: 'glass', touch: 'soft' },
  bg: 'flat',
  ctl: [
    { k: 'swirl', label: 'SWIRL', v: 0.5 },
    { k: 'thick', label: 'THICK', v: 0.5 },
    { k: 'renew', label: 'RENEW', act: true }
  ],
  sims: [{
    name: 'f', scale: 0.6, max: 720,
    frag: `
uniform float uInit;
/* 重さで下ほど厚い。境目はゆっくり上下する */
float base(vec2 uv) {
  float y = uv.y + .05 * sn2(vec2(uv.x * 1.6, uT * .03)) + .035 * sin(uT * .06);
  return .012 + 1.2 * max(y - .11, 0.);
}
/* 膜の中の渦（流れの関数） */
float psi(vec2 q) {
  float t = uT * .045;
  return sn2(q * 1.3 + vec2(t, -t * .7)) + .45 * sn2(q * 2.9 + vec2(-t * 1.4, t) + 4.);
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float hb = base(uv);
  if (uInit > .5) return vec4(hb * (1. + .25 * sn2(p * 2.2)) + .05 * sn2(p * 6.), 0., 0., 1.);
  float h0 = texture(uSelf, uv).r, e = .03;
  vec2 v = vec2(psi(p + vec2(0., e)) - psi(p - vec2(0., e)), psi(p - vec2(e, 0.)) - psi(p + vec2(e, 0.))) / (2. * e);
  v *= .024 * mix(.25, 1.75, uK[0]);
  /* 薄いところは昇り、厚いところは沈む */
  v.y -= (hb - h0) * .17;
  /* 指は膜を引きずる */
  vec2 dq = xy - uPtr.xy;
  vec2 pv = clamp(uPv, -1600., 1600.) / (min(uRes.x, uRes.y) * .5);
  v += pv * exp(-dot(dq, dq) / 9000.) * uPtr.w * .85;
  vec2 vuv = v * min(uRes.x, uRes.y) * .5 / uRes;
  float h = texture(uSelf, uv - vuv * uDT).r;
  h += (hb - h) * uDT * .09;
  /* 枠の下と横から、薄い膜が湧いて昇っていく */
  float band = smoothstep(.09, 0., 1. - uv.y) + .7 * smoothstep(.05, 0., min(uv.x, 1. - uv.x)) * smoothstep(.15, .5, uv.y);
  float spot = smoothstep(.5, .85, n3(vec3(p * 8., uT * .3)));
  h = mix(h, h * .55, sat(band * spot * uDT * 3.5));
  /* 押しているところは膜が厚くなる（縞が 1〜2 本増えるくらいまで） */
  for (int i = 0; i < 5; i++) {
    vec4 q = uPtrs[i];
    if (q.z < .5) continue;
    vec2 d = xy - q.xy;
    h += exp(-dot(d, d) / 5000.) * uDT * 1.1 * sat((hb + .3 - h) / .3);
  }
  return vec4(clamp(h, 0., 2.2), 0., 0., 1.);
}`
  }],
  frag: `
/* 厚さ d（nm）の膜がはね返す光。色ごとに 3 つの波長で平均する */
vec3 film(float d) {
  float k = TAU * 1.33 * d;
  vec3 a = sin(k / vec3(590., 510., 430.)), b = sin(k / vec3(630., 540., 460.)), c = sin(k / vec3(670., 570., 490.));
  return (a * a + b * b + c * c) / 3.;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 e = 1.2 / vec2(textureSize(u_f, 0));
  float h = texture(u_f, uv).r;
  vec2 g = vec2(texture(u_f, uv + vec2(e.x, 0.)).r - texture(u_f, uv - vec2(e.x, 0.)).r,
                texture(u_f, uv + vec2(0., e.y)).r - texture(u_f, uv - vec2(0., e.y)).r);
  /* 枠のそばは液がたまって厚い */
  float ed = min(min(uv.x, 1. - uv.x) * uRes.x, min(uv.y, 1. - uv.y) * uRes.y);
  h += .5 * exp(-ed / 9.);
  /* ごく薄いところは光を返さず、黒く抜ける */
  float d = mix(480., 950., uK[1]) * h * smoothstep(.03, .07, h);
  vec3 c = film(d);
  /* 窓の明かりが斜めに映る */
  vec2 l = uv + g * 5.;
  float s = sin((l.x * 1.3 * uRes.x / uRes.y - l.y) * 3.2 + 1.);
  c = max(mix(vec3(lum(c)), c, 1.4), 0.);
  c *= .36 + .4 * smoothstep(-.5, .9, s);
  c += uPal[1] * .3;
  c *= smoothstep(0., 6., ed);
  return vec4(c, 1.);
}`,
  make: function (S) {
    return {
      set: function (k) { if (k === 'renew') S.resetSim('f'); }
    };
  }
});
