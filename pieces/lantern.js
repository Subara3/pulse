/* LANTERN — 夜の川を流れる灯籠。水面の波は GPU の上で解き、灯りの届きかたも GPU で 1 枚の明るさの地図にする。
   水面は波の傾きでその地図を映し、灯籠の本体は 2D キャンバスに箱として描く */
(function () {
  var HEAD = `
uniform float uInit;
uniform vec4 uFlow;      // 流れの向き x, y / 速さ（px/秒）
uniform vec4 uRock[4];   // x, y, 半径, 形の種
uniform vec4 uL[40];     // 灯籠: x, y, 大きさ, 色の番号 + 明るさ
uniform vec4 uDrop[8];   // 波のもと: x, y, 半径, 深さ
float unit() { return min(uRes.x, uRes.y) / 720.; }
`;
  PULSE.piece('lantern', {
    pal: ['#04040a', '#0f1738', '#ff8a2a', '#ffd58a', '#e23e3a', '#9fd4ff', '#c8d4ff'],
    look: { bloom: 0.95, thr: 0.6, grain: 0.035, vig: 0.4, emit: 0.9 },
    music: { mood: 'night', touch: 'bell' },
    ink: true,
    ctl: [
      { k: 'flow', label: 'FLOW', v: 0.45 },
      { k: 'count', label: 'COUNT', v: 0.55 }
    ],
    sims: [{
      /* 水面の波: r=高さ g=速さ。流れに乗って下流へ運ばれる */
      name: 'w', scale: 0.5, max: 560, steps: 2,
      frag: HEAD + `
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  if (uInit > .5) return vec4(0.);
  vec2 c0 = uv - uFlow.xy * uFlow.z * .55 / 120. / uRes, e = uPx;
  vec4 s = texture(uSelf, c0);
  float n = texture(uSelf, c0 + vec2(e.x, 0.)).r + texture(uSelf, c0 - vec2(e.x, 0.)).r
          + texture(uSelf, c0 + vec2(0., e.y)).r + texture(uSelf, c0 - vec2(0., e.y)).r;
  float d = texture(uSelf, c0 + e).r + texture(uSelf, c0 - e).r
          + texture(uSelf, c0 + vec2(e.x, -e.y)).r + texture(uSelf, c0 + vec2(-e.x, e.y)).r;
  float v = (s.g + (n * .2 + d * .05 - s.r) * 1.3) * .986;
  float h = s.r + v;
  for (int i = 0; i < 8; i++) {
    vec4 dr = uDrop[i];
    if (dr.w == 0.) continue;
    float q = length(xy - dr.xy) / dr.z;
    if (q < 1.) h -= dr.w * (cos(q * PI) + 1.) * .5;
  }
  /* 岩に当たった流れは、岩の前で小さく波立つ */
  for (int i = 0; i < 4; i++) {
    vec4 rk = uRock[i];
    if (rk.z < 1.) continue;
    vec2 dv = xy - rk.xy;
    float r = length(dv), k = smoothstep(rk.z * .8, rk.z * 1.1, r);
    h = h * k + .016 * sin(uT * 5.3 + float(i) * 2.) * exp(-pow((r - rk.z * 1.25) / (rk.z * .3), 2.)) * sat(.3 - dot(dv, uFlow.xy) / r);
    v *= k;
  }
  return vec4(h, v, 0., 1.);
}`
    }, {
      /* 灯りの地図: rgb=水に映る灯りの色（まわりの明かり + 手前へ伸びる映りこみ） a=明かりの強さ */
      name: 'l', scale: 0.25, max: 360,
      frag: HEAD + `
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec3 col = vec3(0.);
  float a = 0.;
  for (int i = 0; i < 40; i++) {
    vec4 L = uL[i];
    if (L.z <= 0.) continue;
    vec2 d = xy - L.xy;
    float s = L.z, kd = floor(L.w), on = fract(L.w) / .9;
    float pool = exp(-dot(d, d) / (s * s * 13.));
    float st = exp(-d.x * d.x / (s * s * .55)) * smoothstep(0., s * .7, d.y) * exp(-d.y / (s * 6.));
    vec3 k = kd < .5 ? uPal[2] : kd < 1.5 ? uPal[4] : uPal[5];
    col += k * (pool * .42 + st) * on;
    a += pool * on;
  }
  return vec4(col, a);
}`
    }],
    frag: HEAD + `
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float u = unit();
  vec2 fl = uFlow.xy, pf = abs(vec2(fl.y, fl.x));
  float sa = dot(xy, fl) / u, lat = dot(xy, pf), wd = dot(uRes, pf);
  /* 波の傾き: GPU の波 + 流れに乗って動く細かいさざ波 */
  vec2 e = 1.4 / vec2(textureSize(u_w, 0));
  vec2 g = vec2(texture(u_w, uv + vec2(e.x, 0.)).r - texture(u_w, uv - vec2(e.x, 0.)).r,
                texture(u_w, uv + vec2(0., e.y)).r - texture(u_w, uv - vec2(0., e.y)).r);
  vec2 q = xy / u - fl * uT * uFlow.z / u * .7;
  vec2 wn = vec2(sn2(q * .011 + vec2(uT * .1, 0.)), sn2(q * .011 + vec2(5.2, uT * .09))) * .011
          + vec2(sn2(q * .04 + uT * .22), sn2(q * .04 + 9. - uT * .2)) * .0045;
  vec2 n = g * 2.6 + wn;
  /* 夜の川: 流れに沿った筋がうっすら見える */
  float band = fbm2(vec2(sa * .0045 - uT * uFlow.z / u * .0032, lat / u * .028));
  vec3 c = mix(uPal[0], uPal[1], .12 + .75 * band * band);
  c += uPal[6] * pow(max(dot(n, vec2(.5, -.86)), 0.) * 26., 2.) * .02;
  /* 灯りの映りこみは、波の傾きでちぎれる */
  vec4 L = texture(u_l, uv + n * 1900. * u / uRes);
  vec2 el = 1. / vec2(textureSize(u_l, 0));
  vec2 gl = vec2(texture(u_l, uv + vec2(el.x, 0.)).a - texture(u_l, uv - vec2(el.x, 0.)).a,
                 texture(u_l, uv + vec2(0., el.y)).a - texture(u_l, uv - vec2(0., el.y)).a);
  float sl = max(dot(n, gl / (length(gl) + 1e-4)), 0.);
  vec3 lc = L.rgb / (.25 + L.a);
  c += L.rgb * (.5 + .5 * band) + lc * sat(L.a * 1.4) * (pow(sl * 34., 2.) * .5 + sl * 5.);
  /* 岸 */
  float bk = .05 + .028 * sn2(vec2(sa * .004, 1.)) + .01 * sn2(vec2(sa * .017, 4.));
  float bk2 = .05 + .028 * sn2(vec2(sa * .0035, 7.)) + .01 * sn2(vec2(sa * .019, 2.));
  float edge = min(lat - wd * bk, wd * (1. - bk2) - lat) / u;
  vec3 gr = uPal[0] * (.6 + .8 * n2(xy / u * .2)) + lc * sat(L.a) * .06;
  c += (uPal[6] * .03 + lc * sat(L.a * 2.) * .5) * exp(-abs(edge) / 3.) * (.5 + .5 * sin(sa * .12 + uT * 1.3));
  c = mix(c, gr, smoothstep(1.5, -1.5, edge));
  /* 岩: 暗い影。灯籠が近づくと縁が照らされる */
  for (int i = 0; i < 4; i++) {
    vec4 rk = uRock[i];
    if (rk.z < 1.) continue;
    vec2 d = xy - rk.xy;
    float r = length(d);
    vec2 nr = d / max(r, 1e-3);
    float rr = rk.z * (1. + .14 * sn2(nr * .9 + rk.w) + .05 * sn2(nr * 2.4 + rk.w));
    float inside = smoothstep(rr + 1.2, rr - 1.2, r);
    float fc = voro(d / rk.z * 1.6 + rk.w).z;
    vec3 rc = uPal[0] * (.7 + fc) + uPal[1] * .25 * fc * sat(-nr.y)
            + lc * sat(L.a * 1.6) * (.1 + .5 * fc) * smoothstep(.3, 1., r / rr) * max(dot(nr, gl / (length(gl) + 1e-4)), 0.);
    c = mix(c, rc, inside);
    c += (uPal[6] * .05 + lc * sat(L.a * 2.) * .6) * exp(-abs(r - rr) / (2.5 * u)) * (.6 + .4 * sin(atan(d.y, d.x) * 9. + uT * 2.));
  }
  c += uPal[5] * exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / (9000. * u * u)) * uPtr.w * .05;
  return vec4(c, 1.);
}`,
    make: function (S) {
      var W = S.W, H = S.H, c = S.c, g = S.g, unit = Math.min(W, H) / 720, wide = W >= H;
      var Ln = wide ? W : H, Wd = wide ? H : W, mg = Wd * 0.1;
      var flowU = new Float32Array(4), rockU = new Float32Array(16), LU = new Float32Array(160);
      var drops = new Float32Array(32), dropOut = new Float32Array(32), nd = 0;
      function drop(x, y, r, pw) { if (nd < 8) { drops.set([x, y, r, pw], nd * 4); nd++; } }
      /* 川は「流れの向き a」と「横切る向き b」で考える。縦長の画面では上から下へ流す */
      function X(a, b) { return wide ? a : b; }
      function Y(a, b) { return wide ? b : a; }
      var rocks = [], i, k;
      for (i = 0; i < 3; i++) {
        rocks.push({ a: Ln * (0.2 + 0.3 * i + S.rand(-0.04, 0.04)), b: Wd * ([0.36, 0.68, 0.4][i] + S.rand(-0.06, 0.06)), R: S.rand(30, 46) * unit, seed: S.rand(0, 40) });
        rockU.set([X(rocks[i].a, rocks[i].b), Y(rocks[i].a, rocks[i].b), rocks[i].R, rocks[i].seed], i * 4);
      }
      /* 指が起こす流れ（粗い格子） */
      var CS = 48, FW = Math.ceil(W / CS) + 1, FH = Math.ceil(H / CS) + 1, fu = new Float32Array(FW * FH), fv = new Float32Array(FW * FH);
      function cell(x, y) { return Math.max(0, Math.min(FW - 1, Math.round(x / CS))) + Math.max(0, Math.min(FH - 1, Math.round(y / CS))) * FW; }
      var out = { a: 0, b: 0, spin: 0 };
      function speed() { return Ln * (0.028 + S.k.flow * 0.06); }
      /* 岩をよけて流れ、岩のうしろに 2 つの渦ができる */
      function flow(a, b) {
        var lb = b / Wd * 2 - 1, U = speed() * (1 - 0.45 * lb * lb * lb * lb), ua = U, ub = 0, spin = 0;
        for (var j = 0; j < rocks.length; j++) {
          var r = rocks[j], da = a - r.a, db = b - r.b, r2 = da * da + db * db, R2 = r.R * r.R;
          if (r2 > R2 * 40) continue;
          var q = Math.max(r2, R2), kk = R2 / (q * q);
          ua -= U * kk * (da * da - db * db); ub -= U * kk * 2 * da * db;
          if (da > 0) ua -= U * 0.8 * Math.exp(-db * db / (R2 * 0.8)) * Math.exp(-da / (r.R * 3.2));
          for (var sg = -1; sg <= 1; sg += 2) {
            var ea = da - 1.5 * r.R, eb = db - sg * 0.6 * r.R, e2 = ea * ea + eb * eb + R2 * 0.12, G = -sg * U * r.R * 0.42;
            ua += G * -eb / e2; ub += G * ea / e2;
            spin -= sg * Math.exp(-(ea * ea + eb * eb) / (R2 * 0.6));
          }
        }
        out.a = ua; out.b = ub; out.spin = spin;
      }
      var lans = [];
      function lantern(a, b, kind) {
        var q = { a: a, b: b, va: speed(), vb: 0, ang: S.rand(0, 6.28), av: S.rand(-0.2, 0.2), kind: kind, s: S.rand(24, 31) * unit * (wide ? 1 : 1.12),
          ph: S.rand(0, 6.28), on: 1, x: 0, y: 0 };
        lans.push(q);
        return q;
      }
      function count() { return Math.round((9 + S.k.count * 26) * Math.max(0.6, Math.min(1.15, W * H / 900000))); }
      function kindOf() { return Math.random() < 0.26 ? 1 : 0; }
      for (i = 0; i < count(); i++) lantern(S.rand(0, Ln), S.rand(mg, Wd - mg), kindOf());
      for (i = 0; i < rocks.length; i++) lantern(rocks[i].a + rocks[i].R * 1.6, rocks[i].b + (i % 2 ? 0.6 : -0.6) * rocks[i].R, 0);

      function box(q, fl) {
        var s = q.s, base = [2, 4, 5][q.kind], h = s * 0.42;
        c.save(); c.translate(q.x, q.y); c.rotate(q.ang);
        /* 台の板 */
        c.fillStyle = 'rgba(3,3,8,0.85)'; c.fillRect(-s * 0.64, -s * 0.64, s * 1.28, s * 1.28);
        c.restore();
        /* 紙の箱: 下から少しずつずらして重ね、高さを出す */
        for (var j = 0; j <= 3; j++) {
          c.save(); c.translate(q.x, q.y - h * j / 3); c.rotate(q.ang);
          if (j < 3) { c.fillStyle = S.mixc(base, 3, 0.25 + j * 0.15, q.on); c.fillRect(-s * 0.5, -s * 0.5, s, s); }
          else {
            var gd = c.createRadialGradient(0, 0, s * 0.05, 0, 0, s * 0.72);
            gd.addColorStop(0, S.mixc(3, 6, 0.5, q.on)); gd.addColorStop(0.4, S.mixc(base, 3, 0.75 * fl, q.on)); gd.addColorStop(1, S.mixc(base, 0, 0.25, q.on));
            c.fillStyle = gd; c.fillRect(-s * 0.5, -s * 0.5, s, s);
            c.strokeStyle = 'rgba(40,14,6,' + 0.75 * q.on + ')'; c.lineWidth = s * 0.07; c.strokeRect(-s * 0.5, -s * 0.5, s, s);
            c.lineWidth = s * 0.04; c.strokeRect(-s * 0.27, -s * 0.27, s * 0.54, s * 0.54);
          }
          c.restore();
        }
      }

      return {
        frame: function (dt) {
          var q, o, j, t = S.t, n = count(), U = speed();
          var dec = Math.pow(0.4, dt);
          for (k = 0; k < fu.length; k++) { fu[k] *= dec; fv[k] *= dec; }
          flowU[0] = wide ? 1 : 0; flowU[1] = wide ? 0 : 1; flowU[2] = U;
          for (i = lans.length - 1; i >= 0; i--) {
            q = lans[i];
            flow(q.a, q.b);
            var f = cell(X(q.a, q.b), Y(q.a, q.b)), ga = wide ? fu[f] : fv[f], gb = wide ? fv[f] : fu[f], k2 = Math.min(1, dt * 2.4);
            q.va += (out.a + ga - q.va) * k2 + S.rand(-1, 1) * 22 * unit * dt;
            q.vb += (out.b + gb - q.vb) * k2 + S.rand(-1, 1) * 22 * unit * dt;
            q.av += (out.spin * 1.5 + Math.sin(t * 0.3 + q.ph) * 0.12 - q.av) * Math.min(1, dt * 1.2);
            q.a += q.va * dt; q.b += q.vb * dt; q.ang += q.av * dt;
            q.on = Math.min(1, q.on + dt * 3);
            /* 岸と岩 */
            if (q.b < mg) { q.b = mg; q.vb = Math.abs(q.vb) * 0.3; } else if (q.b > Wd - mg) { q.b = Wd - mg; q.vb = -Math.abs(q.vb) * 0.3; }
            for (j = 0; j < rocks.length; j++) {
              var da = q.a - rocks[j].a, db = q.b - rocks[j].b, dd = Math.hypot(da, db) || 1, lim = rocks[j].R * 1.08 + q.s * 0.55;
              if (dd < lim) { q.a += da / dd * (lim - dd); q.b += db / dd * (lim - dd) + (db >= 0 ? 1 : -1) * 8 * unit * dt; q.av += S.rand(-1, 1) * dt * 3; }
            }
            /* 下流へ出たものは、上流から入り直す */
            if (q.a > Ln + q.s * 2 || q.a < -q.s * 6) {
              if (lans.length > n) { lans.splice(i, 1); continue; }
              q.a = -q.s * S.rand(1.5, 5); q.b = S.rand(mg, Wd - mg); q.kind = kindOf(); q.va = U; q.vb = 0;
            }
          }
          if (lans.length < n && Math.random() < dt * 2) lantern(-40 * unit, S.rand(mg, Wd - mg), kindOf());
          /* 灯籠どうしがぶつかる */
          for (i = 0; i < lans.length; i++) for (j = i + 1; j < lans.length; j++) {
            q = lans[i]; o = lans[j];
            var ex = o.a - q.a, ey = o.b - q.b, lm = (q.s + o.s) * 0.62;
            if (ex > lm || ex < -lm || ey > lm || ey < -lm) continue;
            var ed = Math.hypot(ex, ey) || 1;
            if (ed < lm) { var pu = (lm - ed) * 0.5 / ed; q.a -= ex * pu; q.b -= ey * pu; o.a += ex * pu; o.b += ey * pu; q.av += 0.4 * dt; o.av -= 0.4 * dt; }
          }
          LU.fill(0);
          for (i = 0; i < lans.length; i++) {
            q = lans[i]; q.x = X(q.a, q.b); q.y = Y(q.a, q.b);
            var fl = 0.9 + 0.1 * Math.sin(t * 6.3 + q.ph) * Math.sin(t * 2.7 + q.ph * 2);
            if (i < 40) LU.set([q.x, q.y - q.s * 0.2, q.s * (0.96 + 0.08 * fl), q.kind + q.on * 0.9 * fl], i * 4);
            box(q, fl);
            g.dot(q.x, q.y - q.s * 0.42, q.s * 2.3, S.pal[[2, 4, 5][q.kind]], 0.16 * q.on * fl);
            g.dot(q.x, q.y - q.s * 0.42, q.s * 0.5, S.pal[3], 0.5 * q.on * fl);
            if (Math.random() < dt * 0.5) drop(q.x, q.y, 8 * unit, 0.14);
          }
        },
        uniforms: function () { dropOut.set(drops); drops.fill(0); nd = 0; return { uFlow: flowU, uRock: rockU, uL: LU, uDrop: dropOut }; },
        down: function (p) {
          /* 水色の灯籠が浮かび、輪が広がって、まわりの灯籠が押しのけられる */
          var a = wide ? p.x : p.y, b = Math.max(mg, Math.min(Wd - mg, wide ? p.y : p.x)), far = 0, q;
          if (lans.length >= 40) { for (i = 1; i < lans.length; i++) if (lans[i].a > lans[far].a) far = i; lans.splice(far, 1); }
          for (i = 0; i < lans.length; i++) {
            q = lans[i];
            var da = q.a - a, db = q.b - b, d = Math.hypot(da, db) || 1, R = 190 * unit;
            if (d < R) { var f = (1 - d / R) * 210 * unit / d; q.va += da * f; q.vb += db * f; q.av += S.rand(-1.5, 1.5); }
          }
          q = lantern(a, b, 2); q.on = 0; q.va = 0; q.s *= 1.12;
          drop(p.x, p.y, 30 * unit, 1.4);
        },
        drag: function (p) {
          var sp = Math.hypot(p.vx, p.vy), lim = 420 * unit, s = sp > lim ? lim / sp : 1, vx = p.vx * s, vy = p.vy * s, R = 130 * unit;
          var ci = Math.round(p.x / CS), cj = Math.round(p.y / CS), n = Math.ceil(R / CS), a, b, q;
          for (b = cj - n; b <= cj + n; b++) for (a = ci - n; a <= ci + n; a++) {
            if (a < 0 || b < 0 || a >= FW || b >= FH) continue;
            var d = Math.hypot(a * CS - p.x, b * CS - p.y);
            if (d < R) { var w = (1 - d / R) * 0.5, z = b * FW + a; fu[z] += (vx - fu[z]) * w; fv[z] += (vy - fv[z]) * w; }
          }
          /* 指のそばの灯籠は、指と同じ向きにすぐ動く */
          for (i = 0; i < lans.length; i++) {
            q = lans[i];
            var e = Math.hypot(q.x - p.x, q.y - p.y);
            if (e < R) { var m = (1 - e / R) * 0.3; q.va += ((wide ? vx : vy) - q.va) * m; q.vb += ((wide ? vy : vx) - q.vb) * m; }
          }
          if (Math.hypot(p.dx, p.dy) > 1) drop(p.x, p.y, 14 * unit, Math.min(0.5, 0.12 + sp * 0.0006));
        }
      };
    }
  });
})();
