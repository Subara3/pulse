/* QUASICRYSTAL — 向きの違う縞を重ねた高さを、鋼の浮き彫りと光る粒として描く。全部 シェーダー、JS は位相と指の輪だけ */
PULSE.piece('quasicrystal', {
  pal: ['#030507', '#0a1017', '#22303f', '#7c9bb0', '#a8ff3a', '#f6ffd6', '#17804a'],
  look: { bloom: 1.0, thr: 0.66, grain: 0.035, vig: 0.38 },
  music: { mood: 'glass', touch: 'chime' },
  bg: 'flat',
  ctl: [
    { k: 'pace', label: 'PACE', v: 0.4 },
    { k: 'fold', opts: ['FIVE', 'SEVEN', 'NINE'], v: 1 }
  ],
  frag: `
uniform float uPh[9];    // 縞ごとの位相
uniform float uNw;       // 縞の組の数
uniform float uFq;       // 細かさ（rad / CSS px）
uniform float uAng;      // 全体の向き
uniform vec4 uPl[6];     // 指の輪: x, y, 半径, 強さ
/* 縞を重ねた高さ（-1..1）。g は傾き（細かさで割ってある） */
float fld(vec2 q, float f, float sh, float tw, out vec2 g) {
  float s = 0.; g = vec2(0.);
  for (int k = 0; k < 9; k++) {
    if (float(k) >= uNw) break;
    float a = TAU * float(k) / uNw + uAng;
    vec2 d = vec2(cos(a), sin(a));
    float th = f * dot(q, d) + uPh[k] * tw + sh * sin(float(k) * 2.4 + 1.);
    s += cos(th); g -= sin(th) * d;
  }
  g /= uNw;
  return s / uNw;
}
/* 段の高さ → 色。低い板は鋼、高くなると緑、頂は光る */
vec3 lvc(float h) {
  float t = sat((h + .42) / 1.16);
  vec3 c = mix(uPal[0], uPal[1], smoothstep(0., .12, t));
  c = mix(c, uPal[2], smoothstep(.1, .3, t));
  c = mix(c, uPal[3] * .6, smoothstep(.3, .5, t));
  c = mix(c, uPal[6], smoothstep(.5, .6, t));
  c = mix(c, uPal[4] * 1.15, smoothstep(.62, .78, t));
  c = mix(c, uPal[5] * 1.7, smoothstep(.82, .97, t));
  return c;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 q = xy - .5 * uRes;
  /* 指のまわりは、レンズを置いたようにふくらむ */
  float near = 0.;
  for (int i = 0; i < 5; i++) {
    if (uPtrs[i].z < .5) continue;
    vec2 r = xy - uPtrs[i].xy;
    float w = exp(-dot(r, r) / 16000.) * sat(uPtrs[i].w * 6.);
    q -= r * w * .42; near = max(near, w);
  }
  /* 輪が通ったあとは、縞の位相がずれて並びが変わる */
  float sh = 0., ring = 0.;
  for (int i = 0; i < 6; i++) {
    vec4 l = uPl[i];
    if (l.w <= 0.) continue;
    float d = length(xy - l.xy) - l.z;
    sh += l.w * smoothstep(30., -90., d) * 2.6;
    ring = max(ring, l.w * exp(-d * d / 900.));
  }
  vec2 g, g2;
  float s = fld(q, uFq, sh, 1., g);
  float s2 = fld(q + vec2(31., -17.), uFq * .38, sh * .5, .62, g2);   // 奥にある大きな模様
  s += near * .2 + ring * .16;
  /* 高さを段に切って、板を重ねた浮き彫りにする */
  float gl = length(g) * uFq + 1e-5;
  vec2 up = g / (length(g) + 1e-5);
  float st = .15, v = s / st + 40.3, fr = fract(v);
  float sq = (floor(v) - 40.3) * st;
  float dlo = fr * st / gl, dhi = (1. - fr) * st / gl;   // 自分の板の縁まで / 上の板の崖まで（px）
  vec3 c = mix(lvc(sq - st), lvc(sq), smoothstep(0., 1.2, dlo));
  vec2 L = normalize(vec2(-.55, -.83));
  float face = dot(-up, L);
  float rim = smoothstep(3.2, .4, dlo);
  c += (uPal[3] * .5 + c * .9) * rim * max(face, 0.);
  c *= 1. - .55 * rim * max(-face, 0.);
  c *= 1. - .62 * smoothstep(11., 0., dhi) * max(dot(up, L), 0.);   // 上の板が落とす影
  /* 板の面のつや */
  vec3 N = normalize(vec3(-g * 1.6, 1.));
  c *= .72 + .5 * max(dot(N, normalize(vec3(L, .8))), 0.);
  /* 奥の模様が、低い板を緑に染める */
  c += uPal[6] * smoothstep(.1, .62, s2) * .34 * smoothstep(.25, -.25, sq);
  c += (uPal[4] * .2 + uPal[3] * .1) * ring + uPal[4] * near * .1;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H;
    var ph = new Float32Array(9), pl = new Float32Array(24), pulses = [], lastAt = {};
    var base = 0, ang = 0.2, chime = 0;
    var freq = 2 * Math.PI / Math.max(50, Math.min(112, Math.min(W, H) / 6.6));
    function pulse(x, y, pw) {
      pulses.push({ x: x, y: y, r: 10, life: pw });
      if (pulses.length > 6) pulses.shift();
    }
    return {
      frame: function (dt) {
        var pace = 0.25 + S.k.pace * 1.6, i;
        base += dt * 0.42 * pace; ang += dt * 0.008 * pace;
        /* そろった位相に、縞ごとのゆっくりしたずれを足す。ずれがあるので同じ並びには戻らない */
        for (i = 0; i < 9; i++) ph[i] = base + 0.5 * Math.sin(S.t * 0.031 * pace * (1 + i * 0.37) + i * 1.9) * Math.min(1, S.t * 0.05);
        for (i = pulses.length - 1; i >= 0; i--) {
          var p = pulses[i];
          p.r += dt * 170; p.life -= dt * 0.24;
          if (p.life <= 0) pulses.splice(i, 1);
        }
        chime += dt;
        if (chime > 10) { chime = 0; S.ping(W / 2, H / 2, 0.22); }
      },
      uniforms: function () {
        pl.fill(0);
        for (var i = 0; i < pulses.length; i++) { pl[i * 4] = pulses[i].x; pl[i * 4 + 1] = pulses[i].y; pl[i * 4 + 2] = pulses[i].r; pl[i * 4 + 3] = Math.min(1, pulses[i].life); }
        return { uPh: ph, uNw: 5 + 2 * (S.k.fold | 0), uFq: freq, uAng: ang, uPl: pl };
      },
      down: function (p) { pulse(p.x, p.y, 1); lastAt[p.id] = { x: p.x, y: p.y }; },
      drag: function (p) {
        var l = lastAt[p.id];
        if (!l || Math.hypot(p.x - l.x, p.y - l.y) < 70) return;
        l.x = p.x; l.y = p.y;
        pulse(p.x, p.y, 0.55);
      },
      up: function (p) { delete lastAt[p.id]; }
    };
  }
});
