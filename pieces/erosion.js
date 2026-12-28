/* EROSION — 上から見た島。川が谷を削る計算は JS の粗い格子で進め、GPU でなめらかにして、
   シェーダーが陰影つきの地形・海・雲に描く。谷を下る水の粒と雨は光の層 */
PULSE.piece('erosion', {
  pal: ['#03080f', '#0a2c52', '#1aa3ad', '#3d8a45', '#d0aa62', '#80604a', '#f6f1e8', '#8ff0ff'],
  look: { bloom: 0.65, thr: 0.8, grain: 0.035, vig: 0.4 },
  music: { mood: 'drift', touch: 'drop' },
  tex: ['land'],
  ctl: [
    { k: 'rain', label: 'RAIN', v: 0.5 },
    { k: 'lift', label: 'LIFT', v: 0.5 },
    { k: 'fresh', label: 'NEW', act: true }
  ],
  sims: [{
    /* 粗い格子をなめらかに引き伸ばし、時間方向にもならす。r+g/512=高さ（海は負で岸からの遠さ） b=川 a=降らせた雨の通り道 */
    name: 'ter', scale: 0.5, max: 640,
    frag: `
uniform float uInit;
uniform float uCS;     // 1 マスの大きさ（CSS px）
uniform float uSnap;   // 1 のとき、追いかけずにすぐ切り替える
vec4 cub(float f) { float f2 = f * f, f3 = f2 * f; return vec4(1. - 3. * f + 3. * f2 - f3, 4. - 6. * f2 + 3. * f3, 1. + 3. * f + 3. * f2 - 3. * f3, f3) / 6.; }
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 gq = xy / uCS, i = floor(gq), f = gq - i;
  vec4 wx = cub(f.x), wy = cub(f.y);
  ivec2 sz = textureSize(u_land, 0) - 1, b = ivec2(i);
  vec4 t = vec4(0.);
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++)
    t += texelFetch(u_land, clamp(b + ivec2(x - 1, y - 1), ivec2(0), sz), 0) * wx[x] * wy[y];
  vec4 s = texture(uSelf, uv);
  float k = (uInit > .5 || uSnap > .5) ? 1. : .14;
  float h = mix(s.r + s.g / 512., t.r, k);
  float hq = floor(h * 512.) / 512.;
  return vec4(hq, (h - hq) * 512., mix(s.b, t.g, k), mix(s.a, t.b, k));
}`
  }],
  frag: `
uniform float uHi;   // いちばん高いところ
float HH(vec2 q) { vec4 s = texture(u_ter, q); return s.r + s.g / 512.; }
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 ts = 1. / vec2(textureSize(u_ter, 0)), e = ts * 1.5;
  vec4 s = texture(u_ter, uv);
  float h = s.r + s.g / 512., t = h / uHi;
  float land = smoothstep(-.005, .003, h);
  float rough = fbm2(xy * .028);
  /* 傾き。細かい岩肌は雑音で足す */
  vec2 gr = vec2(HH(uv + vec2(e.x, 0.)) - HH(uv - vec2(e.x, 0.)), HH(uv + vec2(0., e.y)) - HH(uv - vec2(0., e.y))) / uHi;
  vec2 q = xy * .09;
  float n0 = n2(q) + .5 * n2(q * 2.3 + 7.);
  vec2 dn = vec2(n2(q + vec2(.6, 0.)) + .5 * n2(q * 2.3 + vec2(8.4, 7.)) - n0, n2(q + vec2(0., .6)) + .5 * n2(q * 2.3 + vec2(7., 8.4)) - n0);
  float slope = length(gr);
  vec3 n = normalize(vec3(-(gr * 26. + dn * (.3 + .6 * smoothstep(.25, .7, t))), 1.));
  vec3 L = normalize(vec3(-.6, -.62, .5));
  float dif = max(dot(n, L), 0.);
  /* 尾根が谷へ落とす影: 光のほうへ少しずつたどって、地面が光線より高ければ影 */
  float shd = 1.;
  vec2 ld = vec2(-.6, -.62) * ts * 3.;
  for (int i = 1; i <= 6; i++) {
    float hh = HH(uv + ld * float(i));
    shd = min(shd, smoothstep(-.035, .012, (h + float(i) * uHi * .03 - hh) / uHi));
  }
  float lit = .3 + 1.25 * dif * (.3 + .7 * shd);

  /* 陸の色: 砂浜 → 緑の低地 → 黄土の高地 → 岩 → 雪 */
  float tn = t + (rough - .5) * .14;
  vec3 green = mix(uPal[3], uPal[3] * .5 + uPal[1] * .14, smoothstep(.3, .68, fbm2(xy * .013 + 5.)));
  vec3 c = mix(uPal[4] * 1.05, green, smoothstep(.004, .026, t + (rough - .5) * .02));
  c = mix(c, uPal[4] * .82, smoothstep(.3, .52, tn));
  c = mix(c, uPal[5], smoothstep(.5, .74, tn));
  c = mix(c, uPal[5] * .75, smoothstep(.045, .11, slope) * smoothstep(.15, .4, t) * .55);
  c = mix(c, uPal[6], smoothstep(.8, .92, tn) * smoothstep(.16, .05, slope));
  c *= lit;
  /* 等高線をうすく */
  float ct = t * 14., cd = abs(fract(ct - .5) - .5) / max(fwidth(ct), 1e-4);
  c *= 1. - .22 * (1. - smoothstep(.4, 1.3, cd)) * smoothstep(.03, .08, t);
  /* 川: 水が集まるほど太く明るい。流れのきらめきを足す */
  float rv = smoothstep(.1, .27, s.b) * smoothstep(.0, .025, t);
  float shim = .8 + .2 * sin(sn2(xy * .05) * 6. + uT * 2.4);
  c = mix(c, (uPal[2] * .8 + uPal[7] * .3) * shim * (.55 + .45 * lit), rv * .92);
  c += uPal[7] * rv * smoothstep(.3, .8, s.b) * .25;
  c += (uPal[7] * .8 + uPal[6] * .15) * smoothstep(.02, .6, s.a) * land;

  /* 海: 岸に近いほど浅く明るい。波が岸へ寄せる */
  float dc = -h / .01;
  float wv = sn2(xy * .016 + vec2(uT * .05, uT * .03));
  vec3 sea = mix(uPal[2], uPal[1], smoothstep(-.5, 6.5, dc + wv));
  sea = mix(sea, uPal[0] * 1.5 + uPal[1] * .32, smoothstep(5., 30., dc + wv * 2.));
  float foam = smoothstep(.7, 1., sin(dc * 1.7 - uT * 1.0 + wv * 2.5)) * exp(-max(dc, 0.) * .38);
  sea += uPal[6] * foam * .34 + uPal[6] * smoothstep(.55, .0, abs(dc - .25)) * .3;
  sea *= .9 + .16 * sn2(xy * .011 - vec2(uT * .06, uT * .02)) + .06 * sn2(xy * .04 + vec2(uT * .1, 0.));
  sea += uPal[6] * step(.9985, h21(floor(xy / 2.) + floor(uT * 2.))) * .3 * smoothstep(1., 6., dc);
  c = mix(sea, c, land);

  /* 雲とその影がゆっくり横切る */
  vec2 cp = p * 1.15 + vec2(uT * .022, uT * .008);
  float cs = smoothstep(.58, .82, fbm2(cp + vec2(.07, .08)));
  float cl = smoothstep(.6, .88, fbm2(cp));
  c *= 1. - .36 * cs;
  c = mix(c, uPal[6] * 1.12, cl * .34);
  float tg = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 9000.) * uPtr.w;
  c += uPal[7] * tg * .1;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g;
    var CS = Math.max(5, Math.min(W, H) / 100);
    var NX = Math.ceil(W / CS) + 1, NY = Math.ceil(H / CS) + 1, N = NX * NY;
    var h = new Float32Array(N), up = new Float32Array(N), jit = new Float32Array(N), A = new Float32Array(N), WA = new Float32Array(N),
        tmp = new Float32Array(N), boost = new Float32Array(N), rec = new Int32Array(N), order = new Int32Array(N), seen = new Uint8Array(N),
        heapH = new Float32Array(N), heapI = new Int32Array(N), sd = new Float32Array(N), que = new Int32Array(N), data = new Float32Array(N * 4), bias = new Float32Array(N * 8);
    var NB8 = [-1, 1, -NX, NX, -NX - 1, -NX + 1, NX - 1, NX + 1], DX8 = [-1, 1, 0, 0, -1, 1, -1, 1], D8 = [1, 1, 1, 1, 1.414, 1.414, 1.414, 1.414];
    var T = 0, hi = 1, sl = 0.01, seed = 1, ox = 0, oy = 0, snap = 1, tick = 0, lastPing = 0;

    function hash(i, j) {
      var n = (i * 374761393 + j * 668265263 + seed * 2147483647) | 0;
      n = (n ^ (n >>> 13)) * 1274126177 | 0;
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    }
    function vnoise(x, y) {
      var i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      var a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    }
    function fbm(x, y, oct) { var s = 0, amp = 0.5; for (var o = 0; o < oct; o++) { s += vnoise(x, y) * amp; x *= 2.03; y *= 2.03; amp *= 0.5; } return s; }

    /* 持ち上がり方の地図。岸より外は持ち上がらず海になる。ゆっくり流れるので、尾根と谷も少しずつ形を変える */
    var wide = W >= H, ax = wide ? 0.6 : 0.95, ay = wide ? 0.95 : 0.6;
    function upliftRows(j0, j1) {
      var asp = NX / NY, dxT = T * 0.012, dyT = T * 0.008;
      for (var j = j0; j < j1; j++) for (var i = 0; i < NX; i++) {
        var x = i / NY * 2.4, y = j / NY * 2.4, dx = (i / NX - 0.5) * 2, dy = (j / NY - 0.5) * 2;
        var r = Math.sqrt(dx * dx * ax + dy * dy * ay);
        var coast = 0.8 + (fbm(x * 0.75 + 21 + ox + dxT * 0.3, y * 0.75 + 4 + oy, 4) - 0.47) * 1.5;
        var ed = (coast - r) / 0.26;
        ed = ed < 0 ? 0 : ed > 1 ? 1 : ed * ed * (3 - 2 * ed);
        var ee = Math.min(i, j, NX - 1 - i, NY - 1 - j) / 5;
        if (ee < 1) ed *= ee;
        up[j * NX + i] = ed * (0.22 + fbm(x + ox + dxT, y + oy + dyT, 3) * 1.3) * jit[j * NX + i];
      }
    }
    /* 低い順に水をたどる（端は海）。窪地は埋める */
    function flood() {
      var hn = 0, i, j, k, c, m = 0;
      seen.fill(0);
      function push(kk, hv) {
        var p = hn++;
        while (p > 0) { var q = (p - 1) >> 1; if (heapH[q] <= hv) break; heapH[p] = heapH[q]; heapI[p] = heapI[q]; p = q; }
        heapH[p] = hv; heapI[p] = kk;
      }
      function edge(kk) { h[kk] = 0; seen[kk] = 1; rec[kk] = -1; push(kk, 0); }
      for (i = 0; i < NX; i++) { edge(i); edge((NY - 1) * NX + i); }
      for (j = 1; j < NY - 1; j++) { edge(j * NX); edge(j * NX + NX - 1); }
      while (hn > 0) {
        c = heapI[0];
        var lastH = heapH[--hn], lastI = heapI[hn], p = 0;
        while (true) {
          var l = p * 2 + 1; if (l >= hn) break;
          var r = l + 1, s = (r < hn && heapH[r] < heapH[l]) ? r : l;
          if (heapH[s] >= lastH) break;
          heapH[p] = heapH[s]; heapI[p] = heapI[s]; p = s;
        }
        heapH[p] = lastH; heapI[p] = lastI;
        order[m++] = c;
        var ci = c % NX, hc = h[c];
        for (var d = 0; d < 8; d++) {
          var nk = c + NB8[d], ni = ci + DX8[d];
          if (ni < 0 || ni >= NX || nk < 0 || nk >= N || seen[nk]) continue;
          seen[nk] = 1;
          if (h[nk] <= hc) h[nk] = hc + 2e-5 + Math.random() * 2e-5;
          rec[nk] = c;
          push(nk, h[nk]);
        }
      }
      return m;
    }
    /* 1 歩: 水はいちばん急な隣へ流れ、集まった水が多いほど川底を削る。同時に地面は持ち上がる */
    function evolve(dt) {
      var m = flood(), i, j, k;
      for (i = 0; i < m; i++) {
        k = order[i];
        if (rec[k] < 0) continue;
        var ki = k % NX, best = rec[k], bs = 0, hk = h[k];
        if (ki === 0 || ki === NX - 1) continue;
        for (var d = 0; d < 8; d++) {
          var nk = k + NB8[d];
          if (nk < 0 || nk >= N) continue;
          var sp = (hk - h[nk]) / D8[d] * bias[k * 8 + d];   // マスごとの癖で、川筋が曲がりくねる
          if (sp > bs) { bs = sp; best = nk; }
        }
        rec[k] = best;
      }
      for (k = 0; k < N; k++) { WA[k] = boost[k] * 60; A[k] = 1 + WA[k]; }
      for (i = m - 1; i >= 0; i--) { k = order[i]; if (rec[k] >= 0) { A[rec[k]] += A[k]; WA[rec[k]] += WA[k]; } }
      var K = (0.014 + S.k.rain * 0.045) * dt, U = (0.006 + S.k.lift * 0.02) * dt;
      for (i = 0; i < m; i++) {
        k = order[i];
        var r = rec[k];
        if (r < 0) continue;
        var df = r - k, dd = (df === 1 || df === -1 || df === NX || df === -NX) ? 1 : 1.414;
        var F = K * Math.sqrt(A[k]) / dd;
        h[k] = (h[k] + up[k] * U + F * h[r]) / (1 + F);
      }
      /* 斜面をわずかにならす */
      var D = Math.min(0.2, 0.06 * dt);
      for (j = 1; j < NY - 1; j++) for (i = 1; i < NX - 1; i++) { k = j * NX + i; tmp[k] = (h[k - 1] + h[k + 1] + h[k - NX] + h[k + NX] - 4 * h[k]) * D; }
      for (j = 1; j < NY - 1; j++) for (i = 1; i < NX - 1; i++) { k = j * NX + i; h[k] += tmp[k]; }
    }
    /* シェーダーへ渡す: 高さ（海は岸からの遠さを負で）・川の太さ・降らせた雨の通り道 */
    function upload(now) {
      var k, mx = 0, qh = 0, qt = 0;
      for (k = 0; k < N; k += 2) if (h[k] > mx) mx = h[k];
      hi = now ? mx : hi + (mx - hi) * 0.05;
      sl = hi * 0.014;
      for (k = 0; k < N; k++) { if (h[k] > sl) { sd[k] = 0; que[qt++] = k; } else sd[k] = -1; }
      while (qh < qt) {
        var c = que[qh++], ci = c % NX, nd = sd[c] + 1;
        if (ci > 0 && sd[c - 1] < 0) { sd[c - 1] = nd; que[qt++] = c - 1; }
        if (ci < NX - 1 && sd[c + 1] < 0) { sd[c + 1] = nd; que[qt++] = c + 1; }
        if (c >= NX && sd[c - NX] < 0) { sd[c - NX] = nd; que[qt++] = c - NX; }
        if (c < N - NX && sd[c + NX] < 0) { sd[c + NX] = nd; que[qt++] = c + NX; }
      }
      for (k = 0; k < N; k++) {
        var o = k * 4, a = Math.sqrt(A[k]);
        data[o] = h[k] > sl ? h[k] - sl : -(sd[k] < 0 ? 40 : sd[k]) * 0.01;
        data[o + 1] = a < 3 ? 0 : a > 25 ? 1 : (a - 3) / 22;
        a = h[k] > sl ? Math.sqrt(WA[k]) / 34 : 0;
        data[o + 2] = a > 1 ? 1 : a;
        data[o + 3] = 1;
      }
      S.tex('land', NX, NY, data, { fmt: 'rgba32f', linear: false });
    }
    function terrain() {
      seed = (Math.random() * 100000) | 0; ox = Math.random() * 40; oy = Math.random() * 40;
      for (var j = 0; j < NY; j++) for (var i = 0; i < NX; i++) {
        h[j * NX + i] = fbm(i / NY * 4 + 9, j / NY * 4 + 3, 5) * 0.3 + Math.random() * 0.05;
        jit[j * NX + i] = 0.75 + Math.random() * 0.5;
      }
      for (var b = 0; b < N * 8; b++) bias[b] = 0.5 + Math.random();
      upliftRows(0, NY);
      boost.fill(0);
      for (var q = 0; q < N; q++) h[q] *= up[q] > 0 ? Math.min(1, up[q] * 3) : 0;
      /* 開いたときから谷が刻まれているよう、先に時間を進めておく */
      var t0 = performance.now();
      for (q = 0; q < 110 && performance.now() - t0 < 320; q++) evolve(q < 20 ? 14 : 6);
      upload(true);
      snap = 1;
    }
    terrain();

    /* 谷を下る水の粒。いまいるマスから、流れ先のマスへ進む */
    var PN = Math.round(Math.max(260, Math.min(760, W * H / 1500)));
    var pk = new Int32Array(PN), pf = new Float32Array(PN), pj = new Float32Array(PN * 2), pb = new Float32Array(PN);
    function place(i, k, bright) { pk[i] = k; pf[i] = Math.random(); pb[i] = bright; pj[i * 2] = S.rand(-0.32, 0.32) * CS; pj[i * 2 + 1] = S.rand(-0.32, 0.32) * CS; }
    function respawn(i) {
      var k = 0;
      for (var t = 0; t < 12; t++) { k = (Math.random() * N) | 0; if (h[k] > sl * 2 && rec[k] >= 0) break; }
      place(i, k, 0);
    }
    for (var i = 0; i < PN; i++) respawn(i);
    var pn = 0;   // 雨から生まれた粒を入れていく場所
    var drops = [], rings = [];

    return {
      frame: function (dt) {
        T += dt; tick++;
        var i, k, r;
        /* 地形は 5 フレームに 1 歩。持ち上がり方の地図は、何行かずつ作り直す */
        if (tick % 5 === 0) {
          evolve(2.5 + S.k.rain * 2.5);
          for (k = 0; k < N; k++) if (boost[k] > 0) boost[k] = boost[k] > 0.004 ? boost[k] * 0.93 : 0;
          upload(false);
        } else {
          var rows = Math.ceil(NY / 40), j0 = (tick * rows) % NY;
          upliftRows(j0, Math.min(NY, j0 + rows));
        }

        var col = S.pal[7], wh = S.pal[6];
        for (i = 0; i < PN; i++) {
          k = pk[i]; r = rec[k];
          if (r < 0 || h[k] <= sl) { if (pb[i] > 0.5 || Math.random() < 0.2) respawn(i); else pb[i] = 0; continue; }
          var a4 = Math.sqrt(Math.sqrt(A[k])), sp = Math.min(8.5, 2.2 + a4 * 1.1);
          pf[i] += sp * dt;
          var kx = (k % NX) * CS + pj[i * 2], ky = (k / NX | 0) * CS + pj[i * 2 + 1];
          var dx = (r % NX) * CS + pj[i * 2] - kx, dy = (r / NX | 0) * CS + pj[i * 2 + 1] - ky;
          var f = pf[i], x = kx + dx * f, y = ky + dy * f, br = pb[i];
          g.line(x - dx * 0.85, y - dy * 0.85, x, y, 1.5 + br * 0.8 + a4 * 0.12, br > 0.5 ? wh : col, Math.min(0.6, 0.16 + a4 * 0.05) + br * 0.2);
          if (f >= 1) {
            pf[i] = f - 1; pk[i] = r;
            if (h[r] <= sl) {
              if (T - lastPing > 4 && Math.random() < 0.05) { lastPing = T; S.ping(x, y, 0.2); }
              if (br > 0.5 && rings.length < 30) rings.push({ x: x + dx, y: y + dy, t: 0 });
            }
          }
          if (br > 0) pb[i] = Math.max(0, br - dt * 0.07);
        }

        /* 触っているところに雨が降る */
        for (i = 0; i < S.ptr.length; i++) {
          var p = S.ptr[i];
          for (k = 0; k < 2; k++) if (drops.length < 90) {
            var an = Math.random() * 6.2832, rd = Math.sqrt(Math.random()) * 46;
            drops.push({ x: p.x + Math.cos(an) * rd, y: p.y + Math.sin(an) * rd * 0.8, t: 0 });
          }
          g.dot(p.x, p.y, 54, col, 0.1);
        }
        for (i = drops.length - 1; i >= 0; i--) {
          var d = drops[i]; d.t += dt / 0.32;
          if (d.t < 1) {
            var fall = (1 - d.t) * 150;
            g.line(d.x - fall * 0.22, d.y - fall, d.x - fall * 0.22 - 3.5, d.y - fall - 16, 1.6, wh, 0.55);
            continue;
          }
          drops.splice(i, 1);
          var gi = Math.max(1, Math.min(NX - 2, Math.round(d.x / CS))), gj = Math.max(1, Math.min(NY - 2, Math.round(d.y / CS))), kk = gj * NX + gi;
          if (h[kk] > sl) {
            boost[kk] = Math.min(4, boost[kk] + 0.6);
            if (Math.random() < 0.6) { place(pn, kk, 1); pf[pn] = 0; pn = (pn + 1) % PN; }
            g.dot(d.x, d.y, 7, wh, 0.6);
          } else if (rings.length < 30) rings.push({ x: d.x, y: d.y, t: 0 });
        }
        for (i = rings.length - 1; i >= 0; i--) {
          var rg = rings[i]; rg.t += dt;
          var ra = 1 - rg.t / 1.1;
          if (ra <= 0) { rings.splice(i, 1); continue; }
          var rr = 3 + rg.t * 26, qx = rg.x + rr, qy = rg.y;
          for (k = 1; k <= 12; k++) {
            var aa = k / 12 * 6.2832, nx = rg.x + Math.cos(aa) * rr, ny = rg.y + Math.sin(aa) * rr * 0.8;
            g.seg(qx, qy, nx, ny, 1.4, wh, 0.4 * ra);
            qx = nx; qy = ny;
          }
        }
      },
      uniforms: function () { var s = snap; snap = 0; return { uHi: Math.max(1e-4, hi - sl), uCS: CS, uSnap: s }; },
      set: function (k) { if (k === 'fresh') { terrain(); for (var i = 0; i < PN; i++) respawn(i); } }
    };
  }
});
