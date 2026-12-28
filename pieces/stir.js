/* STIR — 流れてくる縞模様の水を、円を描いて回る棒がかき混ぜる。
   GPU の上で「この水はもとはどの縞だったか」を流れに乗せて運び、その縞の色で塗る。
   画素より細かく折り重なった分は「ばらつき」として一緒に運び、そこは混ざった色になる */
(function () {
  var LIBC = `
uniform vec4 uSA[9];   // かき混ぜるもの（棒 6 本まで + 指 3 本）: x, y, 速さ x, y
uniform vec4 uSB[9];   // 渦の強さ, 1/届く半径², 棒なら 1, 重み
uniform float uHz;     // 横長なら 1
vec4 T(ivec2 a) { return texelFetch(u_c, clamp(a, ivec2(0), textureSize(u_c, 0) - 1), 0); }
/* 32 ビットの小数で持ち、自分でなめらかに読む */
vec4 B(vec2 q) {
  vec2 st = q * vec2(textureSize(u_c, 0)) - .5, i = floor(st), f = st - i;
  ivec2 a = ivec2(i);
  return mix(mix(T(a), T(a + ivec2(1, 0)), f.x), mix(T(a + ivec2(0, 1)), T(a + ivec2(1, 1)), f.x), f.y);
}
`;
  PULSE.piece('stir', {
    pal: ['#03050c', '#081234', '#1a47d0', '#72abff', '#eef4ff', '#ff9a1f', '#e9c67c'],
    look: { bloom: 0.55, thr: 0.82, grain: 0.03, vig: 0.3 },
    music: { mood: 'glass', touch: 'soft' },
    ctl: [
      { k: 'speed', label: 'SPEED', v: 0.45 },
      { k: 'swirl', label: 'SWIRL', v: 0.5 },
      { k: 'flow', label: 'FLOW', v: 0.5 }
    ],
    sims: [{
      /* x = もとの縞の位置（短い辺を 1 として）, y = その 2 乗（ばらつきを出すため）, z = 指で落とした色の濃さ */
      name: 'c', scale: 1, max: 1280, fmt: 'rgba32f', filter: 'nearest',
      frag: LIBC + `
uniform float uInit;
uniform float uSdt;
uniform float uU;       // 全体の流れの速さ
uniform vec4 uCen[6];   // 棒の回る円: 中心 x, y, 半径, 向き
uniform vec4 uDrop[4];  // 落とす色: x, y, 半径, 濃さ
/* 16 画素ぶんの曲面で読む（何度運んでもぼやけにくい）。行き過ぎは、まわり 4 画素の範囲に収める */
vec4 row(ivec2 a, vec4 w) { return T(a + ivec2(-1, 0)) * w.x + T(a) * w.y + T(a + ivec2(1, 0)) * w.z + T(a + ivec2(2, 0)) * w.w; }
vec4 C(vec2 q) {
  vec2 st = q * vec2(textureSize(u_c, 0)) - .5, i = floor(st), f = st - i;
  ivec2 a = ivec2(i);
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f);
  vec4 wx = vec4(w0.x, w1.x, w2.x, w3.x);
  vec4 r = row(a + ivec2(0, -1), wx) * w0.y + row(a, wx) * w1.y + row(a + ivec2(0, 1), wx) * w2.y + row(a + ivec2(0, 2), wx) * w3.y;
  vec4 c0 = T(a), c1 = T(a + ivec2(1, 0)), c2 = T(a + ivec2(0, 1)), c3 = T(a + ivec2(1, 1));
  return clamp(r, min(min(c0, c1), min(c2, c3)), max(max(c0, c1), max(c2, c3)));
}
/* 流れ関数から作るので、水は縮まない */
vec2 vel(vec2 x) {
  vec2 v = vec2(0.);
  for (int i = 0; i < 9; i++) {
    vec4 a = uSA[i], b = uSB[i];
    if (b.y == 0.) continue;
    vec2 d = x - a.xy;
    float d2 = dot(d, d) * b.y;
    if (d2 > 9.) continue;
    float e = exp(-d2), c = (a.z * d.y - a.w * d.x + b.x) * e * 2. * b.y;
    v += (a.zw * e + c * vec2(-d.y, d.x)) * b.w;
  }
  /* 縁では水を止める。全体は長い辺に沿ってゆっくり流れる */
  vec2 m = min(x, uRes - x) / (min(uRes.x, uRes.y) * (uHz > .5 ? vec2(.2, .05) : vec2(.05, .2)));
  return v * smoothstep(0., 1., min(m.x, m.y)) + (uHz > .5 ? vec2(uU, 0.) : vec2(0., uU));
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float S = min(uRes.x, uRes.y);
  vec2 cr = uHz > .5 ? vec2(0., 1.) : vec2(1., 0.);
  if (uInit > .5) {
    /* 開いたときから巻いた縞が見えるように、棒のまわりをひねっておく */
    vec2 q = xy;
    for (int i = 0; i < 6; i++) {
      vec4 c = uCen[i];
      if (c.z == 0.) continue;
      vec2 d = q - c.xy;
      float r = length(d) / c.z;
      q = c.xy + rot(c.w * 6.5 * exp(-r * r * 2.6) * smoothstep(0., .4 * S, dot(q, cr.yx))) * d;
    }
    float s0 = dot(q, cr) / S;
    return vec4(s0, s0 * s0, 0., 1.);
  }
  /* さかのぼって、そこにあった水を持ってくる */
  vec2 v = vel(xy);
  vec2 b = xy - vel(xy - v * uSdt * .5) * uSdt;
  vec4 s = C(b / uRes);
  /* 上流の端からは、まっすぐな縞が入ってくる */
  if (dot(b, cr.yx) < 0.) { float s0 = dot(b, cr) / S; s = vec4(s0, s0 * s0, 0., 1.); }
  float ink = max(0., s.z) * exp(-uSdt / 14.);
  for (int i = 0; i < 4; i++) {
    vec4 dr = uDrop[i];
    if (dr.w == 0.) continue;
    float t = length(xy - dr.xy) / dr.z;
    if (t < 1.) ink = min(1.5, ink + dr.w * (1. - t * t));
  }
  return vec4(s.xy, ink, 1.);
}`
    }],
    frag: LIBC + `
/* 縞 1 組ぶんの色。e = ぼかす幅（縞 1 組を 1 として） */
vec3 band(float u, float e) {
  u = fract(u);
  e = max(e, .004);
  vec3 c = uPal[1] * .55;
  c = mix(c, uPal[2], smoothstep(.26 - e, .26 + e, u));
  c = mix(c, uPal[4] * .92, smoothstep(.5 - e, .5 + e, u));
  c = mix(c, uPal[3] * .8, smoothstep(.6 - e, .6 + e, u));
  c = mix(c, uPal[6] * 1.25, smoothstep(.8 - e, .8 + e, u));
  c = mix(c, uPal[1] * .55, smoothstep(.835 - e, .835 + e, u));
  return c;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float S = min(uRes.x, uRes.y), per = S / 4.3;
  vec2 e = 1. / vec2(textureSize(u_c, 0));
  vec4 s = B(uv);
  float u = s.x * S / per + .1;
  /* 縞がどれだけ細く引き伸ばされているか */
  vec2 gu = vec2(B(uv + vec2(e.x, 0.)).x - B(uv - vec2(e.x, 0.)).x, B(uv + vec2(0., e.y)).x - B(uv - vec2(0., e.y)).x) / (2. * e * uRes) * S / per;
  float gl = length(gu);
  /* 画素より細かい縞（傾きから）と、運ぶうちに混ざった分（ばらつきから）の両方でぼかす */
  float w = length(vec2(gl * .7, sqrt(max(s.y - s.x * s.x, 0.)) * S / per * 1.2));
  vec3 c = band(u, w);
  /* 縞の境目に、斜め上からの光で薄い段差をつける */
  float du = .02 + w;
  float rel = (lum(band(u + du, w)) - lum(band(u - du, w))) * dot(gu / max(gl, 1e-5), vec2(-.55, -.83));
  c *= 1. + sat(1. - w * 5.) * clamp(rel * 2.2, -.5, .9);
  /* 細かく折り重なりすぎたところは、混ざった色に */
  vec3 avg = uPal[1] * .3 + uPal[2] * .34 + uPal[3] * .2 + uPal[4] * .1;
  c = mix(c, avg * (.8 + .4 * fbm2(xy / S * 3. + uT * .02)), smoothstep(.12, .46, w));
  /* 指で落とした色 */
  float k = sat(s.z);
  c = mix(c, uPal[5] * (.75 + .9 * k) + uPal[4] * .25 * smoothstep(.8, 1.3, s.z), smoothstep(0., .5, k) * .93);
  /* 水面のつや */
  c *= .86 + .28 * fbm2(p * 1.3 + vec2(uT * .02, -uT * .015));
  /* 棒: 影を落として、真鍮の丸い頭を描く */
  float rr = max(8., S * .02);
  for (int i = 0; i < 6; i++) {
    if (uSB[i].z < .5) continue;
    vec2 d = xy - uSA[i].xy;
    c *= 1. - .6 * smoothstep(rr * 2.3, rr * .4, length(d - vec2(rr * .55, rr * .8)));
    float l = length(d), m = smoothstep(rr, rr - 1.5, l);
    vec3 br = uPal[6] * (.28 + .75 * smoothstep(rr * 1.5, 0., length(d + vec2(rr * .3, rr * .35))));
    br += uPal[4] * 1.6 * smoothstep(rr * .34, 0., length(d + vec2(rr * .36, rr * .42)));
    br *= 1. - .5 * smoothstep(rr * .7, rr, l);
    c = mix(c, br, m);
  }
  /* 指の下の明かり */
  c += uPal[5] * .1 * uPtr.w * exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / (S * S * .006));
  return vec4(c, 1.);
}`,
    make: function (S) {
      var W = S.W, H = S.H, Sm = Math.min(W, H), L = Math.max(W, H), horiz = W >= H;
      var SA = new Float32Array(36), SB = new Float32Array(36), CEN = new Float32Array(24);
      var drops = new Float32Array(16), dout = new Float32Array(16), nd = 0;
      var rods = [], fingers = [], clock = 0, nextPlan = 20, planNo = 0, sdt = 0;
      /* 棒は長い辺に沿って並ぶ。隣どうしの円が少し重なるので、縞が棒から棒へ受け渡されて折れる */
      var count = Math.max(3, Math.min(6, Math.round(L / Sm * 1.7)));
      var span = L * 0.84, gap = span / count, ro = Math.min(gap * 0.56, Sm * 0.33);
      for (var k = 0; k < count; k++) {
        var along = (L - span) / 2 + gap * (k + 0.5), dir = k % 2 ? -1 : 1;
        rods.push({ cx: horiz ? along : W / 2, cy: horiz ? H / 2 : along, th: k * 1.9 + 0.6, om: 0.42 * dir, omT: 0.42 * dir });
        CEN.set([rods[k].cx, rods[k].cy, ro, dir], k * 4);
      }
      /* 回し方をときどき替える: 1 本おきに逆 / 全部同じ向き / 速さ違い */
      function newPlan() {
        planNo++;
        var kind = planNo % 3;
        for (var k = 0; k < rods.length; k++) {
          var base = 0.36 + Math.random() * 0.14;
          rods[k].omT = kind === 0 ? (k % 2 ? -1 : 1) * base : kind === 1 ? base : base * (k % 2 ? 1.6 : 0.8) * (Math.random() < 0.5 ? -1 : 1);
        }
        S.ping(W / 2, H / 2, 0.25);
      }
      function drop(x, y, r, a) { if (nd < 4) { drops.set([x, y, r, a], nd * 4); nd++; } }
      function finger(id) { for (var i = 0; i < fingers.length; i++) if (fingers[i].id === id) return fingers[i]; return null; }
      return {
        frame: function (dt) {
          var sp = 0.25 + S.k.speed * 1.7, i, r;
          sdt = dt * sp; clock += sdt;
          if (clock > nextPlan) { nextPlan = clock + 18 + Math.random() * 8; newPlan(); }
          SA.fill(0); SB.fill(0);
          for (i = 0; i < rods.length; i++) {
            r = rods[i];
            r.om += (r.omT - r.om) * Math.min(1, sdt * 0.35);
            r.th += r.om * sdt;
            var cs = Math.cos(r.th), sn = Math.sin(r.th), R = ro * 0.62;
            SA.set([r.cx + cs * ro, r.cy + sn * ro, -sn * ro * r.om, cs * ro * r.om], i * 4);
            /* 棒そのものも回っていて、まわりの水をひねる */
            SB.set([(r.om > 0 ? 1 : -1) * S.k.swirl * 2 * 0.16 * ro * ro, 1 / (R * R), 1, 1], i * 4);
          }
          /* 指: 押すと渦が巻き、なぞると水がついてくる。SPEED で鈍らせない */
          for (i = fingers.length - 1; i >= 0; i--) {
            var f = fingers[i], q = null;
            for (var j = 0; j < S.ptr.length; j++) if (S.ptr[j].id === f.id) q = S.ptr[j];
            if (q && f.down) {
              var vx = q.vx, vy = q.vy, v = Math.hypot(vx, vy), cap = Sm * 2.2;
              if (v > cap) { vx *= cap / v; vy *= cap / v; }
              f.x = q.x; f.y = q.y; f.vx = vx; f.vy = vy;
              f.kap *= Math.pow(v > 40 ? 0.02 : 0.45, dt);
            } else { f.down = false; f.w -= dt * 1.6; if (f.w <= 0) { fingers.splice(i, 1); continue; } }
            if (i < 3) {
              var FR = Sm * 0.13;
              SA.set([f.x, f.y, f.vx / sp, f.vy / sp], (6 + i) * 4);
              SB.set([f.kap / sp, 1 / (FR * FR), 0, f.w], (6 + i) * 4);
            }
          }
        },
        /* 渡したら空にする（指の分は、フレームの合間に足されている） */
        uniforms: function () {
          dout.set(drops); drops.fill(0); nd = 0;
          return { uSA: SA, uSB: SB, uCen: CEN, uDrop: dout, uSdt: sdt, uHz: horiz ? 1 : 0, uU: L / 42 * (0.2 + S.k.flow * 1.6) };
        },
        down: function (p) {
          var R = Sm * 0.13;
          if (fingers.length >= 3) fingers.shift();
          fingers.push({ id: p.id, x: p.x, y: p.y, vx: 0, vy: 0, kap: R * R * 2.4 * (Math.random() < 0.5 ? -1 : 1), w: 1, down: true });
          drop(p.x, p.y, Sm * 0.085, 1.4);
        },
        drag: function (p) {
          if (Math.hypot(p.dx, p.dy) > 2) drop(p.x, p.y, Sm * 0.042, 0.7);
        },
        up: function (p) { var f = finger(p.id); if (f) f.down = false; }
      };
    }
  });
})();
