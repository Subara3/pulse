/* SEASHELL — 巻き貝。管の断面を軸のまわりに回しながら一定の比で太らせた形を、シェーダーで光を当てて描く */
PULSE.piece('seashell', {
  pal: ['#020812', '#0a2f52', '#7a2c3a', '#f08a6c', '#ffd0c4', '#fff3e2', '#5fe0d0', '#c89cff'],
  look: { bloom: 0.6, thr: 0.85, grain: 0.035, vig: 0.4 },
  music: { mood: 'deep', touch: 'glass' },
  tex: ['bump'],
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.4 },
    { k: 'turn', label: 'TURN', v: 0.3 },
    { k: 'smooth', label: 'SMOOTH', act: true }
  ],
  frag: `
uniform vec4 uSh;     // 巻きの広がり, 管の太さ, 塔の高さ, 管の縦の伸び
uniform float uTh;    // これまでに育った角度
uniform float uRb;    // 殻が収まる球の半径
uniform vec3 uMx, uMy, uMd, uL;
uniform vec4 uFit;    // 置く場所 x, y, 倍率, 回し
const float TK = .1;  // 殻の厚み（管の太さに対する割合）
vec4 gq;              // 当たった場所: 育った角度, 管のまわりの角度, 大きさ, 内側か

/* 殻の彫り: 育つ向きの肋と、巻きに沿う筋。触ったところはふくらむ */
float sculpt(float ta, float ph) {
  float b = texture(u_bump, vec2(ta * 48. / TAU / 1024., ph / TAU)).r;
  float ax = .5 + .5 * cos(ta * 12.), sp = .5 + .5 * cos(ph * 12.);
  return .07 * ax * ax * ax + .012 * sp + .32 * b * b;
}
float map(vec3 P) {
  float k = uSh.x, A = uSh.y, HS = uSh.z, BA = uSh.w, sq = min(1., BA);
  float r = length(P.xy), th = atan(P.y, P.x);
  float n0 = floor((th - log(max(r, .001)) / k) / TAU);
  float d = 1e3;
  for (int i = -1; i <= 1; i++) {
    float t = th - TAU * (n0 + float(i));
    if (t > 0.) t -= TAU * ceil(t / TAU);
    float s = exp(k * t);
    vec2 dv = vec2(r - s, (P.z + s * HS) / BA);
    float l = length(dv), ph = atan(dv.y, dv.x), ta = t + uTh;
    float sa = s * A * (1. + .12 * exp(t * 5.));   // 口のふちは少し開く
    float de = l - sa * (1. + sculpt(ta, ph)), ins = 0.;
    if (t > -TAU) { float di = sa * (1. - TK) - l; if (di > de) { de = di; ins = 1.; } }   // 口の巻きは中が空
    de *= sq;
    if (de < d) { d = de; gq = vec4(ta, ph, s, ins); }
  }
  /* 口のふち */
  if (P.y > 0. && P.x > 0.) {
    vec2 dv = vec2(P.x - 1., (P.z + HS) / BA);
    float ph = atan(dv.y, dv.x);
    float dr = (abs(length(dv) - A * 1.12 * (1. - TK * .5)) - A * 1.12 * TK * .5) * sq;
    float de = length(vec2(max(dr, 0.), P.y)) - .012;
    if (de < d) { d = de; gq = vec4(uTh, ph, 1., .5); }
  }
  return d;
}
vec3 shellCol(float ta, float ph) {
  float f = fbm2(vec2(ta * 1.6 + cos(ph) * .9, sin(ph) * 1.1));
  float z = sin(ta * 9. + 2.6 * sin(ph * 2. + .6) + f * 3.5);   // ジグザグの縞
  vec3 c = mix(uPal[5], uPal[4], .1 + .6 * f);
  c = mix(c, uPal[3], smoothstep(.1, .6, z) * .9);
  c = mix(c, uPal[2], smoothstep(.72, .98, z) * .8);
  c = mix(c, uPal[3], smoothstep(.5, 1., cos(ph * 3. - 1.2)) * .35);
  return c;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 海の中: 上から光の筋が差す */
  vec3 c = mix(uPal[1], uPal[0], sat(uv.y * 1.15 + .05 + .2 * (fbm2(p * 1.2 + uT * .02) - .5)));
  float ray = fbm2(vec2((p.x + p.y * .45) * 2.4 + uT * .04, uT * .06 + p.y * .15));
  c += uPal[6] * pow(ray, 3.) * sat(1.15 - uv.y) * .4;
  c += uPal[6] * pow(sat(1. - voro(p * 1.6 + vec2(uT * .03, uT * .05)).y * 2.), 5.) * .035 * uv.y;
  vec2 sc = (xy - uFit.xy) / uFit.z;
  float cr = cos(uFit.w), sr = sin(uFit.w);
  vec2 vv = vec2(sc.x * cr + sc.y * sr, -sc.x * sr + sc.y * cr);
  float r2 = uRb * uRb - dot(vv, vv);
  c += uPal[1] * .5 * exp(-dot(vv, vv) / (uRb * uRb) * 2.5);
  if (r2 > 0.) {
    vec3 ro = uMx * vv.x + uMy * vv.y, rd = uMd;
    float t = -sqrt(r2), te = -t, d = 1., md = 1.;
    bool hit = false;
    for (int i = 0; i < 80; i++) {
      d = map(ro + rd * t);
      md = min(md, d);
      if (d < .003) { hit = true; break; }
      t += d * .8;
      if (t > te) break;
    }
    if (hit) {
      vec3 P = ro + rd * t;
      map(P);
      vec4 h = gq;
      vec2 e = vec2(.004, -.004);
      vec3 n = normalize(e.xyy * map(P + e.xyy) + e.yyx * map(P + e.yyx) + e.yxy * map(P + e.yxy) + e.xxx * map(P + e.xxx));
      float ao = sat(map(P + n * .1) / .1) * .5 + sat(map(P + n * .3) / .3) * .5;
      /* 影: 光のほうへ少しだけたどる */
      float sh = 1., st = .04;
      for (int i = 0; i < 10; i++) { float sd = map(P + uL * st); sh = min(sh, 6. * sd / st); st += max(sd, .05); }
      sh = sat(sh);
      float dif = max(dot(n, uL), 0.), fr = pow(1. - sat(dot(n, -rd)), 3.);
      float heat = texture(u_bump, vec2(h.x * 48. / TAU / 1024., h.y / TAU)).g;
      float cau = pow(sat(1. - voro(P.xy * 1.3 + P.z * .4 + uT * .06).y * 2.2), 3.);
      vec3 hv = normalize(uL - rd);
      float spc = pow(max(dot(n, hv), 0.), 48.);
      vec3 col;
      if (h.w > .25) {
        /* 内側は真珠の層。見る角度で色が移る */
        float ir = dot(n, rd) * 5. + h.y * 1.5 + h.x * .4;
        col = mix(uPal[4], mix(uPal[6], uPal[7], .5 + .5 * sin(ir)), .45 + .25 * cos(ir * 1.7));
        /* 奥へ行くほど暗い */
        float dp = exp((h.x - uTh) * 3.2);
        col *= (.1 + .75 * dif * sh + .5 * fr) * mix(.25, 1., ao) * (.03 + .97 * dp);
        col += uPal[5] * spc * sh * .7 * dp;
      } else {
        vec3 al = shellCol(h.x, h.y);
        float ax = .5 + .5 * cos(h.x * 12.);
        al = mix(al, uPal[5], ax * ax * ax * .3);
        al = mix(al, uPal[4], sat(.6 - h.z * 2.) * .6);   // 古い巻きは色が抜ける
        col = al * (.1 + vec3(1., .9, .77) * (1. + .35 * cau) * dif * sh) * mix(.4, 1., ao);
        col += al * uPal[1] * 1.1 * ao * (.3 + .7 * max(dot(n, -uL), 0.));   // 海の色の回りこみ
        col += mix(uPal[6], uPal[7], .5 + .5 * sin(h.y * 2. + h.x)) * fr * .3 * ao + uPal[5] * spc * sh * .25;
      }
      col += uPal[6] * heat * (1.2 + 1.5 * fr);
      c = col;
    } else {
      c += uPal[6] * smoothstep(.05, 0., md) * .12;
    }
  }
  c += uPal[6] * exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 7000.) * uPtr.w * .05;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var TAU = Math.PI * 2, DTH = TAU / 48, CAP = 1024, M = 24, TK = 0.1;
    var W = S.W, H = S.H, g = S.g, unit = Math.max(0.6, Math.min(W, H) / 720);
    var px = new Uint8Array(CAP * M * 4), bump = new Float32Array(CAP * M), heat = new Float32Array(CAP * M), dirty = 1;
    var theta = 0, top = 0;
    var cur = { w: 1.9, h: 1.2, f: 1.3, ba: 1.1 }, tgt = { w: 1.9, h: 1.2, f: 1.3, ba: 1.1 }, morphT = 12;
    var yaw = S.rand(0, TAU), yawV = 0, tilt = 0.75, rho = 0, scl = 100, ox = W / 2, oy = H / 2, fitted = false, Rb = 3;
    var K, A, HS, BA;
    var Mx = new Float32Array(3), My = new Float32Array(3), Md = new Float32Array(3), L = new Float32Array(3);
    var sh = new Float32Array(4), fit = new Float32Array(4);
    var NS = 1400, VX = new Float32Array(NS), VY = new Float32Array(NS);
    var ht = 0, hp = 0, hs = 1;

    function pickTarget() {
      var h = Math.pow(Math.random(), 1.2) * 2.3;
      tgt.h = h;
      tgt.w = 1.55 + Math.random() * 1.4 * (1 - 0.45 * h / 2.3);
      tgt.f = S.rand(1.15, 1.45); tgt.ba = S.rand(0.85, 1.35);
      morphT = S.rand(14, 22);
    }
    function shape() {
      K = Math.log(cur.w) / TAU; A = cur.f * (cur.w - 1) / (cur.w + 1); HS = cur.h;
      /* 上下の巻きがすき間なく重なるだけの高さを管に持たせる */
      BA = Math.max(cur.ba, HS / cur.f * 1.05);
      var ps = Math.sin(yaw), pc = Math.cos(yaw), ts = Math.sin(tilt), tc = Math.cos(tilt);
      Mx[0] = pc; Mx[1] = -ps; Mx[2] = 0;
      My[0] = -ps * ts; My[1] = -pc * ts; My[2] = -tc;
      Md[0] = ps * tc; Md[1] = pc * tc; Md[2] = -ts;
    }
    /* 画面に合わせる: 長い向きを画面の長い辺にそろえ、大きく置く */
    function place(dt) {
      var n = 0, mx = 0, my = 0, i, r2 = 0;
      for (var t = 0; n < NS - 8; t -= 0.3) {
        var s = Math.exp(K * t);
        if (s < 0.04) break;
        var ca = Math.cos(t), sa = Math.sin(t);
        for (var j = 0; j < 8; j++) {
          var ph = j * TAU / 8, rr = s * A * (t ? 1.08 : 1.2), q = s + rr * Math.cos(ph);
          var x = q * ca, y = q * sa, z = -s * HS + rr * BA * Math.sin(ph);
          VX[n] = Mx[0] * x + Mx[1] * y + Mx[2] * z; VY[n] = My[0] * x + My[1] * y + My[2] * z;
          mx += VX[n]; my += VY[n]; n++;
          r2 = Math.max(r2, x * x + y * y + z * z);
        }
      }
      Rb = Math.sqrt(r2) * 1.06;
      mx /= n; my /= n;
      var sxx = 0, syy = 0, sxy = 0;
      for (i = 0; i < n; i++) { var dx = VX[i] - mx, dy = VY[i] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
      var ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
      var aniso = Math.sqrt((sxx - syy) * (sxx - syy) + 4 * sxy * sxy) / (sxx + syy + 1e-9);
      var d = (W >= H ? 0 : Math.PI / 2) - ang - rho;
      d -= Math.round(d / Math.PI) * Math.PI;
      var rc = Math.cos(rho), rs = Math.sin(rho), x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (i = 0; i < n; i++) {
        var X = VX[i] * rc - VY[i] * rs, Y = VX[i] * rs + VY[i] * rc;
        if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
      }
      var ts = Math.min(W * (W < H ? 1.12 : 0.9) / (x1 - x0), H * (H < W ? 0.97 : 0.84) / (y1 - y0));
      var tx = W / 2 - ts * (x0 + x1) / 2, ty = H / 2 - ts * (y0 + y1) / 2;
      if (!fitted) { rho += d; fitted = true; scl = ts; ox = tx; oy = ty; }
      else {
        rho += d * Math.min(1, dt * 0.5 * aniso);
        var e = Math.min(1, dt * 1.2);
        scl += (ts - scl) * e; ox += (tx - ox) * e; oy += (ty - oy) * e;
      }
      /* 光は画面の左上・手前から */
      rc = Math.cos(rho); rs = Math.sin(rho);
      var lu = -0.5 * rc - 0.62 * rs, lv = 0.5 * rs - 0.62 * rc, ld = -0.4, ll = 0;
      for (i = 0; i < 3; i++) { L[i] = Mx[i] * lu + My[i] * lv + Md[i] * ld; ll += L[i] * L[i]; }
      ll = Math.sqrt(ll); L[0] /= ll; L[1] /= ll; L[2] /= ll;
    }
    /* シェーダーと同じ形を JS でも持ち、指が殻のどこに当たったかを探す */
    function mapJS(x, y, z) {
      var r = Math.hypot(x, y), th = Math.atan2(y, x), d = 1e3, sq = Math.min(1, BA);
      var n0 = Math.floor((th - Math.log(Math.max(r, 0.001)) / K) / TAU);
      for (var i = -1; i <= 1; i++) {
        var t = th - TAU * (n0 + i);
        if (t > 0) t -= TAU * Math.ceil(t / TAU);
        var s = Math.exp(K * t), dr = r - s, dz = (z + s * HS) / BA, l = Math.hypot(dr, dz);
        var sa = s * A * (1 + 0.12 * Math.exp(t * 5)), de = l - sa * 1.04;
        if (t > -TAU) de = Math.max(de, sa * (1 - TK) - l);
        de *= sq;
        if (de < d) { d = de; ht = t; hp = Math.atan2(dz, dr); hs = s; }
      }
      return d;
    }
    function pick(x, y) {
      var sx = (x - ox) / scl, sy = (y - oy) / scl, rc = Math.cos(rho), rs = Math.sin(rho);
      var u = sx * rc + sy * rs, v = -sx * rs + sy * rc, r2 = Rb * Rb - u * u - v * v;
      if (r2 <= 0) return false;
      var t = -Math.sqrt(r2), te = -t;
      for (var i = 0; i < 90 && t < te; i++) {
        var d = mapJS(Mx[0] * u + My[0] * v + Md[0] * t, Mx[1] * u + My[1] * v + Md[1] * t, Mx[2] * u + My[2] * v + Md[2] * t);
        if (d < 0.004) return true;
        t += d * 0.8;
      }
      return false;
    }
    /* 押したところの殻をふくらませて光らせる */
    function poke(x, y, amt) {
      if (!pick(x, y)) return false;
      var ci = (ht + theta) / DTH, cj = ((hp / TAU) % 1 + 1) % 1 * M;
      var sg = 26 * unit / scl, si = Math.min(9, Math.max(0.9, sg / (hs * DTH))), sj = Math.min(6, Math.max(0.9, sg / (hs * A * TAU / M)));
      var ri = Math.ceil(si * 2.2), rj = Math.ceil(sj * 2.2);
      for (var dj = -rj; dj <= rj; dj++) for (var di = -ri; di <= ri; di++) {
        var i = Math.floor(ci) + di, j = Math.floor(cj) + dj;
        if (i > top) continue;
        var a = (i + 0.5 - ci) / si, b = (j + 0.5 - cj) / sj, w = Math.exp(-(a * a + b * b)) * amt;
        var idx = ((j % M + M) % M) * CAP + ((i % CAP) + CAP) % CAP;
        bump[idx] = Math.min(1, bump[idx] + w); heat[idx] = Math.min(1, heat[idx] + w * 2.5);
      }
      dirty = 6;
      return true;
    }
    /* 水の中をただよう粒 */
    var NP = Math.round(Math.min(150, 60 + W * H / 14000));
    var QX = new Float32Array(NP), QY = new Float32Array(NP), QZ = new Float32Array(NP), QU = new Float32Array(NP), QV = new Float32Array(NP), QP = new Float32Array(NP);
    for (var i = 0; i < NP; i++) { QX[i] = S.rand(0, W); QY[i] = S.rand(0, H); QZ[i] = S.rand(0.3, 1); QP[i] = S.rand(0, 6.28); }
    shape(); place(0);

    return {
      frame: function (dt) {
        theta += dt * (0.1 + S.k.speed * 1.1);
        var nt = Math.floor(theta / DTH), j, i;
        while (top < nt) {
          top++;
          var o = (top + 1) % CAP;
          for (j = 0; j < M; j++) { bump[j * CAP + o] = 0; heat[j * CAP + o] = 0; }
          if (top % 12 === 0 && Math.random() < 0.5) S.ping(ox, oy, 0.2);
        }
        morphT -= dt;
        if (morphT <= 0) pickTarget();
        var e = Math.min(1, dt * 0.07);
        cur.w += (tgt.w - cur.w) * e; cur.h += (tgt.h - cur.h) * e; cur.f += (tgt.f - cur.f) * e; cur.ba += (tgt.ba - cur.ba) * e;
        tilt += (1.25 - 0.85 * Math.min(1, cur.h / 1.6) - tilt) * Math.min(1, dt * 0.3);
        yaw += dt * (S.k.turn * 0.35 + yawV);
        yawV *= Math.exp(-dt * 1.2);
        shape(); place(dt);
        var ps = S.ptr;
        for (i = 0; i < ps.length; i++) if (poke(ps[i].x, ps[i].y, dt * 0.9)) g.dot(ps[i].x, ps[i].y, 46 * unit, S.pal[6], 0.12);
        if (dirty > 0) {
          dirty -= dt;
          var hk = Math.exp(-dt * 0.8);
          for (i = 0; i < CAP * M; i++) {
            if (heat[i] > 0.003) heat[i] *= hk; else heat[i] = 0;
            px[i * 4] = bump[i] * 255; px[i * 4 + 1] = heat[i] * 255;
          }
          S.tex('bump', CAP, M, px, { fmt: 'rgba8', linear: true, repeat: true });
        }
        for (i = 0; i < NP; i++) {
          QU[i] *= Math.exp(-dt * 1.5); QV[i] *= Math.exp(-dt * 1.5);
          QX[i] += (QU[i] + Math.sin(S.t * 0.3 + QP[i]) * 6 * QZ[i]) * dt;
          QY[i] += (QV[i] + (5 + 11 * QZ[i])) * dt;
          if (QY[i] > H + 8) { QY[i] = -8; QX[i] = S.rand(0, W); }
          if (QX[i] < -8) QX[i] = W + 8; else if (QX[i] > W + 8) QX[i] = -8;
          g.dot(QX[i], QY[i], (1.2 + 3.2 * QZ[i]) * unit, S.pal[i % 5 ? 5 : 6], 0.05 + 0.13 * QZ[i] * (0.6 + 0.4 * Math.sin(S.t + QP[i] * 5)), 1);
        }
      },
      uniforms: function () {
        sh[0] = K; sh[1] = A; sh[2] = HS; sh[3] = BA;
        fit[0] = ox; fit[1] = oy; fit[2] = scl; fit[3] = rho;
        return { uSh: sh, uTh: theta, uRb: Rb, uMx: Mx, uMy: My, uMd: Md, uL: L, uFit: fit };
      },
      down: function (p) { if (!poke(p.x, p.y, 0.7)) yawV += (p.x < ox ? -1 : 1) * 0.8; },
      drag: function (p) {
        var d = Math.hypot(p.dx, p.dy);
        if (d < 0.5) return;
        if (!poke(p.x, p.y, 0.2)) yawV += p.dx * 0.004;
        /* 指のそばの粒は、指の向きへ流される */
        for (var i = 0; i < NP; i++) {
          var ex = QX[i] - p.x, ey = QY[i] - p.y, q = ex * ex + ey * ey;
          if (q < 22000) { var f = (1 - q / 22000) * 14; QU[i] += p.dx * f; QV[i] += p.dy * f; }
        }
      },
      set: function (k) { if (k === 'smooth') { bump.fill(0); heat.fill(0); dirty = 1; } }
    };
  }
});
