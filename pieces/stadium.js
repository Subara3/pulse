/* STADIUM — 夜の競技場を斜め上から。客席は JS のマス目（席×列）で進め、テクスチャにしてシェーダーで 1 人ずつ描く */
PULSE.piece('stadium', {
  pal: ['#04060a', '#1a2230', '#14602c', '#3fae3f', '#c8502e', '#2f6fe0', '#ffc640', '#fff4e0'],
  look: { bloom: 0.85, thr: 0.7, grain: 0.03, vig: 0.3 },
  music: { mood: 'warm', touch: 'mallet' },
  tex: ['seat'],
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.45 },
    { k: 'fans', label: 'FANS', v: 0.5 },
    { k: 'wave', label: 'WAVE', act: true }
  ],
  frag: `
uniform vec4 uGeo;   // 直線の半分の長さ, 内側の半径, 客席の奥行き, 1 周の長さ
uniform vec4 uGrd;   // 席の数, 列の数, 傾き, 縦長なら 1
vec2 toPl(vec2 s) { s.y /= uGrd.z; return uGrd.w > .5 ? s.yx : s; }
vec2 toSc(vec2 q) { if (uGrd.w > .5) q = q.yx; q.y *= uGrd.z; return q; }
/* 競技場の面の点 → (席, 列)。nrm=外向き, cw=席の幅の伸び */
vec2 seatOf(vec2 q, out vec2 nrm, out float cw) {
  float a = uGeo.x, rm = uGeo.y + uGeo.z * .5, s;
  vec2 e = vec2(max(abs(q.x) - a, 0.) * sign(q.x), q.y);
  float r = length(e);
  nrm = e / max(r, 1e-4); cw = 1.;
  if (abs(q.x) <= a) s = q.y > 0. ? rm * PI * .5 + (a - q.x) : rm * PI * 1.5 + 2. * a + (q.x + a);
  else if (q.x > 0.) { s = rm * atan(q.y, q.x - a); cw = r / rm; }
  else { s = rm * PI * .5 + 2. * a + rm * (atan(-q.y, -(q.x + a)) + PI * .5); cw = r / rm; }
  return vec2(fract(s / uGeo.w) * uGrd.x, (r - uGeo.y) / uGeo.z * uGrd.y);
}
float box(vec2 p, vec2 b) { vec2 d = abs(p) - b; return max(d.x, d.y); }
vec3 shirt(vec2 id) {
  float r = h21(id + 3.1), away = step(.84, h11(floor(id.x / 16.) * 7.3 + 1.));
  vec3 c = mix(uPal[5], uPal[4], away);
  if (r < .2) c = uPal[7]; else if (r < .34) c = uPal[6];
  return c * (.6 + .6 * h21(id + 9.));
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 sc = xy - uRes * .5, q = toPl(sc);
  float a = uGeo.x, R0 = uGeo.y, band = uGeo.z, oS = R0 + band;
  float d = length(vec2(max(abs(q.x) - a, 0.), q.y)) - R0;
  float hp = band / uGrd.y, HU = hp * 1.55, tw = R0 * .24, Ri = R0 - tw;
  /* 四隅の照明塔 */
  vec2 mq = vec2(a + oS * .8, oS * .8);
  float lit = 0., flare = 0.;
  for (int i = 0; i < 4; i++) {
    vec2 m = mq * vec2(i < 2 ? 1. : -1., i % 2 == 0 ? 1. : -1.);
    vec2 dm = q - m;
    lit += 1. / (1. + dot(dm, dm) / (oS * oS * .7));
    vec2 ds = sc - toSc(m);
    float r2 = dot(ds, ds);
    flare += 9. * exp(-r2 / 14.) + .5 * exp(-r2 / 900.) + .05 * exp(-r2 / 16000.)
           + .9 * exp(-abs(ds.y) * .9 - abs(ds.x) / 20.) + .6 * exp(-abs(ds.x) * .9 - abs(ds.y) / 14.);
  }
  vec3 c;
  if (d < -tw) {
    /* 芝。刈り目の縞と、白い線 */
    float ph = Ri * .8, pw = min(ph * (uGrd.w > .5 ? 1.9 : 1.5), a + Ri * .55);
    float stripe = step(.5, fract(q.x / (pw / 6.)));
    float inP = box(q, vec2(pw, ph));
    c = mix(uPal[2], uPal[3], (inP < 0. ? .3 : .08) + .16 * stripe + .1 * n2(q * .35)) * (.2 + .34 * lit);
    float lw = max(1.3, hp * .17);
    float ln = abs(inP);
    ln = min(ln, max(abs(q.x), inP));
    ln = min(ln, abs(length(q) - ph * .27));
    ln = min(ln, max(abs(box(vec2(abs(q.x) - pw, q.y), vec2(ph * .49, ph * .59))), inP));
    ln = min(ln, max(abs(box(vec2(abs(q.x) - pw, q.y), vec2(ph * .17, ph * .27))), inP));
    c = mix(c, uPal[7] * (.5 + .3 * lit), smoothstep(lw, lw - 1.2, ln) * .8);
  } else if (d < 0.) {
    /* トラックと、客席の前の広告の帯 */
    float l = (-d - 4.) / (tw - 4.) * 8.;
    c = uPal[4] * (.16 + .26 * lit) * (.9 + .2 * n2(q * .6));
    c = mix(c, uPal[7] * (.3 + .3 * lit), smoothstep(.16, .06, abs(fract(l + .5) - .5)) * step(-.2, l) * .7);
    if (d > -4.) {
      vec2 n0; float c0;
      float sx = seatOf(q, n0, c0).x / uGrd.x * uGeo.w - uT * 5.;
      float k = h11(floor(sx / 38.));
      c = (k < .34 ? uPal[6] : k < .67 ? uPal[7] : uPal[5]) * (.5 + .5 * h11(floor(sx / 38.) + 17.)) * step(.08, fract(sx / 38.)) * .9;
    }
  } else if (d < band) {
    /* 段になったコンクリート。下の段ほど照明が当たる */
    vec2 n0; float c0;
    vec2 sr = seatOf(q, n0, c0);
    float rf = sr.y / uGrd.y;
    c = uPal[1] * (.5 - .3 * rf) * (.75 + .25 * smoothstep(.0, .25, fract(sr.y)));
    if (mod(floor(sr.x), 16.) < 1. || floor(sr.y) == floor(uGrd.y * .42)) c *= 1.9;
  } else {
    /* 外まわり。屋根のふちと、広場の灯り */
    float o = d - band;
    c = uPal[0] + uPal[1] * (.5 * exp(-o / 70.) + .1);
    vec2 gq = q / 74., gi = floor(gq), gf = fract(gq) - .5 - (h22(gi) - .5) * .5;
    float lamp = step(.45, h21(gi + 4.)) * step(hp * 5., o);
    c += uPal[6] * lamp * (exp(-dot(gf, gf) * 900.) * 1.6 + exp(-dot(gf, gf) * 30.) * .07);
  }
  /* 観客。手前（画面の下）の人が奥の人に重なるよう、下の席から順に 4 つ調べる */
  if (d > -HU * 2.5 && d < band + HU * 2.5) {
    for (int j = 0; j < 4; j++) {
      vec2 s2 = sc + vec2(0., float(j) * HU * .36), q2 = toPl(s2), n; float cw;
      vec2 sr = seatOf(q2, n, cw);
      if (sr.y < 0. || sr.y >= uGrd.y) continue;
      vec2 id = floor(sr), f = fract(sr) - .5;
      if (mod(id.x, 16.) < 1. || id.y == floor(uGrd.y * .42) || h21(id + 5.7) < .05) continue;
      vec2 C = q2 - (f.x * uGeo.w / uGrd.x * cw * vec2(-n.y, n.x) + f.y * hp * n);
      vec2 dv = sc - toSc(C);
      vec4 st = texelFetch(u_seat, ivec2(id), 0);
      float h = st.r, len = h * HU, t = clamp(-dv.y, 0., len);
      float rad = hp * (.27 + .07 * h);
      float m = smoothstep(rad + .7, rad - .5, length(vec2(dv.x, dv.y + t)));
      if (m <= 0.) continue;
      vec3 col = shirt(id) * (.32 + .22 * lit + 1.1 * h);
      /* 立った人は、上げた腕と顔が照明を受けて白く光る */
      vec3 hot = mix(uPal[7], uPal[6], st.g) * (1.05 + 1.2 * st.g);
      col = mix(col, hot, smoothstep(.5, 1., t / HU) * h);
      col += uPal[7] * step(.975, h21(id + 2.2)) * (.5 + .5 * sin(uT * .9 + h21(id) * 50.)) * .9 * (1. - h);
      c = mix(c, col, m);
    }
  }
  /* 屋根。外側の列にかかる半透明のひさしと骨組み */
  float o2 = d - band * .8;
  if (o2 > 0. && d < band + hp * 2.) {
    vec2 n0; float c0;
    float col = seatOf(q, n0, c0).x;
    float rib = smoothstep(.12, .04, abs(fract(col / 8.) - .5));
    float rim = smoothstep(hp * .8, 0., abs(d - band - hp)) ;
    c = mix(c, uPal[1] * (1.1 + .5 * lit), .42 + .3 * rib + .5 * rim);
    c += uPal[7] * rim * .12;
  }
  c += mix(uPal[7], uPal[6], .25) * flare;
  float dd = dot(xy - uPtr.xy, xy - uPtr.xy);
  c += uPal[6] * (exp(-dd / 5000.) * .14 + exp(-dd / 400.) * .5) * uPtr.w;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, TAU = Math.PI * 2;
    /* 横長の画面では斜めから見おろして横に広げる。縦長の画面では真上から */
    var tilt = H > W ? 1 : Math.max(0.7, Math.min(1, 1.3 * (H / 2 - 8) / (W / 2 - 8)));
    var hx = W / 2 - 8, hy = (H / 2 - 8) / tilt, vert = hy > hx;
    var oS = Math.min(hx, hy), oL = Math.min(Math.max(hx, hy), oS * 1.9);
    var a = oL - oS, band = oS * (vert ? 0.52 : 0.42), R0 = oS - band, rm = R0 + band / 2, L = TAU * rm + 4 * a;
    var pitch = Math.max(6.5, Math.min(10, Math.min(W, H) / 85));
    var NR = Math.round(band / pitch), NC = Math.max(96, Math.round(L / pitch / 16) * 16), N = NR * NC;
    var ph = new Float32Array(N), urge = new Float32Array(N), thr = new Float32Array(N), tint = new Float32Array(N);
    var hb = new Float32Array(N), hrow = new Float32Array(N), trow = new Float32Array(N), cmean = new Float32Array(NC), px = new Uint8Array(N * 4);
    var T_UP = 1.15, REFR = 3.6, spawnT = 3;
    var geo = new Float32Array([a, R0, band, L]), grd = new Float32Array([NC, NR, tilt, vert ? 1 : 0]);
    var k;
    for (k = 0; k < N; k++) { ph[k] = 99; thr[k] = S.rand(1.8, 2.4); px[k * 4 + 3] = 255; }

    /* 画面の点 → 席。シェーダーの seatOf と同じ式 */
    function seatAt(x, y) {
      var qx = x - W / 2, qy = (y - H / 2) / tilt, t;
      if (vert) { t = qx; qx = qy; qy = t; }
      var ex = Math.max(Math.abs(qx) - a, 0), r = Math.hypot(ex, qy), s;
      if (Math.abs(qx) <= a) s = qy > 0 ? rm * Math.PI * 0.5 + (a - qx) : rm * Math.PI * 1.5 + 2 * a + (qx + a);
      else if (qx > 0) s = rm * Math.atan2(qy, qx - a);
      else s = rm * Math.PI * 0.5 + 2 * a + rm * (Math.atan2(-qy, -(qx + a)) + Math.PI * 0.5);
      s = ((s / L) % 1 + 1) % 1;
      return { c: Math.floor(s * NC) % NC, r: Math.max(0, Math.min(NR - 1, Math.floor((r - R0) / band * NR))) };
    }
    /* 席 → 画面の点（音を鳴らす場所に使う） */
    function posOf(c, r) {
      var s = c / NC * L, rr = R0 + (r + 0.5) / NR * band, q = rm * Math.PI * 0.5, x, y, an;
      if (s > L - q) s -= L;
      if (s < q) { an = s / rm; x = a + Math.cos(an) * rr; y = Math.sin(an) * rr; }
      else if (s < q + 2 * a) { x = a - (s - q); y = rr; }
      else if (s < q * 3 + 2 * a) { an = (s - q - 2 * a) / rm - Math.PI * 0.5; x = -a - Math.cos(an) * rr; y = -Math.sin(an) * rr; }
      else { x = -a + (s - q * 3 - 2 * a); y = -rr; }
      if (vert) { an = x; x = y; y = an; }
      return [W / 2 + x, H / 2 + y * tilt];
    }
    function height(p) {
      if (p < 0 || p >= T_UP) return 0;
      var s = Math.sin(Math.PI * p / T_UP);
      return s * s * (3 - 2 * s);
    }
    /* 列全体にまたがる波を置く。後ろ側は座り終えた状態にして、dir の向きへ進ませる */
    function seedWave(c0, dir) {
      for (var r = 0; r < NR; r++) for (var j = 0; j < 70; j++) {
        ph[r * NC + ((c0 - dir * j) % NC + NC) % NC] = j * 0.07 + S.rand(-0.04, 0.04);
      }
    }
    function burst(c0, r0, wc, wr, tn) {
      for (var r = Math.max(0, r0); r < Math.min(NR, r0 + wr); r++) for (var j = -wc; j <= wc; j++) {
        var k = r * NC + ((c0 + j) % NC + NC) % NC;
        if (ph[k] > T_UP * 0.5) { ph[k] = T_UP * S.rand(0.05, 0.25); urge[k] = 0; }
        if (tn) tint[k] = Math.max(tint[k], tn);
      }
    }
    seedWave(Math.floor(NC * 0.15), 1);
    seedWave(Math.floor(NC * 0.62), 1);

    /* まわりの立っている人を見て、つられて立つ。後ろ（番号の小さい側）を強く見るので、波は一方へ速く回る */
    var FC = new Float32Array(13), GR = [0.45, 0.8, 1, 0.8, 0.45];
    for (k = -6; k <= 6; k++) FC[k + 6] = (k < 0 ? 1 : k > 0 ? 0.5 : 0.9) * Math.exp(-Math.abs(k) / 2.8);
    function step(dt) {
      var k, r, c, d, base, cc, hv, acc, mx;
      for (k = 0; k < N; k++) hb[k] = height(ph[k]);
      for (r = 0; r < NR; r++) {
        base = r * NC;
        for (c = 0; c < NC; c++) {
          acc = 0; mx = 0;
          for (d = -6; d <= 6; d++) {
            cc = c + d; if (cc < 0) cc += NC; else if (cc >= NC) cc -= NC;
            hv = hb[base + cc];
            if (hv > 0.02) { acc += hv * FC[d + 6]; if (hv > 0.3 && tint[base + cc] > mx) mx = tint[base + cc]; }
          }
          hrow[base + c] = acc; trow[base + c] = mx;
        }
      }
      /* 同じ並びの上から下までをまとめても見る。波が斜めにちぎれず、帯のまま回る */
      for (c = 0; c < NC; c++) { acc = 0; for (r = 0; r < NR; r++) acc += hrow[r * NC + c]; cmean[c] = acc / NR * 3.5; }
      var fade = Math.exp(-dt * 0.25), ufade = Math.exp(-dt * 1.5), tfade = Math.exp(-dt * 0.8);
      for (r = 0; r < NR; r++) {
        var gs = 0;
        for (d = -2; d <= 2; d++) if (r + d >= 0 && r + d < NR) gs += GR[d + 2];
        var norm = 3.5 / gs;
        for (c = 0; c < NC; c++) {
          k = r * NC + c;
          if (ph[k] < T_UP + REFR) { ph[k] += dt; tint[k] *= fade; continue; }
          var sum = 0, best = 0;
          for (d = -2; d <= 2; d++) {
            var rr = r + d;
            if (rr < 0 || rr >= NR) continue;
            sum += hrow[rr * NC + c] * GR[d + 2];
            if (trow[rr * NC + c] > best) best = trow[rr * NC + c];
          }
          urge[k] = urge[k] * ufade + (sum * norm * 0.45 + cmean[c] * 0.55) * dt * 7;
          if (urge[k] > thr[k]) { urge[k] = 0; ph[k] = 0; tint[k] = best * 0.985; }
          else tint[k] *= tfade;
        }
      }
    }
    function spawn() {
      var c0 = Math.floor(Math.random() * NC), r0 = Math.floor(S.rand(0, NR * 0.6));
      burst(c0, r0, 5, Math.ceil(NR * 0.5), 0);
      var p = posOf(c0, r0);
      S.ping(p[0], p[1], 0.3);
    }
    function touch(p, big) {
      var s = seatAt(p.x, p.y);
      if (big) burst(s.c, s.r - 4, 5, 9, 1); else burst(s.c, s.r - 2, 2, 5, 1);
    }

    return {
      frame: function (dt) {
        var sdt = dt * (0.45 + S.k.speed * 1.2), k, o;
        step(sdt);
        /* 立っている人が少ないとき、ときどきどこかの一団が立ち上がる */
        spawnT -= sdt * (0.25 + S.k.fans * 1.6);
        if (spawnT <= 0) {
          spawnT = S.rand(6, 11);
          var busy = 0;
          for (k = 0; k < N; k += 7) if (ph[k] < T_UP) busy++;
          if (busy < N / 7 * 0.12) spawn();
        }
        /* 落ち着きのない人がときどき一人で立つ（波にはならない） */
        var fid = Math.floor(N * sdt * (0.002 + S.k.fans * 0.006) + Math.random());
        while (fid-- > 0) {
          k = Math.floor(Math.random() * N);
          if (ph[k] > T_UP + REFR) { ph[k] = T_UP * 0.35; urge[k] = 0; }
        }
        for (k = 0, o = 0; k < N; k++, o += 4) { px[o] = height(ph[k]) * 255; px[o + 1] = Math.min(1, tint[k]) * 255; }
        S.tex('seat', NC, NR, px, { fmt: 'rgba8', linear: false });
      },
      uniforms: function () { return { uGeo: geo, uGrd: grd }; },
      down: function (p) { touch(p, true); },
      drag: function (p) { if (Math.abs(p.dx) + Math.abs(p.dy) > 1) touch(p, false); },
      set: function (k) { if (k === 'wave') { var c = Math.floor(Math.random() * NC); burst(c, 0, 4, NR, 0); burst(c, 0, 4, NR, 0); } }
    };
  }
});
