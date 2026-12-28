/* MOONPATH — 夜の海に月がのぼり、水平線から手前まで光の道ができる。
   海は 1 画素ずつ「そこの波の傾きが、月を目へはね返す向きか」を調べて光らせる。遠くの解像できない波は、帯のぼけに回す */
PULSE.piece('moonpath', {
  pal: ['#04040e', '#12143a', '#4a3a86', '#ffc866', '#fff3cf', '#b9c4ff'],
  look: { bloom: 0.95, thr: 0.7, grain: 0.035, vig: 0.36 },
  music: { mood: 'night', touch: 'drop' },
  bg: 'none',
  ctl: [
    { k: 'wind', label: 'WIND', v: 0.5 },
    { k: 'drift', label: 'DRIFT', v: 0.4 },
    { k: 'cloud', label: 'CLOUD', v: 0.5 }
  ],
  frag: `
uniform vec4 uMoon;       // 月: x, y（CSS px）, 半径
uniform vec3 uCam;        // 水平線の y, 焦点距離, 中心の x
uniform vec4 uGust[10];   // 指の輪: x, y（CSS px）, 経過秒, 強さ
const int NW = 10;

vec3 sky(vec2 xy, float Y0) {
  float hgt = (Y0 - xy.y) / Y0;                 // 0=水平線 1=画面の上
  vec2 md = xy - uMoon.xy; float mr = uMoon.z, dm = length(md);
  vec3 c = mix(uPal[1] * 1.25 + uPal[2] * .3, uPal[0], sat(pow(max(hgt, 0.), .55)));
  c += uPal[2] * .5 * exp(-dm / (mr * 7.)) + uPal[3] * .3 * exp(-dm / (mr * 2.2));
  /* 星。月のそばと水平線の近くでは見えない */
  vec2 cell = floor(xy / 24.); float h = h21(cell);
  if (h > .5) {
    vec2 sp = (cell + .15 + .7 * h22(cell + 3.)) * 24.;
    float tw = .7 + .3 * sin(uT * (.7 + 2. * h) + h * 90.);
    c += mix(uPal[5], uPal[4], h21(cell + 9.)) * smoothstep(1.5, 0., length(xy - sp)) * (h - .5) * 4. * tw
         * (1. - exp(-dm / (mr * 6.))) * smoothstep(.02, .3, hgt);
  }
  /* 月。うっすら模様があり、縁が少し暗い */
  float q = dm / mr, disc = smoothstep(1., 1. - 1.5 / mr, q);
  vec3 mc = mix(uPal[4], uPal[3], .3) * (1.3 - .5 * smoothstep(.4, .62, fbm2(md / mr * 1.5 + 3.))) * (1. - .3 * q * q);
  c = mix(c, mc, disc);
  /* 薄い雲。横に長く、月のそばでは縁が金色になる */
  vec2 cq = vec2(xy.x / Y0 * 1.1 + uT * .014, xy.y / Y0 * 5.5);
  float cl = smoothstep(.62 - uK[2] * .22, .95 - uK[2] * .18, fbm2(cq) + .25 * fbm2(cq * 3.1 + 5.)) * smoothstep(.0, .12, hgt) * smoothstep(1.05, .35, hgt);
  vec3 cc = uPal[1] * 1.5 + uPal[2] * .35 + (uPal[3] * .9 + uPal[4] * .3) * exp(-dm / (mr * 4.5));
  return mix(c, cc, cl * .62);
}

vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float Y0 = uCam.x, F = uCam.y, CX = uCam.z, dy = xy.y - Y0;
  /* 水平線の島影 */
  float hill = Y0 * .075 * max(0., n2(vec2(xy.x / Y0 * 1.3 + 4., 1.)) * 1.7 + .25 * n2(vec2(xy.x / Y0 * 7., 3.)) - 1.02);
  if (dy < 0.) {
    if (-dy < hill) return vec4(uPal[0] * .7 + uPal[1] * .12, 1.);
    return vec4(sky(xy, Y0), 1.);
  }
  /* 海の上の場所（視点の高さ 1） */
  float Z = F / max(dy, .5), X = (xy.x - CX) / F * Z;
  float amp = .45 + uK[0] * 1.1, t = uT * .7;
  vec2 foot = vec2(Z / F, Z * Z / F), sl = vec2(0.);
  float vr = 0.;
  for (int w = 0; w < NW; w++) {
    float fw = float(w), k = TAU / (1.8 * pow(.72, fw));
    float dir = (h11(fw * 7.31 + 1.) * 2. - 1.) * 1.25;
    vec2 kv = k * vec2(sin(dir), cos(dir));
    float a = (.026 + .012 * h11(fw * 3.7 + 5.)) * amp;
    float at = sat((.7 - length(kv * foot) / PI) / .4);
    vr += (1. - at * at) * a * a * .5;
    if (at > 0.) sl -= a * at * kv / k * sin(dot(kv, vec2(X, Z)) - sqrt(1.2 * k) * t + h11(fw * 1.3 + 9.) * TAU);
  }
  /* 指の輪: 奥ほど小さく平たい輪になって広がり、そこの水面を波立たせる */
  float gv = 0., tch = 0., crest = 0.;
  for (int i = 0; i < 10; i++) {
    vec4 g = uGust[i];
    if (g.w <= 0.) continue;
    float gn = sat((g.y - Y0) / (uRes.y - Y0)), gs = .5 + .95 * gn;
    vec2 dv = (xy - g.xy) / vec2(gs, gs * mix(.24, .5, gn));
    float r = length(dv), R = 12. + g.z * 78.;
    float e = exp(-pow((r - R) / (22. + g.z * 15.), 2.)) * g.w * exp(-g.z * .5) * smoothstep(0., .1, g.z);
    float wv = sin((r - R) * .26);
    sl += dv / max(r, 1.) * wv * e * .15;
    gv += .02 * e * e; tch = max(tch, e); crest += e * pow(.5 + .5 * wv, 3.);
  }
  /* 月を目へはね返すのに要る傾きとの差 */
  vec2 need = .5 * vec2(atan((xy.x - CX) / F) - atan((uMoon.x - CX) / F), atan(dy / F) - atan((Y0 - uMoon.y) / F));
  vec2 er = sl - need;
  float d2 = dot(er, er), s0 = .022 * .022, v2 = s0 + vr + gv;
  float I = exp(-d2 / (2. * v2)) * pow(s0 / v2, .3), halo = exp(-d2 / (2. * (.008 + v2)));
  /* きらめき: 手前ほど大きい横長の粒 */
  vec2 gq = vec2(xy.x / (3. + dy * .02), pow(dy, .72) * 1.9);
  float sp = n2(gq + vec2(t * .9, -t * 1.6)) * n2(gq * 1.9 + vec2(-t * 1.3, t * 1.1) + 7.);
  sp = pow(sp * 2.1, 3.);
  float near = sat(dy / (uRes.y - Y0)), fres = exp(-near * 3.2);
  vec3 c = mix(uPal[0], uPal[1], .18 + .82 * fres) + uPal[2] * .16 * fres;
  c += (uPal[1] + uPal[2] * .5) * sat(.5 + sl.y * 5.5) * (.16 + .3 * near);
  /* 道の芯は金色、外れたところの粒は青白い */
  c += mix(uPal[3] * 1.15, uPal[4], sat(I * sp * .45 - .25)) * I * (.42 + 1.7 * sp);
  c += mix(uPal[5], uPal[3], sat(I * 4.)) * halo * (.03 + .2 * sp);
  c += uPal[5] * (crest * (.4 + .7 * sp) + tch * .05);
  /* 指の下: 押しているあいだ、まわりの波が月を拾ってきらめく */
  vec2 fd = (xy - uPtr.xy) / vec2(1., .45);
  c += mix(uPal[5], uPal[3], .4) * exp(-dot(fd, fd) / 9000.) * uPtr.w * (.05 + 1.1 * sp);
  /* 水平線のもや と 島の映りこみ */
  c = mix(c, uPal[1] * 1.3 + uPal[2] * .35, exp(-dy / 5.) * .55);
  c *= 1. - .5 * smoothstep(hill * .7 + 1., 0., dy) * step(.5, hill);
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, port = H > W;
    var Y0 = Math.round(H * (port ? 0.4 : 0.42)), F = Math.max(W * 0.9, H * 0.8), CX = W / 2;
    var MR = Math.min(W, H) * (port ? 0.075 : 0.062);
    var gust = new Float32Array(40), gi = 0, acc = 0.6, time = S.rand(0, 40);
    var aMax = Math.atan(Math.max(30, Y0 - MR * 1.6) / F), aMin = Math.atan(Math.max(MR * 1.5, Y0 * 0.3) / F);
    var pMax = Math.atan(W * 0.27 / F);
    var moon = { phi: 0, alpha: 0 }, user = null, last = {};
    function auto() {
      return { phi: pMax * Math.sin(time * 0.09), alpha: aMin + (aMax - aMin) * (0.5 + 0.5 * Math.sin(time * 0.067 + 1.3)) };
    }
    var m0 = auto(); moon.phi = m0.phi; moon.alpha = m0.alpha;

    function ring(x, y, pw) {
      var dy = y - Y0;
      if (dy < 4) return false;
      gust.set([x, y, 0, pw], gi * 4);
      gi = (gi + 1) % 10;
      return true;
    }
    function setMoon(p) {
      user = { phi: Math.atan((p.x - CX) / F), alpha: Math.max(aMin * 0.6, Math.min(aMax * 1.15, Math.atan((Y0 - p.y) / F))), hold: 7, id: p.id };
    }
    for (var i = 0; i < 3; i++) { ring(S.rand(0, W), Y0 + (H - Y0) * S.rand(0.25, 0.9), 0.5); gust[i * 4 + 2] = S.rand(0.5, 2.5); }

    return {
      frame: function (dt) {
        time += dt * (0.3 + S.k.drift * 1.8);
        var tg = auto(), k = Math.min(1, dt * 1.2);
        if (user) {
          tg = user; k = Math.min(1, dt * 4);
          if (!S.ptr.length) { user.hold -= dt; if (user.hold <= 0) user = null; }
        }
        moon.phi += (tg.phi - moon.phi) * k; moon.alpha += (tg.alpha - moon.alpha) * k;
        /* ときどき風が当たって、どこかに輪が立つ */
        acc += dt * (0.12 + S.k.wind * 0.5);
        if (acc > 1) { acc = 0; ring(S.rand(0, W), Y0 + (H - Y0) * S.rand(0.12, 0.95), 0.35 + S.k.wind * 0.3); }
        for (var i = 0; i < 10; i++) {
          if (gust[i * 4 + 3] <= 0) continue;
          gust[i * 4 + 2] += dt;
          if (gust[i * 4 + 2] > 9) gust[i * 4 + 3] = 0;
        }
      },
      uniforms: function () {
        return { uMoon: [CX + Math.tan(moon.phi) * F, Y0 - Math.tan(moon.alpha) * F, MR, 0], uCam: [Y0, F, CX], uGust: gust };
      },
      down: function (p) {
        last[p.id] = { x: p.x, y: p.y };
        if (!ring(p.x, p.y, 1)) setMoon(p);
      },
      drag: function (p) {
        if (user && user.id === p.id) { if (p.y < Y0 + 20) setMoon(p); return; }
        var l = last[p.id]; if (!l) return;
        if (Math.hypot(p.x - l.x, p.y - l.y) > 34) { ring(p.x, p.y, 0.7); l.x = p.x; l.y = p.y; }
      },
      up: function (p) { delete last[p.id]; }
    };
  }
});
