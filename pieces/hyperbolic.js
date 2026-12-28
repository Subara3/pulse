/* HYPERBOLIC — 円盤の中の双曲タイル張りを、奥から光を当てた色ガラスの窓として描く。折りたたみは シェーダー、視点の移動は JS */
PULSE.piece('hyperbolic', {
  pal: ['#06030c', '#150a28', '#35187a', '#8a2bb4', '#ea4c9c', '#ffb062', '#fff0d4'],
  look: { bloom: 0.9, thr: 0.7, grain: 0.035, vig: 0.3 },
  music: { mood: 'night', touch: 'bell' },
  ctl: [
    { k: 'drift', label: 'DRIFT', v: 0.4 },
    { k: 'tile', opts: ['SEVEN', 'FIVE', 'FOUR'] }
  ],
  frag: `
uniform vec4 uM;      // 視点: z → (a z + b) / (conj(b) z + conj(a)) の a, b
uniform vec4 uGeo;    // 角の数, 辺の円の中心まで, 辺の円の半径, 辺の中点まで
uniform vec3 uDisk;   // 円盤の中心 x, y と半径（CSS px）
uniform vec2 uLp;     // 窓の奥の灯り（円盤の座標）
uniform vec4 uPl[8];  // 光の輪: タイルの座標 x, y, 半径（双曲の距離）, 強さ
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 cdiv(vec2 a, vec2 b) { return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / dot(b, b); }
vec2 cj(vec2 a) { return vec2(a.x, -a.y); }
float hdist(vec2 a, vec2 b) {
  vec2 d = a - b;
  return acosh(1. + 2. * dot(d, d) / max((1. - dot(a, a)) * (1. - dot(b, b)), 1e-7));
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 zv = (xy - uDisk.xy) / uDisk.z;
  float r2 = dot(zv, zv), r = sqrt(r2);
  /* 円盤の外: 縁からもれる光 */
  float o = max(r - 1., 0.);
  vec3 halo = uPal[5] * .7 * exp(-o * 16.) + uPal[4] * .16 * exp(-o * 5.5) + uPal[2] * .2 * exp(-o * 2.4);
  if (r2 >= 1.) return vec4(halo, 0.);

  vec2 a = uM.xy, b = uM.zw;
  vec2 z = cdiv(cmul(cj(a), zv) - b, a - cmul(cj(b), zv));
  float np = uGeo.x, sec = TAU / np, D = uGeo.y, rho = uGeo.z, mid = uGeo.w;
  /* 中央のタイルへ折りたたむ。回した数を覚えておき、あとで逆にたどってタイルの中心を求める */
  int ks[22]; int n = 0, ni = 0;
  for (int i = 0; i < 22; i++) {
    float k = floor(atan(z.y, z.x) / sec + .5);
    z = rot(k * sec) * z;
    ks[i] = int(k); n = i + 1;
    vec2 dz = z - vec2(D, 0.); float d2 = dot(dz, dz);
    if (d2 >= rho * rho) break;
    z = vec2(D, 0.) + dz * (rho * rho / d2);
    ni = i + 1;
  }
  vec2 w = vec2(0.);
  for (int j = n - 1; j >= 0; j--) {
    if (j < ni) { vec2 dz = w - vec2(D, 0.); w = vec2(D, 0.) + dz * (rho * rho / dot(dz, dz)); }
    w = rot(-float(ks[j]) * sec) * w;
  }
  vec2 cv = cdiv(cmul(a, w) + b, cmul(cj(b), w) + cj(a));   // タイルの中心（画面の円盤の座標）

  float sc = uDisk.z * (1. - r2) / max(1. - dot(z, z), 1e-4);   // 中央のタイルの 1 が画面で何 px か
  float ts = sc * mid * 2.;                                      // このタイルの画面での大きさ
  float rr = length(z), ang = atan(abs(z.y), z.x), ha = PI / np;
  float dE = (length(z - vec2(D, 0.)) - rho) * sc;
  float dF = min(abs(z.y), rr * sin(max(ha - ang, 0.))) * sc;   // 面の境目まで
  float chk = mod(float(ni) + (z.y < 0. ? 1. : 0.), 2.);
  chk = mix(.5, chk, smoothstep(0., 1.3, dF));

  /* ガラスの色はタイル 1 枚ごとに決まり、場所と時間でゆっくり移ろう */
  float u1 = n2(cv * 2.3 + vec2(uT * .05, -uT * .035));
  float u2 = n2(cv * 4.6 - vec2(uT * .03, uT * .045) + 7.3);
  vec3 glass = mix(uPal[2], uPal[3], smoothstep(.2, .7, u1));
  glass = mix(glass, uPal[4], smoothstep(.5, .82, u2) * .9);
  vec3 c = glass * mix(.3, 1.05, chk);
  /* 真ん中に星、その芯に金の玉 */
  float t = ang / ha;
  float star = rr - mid * mix(.8, .3, t);
  float sm = smoothstep(1., -1., star * sc);
  vec3 sg = mix(uPal[4], uPal[5], smoothstep(.3, .75, u1 * .6 + u2 * .5));
  c = mix(c, sg * mix(.42, 1.25, 1. - chk), sm);
  float boss = smoothstep(1., -1., (rr - mid * .17) * sc);
  c = mix(c, uPal[5] * 1.5 + uPal[6] * .9, boss);
  /* 鉛の桟 */
  float lw = clamp(ts * .03, .5, 2.2);
  float lead = smoothstep(lw * .5, lw * .5 + 1.1, dE);
  lead *= mix(1., smoothstep(lw * .25, lw * .25 + 1., abs(star * sc)), .85);
  lead *= mix(.55, 1., smoothstep(.2, 1.2, dF));
  /* 奥の灯りと、ガラスのむら */
  vec2 dl = zv - uLp;
  float back = .34 + .95 * exp(-dot(dl, dl) * 2.8);
  float mott = .78 + .44 * fbm2(xy * .011 + cv * 9.);
  float dome = .7 + .3 * smoothstep(0., ts * .3, dE);
  c *= back * mott * dome;
  /* 触ったところから、タイルを 1 枚ずつ渡っていく光 */
  float g = 0.;
  for (int i = 0; i < 8; i++) {
    vec4 q = uPl[i];
    if (q.w <= 0.) continue;
    float dh = hdist(w, q.xy), e = (dh - q.z) / .62, k = exp(-e * e);
    if (e < 0.) k = max(k, .1);
    g = max(g, k * q.w);
  }
  c += uPal[5] * g * .55 * mix(.35, 1., chk) * dome + c * g * 1.1;
  c *= lead;
  /* 縁では桟が見分けられなくなり、金色の光にとけていく */
  float fine = smoothstep(2.5, 9., ts);
  vec3 rim = mix(uPal[4], uPal[5], .55) * (.5 + .5 * back) + uPal[5] * g * .6;
  c = mix(rim, c, fine);
  c += uPal[5] * pow(r, 28.) * .5;
  float edge = smoothstep(0., 1.5, (1. - r) * uDisk.z);
  return vec4(mix(halo, c, edge), edge);
}`,
  make: function (S) {
    var W = S.W, H = S.H, R = 0.39 * Math.hypot(W, H);
    var PQ = [[7, 3], [5, 4], [4, 5]];
    var geo = new Float32Array(4), disk = new Float32Array([W / 2, H / 2, R]), um = new Float32Array(4);
    var pl = new Float32Array(32), lp = new Float32Array(2);
    var M = [1, 0, 0, 0];            // a.re, a.im, b.re, b.im
    var mid = 0.3, gam = [], pulses = [], vx = 0, vy = 0, grab = -1, chime = 0;

    function setup(idx) {
      var p = PQ[idx][0], q = PQ[idx][1];
      var rin = Math.acosh(Math.cos(Math.PI / q) / Math.sin(Math.PI / p));
      mid = Math.tanh(rin / 2);
      geo[0] = p; geo[1] = (mid + 1 / mid) / 2; geo[2] = (1 / mid - mid) / 2; geo[3] = mid;
      /* 辺の中点のまわりの半回転。これを掛けてもタイルの並びは変わらない */
      gam = [];
      for (var k = 0; k < p; k++) {
        var th = k * 2 * Math.PI / p, px = mid * Math.cos(th), py = mid * Math.sin(th), den = 1 - mid * mid;
        gam.push([0, (1 + mid * mid) / den, 2 * py / den, -2 * px / den]);
      }
      M = [1, 0, 0.12, 0.05]; norm();
      pulses.length = 0;
    }
    function mul(A, B) {
      return [A[0] * B[0] - A[1] * B[1] + A[2] * B[2] + A[3] * B[3], A[0] * B[1] + A[1] * B[0] - A[2] * B[3] + A[3] * B[2],
              A[0] * B[2] - A[1] * B[3] + A[2] * B[0] + A[3] * B[1], A[0] * B[3] + A[1] * B[2] - A[2] * B[1] + A[3] * B[0]];
    }
    function norm() {
      var s = Math.sqrt(Math.max(1e-12, M[0] * M[0] + M[1] * M[1] - M[2] * M[2] - M[3] * M[3]));
      M[0] /= s; M[1] /= s; M[2] /= s; M[3] /= s;
    }
    /* 円盤の平行移動 z → (z + v) / (conj(v) z + 1) を左から掛ける */
    function shift(x, y) { M = mul([1, 0, x, y], M); norm(); }
    function apply(A, x, y) {   // (a z + b) / (conj(b) z + conj(a))
      var nr = A[0] * x - A[1] * y + A[2], nim = A[0] * y + A[1] * x + A[3];
      var dr = A[2] * x + A[3] * y + A[0], di = A[2] * y - A[3] * x - A[1], d2 = dr * dr + di * di;
      return [(nr * dr + nim * di) / d2, (nim * dr - nr * di) / d2];
    }
    function toTile(x, y) { return apply([M[0], -M[1], -M[2], -M[3]], x, y); }
    function off(A) { return (A[2] * A[2] + A[3] * A[3]) / (A[0] * A[0] + A[1] * A[1]); }
    /* 視点が中央のタイルから離れたら、となりのタイルを中央に呼び替える（数値が壊れないように） */
    function recenter() {
      for (var it = 0; it < 6; it++) {
        var best = off(M), bk = -1, bm = null;
        for (var k = 0; k < gam.length; k++) {
          var N = mul(M, gam[k]), o = off(N);
          if (o < best - 1e-9) { best = o; bk = k; bm = N; }
        }
        if (bk < 0) return;
        M = bm; norm();
        for (var i = 0; i < pulses.length; i++) { var q = apply(gam[bk], pulses[i].x, pulses[i].y); pulses[i].x = q[0]; pulses[i].y = q[1]; }
      }
    }
    function toDisk(x, y) {
      var ux = (x - W / 2) / R, uy = (y - H / 2) / R, l = Math.hypot(ux, uy);
      if (l > 0.94) { ux *= 0.94 / l; uy *= 0.94 / l; }
      return [ux, uy];
    }
    function pulse(x, y, rad, life, held) {
      var u = toDisk(x, y), t = toTile(u[0], u[1]);
      pulses.push({ x: t[0], y: t[1], rad: rad, life: life, held: held });
      if (pulses.length > 8) pulses.shift();
    }
    setup(S.k.tile | 0);

    return {
      frame: function (dt) {
        var sp = 0.015 + S.k.drift * 0.085, th = S.t * 0.045 + 0.6;
        if (grab < 0) {
          var k = Math.min(1, dt * 0.7);
          vx += (Math.cos(th) * sp - vx) * k; vy += (Math.sin(th) * sp * 0.8 - vy) * k;
          shift(vx * dt, vy * dt);
        }
        recenter();
        for (var i = pulses.length - 1; i >= 0; i--) {
          var p = pulses[i];
          if (p.held != null) continue;
          p.rad += dt * 1.5; p.life -= dt * 0.3;
          if (p.life <= 0) pulses.splice(i, 1);
        }
        lp[0] = Math.sin(S.t * 0.11) * 0.42 * W / (2 * R) + Math.sin(S.t * 0.05 + 2) * 0.12;
        lp[1] = Math.sin(S.t * 0.083 + 1.1) * 0.5 * H / (2 * R);
        chime += dt;
        if (chime > 13) { chime = 0; S.ping(W / 2 + lp[0] * R, H / 2 + lp[1] * R, 0.22); }
      },
      uniforms: function () {
        um[0] = M[0]; um[1] = M[1]; um[2] = M[2]; um[3] = M[3];
        pl.fill(0);
        for (var i = 0; i < pulses.length; i++) { var p = pulses[i]; pl[i * 4] = p.x; pl[i * 4 + 1] = p.y; pl[i * 4 + 2] = p.rad; pl[i * 4 + 3] = Math.min(1, p.life); }
        return { uM: um, uGeo: geo, uDisk: disk, uLp: lp, uPl: pl };
      },
      down: function (p) {
        pulse(p.x, p.y, 0, 1, p.id);
        pulse(p.x, p.y, 0.4, 0.9, null);
        if (grab < 0) { grab = p.id; vx = vy = 0; }
      },
      /* つかんだ場所が指についてくるように、円盤ごと動かす */
      drag: function (p) {
        if (p.id !== grab) return;
        var u = toDisk(p.px, p.py), v = toDisk(p.x, p.y);
        shift(-u[0], -u[1]); shift(v[0], v[1]);
        vx = Math.max(-0.9, Math.min(0.9, p.vx / R * 0.6)); vy = Math.max(-0.9, Math.min(0.9, p.vy / R * 0.6));
      },
      up: function (p) {
        for (var i = 0; i < pulses.length; i++) if (pulses[i].held === p.id) { pulses[i].held = null; pulses[i].life = 1.1; }
        if (p.id === grab) grab = -1;
      },
      set: function (k, v) { if (k === 'tile') setup(v | 0); }
    };
  }
});
