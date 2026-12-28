/* AURORA — 湖の上のオーロラ。空に垂れた 4 枚の光の幕を、地上から見上げた向きで描く。
   幕は上から見ると曲がりくねった線で、JS が弦のように揺らし、シェーダーが視線との交わりを探して色をつける */
PULSE.piece('aurora', {
  pal: ['#02040a', '#071428', '#14384c', '#3dff8f', '#1fd8c2', '#8a4dff', '#ff4fa3', '#eaf4ff'],
  look: { bloom: 1.0, thr: 0.55, grain: 0.035, vig: 0.3 },
  music: { mood: 'night', touch: 'chime' },
  bg: 'none',
  tex: ['off', 'exc'],
  ctl: [
    { k: 'glow', label: 'GLOW', v: 0.55 },
    { k: 'wave', label: 'WAVE', v: 0.5 }
  ],
  frag: `
uniform float uHy;      // 地平線の高さ（p 座標）
uniform vec2 uExt;      // 画面の半分の大きさ（p 座標）
uniform float uFoc;     // 画角（縦長の画面では狭くして、幕を上まで届かせる）
const float XR = 9., NXF = 96.;
const vec4 ZI = vec4(1.3, 2.4, 4., 6.5), AM = vec4(.3, .5, .75, 1.1), PH = vec4(0., 2.1, 4.2, 6.3);
/* JS が動かしている弦を x で読む。4 枚の幕の値が rgba に入っている */
vec4 strings(sampler2D tx, float x) {
  float u = clamp(x / (2. * XR) + .5, 0., 1.) * (NXF - 1.), j = floor(u);
  return mix(texelFetch(tx, ivec2(int(j), 0), 0), texelFetch(tx, ivec2(min(int(j) + 1, int(NXF) - 1), 0), 0), u - j);
}
/* 上から見た 4 枚の幕の線（奥行き z）。細かい曲がりは正面だけ（横のほうは斜めに見るので粗くする） */
vec4 curve(float x) {
  float t = uT * mix(.4, 1.6, uK[1]);
  return ZI + AM * (.6 * sin(x * .45 + t * .05 + PH) + .35 * sin(x * 1.15 - t * .07 + PH * 2.)
    + .22 / (1. + x * x / 30.) * sin(x * 2.9 + t * .1 + PH * 3.) + .09 / (1. + x * x / 4.) * sin(x * 6.3 - t * .16 + PH * 5.)) + strings(u_off, x);
}
/* 幕 i の上の 1 点の光。h=高さ、x=幕に沿った位置、w=重み */
vec3 lit(int i, float h, float x, float w) {
  if (h < 0. || w <= 0.) return vec3(0.);
  float fi = float(i), t = uT;
  float u = h - 1. - .18 * n2(vec2(x * .8 + fi * 5., t * .05)) - .05 * n2(vec2(x * 4.3 - fi * 3., t * .08));
  if (u < 0.) return vec3(0.);
  float len = .3 + 1.15 * n2(vec2(x * 1.3 + fi * 9., t * .04 + 3.));
  float env = smoothstep(.2, .58, n2(vec2(x * .3 + fi * 3.3 - t * .03, t * .02 + fi)));
  float rays = mix(.35, 1., n2(vec2(x * 11. + t * .2, fi * 7.))) * mix(.6, 1., n2(vec2(x * 47. - t * .35, fi * 3.)));
  float I = exp(-u / len) * rays * (env * (.7 + .3 * sin(x * .8 - t * .3 + fi)) + strings(u_exc, x)[i] * 1.7) * smoothstep(0., .035, u);
  I *= 1. + 1.0 * exp(-u * 9.);
  float tt = u * .5;
  vec3 c = mix(uPal[3], uPal[4], smoothstep(0., .4, tt));
  c = mix(c, uPal[5], smoothstep(.25, .85, tt));
  c += uPal[6] * exp(-u * 13.) * 1.1;
  return c * I * w * smoothstep(XR * 1.5, XR * .8, abs(x));
}
/* 視線を高さごとに進め、4 枚の幕を横切るところ・かすめるところをいっぺんに探す */
vec3 aurora(vec3 rd) {
  float a = rd.x / rd.y, b = rd.z / rd.y;
  const float H0 = .9, DH = .13, TH = .13;
  vec4 f2 = b * (H0 - DH) - curve(a * (H0 - DH)), fp = b * H0 - curve(a * H0);
  vec4 h1 = vec4(-1.), w1 = vec4(0.), h2 = vec4(-1.), w2 = vec4(0.), hg = vec4(-1.), wg = vec4(0.);
  for (int k = 1; k <= 18; k++) {
    float h = H0 + DH * float(k);
    vec4 f = b * h - curve(a * h);
    vec4 cv = f - 2. * fp + f2, d1 = (f - f2) * .5;
    /* 横切り: 3 点を通る放物線で場所と傾きを詰める。斜めに長く通るほど明るい（ひだの縁が光る） */
    vec4 cr = step(fp * f, vec4(0.));
    vec4 den = f - fp;
    den = mix(den, vec4(1.), step(abs(den), vec4(1e-6)));
    vec4 t0 = clamp(-fp / den, 0., 1.);
    vec4 qd = d1 + cv * t0;
    qd = (step(0., qd) * 2. - 1.) * max(abs(qd), vec4(.02));
    vec4 t1 = clamp(t0 - (fp + d1 * t0 + .5 * cv * t0 * t0) / qd, 0., 1.);
    vec4 hs = h - DH + t1 * DH;
    vec4 wt = min(1.5 / pow(abs(d1 + cv * t1) / DH + .02, vec4(.65)), vec4(2.6));
    vec4 n2nd = cr * step(0., h1) * step(h2, vec4(-.5)), n1st = cr * step(h1, vec4(-.5));
    h2 = mix(h2, hs, n2nd); w2 = mix(w2, wt, n2nd);
    h1 = mix(h1, hs, n1st); w1 = mix(w1, wt, n1st);
    /* かすめ: 横切らずに近くを通ったところ。幕には厚みがあるので、ひだの縁はやわらかく光る */
    vec4 ex = step(0., f2 * fp) * step(0., fp * f) * (1. - cr) * step((fp - f2) * (f - fp), vec4(0.));
    vec4 cvs = (step(0., cv) * 2. - 1.) * max(abs(cv), vec4(1e-4));
    vec4 g = (1. - abs(fp - d1 * d1 / (2. * cvs)) / TH) * ex;
    vec4 up = step(wg, g) * step(1e-4, g);
    wg = mix(wg, g, up); hg = mix(hg, h - DH - DH * d1 / cvs, up);
    f2 = fp; fp = f;
  }
  vec3 col = vec3(0.);
  for (int i = 0; i < 4; i++)
    col += lit(i, h1[i], a * h1[i], w1[i]) + lit(i, h2[i], a * h2[i], w2[i]) + lit(i, hg[i], a * hg[i], wg[i] * wg[i] * 3.6);
  return col;
}
/* 空・星・オーロラ・山。q は p 座標（湖では上下を返して渡す） */
vec3 sky(vec2 q) {
  float ys = uHy - q.y;
  vec3 rd = normalize(vec3(q.x, max(ys, .001), uFoc));
  vec3 c = mix(uPal[2] * .5, uPal[1] * .55, smoothstep(0., .45, rd.y));
  c = mix(c, uPal[0], smoothstep(.3, .95, rd.y) * .7);
  for (int k = 0; k < 2; k++) {
    float sc = k == 0 ? 9. : 21.;
    vec2 sp = q * sc + float(k) * 7.3, id = floor(sp), hh = h22(id);
    float bb = pow(h21(id + 3.), 6.);
    float st = smoothstep(.0042 * sc * (.6 + bb * 1.3), 0., length(fract(sp) - .5 - (hh - .5) * .7)) * (.1 + bb * 3.5);
    c += mix(uPal[7], uPal[4], hh.x * .3) * st * (.7 + .3 * sin(uT * (1. + hh.x * 3.) + hh.y * 30.));
  }
  vec3 au = aurora(rd) * smoothstep(.03, .14, rd.y) * mix(.5, 1.5, uK[0]);
  c += au;
  c += uPal[2] * exp(-ys * 8.) * .22;
  /* 山並み: 遠い峰は霞み、近い峰は暗い */
  float r1 = 1. - abs(2. * fbm2(vec2(q.x * .8 + 3., .3)) - 1.), r2 = 1. - abs(2. * fbm2(vec2(q.x * 1.7 + 9., 1.7)) - 1.);
  float m1 = .03 + .26 * r1 * r1, m2 = .015 + .12 * r2 * r2;
  float e = PS(1.5);
  vec3 far = mix(uPal[2] * .3, uPal[1] * .42, sat(ys / m1));
  /* 峰の雪が、空の光をうっすら返す */
  far += (uPal[7] * .03 + uPal[4] * .025) * smoothstep(.6, .72, ys / m1 + .3 * (fbm2(q * vec2(9., 16.)) - .5));
  c = mix(c, far, smoothstep(e, -e, ys - m1));
  c = mix(c, uPal[0] * 1.3, smoothstep(e, -e, ys - m2));
  return c;
}
/* 手前の岸のモミの木の影 */
float pines(vec2 p) {
  float cell = .1, cx = floor(p.x / cell), m = 0.;
  for (int k = -1; k <= 1; k++) {
    float id = cx + float(k);
    float px = (id + .5 + (h11(id + 2.3) - .5) * .6) * cell;
    float side = smoothstep(.42, 1., abs(px) / uExt.x);
    float top = uExt.y - .03 - (.1 + .52 * h11(id * 1.7 + 5.)) * side;
    float yy = p.y - top;
    if (yy < 0.) continue;
    float w = yy * .17 * (.5 + .5 * fract(yy * 19.)) + .004;
    m = max(m, smoothstep(PS(1.5), -PS(1.5), abs(p.x - px) - w));
  }
  float gy = uExt.y - .035 - .05 * smoothstep(.3, 1., abs(p.x) / uExt.x) - .012 * sin(p.x * 5.);
  return max(m, smoothstep(-PS(1.5), PS(1.5), p.y - gy));
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 湖は、さざ波で横にずれた逆さの空 */
  float d = max(p.y - uHy, 0.), lake = step(uHy, p.y);
  float rip = sn2(vec2(p.x * 3., d * 60. - uT * .5)) * (.006 + .06 * d) + sn2(vec2(p.x * 9., d * 150. + uT * .7)) * .012 * d;
  vec3 c = sky(mix(p, vec2(p.x + rip, uHy - d * 1.02 - abs(rip) * .5), lake));
  if (lake > .5) {
    c *= .62 * (.82 + .18 * sn2(vec2(p.x * 5., d * 120. + uT * .6)));
    c += uPal[2] * exp(-d * 20.) * .2 + uPal[1] * .06;
  }
  c = mix(c, uPal[0] * .6, pines(p));
  float t = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 12000.) * uPtr.w;
  c += uPal[3] * t * .05;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, m = Math.min(W, H) / 2, ex = W / 2 / m, ey = H / 2 / m, hy = ey * 0.4;
    var XR = 9, NX = 96, NC = 4, FOC = 1.1 * Math.pow(Math.max(1, ey), 0.72), ZI = [1.3, 2.4, 4, 6.5], AM = [0.3, 0.5, 0.75, 1.1];
    var off = new Float32Array(NX * NC), vel = new Float32Array(NX * NC), exc = new Float32Array(NX * NC), exv = new Float32Array(NX * NC);
    var offT = new Float32Array(NX * 4), excT = new Float32Array(NX * 4), grab = {}, next = 4;
    function xi(j) { return (j / (NX - 1) * 2 - 1) * XR; }
    function nodeOf(x) { return Math.max(0, Math.min(NX - 1, (x / (2 * XR) + 0.5) * (NX - 1))); }
    /* シェーダーの curve() と同じ式（弦のずれは別に足す） */
    function zb(i, x) {
      var ph = i * 2.1, t = S.t * (0.4 + 1.2 * S.k.wave);
      return ZI[i] + AM[i] * (0.6 * Math.sin(x * 0.45 + t * 0.05 + ph) + 0.35 * Math.sin(x * 1.15 - t * 0.07 + ph * 2) + 0.22 / (1 + x * x / 30) * Math.sin(x * 2.9 + t * 0.1 + ph * 3) + 0.09 / (1 + x * x / 4) * Math.sin(x * 6.3 - t * 0.16 + ph * 5));
    }
    function offAt(i, x) { var u = nodeOf(x), j = Math.floor(u), f = u - j, k = Math.min(NX - 1, j + 1); return off[i * NX + j] * (1 - f) + off[i * NX + k] * f; }
    /* 画面の点 → 視線（a=横, b=奥。高さ 1 あたりの進み） */
    function ray(x, y) {
      var qx = (x - W / 2) / m, qy = (y - H / 2) / m;
      var ys = Math.max(0.06, Math.abs(hy - qy));    // 湖を触ったら、映っている空を触ったことにする
      return [qx / ys, FOC / ys];
    }
    function pulse(i, x, pw) {
      var c = nodeOf(x);
      for (var j = Math.max(1, Math.floor(c - 8)); j < Math.min(NX - 1, c + 9); j++) { var d = (j - c) / 3.2; exc[i * NX + j] += pw * Math.exp(-d * d); }
    }
    /* 弦をテクスチャに: 横が x、rgba が 4 枚の幕 */
    function upload() {
      for (var j = 0; j < NX; j++) for (var i = 0; i < NC; i++) { offT[j * 4 + i] = off[i * NX + j]; excT[j * 4 + i] = Math.max(0, exc[i * NX + j]); }
      S.tex('off', NX, 1, offT, { fmt: 'rgba32f', linear: false });
      S.tex('exc', NX, 1, excT, { fmt: 'rgba32f', linear: false });
    }
    upload();
    return {
      frame: function (dt) {
        var i, j, k, sub, h = dt / 2;
        /* 指でつかんだ幕は、つかんだ高さのまま指についてくる */
        for (var id in grab) {
          var g = grab[id];
          g.X = g.a * g.h; g.want = Math.max(-1.45, Math.min(1.45, g.b * g.h - zb(g.i, g.X)));
          pulse(g.i, g.X, dt * 2.2);
        }
        for (sub = 0; sub < 2; sub++) {
          for (i = 0; i < NC; i++) {
            var o = i * NX;
            for (j = 1; j < NX - 1; j++) {
              k = o + j;
              var acc = 60 * (off[k - 1] + off[k + 1] - 2 * off[k]) - 1.1 * off[k] - 2.2 * vel[k];
              for (id in grab) {
                g = grab[id];
                if (g.i !== i) continue;
                var d = (xi(j) - g.X) / 0.9, w = Math.exp(-d * d);
                if (w > 0.01) acc += (g.want - off[k]) * w * 90 - vel[k] * w * 8;
              }
              vel[k] += acc * h;
              exv[k] += (200 * (exc[k - 1] + exc[k + 1] - 2 * exc[k]) - 1.3 * exc[k] - 1.5 * exv[k]) * h;
            }
            for (j = 1; j < NX - 1; j++) { k = o + j; off[k] += vel[k] * h; exc[k] = Math.max(-0.3, Math.min(1.4, exc[k] + exv[k] * h)); }
          }
        }
        /* ときどき、どこかの幕が明るくなって左右へ走る */
        next -= dt;
        if (next < 0) {
          next = S.rand(5, 11);
          i = Math.floor(S.rand(0, NC)); var x = S.rand(-4, 4);
          pulse(i, x, 0.9);
          S.ping(W / 2 + x / 6 * W / 2, H * 0.3, 0.3);
        }
        upload();
      },
      uniforms: function () { return { uHy: hy, uExt: [ex, ey], uFoc: FOC }; },
      down: function (p) {
        var r = ray(p.x, p.y), best = -1, bd = 1e9, bh = 1.3, i, n, h, dist;
        /* 指の先にある幕をさがす。なければ、いちばん近い幕を引き寄せる */
        for (i = 0; i < NC; i++) {
          h = 1.4;
          for (n = 0; n < 4; n++) h = Math.max(0.3, Math.min(6, (zb(i, r[0] * h) + offAt(i, r[0] * h)) / r[1]));
          dist = h < 1.05 ? 1.05 - h : h > 2.3 ? h - 2.3 : 0;
          if (dist < bd) { bd = dist; best = i; bh = Math.max(1.1, Math.min(2.2, h)); }
        }
        grab[p.id] = { i: best, a: r[0], b: r[1], h: bh, X: 0, want: 0 };
        pulse(best, r[0] * bh, 0.7);
      },
      drag: function (p) { var g = grab[p.id]; if (g) { var r = ray(p.x, p.y); g.a = r[0]; g.b = r[1]; } },
      up: function (p) { delete grab[p.id]; }
    };
  }
});
