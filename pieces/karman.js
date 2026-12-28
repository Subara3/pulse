/* KÁRMÁN — 柱のうしろにできる渦の列。水の速さ・圧力・染料を GPU の上で解く。
   柱の両肩から 2 色の蛍光の染料が出て、右回りと左回りの渦に巻き取られていく */
(function () {
  var HEAD = `
uniform float uInit;
uniform vec4 uCyl;    // 柱: x, y, 半径, 流れの速さ（px/秒）
uniform vec4 uMov;    // 柱の動く速さ x, y / 流れの向き x, y
#define DT clamp(uDT, .004, .034)   // 画面の更新が速くても遅くても、流れの速さは同じ
`;
  PULSE.piece('karman', {
    pal: ['#020706', '#06211d', '#86b8ae', '#63ff7c', '#ff3b88', '#f4fff4'],
    look: { bloom: 0.9, thr: 0.62, grain: 0.035, vig: 0.36 },
    music: { mood: 'drift', touch: 'soft' },
    ctl: [
      { k: 'speed', label: 'SPEED', v: 0.5 },
      { k: 'size', label: 'SIZE', v: 0.45 }
    ],
    sims: [{
      /* 圧力: 速度の湧き出しを打ち消すように、まわりとならす（1 フレームに何度もくり返す） */
      name: 'p', scale: 0.3, max: 400, steps: 26,
      frag: HEAD + `
vec4 pix(vec2 xy, vec2 uv, vec2 q) {
  if (uInit > .5) return vec4(0.);
  vec2 e = uPx;
  float pl = texture(uSelf, uv - vec2(e.x, 0.)).r, pr = texture(uSelf, uv + vec2(e.x, 0.)).r;
  float pu = texture(uSelf, uv - vec2(0., e.y)).r, pd = texture(uSelf, uv + vec2(0., e.y)).r;
  float dv = .5 * (texture(u_v, uv + vec2(e.x, 0.)).x - texture(u_v, uv - vec2(e.x, 0.)).x
                 + texture(u_v, uv + vec2(0., e.y)).y - texture(u_v, uv - vec2(0., e.y)).y);
  float pn = (pl + pr + pu + pd - dv) * .25;
  /* 出口では圧力を 0 に */
  pn *= smoothstep(1., 1. - 2.5 * max(e.x, e.y), dot(uv, uMov.zw));
  return vec4(pn, 0., 0., 1.);
}`
    }, {
      /* 速度: xy=速さ（px/秒）, z=渦の強さ */
      name: 'v', scale: 0.3, max: 400,
      frag: HEAD + `
vec2 proj(vec2 c) {   // 圧力の傾きを引いた速度
  vec2 e = 1. / vec2(textureSize(u_p, 0));
  return texture(uSelf, c).xy - .5 * vec2(texture(u_p, c + vec2(e.x, 0.)).r - texture(u_p, c - vec2(e.x, 0.)).r,
                                          texture(u_p, c + vec2(0., e.y)).r - texture(u_p, c - vec2(0., e.y)).r);
}
vec4 pix(vec2 xy, vec2 uv, vec2 q) {
  vec2 fl = uMov.zw, pf = vec2(-fl.y, fl.x);
  float U = uCyl.w, R = uCyl.z, D = 2. * R;
  vec2 dc = xy - uCyl.xy;
  float solid = smoothstep(R + 1.5, R - 1.5, length(dc));
  if (uInit > .5) {
    /* 開いたときから渦の列ができているように、渦を互い違いに並べておく */
    vec2 v = fl * U;
    float lam = 4.3 * D;
    for (int k = 0; k < 9; k++) {
      float sg = (k % 2 == 0) ? 1. : -1.;
      vec2 d = xy - (uCyl.xy + fl * (1.5 * D + float(k) * lam * .5) - pf * sg * lam * .14);
      float r2 = dot(d, d), a2 = .2 * D * D;
      v += sg * 2.1 * U * D / TAU * vec2(-d.y, d.x) / (r2 + 1.) * (1. - exp(-r2 / a2));
    }
    return vec4(v * (1. - solid), 0., 1.);
  }
  vec2 e = uPx;
  /* 流れに乗って運ばれる（1 つ前の場所の速度を持ってくる） */
  vec2 v = proj(uv - proj(uv) * DT / uRes);
  /* 渦がぼやけて消えないように、渦の中心へ巻きこむ力を足す */
  float cc = texture(uSelf, uv).z;
  float cl = texture(uSelf, uv - vec2(e.x, 0.)).z, cr = texture(uSelf, uv + vec2(e.x, 0.)).z;
  float cu = texture(uSelf, uv - vec2(0., e.y)).z, cd = texture(uSelf, uv + vec2(0., e.y)).z;
  vec2 gw = vec2(abs(cr) - abs(cl), abs(cd) - abs(cu));
  v += .035 * vec2(gw.y, -gw.x) / (length(gw) + 1e-3 * U) * cc;
  float curl = texture(uSelf, uv + vec2(e.x, 0.)).y - texture(uSelf, uv - vec2(e.x, 0.)).y
             - texture(uSelf, uv + vec2(0., e.y)).x + texture(uSelf, uv - vec2(0., e.y)).x;
  /* 柱のすぐうしろを、渦が離れる拍子でそっと左右に揺する（渦が交互に離れるきっかけ） */
  vec2 db = dc - fl * 1.5 * R;
  v += pf * .55 * U * DT * sin(uT * TAU * .2 * U / D) * exp(-dot(db, db) / (R * R));
  /* 入口と両岸は一定の流れ。柱の中は柱と同じ速さ */
  float s = dot(uv, fl), l = dot(uv, abs(pf));
  float edge = max(smoothstep(.035, 0., s), max(smoothstep(.02, 0., l), smoothstep(.98, 1., l)));
  v = mix(v, fl * U, edge);
  v = mix(v, uMov.xy, solid);
  return vec4(clamp(v, -4. * U, 4. * U), curl, 1.);
}`
    }, {
      /* 染料: r, g = 2 色の染料 / b = どの高さから流れてきたか（流れの筋を描くのに使う） */
      name: 'd', scale: 1, max: 1280,
      frag: HEAD + `
vec4 pix(vec2 xy, vec2 uv, vec2 q) {
  vec2 fl = uMov.zw, pf = vec2(-fl.y, fl.x);
  float U = uCyl.w, R = uCyl.z, D = 2. * R;
  float lat = dot(xy - .5 * uRes, pf);
  vec2 dc = xy - uCyl.xy;
  float r = length(dc);
  vec4 s;
  if (uInit > .5) {
    s = vec4(0., 0., lat, 0.);
    float lam = 4.3 * D;
    for (int k = 0; k < 9; k++) {
      float sg = (k % 2 == 0) ? 1. : -1.;
      vec2 d = xy - (uCyl.xy + fl * (1.5 * D + float(k) * lam * .5) - pf * sg * lam * .14);
      float b = exp(-dot(d, d) / (.3 * D * D)) * (1. - float(k) * .07);
      if (sg > 0.) s.r += b; else s.g += b;
    }
  } else {
    vec2 v = texture(u_v, uv).xy;
    s = texture(uSelf, uv - v * DT / uRes);
    s.rg *= .9988;
    if (dot(uv, fl) < .012) s.b = lat;
  }
  /* 柱の両肩から染料が出る */
  float ring = smoothstep(R * 1.32, R * 1.08, r) * smoothstep(R * .85, R, r) * smoothstep(.55, .1, dot(dc, fl) / R);
  float side = dot(dc, pf) / R;
  s.r = max(s.r, ring * smoothstep(.2, .7, -side));
  s.g = max(s.g, ring * smoothstep(.2, .7, side));
  s.rg *= smoothstep(R - 2., R + 1., r);
  return s;
}`
    }],
    frag: HEAD + `
uniform float uTouch;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float unit = min(uRes.x, uRes.y) / 720.;
  vec2 fl = uMov.zw;
  vec4 s = texture(u_d, uv), vv = texture(u_v, uv);
  float R = uCyl.z, U = uCyl.w;
  /* 水槽: 暗い緑。流れの速いところがわずかに明るい */
  vec3 c = mix(uPal[0], uPal[1], .25 + .5 * fbm2(p * 1.2 + uT * .01) + .25 * sat(length(vv.xy) / U - .6));
  /* 流れの筋: 同じ高さから来た水を 1 本の線にする。線の細さは画面の上で一定に保つ */
  vec2 e = 1. / vec2(textureSize(u_d, 0));
  vec2 g = vec2(texture(u_d, uv + vec2(e.x, 0.)).b - texture(u_d, uv - vec2(e.x, 0.)).b,
                texture(u_d, uv + vec2(0., e.y)).b - texture(u_d, uv - vec2(0., e.y)).b) / (2. * uRes * e);
  float gl = length(g), sp = 15. * unit;
  float f = abs(fract(s.b / sp) - .5) * sp / max(gl, .12);
  float ln = smoothstep(1.5, .35, f) * smoothstep(3.2, 1.2, gl);
  float alt = step(.5, fract(s.b / sp * .5));
  c += uPal[2] * ln * (.14 + .22 * alt) * (.6 + .6 * sat(length(vv.xy) / U));
  /* 渦: 回る向きで、うっすら色がつく */
  float w = vv.z / U;
  c += uPal[3] * sat(w * 1.4) * .1 + uPal[4] * sat(-w * 1.4) * .1;
  /* 染料は光る。濃いところほど白っぽい */
  float a = sat(s.r), b = sat(s.g);
  c += uPal[3] * (pow(a, 1.3) * 1.15 + pow(a, 4.) * .35) + uPal[4] * (pow(b, 1.3) * 1.35 + pow(b, 4.) * .45);
  c += uPal[5] * (pow(a, 8.) + pow(b, 8.)) * .2;
  /* 柱: 暗い円。上流側の縁が光り、触っているあいだは輪が明るい */
  vec2 dc = xy - uCyl.xy;
  float r = length(dc);
  float disc = smoothstep(R + 1., R - 1., r);
  vec3 post = uPal[1] * (.5 + .9 * sat(.5 - dot(dc, fl) / R * .5)) + uPal[2] * .12 * smoothstep(R * .2, R, r);
  c = mix(c, post, disc);
  float rim = exp(-abs(r - R) / (1.6 * unit));
  c += mix(uPal[2], uPal[5], uTouch) * rim * (.35 + .5 * sat(-dot(dc, fl) / R) + 1.2 * uTouch);
  c += uPal[5] * exp(-r * r / (R * R * 6.)) * uTouch * .06;
  return vec4(c, 1.);
}`,
    make: function (S) {
      var W = S.W, H = S.H, wide = W >= H;
      var fx = wide ? 1 : 0, fy = wide ? 0 : 1, Lf = wide ? W : H, m = Math.min(W, H);
      var cx = wide ? W * 0.22 : W * 0.5, cy = wide ? H * 0.5 : H * 0.2;
      var hx = cx, hy = cy, tx = cx, ty = cy, vx = 0, vy = 0, touch = 0, grab = null;
      var cyl = new Float32Array(4), mov = new Float32Array(4), R0 = -1;
      function radius() { return m * (0.05 + S.k.size * 0.05); }
      function speed() { return Lf * (0.085 + S.k.speed * 0.12); }
      return {
        frame: function (dt) {
          var t = S.t, R = radius();
          /* 触っていないあいだは、置いた場所のまわりをゆっくり漂う */
          if (grab === null) {
            tx = hx + (wide ? 0 : 1) * Math.sin(t * 0.21) * m * 0.07 + (wide ? 1 : 0) * Math.sin(t * 0.13 + 1) * m * 0.02;
            ty = hy + (wide ? 1 : 0) * Math.sin(t * 0.21) * m * 0.07 + (wide ? 0 : 1) * Math.sin(t * 0.13 + 1) * m * 0.02;
          }
          var k = Math.min(1, dt * (grab !== null ? 12 : 2)), ox = cx, oy = cy;
          cx += (tx - cx) * k; cy += (ty - cy) * k;
          if (dt > 0) { vx = (cx - ox) / dt; vy = (cy - oy) / dt; }
          var U = speed(), lim = U * 2.5, sp = Math.hypot(vx, vy);
          if (sp > lim) { vx *= lim / sp; vy *= lim / sp; }
          touch += ((grab !== null ? 1 : 0) - touch) * Math.min(1, dt * 8);
          cyl[0] = cx; cyl[1] = cy; cyl[2] = R; cyl[3] = U;
          mov[0] = vx; mov[1] = vy; mov[2] = fx; mov[3] = fy;
        },
        uniforms: function () { return { uCyl: cyl, uMov: mov, uTouch: touch }; },
        down: function (p) { if (grab === null) { grab = p.id; tx = p.x; ty = p.y; } },
        drag: function (p) { if (grab === p.id) { tx = p.x; ty = p.y; } },
        up: function (p) { if (grab === p.id) { grab = null; hx = tx; hy = ty; } }
      };
    }
  });
})();
