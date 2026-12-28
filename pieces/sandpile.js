/* SANDPILE — 砂山モデル。崩れは JS で解き、高さをテクスチャにして、金と錆色の粒のモザイクとして描く */
PULSE.piece('sandpile', {
  pal: ['#090504', '#24160d', '#4a40c4', '#b03c1c', '#f2b03c', '#fff2d2', '#17133f'],
  look: { bloom: 0.8, thr: 0.86, grain: 0.045, vig: 0.38 },
  music: { mood: 'wood', touch: 'chime' },
  tex: ['cells'],
  ctl: [
    { k: 'pour', label: 'POUR', v: 0.45 },
    { k: 'src', opts: ['ONE', 'TWO', 'FOUR'], v: 1 },
    { k: 'clear', label: 'CLEAR', act: true }
  ],
  frag: `
uniform vec2 uGrid;     // マスの数
uniform float uCell;    // 1 マスの大きさ（CSS px）
float hgt(vec2 id) { return texture(u_cells, (id + .5) / uGrid).r * 4.; }
vec3 tone(float h) {
  /* 0 粒=暗い藍、1 粒=青紫、2 粒=錆色、3 粒=金。4 粒を超えて崩れる寸前は少し白む */
  vec3 c = mix(uPal[6], uPal[2], sat(h));
  c = mix(c, uPal[3], sat(h - 1.));
  c = mix(c, uPal[4] * .82, sat(h - 2.));
  return mix(c, uPal[5], sat(h - 3.) * .4);
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 gp = xy / uCell, id = floor(gp), f = fract(gp) - .5;
  vec4 s = texture(u_cells, (id + .5) / uGrid);
  float h = s.r * 4., heat = s.g;
  /* 地: 暗い土に、細かい砂のざらつきと、マス目の小さなくぼみ */
  float gr = h21(floor(xy * 1.3));
  vec3 c = mix(uPal[0], uPal[1], sat(.15 + .85 * fbm2(p * 1.6 + 3.))) * (.7 + .6 * gr);
  c += uPal[1] * smoothstep(.2, .03, length(f)) * .9;
  /* 砂山の影が右下の地面に落ちる */
  float sh = texture(u_cells, (id - 1.5 + .5) / uGrid).b * .5 + texture(u_cells, (id - 3. + .5) / uGrid).b * .3 + texture(u_cells, (id - 5. + .5) / uGrid).b * .2;
  c *= 1. - .7 * sh;
  /* 粒: 角の丸い小さな板。左上から光が当たり、まわりより高いマスは縁が明るく、低いマスは影に入る */
  float m = smoothstep(.5, .36, max(abs(f.x), abs(f.y))) * smoothstep(.72, .6, length(f));
  float rise = 2. * h - hgt(id - vec2(1., 0.)) - hgt(id - vec2(0., 1.));
  float fall = hgt(id + vec2(1., 0.)) + hgt(id + vec2(0., 1.)) - 2. * h;
  vec3 col = tone(h);
  col *= 1. + .11 * clamp(rise, -3., 3.) - .05 * clamp(fall, -3., 3.);
  col *= (1. - .55 * (f.x + f.y)) * (.86 + .28 * gr);
  /* 金の粒は、斜めに渡っていく明かりを順に拾ってきらめく */
  float sheen = pow(sat(sin(dot(xy, vec2(.0065, .0045)) - uT * .3 + h21(id) * 1.8)), 10.);
  col += uPal[5] * sheen * .32 * smoothstep(2.3, 3., h);
  /* 崩れたばかりのマスは熱を持って光る */
  col *= 1. + .2 * heat;
  col += (uPal[4] * .6 + uPal[5] * .5) * heat * heat * heat * .3;
  c = mix(c, col, m * max(s.b, smoothstep(.08, .55, h + heat)));
  float t = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 7000.) * uPtr.w;
  c += uPal[4] * t * .1;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g;
    var cell = Math.max(3.4, Math.min(W, H) / 140, Math.sqrt(W * H / 60000));
    var NX = Math.ceil(W / cell), NY = Math.ceil(H / cell), side = Math.min(NX, NY);
    /* まわりに 1 マスの縁を付けておく。縁は粒を受けるだけで崩れない（端から出た粒は消える） */
    var PX = NX + 2, N = PX * (NY + 2);
    var h = new Int32Array(N), top = new Uint16Array(N), heat = new Float32Array(N), disp = new Float32Array(N), seen = new Uint8Array(N);
    var Q = new Int32Array(N), inq = new Uint8Array(N), st = new Int32Array(3);   // st: 列の頭・尻・長さ
    var px = new Uint8Array(NX * NY * 4);
    var srcs = [], work = 0, boost = 0;
    function at(i, j) { return (j + 1) * PX + i + 1; }
    function rim() {
      for (var i = 0; i < PX; i++) { inq[i] = 1; inq[N - 1 - i] = 1; h[i] = 0; h[N - 1 - i] = 0; }
      for (var j = 0; j < NY + 2; j++) { inq[j * PX] = 1; inq[j * PX + PX - 1] = 1; h[j * PX] = 0; h[j * PX + PX - 1] = 0; }
    }
    function add(k, n) {
      h[k] += n;
      if (h[k] >= 4 && !inq[k]) { inq[k] = 1; Q[st[1]] = k; st[1] = st[1] + 1 === N ? 0 : st[1] + 1; st[2]++; }
    }
    /* 4 粒以上のマスを、隣の 4 マスへ配る。何百万回も回るので、配列は引数で受けて中で直に書く。
       budget を超えた分は次のフレームへ持ち越す */
    function relax(budget) { return relaxIn(h, Q, inq, top, N, PX, st, budget); }
    function relaxIn(h, Q, inq, top, N, PX, st, budget) {
      var qh = st[0], qt = st[1], qn = st[2], k, v, q, m, w, done = 0;
      while (qn > 0 && done < budget) {
        k = Q[qh]; qh = qh + 1 === N ? 0 : qh + 1; qn--; inq[k] = 0;
        v = h[k];
        if (v < 4) continue;
        q = v >> 2; h[k] = v & 3; top[k] += q; done++;
        m = k - 1; w = h[m] + q; h[m] = w; if (w >= 4 && inq[m] === 0) { inq[m] = 1; Q[qt] = m; qt = qt + 1 === N ? 0 : qt + 1; qn++; }
        m = k + 1; w = h[m] + q; h[m] = w; if (w >= 4 && inq[m] === 0) { inq[m] = 1; Q[qt] = m; qt = qt + 1 === N ? 0 : qt + 1; qn++; }
        m = k - PX; w = h[m] + q; h[m] = w; if (w >= 4 && inq[m] === 0) { inq[m] = 1; Q[qt] = m; qt = qt + 1 === N ? 0 : qt + 1; qn++; }
        m = k + PX; w = h[m] + q; h[m] = w; if (w >= 4 && inq[m] === 0) { inq[m] = 1; Q[qt] = m; qt = qt + 1 === N ? 0 : qt + 1; qn++; }
      }
      st[0] = qh; st[1] = qt; st[2] = qn;
      return done;
    }
    function drop(x, y, n) {
      var i = Math.floor(x / cell), j = Math.floor(y / cell);
      if (i < 0 || j < 0 || i >= NX || j >= NY || n < 1) return;
      add(at(i, j), Math.floor(n));
    }

    function rmaxOf() { return side * [0.47, 0.44, 0.3][S.k.src]; }
    function want() { return [1, 2, 4][S.k.src]; }
    /* ほかの砂山からいちばん遠い場所を選ぶ */
    function place(s) {
      var best = -1, bx = 0, by = 0;
      for (var t = 0; t < 14; t++) {
        var x = S.rand(0.16, 0.84) * NX, y = S.rand(0.18, 0.82) * NY, d = 1e9;
        for (var q = 0; q < srcs.length; q++) if (srcs[q] !== s) d = Math.min(d, Math.hypot(srcs[q].i - x, srcs[q].j - y));
        if (d === 1e9) d = -Math.hypot(x - NX / 2, y - NY / 2);
        if (d > best || best === -1) { best = d; bx = x; by = y; }
      }
      s.i = Math.floor(bx); s.j = Math.floor(by);
    }
    function newSrc(i, j, r) {
      var s = { i: 0, j: 0, n: 0, wait: S.rand(0.6, 2), fall: false, wipe: -1, wr: 0, lim: S.rand(0.92, 1) };
      if (i == null) place(s); else { s.i = Math.floor(i); s.j = Math.floor(j); }
      if (r) { s.n = Math.round(6.6 * r * r); add(at(s.i, s.j), s.n); }
      srcs.push(s);
      return s;
    }
    function start() {
      h.fill(0); heat.fill(0); disp.fill(0); top.fill(0); seen.fill(0); inq.fill(0); st.fill(0); srcs.length = 0;
      rim();
      var wide = NX >= NY, rm = rmaxOf(), n = want();
      /* 開いたときから大きな模様が見えるように、先に積んでおく */
      if (n === 1) newSrc(NX * 0.5, NY * 0.5, rm * 0.8);
      else if (n === 2) {
        newSrc(wide ? NX * 0.36 : NX * 0.5, wide ? NY * 0.52 : NY * 0.33, rm * 0.82);
        newSrc(wide ? NX * 0.78 : NX * 0.5, wide ? NY * 0.42 : NY * 0.78, rm * 0.5);
      } else for (var q = 0; q < 4; q++) newSrc(NX * (q & 1 ? 0.73 : 0.27), NY * (q & 2 ? 0.73 : 0.27), rm * (0.75 - q * 0.15));
      /* 崩しきれなかった分は、最初の数フレームで続きを解く */
      relax(1500000);
      work = 6e6;
      top.fill(0);
      for (var k = 0; k < N; k++) { disp[k] = Math.min(4, h[k]); if (h[k]) seen[k] = 255; }
    }
    start();

    /* 落ちてくる粒と、吹き払われる砂ぼこり */
    var PN = 220, pk = new Uint8Array(PN), pt = new Float32Array(PN), pl = new Float32Array(PN);
    var pa = new Float32Array(PN * 4), pi = 0;
    function grain(tx, ty, spread) {
      var a = S.rand(0, 6.283), d = S.rand(0.35, 1) * spread;
      pk[pi] = 1; pt[pi] = 0; pl[pi] = S.rand(0.3, 0.5);
      pa.set([tx + Math.cos(a) * d, ty + Math.sin(a) * d * 0.8 - spread * 0.5, tx, ty], pi * 4);
      pi = (pi + 1) % PN;
    }
    function dust(x, y, a) {
      var v = S.rand(40, 130);
      pk[pi] = 2; pt[pi] = 0; pl[pi] = S.rand(0.5, 1.1);
      pa.set([x, y, Math.cos(a) * v, Math.sin(a) * v], pi * 4);
      pi = (pi + 1) % PN;
    }
    var gold = S.pal[4], hot = S.pal[5], rust = S.mix(3, 4, 0.4);

    function upload() {
      for (var j = 0, o = 0; j < NY; j++) {
        for (var i = 0, k = (j + 1) * PX + 1; i < NX; i++, k++, o += 4) {
          var d = disp[k], t = heat[k];
          px[o] = d >= 4 ? 255 : d * 63.75; px[o + 1] = t >= 1 ? 255 : t * 255; px[o + 2] = seen[k];
        }
      }
      S.tex('cells', NX, NY, px, { fmt: 'rgba8', linear: false });
    }
    upload();

    return {
      frame: function (dt) {
        var q, k, s, rm = rmaxOf(), v0 = 0.4 + S.k.pour * 1.8;
        while (srcs.length < want()) newSrc();
        while (srcs.length > want()) srcs.pop();

        for (q = 0; q < srcs.length; q++) {
          s = srcs[q];
          var r = Math.sqrt(s.n / 6.6), x = (s.i + 0.5) * cell, y = (s.j + 0.5) * cell;
          if (s.wipe >= 0) {
            /* 風の輪が中心から広がって、砂を吹き払う。払い終えたら別の場所で積み直す */
            var end = s.wipe, rin = s.wr >= end ? 0 : Math.max(0, s.wr - 1.5);
            s.wr += dt * Math.max(14, end / 2.6);
            var r1 = Math.min(end, s.wr), lo = Math.max(0, s.j - Math.ceil(r1)), hi = Math.min(NY - 1, s.j + Math.ceil(r1));
            for (var j = lo; j <= hi; j++) {
              var dy = j - s.j, i0 = Math.max(0, s.i - Math.ceil(r1)), i1 = Math.min(NX - 1, s.i + Math.ceil(r1));
              for (var i = i0; i <= i1; i++) {
                var dd = (i - s.i) * (i - s.i) + dy * dy;
                k = at(i, j);
                if (dd < r1 * r1 && dd >= rin * rin && h[k] < 4) { if (h[k]) heat[k] = 0.8; h[k] = 0; seen[k] = 0; }
              }
            }
            for (k = 0; k < 5; k++) { var a = S.rand(0, 6.283); dust(x + Math.cos(a) * r1 * cell, y + Math.sin(a) * r1 * cell, a); }
            if (rin === 0 && s.wr >= end) {
              /* 次の場所には、最初にまとめて落とす */
              s.wipe = -1; s.wait = 1.6; s.fall = false; s.lim = S.rand(0.92, 1); place(s);
              var r2 = rm * 0.22; s.n = Math.round(6.6 * r2 * r2); add(at(s.i, s.j), s.n);
              work = Math.max(work, s.n * (r2 * r2 / 3 + 30) / 0.5);
              for (k = 0; k < 22; k++) grain((s.i + 0.5) * cell, (s.j + 0.5) * cell, 70);
              S.ping((s.i + 0.5) * cell, (s.j + 0.5) * cell, 0.4);
            }
            continue;
          }
          if (r > rm * s.lim && !st[2]) { s.wipe = r * 1.03 + 3; s.wr = 0; S.ping(x, y, 0.5); continue; }
          /* 砂はひとすくいずつ落ちる。落ちるたびに崩れが外へ伝わり、静まると次の模様になっている。
             輪が一定の速さで広がるように大きい山ほど多く落とし、大きくなったら育ちをゆるめる */
          s.wait -= dt;
          if (s.wait < 0.45 && !s.fall) { s.fall = true; for (k = 0; k < 22; k++) grain(x, y, 30 + r * cell * 0.35); }
          if (s.wait <= 0) {
            var u = r / rm, v = v0 * Math.max(0.1, 1 - u * u) * (1 + 1.5 * Math.max(0, 0.6 - u)), every = S.rand(2.2, 3);
            var n = Math.round((13.2 * Math.max(r, 2) * v + 8) * every);
            s.wait = every; s.fall = false; s.n += n; add(at(s.i, s.j), n);
            /* 崩れきるまでを 0.4 秒ほどに引きのばす（粒 1 つあたり、およそ 半径^2 / 3 回崩れる） */
            work = Math.max(work, n * (r * r / 3 + 30) / 0.4);
            if (q === 0) S.ping(x, y, 0.22);
          }
        }
        /* 押している間は、指の下に砂が落ち続ける */
        for (q = 0; q < S.ptr.length; q++) {
          var p = S.ptr[q];
          drop(p.x, p.y, 1 + 260 * dt);
          if (Math.random() < 0.6) grain(p.x, p.y, 60);
        }
        /* 触ったときの崩れはすぐ解く。ひとりでに落ちた分はゆっくり */
        if (S.ptr.length) boost = 0.5;
        boost = Math.max(0, boost - dt);
        relax(Math.min(140000, 4000 + work * dt + (boost > 0 ? 90000 : 0)));
        if (!st[2]) work = 0;
        rim();

        var dec = Math.pow(0.16, dt), ease = Math.min(1, dt * 9);
        for (k = 0; k < N; k++) {
          var t = heat[k] * dec;
          if (top[k]) { t += (top[k] > 5 ? 5 : top[k]) * 0.03; top[k] = 0; if (t > 1) t = 1; }
          heat[k] = t;
          disp[k] += (h[k] - disp[k]) * ease;
          if (h[k]) seen[k] = 255;
        }
        upload();

        for (k = 0; k < PN; k++) {
          if (!pk[k]) continue;
          pt[k] += dt / pl[k];
          var e = pt[k], o = k * 4;
          if (e >= 1) { pk[k] = 0; continue; }
          if (pk[k] === 1) {
            var w = e * e;
            g.dot(pa[o] + (pa[o + 2] - pa[o]) * w, pa[o + 1] + (pa[o + 3] - pa[o + 1]) * w, 4.2 - 2.8 * e, e > 0.8 ? hot : gold, 0.3 + 0.6 * e, 0.4);
          } else {
            pa[o] += pa[o + 2] * dt; pa[o + 1] += pa[o + 3] * dt;
            g.dot(pa[o], pa[o + 1], 1.5 + 4 * e, rust, 0.22 * (1 - e));
          }
        }
      },
      uniforms: function () { return { uGrid: [NX, NY], uCell: cell }; },
      down: function (p) { drop(p.x, p.y, 320); for (var i = 0; i < 10; i++) grain(p.x, p.y, 80); },
      drag: function (p) {
        var d = Math.hypot(p.x - p.px, p.y - p.py), n = Math.min(12, Math.ceil(d / cell));
        for (var i = 1; i <= n; i++) drop(p.px + (p.x - p.px) * i / n, p.py + (p.y - p.py) * i / n, 10);
      },
      set: function (k) { if (k === 'clear' || k === 'src') start(); }
    };
  }
});
