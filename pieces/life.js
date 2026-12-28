/* LIFE — ライフゲーム。マス目は JS で進め、テクスチャにして シェーダー で光る粒として描く */
PULSE.piece('life', {
  pal: ['#05060c', '#0d1626', '#1f6f8f', '#59e0c2', '#fff0b8', '#ff7a59'],
  look: { bloom: 1.0, thr: 0.6, grain: 0.04 },
  music: { mood: 'glass', touch: 'mallet' },
  tex: ['cells'],
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.45 },
    { k: 'clear', label: 'CLEAR', act: true }
  ],
  frag: `
uniform vec2 uGrid;     // マスの数
uniform float uMix;     // 前の世代 → 今の世代（0..1）
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 gp = uv * uGrid, id = floor(gp), f = fract(gp) - .5;
  vec4 s = texture(u_cells, (id + .5) / uGrid);   // r=今 g=年齢 b=余熱 a=前
  float live = mix(s.a, s.r, smoothstep(0., 1., uMix));
  float d = length(f);
  float body = smoothstep(.44, .3, d) * live;
  /* 生まれたては朱、すぐ金色になり、長く生きたものは青緑に落ち着く */
  vec3 young = mix(uPal[5], uPal[4], sat(s.g * 30.)), old = mix(uPal[3], uPal[2], sat(s.g * 2. - .15));
  vec3 col = mix(young, old, sat(s.g * 16. - .5));
  vec3 c = col * body * (.85 + .9 * (1. - sat(s.g * 12.)));
  /* 消えたあとの余熱と、うっすら見える格子 */
  c += uPal[2] * s.b * smoothstep(.5, .1, d) * .5;
  c += uPal[1] * smoothstep(.07, .0, d) * .9;
  return vec4(c, 0.);
}`,
  make: function (S) {
    var cell = Math.max(9, Math.round(Math.min(S.W, S.H) / 64));
    var NX = Math.ceil(S.W / cell), NY = Math.ceil(S.H / cell), N = NX * NY;
    var a = new Uint8Array(N), b = new Uint8Array(N), age = new Float32Array(N), heat = new Float32Array(N);
    var px = new Uint8Array(N * 4), acc = 0, mix = 1, quiet = 0, lastPop = 0;
    function seed(cx, cy, r, den) {
      for (var j = -r; j <= r; j++) for (var i = -r; i <= r; i++) {
        if (i * i + j * j > r * r || Math.random() > den) continue;
        var x = ((cx + i) % NX + NX) % NX, y = ((cy + j) % NY + NY) % NY;
        a[y * NX + x] = 1;
      }
    }
    for (var k = 0; k < 14; k++) seed(Math.floor(S.rand(0, NX)), Math.floor(S.rand(0, NY)), 6, 0.42);
    function step() {
      var pop = 0;
      for (var y = 0; y < NY; y++) {
        var ym = (y + NY - 1) % NY * NX, y0 = y * NX, yp = (y + 1) % NY * NX;
        for (var x = 0; x < NX; x++) {
          var xm = (x + NX - 1) % NX, xp = (x + 1) % NX;
          var n = a[ym + xm] + a[ym + x] + a[ym + xp] + a[y0 + xm] + a[y0 + xp] + a[yp + xm] + a[yp + x] + a[yp + xp];
          var i = y0 + x, live = a[i] ? (n === 2 || n === 3) : n === 3;
          b[i] = live ? 1 : 0;
          if (live) { age[i] = a[i] ? age[i] + 1 : 0; pop++; } else if (a[i]) heat[i] = 1;
        }
      }
      var t = a; a = b; b = t;
      /* 動きが止まってきたら、どこかに新しい種をまく */
      quiet = Math.abs(pop - lastPop) < 3 ? quiet + 1 : 0; lastPop = pop;
      if (quiet > 14 || pop < N * 0.02) { seed(Math.floor(S.rand(0, NX)), Math.floor(S.rand(0, NY)), 7, 0.45); quiet = 0; S.ping(S.W / 2, S.H / 2, 0.3); }
    }
    function upload() {
      for (var i = 0; i < N; i++) {
        var o = i * 4;
        px[o] = a[i] * 255; px[o + 1] = Math.min(255, age[i] * 4); px[o + 2] = heat[i] * 255; px[o + 3] = b[i] * 255;
      }
      S.tex('cells', NX, NY, px, { fmt: 'rgba8', linear: false });
    }
    function paint(p, r) { seed(Math.floor(p.x / cell), Math.floor(p.y / cell), r, 0.55); }
    upload();
    return {
      frame: function (dt) {
        var per = 0.42 - S.k.speed * 0.36;
        acc += dt; mix = Math.min(1, acc / (per * 0.7));
        for (var i = 0; i < N; i++) if (heat[i] > 0) heat[i] = Math.max(0, heat[i] - dt * 0.7);
        if (acc >= per) { acc = 0; step(); mix = 0; }
        upload();
      },
      uniforms: function () { return { uGrid: [NX, NY], uMix: mix }; },
      down: function (p) { paint(p, 4); },
      drag: function (p) { paint(p, 2); },
      set: function (k) { if (k === 'clear') { a.fill(0); b.fill(0); heat.fill(0); } }
    };
  }
});
