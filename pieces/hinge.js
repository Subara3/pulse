/* HINGE — 角でつながった板の幕。開きぐあいは JS の格子の波、絵は シェーダー（板・厚み・下の段・そのまた下の灯り） */
PULSE.piece('hinge', {
  pal: ['#020807', '#06211d', '#0b6a55', '#7fdcb4', '#ff5a1f', '#ffc56b', '#e9fff2', '#ff2f6a'],
  look: { bloom: 0.8, thr: 0.8, grain: 0.03, vig: 0.38 },
  music: { mood: 'glass', touch: 'bell' },
  tex: ['ang'],
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.45 },
    { k: 'open', label: 'OPEN', v: 0.5 },
    { k: 'still', label: 'STILL', act: true }
  ],
  frag: `
uniform vec2 uGrid, uOrg; uniform float uL;
vec4 at(vec2 c) { return texelFetch(u_ang, ivec2(clamp(c, vec2(0.), uGrid - 1.)), 0); }
/* いちばん近い板。d=縁までの距離（内側が負）、q=板の上の位置、id=番号 */
float plate(vec2 g, float tw, out vec2 q, out vec2 id, out vec4 s, out float hs) {
  vec2 b = floor(g + .5); float best = 9.; q = vec2(0.); id = b; s = vec4(0.); hs = .5;
  for (int i = 0; i < 5; i++) {
    vec2 c = b + (i == 0 ? vec2(0.) : i == 1 ? vec2(1., 0.) : i == 2 ? vec2(-1., 0.) : i == 3 ? vec2(0., 1.) : vec2(0., -1.));
    vec4 t = at(c); float a = tw < 0. ? .78 - t.r * .25 : t.r;
    float h = .5 / (cos(a) + sin(a)) - (tw < 0. ? .12 : .01), r = (mod(c.x + c.y, 2.) > .5 ? a : -a) * tw;
    vec2 v = g - c; v = vec2(v.x * cos(r) + v.y * sin(r), v.y * cos(r) - v.x * sin(r));
    vec2 k = abs(v) - h + .035;
    float d = length(max(k, 0.)) + min(max(k.x, k.y), 0.) - .035;
    if (d < best) { best = d; q = v; id = c; s = t; hs = h; }
  }
  return best;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 g = (xy - uOrg) / uL, q, id; vec4 s; float hs, w = 1.2 / uL;
  /* いちばん下: ゆっくり動く灯り */
  float n = fbm2(p * 1.1 + vec2(uT * .04, -uT * .03)), m = n2(p * 1.7 - uT * .05 + 9.);
  vec3 lamp = mix(uPal[4], uPal[7], smoothstep(.4, .75, m)); lamp = mix(lamp, uPal[5], .8 * smoothstep(.5, .8, n));
  vec4 here = texture(u_ang, (g + .5) / uGrid);
  float hot = here.g;
  vec3 c = lamp * (.75 + 1.8 * n * n + 1.1 * hot) + uPal[5] * hot * .7;
  /* 下の段の板: 見る向きでずれて、逆向きに開く */
  float d2 = plate(g * 1.0 + p * .16 + vec2(.5, .42), -1., q, id, s, hs);
  c *= mix(.2, 1., smoothstep(-.02, .05, d2));
  /* 板の厚み */
  vec2 dn = vec2(p.x * .05, .085 + p.y * .035);
  float ds = plate(g - dn, 1., q, id, s, hs);
  float d = plate(g, 1., q, id, s, hs);
  c *= .55 + .45 * smoothstep(0., .2, min(d, ds));
  c = mix(c, uPal[2] * .16 + lamp * (.12 + .3 * s.g), smoothstep(w, -w, ds));
  float on = smoothstep(w * .7, -w * .7, d);
  if (on > 0.) {
    bool odd = mod(id.x + id.y, 2.) > .5;
    float a = s.r, op = a / .78, h = s.g, rnd = h21(id + 3.);
    vec3 base = odd ? mix(uPal[2], uPal[3], .32 + .12 * rnd) : mix(uPal[1], uPal[2], .3 + .3 * rnd);
    /* 縁は面取り、中は少しふくらむ。開くほど傾いて光の当たり方が変わる */
    float r = (odd ? a : -a), co = cos(r), si = sin(r);
    vec2 e = abs(q) / hs, dir = e.x > e.y ? vec2(sign(q.x), 0.) : vec2(0., sign(q.y));
    vec2 nq = q * .5 + dir * .8 * smoothstep(-.05, -.02, d);
    nq += vec2(.55, -.4) * (op - .5);
    vec3 N = normalize(vec3(nq.x * co - nq.y * si, nq.y * co + nq.x * si, 1.));
    vec3 L = normalize(vec3(-.5, -.65, .75)), V = normalize(vec3(-p * .35, 1.));
    float dif = max(dot(N, L), 0.), sp = pow(max(dot(N, normalize(L + V)), 0.), 40.);
    /* 彫った四角の筋と、角の鋲 */
    float k = max(e.x, e.y);
    float gv = smoothstep(.035, .015, abs(k - .68)) + smoothstep(.03, .012, abs(k - .56)) * .6;
    float dia = abs(e.x) + abs(e.y); gv += smoothstep(.04, .015, abs(dia - .42));
    vec3 t = base * (.18 + 1.05 * dif) * (1. - .45 * gv);
    t += (odd ? uPal[3] : uPal[5]) * gv * (.06 + .5 * sp + .15 * dif) ;
    t += uPal[6] * sp * .55;
    vec2 rv = (abs(q) - hs * .84) / .035; float rr = length(rv);
    if (rr < 1.) t = uPal[5] * (.25 + .8 * max(0., 1. - length(rv * sign(q) - vec2(-.35, -.4)))) ;
    /* 穴からもれた灯りが縁を照らす */
    float rim = exp(d * 24.);
    t += lamp * rim * (.05 + 1.1 * op * op) * (.45 + 1.1 * h) ;
    t += (uPal[5] * .35 + base * .7) * h * h * .28;
    t *= .6 + .4 * smoothstep(1.7, .2, length(p - vec2(-.3, -.3)));
    c = mix(c, t, on);
  }
  c += lamp * here.r * here.r * .03;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, L = Math.max(46, Math.min(130, Math.sqrt(W * H) / 11.5));
    var NX = Math.ceil(W / L) + 3, NY = Math.ceil(H / L) + 3, N = NX * NY;
    var ox = (W - (NX - 1) * L) / 2, oy = (H - (NY - 1) * L) / 2;
    var u = new Float32Array(N), v = new Float32Array(N), e = new Float32Array(N), px = new Float32Array(N * 4);
    var T = S.rand(0, 100), next = 2;
    function each(x, y, rad, fn) {
      var ci = (x - ox) / L, cj = (y - oy) / L;
      for (var j = Math.max(0, Math.floor(cj - rad)); j <= Math.min(NY - 1, Math.ceil(cj + rad)); j++)
        for (var i = Math.max(0, Math.floor(ci - rad)); i <= Math.min(NX - 1, Math.ceil(ci + rad)); i++) {
          var d = Math.hypot(i - ci, j - cj) / rad;
          if (d < 1) fn(j * NX + i, (Math.cos(d * Math.PI) + 1) * 0.5);
        }
    }
    function kick(x, y, pw, rad) { each(x, y, rad, function (k, w) { v[k] += pw * w; }); }
    /* 指のまわりを大きく開いた形へ引き寄せる */
    function hold(x, y, dt) {
      var a = Math.min(1, dt * 16);
      each(x, y, 2.7, function (k, w) {
        w = Math.min(1, w * 1.5);
        u[k] += (2 - u[k]) * a * w; v[k] *= 1 - a * w * 0.5; e[k] += (1 - e[k]) * a * w;
      });
    }
    function step(h) {
      for (var j = 0, k = 0; j < NY; j++) for (var i = 0; i < NX; i++, k++) {
        var c = u[k], l = (i > 0 ? u[k - 1] : c) + (i < NX - 1 ? u[k + 1] : c) + (j > 0 ? u[k - NX] : c) + (j < NY - 1 ? u[k + NX] : c) - 4 * c;
        v[k] += (15 * l - 0.35 * c - 0.6 * v[k]) * h;
      }
      for (k = 0; k < N; k++) u[k] = Math.max(-2.2, Math.min(2.2, u[k] + v[k] * h));
    }
    function amb(i, j) {
      return 0.5 * Math.sin(i * 0.42 + j * 0.2 - T * 0.55) + 0.42 * Math.sin(-i * 0.15 + j * 0.4 - T * 0.43 + 1.7)
        + 0.3 * Math.sin((i + j) * 0.27 + Math.sin(T * 0.07) * 3 - T * 0.31);
    }
    function tick(dt) {
      var sp = 0.3 + S.k.speed * 1.5, n = Math.max(1, Math.ceil(dt * sp / 0.02));
      T += dt * sp;
      for (var s = 0; s < n; s++) step(dt * sp / n);
      next -= dt * sp;
      if (next < 0) {
        next = S.rand(3, 5);
        var x = S.rand(0.08, 0.92) * W, y = S.rand(0.08, 0.92) * H;
        kick(x, y, S.rand(7, 10), 2.4); S.ping(x, y, 0.3);
      }
    }
    for (var q = 0; q < 3; q++) kick(Math.random() * W, Math.random() * H, 8, 2.4);
    for (q = 0; q < 40; q++) step(0.02);
    return {
      frame: function (dt) {
        tick(dt);
        for (var i = 0; i < S.ptr.length; i++) hold(S.ptr[i].x, S.ptr[i].y, dt);
        var fade = Math.exp(-dt * 0.8), base = 0.06 + S.k.open * 0.46;
        for (var k = 0; k < N; k++) {
          e[k] *= fade;
          var a = base + 0.36 * (amb(k % NX, (k / NX) | 0) + u[k]), o = k * 4;
          px[o] = Math.max(0.015, Math.min(0.78, a)); px[o + 1] = e[k];
        }
        S.tex('ang', NX, NY, px, { fmt: 'rgba32f', linear: true });
      },
      uniforms: function () { return { uGrid: [NX, NY], uOrg: [ox, oy], uL: L }; },
      down: function (p) { kick(p.x, p.y, 13, 2.8); hold(p.x, p.y, 0.05); },
      drag: function (p) {
        /* 速くなぞっても跡が途切れないよう、あいだを埋める */
        var n = Math.ceil(Math.hypot(p.x - p.px, p.y - p.py) / (L * 0.5));
        for (var s = 1; s <= n; s++) hold(p.px + (p.x - p.px) * s / n, p.py + (p.y - p.py) * s / n, 0.03);
      },
      set: function (k) { if (k === 'still') { u.fill(0); v.fill(0); e.fill(0); next = 5; } }
    };
  }
});
