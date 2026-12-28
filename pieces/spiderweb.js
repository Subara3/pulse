/* SPIDERWEB — 朝の林の逆光に張られた巣。糸の網を JS で解いて光の線で描き、露を光の粒で描く。奥の木漏れ日はシェーダー */
PULSE.piece('spiderweb', {
  pal: ['#020604', '#081a10', '#2f7a34', '#ffc45a', '#cfe6f2', '#fffaf0', '#9ad04a'],
  look: { bloom: 0.95, thr: 0.5, grain: 0.035, vig: 0.42 },
  music: { mood: 'dawn', touch: 'pluck' },
  ctl: [
    { k: 'wind', label: 'WIND', v: 0.45 },
    { k: 'dew', label: 'DEW', v: 0.6 },
    { k: 'fresh', label: 'NEW', act: true }
  ],
  frag: `
/* 奥の林: ピントの外れた木漏れ日の玉。左上から朝日が差す */
vec3 boke(vec2 q, float sc, float seed, vec2 sun) {
  vec2 s = q * sc, id = floor(s);
  vec3 acc = vec3(0.);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = id + vec2(float(i), float(j));
    vec2 h = h22(g + seed);
    float r = .22 + .3 * h21(g * 1.7 + seed);
    vec2 c = g + .5 + (h - .5) * .8 + .07 * vec2(sin(uT * .31 + h.x * 20.), cos(uT * .27 + h.y * 20.));
    float d = length(s - c) / r;
    float disc = smoothstep(1., .86, d) * (.55 + .45 * smoothstep(.5, 1., d));
    float lit = pow(h21(g + seed + 9.3), 2.6) * (.55 + .45 * sin(uT * (.35 + h.x * .5) + h.y * 40.));
    float warm = sat(1.05 - length(c / sc - sun) * .7 + (h.x - .5) * .4);
    vec3 leaf = mix(uPal[2], uPal[6], h.y * h.y);
    acc += mix(leaf, uPal[3], warm * warm) * disc * lit * (.5 + warm * .8);
  }
  return acc;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 sun = vec2(-uRes.x / min(uRes.x, uRes.y) * .8, -.9);
  float sd = length(p - sun);
  vec3 c = mix(uPal[0], uPal[1], .35 + .65 * fbm2(p * 1.1 + vec2(uT * .01, 3.)));
  c += uPal[2] * .07 * fbm2(p * 2.3 - uT * .015);
  c += boke(p + vec2(uT * .004, 0.), 1.25, 3., sun) * .3;
  c += boke(p * rot(.6) - vec2(0., uT * .003), 2.3, 17., sun) * .24;
  c += boke(p * rot(-.4) + vec2(uT * .002, 5.), 4.2, 31., sun) * .16;
  /* 朝日のにじみ */
  c += uPal[3] * (.12 * exp(-sd * 2.2) + .012 * exp(-sd * .8));
  /* 指のまわりが少し温かくなる */
  c += uPal[3] * .03 * uPtr.w * exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 30000.);
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g, m = Math.min(W, H);
    var unit = Math.max(0.7, Math.min(1.35, m / 720));
    var FOC = 900, cx = W / 2, cy = H / 2, T = S.rand(0, 50);
    var webs = [], ND = 4;
    var sunX = -W * 0.1, sunY = -H * 0.25;
    var silver = S.pal[4], gold = S.pal[3], white = S.pal[5], col = [0, 0, 0];
    /* こぼれ落ちる露 */
    var NF = 360, fx = new Float32Array(NF), fy = new Float32Array(NF), fvx = new Float32Array(NF), fvy = new Float32Array(NF), fl = new Float32Array(NF), fr = new Float32Array(NF), fi = 0;

    function rayLen(hx, hy, dx, dy) {
      var t = 1e9;
      if (dx > 1e-6) t = Math.min(t, (W - hx) / dx);
      if (dx < -1e-6) t = Math.min(t, -hx / dx);
      if (dy > 1e-6) t = Math.min(t, (H - hy) / dy);
      if (dy < -1e-6) t = Math.min(t, -hy / dy);
      return t;
    }
    function makeWeb(prebuilt) {
      var N = Math.max(22, Math.min(34, Math.round(Math.sqrt(W * H) / 30)));
      var K = Math.max(16, Math.min(28, Math.round(Math.max(W, H) / 42))), K0 = 2.2;
      var hx = W * (0.5 + S.rand(-0.09, 0.09)), hy = H * (0.47 + S.rand(-0.08, 0.08));
      var NP = 1 + N * K + N;
      var w = { N: N, K: K, NP: NP, hx: hx, hy: hy,
        x: new Float32Array(NP), y: new Float32Array(NP), z: new Float32Array(NP),
        ox: new Float32Array(NP), oy: new Float32Array(NP), oz: new Float32Array(NP),
        px: new Float32Array(NP), py: new Float32Array(NP), nv: new Float32Array(NP),
        fix: new Uint8Array(NP), heat: new Float32Array(NP), alpha: 1, fade: 0, hold: 0 };
      var rot = S.rand(0, 6.28);
      function put(i, x, y) { w.x[i] = w.ox[i] = x; w.y[i] = w.oy[i] = y; }
      put(0, hx, hy);
      for (var s = 0; s < N; s++) {
        var a = rot + (s + S.rand(-0.18, 0.18)) / N * Math.PI * 2;
        var dx = Math.cos(a), dy = Math.sin(a), L = rayLen(hx, hy, dx, dy) + 30;
        /* 横糸の届く範囲は、画面の縁と円の中間の形 */
        var Ls = Math.min(L * 0.96, Math.pow(L, 0.68) * Math.pow(m * 0.56, 0.32));
        for (var k = 0; k < K; k++) {
          var f = (K0 + k + s / N + S.rand(-0.22, 0.22)) / (K0 + K);
          put(1 + s * K + k, hx + dx * Ls * f, hy + dy * Ls * f);
        }
        var an = 1 + N * K + s;
        put(an, hx + dx * L, hy + dy * L); w.fix[an] = 1;
      }
      /* 糸: 縦糸を先に、横糸は外側から内側への順（クモが張る順） */
      var A = [], B = [], R = [];
      function link(a, b, slack) { A.push(a); B.push(b); R.push(Math.hypot(w.x[a] - w.x[b], w.y[a] - w.y[b]) * slack); }
      for (s = 0; s < N; s++) {
        link(0, 1 + s * K, 0.97);
        for (k = 0; k < K - 1; k++) link(1 + s * K + k, 1 + s * K + k + 1, 0.97);
        link(1 + s * K + K - 1, 1 + N * K + s, 0.97);
      }
      w.nSpoke = A.length;
      for (var j = N * K - 1; j >= 0; j--) {
        var kk = Math.floor(j / N), ss = j % N;
        if (ss < N - 1) link(1 + ss * K + kk, 1 + (ss + 1) * K + kk, 1.0);
        else if (kk + 1 < K) link(1 + ss * K + kk, 1 + kk + 1, 1.0);
      }
      w.nSpiral = A.length - w.nSpoke; w.NL = A.length;
      w.A = new Int32Array(A); w.B = new Int32Array(B); w.R = new Float32Array(R); w.gl = new Float32Array(A.length);
      /* 露: 横糸 1 本に ND 粒。ds=いまの大きさ（落ちると 0 に戻り、また結ぶ） */
      var nd = w.nSpiral * ND;
      w.dt = new Float32Array(nd); w.dr = new Float32Array(nd); w.dp = new Float32Array(nd); w.ds = new Float32Array(nd);
      w.built = Math.floor(w.nSpiral * prebuilt);
      for (var d = 0; d < nd; d++) {
        w.dt[d] = ((d % ND) + 0.5 + S.rand(-0.3, 0.3)) / ND;
        w.dr[d] = Math.random(); w.dp[d] = S.rand(0, 6.28);
        w.ds[d] = (d / ND | 0) < w.built ? 1 : 0;
      }
      w.rate = w.nSpiral / Math.max(40, Math.min(70, w.nSpiral / 12));
      return w;
    }
    function renew(pre) { if (webs[0]) webs[0].fade = 1; webs.unshift(makeWeb(pre)); if (webs.length > 3) webs.length = 3; }
    renew(0.72);

    function spill(x, y, vx, vy, r) {
      fx[fi] = x; fy[fi] = y; fvx[fi] = vx; fvy[fi] = vy; fl[fi] = 1; fr[fi] = r; fi = (fi + 1) % NF;
    }

    function simulate(w, h, live) {
      var NP = w.NP, x = w.x, y = w.y, z = w.z, ox = w.ox, oy = w.oy, oz = w.oz, fix = w.fix, nv = w.nv;
      var wind = S.k.wind, str = wind * (Math.sin(T * 0.21) * 0.7 + Math.sin(T * 0.57 + 1.3) * 0.4 + 0.25);
      var R = m * 0.2, R2 = R * R, h2 = h * h, ptrs = S.ptr, q, i;
      for (i = 0; i < NP; i++) {
        if (fix[i]) continue;
        var vx = (x[i] - ox[i]) * 0.985, vy = (y[i] - oy[i]) * 0.985, vz = (z[i] - oz[i]) * 0.972;
        nv[i] = vx * vx + vy * vy;
        ox[i] = x[i]; oy[i] = y[i]; oz[i] = z[i];
        /* 風: 面を前後に押す。場所ごとに強さがずれるので巣がうねる */
        var gg = Math.sin(x[i] * 0.004 + T * 0.8) * 0.5 + Math.sin(y[i] * 0.005 - T * 0.6) * 0.5;
        var az = str * (900 + 800 * gg) - z[i] * 4;
        x[i] += vx + str * 60 * (0.6 + gg) * h2; y[i] += vy + (18 + str * 30 * Math.sin(x[i] * 0.006 + T * 0.4)) * h2; z[i] += vz + az * h2;
        /* 指: まわりの結び目をたぐり寄せる */
        if (live) for (q = 0; q < ptrs.length; q++) {
          var dx = x[i] - ptrs[q].x, dy = y[i] - ptrs[q].y, d2 = dx * dx + dy * dy;
          if (d2 < R2) {
            var f = 1 - Math.sqrt(d2) / R, wq = f * f * 0.3;
            x[i] -= dx * 0.7 * wq; y[i] -= dy * 0.7 * wq; z[i] *= 1 - wq;
            if (f > w.heat[i]) w.heat[i] = f;
          }
        }
      }
      var A = w.A, B = w.B, RL = w.R, nAct = w.nSpoke + Math.min(w.nSpiral, Math.floor(w.built));
      for (var it = 0; it < 5; it++) {
        for (var l = 0; l < nAct; l++) {
          var a = A[l], b = B[l];
          var ex = x[b] - x[a], ey = y[b] - y[a], ez = z[b] - z[a];
          var len = Math.sqrt(ex * ex + ey * ey + ez * ez);
          if (len <= RL[l] || len < 1e-6) continue;
          var wa = fix[a] ? 0 : 1, wb = fix[b] ? 0 : 1, ws = wa + wb;
          if (!ws) continue;
          var c = (len - RL[l]) / len / ws * 0.9;
          x[a] += ex * c * wa; y[a] += ey * c * wa; z[a] += ez * c * wa;
          x[b] -= ex * c * wb; y[b] -= ey * c * wb; z[b] -= ez * c * wb;
        }
      }
    }

    function drawWeb(w, dt) {
      var al = w.alpha, NP = w.NP, A = w.A, B = w.B, px = w.px, py = w.py, z = w.z, heat = w.heat, i, l, a, b;
      for (i = 0; i < NP; i++) { var s = FOC / (FOC + z[i]); px[i] = cx + (w.x[i] - cx) * s; py[i] = cy + (w.y[i] - cy) * s; }
      var nb = Math.floor(w.built), nAct = w.nSpoke + Math.min(w.nSpiral, nb);
      var lw = 0.95 * unit, gla = w.gl;
      /* 糸: 朝日を囲む向きの糸と、風で傾いた糸が照る */
      for (l = 0; l < nAct; l++) {
        a = A[l]; b = B[l];
        var ex = px[b] - px[a], ey = py[b] - py[a], mx = (px[a] + px[b]) * 0.5 - sunX, my = (py[a] + py[b]) * 0.5 - sunY;
        var cs = (ex * mx + ey * my) / (Math.sqrt((ex * ex + ey * ey) * (mx * mx + my * my)) + 1e-6);
        var tilt = (z[b] - z[a]) / w.R[l], spiral = l >= w.nSpoke;
        var arc = 1 - cs * cs; arc *= arc; arc *= arc;
        var gl = Math.min(1, arc * 0.75 + Math.exp(-Math.pow((tilt - 0.1) * 8, 2)) * 0.55);
        gla[l] = gl;
        var ht = Math.min(heat[a], heat[b]);
        var k = Math.min(1, gl * 0.3 + ht);
        col[0] = silver[0] + (gold[0] - silver[0]) * k; col[1] = silver[1] + (gold[1] - silver[1]) * k; col[2] = silver[2] + (gold[2] - silver[2]) * k;
        g.line(px[a], py[a], px[b], py[b], lw * (1 + ht * 0.7), col, ((spiral ? 0.1 : 0.09) + gl * (spiral ? 0.55 : 0.3) + ht * 0.45) * al);
      }
      /* こしき: 中心の細かい輪 */
      var N = w.N, K = w.K;
      for (var hr = 1; hr <= 4; hr++) {
        var hf = hr / 5.2 + 0.03 * Math.sin(hr * 9.1), s0 = N - 1;
        for (var s1 = 0; s1 < N; s0 = s1++) {
          a = 1 + s0 * K; b = 1 + s1 * K;
          g.line(px[0] + (px[a] - px[0]) * hf, py[0] + (py[a] - py[0]) * hf, px[0] + (px[b] - px[0]) * hf, py[0] + (py[b] - py[0]) * hf, lw, silver, 0.22 * al);
        }
      }
      /* クモ: いま張っている 1 本の先にいる */
      var spider = null;
      if (nb < w.nSpiral) {
        l = w.nSpoke + nb; a = A[l]; b = B[l];
        var f = w.built - nb, sx = px[a] + (px[b] - px[a]) * f, sy = py[a] + (py[b] - py[a]) * f;
        g.line(px[a], py[a], sx, sy, lw, white, 0.7 * al);
        spider = { x: sx, y: sy, a: Math.atan2(py[b] - py[a], px[b] - px[a]) };
      } else if (!w.fade) spider = { x: px[0], y: py[0], a: 1.5708 };   // 張り終えたら、中心で待つ
      /* 露 */
      var nd = Math.min(w.nSpiral, nb) * ND, lim = S.k.dew, ds = w.ds, nv = w.nv, shake = 16 * unit * unit, grow = dt * 0.13;
      for (var d = 0; d < nd; d++) {
        var r0 = w.dr[d];
        if (r0 > lim) continue;
        l = w.nSpoke + (d / ND | 0); a = A[l]; b = B[l];
        var sz = ds[d];
        if (sz < 1) { sz = ds[d] = Math.min(1, sz + grow * (0.5 + r0)); }
        var t = w.dt[d], dx = px[a] + (px[b] - px[a]) * t, dy = py[a] + (py[b] - py[a]) * t;
        /* 糸が強く揺れると、露がこぼれる */
        if (sz > 0.4 && (nv[a] > shake || nv[b] > shake) && heat[a] + heat[b] > 0.05 && Math.random() < 0.3) {
          spill(dx, dy, (w.x[a] - w.ox[a]) * 30 + S.rand(-20, 20), (w.y[a] - w.oy[a]) * 30 - S.rand(0, 40), 0.8 + sz);
          ds[d] = 0; continue;
        }
        var big = 1 - r0 / (lim + 0.001); big = big * big;
        var tw = 0.5 + 0.5 * Math.sin(T * (0.6 + r0) + w.dp[d]);
        var gl2 = gla[l];
        var hh = Math.min(1, Math.max(heat[a], heat[b]) + gl2 * 0.45);
        col[0] = white[0] + (gold[0] - white[0]) * hh; col[1] = white[1] + (gold[1] - white[1]) * hh; col[2] = white[2] + (gold[2] - white[2]) * hh;
        var rr = (0.95 + 1.7 * big) * unit * sz;
        g.dot(dx, dy, rr, col, (0.3 + 0.3 * tw + gl2 * 0.7) * al, 0.35);
        if (big > 0.6) g.dot(dx, dy, rr * 3.6, hh > 0.4 ? gold : w.dp[d] > 4.6 ? S.pal[6] : silver, (0.03 + 0.07 * tw * tw + gl2 * 0.12) * al * sz);
      }
      if (spider) drawSpider(spider, al);
    }
    function drawSpider(s, al) {
      var c = Math.cos(s.a), n = Math.sin(s.a), u = 2.3 * unit, dark = S.pal[0];
      for (var side = -1; side <= 1; side += 2) for (var k = 0; k < 4; k++) {
        var la = (k - 1.5) * 0.5 + side * Math.PI / 2, sw = Math.sin(T * 9 + k * 1.7 + side) * 0.18;
        var ca = Math.cos(la + sw), na = Math.sin(la + sw);
        var kx = s.x + (c * ca - n * na) * 6 * u, ky = s.y + (n * ca + c * na) * 6 * u;
        var ex = s.x + (c * ca - n * na) * 11 * u + c * (k - 1.5) * 2.4 * u, ey = s.y + (n * ca + c * na) * 11 * u + n * (k - 1.5) * 2.4 * u;
        g.line(s.x, s.y, kx, ky, 1.5 * u, gold, 0.55 * al); g.line(kx, ky, ex, ey, 1.2 * u, gold, 0.45 * al);
      }
      /* 逆光なので体は影、縁だけが光る */
      g.disc(s.x - c * 3.6 * u, s.y - n * 3.6 * u, 4.6 * u, gold, 0.9 * al); g.disc(s.x - c * 3.6 * u, s.y - n * 3.6 * u, 3.7 * u, dark, al);
      g.disc(s.x + c * 2.2 * u, s.y + n * 2.2 * u, 3 * u, gold, 0.9 * al); g.disc(s.x + c * 2.2 * u, s.y + n * 2.2 * u, 2.2 * u, dark, al);
    }

    return {
      frame: function (dt) {
        T += dt;
        var cur = webs[0], k, i;
        if (cur.built < cur.nSpiral) {
          var before = Math.floor(cur.built / cur.N);
          cur.built = Math.min(cur.nSpiral, cur.built + cur.rate * dt);
          if (Math.floor(cur.built / cur.N) !== before && before % 3 === 0) S.ping(cur.hx, cur.hy, 0.2);
        } else { cur.hold += dt; if (cur.hold > 30) renew(0.4); }
        var n = dt > 0.025 ? 2 : 1, h = dt / n;
        for (k = webs.length - 1; k >= 0; k--) {
          var w = webs[k];
          if (w.fade) { w.alpha -= dt / 4; if (w.alpha <= 0) { webs.splice(k, 1); continue; } }
          for (var s = 0; s < n; s++) simulate(w, h, k === 0);
          var G = w.heat, dec = dt * (S.ptr.length ? 0.5 : 0.8);
          for (i = 0; i < w.NP; i++) if (G[i] > 0) G[i] = Math.max(0, G[i] - dec);
          drawWeb(w, dt);
        }
        /* ときどき、重くなった露がひとつ落ちる */
        if (Math.random() < dt * 0.7) {
          var d = Math.floor(Math.random() * Math.min(cur.nSpiral, Math.floor(cur.built)) * ND);
          if (cur.ds[d] >= 1 && cur.dr[d] < S.k.dew) {
            var l = cur.nSpoke + (d / ND | 0), a = cur.A[l], b = cur.B[l], t = cur.dt[d];
            spill(cur.px[a] + (cur.px[b] - cur.px[a]) * t, cur.py[a] + (cur.py[b] - cur.py[a]) * t, 0, 0, 2);
            cur.ds[d] = 0;
          }
        }
        for (i = 0; i < NF; i++) {
          if (fl[i] <= 0) continue;
          fvy[i] += 620 * dt; fvx[i] *= 1 - dt; fx[i] += fvx[i] * dt; fy[i] += fvy[i] * dt;
          fl[i] -= dt * 0.55;
          if (fy[i] > H + 20) { fl[i] = 0; continue; }
          var a2 = Math.min(1, fl[i] * 2.5);
          g.line(fx[i], fy[i], fx[i] - fvx[i] * 0.035, fy[i] - fvy[i] * 0.035, fr[i] * 1.3 * unit, gold, 0.55 * a2);
          g.dot(fx[i], fy[i], fr[i] * 1.5 * unit, white, 0.8 * a2, 0.5);
        }
        for (k = 0; k < S.ptr.length; k++) g.dot(S.ptr[k].x, S.ptr[k].y, 70 * unit, gold, 0.04);
      },
      /* なぞると、寄せた糸が指についてくる */
      drag: function (p) {
        var w = webs[0], R = m * 0.2, mx = 30 * unit;
        var ddx = Math.max(-mx, Math.min(mx, p.dx)), ddy = Math.max(-mx, Math.min(mx, p.dy));
        for (var i = 0; i < w.NP; i++) {
          if (w.fix[i]) continue;
          var ex = w.x[i] - p.x, ey = w.y[i] - p.y, d2 = ex * ex + ey * ey;
          if (d2 > R * R) continue;
          var f = 1 - Math.sqrt(d2) / R; f *= f;
          w.x[i] += ddx * f * 0.6; w.y[i] += ddy * f * 0.6;
        }
      },
      set: function (k) { if (k === 'fresh') renew(0.12); }
    };
  }
});
