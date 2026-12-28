/* PENDULUMWAVE — 長さの違う振り子の列。玉と床の映りこみはシェーダーで光線を追って描き、通った跡は GPU の上で長時間露光のように残す */
PULSE.piece('pendulumwave', {
  pal: ['#030706', '#0d2622', '#2fb89a', '#e0703a', '#fff0dc', '#d8b46c'],
  look: { bloom: 0.8, thr: 0.72, grain: 0.03, vig: 0.36 },
  music: { mood: 'glass', touch: 'mallet' },
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.45 },
    { k: 'count', label: 'COUNT', v: 0.75 },
    { k: 'trail', label: 'TRAIL', v: 0.55 },
    { k: 'align', label: 'ALIGN', act: true }
  ],
  sims: [{
    name: 'tr', scale: 0.5, max: 640,
    frag: `
uniform float uInit;
uniform vec4 uS[20];   // 画面: 玉 x, y / 糸の上端 x, y
uniform vec4 uQ[20];   // 画面での半径, 熱, 列の中の位置 0..1, 奥行き
uniform vec4 uO[20];   // 1 つ前の玉 x, y / 糸の上端の奥行き
uniform float uN, uDecay;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  if (uInit > .5) return vec4(0.);
  vec3 c = texture(uSelf, uv).rgb * uDecay;
  int N = int(uN + .5);
  for (int i = 0; i < 20; i++) {
    if (i >= N) break;
    vec2 a = uO[i].xy, pa = xy - a, ba = uS[i].xy - a;
    float h = sat(dot(pa, ba) / max(dot(ba, ba), 1e-4)), d = length(pa - ba * h), r = uQ[i].x * .8;
    float u = uQ[i].z;
    vec3 t = u < .5 ? mix(uPal[3], uPal[5], u * 2.) : mix(uPal[5], uPal[2], u * 2. - 1.);
    c += t * exp(-d * d / (r * r)) * (.045 + .2 * uQ[i].y);
  }
  return vec4(c, 1.);
}`
  }],
  frag: `
uniform vec4 uB[20];   // 玉: x, y, z, 半径（部屋の中の座標）
uniform vec4 uS[20];
uniform vec4 uQ[20];
uniform vec4 uO[20];
uniform float uN, uFloor, uZs;
uniform vec3 uCam, uRt, uUp, uFw, uView;   // uView: 焦点距離, 中心 x, 中心 y
uniform vec4 uBeam;    // 梁: 手前 x, y / 奥 x, y
uniform vec2 uBw;      // 梁の太さ（手前, 奥）
const vec3 LD = vec3(-.36, .86, -.36);

/* 手前は銅、まん中は真鍮、奥は緑青の色 */
vec3 tint(float u) { return u < .5 ? mix(uPal[3], uPal[5], u * 2.) : mix(uPal[5], uPal[2], u * 2. - 1.); }
vec2 hitS(vec3 ro, vec3 rd, vec4 s) {
  vec3 oc = ro - s.xyz; float b = dot(oc, rd), h = b * b - dot(oc, oc) + s.w * s.w;
  return h < 0. ? vec2(-1., 0.) : vec2(-b - sqrt(h), h);
}
/* 磨いた玉: 上からの灯り、強い照り、縁の映りこみ */
vec3 shade(vec3 pos, vec3 rd, vec4 s, vec4 q, float rim) {
  vec3 n = (pos - s.xyz) / s.w, t = tint(q.z);
  float df = max(dot(n, LD), 0.), fr = pow(1. - max(dot(n, -rd), 0.), 3.);
  float sp = pow(max(dot(reflect(rd, n), LD), 0.), 70.);
  vec3 c = t * (.05 + .85 * df) + t * mix(.75, .3, rim) * max(-n.y, 0.);
  c += uPal[4] * sp * 2.6 + mix(t, uPal[4], .4) * fr * .3 * rim;
  return c + t * q.y * .9;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  int N = int(uN + .5);
  vec3 rd = normalize(uFw * uView.x + uRt * (xy.x - uView.y) - uUp * (xy.y - uView.z));
  vec3 c = uPal[0] + uPal[1] * .5 * exp(-dot(p, p) * .8);
  float tf = rd.y < -.002 ? (uFloor - uCam.y) / rd.y : -1.;
  if (tf > 0.) {
    /* 床: 黒く磨いた板。玉の影と色が落ち、玉が逆さに映る */
    vec3 h = uCam + rd * tf;
    vec2 hc = (h.xz - vec2(0., uZs * .5)) * vec2(.8, .42);
    vec3 fl = uPal[1] * (.25 + 2.1 * exp(-dot(hc, hc) * .8));
    fl *= .72 + .28 * smoothstep(.012, .03, abs(fract(h.x * 2.2) - .5));
    float sh = 1.; vec3 gl = vec3(0.);
    vec3 rr = vec3(rd.x, -rd.y, rd.z);
    float tb = 1e9; int bi = -1;
    for (int i = 0; i < 20; i++) {
      if (i >= N) break;
      vec2 d = h.xz - uB[i].xz; float d2 = dot(d, d), hg = uB[i].y - uFloor, r = uB[i].w * (1.25 + hg * 1.6);
      sh *= 1. - .7 * exp(-d2 / (r * r)) / (1. + hg * 2.5);
      gl += tint(uQ[i].z) * exp(-d2 / (.03 + hg * .16)) * .05 * (1. + uQ[i].y * 3.);
      float t = hitS(h, rr, uB[i]).x;
      if (t > 0. && t < tb) { tb = t; bi = i; }
    }
    vec3 rf = vec3(0.);
    if (bi >= 0) rf = shade(h + rr * tb, rr, uB[bi], uQ[bi], 0.);
    fl = fl * sh + gl + rf * (.3 + .6 * pow(1. - max(-rd.y, 0.), 3.));
    c = mix(c, fl, exp(-max(tf - 5.5, 0.) * .3));
  }
  /* 通った跡の光 */
  c += texture(u_tr, uv).rgb * .7;
  /* 梁 */
  vec2 pa = xy - uBeam.xy, bd = uBeam.zw - uBeam.xy;
  float bh = sat(dot(pa, bd) / dot(bd, bd)), bw = mix(uBw.x, uBw.y, bh);
  vec2 bo = pa - bd * bh;
  c = mix(c, uPal[5] * (.1 + .75 * smoothstep(bw, -bw, bo.y)) + uPal[4] * .5 * exp(-pow((bo.y + bw * .45) / (bw * .22), 2.)), smoothstep(bw + .8, bw - .8, length(bo)));
  /* 玉: いちばん手前に当たったもの */
  float tn = 1e9, hn = 0.; int ni = -1;
  for (int i = 0; i < 20; i++) {
    if (i >= N) break;
    vec2 t = hitS(uCam, rd, uB[i]);
    if (t.x > 0. && t.x < tn) { tn = t.x; hn = t.y; ni = i; }
  }
  float zs = 1e9;
  if (ni >= 0) {
    zs = tn * dot(rd, uFw);
    float cov = sat(hn / (2. * uB[ni].w * tn / uView.x));
    c = mix(c, shade(uCam + rd * tn, rd, uB[ni], uQ[ni], 1.), cov);
  }
  /* 糸: 玉より手前にあるものだけ上に描く */
  for (int i = 0; i < 20; i++) {
    if (i >= N) break;
    vec2 a = uS[i].zw, sa = xy - a, sb = uS[i].xy - a;
    float sh2 = sat(dot(sa, sb) / dot(sb, sb)), d = length(sa - sb * sh2);
    float w = max(.55, uQ[i].x * .035);
    if (mix(uO[i].z, uQ[i].w, sh2) < zs) c = mix(c, mix(uPal[5], uPal[4], .5) * (.5 + uQ[i].y), smoothstep(w + .8, w - .4, d) * .6);
  }
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, MAXN = 20;
    var unit = Math.max(0.6, Math.min(1.3, Math.min(W, H) / 720));
    /* 横長の画面では列を横から、縦長では列の端から見る */
    var wide = Math.max(0, Math.min(1, (W / H - 0.75) / 0.75));
    var yaw0 = (14 + 58 * wide) * Math.PI / 180, el = (30 + 3 * wide) * Math.PI / 180;
    var Zs = 2.1 + 1.0 * wide, N0 = 30, T = 78, FLOOR = -1.26, RB = 0.096, D = 5.4, TH = 1.15;
    var N = 0, L = new Float32Array(MAXN), Wn = new Float32Array(MAXN), amp = new Float32Array(MAXN);
    var cr = new Float32Array(MAXN), ci = new Float32Array(MAXN), heat = new Float32Array(MAXN), zp = new Float32Array(MAXN);
    var th = new Float32Array(MAXN), im = new Float32Array(MAXN), touched = new Uint8Array(MAXN);
    var uB = new Float32Array(MAXN * 4), uS = new Float32Array(MAXN * 4), uQ = new Float32Array(MAXN * 4), uO = new Float32Array(MAXN * 4);
    var e0 = new Float32Array(MAXN * 2), e1 = new Float32Array(MAXN * 2);   // 画面上の振れ幅の両端
    var cam = [0, 0, 0], fw = [0, 0, 1], rt = [1, 0, 0], up = [0, 1, 0], tg = [0, -0.56, Zs / 2];
    var f = 1, ctx = 0, cty = 0, o3 = [0, 0, 0];
    var tt = 5, yaw = yaw0, first = true, beam = new Float32Array(4), bw = new Float32Array(2);

    function basis(a) {
      var ce = Math.cos(el);
      cam[0] = tg[0] + D * Math.sin(a) * ce; cam[1] = tg[1] + D * Math.sin(el); cam[2] = tg[2] - D * Math.cos(a) * ce;
      var x = tg[0] - cam[0], y = tg[1] - cam[1], z = tg[2] - cam[2], l = Math.hypot(x, y, z);
      fw[0] = x / l; fw[1] = y / l; fw[2] = z / l;
      l = Math.hypot(fw[2], fw[0]);
      rt[0] = fw[2] / l; rt[1] = 0; rt[2] = -fw[0] / l;
      up[0] = fw[1] * rt[2]; up[1] = fw[2] * rt[0] - fw[0] * rt[2]; up[2] = -fw[1] * rt[0];
    }
    function proj(x, y, z) {
      x -= cam[0]; y -= cam[1]; z -= cam[2];
      var zc = x * fw[0] + y * fw[1] + z * fw[2];
      o3[0] = ctx + f * (x * rt[0] + z * rt[2]) / zc;
      o3[1] = cty - f * (x * up[0] + y * up[1] + z * up[2]) / zc;
      o3[2] = zc;
    }
    /* 列の全体が画面に収まるように、焦点距離と中心を決める */
    function fit() {
      basis(yaw0);
      f = 1; ctx = 0; cty = 0;
      var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      function add(x, y, z) { proj(x, y, z); x0 = Math.min(x0, o3[0]); x1 = Math.max(x1, o3[0]); y0 = Math.min(y0, o3[1]); y1 = Math.max(y1, o3[1]); }
      for (var i = 0; i < N; i += Math.max(1, N - 1)) {
        var a = amp[i] * 1.08, s = L[i] * Math.sin(a), c = -L[i] * Math.cos(a);
        add(s, c, zp[i]); add(-s, c, zp[i]); add(0, -L[i] - RB, zp[i]);
      }
      add(0, 0.1, -0.2); add(0, 0.1, Zs + 0.2);
      add(0.3, FLOOR, 0); add(-0.3, FLOOR, Zs * 0.3);
      f = Math.min(W * 0.95 / (x1 - x0), H * 0.84 / (y1 - y0));
      ctx = W / 2 - f * (x0 + x1) / 2; cty = H * 0.48 - f * (y0 + y1) / 2;
    }
    function setup() {
      N = Math.round(8 + 12 * S.k.count);
      N0 = Math.round(N * 1.9); T = 2.6 * N0;   // いちばん長い振り子が 2.6 秒で 1 往復。T 秒ごとに全部がそろう
      for (var i = 0; i < N; i++) {
        var n = N0 + i;
        Wn[i] = 2 * Math.PI * n / T;
        L[i] = (N0 / n) * (N0 / n);
        zp[i] = Zs * i / (N - 1);
        amp[i] = Math.asin(Math.min(0.92, 0.46 * Math.pow(L[i], 0.45) / L[i]));
        cr[i] = amp[i]; ci[i] = 0; heat[i] = 0;
      }
      fit(); first = true;
    }
    setup();

    return {
      frame: function (dt) {
        var i, q, o, ptrs = S.ptr;
        var sp = 0.35 + S.k.speed * 1.45, ht = dt * sp;
        var was = tt % (T / 2);
        tt += ht;
        if (tt % (T / 2) < was) S.ping(W / 2, H / 2, 0.4);   // 列がそろった
        yaw = yaw0 + 0.075 * Math.sin(S.t * 0.1);
        basis(yaw);
        var kR = 1 - Math.exp(-ht / 7), dec = Math.pow(0.4, dt);
        for (i = 0; i < N; i++) {
          var ph = Wn[i] * tt, co = Math.cos(ph), si = Math.sin(ph);
          th[i] = cr[i] * co - ci[i] * si; im[i] = cr[i] * si + ci[i] * co;
          touched[i] = 0;
          /* 振れ幅の両端を画面に映しておく（指との距離を測るため） */
          proj(L[i] * Math.sin(-TH), -L[i] * Math.cos(TH), zp[i]); e0[i * 2] = o3[0]; e0[i * 2 + 1] = o3[1];
          proj(L[i] * Math.sin(TH), -L[i] * Math.cos(TH), zp[i]); e1[i * 2] = o3[0]; e1[i * 2 + 1] = o3[1];
        }
        /* 指: 振れ幅の線に近い振り子を、指の位置まで引き寄せる */
        for (q = 0; q < ptrs.length; q++) {
          var best = -1, bd = 1e9, R = 54 * unit;
          for (i = 0; i < N; i++) {
            var ax = e0[i * 2], ay = e0[i * 2 + 1], bx = e1[i * 2] - ax, by = e1[i * 2 + 1] - ay;
            var hh = ((ptrs[q].x - ax) * bx + (ptrs[q].y - ay) * by) / (bx * bx + by * by);
            hh = hh < 0 ? 0 : hh > 1 ? 1 : hh;
            var d = Math.hypot(ptrs[q].x - ax - bx * hh, ptrs[q].y - ay - by * hh);
            if (d < bd) { bd = d; best = i; }
            var w = Math.exp(-d * d / (R * R));
            if (w > 0.03) pull(i, hh, w, dt);
          }
          if (bd > R && best >= 0) {
            ax = e0[best * 2]; ay = e0[best * 2 + 1]; bx = e1[best * 2] - ax; by = e1[best * 2 + 1] - ay;
            hh = ((ptrs[q].x - ax) * bx + (ptrs[q].y - ay) * by) / (bx * bx + by * by);
            pull(best, hh < 0 ? 0 : hh > 1 ? 1 : hh, 0.75, dt);
          }
          g.dot(ptrs[q].x, ptrs[q].y, 70 * unit, S.pal[4], 0.04);
        }
        for (i = 0; i < N; i++) {
          ph = Wn[i] * tt; co = Math.cos(ph); si = Math.sin(ph);
          if (touched[i]) { cr[i] = th[i] * co + im[i] * si; ci[i] = im[i] * co - th[i] * si; }
          else { cr[i] += (amp[i] - cr[i]) * kR; ci[i] -= ci[i] * kR; }   // 触られた振り子は、数秒かけて列の動きに戻る
          heat[i] *= dec;
          var x = L[i] * Math.sin(th[i]), y = -L[i] * Math.cos(th[i]);
          o = i * 4;
          uB[o] = x; uB[o + 1] = y; uB[o + 2] = zp[i]; uB[o + 3] = RB;
          uO[o] = first ? NaN : uS[o]; uO[o + 1] = uS[o + 1];
          proj(x, y, zp[i]);
          uS[o] = o3[0]; uS[o + 1] = o3[1];
          if (uO[o] !== uO[o]) { uO[o] = o3[0]; uO[o + 1] = o3[1]; }
          uQ[o] = f * RB / o3[2]; uQ[o + 1] = heat[i]; uQ[o + 2] = i / (N - 1); uQ[o + 3] = o3[2];
          proj(0, 0, zp[i]);
          uS[o + 2] = o3[0]; uS[o + 3] = o3[1]; uO[o + 2] = o3[2];
        }
        first = false;
        proj(0, 0.035, -0.22); beam[0] = o3[0]; beam[1] = o3[1]; bw[0] = f * 0.034 / o3[2];
        proj(0, 0.035, Zs + 0.22); beam[2] = o3[0]; beam[3] = o3[1]; bw[1] = f * 0.034 / o3[2];
      },
      uniforms: function () {
        return { uB: uB, uS: uS, uQ: uQ, uO: uO, uN: N, uFloor: FLOOR, uZs: Zs, uCam: cam, uRt: rt, uUp: up, uFw: fw,
          uView: [f, ctx, cty], uBeam: beam, uBw: bw, uDecay: Math.pow(0.9 + 0.092 * S.k.trail, S.dt * 60) };
      },
      set: function (k) {
        if (k === 'count') setup();
        if (k === 'align') { tt = 0; for (var i = 0; i < N; i++) { cr[i] = amp[i]; ci[i] = 0; } }
      }
    };

    function pull(i, hh, w, dt) {
      var want = (hh * 2 - 1) * TH, k = Math.min(1, w * dt * 14);
      th[i] += (want - th[i]) * k; im[i] *= 1 - k;
      touched[i] = 1; heat[i] = Math.min(1, heat[i] + w * dt * 6);
    }
  }
});
