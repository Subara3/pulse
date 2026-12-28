/* ROMANESCO — 渦に並んだ円すいのつぼみ。つぼみの中にまた同じ渦があり、頂点へ向かって寄り続ける。全部 シェーダー で描く */
PULSE.piece('romanesco', {
  pal: ['#040603', '#16300f', '#4f8f1f', '#bfe23c', '#f6ffb0', '#4b1f78', '#ffd65a'],
  look: { bloom: 0.55, thr: 0.8, grain: 0.035, vig: 0.42 },
  music: { mood: 'wood', touch: 'mallet' },
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'light', label: 'LIGHT', v: 0.5 }
  ],
  sims: [{
    /* 触ったところのふくらみ。2 秒ほどで元に戻る */
    name: 'w', scale: 0.25, max: 400,
    frag: `
uniform float uInit;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  if (uInit > .5) return vec4(0.);
  float m = (texture(uSelf, uv).r * 2. + texture(uSelf, uv + vec2(uPx.x, 0.)).r + texture(uSelf, uv - vec2(uPx.x, 0.)).r
           + texture(uSelf, uv + vec2(0., uPx.y)).r + texture(uSelf, uv - vec2(0., uPx.y)).r) / 6.;
  m *= exp(-uDT / 1.8);
  for (int i = 0; i < 5; i++) {
    if (uPtrs[i].z < .5) continue;
    vec2 d = p - P(uPtrs[i].xy);
    m += uDT * 9. * exp(-dot(d, d) / .05) * (1. - m);
  }
  return vec4(m, 0., 0., 1.);
}`
  }],
  frag: `
uniform float uTau;    // 寄った量（1 進むと同じ絵に戻る）
uniform vec2 uC;       // 渦の頂点（p 座標）
uniform vec3 uL;       // 光の向き
/* つぼみ j は、角度が黄金角ずつ進み、半径が一定の比で縮む。対数と角度で見ると格子になる */
const vec2 V5 = vec2(-.3, -.566554), V8 = vec2(-.48, .350150);
const float Q = .41;
vec2 turn(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
/* z を覆うつぼみのうち、いちばん高いもの。lim > 0 なら半径 lim の円の中に収まるものだけ */
float bud(vec2 z, float lim, out vec2 loc, out float sc, out float ang, out float dd) {
  float r = length(z);
  if (r < 1e-5) return 0.;
  vec2 w = vec2(log(r), atan(z.y, z.x));
  float a0 = floor((w.x * V8.y - w.y * V8.x) / -.376991 + .5), b0 = floor((V5.x * w.y - V5.y * w.x) / -.376991 + .5);
  float best = 0.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 u = (a0 + float(i)) * V5 + (b0 + float(j)) * V8;
    float rc = exp(u.x), s = Q * rc;
    if (lim > 0. && rc + s > lim) continue;
    vec2 d = z - rc * vec2(cos(u.y), sin(u.y));
    float q = length(d) / s, h = s * (1. - q);
    if (h > best) { best = h; loc = turn(d, -u.y) / s; sc = s; ang = u.y; dd = q; }
  }
  return best;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float mn = min(uRes.x, uRes.y);
  /* 触ったところは外へ押し広げて、つぼみを大きく見せる */
  vec2 du = 3. / vec2(textureSize(u_w, 0));
  float sw = texture(u_w, uv).r;
  vec2 gw = vec2(texture(u_w, uv + vec2(du.x, 0.)).r - texture(u_w, uv - vec2(du.x, 0.)).r,
                 texture(u_w, uv + vec2(0., du.y)).r - texture(u_w, uv - vec2(0., du.y)).r) / (2. * du * uRes / mn * 2.);
  vec2 z = p - uC + gw * .02;
  float k0 = exp(V8.x * uTau);
  vec2 zz = turn(z, V8.y * uTau) * k0;
  float scale = 1. / k0, rotA = -V8.y * uTau, lim = 0.;
  vec2 G = vec2(0.); float ao = 1., tip = 0., hs = 0., tip0 = 0.;
  for (int k = 0; k < 4; k++) {
    vec2 loc; float sc, ang, dd;
    float h = bud(zz, lim, loc, sc, ang, dd);
    if (h <= 0.) { ao *= k == 0 ? .1 : .32; break; }
    float spx = sc * scale * mn * .5;
    float lod = smoothstep(1.1, 3.2, spx);
    if (lod <= 0.) break;
    vec2 dir = turn(loc / max(dd, 1e-4), rotA + ang);   // つぼみの中心から外への向き（画面の向き）
    float wk = k == 0 ? 1.3 : k == 1 ? .9 : k == 2 ? .55 : .35;
    G += dir * wk * lod * smoothstep(0., .08, dd);
    ao *= mix(1., .3 + .7 * smoothstep(1.02, .5, dd), lod);
    tip = mix(tip, 1. - dd, lod);
    if (k == 0) tip0 = 1. - dd;
    hs += (1. - dd) * wk * lod;
    zz = loc; scale *= sc; rotA += ang; lim = 1.16;
  }
  vec3 n = normalize(vec3(G * 1.15, 1.));
  float df = max(dot(n, uL), 0.);
  float fill = max(dot(n, normalize(vec3(-uL.xy, .25))), 0.);
  vec3 alb = mix(uPal[2], uPal[3], sat(.25 + tip * .9 + tip0 * .3));
  vec3 c = alb * (.08 + 1.2 * df) * ao * (.55 + .5 * hs);
  c += uPal[5] * fill * .5 * (.35 + .65 * ao);
  c += uPal[4] * pow(df, 5.) * (.15 + tip * .9) * ao * .9;
  c = mix(uPal[5] * .1 + uPal[0], c, smoothstep(0., .5, ao));
  /* 頂点に近い細かいところは、明るい黄緑の光にまとめる */
  float rr = length(z);
  c += uPal[4] * exp(-rr * rr / .0009) * .9 + uPal[3] * exp(-rr * 7.) * .12;
  /* 触ったところは金色に照る */
  c += (uPal[6] * (.25 + df) * ao + uPal[4] * tip * .25) * sw * .6;
  float hv = exp(-dot(xy - uHov.xy, xy - uHov.xy) / 14000.) * uHov.z;
  c += uPal[3] * hv * .05 * ao;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var tau = Math.random(), la = -2.2, L = new Float32Array(3), C = new Float32Array(2);
    var ax = S.W / Math.min(S.W, S.H), ay = S.H / Math.min(S.W, S.H);
    return {
      frame: function (dt) {
        tau = (tau + dt * (0.02 + S.k.speed * 0.16)) % 1;
        /* 光はゆっくり回る。LIGHT で高さを変える */
        la += dt * 0.05;
        var el = 0.35 + S.k.light * 0.5, ce = Math.cos(el);
        L[0] = Math.cos(la) * ce; L[1] = Math.sin(la) * ce; L[2] = Math.sin(el);
        C[0] = ax * 0.1 * Math.sin(S.t * 0.07); C[1] = ay * 0.08 * Math.cos(S.t * 0.053);
      },
      uniforms: function () { return { uTau: tau, uC: C, uL: L }; }
    };
  }
});
