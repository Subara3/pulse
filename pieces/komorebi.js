/* KOMOREBI — 木の下の地面に落ちる木漏れ日。葉のすき間 1 つが、地面に丸い日の像を 1 つ落とす。
   像は 3 段の高さのすき間ぶんをシェーダーで並べ、苔と土の地面を照らす。指で押しのけた葉の動きは GPU の上のばねで持つ */
PULSE.piece('komorebi', {
  pal: ['#050803', '#14220e', '#3d7a2e', '#b4dc5a', '#ffd45e', '#fff6d6', '#4f3018', '#c2702a'],
  look: { bloom: 0.85, thr: 0.78, grain: 0.04, vig: 0.42 },
  music: { mood: 'wood', touch: 'soft' },
  bg: 'none',
  ctl: [
    { k: 'wind', label: 'WIND', v: 0.45 },
    { k: 'sun', label: 'SUN', v: 0.6 },
    { k: 'mode', opts: ['DAY', 'ECLIPSE'] }
  ],
  sims: [{
    /* 葉のずれ: rg=ずれ（px） ba=速さ。押すと外へ押しのけられ、なぞると引きずられ、ばねで揺れながら戻る */
    name: 'd', scale: 0.125, max: 200,
    frag: `
uniform float uInit, uUnit;
uniform vec4 uDrag[5];   // 指: x, y, 速さ x, y
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  if (uInit > .5) return vec4(0.);
  vec4 s = texture(uSelf, uv);
  s = mix(s, .25 * (texture(uSelf, uv + vec2(uPx.x, 0.)) + texture(uSelf, uv - vec2(uPx.x, 0.)) + texture(uSelf, uv + vec2(0., uPx.y)) + texture(uSelf, uv - vec2(0., uPx.y))), .12);
  vec2 d = s.rg, v = s.ba;
  float dt = min(uDT, .05);
  for (int i = 0; i < 5; i++) {
    vec4 f = uPtrs[i];
    if (f.z < .5) continue;
    vec2 e = xy - f.xy; float r = length(e), w = sat(1. - r / (190. * uUnit));
    if (f.w < .14) v += e / (r + 1.) * w * 2300. * uUnit * dt;
    vec2 pv = uDrag[i].zw; float sp = length(pv);
    if (sp > 2200.) pv *= 2200. / sp;
    v += (pv * .8 - v) * w * w * min(1., dt * 18.) * step(1., sp);
  }
  v = (v - d * 24. * dt) * exp(-dt * 2.1);
  d += v * dt;
  return vec4(d, v);
}`
  }, {
    /* 葉の開き: r=指で開いたぶん。押しているあいだ開いたままで、離すとゆっくり閉じる */
    name: 'o', scale: 0.125, max: 200,
    frag: `
uniform float uInit, uUnit;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  if (uInit > .5) return vec4(0.);
  float b = texture(uSelf, uv).r * exp(-min(uDT, .05) * .8);
  for (int i = 0; i < 5; i++) {
    vec4 f = uPtrs[i];
    if (f.z < .5) continue;
    float w = sat(1. - length(xy - f.xy) / (150. * uUnit));
    b = max(b, w * (2. - w) * sat(f.w * 5. + .25));
  }
  return vec4(b, 0., 0., 1.);
}`
  }],
  frag: `
uniform float uUnit, uBite, uTm;
uniform vec4 uSun;       // 日の向き（cos, sin）, 像の伸び, 風の強さ
const vec2 WD = vec2(.8, .6);

/* 葉の薄いところ（ゆっくり流れる）と、斜めに渡る風の波 */
float thin(vec2 q, float t) {
  vec2 u = q / (uRes.x + uRes.y);
  return sin(u.x * 7.1 + t * .05) * cos(u.y * 6.3 - t * .04) + .6 * sin((u.x + u.y) * 11.7 - t * .07 + 1.3) + .4 * cos((u.x - u.y) * 15.1 + t * .06);
}
float gust(vec2 q, float t) {
  float a = dot(q, WD) / (uRes.x + uRes.y);
  return (sin(a * 9. - t * .9) * .6 + sin(a * 4.3 - t * .45 + 2.) * .4) * (.35 + .65 * (.5 + .5 * sin(t * .13)));
}
/* 1 段ぶんの日の像を足す。cs=すき間の間隔、hb=高さ（高いほど大きく、ぼけて、よく揺れる） */
vec2 layer(vec2 xy, float cs, float hb, float seed) {
  mat2 M = mat2(uSun.x, -uSun.y, uSun.y, uSun.x);        // 画面 → 日の向きにそろえた座標
  vec2 q = M * xy; q.x /= uSun.z;
  vec2 id0 = floor(q / cs);
  float wind = uSun.w, tw = uTm * (.5 + wind * 1.4), tt = uTm * (.6 + wind * .8), L = 0., G = 0.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 id = id0 + vec2(i, j), rn = h22(id + seed), r2 = h22(id * 1.7 + seed + 31.);
    vec2 cq = (id + .5 + (rn - .5) * .62) * cs;
    vec2 cx = vec2(cq.x * uSun.z, cq.y) * M;                 // 画面での場所
    float h = sat(hb + (r2.x - .5) * .3), g = gust(cx, tw);
    vec2 mv = WD * (4. + wind * 26.) * uUnit * (.3 + h) * (g + .25 * sin(tt * (.5 + r2.y * .9) + rn.x * 40.));
    vec2 uvc = cx / uRes;
    mv += texture(u_d, uvc).rg * (.45 + .55 * h);
    float b = texture(u_o, uvc).r;
    float o = thin(cx, uTm) * .55 + g * (.25 + wind * .4) + .35 * sin(tt * (.25 + rn.y * .45) + r2.x * 40.) + .22;
    o = smoothstep(-.2, .9, o); o += (1. - o) * b;
    if (o < .02) continue;
    float lim = cs * .36, ml = length(mv); if (ml > lim) mv *= lim / ml;
    vec2 mq = M * mv; mq.x /= uSun.z;
    vec2 dq = q - cq - mq;
    float r = cs * (.27 + .2 * r2.y) * (.9 + .25 * b), sf = r * (.3 + .4 * h);
    float disc = smoothstep(r, r - sf, length(dq));
    /* 日食のときは、像がみな同じ向きに欠ける */
    if (uBite > -5.) disc *= smoothstep(r * .97 - sf * .6, r * .97, length(dq - r * uBite * vec2(1., -.25)));
    float a = o * (.5 + .3 * (1. - h)) + b * .3;
    L += a * disc; G += a * disc * b;
  }
  return vec2(L, G);
}
float seg(vec2 q, vec2 a, vec2 b, float w0, float w1) {
  vec2 pa = q - a, ba = b - a; float h = sat(dot(pa, ba) / dot(ba, ba));
  return length(pa - ba * h) - mix(w0, w1, h);
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float U = uUnit;
  /* 地面: 土と苔、ところどころに落ち葉 */
  vec2 gq = xy / U;
  float big = fbm2(gq / 210. + 3.), fine = fbm2(gq / 17.), grit = n2(gq / 2.2);
  float moss = smoothstep(.3, .56, big + (fine - .5) * .22);
  vec3 alb = mix(uPal[6] * (.7 + .5 * fine), mix(uPal[2], uPal[3], sat(fine * 1.6 - .55) * .7) * (.6 + .5 * grit), moss);
  alb *= .78 + .3 * grit;
  /* 落ち葉: マスに 1 枚、向きも大きさもばらばらの細長い葉 */
  vec2 lc = floor(gq / 84.), lr = h22(lc + 5.);
  vec2 lq = rot(lr.x * 6.3) * (gq / 84. - lc - .3 - .4 * h22(lc + 11.));
  float leaf = smoothstep(.02, .0, length(lq * vec2(1., 2.1 + lr.y)) - .11 - .1 * lr.y) * step(.45, lr.y);
  alb = mix(alb, mix(uPal[7], uPal[4], lr.x * .6) * (.45 + .3 * grit) * (1. - .5 * smoothstep(.012, .0, abs(lq.y))), leaf);
  float bump = .75 + .55 * fine + .25 * (grit - .5);

  vec2 l = layer(xy, 70. * U, .12, 0.) + layer(xy, 118. * U, .5, 17.) + layer(xy, 196. * U, .92, 43.);
  /* 幹と枝の影。風で少し揺れる */
  vec2 mn = uRes / min(uRes.x, uRes.y), bq = p + .012 * uSun.w * vec2(sin(uTm * .7), cos(uTm * .53)) * (1. + p.y);
  float br = seg(bq, vec2(-1.15, 1.1) * mn, vec2(.1, .1) * mn, .17, .075);
  br = min(br, seg(bq, vec2(.1, .1) * mn, vec2(1.1, -.55) * mn, .075, .028));
  br = min(br, seg(bq, vec2(.1, .1) * mn, vec2(-.2, -1.1) * mn, .06, .024));
  br = min(br, seg(bq, vec2(.52, -.2) * mn, vec2(.75, .9) * mn, .036, .013));
  br = min(br, seg(bq, vec2(-.45, .5) * mn, vec2(-1.1, -.25) * mn, .044, .015));
  float open = texture(u_o, uv).r;
  float sh = smoothstep(.04, -.02, br) * (1. - open);
  float L = 1.9 * (1. - exp(-(l.x + open * open * 1.6) * .62)) * (1. - .95 * sh);
  float gain = 1. + .5 * sat(1. - uSun.z * .4);
  vec3 sun = mix(uPal[4], uPal[5], sat(L * .55 - .15)) * 1.35;
  sun = mix(sun, uPal[3] * 1.5 + uPal[5] * .4, sat(l.y / max(l.x, .05)) * .45);
  /* 日かげは青みのある暗さ。日の当たるところは地面の色が出て、重なるほど白くなる */
  vec3 c = alb * vec3(.2, .34, .36) * (.7 + .6 * big) * (1. - .4 * sh) + sun * L * gain * bump * (alb * 1.7 + .2);
  /* 日の当たった苔の露が光る */
  c += sun * L * moss * pow(n2(gq / 1.6 + 9.), 22.) * 7.;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, unit = Math.max(0.62, Math.min(1.5, Math.min(W, H) / 720));
    var drag = new Float32Array(20), bite = -1.4, time = S.rand(0, 60), calm = 6;
    var N = 46, mx = new Float32Array(N), my = new Float32Array(N), mp = new Float32Array(N), ms = new Float32Array(N);
    for (var i = 0; i < N; i++) { mx[i] = S.rand(0, W); my[i] = S.rand(0, H); mp[i] = S.rand(0, 6.28); ms[i] = S.rand(0.5, 1.3); }
    function thin(x, y, t) {
      var u = x / (W + H), v = y / (W + H);
      return Math.sin(u * 7.1 + t * 0.05) * Math.cos(v * 6.3 - t * 0.04) + 0.6 * Math.sin((u + v) * 11.7 - t * 0.07 + 1.3) + 0.4 * Math.cos((u - v) * 15.1 + t * 0.06);
    }
    var sun = [1, 0, 1, 0.45];
    return {
      frame: function (dt) {
        time += dt;
        var wind = S.k.wind, elev = (24 + S.k.sun * 66) * Math.PI / 180, az = time * 0.012 + 0.6;
        sun[0] = Math.cos(az); sun[1] = Math.sin(az); sun[2] = Math.min(2.4, 1 / Math.sin(elev)); sun[3] = wind;
        if (S.k.mode) { bite += dt * 0.07; if (bite > 2.1) bite = -2.1; } else bite = -1.4;
        for (var i = 0; i < 5; i++) {
          var p = S.ptr[i];
          if (p) { drag[i * 4] = p.x; drag[i * 4 + 1] = p.y; drag[i * 4 + 2] = p.vx; drag[i * 4 + 3] = p.vy; }
          else { drag[i * 4 + 2] = 0; drag[i * 4 + 3] = 0; }
        }
        /* 日の当たるところに浮く ほこり */
        var g = S.g, col = S.pal[5];
        for (i = 0; i < N; i++) {
          mx[i] += (10 + wind * 34) * ms[i] * dt * 0.8 + Math.sin(time * 0.6 + mp[i]) * 5 * dt;
          my[i] += (7 + wind * 24) * ms[i] * dt * 0.6 - 5 * dt + Math.cos(time * 0.47 + mp[i] * 2) * 5 * dt;
          if (mx[i] > W + 10) mx[i] = -10; if (my[i] > H + 10) my[i] = -10; if (my[i] < -12) my[i] = H + 8;
          var o = thin(mx[i], my[i], time) * 0.55 + 0.1;
          if (o <= 0) continue;
          var tw = 0.55 + 0.45 * Math.sin(time * (1 + ms[i]) + mp[i] * 3);
          g.dot(mx[i], my[i], (2.2 + ms[i] * 2) * unit, col, Math.min(1, o) * tw * 0.8);
        }
        /* 強い風が渡りはじめるときに、まれに 1 音 */
        calm -= dt;
        if (calm <= 0 && Math.sin(time * 0.13) > 0.9) { S.ping(W * 0.3, H * 0.4, 0.25); calm = 12; }
      },
      uniforms: function () {
        return { uUnit: unit, uBite: S.k.mode && Math.abs(bite) < 1.95 ? bite : -9, uTm: time, uSun: sun, uDrag: drag };
      }
    };
  }
});
