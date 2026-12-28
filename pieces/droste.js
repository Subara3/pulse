/* DROSTE — 廊下の奥に同じ廊下があり、それが渦を巻いて中心へ続く。
   廊下の絵は シェーダー で描き、対数にしてひねることで入れ子を 1 本の渦につなぐ。手前に光の粒 */
PULSE.piece('droste', {
  pal: ['#0a0403', '#2c140c', '#c7361d', '#f1e3c6', '#176a70', '#ffcf86', '#fff4de'],
  look: { bloom: 0.8, thr: 0.8, grain: 0.035, vig: 0.36 },
  music: { mood: 'warm', touch: 'keys' },
  bg: 'flat',
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'twist', opts: ['SPIRAL', 'NEST'] }
  ],
  frag: `
uniform vec4 uC;      // 渦の中心 x, y（p 座標）, 拡大の位相, ひねり 1/0
uniform vec4 uLens;   // 指 x, y（p 座標）, 強さ
const float SC = 4.;  // 奥の廊下は手前の 1/4
float box(vec2 a, vec2 lo, vec2 hi, vec2 w) { vec2 e = min(a - lo, hi - a) / w; return sat(min(e.x, e.y)); }
/* 廊下を正面から見た絵。外枠（半辺 1）から内枠（半辺 1/SC）までが 1 部屋 */
vec3 room(vec2 q, float aa) {
  float LS = log(SC);
  vec2 A = abs(q);
  float m = max(A.x, A.y);
  float d = -log(m) / LS;                       // 0（手前の枠）→ 1（奥の枠）
  vec2 w = vec2(aa / LS, aa * 1.6) + 1e-4;      // 1 画素の幅（奥行き, 横）
  float lit = pow(.5 + .5 * cos(TAU * (d - .5)), 1.5);   // 天井の灯りの真下ほど明るい
  bool horiz = A.y >= A.x;
  float t = horiz ? q.x / A.y : q.y / A.x;
  vec3 c;
  if (horiz && q.y > 0.) {
    /* 床: 市松のタイル */
    vec2 g = vec2(t * 3., d * 5.), f = .5 - abs(fract(g) - .5);
    float chk = mod(floor(g.x) + floor(g.y), 2.);
    float inn = sat(f.x / (w.y * 3.)) * sat(f.y / (w.x * 5.));
    c = mix(mix(uPal[4], uPal[3], .5) * .7, mix(uPal[4] * .8, uPal[3], chk), inn);
    c *= .14 + .68 * lit;
    c += uPal[5] * .22 * lit * exp(-t * t * 6.);
  } else if (horiz) {
    /* 天井: 格子の梁と丸い灯り */
    vec2 f = .5 - abs(fract(vec2(t * 2., d * 5.)) - .5);
    c = uPal[1] * (.5 + 1.3 * lit) * (.55 + .45 * sat(min(f.x / .1, f.y / .12)));
    vec2 e = vec2(t, (d - .5) * 3.4);
    float l2 = dot(e, e);
    c += uPal[5] * 1.1 * exp(-l2 * 5.);
    c = mix(c, uPal[6] * 3.4, sat((.19 - sqrt(l2)) / (w.y * 2.)));
  } else {
    /* 壁: 朱の壁紙、腰板、額と扉、壁の灯り */
    float stripe = smoothstep(.3, .5, abs(fract(d * 14.) - .5)) * sat(1. - w.x * 40.);
    c = uPal[2] * (.14 + .95 * lit * (.82 - .3 * t)) * (1. - .22 * stripe);
    c = mix(c, uPal[3] * (.2 + .6 * lit), sat((-.87 - t) / w.y));
    vec2 dt = vec2(d, t);
    if (q.x > 0.) {
      float o = box(dt, vec2(.3, -.66), vec2(.72, .14), w), i = box(dt, vec2(.335, -.57), vec2(.685, .05), w);
      vec3 pic = mix(uPal[4] * .5, uPal[4] * 1.5, sat(.5 - t * 1.2)) + uPal[6] * 1.6 * smoothstep(.1, .07, length(vec2((d - .56) * 2.2, t + .36)));
      c = mix(c, mix(uPal[5] * (.3 + .7 * lit), pic * (.4 + .6 * lit), i), o);
    } else {
      float o = box(dt, vec2(.34, -.46), vec2(.66, 1.5), w), i = box(dt, vec2(.365, -.38), vec2(.635, 1.5), w);
      float pn = box(dt, vec2(.4, -.28), vec2(.6, .1), w) * (1. - box(dt, vec2(.42, -.2), vec2(.58, .02), w));
      vec3 door = uPal[4] * (.35 + .9 * lit) * (1. + .5 * pn) + uPal[5] * 2. * smoothstep(.05, .03, length(vec2((d - .6) * 2.5, t - .3)));
      c = mix(c, mix(uPal[3] * (.25 + .7 * lit), door, i), o);
    }
    /* 腰板と、その上の桟 */
    float wn = sat((t - .44) / w.y);
    if (q.x > 0. || abs(d - .5) > .16) {
      c = mix(c, uPal[1] * (.5 + 1.6 * lit) * (.7 + .3 * smoothstep(.0, .06, abs(fract(d * 7.) - .5))), wn);
      c = mix(c, uPal[3] * (.2 + .65 * lit), sat((.03 - abs(t - .44)) / w.y));
    }
    vec2 e = vec2((d - .17) * 3.2, t + .34);
    float l2 = dot(e, e);
    c += uPal[5] * .9 * exp(-l2 * 9.);
    c = mix(c, uPal[6] * 3., sat((.085 - sqrt(l2)) / (w.y * 2.)));
  }
  /* 壁と床・天井の境は暗く */
  c *= .5 + .5 * smoothstep(0., .14, abs(A.x - A.y) / m);
  /* 手前の枠（額縁）。すぐ奥に影を落とす */
  c *= 1. - .55 * smoothstep(.24, .1, d);
  float bev = .5 - abs(d / .1 - .5);
  vec3 fr = uPal[1] * (1.1 + 2.4 * bev) + uPal[2] * .12;
  fr = mix(fr, uPal[5] * .85, sat((.012 - abs(d - .03)) / w.x));
  fr = mix(fr, uPal[3] * .8, sat((d - .082) / w.x));
  fr *= .75 + .25 * smoothstep(0., .05, abs(A.x - A.y) / m);
  return mix(c, fr, sat((.1 - d) / w.x));
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 指の下は丸くふくらませる */
  vec2 l = p - uLens.xy;
  float lw = exp(-dot(l, l) / .07) * uLens.z;
  vec2 z = p - l * lw * .45 - uC.xy;
  float r = length(z), LS = log(SC);
  /* 対数にして、1 周すると 1 段奥へ進むようにひねる */
  vec2 w = vec2(log(max(r, 1e-6)), atan(z.y, z.x));
  float b = -LS / TAU * uC.w;
  vec2 ws = vec2(w.x - b * w.y + uC.z, b * w.x + w.y);
  vec2 zs = exp(mod(ws.x, LS)) * vec2(cos(ws.y), sin(ws.y));
  if (max(abs(zs.x), abs(zs.y)) < 1.) zs *= SC;
  float aa = sqrt(1. + b * b) * PS(1.) / max(r, 1e-5);
  vec3 c = room(zs / SC, aa);
  /* 渦の中心は細かくなりすぎるので、灯りの色に溶かす */
  float rp = r * min(uRes.x, uRes.y) * .5;
  c = mix(uPal[6] * 1.5, c, smoothstep(4., 30., rp));
  c += uPal[5] * .3 * exp(-rp / 55.);
  c *= 1. + lw * .7;
  c += uPal[5] * lw * .05;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, mn = Math.min(W, H), g = S.g, LS = Math.log(4);
    var phase = S.rand(0, LS), spinV = 0, t = S.rand(0, 100);
    var cx = 0, cy = 0, hold = null;
    var lens = { x: 0, y: 0, s: 0 };
    var uC = new Float32Array(4), uL = new Float32Array(4);
    /* 光の粒: 廊下の中の決まった場所にいて、渦に沿って流れていく */
    var ND = 46, DU = new Float32Array(ND), DA = new Float32Array(ND), DS = new Float32Array(ND);
    for (var i = 0; i < ND; i++) { DU[i] = S.rand(0, LS); DA[i] = S.rand(0, 6.283); DS[i] = S.rand(0.4, 1); }
    function toP(x, y) { return [(x - W / 2) * 2 / mn, (y - H / 2) * 2 / mn]; }

    return {
      frame: function (dt) {
        t += dt;
        var tw = S.k.twist ? 0 : 1, b = -LS / 6.283185307 * tw;
        spinV *= Math.pow(0.2, dt);
        phase += (0.05 + S.k.speed * 0.28 + spinV) * dt;
        phase = ((phase % LS) + LS) % LS;
        /* 渦の中心はゆっくり漂い、押している間は指のほうへ寄る */
        var ar = W / H, gx = 0.16 * Math.max(1, ar) * Math.sin(t * 0.13), gy = 0.14 * Math.max(1, 1 / ar) * Math.sin(t * 0.097 + 1.3);
        if (hold) { var q = toP(hold.x, hold.y); gx += (q[0] - gx) * 0.62; gy += (q[1] - gy) * 0.62; lens.x = q[0]; lens.y = q[1]; }
        var k = Math.min(1, dt * (hold ? 2.6 : 0.7));
        cx += (gx - cx) * k; cy += (gy - cy) * k;
        lens.s += ((hold ? 1 : 0) - lens.s) * Math.min(1, dt * (hold ? 12 : 1.6));

        var bb = 1 + b * b, sx = W / 2 + cx * mn / 2, sy = H / 2 + cy * mn / 2;
        for (var i = 0; i < ND; i++) {
          for (var n = -2; n <= 2; n++) {
            /* シェーダーのひねりを逆にたどって、画面の位置を出す */
            var X = DU[i] + n * LS - phase, Y = DA[i];
            var wx = (X + b * Y) / bb, wy = (Y - b * X) / bb, r = Math.exp(wx);
            if (r < 0.03 || r > 2.6) continue;
            var px = sx + r * Math.cos(wy) * mn / 2, py = sy + r * Math.sin(wy) * mn / 2;
            if (px < -20 || py < -20 || px > W + 20 || py > H + 20) continue;
            var tk = 0.55 + 0.45 * Math.sin(t * (0.9 + DS[i]) + i * 1.7);
            g.dot(px, py, (1.2 + 7 * r) * DS[i], S.pal[i % 3 ? 5 : 6], 0.4 * tk * Math.min(1, r * 6) * DS[i]);
          }
        }
        if (lens.s > 0.02) g.dot(W / 2 + lens.x * mn / 2, H / 2 + lens.y * mn / 2, mn * 0.11, S.pal[5], 0.05 * lens.s);
      },
      uniforms: function () {
        uC[0] = cx; uC[1] = cy; uC[2] = phase; uC[3] = S.k.twist ? 0 : 1;
        uL[0] = lens.x; uL[1] = lens.y; uL[2] = lens.s;
        return { uC: uC, uLens: uL };
      },
      down: function (p) { if (!hold) hold = { id: p.id, x: p.x, y: p.y }; },
      drag: function (p) {
        if (!hold || hold.id !== p.id) return;
        hold.x = p.x; hold.y = p.y;
        /* 中心のまわりをなぞった向きへ、渦が引きずられる */
        var rx = p.x - (W / 2 + cx * mn / 2), ry = p.y - (H / 2 + cy * mn / 2), r2 = rx * rx + ry * ry;
        if (r2 > 400) spinV += ((rx * p.dy - ry * p.dx) / r2 * 0.5 - (rx * p.dx + ry * p.dy) / r2) * 1.4;
        spinV = Math.max(-1.6, Math.min(1.6, spinV));
      },
      up: function (p) { if (hold && hold.id === p.id) hold = null; }
    };
  }
});
