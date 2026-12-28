/* RIDGELINE — 夜明けの山並み。断面 48 本の高さを sim で作り、奥から手前へ塗り重ねて稜線を光らせる */
PULSE.piece('ridgeline', {
  pal: ['#03040c', '#121a3c', '#3d5296', '#ff8a5c', '#ffd9a0', '#f1f5ff'],
  look: { bloom: 0.85, thr: 0.66, grain: 0.035, vig: 0.3 },
  music: { mood: 'dawn', touch: 'soft' },
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'height', label: 'HEIGHT', v: 0.55 },
    { k: 'land', opts: ['PEAKS', 'HILLS'] }
  ],
  sims: [{
    name: 'h', size: [768, 48], max: 768,
    frag: `
uniform vec4 uScr;        // 流れた量の端数, 整数ぶん, 高さ, 丘の割合
uniform vec4 uBump[12];   // 指が足した山: x（地形の座標）, 奥行き（断面の番号）, 高さ, 新しさ
float terr(vec2 q, float lod) {
  /* 尖った尾根: ノイズを 0 のところで折り返す */
  float a = 0., w = .6, f = .7;
  vec2 r = q;
  for (int i = 0; i < 4; i++) {
    float n = 1. - abs(sn2(r * f));
    a += n * n * w * sat(1.7 - f * lod * .05);   // 遠い断面は細かい凹凸を省く
    f *= 2.07; w *= .42; r += 13.7;
  }
  float hill = fbm2(q * .9 + 5.) * 1.25;
  /* 山の高いところと低いところを、大きなむらで分ける */
  float big = .22 + .95 * smoothstep(-.55, .65, sn2(q * .21 + 40.));
  return mix(pow(a, 1.35) * 1.12, hill, uScr.w) * big;
}
vec2 land(float u, float k) {
  float d = k - uScr.x, sc = 12. / (d + 12.);
  float xw = (u - .5) * max(uRes.x / uRes.y, 1.) * 1.05 / sc, zi = k + uScr.y;
  float h = terr(vec2(xw, zi * .1), 1. / sc);
  float add = 0., hot = 0.;
  for (int i = 0; i < 12; i++) {
    vec4 b = uBump[i];
    if (b.z <= 0.) continue;
    float dx = (xw - b.x) / .26, dz = (zi - b.y) / 2.6, g = b.z * exp(-dx * dx - dz * dz);
    add += g; hot += g * b.w;
  }
  add = 2.2 * (1. - exp(-add / 2.2));   // 重ねても高くなりすぎない
  /* 足もとを通り過ぎる断面は低くなって、画面の下へ抜けていく */
  return vec2((h + add) * uScr.z * sc * smoothstep(-1., 2.6, d), hot);
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float k = floor(uv.y * 48.), e = 1. / 768.;
  vec2 a = land(uv.x, k);
  float sl = (land(uv.x + e, k).x - land(uv.x - e, k).x) / (2. * e);
  return vec4(a.x, sl, a.y, 1.);
}`
  }],
  frag: `
uniform vec4 uScr;
const float HOR = .36, FRONT = 1.01, AMP = .46, SUNX = .66;
vec3 sky(vec2 xy, vec2 uv, vec2 p) {
  float t = sat(uv.y / (HOR + .12));
  vec3 c = mix(uPal[0] + uPal[1] * .25, uPal[1] * .9 + uPal[2] * .12, t);
  c = mix(c, uPal[3] * .55, pow(t, 4.) * .75);
  /* 稜線のむこうの朝日 */
  vec2 sp = (xy - vec2(SUNX, HOR + .07) * uRes) / min(uRes.x, uRes.y);
  float sd = length(sp);
  c += uPal[4] * (smoothstep(.05, .042, sd) * 1.6 + exp(-sd * 9.) * .5) + uPal[3] * exp(-sd * 2.6) * .22;
  /* 横に流れる薄い雲と、上のほうに残る星 */
  float cl = fbm2(vec2(p.x * 1.1 + uT * .012, uv.y * 12.));
  c += mix(uPal[2], uPal[3], t * t) * smoothstep(.5, .82, cl) * (.06 + .34 * t * t);
  float h = h21(floor(xy / 2.5));
  c += uPal[5] * step(.9972, h) * pow(1. - t, 2.) * (.45 + .4 * sin(uT * 1.3 + h * 90.));
  return c;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float asp = uRes.x / uRes.y, px = 1. / uRes.y;
  vec3 c = sky(xy, uv, p);
  float sunx = exp(-(uv.x - SUNX) * (uv.x - SUNX) * 9.);
  vec3 haze = mix(uPal[2], uPal[3], .3) * .4;
  /* 奥の断面から順に、線の下を塗ってから線を引く。手前の山が奥の線を隠す */
  for (int i = 47; i >= 0; i--) {
    float k = float(i), d = k - uScr.x, sc = 12. / (d + 12.);
    vec4 t = texture(u_h, vec2(uv.x, (k + .5) / 48.));
    float e = uv.y - (HOR + (FRONT - HOR) * sc - t.r * AMP);
    float al = smoothstep(47., 43., d);
    float near = 1. - sat(d / 47.), far = 1. - near;
    float m = clamp(t.g * AMP / asp, -2.5, 2.5), dist = abs(e) / (px * sqrt(1. + m * m));
    float cover = smoothstep(-px, px, e) * al;
    float dn = max(e, 0.) / sc;      // 稜線からどれだけ下か（奥行きでそろえた長さ）
    /* 面: 稜線のすぐ下は暗く、谷へ下りるほど霧で明るい。朝日の側の斜面は稜線の下だけ色づく */
    vec3 dark = mix(haze * .62, uPal[0] * .9 + uPal[1] * .1, pow(near, .6));
    vec3 mist = mix(haze * 1.35, uPal[1] * .95 + uPal[2] * .3, pow(near, .75));
    vec3 fill = mix(dark, mist, 1. - exp(-dn * 7.));
    fill += uPal[3] * (.3 + .7 * smoothstep(-.4, 1.4, -m * sign(SUNX - uv.x))) * (.06 + .3 * far) * exp(-dn * 80.);
    fill += uPal[4] * t.b * .3 * exp(-dn * 8.);
    c = mix(c, fill, cover);
    /* 稜線: 奥は朝日の色で細く、手前は白く太い。線が混むところは暗くする。指が足した山は金色に光る */
    float gap = (FRONT - HOR) * uRes.y * sc * sc / 12.;
    float pw = sat(gap / 13.) * (.5 + .35 * near);
    vec3 rc = mix(uPal[5], uPal[4] * .9 + uPal[3] * .25, sat(far * .9 + sunx * .4)) * pw * (1. + sunx * far * 1.5);
    rc = mix(rc, uPal[4] * 1.9 + uPal[3] * .5, sat(t.b * 1.4));
    float w = mix(1.6, 1., far) + sat(t.b) * 1.1;
    c += rc * al * (smoothstep(w, w - 1., dist) + exp(-dist / 4.) * .16 * near * step(e, px));
  }
  return vec4(c, 1.);
}`,
  make: function (S) {
    var g = S.g, W = S.W, H = S.H, N = 48, D0 = 12, HOR = 0.36, FRONT = 1.01;
    var scroll = S.rand(0, 400), fl = 0, fr = 0, uScr = [0, 0, 1, 0], uBump = new Float32Array(48);
    var bumps = [], landMix = S.k.land ? 1 : 0;
    var FX = Math.max(W / H, 1) * 1.05;

    /* 画面の点 → 地形の座標（x と、断面の番号）。稜線は断面の足もとより上にあるので、少し下の断面を選ぶ */
    function locate(x, y, o) {
      var sc = Math.max(0.22, Math.min(1.05, (y / H + 0.08 - HOR) / (FRONT - HOR))), d = D0 / sc - D0;
      o.x = (x / W - 0.5) * FX / sc; o.z = d + fr + fl;
    }
    function add(p, held) {
      var b = { id: held ? p.id : -1, x: 0, z: 0, a: held ? 0.3 : 0.55, hot: 1, px: p.x, py: p.y, lx: p.x, ly: p.y };
      locate(p.x, p.y, b);
      bumps.push(b);
      if (bumps.length > 12) { for (var i = 0; i < bumps.length; i++) if (bumps[i].id < 0) { bumps.splice(i, 1); break; } }
      if (bumps.length > 12) bumps.shift();
      return b;
    }

    return {
      frame: function (dt) {
        scroll += dt * (0.25 + S.k.speed * 1.7);
        fl = Math.floor(scroll); fr = scroll - fl;
        landMix += ((S.k.land ? 1 : 0) - landMix) * Math.min(1, dt * 1.5);
        uScr[0] = fr; uScr[1] = fl; uScr[2] = 0.45 + S.k.height * 1.0; uScr[3] = landMix;
        uBump.fill(0);
        for (var i = bumps.length - 1; i >= 0; i--) {
          var b = bumps[i];
          if (b.id >= 0) {
            /* 押さえているあいだは指の下に留まり、少しずつ高くなる */
            locate(b.px, b.py, b);
            b.a = Math.min(1.7, b.a + dt * 1.9); b.hot = 1;
            g.dot(b.px, b.py, 34, S.pal[4], 0.16);
          } else {
            /* 離すと地形といっしょに手前へ流れ、足もとを過ぎたら消える */
            b.hot = Math.max(0, b.hot - dt * 0.22);
            if (b.z - scroll < -2.5) { bumps.splice(i, 1); continue; }
          }
          uBump[i * 4] = b.x; uBump[i * 4 + 1] = b.z; uBump[i * 4 + 2] = b.a; uBump[i * 4 + 3] = b.hot;
        }
      },
      uniforms: function () { return { uScr: uScr, uBump: uBump }; },
      down: function (p) { add(p, true); },
      drag: function (p) {
        for (var i = 0; i < bumps.length; i++) {
          var b = bumps[i];
          if (b.id !== p.id) continue;
          b.px = p.x; b.py = p.y;
          /* なぞった跡に、山を並べて尾根にする */
          if (Math.hypot(p.x - b.lx, p.y - b.ly) > 46) { add({ x: b.lx, y: b.ly }, false); b.lx = p.x; b.ly = p.y; }
          break;
        }
      },
      up: function (p) { for (var i = 0; i < bumps.length; i++) if (bumps[i].id === p.id) bumps[i].id = -1; }
    };
  }
});
