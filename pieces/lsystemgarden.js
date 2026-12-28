/* L-SYSTEM GARDEN — 夕方の庭。空と丘はシェーダー、草木と花と綿毛は光の層（塗りの線と円）で描く */
PULSE.piece('lsystemgarden', {
  pal: ['#040a0c', '#143a44', '#2c7a4c', '#a8e06a', '#ff7fa3', '#ffd56b', '#fff4e0', '#f0854a'],
  look: { bloom: 0.75, thr: 0.8, grain: 0.035, vig: 0.36 },
  music: { mood: 'wood', touch: 'pluck' },
  ctl: [
    { k: 'wind', label: 'WIND', v: 0.45 },
    { k: 'grow', label: 'GROW', v: 0.5 }
  ],
  frag: `
/* 夕焼けの空、低い日、遠い丘 2 枚。草木はこの手前に影絵で重なる */
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float asp = uRes.x / uRes.y;
  vec2 d = (xy - uRes * vec2(.69, .79)) / min(uRes.x, uRes.y);
  float r = length(d);
  vec3 c = mix(uPal[0] * 1.2, uPal[1] * 1.15, smoothstep(0., .8, uv.y));
  c = mix(c, uPal[7] * .8, smoothstep(.5, .93, uv.y) * .6 * exp(-r * 2.3));
  c += uPal[4] * .1 * exp(-pow((uv.y - .58) * 4., 2.) - r * .9);
  c += uPal[7] * exp(-r * 4.2) * .7 + uPal[5] * exp(-r * 13.) * .8;
  c += uPal[5] * 1.8 * smoothstep(.062, .056, r);
  /* 横に流れるうすい雲 */
  float cl = fbm2(vec2(uv.x * asp * 1.5 + uT * .01, uv.y * 8.));
  c += (uPal[4] * .2 + uPal[7] * .16) * smoothstep(.48, .78, cl) * smoothstep(.15, .6, uv.y) * exp(-r * 2.4);
  float st = step(.9965, h21(floor(xy / 2.5))) * smoothstep(.45, .05, uv.y);
  c += uPal[6] * st * (.25 + .2 * sin(uT * 1.3 + xy.x));
  float h1 = .8 + .045 * sin(uv.x * asp * 2.9 + 1.) + .035 * fbm2(vec2(uv.x * asp * 3.5, 3.));
  c = mix(c, uPal[1] * .6 + uPal[7] * .06, smoothstep(h1 - .003, h1 + .003, uv.y) * .88);
  float h2 = .885 + .035 * sin(uv.x * asp * 1.9 + 4.) + .03 * fbm2(vec2(uv.x * asp * 5., 8.));
  c = mix(c, uPal[0] * 1.6 + uPal[1] * .22, smoothstep(h2 - .003, h2 + .003, uv.y) * .94);
  /* 地面近くのもや */
  c += uPal[7] * .05 * smoothstep(.7, 1., uv.y) * fbm2(vec2(uv.x * asp * 2. - uT * .02, uv.y * 3.));
  c *= 1. - .75 * smoothstep(.9, 1., uv.y);
  return vec4(c, 1.);
}`,
  make: function (S) {
    var g = S.g, W = S.W, H = S.H, PI = Math.PI;
    var unit = Math.max(0.75, Math.min(1.5, Math.min(W, H) / 720));
    var rgb = S.hex.map(function (h) { var n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; });
    /* 色 a と b を混ぜ、奥のものほど暗く青緑に沈める。warm は夕日に近い株ほど橙に寄せる量 */
    function tone(a, b, t, z, k, warm) {
      var x = rgb[a], y = rgb[b], far = rgb[1], sun = rgb[7], o = [0, 0, 0], dim = (0.42 + 0.58 * z) * (k || 1), f = (1 - z) * 0.5;
      for (var i = 0; i < 3; i++) {
        var v = x[i] + (y[i] - x[i]) * t;
        v = (v + (far[i] - v) * f) * dim;
        v += (sun[i] - v) * (warm || 0);
        o[i] = Math.pow(Math.min(1.1, v / 255), 2.2);
      }
      return o;
    }

    /* 草木の種類。文字列の書き換え規則で枝ぶりが決まる。it は [奥の株, 手前の株] の書き換え回数 */
    var SPECIES = [
      { ax: 'X', rules: { X: 'F+[[X]-X]-F[-FX]+X', F: 'FF' }, ang: 22, it: [4, 5], hgt: 1.0, fl: 4, ft: 0, fp: 0.5, leaf: 0.7 },
      { ax: 'X', rules: { X: 'F[-X]F[+X]-X', F: 'FF' }, ang: 15, it: [5, 6], hgt: 1.18, fl: 5, ft: 1, fp: 0.7, leaf: 0.45 },
      { ax: 'X', rules: { X: 'F[+X][-X]FX', F: 'FF' }, ang: 25, it: [5, 6], hgt: 0.92, fl: 6, ft: 2, fp: 0.55, leaf: 0.5 },
      { ax: 'F', rules: { F: 'FF-[-F+F+F]+[+F-F-F]' }, ang: 21, it: [2, 3], hgt: 0.82, fl: 4, ft: 0, fp: 0.12, leaf: 0.95 },
      { ax: 'F', rules: { F: 'F[+F]F[-F][F]' }, ang: 20, it: [3, 4], hgt: 0.74, fl: 5, ft: 0, fp: 0.3, leaf: 0.8 }
    ];
    SPECIES.forEach(function (s) {
      s.str = s.it.map(function (n) {
        var str = s.ax;
        for (var i = 0; i < n; i++) { var out = ''; for (var q = 0; q < str.length; q++) out += s.rules[str[q]] || str[q]; str = out; }
        return str;
      });
    });

    var plants = [], wells = [], T = 0, spCount = 0;
    function makePlant(x, z, pre) {
      var sp = SPECIES[(spCount++ * 2 + (Math.random() < 0.3 ? 1 : 0)) % SPECIES.length];
      var str = sp.str[z > 0.52 ? 1 : 0], a0 = sp.ang * PI / 180, cap = 0, q;
      for (q = 0; q < str.length; q++) if (str[q] === 'F') cap++;
      var parent = new Int16Array(cap), rel = new Float32Array(cap), len = new Float32Array(cap), d0 = new Float32Array(cap),
          head = new Float32Array(cap), nl = new Float32Array(cap);
      var lean = S.rand(-0.14, 0.14), base = -PI / 2 + lean, cur = -1, hd = base, stack = [], n = 0, fresh = false, k;
      for (q = 0; q < str.length; q++) {
        var ch = str[q];
        if (ch === 'F') {
          /* まっすぐ続く線は 1 本にまとめる */
          if (fresh && len[cur] < 3) len[cur] += S.rand(0.8, 1.2);
          else {
            hd += S.rand(-0.07, 0.07);
            parent[n] = cur; rel[n] = hd - (cur < 0 ? base : head[cur]); head[n] = hd; len[n] = S.rand(0.8, 1.2);
            cur = n++; fresh = true;
          }
        } else if (ch === '+') { hd += a0 * S.rand(0.7, 1.3); fresh = false; }
        else if (ch === '-') { hd -= a0 * S.rand(0.7, 1.3); fresh = false; }
        else if (ch === '[') { stack.push(cur, hd); fresh = false; }
        else if (ch === ']') { hd = stack.pop(); cur = stack.pop(); fresh = false; }
      }
      /* 根からの道のりと、先にぶら下がる枝先の数（幹の太さに使う） */
      var maxD = 0, top = 0, Y = new Float32Array(n), X = new Float32Array(n);
      for (k = 0; k < n; k++) {
        var p = parent[k];
        d0[k] = p < 0 ? 0 : d0[p] + len[p];
        if (d0[k] + len[k] > maxD) maxD = d0[k] + len[k];
        Y[k] = (p < 0 ? 0 : Y[p]) + Math.sin(head[k]) * len[k];
        if (Y[k] < top) top = Y[k];
      }
      var tip = new Uint8Array(n).fill(1);
      for (k = n - 1; k >= 0; k--) {
        if (tip[k]) nl[k] = 1;
        if (parent[k] >= 0) { nl[parent[k]] += nl[k]; tip[parent[k]] = 0; }
      }
      var cls = new Uint8Array(n), wid = new Float32Array(n), leaves = [], flowers = [];
      for (k = 0; k < n; k++) {
        var w = Math.pow(nl[k] / nl[0], 0.42), ci = w > 0.5 ? 0 : w > 0.24 ? 1 : w > 0.11 ? 2 : 3;
        cls[k] = ci; wid[k] = w;
        if (ci >= 2 && Math.random() < sp.leaf) leaves.push(k);
        if (tip[k] && Math.random() < sp.fp) flowers.push(k);
      }
      while (leaves.length > 230) leaves.splice((Math.random() * leaves.length) | 0, 1);
      while (flowers.length > 42) flowers.splice((Math.random() * flowers.length) | 0, 1);
      var h = H * (0.36 + z * 0.5) * sp.hgt * S.rand(0.85, 1.1), tw = (2.4 + z * 7) * unit;
      var sd = (x - W * 0.69) / (W * 0.28), wm = 0.3 * Math.exp(-sd * sd) * (0.4 + 0.6 * z);
      return {
        sp: sp, n: n, parent: parent, rel: rel, len: len, d0: d0, cls: cls, wid: wid, leaves: leaves, flowers: flowers,
        X: X, Y: Y, A: new Float32Array(n), F: new Float32Array(n), maxD: maxD, scale: h / Math.max(1, -top), h: h,
        bx: x, by: H + 2 - (1 - z) * H * 0.05, base: base, side: lean > 0 ? 1 : -1, z: z, ph: S.rand(0, 6.28),
        g: pre ? S.rand(0.5, 1) : 0, speed: S.rand(0.8, 1.25), boost: 0,
        life: S.rand(38, 85), age: pre ? S.rand(0, 45) : 0, fade: 1, sw: 0, sv: 0,
        tw: tw,
        col: [tone(2, 0, 0.45, z, 1, wm * 0.5), tone(2, 0, 0.2, z, 1, wm * 0.6), tone(2, 3, 0.3, z, 1, wm), tone(2, 3, 0.62, z, 1, wm)],
        leafA: tone(2, 3, 0.8, z, 1.05, wm), leafB: tone(2, 3, 0.25, z, 0.9, wm * 0.7),
        flo: tone(sp.fl, 6, 0.1, z * 0.5 + 0.5, 0.92), cen: tone(5, 7, 0.4, z * 0.5 + 0.5, 0.9),
        lsz: (8 + z * 14) * unit, fsz: (1.6 + z * 3.2) * unit
      };
    }
    var target = Math.max(9, Math.min(18, Math.round(W / 78)));
    for (var i = 0; i < target; i++) plants.push(makePlant((i + S.rand(0.2, 0.8)) / target * W, ((i * 7) % target + Math.random()) / target, true));
    function sortPlants() { plants.sort(function (a, b) { return a.z - b.z; }); }
    sortPlants();

    /* 足もとの草 */
    var NB = Math.min(360, Math.round(W / 5)), bl = new Float32Array(NB * 4);
    for (i = 0; i < NB; i++) { bl[i * 4] = Math.random() * W; bl[i * 4 + 1] = H * (0.02 + Math.pow(Math.random(), 2) * 0.075); bl[i * 4 + 2] = S.rand(-0.5, 0.5); bl[i * 4 + 3] = Math.random(); }

    /* 光の粒: 0=漂う花粉 1=はじけた綿毛 2=散る花びら */
    var PN = 520, px = new Float32Array(PN), py = new Float32Array(PN), pvx = new Float32Array(PN), pvy = new Float32Array(PN),
        pl_ = new Float32Array(PN), pm = new Float32Array(PN), pk = new Uint8Array(PN), ps = new Float32Array(PN), pc = new Uint8Array(PN), np = 0, AMB = 46;
    for (i = 0; i < AMB; i++) { px[i] = Math.random() * W; py[i] = H * S.rand(0.2, 0.98); pk[i] = 0; ps[i] = S.rand(1.6, 3.4) * unit; pl_[i] = S.rand(0, 6.28); pc[i] = 5; }
    np = AMB;
    function spark(x, y, vx, vy, kind, col, size, life) {
      var q = np < PN ? np++ : AMB + ((Math.random() * (PN - AMB)) | 0);
      px[q] = x; py[q] = y; pvx[q] = vx; pvy[q] = vy; pk[q] = kind; pc[q] = col; ps[q] = size; pl_[q] = life; pm[q] = life;
    }
    function puff(x, y, n, sp) {
      for (var q = 0; q < n; q++) {
        var a = Math.random() * 6.2832, v = sp * (0.25 + Math.random() * 0.75);
        spark(x, y, Math.cos(a) * v, Math.sin(a) * v - sp * 0.2, 1, Math.random() < 0.7 ? 6 : 5, S.rand(2, 4.2) * unit, S.rand(2.2, 4.5));
      }
    }

    /* 風: 横へ流れていく帯。株が順になびく */
    function wind(x) {
      var base = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(T * 0.07));
      var gust = Math.sin(x * 0.0042 - T * 0.7) * 0.55 + Math.sin(x * 0.011 - T * 1.5 + 1.3) * 0.22;
      return S.k.wind * (base * 0.6 + gust * (0.4 + base * 0.6));
    }

    var near = [], RT = 150 * unit, bladeA = tone(2, 3, 0.5, 0.9), bladeB = tone(2, 0, 0.3, 0.7);
    function drawPlant(pl) {
      var n = pl.n, G = pl.g * pl.maxD, X = pl.X, Y = pl.Y, A = pl.A, F = pl.F, par = pl.parent, rel = pl.rel, len = pl.len, d0 = pl.d0;
      var sway = pl.sw + (1 - pl.fade) * 0.85 * pl.side, k2 = 2 * sway / (pl.maxD * pl.maxD), s = pl.scale;
      var fl = 0.02 * S.k.wind, ft = T * 1.9 + pl.ph, k, i, p, x, y, a, f;
      near.length = 0;
      for (i = 0; i < wells.length; i++) if (Math.abs(wells[i].x - pl.bx) < pl.h * 0.75 + RT) near.push(wells[i]);
      var nw = near.length;
      for (k = 0; k < n; k++) {
        p = par[k];
        var qx, qy, qa;
        if (p < 0) { qx = pl.bx; qy = pl.by; qa = pl.base; } else { qx = X[p]; qy = Y[p]; qa = A[p]; }
        f = (G - d0[k]) / len[k];
        if (f <= 0) { X[k] = qx; Y[k] = qy; A[k] = qa; F[k] = 0; continue; }
        if (f > 1) f = 1;
        a = qa + rel[k] + k2 * (d0[k] + len[k] * 0.5) * len[k] + Math.sin(ft + k * 0.37) * fl;
        var L = len[k] * s * f;
        x = qx + Math.cos(a) * L; y = qy + Math.sin(a) * L;
        /* 指のまわりでは、枝が指から逃げる向きに曲がる。先の枝もいっしょに動く */
        if (nw) {
          var bend = 0, wmax = 0, sg = 1;
          for (i = 0; i < nw; i++) {
            var wl = near[i], rx = x - wl.x, ry = y - wl.y, rd = rx * rx + ry * ry;
            if (rd >= RT * RT) continue;
            var w = 1 - Math.sqrt(rd) / RT; w = w * w * wl.s;
            bend += w;
            if (w > wmax) { wmax = w; sg = (-rx * Math.sin(a) + ry * Math.cos(a)) >= 0 ? 1 : -1; }
          }
          if (wmax > 0) {
            a += Math.min(1, bend) * sg * 1.2 * Math.min(1, len[k] * 0.6);
            x = qx + Math.cos(a) * L; y = qy + Math.sin(a) * L;
          }
        }
        X[k] = x; Y[k] = y; A[k] = a; F[k] = f;
      }
      /* 幹と枝: 先へいくほど細く、明るい緑に */
      var gw = (0.4 + 0.6 * Math.min(1, pl.g * 1.2)) * pl.tw, al = pl.fade, cls = pl.cls, wid = pl.wid, col = pl.col, mw = 1.3 * unit;
      for (k = 0; k < n; k++) {
        if (F[k] <= 0) continue;
        p = par[k];
        var w0 = wid[k] * gw;
        if (p < 0) g.bar(pl.bx, pl.by, X[k], Y[k], w0 < mw ? mw : w0, col[cls[k]], al);
        else g.bar(X[p], Y[p], X[k], Y[k], w0 < mw ? mw : w0, col[cls[k]], al);
      }
      /* 葉: 枝の節から左右に。細い線と太い線を重ねて、先のとがった形にする */
      var lv = pl.leaves, lsz = pl.lsz;
      for (i = 0; i < lv.length; i++) {
        k = lv[i];
        if (F[k] < 1) continue;
        var gl = (G - d0[k] - len[k]) * 0.4 + 0.25;
        if (gl > 1) gl = 1;
        var la = A[k] + (i & 2 ? 0.85 : -0.85) + sway * 0.3 + Math.sin(ft * 1.3 + k) * fl * 4, ll = lsz * gl * (0.7 + (k % 5) * 0.12);
        var dx = Math.cos(la) * ll, dy = Math.sin(la) * ll, lc = i & 1 ? pl.leafA : pl.leafB;
        x = X[k]; y = Y[k];
        g.bar(x, y, x + dx, y + dy, ll * 0.13, lc, al);
        g.bar(x + dx * 0.34, y + dy * 0.34, x + dx * 0.6, y + dy * 0.6, ll * 0.4, lc, al);
      }
      /* 花: 育ちきる少し前から開く */
      var fw = pl.flowers, fb = (pl.g - 0.72) / 0.28, r = pl.fsz * (fb > 1 ? 1 : fb), type = pl.sp.ft, j;
      if (fb > 0.03 && fw.length) {
        var fc = pl.flo;
        for (i = 0; i < fw.length; i++) {
          k = fw[i]; x = X[k]; y = Y[k]; a = A[k];
          if (pl.z < 0.3) g.disc(x, y, r * 1.3, fc, al);
          else if (type === 0) {
            for (j = 0; j < 5; j++) { var pa = a + j * 1.2566; g.disc(x + Math.cos(pa) * r * 0.95, y + Math.sin(pa) * r * 0.95, r * 0.82, fc, al); }
            g.disc(x, y, r * 0.5, pl.cen, al);
          } else if (type === 1) g.bar(x, y, x + Math.cos(a) * r * 3.6, y + Math.sin(a) * r * 3.6, r * 1.7, fc, al);
          else for (j = -1; j <= 1; j++) { var ua = a + j * 0.9; g.disc(x + Math.cos(ua) * r * 1.5, y + Math.sin(ua) * r * 1.5, r * 0.78, fc, al); }
        }
        /* 手前の花は、少し光らせる */
        if (pl.z > 0.5) {
          var gc = S.pal[pl.sp.fl], ga = 0.045 * pl.fade * Math.min(1, fb);
          for (i = 0; i < fw.length; i += 2) { k = fw[i]; g.dot(X[k], Y[k], r * 4.5, gc, ga); }
        }
      }
    }

    function addPlant(x, z, boost) {
      var pl = makePlant(x, z, false);
      pl.boost = boost || 0;
      plants.push(pl); sortPlants();
      return pl;
    }
    function shed(pl) {
      /* 枯れはじめに、花びらが散る */
      var fw = pl.flowers;
      if (pl.g < 0.8 || pl.z < 0.3) return;
      for (var q = 0; q < fw.length; q += 2) spark(pl.X[fw[q]], pl.Y[fw[q]], S.rand(-20, 20), S.rand(-10, 20), 2, pl.sp.fl, pl.fsz * 1.5, S.rand(4, 8));
    }

    return {
      frame: function (dt) {
        T += dt;
        var i, pl, k;
        var rate = 0.022 + S.k.grow * 0.085;
        for (i = wells.length - 1; i >= 0; i--) {
          var wl = wells[i];
          if (wl.held) wl.s = Math.min(1, wl.s + dt * 5);
          else { wl.s -= dt * 0.9; if (wl.s <= 0) wells.splice(i, 1); }
        }
        var alive = 0;
        for (i = plants.length - 1; i >= 0; i--) {
          pl = plants[i];
          if (pl.g < 1) pl.g = Math.min(1, pl.g + dt * rate * pl.speed * (1 + pl.boost * 5));
          pl.boost *= Math.pow(0.4, dt);
          pl.age += dt * (0.5 + S.k.grow);
          var tgt = wind(pl.bx);
          pl.sv += ((tgt - pl.sw) * 5 - pl.sv * 2.2) * dt;
          pl.sw += pl.sv * dt;
          if (pl.age > pl.life) {
            if (pl.fade === 1) shed(pl);
            pl.fade -= dt / 7;
            if (pl.fade <= 0) { plants.splice(i, 1); continue; }
          } else alive++;
        }
        /* 枯れた分だけ、空いているところに新しい芽が出る */
        if (alive < target) {
          var bx = 0, bd = -1;
          for (k = 0; k < 8; k++) {
            var x = S.rand(0.03, 0.97) * W, dm = 1e9;
            for (i = 0; i < plants.length; i++) if (plants[i].age < plants[i].life) dm = Math.min(dm, Math.abs(plants[i].bx - x));
            if (dm > bd) { bd = dm; bx = x; }
          }
          pl = addPlant(bx, Math.random(), 0);
          S.ping(bx, H * 0.9, 0.25);
        }

        for (i = 0; i < plants.length; i++) drawPlant(plants[i]);

        /* 足もとの、なびく草 */
        var bw = 1.7 * unit;
        for (i = 0; i < NB; i++) {
          var o = i * 4, xb = bl[o], hb = bl[o + 1], le = bl[o + 2] + wind(xb) * 0.9, bc = i & 1 ? bladeA : bladeB;
          var mx = xb + le * hb * 0.32, my = H - hb * 0.62;
          g.bar(xb, H + 2, mx, my, bw, bc, 1); g.bar(mx, my, xb + le * hb, H - hb, bw * 0.75, bc, 1);
        }

        /* 光の粒 */
        var wd = S.k.wind;
        for (i = 0; i < np; i++) {
          var kind = pk[i];
          if (kind === 0) {
            pl_[i] += dt;
            px[i] += (wind(px[i]) * 46 + Math.sin(pl_[i] * 0.7) * 6) * dt; py[i] += (Math.sin(pl_[i] * 0.9 + i) * 7 - 3) * dt;
            if (px[i] < -10) px[i] = W + 10; else if (px[i] > W + 10) px[i] = -10;
            if (py[i] < H * 0.1) py[i] = H * 0.98;
            g.dot(px[i], py[i], ps[i], S.pal[5], 0.22 + 0.16 * Math.sin(pl_[i] * 1.3 + i));
            continue;
          }
          pl_[i] -= dt;
          if (pl_[i] <= 0) { np--; px[i] = px[np]; py[i] = py[np]; pvx[i] = pvx[np]; pvy[i] = pvy[np]; pk[i] = pk[np]; pc[i] = pc[np]; ps[i] = ps[np]; pl_[i] = pl_[np]; pm[i] = pm[np]; i--; continue; }
          var dr = Math.pow(kind === 1 ? 0.12 : 0.4, dt), wv = wind(px[i]) * (kind === 1 ? 70 : 50);
          pvx[i] = pvx[i] * dr + (wv - pvx[i]) * dt * 1.2; pvy[i] = pvy[i] * dr + (kind === 1 ? -6 : 34) * dt;
          px[i] += pvx[i] * dt + Math.sin(T * 2.3 + i) * 10 * dt; py[i] += pvy[i] * dt;
          var fa = Math.min(1, pl_[i] / (pm[i] * 0.5));
          if (kind === 1) { g.dot(px[i], py[i], ps[i], S.pal[pc[i]], 0.55 * fa); g.dot(px[i], py[i], ps[i] * 0.4, S.pal[6], 0.8 * fa, 0); }
          else g.dot(px[i], py[i], ps[i], S.pal[pc[i]], 0.5 * fa, 0.35);
        }
        for (i = 0; i < S.ptr.length; i++) g.dot(S.ptr[i].x, S.ptr[i].y, 60 * unit, S.pal[5], 0.06);
      },
      down: function (p) {
        /* 綿毛がはじけ、真下から新しい芽が伸びる */
        puff(p.x, p.y, 70, 300 * unit);
        addPlant(p.x, S.rand(0.62, 1), 1);
        wells.push({ id: p.id, x: p.x, y: p.y, s: 0.35, held: true });
        var live = plants.filter(function (q) { return q.age < q.life; });
        if (live.length > target + 4) {
          live.sort(function (a, b) { return (b.age - b.life) - (a.age - a.life); });
          live[0].age = live[0].life;
        }
        for (var i = 0; i < plants.length; i++) {
          var dx = plants[i].bx - p.x, f = Math.exp(-dx * dx / (240 * 240));
          plants[i].sv += (dx > 0 ? 1 : -1) * 0.9 * f;
        }
      },
      drag: function (p) {
        for (var i = 0; i < wells.length; i++) if (wells[i].id === p.id && wells[i].held) { wells[i].x = p.x; wells[i].y = p.y; }
        var vx = Math.max(-3, Math.min(3, p.vx * 0.004));
        for (i = 0; i < plants.length; i++) {
          var dx = (plants[i].bx - p.x) / 190;
          plants[i].sv += vx * Math.exp(-dx * dx) * 0.25;
        }
        if (Math.random() < 0.35) spark(p.x, p.y, p.vx * 0.2 + S.rand(-30, 30), p.vy * 0.2 + S.rand(-30, 30), 1, 5, S.rand(2, 3.6) * unit, S.rand(1.5, 3));
      },
      up: function (p) { for (var i = 0; i < wells.length; i++) if (wells[i].id === p.id) wells[i].held = false; }
    };
  }
});
