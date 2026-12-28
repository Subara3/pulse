/* FIBONACCI — ひまわりの花。花びらは シェーダー、種は光の層。種は黄金角ずつ回りながら中心で生まれ、外へ押し出される */
PULSE.piece('fibonacci', {
  /*     0 地      1 奥の葉    2 こげ茶    3 琥珀     4 黄       5 明るい黄  6 若い緑 */
  pal: ['#040602', '#12240e', '#40200a', '#d07a18', '#ffc21f', '#fff2bd', '#9cc63e'],
  look: { bloom: 0.7, thr: 0.74, grain: 0.035, vig: 0.44 },
  music: { mood: 'dawn', touch: 'pluck' },
  ctl: [
    { k: 'grow', label: 'GROW', v: 0.4 },
    { k: 'spin', label: 'SPIN', v: 0.35 },
    { k: 'wind', label: 'WIND', v: 0.45 }
  ],
  frag: `
uniform vec3 uHead;    // 花の中心 x, y と、種の円の半径（CSS px）
uniform float uRot;
/* 花びら 1 列。q は種の円の半径を 1 とした座標。色 × 不透明度, 不透明度 を返す */
vec4 petals(vec2 q, float n, float off, float len, float dim) {
  float r = length(q), a = atan(q.y, q.x) + off;
  float k = a / TAU * n, id = floor(k + .5);
  float rnd = h11(id * 1.37 + n * .11 + len);
  float t = (r - .84) / (len * (.8 + .4 * rnd));
  if (t <= 0. || t >= 1.) return vec4(0.);
  /* 根元は動かず、先ほど風で揺れる */
  float sway = (.05 + .22 * uK[2]) * sin(uT * (.45 + .5 * rnd) + id * 2.1) * t * t;
  float u = k - id + sway;
  float w = .58 * pow(sin(PI * pow(t, .6)), .75);
  float d = w - abs(u);
  float m = smoothstep(0., .06, d);
  vec3 c = mix(uPal[3], uPal[4], smoothstep(0., .7, t));
  c *= .5 + .5 * smoothstep(0., .34, d);                         // 縁は暗く、まん中は明るい
  c *= 1. - .35 * smoothstep(.07, 0., abs(u)) * (1. - t * .8);   // まん中の筋
  c *= .78 + .44 * rnd;
  c *= .22 + .78 * smoothstep(.9, 1.5, r);                       // 芯に近いところは影になる
  return vec4(c * dim, 1.) * m;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 q = (xy - uHead.xy) / uHead.z;
  float r = length(q);
  /* 奥でぼやけている葉と光 */
  vec3 bgc = vec3(0.);
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    vec2 o = vec2(sin(fi * 2.4 + uT * .031), cos(fi * 1.7 - uT * .023)) * vec2(1.5, .85);
    float d = length(p - o), rr = .34 + .16 * h11(fi + 3.);
    bgc += mix(uPal[1], uPal[6] * .22, h11(fi + 9.)) * smoothstep(rr, rr * .55, d) * .5;
  }
  /* 遠くに咲いている別の花（ぼやけて見える） */
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 o = (i == 0 ? vec2(-.84, -.6) : (i == 1 ? vec2(.82, .5) : vec2(-.72, .8))) * uRes / min(uRes.x, uRes.y) + .03 * vec2(sin(uT * .2 + fi), cos(uT * .17 + fi * 2.));
    float d = length(p - o), rr = i == 2 ? .2 : .3;
    bgc += uPal[4] * .2 * smoothstep(rr, rr * .5, d) * smoothstep(rr * .2, rr * .5, d) + uPal[2] * .25 * smoothstep(rr * .4, rr * .2, d);
  }
  vec4 b = petals(q, 34., uRot + PI / 34., .98, .42);
  vec4 m = petals(q, 21., uRot * 1. + .31, .86, .7);
  vec4 f = petals(q, 34., uRot, .72, 1.25);
  vec4 c = b;
  c = m + c * (1. - m.a);
  c = f + c * (1. - f.a);
  /* 種の下の台。縁には小さな花の輪が並ぶ */
  float hd = smoothstep(1.03, .99, r);
  float ring = smoothstep(.86, .97, r) * (.6 + .4 * sin(atan(q.y, q.x) * 89. + uRot * 89.));
  vec3 hc = uPal[2] * (.1 + .35 * r) + uPal[3] * ring * .22 + uPal[6] * .3 * exp(-r * r * 40.);
  hc += uPal[3] * .2 * uPtr.w * exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 9000.);
  c = vec4(hc, 1.) * hd + c * (1. - hd);
  c.rgb += bgc * (1. - c.a);
  return c;
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g;
    var CX = W / 2, CY = H / 2, R = Math.min(W, H) * (H > W ? 0.47 : 0.35);
    var N = Math.max(420, Math.min(1500, Math.round(Math.pow(R / 8.6, 2))));   // 画面にいる種の数
    var C = R / Math.sqrt(N);
    var GOLD = Math.PI * (3 - Math.sqrt(5));   // 黄金角
    var TAU = Math.PI * 2;
    var total = N, dev = 0, devHand = 0, rot = 0;
    var M = N + 2, lift = new Float32Array(M);   // 触ったところの明るさ（誕生番号で持つ）
    var holes = [], waves = [], col = [0, 0, 0], dark = [0.004, 0.003, 0.001];
    var pal = S.pal, uHead = [CX, CY, R];
    /* 花粉: 触ったところから舞い上がる。ふだんも少し漂っている */
    var PN = 260, px = new Float32Array(PN), py = new Float32Array(PN), pvx = new Float32Array(PN), pvy = new Float32Array(PN), pl = new Float32Array(PN), pi = 0;
    function pollen(x, y, sp) {
      var a = Math.random() * TAU, v = Math.random() * sp;
      px[pi] = x; py[pi] = y; pvx[pi] = Math.cos(a) * v; pvy[pi] = Math.sin(a) * v - sp * 0.3; pl[pi] = 0.6 + Math.random() * 0.4;
      pi = (pi + 1) % PN;
    }
    function hole(id) { for (var i = 0; i < holes.length; i++) if (holes[i].id === id && holes[i].on) return holes[i]; return null; }
    var HOLE = Math.max(70, R * 0.36), chime = 0;

    return {
      frame: function (dt) {
        var i, k, w, h;
        total += (0.6 + S.k.grow * 6) * dt;
        rot += dt * (0.004 + S.k.spin * 0.05);
        /* ときどき角度が黄金角からわずかにずれて、渦がほどけかけては戻る */
        var sw = Math.sin(S.t * 0.1), auto = 0.0011 * sw * sw * sw;
        var held = false;
        for (i = holes.length - 1; i >= 0; i--) {
          h = holes[i];
          h.e += ((h.on ? 1 : 0) - h.e) * Math.min(1, dt * (h.on ? 9 : 1.5));
          if (h.on) held = true; else if (h.e < 0.01) holes.splice(i, 1);
        }
        if (!held) devHand *= Math.exp(-dt * 0.6);
        dev += (devHand + auto - dev) * Math.min(1, dt * 3);
        for (i = waves.length - 1; i >= 0; i--) { waves[i].t += dt; if (waves[i].t > 1.1) waves.splice(i, 1); }
        var fall = Math.exp(-dt * 3);
        for (i = 0; i < M; i++) lift[i] *= fall;

        var top = Math.floor(total), frac = total - top;
        for (var a = N; a >= 0; a--) {
          var b = top - a, age = a + frac;
          var r = C * Math.sqrt(age + 0.3), f = r / R;
          var ang = (b * GOLD) % TAU - age * dev + rot;
          var x = CX + Math.cos(ang) * r, y = CY + Math.sin(ang) * r, lf = 0;
          /* 指の近くの種は押しのけられて穴があき、穴のふちの種が明るくふくらむ */
          for (k = 0; k < holes.length; k++) {
            h = holes[k];
            var dx = x - h.x, dy = y - h.y, d = Math.sqrt(dx * dx + dy * dy) + 0.01;
            if (d < HOLE * 1.8) {
              var push = d < HOLE ? (HOLE - d) + 16 * (d / HOLE) : 16 * Math.max(0, 1 - (d - HOLE) / (HOLE * 0.8));
              x += dx / d * push * h.e; y += dy / d * push * h.e;
              var nd = d + push * h.e, q = (nd - HOLE * h.e) / (HOLE * 0.3);
              lf = Math.max(lf, Math.exp(-q * q) * h.e);
            }
          }
          /* 押した所から輪が広がり、輪にかかった種が外へ押されて光る */
          for (k = 0; k < waves.length; k++) {
            w = waves[k];
            var ex = x - w.x, ey = y - w.y, ed = Math.sqrt(ex * ex + ey * ey) + 0.01;
            var band = (ed - 30 - w.t * R * 1.5) / 22;
            if (band > -3 && band < 3) {
              var amp = Math.exp(-band * band) * Math.max(0, 1 - w.t / 1.1);
              x += ex / ed * 9 * amp; y += ey / ed * 9 * amp;
              lf = Math.max(lf, amp * 0.7);
            }
          }
          var gi = ((b % M) + M) % M;
          if (lf > lift[gi]) lift[gi] = lf;
          lf = lift[gi];

          var edge = f < 0.93 ? 1 : Math.max(0, 1 - (f - 0.93) / 0.07);   // 縁では花びらの下にもぐる
          var rad = C * (0.41 + 0.2 * f) * Math.min(1, age / 8 + 0.15) * edge * (1 + lf * 0.6);
          if (rad < 0.4) continue;
          /* 21 本と 34 本の渦に沿って、明るさと色みの帯をつける */
          var b21 = 0.5 + 0.5 * Math.cos(TAU * (((b % 21) + 21) % 21) / 21), b34 = 0.5 + 0.5 * Math.cos(TAU * (((b % 34) + 34) % 34) / 34);
          /* 中心は若い緑、育つと琥珀、縁はこげ茶 */
          var c0 = f < 0.42 ? 6 : 3, c1 = f < 0.42 ? 3 : 2, tt = f < 0.42 ? f / 0.42 : (f - 0.42) / 0.58;
          tt = tt * tt * (3 - 2 * tt);
          var br = (0.34 + 1.05 * b21) * (c0 === 6 ? 0.8 : 1), wy = b34 * 0.4, hot = Math.min(1, lf * 1.3);
          for (k = 0; k < 3; k++) {
            var v = (pal[c0][k] + (pal[c1][k] - pal[c0][k]) * tt) * br;
            v += (pal[4][k] * 0.8 - v) * wy;
            col[k] = v + (pal[4][k] * 1.5 + pal[5][k] * 0.4 - v) * hot;
          }
          g.disc(x + rad * 0.3, y + rad * 0.42, rad * 1.08, dark, 0.6);
          g.disc(x, y, rad, col, 1);
          g.dot(x - rad * 0.3, y - rad * 0.34, rad * 0.45, pal[5], 0.1 + 0.3 * b21 + lf * 0.25);
        }

        /* 花粉 */
        if (Math.random() < dt * 9) { var pa = Math.random() * TAU, pr = Math.sqrt(Math.random()) * R * 1.5; pollen(CX + Math.cos(pa) * pr, CY + Math.sin(pa) * pr, 14); }
        for (k = 0; k < holes.length; k++) {
          h = holes[k];
          if (h.on && Math.random() < dt * 40) { var ha = Math.random() * TAU; pollen(h.x + Math.cos(ha) * HOLE, h.y + Math.sin(ha) * HOLE, 60); }
        }
        var wind = (S.k.wind - 0.2) * 30;
        for (i = 0; i < PN; i++) {
          if (pl[i] <= 0) continue;
          pl[i] -= dt * 0.28;
          pvx[i] += (wind * Math.sin(S.t * 0.3 + py[i] * 0.01) - pvx[i] * 0.8) * dt; pvy[i] += (-10 - pvy[i] * 0.8) * dt;
          px[i] += pvx[i] * dt; py[i] += pvy[i] * dt;
          var pa2 = Math.min(1, pl[i] * 3) * Math.min(1, (1 - pl[i]) * 8 + 0.2);
          g.dot(px[i], py[i], 2.2 + (i % 5) * 0.5, pal[i % 3 === 0 ? 5 : 4], 0.5 * pa2);
        }
        for (k = 0; k < holes.length; k++) g.dot(holes[k].x, holes[k].y, HOLE * 0.5, pal[3], 0.07 * holes[k].e);

        chime += dt;
        if (chime > 6) { chime = 0; S.ping(CX, CY, 0.25); }
        uHead[0] = CX; uHead[1] = CY; uHead[2] = R;
      },
      uniforms: function () { return { uHead: uHead, uRot: rot }; },
      down: function (p) {
        holes.push({ id: p.id, x: p.x, y: p.y, e: 0, on: true, dev0: devHand });
        if (holes.length > 6) holes.shift();
        waves.push({ x: p.x, y: p.y, t: 0 });
        if (waves.length > 4) waves.shift();
        for (var i = 0; i < 14; i++) pollen(p.x, p.y, 90);
      },
      drag: function (p) {
        var h = hole(p.id);
        if (!h) return;
        h.x = p.x; h.y = p.y;
        /* 横へ動かすと、種の角度がずれて渦がほどける */
        devHand = h.dev0 + (p.x - p.x0) / Math.max(320, W) * 0.014;
      },
      up: function (p) { var h = hole(p.id); if (h) h.on = false; }
    };
  }
});
