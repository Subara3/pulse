/* CHLADNI — 震える金属板の上の砂。砂は光の粒で 1 粒ずつ動かし、板のふるえはシェーダーで描く */
PULSE.piece('chladni', {
  pal: ['#06040b', '#1a1030', '#5b2aa6', '#d8427e', '#f6b233', '#fff1c9'],
  look: { bloom: 0.6, thr: 0.8, grain: 0.04, vig: 0.42 },
  music: { mood: 'glass', touch: 'bell' },
  ctl: [
    { k: 'pitch', label: 'PITCH', v: 0.5 },
    { k: 'shake', label: 'SHAKE', v: 0.5 },
    { k: 'next', label: 'NEXT', act: true }
  ],
  frag: `
uniform vec4 uMd;      // いまの振動 (n, m) と 次の振動 (n, m)
uniform vec4 uMx;      // 2 つの形の混ぜ方 a, b / 次の振動への移り 0..1 / 揺れの強さ
uniform vec4 uPlate;   // 板の中心 x, y / 短い辺の長さ / 角の丸み
uniform vec2 uHalf;    // 板の半分の大きさ
float gk(float k, float u) { return cos(k * PI * (u + .5)); }
float field(vec2 u) {
  float A = uMx.x * gk(uMd.x, u.x) * gk(uMd.y, u.y) + uMx.y * gk(uMd.y, u.x) * gk(uMd.x, u.y);
  float B = uMx.x * gk(uMd.z, u.x) * gk(uMd.w, u.y) + uMx.y * gk(uMd.w, u.x) * gk(uMd.z, u.y);
  return mix(A, B, uMx.z);
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 q = xy - uPlate.xy, u = q / uPlate.z;
  vec2 dd = abs(q) - uHalf + uPlate.w;
  float sd = length(max(dd, 0.)) + min(max(dd.x, dd.y), 0.) - uPlate.w;
  float s = field(u), amp = min(abs(s), 1.25);
  /* 板: 黒紫の金属。横向きの細いヘアラインと、斜めから当たる鈍い光 */
  float hair = fbm2(vec2(u.x * 5., u.y * 190.)) * .6 + fbm2(vec2(u.x * 2. + 7., u.y * 60.)) * .4;
  float sheen = exp(-pow((u.x * .55 + u.y - .1 + .08 * sin(uT * .1)) * 1.5, 2.));
  vec3 c = mix(uPal[0], uPal[1], .3 + .55 * hair) * (.75 + .9 * sheen);
  /* ふるえ: 揺れの大きいところほど紫から紅に光り、細い縞が節から腹へ送られる */
  float band = .5 + .5 * sin(amp * 26. - uT * 2.6);
  float buzz = .75 + .25 * sin(uT * 1.7 + s * 3.);
  c += uPal[2] * amp * amp * (.22 + .3 * band) * buzz * (.6 + uMx.w);
  c += uPal[3] * pow(amp, 4.) * (.07 + .16 * band) * (.6 + uMx.w);
  /* 揺れない線のまわりは、砂の色がうっすら映る */
  c += uPal[4] * exp(-amp * amp * 70.) * .05;
  /* 指のまわり */
  float t = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 9000.) * uPtr.w;
  c += uPal[5] * t * .08;
  /* 板の外は暗く、縁だけ細く光る */
  float inside = smoothstep(1., -1., sd);
  vec3 o = uPal[0] * (.5 + .5 * smoothstep(60., 0., sd));
  c = mix(o, c, inside);
  c += mix(uPal[2], uPal[3], .3) * exp(-abs(sd + 1.5) / 1.6) * .9;
  c *= 1. - .5 * smoothstep(0., 26., sd) * smoothstep(60., 20., sd);
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g;
    var mg = Math.max(10, Math.min(W, H) * 0.03);
    var cx = W / 2, cy = H / 2, hw = W / 2 - mg, hh = H / 2 - mg, L = Math.min(hw, hh) * 2;
    var unit = Math.max(0.6, Math.min(W, H) / 720);

    /* cos と その傾きを、前もって表にしておく（粒ごとに三角関数を呼ばない） */
    var KM = 9, TS = 2048, UM = Math.max(hw, hh) / L + 0.02, inv = TS / (2 * UM);
    var G = [], D = [], k, i;
    for (k = 0; k <= KM; k++) {
      var gt = new Float32Array(TS + 2), dt0 = new Float32Array(TS + 2);
      for (i = 0; i < TS + 2; i++) {
        var uu = i / inv - UM;
        gt[i] = Math.cos(k * Math.PI * (uu + 0.5)); dt0[i] = -k * Math.PI * Math.sin(k * Math.PI * (uu + 0.5));
      }
      G.push(gt); D.push(dt0);
    }

    var MODES = [[1, 2], [1, 3], [2, 3], [1, 4], [3, 4], [2, 5], [1, 5], [3, 5], [4, 5], [1, 6], [5, 6], [3, 7], [4, 7], [5, 7], [2, 7], [6, 7], [3, 8], [5, 8]];
    var maxIdx = Math.max(4, Math.min(MODES.length - 1, Math.floor(L / 60)));
    var cur = -1;
    function pick() {
      var c = S.k.pitch * maxIdx, n = 0, j;
      do { j = Math.round(c + S.rand(-2.4, 2.4)); j = Math.max(0, Math.min(MODES.length - 1, j)); n++; } while (j === cur && n < 20);
      cur = j; return MODES[j];
    }
    var mA = pick(), mB = mA, w = 0, th = (Math.random() < 0.5 ? 0.785 : 2.356) + S.rand(-0.3, 0.3), hold = 0, timer = 0;
    var md = new Float32Array(4), mx = new Float32Array(4), plate = new Float32Array([cx, cy, L, Math.min(hw, hh) * 0.05]), half = new Float32Array([hw, hh]);

    var N = Math.round(Math.max(8000, Math.min(30000, W * H / 31)));
    var X = new Float32Array(N), Y = new Float32Array(N), B = new Float32Array(N), HT = new Float32Array(N), E = new Float32Array(N);
    /* E: 粒ごとの落ち着く場所のずれ。線に幅ができて、傾きのゆるいところほど砂が広がる */
    for (i = 0; i < N; i++) {
      X[i] = cx + S.rand(-hw, hw); Y[i] = cy + S.rand(-hh, hh); B[i] = Math.random();
      E[i] = (Math.random() + Math.random() + Math.random() - 1.5) * 0.13;
    }

    /* 粗いマス目で砂の混み具合を数える。混みすぎたところの砂は散って、線に沿ってならされる */
    var CS = 8 * unit, GW = Math.ceil(W / CS) + 1, GH = Math.ceil(H / CS) + 1;
    var cnA = new Uint16Array(GW * GH), cnB = new Uint16Array(GW * GH), thPrev = 0, stir = 0;

    /* 砂の色: 金から白金へ 8 段。払われた砂は明るい白金 */
    var cols = [], hot = [];
    for (i = 0; i < 8; i++) {
      var c0 = S.mix(4, 5, Math.pow(i / 7, 2) * 0.55);
      cols.push(c0);
      hot.push([S.pal[5][0] * 1.15, S.pal[5][1] * 1.15, S.pal[5][2] * 1.15]);
    }
    var air = S.mix(4, 3, 0.45);   // 跳ねている砂は、板のふるえの色に染まる

    function switchMode() { if (w > 0) return; mB = pick(); w = 0.0001; timer = 0; S.ping(cx, cy, 0.35); }

    /* 指の下が「揺れない線」になる混ぜ方へ寄せる */
    function steer(p, dt) {
      var m = w > 0.5 ? mB : mA;
      var ix = ((p.x - cx) / L + UM) * inv | 0, iy = ((p.y - cy) / L + UM) * inv | 0;
      if (ix < 0 || iy < 0 || ix > TS || iy > TS) return;
      var f1 = G[m[0]][ix] * G[m[1]][iy], f2 = G[m[1]][ix] * G[m[0]][iy];
      if (Math.abs(f1) + Math.abs(f2) < 0.05) return;
      var d = Math.atan2(-f1, f2) - th;
      d -= Math.PI * Math.round(d / Math.PI);
      th += d * Math.min(1, dt * 5);
    }

    return {
      frame: function (dt) {
        var ptrs = S.ptr, q, np = ptrs.length, th0 = th;
        if (np) { steer(ptrs[0], dt); hold = 1.5; } else { hold -= dt; if (hold < 0) th += dt * 0.06; timer += dt; }
        if (timer > 13) switchMode();
        if (w > 0) { w += dt / 2.6; if (w >= 1) { mA = mB; w = 0; } }
        var ws = w * w * (3 - 2 * w);
        var a = Math.cos(th), b = Math.sin(th);
        var shake = 0.35 + S.k.shake * 1.3;
        md[0] = mA[0]; md[1] = mA[1]; md[2] = mB[0]; md[3] = mB[1];
        mx[0] = a; mx[1] = b; mx[2] = ws; mx[3] = S.k.shake;

        var Gn = G[mA[0]], Gm = G[mA[1]], Dn = D[mA[0]], Dm = D[mA[1]];
        var Hn = G[mB[0]], Hm = G[mB[1]], En = D[mB[0]], Em = D[mB[1]];
        var x0 = cx - hw + 1, x1 = cx + hw - 1, y0 = cy - hh + 1, y1 = cy + hh - 1;
        var C = 16 * dt, j0 = 0.4 * shake * dt * 60, j1 = 9 * shake * dt * 60, vmax = 300 * dt;
        /* 砂は少しずつ降り直す。振動が大きく変わるあいだは、たくさん跳ね上がって降り直す */
        stir += ((Math.min(1.3, Math.abs(th - th0) / Math.max(dt, 0.004)) + (w > 0 && w < 0.55 ? 0.8 : 0)) - stir) * Math.min(1, dt * 6);
        var fresh = dt * (0.03 + stir);
        var R = 78 * unit, R2 = R * R, cool = Math.pow(0.3, dt);
        /* 砂が線の上に均等に並んだときの、1 マスあたりの粒の数（おおよそ） */
        var dens = N * CS / (0.7 * (mA[0] + mA[1]) * (4 * hw * hh / L)), lim = dens * 1.25, ci, over;
        cnB.fill(0);
        for (i = 0; i < N; i++) {
          var x = X[i], y = Y[i];
          if (Math.random() < fresh) { x = cx + (Math.random() * 2 - 1) * hw; y = cy + (Math.random() * 2 - 1) * hh; }
          var ix = ((x - cx) / L + UM) * inv | 0, iy = ((y - cy) / L + UM) * inv | 0;
          var gnx = Gn[ix], gmx = Gm[ix], gny = Gn[iy], gmy = Gm[iy];
          var s = a * gnx * gmy + b * gmx * gny;
          var sx = a * Dn[ix] * gmy + b * Dm[ix] * gny, sy = a * gnx * Dm[iy] + b * gmx * Dn[iy];
          if (ws > 0) {
            var hnx = Hn[ix], hmx = Hm[ix], hny = Hn[iy], hmy = Hm[iy];
            s += (a * hnx * hmy + b * hmx * hny - s) * ws;
            sx += (a * En[ix] * hmy + b * Em[ix] * hny - sx) * ws;
            sy += (a * hnx * Em[iy] + b * hmx * En[iy] - sy) * ws;
          }
          s -= E[i];
          var amp = s < 0 ? -s : s; if (amp > 1.2) amp = 1.2;
          /* 揺れの小さいほうへ流れ、揺れているところでは跳ねる */
          var vx = -s * sx * C, vy = -s * sy * C, vv = vx * vx + vy * vy;
          if (vv > vmax * vmax) { vv = vmax / Math.sqrt(vv); vx *= vv; vy *= vv; }
          var jt = j0 + j1 * amp;
          ci = ((y / CS) | 0) * GW + ((x / CS) | 0);
          over = cnA[ci] - lim;
          if (over > 0) jt += Math.min(9, over / dens * 5) * dt * 60;
          x += vx + (Math.random() - 0.5) * jt; y += vy + (Math.random() - 0.5) * jt;
          /* 指に払われる */
          for (q = 0; q < np; q++) {
            var ex = x - ptrs[q].x, ey = y - ptrs[q].y, d2 = ex * ex + ey * ey;
            if (d2 < R2) {
              var dd = Math.sqrt(d2) || 1, f = 1 - dd / R;
              x += ex / dd * f * 5 + ptrs[q].dx * f * 0.6; y += ey / dd * f * 5 + ptrs[q].dy * f * 0.6;
              HT[i] = 1;
            }
          }
          if (x < x0) x = x0 + (x0 - x) * 0.5; else if (x > x1) x = x1 - (x - x1) * 0.5;
          if (y < y0) y = y0 + (y0 - y) * 0.5; else if (y > y1) y = y1 - (y - y1) * 0.5;
          if (x < x0) x = x0; else if (x > x1) x = x1;
          if (y < y0) y = y0; else if (y > y1) y = y1;
          X[i] = x; Y[i] = y;
          ci = ((y / CS) | 0) * GW + ((x / CS) | 0);
          cnB[ci]++;
          var br = B[i], h = HT[i], up = amp > 1 ? 1 : amp;
          if (h > 0.02) {
            HT[i] = h * cool;
            g.dot(x, y, (1 + br * 0.8 + h * 0.6) * unit, hot[0], (0.2 + 0.35 * br) * (0.35 + h * 0.4), 0.2);
          } else if (up > 0.45) {
            g.dot(x, y, (1.5 + up * 1.6) * unit, air, 0.1 + 0.12 * br, 1);
          } else {
            g.dot(x, y, (0.85 + br * 0.75 + up) * unit, cols[(br * 7.99) | 0], (0.22 + 0.42 * br) * (1 - up * 0.9), 0);
          }
        }
        var tmp = cnA; cnA = cnB; cnB = tmp;
        for (q = 0; q < np; q++) g.dot(ptrs[q].x, ptrs[q].y, 70 * unit, S.pal[4], 0.035);
      },
      uniforms: function () { return { uMd: md, uMx: mx, uPlate: plate, uHalf: half }; },
      down: function () { hold = 1.5; },
      set: function (k) { if (k === 'next') switchMode(); }
    };
  }
});
