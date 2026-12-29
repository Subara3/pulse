/* INK — 水に落ちたインク。水面の上からしずくが落ち、当たったところから重いインクがもくもくと沈む。
   水の速さ・圧力・インクを GPU の上で解く。インクは水より重いので、濃いところほど速く沈んできのこの形に巻く */
(function () {
  var HEAD = `
uniform float uInit;
uniform vec4 uDr[8];    // 注がれているところ: x, y, 半径, 強さ
uniform vec4 uPl[6];    // 開いたときにもう沈んでいるインク: x, y, 大きさ, 0
uniform vec4 uGe;       // 水面の高さ, 長さの単位, 沈む力, 濃さの減り
#define DT clamp(uDT, .004, .034)
`;
  PULSE.piece('ink', {
    pal: ['#02070d', '#0c2f42', '#5b46ff', '#ff3f92', '#ffa95e', '#10bfae', '#c9f26a', '#dff4ff'],
    look: { bloom: 0.6, thr: 0.7, grain: 0.03, vig: 0.3 },
    music: { mood: 'deep', touch: 'drop' },
    ctl: [
      { k: 'drops', label: 'DROPS', v: 0.5 },
      { k: 'pace', label: 'PACE', v: 0.5 }
    ],
    sims: [{
      name: 'p', scale: 0.32, max: 440, steps: 22,
      frag: HEAD + `
vec4 pix(vec2 xy, vec2 uv, vec2 q) {
  if (uInit > .5) return vec4(0.);
  vec2 e = uPx;
  float s = texture(uSelf, uv - vec2(e.x, 0.)).r + texture(uSelf, uv + vec2(e.x, 0.)).r
          + texture(uSelf, uv - vec2(0., e.y)).r + texture(uSelf, uv + vec2(0., e.y)).r;
  float dv = .5 * (texture(u_v, uv + vec2(e.x, 0.)).x - texture(u_v, uv - vec2(e.x, 0.)).x
                 + texture(u_v, uv + vec2(0., e.y)).y - texture(u_v, uv - vec2(0., e.y)).y);
  return vec4((s - dv) * .25, 0., 0., 1.);
}`
    }, {
      name: 'v', scale: 0.32, max: 440,
      frag: HEAD + `
vec2 proj(vec2 c) {
  vec2 e = 1. / vec2(textureSize(u_p, 0));
  return texture(uSelf, c).xy - .5 * vec2(texture(u_p, c + vec2(e.x, 0.)).r - texture(u_p, c - vec2(e.x, 0.)).r,
                                          texture(u_p, c + vec2(0., e.y)).r - texture(u_p, c - vec2(0., e.y)).r);
}
vec4 pix(vec2 xy, vec2 uv, vec2 q) {
  if (uInit > .5) return vec4(0., 0., 0., 1.);
  vec2 e = uPx; float u = uGe.y;
  vec2 v = proj(uv - proj(uv) * DT / uRes);
  /* 小さな渦がぼやけて消えないように巻き直す */
  float cc = texture(uSelf, uv).z;
  vec2 gw = vec2(abs(texture(uSelf, uv + vec2(e.x, 0.)).z) - abs(texture(uSelf, uv - vec2(e.x, 0.)).z),
                 abs(texture(uSelf, uv + vec2(0., e.y)).z) - abs(texture(uSelf, uv - vec2(0., e.y)).z));
  v += .05 * vec2(gw.y, -gw.x) / (length(gw) + .6 * u) * cc;
  float curl = texture(uSelf, uv + vec2(e.x, 0.)).y - texture(uSelf, uv - vec2(e.x, 0.)).y
             - texture(uSelf, uv + vec2(0., e.y)).x + texture(uSelf, uv - vec2(0., e.y)).x;
  /* 濃いインクほど重い */
  float a = min(texture(u_d, uv).a, 1.6);
  v.y += uGe.z * a * DT;
  /* 水のゆっくりしたうねり */
  v += 5. * u * DT * vec2(sin(xy.y / u * .011 + uT * .21), .4 * cos(xy.x / u * .009 - uT * .17));
  for (int i = 0; i < 8; i++) {
    vec4 d = uDr[i];
    if (d.w <= 0.) continue;
    vec2 r = xy - d.xy;
    float g = exp(-dot(r, r) / (d.z * d.z));
    v += (vec2(0., 150. * u) + 26. * u * (h22(floor(xy / (9. * u)) + floor(uT * 9.)) - .5)) * g * d.w * DT * 6.;
  }
  if (uPtr.z > .5) {
    vec2 r = xy - uPtr.xy; float g = exp(-dot(r, r) / (3600. * u * u));
    v = mix(v, clamp(uPv, -520. * u, 520. * u), g * min(1., length(uPv) / (160. * u)) * .5);
  }
  v *= exp(-DT * .32);
  /* 水面より上と、両わき・底では止まる */
  v *= smoothstep(uGe.x - 2., uGe.x + 14. * u, xy.y) * smoothstep(0., .015, uv.x) * smoothstep(1., .985, uv.x);
  v.y *= smoothstep(1.02, .93, uv.y) * .8 + .2;
  return vec4(clamp(v, -900. * u, 900. * u), curl, 1.);
}`
    }, {
      /* インク: rgb = 色 × 濃さ, a = 濃さ */
      name: 'd', scale: 1, max: 1100,
      frag: HEAD + `
uniform vec4 uDc[8];
uniform vec4 uPc[6];
vec4 pix(vec2 xy, vec2 uv, vec2 q) {
  float u = uGe.y;
  if (uInit > .5) {
    vec4 s = vec4(0.);
    for (int i = 0; i < 6; i++) {
      vec4 b = uPl[i];
      if (b.z <= 0.) continue;
      vec2 w = xy + b.z * .5 * (vec2(fbm2(xy / b.z * 1.3 + float(i) * 7.), fbm2(xy / b.z * 1.3 + 31. + float(i))) - .5);
      vec2 r = (w - b.xy) / b.z;
      float cap = smoothstep(1., .25, length(r * vec2(.85, 1.25)));
      float up = sat((b.y - w.y) / (b.y - uGe.x));
      float st = exp(-pow(r.x / mix(.34, .13, up), 2.)) * step(w.y, b.y) * (1. - .75 * up);
      float a = max(cap, st) * (.35 + 1.1 * fbm2(xy / b.z * 3.2 + float(i) * 3.)) * step(uGe.x, xy.y);
      s += vec4(uPc[i].rgb * a, a);
    }
    return s;
  }
  vec4 s = texture(uSelf, uv - texture(u_v, uv).xy * DT / uRes);
  s *= exp(-DT * uGe.w);
  for (int i = 0; i < 8; i++) {
    vec4 d = uDr[i];
    if (d.w <= 0.) continue;
    vec2 r = xy - d.xy;
    float g = exp(-dot(r, r) / (d.z * d.z * .6)) * d.w * DT * 9. * (.5 + n2(xy / (5. * u) + uT * 3.));
    s += vec4(uDc[i].rgb * g, g);
  }
  if (s.a > 2.2) s *= 2.2 / s.a;
  return s * step(uGe.x - 1., xy.y);
}`
    }],
    frag: `
uniform vec4 uGe;
uniform vec4 uRp[5];    // 水面に当たったところ: x, 経った秒, 強さ
float D(vec2 uv) { return texture(u_d, uv).a; }
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float u = uGe.y, sf = uGe.x + 2.2 * u * sn2(vec2(xy.x / u * .006 + uT * .15, uT * .13));
  for (int i = 0; i < 5; i++) {
    vec4 r = uRp[i];
    if (r.z <= 0.) continue;
    float x = abs(xy.x - r.x) / u, t = r.y;
    sf -= u * r.z * 13. * exp(-t * 1.7) * cos(x * .13 - t * 9.) * exp(-pow((x - t * 95.) / (16. + t * 60.), 2.));
  }
  float dep = (xy.y - sf) / (uRes.y - uGe.x);
  /* 水の中: 上ほど明るい */
  vec3 w = mix(uPal[1] * 1.7, uPal[0] * 1.3, pow(sat(dep), .5));
  vec2 s = (xy - vec2(uRes.x * .36, -uRes.y * .5)) / uRes.y;
  float an = atan(s.x, s.y), ry = n2(vec2(an * 9. + uT * .05, uT * .06)) * n2(vec2(an * 23. - uT * .07, 4.));
  w += mix(uPal[5], uPal[7], .4) * ry * .13 * exp(-max(dep, 0.) * 2.2);
  /* インク: 上からの光で、厚いところの下側が陰になる */
  vec4 k = texture(u_d, uv);
  vec2 e = 2.5 * u / uRes;
  vec3 col = k.rgb / max(k.a, .001);
  float sh = 0.;
  for (int i = 1; i < 6; i++) sh += D(uv + vec2(-.45, -1.) * e * float(i) * 2.6);
  vec2 g = vec2(D(uv + vec2(e.x, 0.)) - D(uv - vec2(e.x, 0.)), D(uv + vec2(0., e.y)) - D(uv - vec2(0., e.y)));
  float lit = sat(.5 + 1.1 * dot(g, vec2(.4, .92))) ;
  float op = 1. - exp(-k.a * 2.6);
  vec3 ink = col * (.16 + 1.15 * lit * exp(-sh * .3) + .22 * exp(-sh * .9));
  ink += mix(col, uPal[7], .5) * .35 * pow(lit, 5.) * exp(-sh * .5);
  w = mix(w, ink, op);
  /* 水面の上は暗い空気。境目に光の線 */
  float d = xy.y - sf;
  vec3 air = uPal[0] * .8 + uPal[1] * .22 * sat(xy.y / uGe.x);
  vec3 c = mix(air, w, smoothstep(-1., 1., d));
  c += uPal[7] * (.75 * exp(-abs(d) / (1.3 * u)) + .10 * exp(-max(d, 0.) / (9. * u)) * step(0., d)) * (.5 + .5 * n2(vec2(xy.x / u * .02 - uT * .25, uT * .2)));
  return vec4(c, 1.);
}`,
    make: function (S) {
      var W = S.W, H = S.H, wide = W > H, U = wide ? H / 720 : W / 470, Y0 = H * (wide ? 0.17 : 0.2);
      var INKS = [S.mix(2, 2, 0), S.pal[3], S.pal[5], S.pal[4], S.mix(2, 3, 0.45), S.pal[6]];
      var dr = new Float32Array(32), dc = new Float32Array(32), pl = new Float32Array(24), pc = new Float32Array(24), rp = new Float32Array(20), ge = [Y0, U, 0, 0];
      var fall = [], pour = [], hits = [], next = 0.3, turn = Math.floor(S.rand(0, 6)), seq = Math.random(), hold = {}, i;
      function ink() { turn = (turn + 1 + (Math.random() < 0.4 ? 1 : 0)) % INKS.length; return INKS[turn]; }
      function spot() { seq = (seq + 0.618) % 1; return W * (0.09 + 0.82 * seq); }
      var n0 = wide ? 5 : 3;
      for (i = 0; i < n0; i++) {
        var k = ink(); pl.set([spot(), H * S.rand(0.42, 0.78), U * S.rand(60, 105), 0], i * 4); pc.set([k[0], k[1], k[2], 0], i * 4);
      }
      function drip(x) { fall.push({ x: x, y: -20 * U, v: 60 * U, r: U * S.rand(8, 12), c: ink() }); }
      return {
        frame: function (dt) {
          var pace = 0.5 + S.k.pace, o, q, t;
          ge[2] = 210 * U * pace * pace; ge[3] = 0.085 * pace;
          next -= dt;
          if (next <= 0) { next = S.rand(0.75, 1.25) * (5.2 - S.k.drops * 4) * (wide ? 1 : 1.5) / pace; if (fall.length < 6) drip(spot()); }
          for (i = fall.length - 1; i >= 0; i--) {
            o = fall[i]; o.v += 900 * U * dt; o.y += o.v * dt;
            if (o.y > Y0) {
              fall.splice(i, 1);
              pour.push({ x: o.x, y: Y0 + 20 * U, r: o.r * 1.9, t: 0, len: 0.55, w: 1, c: o.c });
              hits.push({ x: o.x, t: 0, a: 1 }); S.ping(o.x, Y0, 0.25);
            }
          }
          dr.fill(0); rp.fill(0); var n = 0;
          for (i = pour.length - 1; i >= 0; i--) {
            o = pour[i]; o.t += dt;
            if (o.t > o.len) { pour.splice(i, 1); continue; }
            if (n < 3) { dr.set([o.x, o.y + o.t * 40 * U, o.r, o.w * (1 - o.t / o.len)], n * 4); dc.set([o.c[0], o.c[1], o.c[2], 0], n * 4); n++; }
          }
          for (i = 0; i < S.ptr.length; i++) {
            q = S.ptr[i]; t = hold[q.id];
            if (!t || n > 7) continue;
            t.t += dt;
            dr.set([q.x, Math.max(q.y, Y0 + 14 * U), 21 * U, t.t < 0.35 ? 1.25 : 0.42], n * 4); dc.set([t.c[0], t.c[1], t.c[2], 0], n * 4); n++;
          }
          for (i = hits.length - 1; i >= 0; i--) {
            o = hits[i]; o.t += dt;
            if (o.t > 3 || hits.length > 5 && i === 0) { hits.splice(i, 1); continue; }
          }
          for (i = 0; i < hits.length && i < 5; i++) rp.set([hits[i].x, hits[i].t, hits[i].a, 0], i * 4);
          /* 落ちてくるしずく */
          for (i = 0; i < fall.length; i++) {
            o = fall[i];
            var s = Math.min(1.5, o.v / (600 * U)) * o.r;
            S.g.bar(o.x, o.y - s, o.x, o.y, o.r * 1.5, o.c, 0.95); S.g.disc(o.x, o.y, o.r, o.c, 1);
            S.g.dot(o.x - o.r * 0.3, o.y - o.r * 0.3, o.r * 0.55, S.pal[7], 0.9, 0.6);
          }
        },
        uniforms: function () { return { uDr: dr, uDc: dc, uPl: pl, uPc: pc, uGe: ge, uRp: rp }; },
        down: function (p) {
          hold[p.id] = { t: 0, c: ink() };
          if (p.y < Y0 + 30 * U) hits.push({ x: p.x, t: 0, a: 1.2 });
        },
        up: function (p) { delete hold[p.id]; }
      };
    }
  });
})();
