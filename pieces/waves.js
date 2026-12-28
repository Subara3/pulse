/* WAVES — 月の映る夜の水面に雨が落ちる。水面は GPU の上で波の式を解き、映りこみで描く */
PULSE.piece('waves', {
  pal: ['#02060e', '#0a2440', '#2a7fb4', '#a8e6ff', '#ffd9a0'],
  look: { bloom: 1.0, thr: 0.68, grain: 0.03, vig: 0.34 },
  music: { mood: 'rain', touch: 'drop' },
  ctl: [
    { k: 'rain', label: 'RAIN', v: 0.55 },
    { k: 'calm', label: 'CALM', v: 0.55 },
    { k: 'look', opts: ['LIGHT', 'LINES'] },
    { k: 'still', label: 'STILL', act: true }
  ],
  sims: [{
    name: 'w', scale: 0.5, max: 560, steps: 2,
    frag: `
uniform float uInit;
uniform vec4 uDrop[8];   // x, y（CSS px）, 半径, 深さ
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  if (uInit > .5) return vec4(0.);
  vec4 s = texture(uSelf, uv);
  vec2 e = uPx;
  float n = texture(uSelf, uv + vec2(e.x, 0.)).r + texture(uSelf, uv - vec2(e.x, 0.)).r
          + texture(uSelf, uv + vec2(0., e.y)).r + texture(uSelf, uv - vec2(0., e.y)).r;
  float d = texture(uSelf, uv + e).r + texture(uSelf, uv - e).r
          + texture(uSelf, uv + vec2(e.x, -e.y)).r + texture(uSelf, uv + vec2(-e.x, e.y)).r;
  float lap = n * .2 + d * .05 - s.r;
  float v = (s.g + lap * 1.35) * mix(.972, .9965, uK[1]);
  float h = s.r + v;
  for (int i = 0; i < 8; i++) {
    vec4 dr = uDrop[i];
    if (dr.w == 0.) continue;
    float q = length(xy - dr.xy) / dr.z;
    if (q < 1.) h -= dr.w * (cos(q * PI) + 1.) * .5;
  }
  return vec4(h, v, 0., 1.);
}`
  }],
  frag: `
/* 水面に映る夜空。月は右上にあり、波の傾きで映りこみがちぎれて光る */
vec3 sky(vec2 q) {
  vec2 m = q - vec2(.62 * uRes.x / min(uRes.x, uRes.y), -.52);
  float d = length(m);
  vec3 c = mix(uPal[0], uPal[1], sat(q.y * .45 + .55));
  c += uPal[2] * .5 * exp(-d * 1.6);
  c += uPal[4] * (1.6 * exp(-d * 5.5) + 7. * smoothstep(.16, .13, d));
  return c;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 e = 1.4 / vec2(textureSize(u_w, 0));
  float h = texture(u_w, uv).r;
  vec2 g = vec2(texture(u_w, uv + vec2(e.x, 0.)).r - texture(u_w, uv - vec2(e.x, 0.)).r,
                texture(u_w, uv + vec2(0., e.y)).r - texture(u_w, uv - vec2(0., e.y)).r);
  /* 風のさざ波を足して、止まっているときも水面に見えるようにする */
  vec2 w = vec2(sn2(p * 3.2 + vec2(uT * .11, uT * .07)), sn2(p * 3.2 + vec2(5.2 - uT * .09, uT * .1))) * .012
         + vec2(sn2(p * 11. + uT * .3), sn2(p * 11. + 9. - uT * .27)) * .004;
  vec2 n = g * 2.4 + w;
  vec3 c;
  if (uK[2] > .5) {
    float q = h * 7.;
    float l = smoothstep(.12, 0., abs(fract(q) - .5) - .02) * smoothstep(.01, .08, abs(h));
    c = mix(uPal[0], uPal[1], uv.y) + mix(uPal[3], uPal[4], sat(h * 3. + .5)) * l * 1.4;
  } else {
    c = sky(p + n * 5.5);
    /* 傾いた面は空の明るいほうを拾う */
    float sl = max(dot(n, vec2(-.7, .7)), 0.);
    c += uPal[2] * sl * 5. + uPal[3] * sl * sl * 60.;
    c *= 1. - sat(dot(n, vec2(-.7, .7)) * -9.) * .55;
  }
  float t = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 12000.) * uPtr.w;
  c += uPal[3] * t * .1;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var drops = new Float32Array(32), out = new Float32Array(32), nd = 0, acc = 0;
    function drop(x, y, r, pw) { if (nd < 8) { drops.set([x, y, r, pw], nd * 4); nd++; } }
    for (var i = 0; i < 4; i++) drop(S.rand(0, S.W), S.rand(0, S.H), 14, 0.5);
    return {
      frame: function (dt) {
        acc += dt * (0.3 + S.k.rain * 5);
        while (acc > 1) {
          acc -= 1;
          var x = S.rand(0, S.W), y = S.rand(0, S.H), pw = S.rand(0.25, 0.6);
          drop(x, y, S.rand(7, 13), pw);
          if (Math.random() < 0.3) S.ping(x, y, pw * 0.5);
        }
      },
      /* 渡したら空にする（指の分は、フレームの合間に足されている） */
      uniforms: function () { out.set(drops); drops.fill(0); nd = 0; return { uDrop: out }; },
      down: function (p) { drop(p.x, p.y, 26, 1.5); },
      drag: function (p) {
        var d = Math.hypot(p.dx, p.dy);
        if (d > 1) drop(p.x, p.y, 13, Math.min(0.5, 0.12 + d * 0.012));
      },
      set: function (k) { if (k === 'still') S.resetSim('w'); }
    };
  }
});
