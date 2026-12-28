/* VELVET — 風になびく毛並み。毛の倒れ方を GPU の上でばねとして解き、シェーダーで 1 本ずつの筋と玉虫色の照りを描く */
PULSE.piece('velvet', {
  pal: ['#02060b', '#06202b', '#0e6c84', '#3fe6d2', '#c2388c', '#ffd98a', '#f2fbff'],
  look: { bloom: 0.55, thr: 0.72, grain: 0.03, vig: 0.36 },
  music: { mood: 'drift', touch: 'soft' },
  ctl: [
    { k: 'wind', label: 'WIND', v: 0.55 },
    { k: 'pile', label: 'PILE', v: 0.5 },
    { k: 'smooth', label: 'SMOOTH', act: true }
  ],
  sims: [{
    /* 癖: なでつけられた向き（xy）と、触られた熱（z）。放っておくと元の毛並みに戻る */
    name: 'nap', scale: 0.25, max: 360,
    frag: `
uniform float uInit, uFlat;
uniform vec4 uSeg[7];    // なでた線分: x0, y0, x1, y1
uniform vec4 uSegK[7];   // 半径, 強さ, 0=なでる 1=押す, 熱
vec2 baseDir(vec2 q) {
  float a = 1.5708 + .95 * sin(q.x * .0042 + uT * .031) * cos(q.y * .0051 - uT * .023) + .55 * sin((q.x - q.y) * .0027 + uT * .017);
  return vec2(cos(a), sin(a)) * (.5 + .12 * sin(q.x * .006 + q.y * .004 - uT * .04));
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 b = baseDir(xy);
  if (uInit > .5 || uFlat > .5) return vec4(b, 0., 1.);
  vec4 s = texture(uSelf, uv);
  vec2 n = s.xy + (b - s.xy) * uDT / 14.;
  float en = max(0., s.z - uDT / 2.6);
  for (int i = 0; i < 7; i++) {
    vec4 k = uSegK[i];
    if (k.x <= 0.) continue;
    vec2 a = uSeg[i].xy, d = uSeg[i].zw - a;
    float len = length(d);
    if (k.z < .5) {
      if (len < .3) continue;
      /* 進む向きへなでつける。真ん中の毛は左右に分かれる */
      vec2 u = d / len;
      vec2 e = xy - (a + d * clamp(dot(xy - a, d) / (len * len), 0., 1.));
      float dist = length(e);
      if (dist >= k.x) continue;
      float f = smoothstep(0., 1., 1. - dist / k.x), sg = (e.y * u.x - e.x * u.y) < 0. ? -1. : 1.;
      vec2 t = u * (1. - .3 * f) + vec2(-u.y, u.x) * sg * .4 * f;
      n += (t - n) * f * k.y;
      en = max(en, f * k.w);
    } else {
      /* 押したところの毛は外へ倒れる */
      vec2 e = xy - uSeg[i].zw;
      float dist = length(e);
      if (dist >= k.x || dist < .01) continue;
      float f = smoothstep(0., 1., 1. - dist / k.x);
      n += (e / dist - n) * min(1., k.y * f);
      en = max(en, f * k.w);
    }
  }
  return vec4(n, en, 1.);
}`
  }, {
    /* 倒れ方（xy）と速さ（zw）。癖と風を目標にして、ばねで追いかける */
    name: 'lean', scale: 0.25, max: 360,
    frag: `
uniform float uInit;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 nap = texture(u_nap, uv).xy;
  if (uInit > .5) return vec4(nap, 0., 0.);
  vec4 s = texture(uSelf, uv);
  /* 風: 向きがゆっくり変わり、強いところが帯になって吹き抜ける */
  float wd = .2 + .9 * sin(uT * .037);
  vec2 w = vec2(cos(wd), sin(wd));
  float u = dot(xy, w), v = xy.y * w.x - xy.x * w.y;
  float g = sin(u * TAU / 400. - uT * 1.5 + .9 * sin(v * .004 + uT * .21) + 1.4 * sn2(xy * .0021 + uT * .05));
  g = g > 0. ? g * g : 0.;
  float env = .55 + .45 * sin(v * .0055 - uT * .13);
  float amp = (.15 + uK[0] * 1.1) * (g * env * .8 + .07 * sn2(xy * .02 + uT * .9));
  vec2 tg = nap + w * amp;
  vec2 vel = s.zw + (55. * (tg - s.xy) - 4.2 * s.zw) * uDT;
  vec2 l = s.xy + vel * uDT;
  float m = length(l);
  if (m > 1.05) l *= 1.05 / m;
  return vec4(l, vel);
}`
  }],
  frag: `
uniform float uUnit;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 l = texture(u_lean, uv).xy;
  float en = texture(u_nap, uv).z, m = length(l);
  vec2 e = 1.6 / vec2(textureSize(u_lean, 0));
  /* 毛が分かれるところは地が見えて暗く、寄るところは明るい */
  float dv = texture(u_lean, uv + vec2(e.x, 0.)).x - texture(u_lean, uv - vec2(e.x, 0.)).x
           + texture(u_lean, uv + vec2(0., e.y)).y - texture(u_lean, uv - vec2(0., e.y)).y;
  /* 毛 1 本ずつの筋: 根元は暗く、毛先ほど明るい。立った毛は点、寝た毛は長い筋になる */
  vec2 d = m > 1e-3 ? l / m : vec2(0., 1.);
  float hl = (2.5 + (10. + 22. * uK[1]) * m) * uUnit, hair = 0., fine = 0.;
  for (int i = 0; i < 12; i++) {
    float t = (float(i) + .5) / 12.;
    vec2 q = (xy - d * hl * t) / uUnit;
    float a = n2(q * .62), b = n2(q * 1.3 + 31.);
    hair += a * a * a * t; fine += b * b * t;
  }
  hair = hair / 6. * 3.4; fine = fine / 6. * 1.9;
  float tex = .4 + hair * .95 + fine * .45;

  vec2 L = vec2(.35, .94);
  float li = dot(l, L);
  float sh = sat(.16 + .5 * m + .34 * li);
  /* 光のほうへ寝た毛は青緑に照り、逆へ寝た毛は赤紫を返す */
  vec3 c = mix(uPal[1] * .45, uPal[2] * .62, sh * sh);
  c += uPal[3] * pow(sat(li * 1.1), 2.6) * .6;
  c += uPal[4] * pow(sat(.26 - li * .95 + (m - .5) * .4), 1.6) * .62;
  c *= tex;
  c *= 1. - .7 * sat(dv * 1.3);
  c += mix(uPal[3], uPal[6], .5) * sat(-dv * 1.1) * hair * .3;
  /* 毛先のきらめき */
  c += mix(uPal[3], uPal[6], .35) * pow(sat(hair - .6), 2.) * sat(li + .15) * .5;
  /* 触ったところは毛先に金が灯る */
  c += uPal[5] * en * (.06 + hair * hair * 1.5 + fine * .25);
  /* 上からの灯り: 中ほどが明るく、端は沈む */
  vec2 lp = p - vec2(-.25, -.3);
  c *= .34 + .8 * exp(-dot(lp, lp) * .5);
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g;
    var unit = Math.max(0.75, Math.min(1.4, Math.min(W, H) / 720));
    var R = Math.max(60, Math.min(130, Math.min(W, H) * 0.14));
    var seg = new Float32Array(28), segK = new Float32Array(28), oSeg = new Float32Array(28), oK = new Float32Array(28), ns = 0;
    var last = {}, strokes = [], next = 0.2, flat = 0, T = 0;
    function add(x0, y0, x1, y1, r, str, mode, heat) {
      if (ns >= 7) return;
      seg.set([x0, y0, x1, y1], ns * 4); segK.set([r, str, mode, heat], ns * 4); ns++;
    }
    /* ときどき、一筋だけ毛並みがなでつけられる */
    function newStroke() {
      strokes.push({ x: W * S.rand(0.1, 0.9), y: H * S.rand(0.1, 0.9), a: S.rand(0, 6.28), curv: S.rand(-0.8, 0.8), speed: S.rand(230, 380) * unit, life: S.rand(1.4, 3), w: S.rand(0.9, 1.5) });
      strokes[strokes.length - 1].all = strokes[strokes.length - 1].life;
    }
    /* 毛の上を漂う綿ぼこり */
    var NM = 34, mx = new Float32Array(NM), my = new Float32Array(NM), mr = new Float32Array(NM), mp = new Float32Array(NM);
    for (var i = 0; i < NM; i++) { mx[i] = S.rand(0, W); my[i] = S.rand(0, H); mr[i] = S.rand(1.5, 5) * unit; mp[i] = S.rand(0, 6.28); }
    newStroke();
    return {
      frame: function (dt) {
        T += dt;
        next -= dt;
        if (next <= 0 && strokes.length < 2) { newStroke(); next = S.rand(5, 9); S.ping(strokes[strokes.length - 1].x, strokes[strokes.length - 1].y, 0.2); }
        for (var s = strokes.length - 1; s >= 0; s--) {
          var st = strokes[s], step = st.speed * dt;
          var x1 = st.x + Math.cos(st.a) * step, y1 = st.y + Math.sin(st.a) * step;
          var tp = Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.min(1, st.life / st.all))));   // 入りと抜きは細く
          add(st.x, st.y, x1, y1, R * st.w * (0.25 + 0.75 * tp), 0.3 * tp, 0, 0);
          st.x = x1; st.y = y1; st.a += st.curv * dt; st.life -= dt;
          if (st.life <= 0) strokes.splice(s, 1);
        }
        /* 指: 動いていればなでる、止まっていれば押す */
        var ptrs = S.ptr, seen = {};
        for (var q = 0; q < ptrs.length; q++) {
          var p = ptrs[q], lp = last[p.id];
          seen[p.id] = 1;
          if (!lp) { last[p.id] = { x: p.x, y: p.y }; continue; }
          if (Math.hypot(p.x - lp.x, p.y - lp.y) > 1) add(lp.x, lp.y, p.x, p.y, R * 0.85, 0.7, 0, 1);
          else add(p.x, p.y, p.x, p.y, R * 0.5, dt * 6, 1, 1);
          lp.x = p.x; lp.y = p.y;
          g.dot(p.x, p.y, R * 0.8, S.pal[5], 0.035);
        }
        for (var id in last) if (!seen[id]) delete last[id];
        var wd = 0.2 + 0.9 * Math.sin(S.t * 0.037), wx = Math.cos(wd), wy = Math.sin(wd);
        for (i = 0; i < NM; i++) {
          var sp = (26 + 60 * S.k.wind) * (0.5 + 0.5 * Math.sin(T * 0.4 + mp[i]) + 0.4);
          mx[i] += (wx * sp + Math.sin(T * 0.7 + mp[i] * 3) * 8) * dt; my[i] += (wy * sp + Math.cos(T * 0.6 + mp[i] * 2) * 8) * dt;
          if (mx[i] > W + 12) mx[i] = -12; else if (mx[i] < -12) mx[i] = W + 12;
          if (my[i] > H + 12) my[i] = -12; else if (my[i] < -12) my[i] = H + 12;
          g.dot(mx[i], my[i], mr[i], S.pal[6], 0.1 + 0.1 * Math.sin(T * 1.1 + mp[i] * 5));
        }
      },
      /* 渡したら空にする */
      uniforms: function () {
        oSeg.set(seg); oK.set(segK); segK.fill(0); ns = 0;
        var f = flat; flat = 0;
        return { uSeg: oSeg, uSegK: oK, uUnit: unit, uFlat: f };
      },
      down: function (p) { add(p.x, p.y, p.x, p.y, R, 0.85, 1, 1); },
      set: function (k) { if (k === 'smooth') { flat = 1; strokes.length = 0; } }
    };
  }
});
