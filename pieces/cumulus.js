/* CUMULUS — 夕日を横から受けた積雲。丸い玉の縁に小さな玉、その縁にまた小さな玉、を シェーダー で何層も描く */
PULSE.piece('cumulus', {
  pal: ['#03060f', '#0e3d58', '#35305f', '#ee6f3c', '#ffc57a', '#fff4de', '#d8587e'],
  look: { bloom: 0.6, thr: 0.82, grain: 0.03, vig: 0.3 },
  music: { mood: 'drift', touch: 'soft' },
  ctl: [
    { k: 'wind', label: 'WIND', v: 0.4 },
    { k: 'puff', label: 'PUFF', v: 0.6 }
  ],
  frag: `
uniform float uNL;      // 雲の層の数
uniform float uWT;      // 風で流れた量
uniform vec4 uTP[12];   // 指でわかせた雲: x, y（CSS px）, 半径（px）, 乱数
float gA, gW; vec3 gN;
/* 玉 1 つ（z0 は手前への出っぱり）。高いところほど強く混ぜて、玉どうしをなだらかにつなぐ */
void ball(vec2 d, float r, float z0) {
  float d2 = dot(d, d), r2 = r * r;
  if (r < .004 || d2 > r2) return;
  float h = sqrt(r2 - d2), w = exp((h + z0) * 8.) * smoothstep(0., r * .65, h);
  gN += w * vec3(d, h + r * .5) / r; gW += w;
  gA = max(gA, smoothstep(r, r * .93 - .006, sqrt(d2)));
}
float life(float ph) { return smoothstep(0., .3, ph) * smoothstep(1., .78, ph); }
/* 親の玉の縁と表に子が 6 つ、子に孫が 3 つ、孫にひ孫が 2 つ。それぞれふくらんではしぼむ */
void cluster(vec2 q, vec2 c, float R, float sd, float t) {
  vec2 d = q - c;
  if (dot(d, d) > R * R * 7.) return;
  ball(d, R, 0.);
  for (int k = 0; k < 6; k++) {
    float fk = float(k), hk = h11(sd + fk * 7.13);
    float g1 = life(fract(t * (.022 + .018 * hk) + hk * 5.));
    float a1 = k < 4 ? PI * (.08 + .84 * (fk + .5 + .7 * (hk - .5)) / 4.) : PI * (.25 + .5 * hk) ;
    float r1 = R * (.52 + .18 * h11(sd + fk * 3.7 + 1.)) * g1;
    float l1 = R * (k < 4 ? .45 + .5 * g1 : (.1 + .35 * h11(sd + fk * 5.3)) * (fk * 2. - 9.) * g1);
    vec2 c1 = c + vec2(cos(a1), sin(a1)) * l1;
    float z1 = sqrt(max(R * R - l1 * l1, 0.)) * .85;
    vec2 d1 = q - c1;
    if (dot(d1, d1) > r1 * r1 * 5.) continue;
    ball(d1, r1, z1);
    for (int j = 0; j < 3; j++) {
      float fj = float(j), hj = h11(sd + fk * 7.13 + fj * 13.7 + 3.);
      float g2 = life(fract(t * (.04 + .03 * hj) + hj * 9.));
      float a2 = a1 + (fj - 1.) * 1.1 + (hj - .5) * .6;
      float r2 = r1 * (.5 + .16 * hj) * g2, l2 = r1 * (.35 + .55 * g2 * h11(sd + fj * 2.9 + fk));
      vec2 c2 = c1 + vec2(cos(a2), sin(a2)) * l2;
      float z2 = z1 + sqrt(max(r1 * r1 - l2 * l2, 0.)) * .85;
      vec2 d2 = q - c2;
      if (dot(d2, d2) > r2 * r2 * 3.2) continue;
      ball(d2, r2, z2);
      for (int m = 0; m < 2; m++) {
        float hm = h11(sd + fk * 7.13 + fj * 13.7 + float(m) * 23.1 + 5.);
        float g3 = life(fract(t * (.07 + .05 * hm) + hm * 3.));
        float a3 = a2 + (float(m) - .5) * 1.7 + (hm - .5) * .6, l3 = r2 * (.3 + .6 * hm);
        ball(q - c2 - vec2(cos(a3), sin(a3)) * l3, r2 * .55 * g3, z2 + sqrt(max(r2 * r2 - l3 * l3, 0.)) * .85);
      }
    }
  }
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float mn = min(uRes.x, uRes.y), ay = uRes.y / mn, ax = uRes.x / mn;
  /* 空: 上は暗い紺、下は青緑。左下に沈む日 */
  float sd = length(p - vec2(-ax * .72, ay * .66));
  vec3 sky = mix(uPal[0], uPal[1], smoothstep(-.1, .9, uv.y));
  sky += uPal[6] * .1 * exp(-sd * 1.4) + uPal[3] * .35 * exp(-sd * 3.) + uPal[4] * .8 * exp(-sd * 7.);
  float st = h21(floor(xy / 3.));
  sky += uPal[5] * step(.9975, st) * (.3 + .25 * sin(uT * 1.5 + st * 900.)) * smoothstep(.6, .1, uv.y);

  vec3 L = normalize(vec3(-.8, .42, .43));      // 日の向き（y は上向き、z は手前）
  float D = 2. * ay * .78 / (uNL - 1.);
  vec3 acc = vec3(0.); float T = 1.;
  /* 縁を少しゆらして、玉の輪郭を硬くしない */
  vec2 wob = (vec2(n2(p * 7. + uT * .05), n2(p * 7. + 31. - uT * .04)) - .5) * .028
           + (vec2(n2(p * 19.), n2(p * 19. + 13.)) - .5) * .012;
  for (int i = 0; i < 6; i++) {
    if (float(i) >= uNL) break;
    float f = float(i) / (uNL - 1.);            // 0=手前 … 1=奥
    float s = D * mix(2.15, 1.3, f);
    float baseY = ay * mix(1.12, -.5, f);
    float seed = float(i) * 17.3 + 2.;
    float drift = uWT * mix(1., .3, f);
    vec2 q = vec2((p.x - drift) / s + seed, (baseY - p.y) / s) + wob / s;
    gA = 0.; gW = 0.; gN = vec3(0.);
    float aT = 0.;
    if (i == 1) {
      for (int k = 0; k < 12; k++) {
        if (uTP[k].z < 1.) continue;
        vec2 tp = P(uTP[k].xy);
        cluster(q, vec2((tp.x - drift) / s + seed, (baseY - tp.y) / s), PS(uTP[k].z) / s, uTP[k].w * 50., uT * 2.2);
      }
      aT = gA; gA = 0.;
    }
    if (q.y > -.05 && q.y < 2.6) {
      float cw = .5, n0 = floor(q.x / cw);
      for (int dn = -2; dn <= 2; dn++) {
        float n = n0 + float(dn), hn = h11(n * 1.37 + seed);
        /* 雲のかたまり: となり合う数個が育ち、あいだに空がのぞく */
        float e = smoothstep(.36 - .22 * uK[1], .6 - .22 * uK[1], n2(vec2(n * .42 + seed, uT * .006 + seed)));
        float R = (.2 + .42 * hn * hn) * (.4 + .6 * e) * e * (.92 + .08 * sin(uT * .25 + hn * 40.));
        if (R < .05) continue;
        cluster(q, vec2((n + .5 + .5 * (hn - .5)) * cw, R * (.1 + .5 * h11(n * 3.1 + seed))), R, n * 9.7 + seed, uT);
      }
      gA *= smoothstep(-.025, .03, q.y);
    }
    float a = max(gA, aT);
    if (a < .003) continue;
    vec3 nr = gN / max(gW, 1e-6);
    float ao = sat(dot(nr, nr));               // 玉の継ぎ目は向きがそろわない → 暗い溝
    vec3 n = normalize(nr + vec3(0., 0., .001));
    float df = dot(n, L);
    float hgt = sat(q.y * .8);
    float lit = sat(.35 + df * .62) * mix(.7, 1., smoothstep(.75, 1.25, ao));
    vec3 c = mix(uPal[2] * mix(.42, 1.05, hgt), uPal[6] * .7, smoothstep(.26, .46, lit));
    c = mix(c, uPal[3], smoothstep(.4, .58, lit));
    c = mix(c, uPal[4], smoothstep(.55, .76, lit));
    c = mix(c, uPal[5] * 1.12, smoothstep(.76, .97, lit) * (.4 + .6 * hgt));
    /* 上を向いた面には空の青がのり、日に近い縁は透けて光る */
    c += uPal[1] * max(n.y, 0.) * (1. - lit) * .5;
    c += uPal[4] * pow(1. - n.z, 3.) * exp(-sd * .7) * 1.1;
    /* 奥の層は空の色にかすみ、ばら色を帯びる */
    c = mix(c, mix(mix(uPal[1], uPal[2], .5) * 1.5, uPal[6], lit * .75), f * .66);
    c += uPal[4] * aT * .3 * lit;
    acc += T * a * c; T *= 1. - a;
    if (T < .02) break;
  }
  vec3 col = acc + T * sky;
  float t = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 9000.) * uPtr.w;
  col += uPal[4] * t * .07;
  return vec4(col, 1.);
}`,
  make: function (S) {
    var U = Math.min(S.W, S.H);
    var nl = Math.max(4, Math.min(6, Math.round(S.H / (U * 0.36))));
    var wt = 0, wind = 0;
    /* 指でわかせた雲。12 個を使い回す */
    var NT = 12, tp = new Float32Array(NT * 4), puffs = [], next = 0, last = {};
    for (var i = 0; i < NT; i++) puffs.push({ x: 0, y: 0, r: 0, R: 0, age: 99, life: 0, sd: 0 });
    function spawn(x, y, R) {
      var q = puffs[next]; next = (next + 1) % NT;
      q.x = x; q.y = y; q.R = R; q.r = R * 0.35; q.age = 0; q.life = S.rand(9, 14); q.sd = Math.random();
      return q;
    }
    return {
      frame: function (dt) {
        wind = 0.012 + S.k.wind * 0.11;       // p 座標で 1 秒に流れる量（手前の層）
        wt += wind * dt;
        var v = wind * (1 - 0.7 / (nl - 1)) * U * 0.5;   // 2 番目の層の速さ（px/秒）
        for (var i = 0; i < NT; i++) {
          var q = puffs[i], o = i * 4;
          q.age += dt; q.x += v * dt; q.y -= 3 * dt;
          var want = q.age > q.life ? 0 : q.R;
          q.r += (want - q.r) * Math.min(1, dt * (want ? 5 : 0.6));
          tp[o] = q.x; tp[o + 1] = q.y; tp[o + 2] = q.r; tp[o + 3] = q.sd;
        }
      },
      uniforms: function () { return { uNL: nl, uWT: wt, uTP: tp }; },
      down: function (p) { last[p.id] = spawn(p.x, p.y, U * 0.085); },
      drag: function (p) {
        var q = last[p.id];
        if (!q) return;
        /* 押したままなら大きくなり、動かすと跡に沿って次の雲がわく */
        if (Math.hypot(p.x - q.x, p.y - q.y) > q.R * 0.8) last[p.id] = spawn(p.x, p.y, U * S.rand(0.06, 0.095));
        else q.R = Math.min(U * 0.15, q.R + U * 0.0015);
      },
      up: function (p) { delete last[p.id]; }
    };
  }
});
