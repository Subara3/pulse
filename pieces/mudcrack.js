/* MUDCRACK — 乾いていく赤土。しみた水の量を GPU で持ち、乾いたところから順にひびを開く */
PULSE.piece('mudcrack', {
  pal: ['#070302', '#2b130c', '#93381c', '#dd7f44', '#ffd9b4', '#3b3a86', '#ffc4d6'],
  look: { bloom: 0.55, thr: 0.82, grain: 0.05, vig: 0.42 },
  music: { mood: 'wood', touch: 'drop' },
  ctl: [
    { k: 'rain', label: 'RAIN', v: 0.5 },
    { k: 'sun', label: 'SUN', v: 0.5 },
    { k: 'flood', label: 'FLOOD', act: true }
  ],
  sims: [{
    name: 'w', scale: 0.5, max: 520,
    frag: `
uniform float uInit;
uniform float uSeed;
uniform float uFlood;
uniform vec4 uDrop[8];   // x, y（CSS px）, 半径, 水の量
/* r=水の量（1 を超えると水たまり） gb=ひびの並びのずれ a=乾いてからの長さ */
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  if (uInit > .5) {
    float f = fbm2(p * 1.25 + uSeed);
    return vec4(smoothstep(.5, .7, f) * 1.9, 0., 0., sat(fbm2(p * 1.4 + uSeed + 20.) * 2.2 - .7));
  }
  vec4 s = texture(uSelf, uv);
  vec4 n = (texture(uSelf, uv + vec2(uPx.x, 0.)) + texture(uSelf, uv - vec2(uPx.x, 0.))
          + texture(uSelf, uv + vec2(0., uPx.y)) + texture(uSelf, uv - vec2(0., uPx.y))) * .25;
  float w = mix(s.r, n.r, .12);
  vec2 wp = mix(s.gb, n.gb, .3 * sat(w - .8));
  w -= uDT * mix(.025, .12, uK[1]) * (.5 + n2(p * 2.6 + uSeed));
  for (int i = 0; i < 8; i++) {
    vec4 dr = uDrop[i];
    if (dr.w == 0.) continue;
    float q = length(xy - dr.xy) / dr.z;
    if (q < 1.) { float k = 1. - q * q; w += dr.w * k * k; }
  }
  w = clamp(w + uFlood, 0., 2.);
  /* 水の下にあるあいだに、ひびの並びをゆっくりずらす。乾くと前とは違う割れ方になる */
  vec2 tg = vec2(sn2(p * 1.1 + uT * .06), sn2(p * 1.1 + 7. - uT * .06)) * .55;
  wp = mix(wp, tg, smoothstep(1., 1.4, w) * sat(uDT * 2.));
  float wet = sat(w * 4.);
  float age = min(1., s.a * (1. - wet) + uDT * .022 * (1. - wet));
  return vec4(w, wp, age);
}`
  }],
  frag: `
uniform vec4 uRing[6];   // x, y（CSS px）, 半径, 強さ
/* 区画分け: x=境目までの距離 y=区画の乱数 zw=いちばん近い境目のある向き */
vec4 vor(vec2 q) {
  vec2 n = floor(q), f = fract(q), mg, mr;
  float md = 8.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(i, j), r = g + h22(n + g) - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  float e = 8.;
  vec2 dir = vec2(0.);
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = mg + vec2(i, j), r = g + h22(n + g) - f, dd = r - mr;
    if (dot(dd, dd) > 1e-5) {
      dd = normalize(dd);
      float d = dot(.5 * (mr + r), dd);
      if (d < e) { e = d; dir = dd; }
    }
  }
  return vec4(e, h21(n + mg), dir);
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec4 s = texture(u_w, uv);
  float w = s.r, age = s.a;
  vec2 q = p * 2.1 + s.gb;
  q += .07 * vec2(sn2(q * 1.9), sn2(q * 1.9 + 5.3));
  float px = 4.2 / min(uRes.x, uRes.y);
  float grit = fbm2(q * 2.6), nz = n2(q * 2.3 + 4.), nf = n2(q * 5. + 9.);
  float dry = 1. - sat(w / .75);
  /* 大きな割れ目の中を、さらに 2 段階に細かく割る。区画ごとに並びを変えるので、細いひびは太いひびで止まる */
  vec4 v1 = vor(q);
  vec2 q2 = q * 2.6 + v1.y * 31.;
  vec4 v2 = vor(q2);
  vec4 v3 = vor(q2 * 1.9 + v2.y * 17.);
  float o1 = smoothstep(.02, .5, dry + (nz - .5) * .3);
  float o2 = smoothstep(.45, .95, dry + (nf - .5) * .4);
  float o3 = smoothstep(.15, .6, age + (nz - .5) * .4) * smoothstep(.3, .5, v2.y);
  float e1 = v1.x - .036 * o1 + (1. - o1) * .1;
  float e2 = v2.x / 2.6 - .016 * o2 + (1. - o2) * .06;
  float e3 = v3.x / 4.94 - .007 * o3 + (1. - o3) * .04;
  float e = min(e1, min(e2, e3));
  float b1 = e1 / .05, b2 = e2 / .03, b3 = e3 / .02;
  float b = min(b1, min(b2, b3));
  /* いちばん近いひびへ向かって、ふちが丸く落ちる */
  vec3 dk = b1 <= b ? vec3(v1.zw, 1.5) : b2 <= b ? vec3(v2.zw, 1.2) : vec3(v3.zw, .8);
  float bs = sat(b);
  float dc = sat(dry * 1.25 + (grit - .5) * .6 - .1);
  dc = dc * dc * (3. - 2. * dc);
  vec2 tilt = dk.xy * dk.z * 6. * bs * (1. - bs);
  tilt += (vec2(n2(q * 7. + 1.), n2(q * 7. + 8.)) - .5) * (.12 + .5 * dc);
  tilt += (vec2(n2(q * 19. + 3.), n2(q * 19. + 5.)) - .5) * .3 * dc;
  vec3 nr = normalize(vec3(tilt, 1.));
  vec3 L = normalize(vec3(-.55, -.6, .5));
  float shade = max(dot(nr, L), 0.) / L.z;
  vec3 dryC = mix(uPal[2], uPal[3], sat(.15 + v2.y * .35 + v1.y * .3 + (grit - .5) * .7));
  dryC = mix(dryC, uPal[4], sat(age * (.35 + grit)) * .6);
  vec3 wetC = uPal[1] * (.7 + .6 * grit);
  vec3 c = mix(wetC, dryC, dc) * (.16 + .84 * shade);
  c *= .5 + .5 * sat(b * .5 + .25);
  float crack = smoothstep(px, -px, e);
  c = mix(c, uPal[0] * .45, crack);
  /* ぬれた泥は空の色でつやが出る */
  vec3 hv = normalize(L + vec3(0., 0., 1.));
  c += uPal[6] * pow(max(dot(nr, hv), 0.), 26.) * (1. - dc) * (1. - crack) * .55;
  /* 水たまり: 夕方の空を映し、さざ波で光がちぎれる */
  float film = smoothstep(.97, 1.3, w);
  vec2 wn = vec2(sn2(p * 5. + vec2(uT * .25, uT * .1)), sn2(p * 5. + vec2(7. - uT * .2, uT * .22)));
  float rg = 0.;
  for (int i = 0; i < 6; i++) {
    vec4 r = uRing[i];
    float rd = abs(length(xy - r.xy) - r.z);
    rg += r.w * (smoothstep(4., 0., rd) + smoothstep(18., 0., rd) * .3);
  }
  wn += rg * .8;
  /* 左上の低い日に近いほど、映る空が明るく、だいだいに寄る */
  float sun = sat(1.15 - length(uv - vec2(.1, .05)) * .9 + wn.x * .2 + wn.y * .25);
  vec3 sky = uPal[5] * mix(.3, 1.3, sun * sun);
  float gl = pow(sat(.5 + .5 * sn2(p * 4.5 + wn * .9 + vec2(uT * .1, -uT * .07))), 6.) * (.4 + .6 * n2(p * 14. + wn * 2.));
  sky += mix(uPal[6], uPal[4], sun) * gl * (.35 + 1.7 * sun);
  c = mix(c, sky, film * .88);
  c += uPal[6] * rg * (.12 + .7 * film);
  c *= 1.3 - .55 * length(uv - vec2(.12, .08));
  c += uPal[3] * exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 9000.) * uPtr.w * .05;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, unit = Math.max(0.6, Math.min(W, H) / 720);
    var drops = new Float32Array(32), out = new Float32Array(32), nd = 0;
    var rings = [], ringU = new Float32Array(24);
    var seed = S.rand(0, 50), flood = 0, acc = 0.4, pour = 0;
    function drop(x, y, r, a) { if (nd < 8) { drops.set([x, y, r, a], nd * 4); nd++; } }
    function ring(x, y, pw) { rings.push({ x: x, y: y, r: 6, pw: pw }); if (rings.length > 6) rings.shift(); }
    /* いくつか重ねて、いびつな水たまりにする */
    function puddle(x, y, sz) {
      var n = 2 + Math.floor(Math.random() * 3);
      for (var i = 0; i < n; i++) drop(x + S.rand(-0.6, 0.6) * sz, y + S.rand(-0.6, 0.6) * sz, sz * S.rand(0.7, 1.1), S.rand(1.1, 1.7));
      ring(x, y, 0.7);
    }
    /* 手前を流れる土ぼこり */
    var ND = 70, DX = new Float32Array(ND), DY = new Float32Array(ND), DR = new Float32Array(ND), DP = new Float32Array(ND);
    for (var i = 0; i < ND; i++) { DX[i] = S.rand(0, W); DY[i] = S.rand(0, H); DR[i] = S.rand(1.2, 3.6) * unit; DP[i] = S.rand(0, 6.28); }
    return {
      frame: function (dt) {
        acc += dt * (0.06 + S.k.rain * 0.5);
        if (acc > 1) {
          acc = 0;
          var x = S.rand(0, W), y = S.rand(0, H);
          puddle(x, y, S.rand(70, 170) * unit);
          S.ping(x, y, 0.3);
        }
        /* 押しているあいだ、指から水が注がれる */
        var ps = S.ptr;
        pour += dt;
        for (var i = 0; i < ps.length; i++) {
          drop(ps[i].x, ps[i].y, 64 * unit, dt * 3.2);
          if (pour > 0.5) ring(ps[i].x, ps[i].y, 0.6);
        }
        if (pour > 0.5) pour = 0;
        ringU.fill(0);
        for (i = rings.length - 1; i >= 0; i--) {
          var r = rings[i]; r.r += dt * 95 * unit; r.pw *= Math.pow(0.3, dt);
          if (r.pw < 0.02) { rings.splice(i, 1); continue; }
          ringU.set([r.x, r.y, r.r, r.pw], i * 4);
        }
        for (i = 0; i < ND; i++) {
          DX[i] += (14 + DR[i] * 9) * dt; DY[i] += Math.sin(S.t * 0.4 + DP[i]) * 5 * dt - 2 * dt;
          if (DX[i] > W + 10) { DX[i] = -10; DY[i] = S.rand(0, H); }
          g.dot(DX[i], DY[i], DR[i] * 2.2, S.pal[4], 0.05 + 0.05 * Math.sin(S.t * 0.7 + DP[i] * 3), 1);
        }
      },
      uniforms: function () {
        out.set(drops); drops.fill(0); nd = 0;
        var f = flood; flood = 0;
        return { uDrop: out, uRing: ringU, uSeed: seed, uFlood: f };
      },
      down: function (p) { drop(p.x, p.y, 84 * unit, 1.25); ring(p.x, p.y, 1); },
      drag: function (p) { if (Math.hypot(p.dx, p.dy) > 1) drop(p.x, p.y, 54 * unit, 0.45); },
      set: function (k) { if (k === 'flood') flood = 1.7; }
    };
  }
});
