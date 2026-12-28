/* GRAVLENS — 重力レンズ。星雲と銀河の手前を見えない重い星が通り、うしろの光が曲がって弧や輪に引き伸ばされる。
   空はシェーダーの中で作り、重い星のまわりだけ「光がどこから来たか」をずらして読む */
PULSE.piece('gravlens', {
  pal: ['#030208', '#170a22', '#a8327a', '#ff8a45', '#ffe6b0', '#8fd2ff', '#1f8f8c'],
  look: { bloom: 0.95, thr: 0.6, grain: 0.035, vig: 0.36 },
  music: { mood: 'deep', touch: 'bell' },
  bg: 'none',
  ctl: [
    { k: 'mass', label: 'MASS', v: 0.5 },
    { k: 'drift', label: 'DRIFT', v: 0.45 },
    { k: 'grid', opts: ['SKY', 'GRID'] }
  ],
  frag: `
uniform vec4 uLens[3];   // 重い星: x, y（p 座標）, 曲げる強さ, 0
uniform vec2 uDrift;     // 空が流れた量
uniform vec4 uQ[2];      // 真後ろを通っていく銀河: x, y, 向き, 大きさ
/* 星の色: 橙 → 金 → 青白 */
vec3 tint(float h) { return h < .5 ? mix(uPal[3], uPal[4], h * 2.) : mix(uPal[4], uPal[5], h * 2. - 1.); }
/* 星: マス目ごとに 1 つ */
vec3 starLayer(vec2 s, float sc, float sz) {
  vec2 q = s * sc, id = floor(q), f = fract(q) - .5;
  vec2 h = h22(id + sc);
  float b = h21(id * 1.7 + sc * 3.1);
  b = b * b * b; b *= b;
  vec2 d = (f - (h - .5) * .7) / sc;
  float w = sz * (.7 + b * 1.9);
  float tw = .82 + .18 * sin(uT * (1. + h.x * 2.5) + h.y * 40.);
  return tint(h.y) * exp(-dot(d, d) / (w * w)) * (.16 + b * 5.) * tw;
}
/* 渦を巻いた銀河 */
vec3 galaxy(vec2 d, float ang, float size, float kind) {
  d = rot(ang) * d; d.y *= 1.25 + kind;
  float r = length(d) / size;
  if (r > 5.) return vec3(0.);
  float arms = .5 + .5 * cos(2. * atan(d.y, d.x) - 5. * log(r + .08));
  float disk = exp(-r * 2.1) * (.35 + .65 * arms), core = exp(-r * r * 8.);
  return mix(uPal[5], uPal[2], kind) * disk * 1.3 + uPal[4] * core * 2.4;
}
vec3 galaxies(vec2 s) {
  vec2 q = s * .85, id = floor(q), f = fract(q);
  vec3 c = vec3(0.);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)), cid = id + g;
    float e = h21(cid * 3.3 + 1.7);
    if (e < .4) continue;
    vec2 h = h22(cid + 7.3);
    c += galaxy((g + .15 + h * .7 - f) / .85, h.x * TAU, .045 + .075 * h.y, fract(e * 7.));
  }
  return c;
}
/* 星雲: 赤紫の雲に青緑の筋、ところどころ暗い塵 */
vec3 nebula(vec2 s) {
  vec2 w = s * .75;
  w += .4 * vec2(fbm2(w * 1.3 + 3.), fbm2(w * 1.3 + 11.));
  float a = fbm2(w * 1.1), b = fbm2(w * 1.6 + 20.);
  float fil = 1. - abs(2. * fbm2(w * 2.7 + 40.) - 1.);
  fil *= fil;
  vec3 c = uPal[1] * (.1 + a * .7);
  c += uPal[2] * smoothstep(.48, .82, a) * (.12 + .85 * fil);
  c += uPal[6] * smoothstep(.5, .82, b) * (.06 + .6 * fil);
  c += uPal[3] * smoothstep(.66, .9, a) * fil * .45;
  c *= 1. - .8 * smoothstep(.45, .72, fbm2(w * 2.1 + 60.));
  return c;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 光が来た向きを、重い星 1 つごとにずらす */
  vec2 b = p;
  float shade = 1.;
  vec3 halo = vec3(0.);
  for (int i = 0; i < 3; i++) {
    vec4 L = uLens[i];
    if (L.z <= 0.) continue;
    vec2 d = p - L.xy;
    float r2 = dot(d, d) + 1e-5, r = sqrt(r2), te = sqrt(L.z);
    b -= d * L.z / r2;
    shade *= smoothstep(.34 * te, .47 * te, r);
    float ring = exp(-pow((r - .47 * te) / (.05 * te), 2.));
    halo += uPal[3] * ring * .5 + uPal[4] * ring * ring * .35 + uPal[3] * .01 * te / (r2 + .03) * smoothstep(.4 * te, .6 * te, r);
  }
  vec2 s = b + uDrift;
  vec3 c = nebula(s);
  c += starLayer(s, 4.5, .0075) + starLayer(s + 3.7, 10., .0048) + starLayer(s + 9.1, 21., .003);
  c += galaxies(s);
  for (int i = 0; i < 2; i++) c += galaxy(b - uQ[i].xy, uQ[i].z, uQ[i].w, .25 + .5 * float(i)) * 1.7;
  if (uK[2] > .5) {
    vec2 gq = s * 5., gl = abs(fract(gq) - .5), fw = fwidth(gq);
    float ln = max(smoothstep(.5 - fw.x * 1.6, .5, gl.x), smoothstep(.5 - fw.y * 1.6, .5, gl.y));
    c += uPal[6] * ln * .5 / (1. + 8. * (fw.x + fw.y));
  }
  c = c * shade + halo;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, m = Math.min(W, H) / 2, ex = W / 2 / m, ey = H / 2 / m;
    var lens = [], lu = new Float32Array(12), qu = new Float32Array(8);
    for (var i = 0; i < 3; i++) lens.push({ x: 0, y: 0, g: i ? 0 : 1, id: -1, hold: 0 });
    var drift = [S.rand(0, 50), S.rand(0, 50)], ph = S.rand(0, 6.28);
    var qa = [S.rand(0, 6.28), S.rand(0, 6.28)];
    /* 重い星がひとりで進む道 */
    function wander(t, o) { o[0] = ex * 0.34 * Math.sin(t * 0.06 + ph); o[1] = ey * 0.3 * Math.sin(t * 0.085 + ph * 1.7); }
    var wp = [0, 0];
    wander(0, wp); lens[0].x = wp[0]; lens[0].y = wp[1];
    return {
      frame: function (dt) {
        var te = 0.26 + 0.2 * S.k.mass, m0 = te * te, t = S.t, L = lens[0], k;
        wander(t, wp);
        if (L.id < 0) {
          /* 指を離すと、しばらくそこに居てから元の道へ戻る */
          L.hold -= dt;
          if (L.hold < 0) { var e = Math.min(1, dt * 0.5); L.x += (wp[0] - L.x) * e; L.y += (wp[1] - L.y) * e; }
        }
        L.g += ((L.id >= 0 ? 1.75 : 1) - L.g) * Math.min(1, dt * 4);
        /* 押している重い星は、指のところへすぐ寄る */
        for (k = 0; k < 3; k++) if (lens[k].id >= 0) { var f = 1 - Math.exp(-dt * 16); lens[k].x += (lens[k].tx - lens[k].x) * f; lens[k].y += (lens[k].ty - lens[k].y) * f; }
        for (k = 1; k < 3; k++) lens[k].g += ((lens[k].id >= 0 ? 0.8 : 0) - lens[k].g) * Math.min(1, dt * (lens[k].id >= 0 ? 5 : 1.2));
        for (k = 0; k < 3; k++) { lu[k * 4] = lens[k].x; lu[k * 4 + 1] = lens[k].y; lu[k * 4 + 2] = lens[k].g > 0.01 ? m0 * lens[k].g : 0; }
        var v = 0.004 + S.k.drift * 0.03;
        drift[0] += v * dt; drift[1] += v * 0.35 * dt;
        /* 明るい銀河が 2 つ、重い星の道を 8 の字に横切る。真後ろに来ると輪になる */
        for (k = 0; k < 2; k++) {
          var w = k ? 0.13 : 0.105, tt = w * (t - (k ? 17 : 5.5));
          qu[k * 4] = wp[0] + (k ? -1 : 1) * ex * 0.62 * Math.sin(tt);
          qu[k * 4 + 1] = wp[1] + ey * 0.5 * Math.sin(2 * tt) * (k ? 1 : -1);
          qu[k * 4 + 2] = qa[k] + t * 0.02;
          qu[k * 4 + 3] = k ? 0.07 : 0.09;
        }
      },
      uniforms: function () { return { uLens: lu, uDrift: drift, uQ: qu }; },
      down: function (p) {
        var x = (p.x - W / 2) / m, y = (p.y - H / 2) / m, k;
        if (lens[0].id < 0) k = 0; else if (lens[1].id < 0) k = 1; else if (lens[2].id < 0) k = 2; else return;
        var L = lens[k]; L.id = p.id;
        L.tx = x; L.ty = y;
        if (k) { L.x = x; L.y = y; }
      },
      drag: function (p) {
        for (var k = 0; k < 3; k++) if (lens[k].id === p.id) {
          lens[k].tx = (p.x - W / 2) / m; lens[k].ty = (p.y - H / 2) / m;
        }
      },
      up: function (p) { for (var k = 0; k < 3; k++) if (lens[k].id === p.id) { lens[k].id = -1; lens[k].hold = 2.5; } }
    };
  }
});
