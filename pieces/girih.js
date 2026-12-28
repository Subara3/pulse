/* GIRIH — イスラムの幾何学模様。多角形の辺の中点から伸びる 2 本の線を シェーダー で解き、金の組紐と釉薬のタイルとして描く */
PULSE.piece('girih', {
  pal: ['#03040c', '#0a1648', '#1c46c8', '#19b3ae', '#e8a92c', '#fff1d0', '#8a2433'],
  look: { bloom: 0.9, thr: 0.74, grain: 0.03, vig: 0.36 },
  music: { mood: 'glass', touch: 'chime' },
  bg: 'flat',
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.45 },
    { k: 'size', label: 'SIZE', v: 0.45 },
    { k: 'tiling', opts: ['EIGHT', 'SIX', 'THREE'] }
  ],
  frag: `
uniform vec4 uB[16];     // 星をとがらせる場所: x, y（床の座標）, 半径, 強さ
uniform vec2 uPan;       // 床の流れ
uniform float uS;        // 多角形の大きさ
uniform vec2 uWave;      // 角度の波: 時刻, 向き
uniform vec3 uLamp;      // 床の上を巡る灯り: x, y, 高さ

/* 線が辺となす角（x）と、触った光の強さ（y） */
vec2 theta(vec2 m) {
  float L = max(uRes.x, uRes.y), ca = cos(uWave.y), sa = sin(uWave.y);
  vec2 r = vec2(m.x * ca + m.y * sa, -m.x * sa + m.y * ca) / L;
  float w = .88 + .27 * sin(r.x * 6. - uWave.x * .55) + .07 * sin(r.y * 9. + uWave.x * .31);
  float b = 0.;
  for (int i = 0; i < 16; i++) {
    vec4 q = uB[i];
    if (q.w <= 0.) continue;
    vec2 d = m - q.xy;
    b += q.w * exp(-dot(d, d) / (q.z * q.z));
  }
  b = min(b, 1.);
  return vec2(mix(w, 1.43, b), b);
}

vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 x = xy + uPan;
  /* どの多角形の中か: c=中心 n=辺の数 ap=中心から辺まで a0=辺の中点の向き ty=0 大きい星 / 1 小さい星 */
  vec2 c; float n, ap, a0, ty = 0.;
  if (uK[2] < .5) {
    /* 正八角形と正方形 */
    vec2 g = floor(x / uS + .5) * uS, d = abs(x - g);
    if ((d.x + d.y) * .70710678 <= uS * .5) { c = g; n = 8.; ap = uS * .5; a0 = 0.; }
    else { c = (floor(x / uS) + .5) * uS; n = 4.; ap = uS * .20710678; a0 = PI * .25; ty = 1.; }
  } else {
    float D = uS * (uK[2] < 1.5 ? .82 : 1.);
    vec2 r = vec2(1., 1.7320508) * D, h = r * .5;
    vec2 a = mod(x, r) - h, b = mod(x - h, r) - h;
    vec2 gv = dot(a, a) < dot(b, b) ? a : b;
    c = x - gv;
    if (uK[2] < 1.5) { n = 6.; ap = D * .5; a0 = 0.; }       // 正六角形だけ
    else {
      /* 正六角形と正三角形 */
      float bb = D * .5, k = floor((atan(gv.y, gv.x) - PI / 6.) / (PI / 3.) + .5), al = PI / 6. + k * PI / 3.;
      vec2 e = vec2(cos(al), sin(al));
      if (dot(gv, e) <= bb * .8660254) { n = 6.; ap = bb * .8660254; a0 = PI / 6.; }
      else { c += e * bb * 1.1547005; n = 3.; ap = bb * .2886751; a0 = al + PI; ty = 1.; }
    }
  }
  /* 辺 1 本ぶんの扇形に折りたたむ。q.x は辺へ向かう向き、s は扇形のどちら側か */
  vec2 l = x - c;
  float sa = TAU / n, ak = a0 + floor((atan(l.y, l.x) - a0) / sa + .5) * sa;
  vec2 e = vec2(cos(ak), sin(ak)), f = vec2(-e.y, e.x);
  vec2 q = vec2(dot(l, e), dot(l, f));
  float s = q.y < 0. ? -1. : 1.;
  q.y = abs(q.y);
  float ak2 = ak + s * sa, av = ak + s * sa * .5;
  vec2 m1 = c + ap * e, m2 = c + ap * vec2(cos(ak2), sin(ak2));
  vec2 t1 = theta(m1), t2 = theta(m2);
  float th = .5 * (t1.x + t2.x);
  vec2 nr = vec2(cos(th), sin(th));
  float dl = dot(q - vec2(ap, 0.), nr);                           // 自分の側の線。負なら星の内側
  float d2 = dot(vec2(q.x, -q.y) - vec2(ap, 0.), nr);             // 辺の中点で交わる、向こう側の線
  float hw = uS * .036;

  /* 1 枚ずつ手で割ったタイル: 星は多角形ごと、残りは頂点ごとに 1 枚 */
  vec2 vp = c + ap / cos(PI / n) * vec2(cos(av), sin(av));
  bool star = dl < 0.;
  vec2 ref = star ? c : vp;
  vec2 id = floor(ref / uS * 6. + .5);
  vec2 hh = h22(id + (star ? ty * 31. + 7. : 0.));
  float gl = theta(ref).y;

  vec3 Ld = vec3(uLamp.xy - xy, uLamp.z);
  float att = 1. / (1. + dot(Ld.xy, Ld.xy) / (uLamp.z * uLamp.z * 3.2));
  vec3 L = normalize(Ld), Hv = normalize(L + vec3(0., 0., 1.));
  vec3 L0 = normalize(vec3(-.45, -.55, .7));

  /* タイルの面 */
  float sd = min(abs(dl), abs(d2)) - hw;
  vec3 alb; float inner = 0.;
  if (star) {
    float sc = n > 5. ? .52 : .0;
    float di = dot(q - vec2(ap * sc, 0.), nr);                     // 内側の小さな星
    inner = di;
    if (ty < .5) {
      alb = mix(uPal[2], uPal[1], .25 + .3 * hh.x);
      if (di < 0.) alb = mix(uPal[3], uPal[2], .15 + .25 * hh.y);
      if (length(l) < ap * .13) alb = uPal[6];
    } else {
      alb = mix(uPal[3], uPal[5], .08 + .2 * hh.x);
      if (length(l) < ap * .32) alb = uPal[6];
    }
  } else {
    alb = mix(uPal[1], uPal[0], .05 + .4 * hh.x) * 1.25;
  }
  alb *= .82 + .3 * n2(x * .06) + .12 * (hh.y - .5);
  vec2 tilt = (hh - .5) * .5;
  vec3 N = normalize(vec3(tilt, 1.));
  float df = max(dot(N, L), 0.) * att * .95 + max(dot(N, L0), 0.) * .3;
  float sp = pow(max(dot(N, Hv), 0.), 140.) * att;
  vec3 col = alb * (.07 + df) + uPal[5] * sp * .5;
  /* 目地: 星の中の境目と、組紐のきわの影 */
  if (star && n > 5.) col *= mix(.25, 1., smoothstep(.4, 2.2, abs(inner)));
  col *= mix(.3, 1., smoothstep(0., hw * 1.5, sd));
  col += (alb * .8 + uPal[4] * .05) * gl * gl;

  /* 組紐: 辺の中点では、扇形の左回り側が上を通る */
  float dS = s > 0. ? (abs(dl) < hw ? dl : d2) : (abs(d2) < hw ? d2 : dl);
  bool mine = s > 0. ? abs(dl) < hw : abs(d2) >= hw;
  if (abs(dS) < hw) {
    float u = dS / hw;
    vec2 nl = mine ? nr : vec2(nr.x, -nr.y);
    vec2 nw = e * nl.x + f * (s * nl.y);
    vec3 Ns = normalize(vec3(nw * u * 1.25, 1.));
    float dfs = max(dot(Ns, L), 0.) * att * 1.05 + max(dot(Ns, L0), 0.) * .34;
    float sps = pow(max(dot(Ns, Hv), 0.), 26.) * att;
    float g = .5 * (t1.y + t2.y);
    vec3 cs = uPal[4] * (.1 + dfs) + uPal[5] * sps * 1.1;
    cs *= 1. - .55 * smoothstep(.62, .95, abs(u));                 // 縁の彫り
    cs *= 1. - .25 * smoothstep(.16, .04, abs(u));                 // 真ん中の溝
    cs += (uPal[4] * .9 + uPal[5] * .35) * g * (1. - u * u);
    /* 下をくぐる側は、上の紐の影に入る */
    float od = s > 0. ? (mine ? 9e9 : abs(dl)) : (mine ? abs(d2) : 9e9);
    cs *= mix(.35, 1., smoothstep(hw, hw * 1.9, od));
    col = cs;
  }
  return vec4(col, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H;
    var blooms = [], hold = {}, last = {}, ub = new Float32Array(64), lamp = new Float32Array(3);
    var panX = S.rand(0, 4000), panY = S.rand(0, 4000), wt = S.rand(0, 40), wa = 0.6, autoT = 1.2, size = 100;
    function cell() { size = Math.max(105, Math.min(230, Math.min(W, H) / 3.3)) * (0.62 + S.k.size * 0.85); }
    function add(x, y, r, amp, slow) {
      var b = { x: x + panX, y: y + panY, r: r, amp: amp, age: 0, hold: false, tau: slow ? 2.6 : 1.7 };
      blooms.push(b);
      return b;
    }
    /* 0.18 秒で立ち上がり、ゆっくり引く */
    function env(b) {
      if (b.age < 0.18) { var u = b.age / 0.18; return u * u * (3 - 2 * u); }
      return Math.exp(-(b.age - 0.18) / b.tau);
    }
    cell();
    /* 開いたときから、いくつかの星がとがっている */
    for (var i = 0; i < 3; i++) { var b0 = add(S.rand(0.1, 0.9) * W, S.rand(0.1, 0.9) * H, size * 1.5, 0.55, true); b0.age = S.rand(0.2, 2.5); }
    return {
      frame: function (dt) {
        cell();
        var v = 0.25 + S.k.speed * 1.5, k, b;
        wt += dt * v; wa += dt * v * 0.02;
        panX += dt * v * 7; panY += dt * v * 3.5;
        /* 放っておいても、ときどきどこかの星がひとりでにとがる */
        autoT -= dt * v;
        if (autoT <= 0) {
          autoT = 3 + Math.random() * 3;
          var ax = W * (0.12 + Math.random() * 0.76), ay = H * (0.12 + Math.random() * 0.76);
          add(ax, ay, size * 1.6, 0.6, true);
          S.ping(ax, ay, 0.22);
        }
        for (k = blooms.length - 1; k >= 0; k--) {
          b = blooms[k];
          if (b.hold) { b.age = Math.min(b.age + dt, 0.18); continue; }
          b.age += dt;
          if (b.age > 0.18 && env(b) * b.amp < 0.012) blooms.splice(k, 1);
        }
        /* 16 個を超えたら、いちばん弱いものから外す */
        while (blooms.length > 16) {
          var wi = 0, wv = 9;
          for (k = 0; k < blooms.length; k++) { var e = blooms[k].hold ? 9 : env(blooms[k]) * blooms[k].amp; if (e < wv) { wv = e; wi = k; } }
          blooms.splice(wi, 1);
        }
        lamp[0] = W * 0.5 + Math.sin(S.t * 0.11 + 0.4) * W * 0.38 + Math.sin(S.t * 0.063 + 2) * W * 0.1;
        lamp[1] = H * 0.5 + Math.sin(S.t * 0.087 + 1.9) * H * 0.36;
        lamp[2] = Math.min(W, H) * 0.5;
      },
      uniforms: function () {
        ub.fill(0);
        for (var k = 0; k < blooms.length && k < 16; k++) {
          var b = blooms[k];
          ub[k * 4] = b.x; ub[k * 4 + 1] = b.y; ub[k * 4 + 2] = b.r; ub[k * 4 + 3] = env(b) * b.amp;
        }
        return { uB: ub, uPan: [panX, panY], uS: size, uWave: [wt, wa], uLamp: lamp };
      },
      down: function (p) {
        var b = add(p.x, p.y, size * 1.25, 1, false);
        b.hold = true; hold[p.id] = b; last[p.id] = { x: p.x, y: p.y };
      },
      drag: function (p) {
        var b = hold[p.id], l = last[p.id];
        if (b) { b.x = p.x + panX; b.y = p.y + panY; }
        if (!l || Math.hypot(p.x - l.x, p.y - l.y) < size * 0.42) return;
        add(l.x, l.y, size * 0.85, 0.9, false).age = 0.18;
        l.x = p.x; l.y = p.y;
      },
      up: function (p) {
        var b = hold[p.id];
        if (b) { b.hold = false; b.age = 0.18; }
        delete hold[p.id]; delete last[p.id];
      }
    };
  }
});
