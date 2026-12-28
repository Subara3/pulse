/* SHORE — 夕方の砂浜を真上から見る。波打ち際の式は シェーダー と JS で同じものを使い、
   濡れた砂・泡の跡・指の溝は GPU の上に覚えておく */
(function () {
  /* 波打ち際の y を出す式（sim と frag の両方に入れる） */
  var SHORE = `
uniform vec4 uSh;        // 潮の高さ / 波の大きさ / 720p を 1 とした大きさ / 0
uniform vec4 uSurge[4];  // 指で起こした波: x, 始まった時刻, 強さ, 幅
/* 1 回の波: すばやく駆け上がり、ゆっくり引く */
float runf(float u) { return pow(max(sin(PI * (1. - pow(1. - clamp(u, 0., 1.), 1.8))), 0.), 1.3); }
float train(float xn, float t, float T, float ph, float sd) {
  float q = t / T + ph + .11 * sin(xn * 2.3 + sd) + .06 * sin(xn * 5.1 + sd * 1.7);
  float n = floor(q), u = q - n;
  float a = .62 + .38 * sin(n * 2.4 + sd + xn * 1.3 + 1.1 * sin(n * 1.3));
  return a * runf(u);
}
float shoreY(float x, float t) {
  float xn = x / uRes.y;
  float r = train(xn, t, 8.5, .1, 1.) + .55 * train(xn, t, 5.3, .4, 4.);
  r += .06 * sin(xn * 9. + t * .35 + 2. * sin(xn * 3.1 + t * .11)) * (.3 + r);
  for (int i = 0; i < 4; i++) {
    vec4 s = uSurge[i];
    if (s.z <= 0.) continue;
    float e = (x - s.x) / s.w;
    r += s.z * exp(-e * e) * runf((t - s.y) / 5.);
  }
  return uRes.y * (uSh.x + .04 * sin(xn * 1.1 + .6) + uSh.y * (r - .5));
}
`;
  PULSE.piece('shore', {
    pal: ['#08060c', '#6b4640', '#1d1422', '#ff7a2f', '#ff5c8a', '#0b5a66', '#fff0dc', '#3b2a72'],
    look: { bloom: 0.75, thr: 0.74, grain: 0.035, vig: 0.3 },
    music: { mood: 'warm', touch: 'soft' },
    ctl: [
      { k: 'swell', label: 'SWELL', v: 0.5 },
      { k: 'tide', label: 'TIDE', v: 0.5 },
      { k: 'smooth', label: 'SMOOTH', act: true }
    ],
    sims: [{
      name: 's', scale: 0.5, max: 640,
      frag: SHORE + `
uniform float uInit;
uniform float uWipe;
uniform vec4 uSeg[5];   // 指が砂をなぞった線分（無いときは x < -9000）
float segd(vec2 q, vec2 a, vec2 b) {
  vec2 pa = q - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0., 1.));
}
/* r=砂の濡れ / g=残った泡 / b=指で彫った溝 / a=砂の上に残る薄い水の膜 */
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float Y = shoreY(xy.x, uT), d = Y - xy.y;
  float inw = smoothstep(-2., 3., d);
  if (uInit > .5) {
    /* 少し前まで波が来ていたように、濡らして泡の線を置いておく */
    float xn = xy.x / uRes.y;
    float y1 = uRes.y * (uSh.x + uSh.y * (.42 + .1 * sin(xn * 3.1 + 1.)));
    float y2 = uRes.y * (uSh.x + uSh.y * (.16 + .08 * sin(xn * 4.3 + 2.)));
    float f = .8 * smoothstep(7., 0., abs(xy.y - y1)) + .55 * smoothstep(6., 0., abs(xy.y - y2));
    return vec4(max(inw, .85 * smoothstep(y1 + 30., y1 - 30., xy.y)), f, 0., inw);
  }
  vec4 s = texture(uSelf, uv);
  float dt = min(uDT, .05);
  float wet = max(s.r - dt * .05, inw);
  float film = max(s.a - dt * (.16 + .5 * s.a), inw);
  /* 泡は、波の先が通ったところに残る。先がゆっくりのところ（折り返し）ほど濃く残る */
  float vel = (Y - shoreY(xy.x, uT - .15)) / .15;
  float band = smoothstep(9. * uSh.z, 0., abs(d - 1.));
  float dep = band * (.25 + .75 * smoothstep(60., 6., abs(vel)));
  float foam = max(s.g - dt * .085, dep);
  foam *= 1. - .25 * smoothstep(10., 40., d);
  /* 溝: 水をかぶると、ならされて浅くなる */
  vec2 e = uPx;
  float av = (texture(uSelf, uv + vec2(e.x, 0.)).b + texture(uSelf, uv - vec2(e.x, 0.)).b
            + texture(uSelf, uv + vec2(0., e.y)).b + texture(uSelf, uv - vec2(0., e.y)).b) * .25;
  float gr = mix(s.b, av, .015 + inw * .3) - dt * inw * .3;
  float R = 12. * uSh.z;
  for (int i = 0; i < 5; i++) {
    vec4 sg = uSeg[i];
    if (sg.x < -9000.) continue;
    gr = max(gr, smoothstep(R, R * .3, segd(xy, sg.xy, sg.zw)) * (1. - inw));
  }
  gr = max(gr, 0.) * (1. - uWipe);
  return vec4(wet, foam, gr, film);
}`
    }],
    frag: SHORE + `
uniform vec4 uRing[6];   // 海を押したところの輪: x, y, 半径, 強さ
float lace(vec2 q) {     // 泡の網目
  return pow(sat(1. - voro(q).y * 3.1), 3.);
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float unit = uSh.z;
  float Y = shoreY(xy.x, uT), d = Y - xy.y, dn = d / unit;
  vec4 s = texture(u_s, uv);
  vec2 m = xy / unit;
  /* 太陽は画面の上の先（沖）に沈む。その真下に光の道ができる */
  float sx = (xy.x - uRes.x * .63) / (uRes.y * .22);
  float path = exp(-sx * sx);
  float big = fbm2(m * .011), fine = n2(m * .85);
  vec3 wetc = uPal[2] * (.75 + .5 * big) * (.9 + .2 * fine);
  vec3 sand = vec3(0.), water = vec3(0.);

  if (dn < 3.) {
    /* ---- 砂。風紋の沖側の斜面に、低い夕日が当たる */
    float rp = m.y * .15 + m.x * .03 + 5. * fbm2(m * vec2(.005, .013));
    float lit = cos(rp) + .45 * cos(rp * 3.1 + 4. * fine);
    vec3 dry = uPal[1] * (.6 + .55 * big) * (.84 + .32 * fine) * (1. + .26 * lit) * mix(1.12, .72, uv.y);
    dry += uPal[3] * .07 * max(lit, 0.) * (1.25 - uv.y);
    dry += uPal[6] * pow(h21(floor(m * 1.1)), 60.) * .4;
    /* 小石と貝のかけら。影は手前へ長く伸びる */
    vec3 pb = voro(m * .017), ps = voro((m - vec2(1.5, 7.)) * .017), ps2 = voro((m - vec2(3., 15.)) * .017);
    float sh1 = step(.8, ps.z) * smoothstep(.1, .05, ps.x), sh2 = step(.8, ps2.z) * smoothstep(.09, .03, ps2.x);
    dry *= 1. - .5 * max(sh1, sh2 * .7);
    float peb = step(.8, pb.z) * smoothstep(.085, .06, pb.x);
    dry = mix(dry, mix(uPal[1] * 1.9, uPal[6] * .5 + uPal[4] * .12, step(.9, pb.z)) * (.55 + .8 * smoothstep(.085, 0., pb.x)), peb);
    float wet = sat(s.r * 1.25);
    sand = mix(dry, wetc * (1. + .12 * lit), wet);
    /* 薄い水の膜が鏡になって夕空を映す。沖側は橙、手前へ桃色から菫色 */
    float mv = (uv.y - uSh.x + .1) / .36;
    vec3 msky = mix(uPal[3], uPal[4], smoothstep(0., .5, mv));
    msky = mix(msky, uPal[7], smoothstep(.45, 1.1, mv));
    float cl = fbm2(vec2(m.x * .004 + 3., m.y * .011 + uT * .004));
    vec3 mirror = msky * (.3 + .7 * cl + .45 * path) + uPal[6] * path * pow(n2(m * vec2(.22, .1) + uT * .1), 4.) * .6;
    sand = mix(sand, mirror, sat(s.a * 1.15) * .85 + wet * .08);
    /* 指の溝: 沖側の壁は影、手前の壁に夕日が当たる */
    vec2 e = 1.5 / vec2(textureSize(u_s, 0));
    vec2 gb = vec2(texture(u_s, uv + vec2(e.x, 0.)).b - texture(u_s, uv - vec2(e.x, 0.)).b,
                   texture(u_s, uv + vec2(0., e.y)).b - texture(u_s, uv - vec2(0., e.y)).b);
    sand *= 1. - s.b * .55;
    sand *= 1. + clamp(-gb.y * 2.6, -.6, .9);
    sand += uPal[3] * max(-gb.y, 0.) * .2 + uPal[3] * abs(gb.x) * .05;
    /* 残った泡 */
    float lc = lace(m * .085) + .7 * lace(m * .19 + 3.7);
    sand += uPal[6] * s.g * (.14 + .95 * lc);
    /* 水のきわの影 */
    sand *= 1. - .35 * smoothstep(-7., 0., dn);
  }
  if (dn > -3.) {
    /* ---- 水 */
    float vel = (Y - shoreY(xy.x, uT - .15)) / .15 / unit;
    vec3 sky = mix(uPal[3], uPal[4], smoothstep(.05, .6, uv.y));
    float deep = 1. - exp(-max(dn, 0.) / 120.);
    float net = pow(sat(1. - voro(m * .028 + vec2(uT * .03, uT * .05)).y * 2.3), 5.);
    vec3 shallow = wetc * 1.1 + uPal[5] * .36 + (uPal[5] + uPal[3] * .6) * net * .32;
    /* うねり: 沖から岸へ寄せる筋 */
    float warp = fbm2(vec2(m.x * .004, dn * .009 - uT * .02));
    float ph = (dn / 62. + uT * .4 + 3.2 * warp) * TAU / 1.6;
    float crest = pow(.5 + .5 * sin(ph), 5.);
    vec3 sea = mix(uPal[5] * 1.15, uPal[0] + uPal[7] * .5, smoothstep(.2, 1., deep) * .5);
    sea *= .85 + .25 * sin(ph + 1.2);
    /* 沖ほど空をよく映す */
    float fres = .08 + .72 * smoothstep(130., 560., dn);
    sea += sky * fres * (.3 + .9 * crest);
    /* 太陽のきらめき */
    float gl = n2(m * vec2(.13, .42) + vec2(0., uT * .5)) * n2(m * vec2(.27, .6) - vec2(uT * .25, uT * .3));
    sea += (uPal[3] * 2.2 + uPal[6]) * (.07 + path) * smoothstep(.4, .64, gl) * (.2 + deep);
    water = mix(shallow, sea, smoothstep(0., .75, deep));
    /* 泡: 波の先と、そのうしろに引きずられる網目 */
    float up = smoothstep(-10., 50., vel);
    vec2 fq = vec2(m.x * .075 + .4 * warp, dn * .075 - uT * .05);
    float fl = lace(fq) + .8 * lace(fq * 2.1 + 5.3);
    float zone = exp(-max(dn, 0.) / (22. + 46. * up));
    float foam = sat(zone * (.25 + 1.5 * fl) * (.45 + .75 * up) + smoothstep(8. + 9. * up, 1., dn) * (.55 + .45 * up));
    /* 砕ける波: 岸の近くでは、うねりの峰も白くなる */
    foam = max(foam, sat(crest * exp(-max(dn - 40., 0.) / 150.) * (.3 + 1.3 * fl) * smoothstep(20., 60., dn)));
    water = mix(water, uPal[6] * (.8 + .22 * fl), foam);
    /* 海を押したところから広がる輪 */
    for (int i = 0; i < 6; i++) {
      vec4 r = uRing[i];
      float q = abs(length(xy - r.xy) - r.z);
      water += uPal[6] * r.w * (smoothstep(5. * unit, 0., q) * .8 + smoothstep(22. * unit, 0., q) * .18);
    }
  }
  vec3 c = mix(sand, water, smoothstep(-1.5, 1.5, d));
  float t = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / (9000. * unit * unit)) * uPtr.w;
  c += uPal[3] * t * .07;
  return vec4(c, 1.);
}`,
    make: function (S) {
      var W = S.W, H = S.H, unit = Math.max(0.55, Math.min(W, H) / 720);
      var sh = new Float32Array(4), surge = new Float32Array(16), nsg = 0;
      var seg = new Float32Array(20), rings = [], ringU = new Float32Array(24);
      var last = {};        // 指ごとの、最後に彫った場所
      var wipe = 0, cyc = -1;

      function runf(u) { u = Math.max(0, Math.min(1, u)); return Math.pow(Math.max(Math.sin(Math.PI * (1 - Math.pow(1 - u, 1.8))), 0), 1.3); }
      function train(xn, t, T, ph, sd) {
        var q = t / T + ph + 0.11 * Math.sin(xn * 2.3 + sd) + 0.06 * Math.sin(xn * 5.1 + sd * 1.7);
        var n = Math.floor(q), u = q - n;
        return (0.62 + 0.38 * Math.sin(n * 2.4 + sd + xn * 1.3 + 1.1 * Math.sin(n * 1.3))) * runf(u);
      }
      /* シェーダーの shoreY と同じ式 */
      function shoreY(x, t) {
        var xn = x / H, r = train(xn, t, 8.5, 0.1, 1) + 0.55 * train(xn, t, 5.3, 0.4, 4);
        r += 0.06 * Math.sin(xn * 9 + t * 0.35 + 2 * Math.sin(xn * 3.1 + t * 0.11)) * (0.3 + r);
        for (var i = 0; i < 4; i++) {
          if (surge[i * 4 + 2] <= 0) continue;
          var e = (x - surge[i * 4]) / surge[i * 4 + 3];
          r += surge[i * 4 + 2] * Math.exp(-e * e) * runf((t - surge[i * 4 + 1]) / 5);
        }
        return H * (sh[0] + 0.04 * Math.sin(xn * 1.1 + 0.6) + sh[1] * (r - 0.5));
      }
      function setSh() { sh[0] = 0.44 + S.k.tide * 0.16; sh[1] = 0.2 + S.k.swell * 0.2; sh[2] = unit; }
      setSh();
      function inSea(p) { return p.y < shoreY(p.x, S.t); }
      function ring(x, y, pw) { rings.push({ x: x, y: y, r: 6 * unit, pw: pw }); if (rings.length > 6) rings.shift(); }
      function push(x, pw) {
        surge.set([x, S.t, pw, Math.max(150, W * 0.2)], nsg * 4);
        nsg = (nsg + 1) % 4;
      }
      for (var i = 0; i < 5; i++) seg[i * 4] = -9999;

      return {
        frame: function (dt) {
          setSh();
          var t = S.t, i;
          /* 終わった波は消す */
          for (i = 0; i < 4; i++) if (surge[i * 4 + 2] > 0 && t - surge[i * 4 + 1] > 5) surge[i * 4 + 2] = 0;
          /* 指が砂の上にあるあいだ、前の場所から今の場所まで溝を引く */
          for (i = 0; i < 5; i++) seg[i * 4] = -9999;
          for (i = 0; i < S.ptr.length && i < 5; i++) {
            var p = S.ptr[i], l = last[p.id];
            if (!l || l.sea) continue;
            seg[i * 4] = l.x; seg[i * 4 + 1] = l.y; seg[i * 4 + 2] = p.x; seg[i * 4 + 3] = p.y;
            l.x = p.x; l.y = p.y;
          }
          ringU.fill(0);
          for (i = rings.length - 1; i >= 0; i--) {
            var r = rings[i]; r.r += dt * 120 * unit; r.pw *= Math.pow(0.3, dt);
            if (r.pw < 0.02) { rings.splice(i, 1); continue; }
            ringU.set([r.x, r.y, r.r, r.pw], i * 4);
          }
          if (wipe > 0) wipe = Math.max(0, wipe - dt * 2);
          /* 大きい波が駆け上がりはじめるたびに 1 音 */
          var n = Math.floor(t / 8.5 + 0.1);
          if (n !== cyc) { if (cyc >= 0) S.ping(W * 0.5, H * 0.5, 0.3); cyc = n; }
        },
        uniforms: function () { return { uSh: sh, uSurge: surge, uSeg: seg, uRing: ringU, uWipe: wipe > 0 ? 1 : 0 }; },
        down: function (p) {
          var sea = inSea(p);
          last[p.id] = { x: p.x, y: p.y, sea: sea, t: S.t };
          if (sea) { push(p.x, 0.55); ring(p.x, p.y, 1); }
        },
        drag: function (p) {
          var l = last[p.id];
          if (l && l.sea && S.t - l.t > 0.12) { l.t = S.t; ring(p.x, p.y, 0.5); }
        },
        up: function (p) { delete last[p.id]; },
        set: function (k) { if (k === 'smooth') wipe = 0.2; }
      };
    }
  });
})();
