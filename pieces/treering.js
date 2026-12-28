/* TREE RING — 丸太の切り口。年輪は外で生まれて芯へ流れる。木目は シェーダー、指で引きずった跡は sim、木くずは光の層 */
PULSE.piece('treering', {
  /*     0 地      1 森の暗がり 2 芯の焦げ茶 3 赤杉     4 白太     5 苔       6 灯り     7 樹皮 */
  pal: ['#050606', '#0c1a17', '#34100a', '#a03c1e', '#dc9858', '#86c85e', '#ffdcaa', '#2b1d18'],
  look: { bloom: 0.6, thr: 0.8, grain: 0.05, vig: 0.4 },
  music: { mood: 'wood', touch: 'mallet' },
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.45 },
    { k: 'knots', label: 'KNOTS', v: 0.5 },
    { k: 'smooth', label: 'SMOOTH', act: true }
  ],
  sims: [{
    /* 指で引きずったずれ（px）。年輪と一緒に芯へ流れ、ゆっくり戻る */
    name: 'd', scale: 0.25, max: 400,
    frag: `
uniform float uInit;
uniform vec4 uDrag[5];   // x, y, 動いた分 dx, dy
uniform vec4 uPush;      // x, y, 押しのける強さ
uniform vec2 uC;
uniform float uR, uN, uRate;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  if (uInit > .5) return vec4(0.);
  vec2 q = xy - uC; float r = length(q) + .001;
  float v = uRate * uR / (uN * .62) * pow(r / uR, .38);
  vec2 s = (xy + q / r * v * uDT) / uRes, e = uPx * 1.5;
  vec2 d = texture(uSelf, s).xy;
  vec2 av = .25 * (texture(uSelf, s + vec2(e.x, 0.)).xy + texture(uSelf, s - vec2(e.x, 0.)).xy + texture(uSelf, s + vec2(0., e.y)).xy + texture(uSelf, s - vec2(0., e.y)).xy);
  d = mix(d, av, .06) * exp(-uDT * .09);
  for (int i = 0; i < 5; i++) {
    vec4 g = uDrag[i]; vec2 o = xy - g.xy;
    d += g.zw * exp(-dot(o, o) / 9000.);
  }
  vec2 o = xy - uPush.xy; float l = length(o) + .001;
  d += o / l * uPush.z * (l / 60.) * exp(-l * l / 7200.);
  float m = length(d);
  if (m > 110.) d *= 110. / m;
  return vec4(d, 0., 1.);
}`
  }],
  frag: `
uniform vec2 uC;          // 芯の位置
uniform float uR, uN, uT0;  // 丸太の半径 / 見えている年輪の本数 / これまでに流れた本数
uniform vec3 uSh;         // 丸太のゆがみ
uniform vec4 uKn[10];     // 節: 角度, 年輪の番号, 強さ, 光
/* 角度の向きに一周でつながるノイズ */
float pn(vec2 q, float per) {
  vec2 i = floor(q), f = fract(q); f = f * f * (3. - 2. * f);
  float a = mod(i.x, per), b = mod(i.x + 1., per);
  return mix(mix(h21(vec2(a, i.y)), h21(vec2(b, i.y)), f.x), mix(h21(vec2(a, i.y + 1.)), h21(vec2(b, i.y + 1.)), f.x), f.y);
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 q = xy - uC - texture(u_d, uv).xy;
  float r = length(q), th = atan(q.y, q.x), tn = th / TAU + .5;
  float sh = 1. + .07 * cos(th - uSh.x) + .035 * cos(2. * th + uSh.y) + .018 * cos(3. * th + uSh.z);
  float re = r / sh / uR;
  float sl = uN * pow(re, .62);
  sl += (n3(vec3(cos(th) * 1.7, sin(th) * 1.7, (sl + uT0) * .045)) - .5) * 1.3 * smoothstep(0., 8., sl);
  float sb = sl + uT0, sa = sb;
  float rw = uR / (uN * .62) * pow(max(re, .002), .38);   // 年輪 1 本の幅（px）

  /* 節: 外側の年輪を押し上げる。節そのものは小さな年輪の目 */
  float eye = 0., eyeR = 0., lit = 0., ringL = 0.;
  for (int i = 0; i < 10; i++) {
    vec4 k = uKn[i];
    if (k.z <= 0.) continue;
    float ds = sb - k.y, w = uR * .034 * (.55 + .45 * k.z);
    float a = atan(sin(th - k.x), cos(th - k.x)) * r / w, ab = a / (1. + max(ds, 0.) * .22);
    sa -= k.z * 2.7 * exp(-ab * ab * .3) * smoothstep(-1.6, 1.3, ds) * exp(-max(ds, 0.) / 9.);
    vec2 e = vec2(a, (ds * rw - .5 * w) / (1.55 * w));
    float dk = length(e), m = smoothstep(1., .72, dk) * sat(k.z * 3.);
    if (m > eye) { eye = m; eyeR = dk; }
    lit += k.w * exp(-dk * dk * .16);
    ringL += k.w * exp(-(sa - k.y - .4) * (sa - k.y - .4) * 2.2) * (.45 + .55 * exp(-a * a * .003));
  }

  /* 年輪: 幅のそろわない縞。内側が白っぽい早材、外側へ濃くなって晩材で切れる */
  float F = sa + .3 * sin(sa * .9 + 1.3 * sin(sa * .37)) + .15 * sin(sa * 2.1 + 2.);
  float id = floor(F), f = F - id, aa = clamp(fwidth(F), .002, 2.);
  float hr = h11(id), hp = h11(id - 1.);
  float late = smoothstep(.5 - .3 * hr, 1., f); late *= late * (.62 + .38 * h11(id + .5));
  float t = mix(.62 + .38 * h11(id - .5), late, smoothstep(0., aa * 1.6, f));
  t = mix(t, .3, smoothstep(.3, .9, aa));
  float band = .86 + .28 * hp;   // 年ごとの色のむら

  float heart = smoothstep(.86, .7, sl / uN + .05 * (pn(vec2(tn * 9., 1.), 9.) - .5));
  vec3 lightC = mix(uPal[4], mix(uPal[3], uPal[4], .28), heart) * band;
  vec3 darkC = mix(mix(uPal[3], uPal[2], .25), uPal[2], heart * .8);
  vec3 c = mix(lightC, darkC, t);
  /* 放射に走る細いすじと、木の目の粒 */
  c *= .88 + .24 * pn(vec2(tn * 300., sl * .22), 300.);
  c *= .93 + .14 * pn(vec2(tn * 1100., sa * 2.6), 1100.);

  /* 節の目 */
  if (eye > 0.) {
    float kr = .5 + .5 * sin(eyeR * 15. - .6);
    vec3 kc = mix(uPal[2] * .5, uPal[3] * .8, kr * .7) * (.6 + .6 * smoothstep(.0, .9, eyeR));
    c = mix(c, kc, eye);
    t = mix(t, kr, eye);
  }
  /* 芯から伸びる乾いた割れ */
  for (int i = 0; i < 3; i++) {
    float fi = float(i), ca = uSh.x * 2.3 + fi * 2.2 + .06 * sin(r * .021 + fi * 3.), len = .5 - .13 * fi;
    float da = abs(atan(sin(th - ca), cos(th - ca))) * r;
    float wd = max(len - re, 0.) * uR * .016 + .2;
    float cr = smoothstep(wd, wd * .35, da) * step(re, len);
    c *= 1. - .86 * cr; t = mix(t, 0., cr);
  }
  c = mix(c, uPal[2] * .3, smoothstep(.022, .004, re));

  /* 浮き彫り: 晩材の段に斜めの光が当たる */
  vec2 gr = vec2(dFdx(t), dFdy(t));
  float la = uT * .045 + 2.2;
  float rel = dot(gr, vec2(cos(la), sin(la)));
  c *= 1. + clamp(rel * 2.4, -.4, .6);
  c += uPal[6] * max(rel, 0.) * .35;

  /* 樹皮と、その内側の光る層 */
  float bq = (sl - uN) / 3.4 - .12 * (pn(vec2(tn * 46., 0.), 46.) - .5);
  if (bq > 0.) {
    float fis = pn(vec2(tn * 90., bq * 1.6), 90.), rough = pn(vec2(tn * 260., bq * 7.), 260.);
    vec3 bk = uPal[7] * (.25 + 1.5 * fis * fis) * (.6 + .7 * rough);
    bk = mix(bk, uPal[5] * .2 * (.4 + rough), smoothstep(.45, .9, bq + .4 * (pn(vec2(tn * 14., 3.), 14.) - .5)) * .7);
    bk = mix(mix(uPal[4], uPal[3], .5) * .55, bk, smoothstep(.02, .16, bq));
    float out1 = 1. + .3 * (pn(vec2(tn * 60., 7.), 60.) - .5);
    vec3 gd = mix(uPal[0], uPal[1], .5 * fbm2(p * 1.6 + 3.) + .25) * (.55 + .45 * smoothstep(out1, out1 + .5, bq));
    gd += uPal[5] * .012 * pow(n2(p * 5. + uT * .02), 4.);
    c = mix(bk, gd, smoothstep(out1 - .05, out1 + .03, bq));
  }
  c += (uPal[5] * .75 + uPal[6] * .35) * exp(-bq * bq * 520.) * (.55 + .45 * sin(uT * .5 + th * 3.));

  /* 明かり: ゆっくり動く木漏れ日と、指の灯り */
  vec2 sw = p * 1.25 + vec2(uT * .028, -uT * .017) + .07 * vec2(sin(uT * .31 + p.y * 2.), cos(uT * .27 + p.x * 2.));
  float sun = smoothstep(.36, .64, fbm2(sw)) * (.75 + .25 * smoothstep(.3, .7, fbm2(sw * 2.7 + 5.)));
  vec2 dp = xy - uPtr.xy;
  float lamp = uPtr.w * exp(-dot(dp, dp) / 30000.);
  /* 影の中は森の青緑がかぶり、日なたは暖かい。押した年の年輪は丸太を一周して灯る */
  vec3 li = vec3(.13, .2, .2) + vec3(.86, .74, .6) * sun + uPal[5] * .22 * sun * (1. - sun) * 4. * .3;
  c *= li + .7 * lamp + .9 * lit;
  c += uPal[6] * (lit * .05 + lamp * .02) + vec3(1., .56, .16) * ringL * (2.2 + 1.4 * (1. - t));
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, pal = S.pal, TAU = Math.PI * 2;
    var land = W > H;
    var CX = W * (land ? 0.47 : 0.5), CY = H * (land ? 0.52 : 0.49);
    var R = Math.max(W, H) * 0.515, N = Math.max(36, Math.min(60, Math.round(R / 11.5)));
    var sh = [S.rand(0, TAU), S.rand(0, TAU), S.rand(0, TAU)];
    var T0 = S.rand(40, 400), rate = 0.4;
    var kn = [], knU = new Float32Array(40), dragU = new Float32Array(20), pushU = new Float32Array(4);
    var pushes = [], spawnT = 3;

    function addKnot(th, s, z, glow) {
      if (kn.length >= 10) {
        var m = 0;
        for (var i = 1; i < kn.length; i++) if (kn[i].s < kn[m].s) m = i;
        kn.splice(m, 1);
      }
      kn.push({ th: th, s: s, z: z, cur: glow ? 0 : z, glow: glow });
    }
    /* 画面の点が、どの角度の何本目の年輪にあたるか */
    function ringAt(x, y) {
      var qx = x - CX, qy = y - CY, r = Math.hypot(qx, qy), th = Math.atan2(qy, qx);
      var d = 1 + 0.07 * Math.cos(th - sh[0]) + 0.035 * Math.cos(2 * th + sh[1]) + 0.018 * Math.cos(3 * th + sh[2]);
      return { th: th, s: Math.min(N - 0.5, N * Math.pow(r / d / R, 0.62)) };
    }
    for (var i = 0; i < 5; i++) addKnot(S.rand(0, TAU), T0 + N * S.rand(0.3, 0.95), S.rand(0.55, 1), 0);

    /* 手前に漂う木くず */
    var M = 46, mx = new Float32Array(M), my = new Float32Array(M), mz = new Float32Array(M), mp = new Float32Array(M);
    for (i = 0; i < M; i++) { mx[i] = S.rand(0, W); my[i] = S.rand(0, H); mz[i] = S.rand(0.3, 1); mp[i] = S.rand(0, TAU); }

    return {
      frame: function (dt) {
        rate = 0.1 + 1.25 * S.k.speed * S.k.speed + 0.12 * S.k.speed;
        T0 += rate * dt;
        var i, k;
        /* 枝の節は、樹皮のすぐ内側で生まれる */
        spawnT -= dt * rate;
        if (spawnT < 0 && S.k.knots > 0.02) {
          spawnT = (2.5 + 9 * (1 - S.k.knots)) * S.rand(0.6, 1.4);
          addKnot(S.rand(0, TAU), T0 + N + 2.5, S.rand(0.5, 1), 0);
        }
        knU.fill(0);
        for (i = kn.length - 1; i >= 0; i--) {
          k = kn[i];
          if (k.s - T0 < 2.5) { kn.splice(i, 1); continue; }
          k.cur += (k.z - k.cur) * Math.min(1, dt * 7);
          k.glow *= Math.exp(-dt * 0.45);
        }
        for (i = 0; i < kn.length; i++) { k = kn[i]; knU[i * 4] = k.th; knU[i * 4 + 1] = k.s; knU[i * 4 + 2] = k.cur; knU[i * 4 + 3] = k.glow; }
        /* 押しのける力は 0.25 秒かけて出し切る */
        pushU.fill(0);
        if (pushes.length) {
          var p = pushes[0], a = Math.min(p.left, dt / 0.25);
          p.left -= a; pushU[0] = p.x; pushU[1] = p.y; pushU[2] = a * 30;
          if (p.left <= 0) pushes.shift();
        }
        for (i = 0; i < M; i++) {
          mp[i] += dt * (0.3 + mz[i] * 0.4);
          mx[i] += (6 + 10 * mz[i]) * dt * Math.cos(mp[i] * 0.37) + 3 * dt; my[i] -= (4 + 9 * mz[i]) * dt * (0.6 + 0.4 * Math.sin(mp[i]));
          if (my[i] < -20) { my[i] = H + 20; mx[i] = S.rand(0, W); }
          if (mx[i] > W + 20) mx[i] = -20; if (mx[i] < -20) mx[i] = W + 20;
          g.dot(mx[i], my[i], 1.5 + 6 * mz[i] * mz[i], pal[6], (0.1 + 0.22 * (1 - mz[i])) * (0.6 + 0.4 * Math.sin(mp[i] * 2.1)));
        }
      },
      uniforms: function () {
        var u = { uC: [CX, CY], uR: R, uN: N, uT0: T0, uRate: rate, uSh: sh, uKn: knU, uDrag: dragU.slice(), uPush: pushU };
        dragU.fill(0);
        return u;
      },
      down: function (p) {
        var q = ringAt(p.x, p.y);
        addKnot(q.th, q.s + T0 - 0.3, 1, 1);
        pushes.push({ x: p.x, y: p.y, left: 1 });
        if (pushes.length > 3) pushes.shift();
      },
      drag: function (p) {
        var n = 0;
        for (var i = 0; i < S.ptr.length; i++) if (S.ptr[i].id === p.id) n = i;
        n = Math.min(4, n) * 4;
        dragU[n] = p.x; dragU[n + 1] = p.y; dragU[n + 2] += p.dx * 0.85; dragU[n + 3] += p.dy * 0.85;
      },
      set: function (k) { if (k === 'smooth') { S.resetSim('d'); for (var i = 0; i < kn.length; i++) kn[i].z *= 0.5; } }
    };
  }
});
