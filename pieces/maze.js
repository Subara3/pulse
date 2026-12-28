/* MAZE — 生け垣に通路がのびて迷路になり、金色の光が行き止まりで引き返しながら出口を探す。
   マス目は JS で進めてテクスチャにし、シェーダー が壁・床・通路を流れる光を描く */
PULSE.piece('maze', {
  pal: ['#020705', '#0e2c1b', '#23945c', '#ffd04a', '#fff7d8', '#48e4d0', '#ff9440'],
  look: { bloom: 0.95, thr: 0.6, grain: 0.04, vig: 0.36 },
  music: { mood: 'wood', touch: 'mallet' },
  tex: ['geo', 'lit'],
  ctl: [
    { k: 'speed', label: 'SPEED', v: 0.45 },
    { k: 'twist', label: 'TWIST', v: 0.7 },
    { k: 'fresh', label: 'NEW', act: true }
  ],
  frag: `
uniform vec2 uGrid;      // マスの数
vec4 gMe; float gE, gW, gS, gN;
float rbox(vec2 q, vec2 c, vec2 hs, float r) { vec2 d = abs(q - c) - hs + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
/* 通路までの距離（マス 1 つを 1 として。通路の中は負） */
float way(vec2 f) {
  const float hw = .3;
  float d = 9.;
  if (gMe.r > .003) d = rbox(f, vec2(.5), vec2(hw * gMe.r), .11 * gMe.r);
  if (gE > .003) d = smin(d, rbox(f, vec2(.95, .5), vec2(.5, hw * gE), 0.), .09);
  if (gW > .003) d = smin(d, rbox(f, vec2(.05, .5), vec2(.5, hw * gW), 0.), .09);
  if (gS > .003) d = smin(d, rbox(f, vec2(.5, .95), vec2(hw * gS, .5), 0.), .09);
  if (gN > .003) d = smin(d, rbox(f, vec2(.5, .05), vec2(hw * gN, .5), 0.), .09);
  return d;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 gp = uv * uGrid, id = floor(gp), f = fract(gp);
  float cpx = min(uRes.x / uGrid.x, uRes.y / uGrid.y);
  gMe = texture(u_geo, (id + .5) / uGrid);
  gE = gMe.g; gS = gMe.b;
  gW = id.x > .5 ? texture(u_geo, (id + vec2(-.5, .5)) / uGrid).g : 0.;
  gN = id.y > .5 ? texture(u_geo, (id + vec2(.5, -.5)) / uGrid).b : 0.;
  float d = way(f);
  vec2 n = vec2(way(f + vec2(.02, 0.)) - d, way(f + vec2(0., .02)) - d);
  n = n / (length(n) + 1e-5);
  float dpx = d * cpx;

  /* 光: r=触ったところから広がる光 g=いまたどっている道 b=通ったあと a=掘りたて。通路に沿ってだけ隣とつながる */
  vec4 L = texture(u_lit, (id + .5) / uGrid), Lx = L, Ly = L;
  vec2 o = f - .5; float wx = 0., wy = 0.;
  if (o.x > 0. && gE > 0.) { Lx = texture(u_lit, (id + vec2(1.5, .5)) / uGrid); wx = o.x * gE; }
  else if (o.x < 0. && gW > 0.) { Lx = texture(u_lit, (id + vec2(-.5, .5)) / uGrid); wx = -o.x * gW; }
  if (o.y > 0. && gS > 0.) { Ly = texture(u_lit, (id + vec2(.5, 1.5)) / uGrid); wy = o.y * gS; }
  else if (o.y < 0. && gN > 0.) { Ly = texture(u_lit, (id + vec2(.5, -.5)) / uGrid); wy = -o.y * gN; }
  L += (Lx - L) * wx + (Ly - L) * wy;
  float wave = .5 + .5 * sin(TAU * (gMe.a - uT * .55));
  vec3 lightC = uPal[2] * L.b * .42
              + uPal[3] * L.g * (.85 + .7 * wave)
              + uPal[5] * L.r * 1.25
              + mix(uPal[6], uPal[3], .35) * L.a * .9;

  /* 床: 通路のまんなかほど明るく、左上の壁ぎわには影が落ちる */
  float inside = smoothstep(.8, -.8, dpx);
  float depth = sat(-d / .3);
  vec3 fl = mix(uPal[0], uPal[1], .3) * (.5 + .7 * depth);
  fl += lightC * (.4 + .8 * depth * depth);
  fl *= 1. - .6 * smoothstep(cpx * .16, 0., -dpx) * sat(dot(n, vec2(-.65, -.76)) * 1.6 + .25);

  /* 壁: 葉のむら。通路に面した縁は明るく、通路の光を受ける */
  float nz = fbm2(xy * .012 + 3.);
  vec3 lf = voro(xy * .13 + nz * 2.);
  vec3 wl = mix(uPal[1] * .75, uPal[2] * .34, lf.z * lf.z) * (.5 + .9 * nz);
  wl *= .45 + .55 * smoothstep(0., .22, lf.y);          // 葉と葉のすきまは暗い
  wl += uPal[2] * .1 * smoothstep(.3, .0, lf.x) * lf.z; // 葉の照り
  float edge = max(dpx, 0.);
  float rim = exp(-edge / (cpx * .09));
  wl += uPal[2] * rim * (.12 + .5 * sat(dot(n, vec2(.65, .76))));
  wl *= 1. - .45 * rim * sat(dot(n, vec2(-.65, -.76)));
  wl += lightC * exp(-edge / (cpx * .2)) * .55;
  vec3 c = mix(wl, fl, inside);

  float t = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 7000.) * uPtr.w;
  c += uPal[5] * t * .12;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var W = S.W, H = S.H, g = S.g;
    var cell = Math.max(24, Math.round(Math.min(W, H) / 19));
    var NX = Math.max(6, Math.round(W / cell)), NY = Math.max(6, Math.round(H / cell)), N = NX * NY, cw = W / NX, ch = H / NY;
    var open = new Uint8Array(N), E = new Uint8Array(N), So = new Uint8Array(N);
    var roomA = new Float32Array(N), EA = new Float32Array(N), SA = new Float32Array(N);
    var flood = new Float32Array(N), pathA = new Float32Array(N), visA = new Float32Array(N), fresh = new Float32Array(N);
    var inPath = new Uint8Array(N), seen = new Uint8Array(N), pidx = new Uint16Array(N);
    var arrT = new Float32Array(N).fill(1e9), arrA = new Float32Array(N);
    var root = new Int32Array(N), dist = new Int32Array(N), queue = new Int32Array(N);
    var geo = new Uint8Array(N * 4), lit = new Uint8Array(N * 4);
    var active = [], stack = [], phase = 'grow', acc = 0, timer = 0, carved = 0;
    var start = 0, goal = 0, hx = 0, hy = 0, lastPing = -9, wasPush = false;
    var SPN = 90, SX = new Float32Array(SPN), SY = new Float32Array(SPN), SVX = new Float32Array(SPN), SVY = new Float32Array(SPN), SL = new Float32Array(SPN), sn = 0;
    var held = [];
    var DX = [1, -1, 0, 0], DY = [0, 0, 1, -1];

    function find(r) { while (root[r] !== r) r = root[r] = root[root[r]]; return r; }
    function cx(i) { return (i % NX + 0.5) * cw; }
    function cy(i) { return (Math.floor(i / NX) + 0.5) * ch; }
    function at(x, y) {
      var i = Math.max(0, Math.min(NX - 1, Math.floor(x / cw))), j = Math.max(0, Math.min(NY - 1, Math.floor(y / ch)));
      return j * NX + i;
    }
    /* a と b（隣どうし）のあいだの壁を抜く */
    function join(a, b) {
      var lo = Math.min(a, b), hi = Math.max(a, b);
      if (hi - lo === 1) E[lo] = 1; else So[lo] = 1;
    }
    function linked(a, d) {   // a から d の向きへ通れるか
      if (d === 0) return E[a]; if (d === 1) return a % NX > 0 && E[a - 1];
      if (d === 2) return So[a]; return a >= NX && So[a - NX];
    }
    function seed(i) {
      if (open[i]) return;
      open[i] = 1; root[i] = i; fresh[i] = 1; carved++;
      active.push(i);
    }
    function reset(first) {
      open.fill(0); E.fill(0); So.fill(0); inPath.fill(0); seen.fill(0); arrT.fill(1e9);
      active.length = 0; stack.length = 0; carved = 0; phase = 'grow'; acc = 0;
      seed(first);
      for (var k = 0; k < 2; k++) seed(Math.floor(Math.random() * N));
    }
    /* 通路を 1 マスのばす。のびなければ false */
    function carve() {
      for (var guard = 0; guard < 60 && active.length; guard++) {
        var ai = Math.random() < 0.35 + S.k.twist * 0.63 ? active.length - 1 : Math.floor(Math.random() * active.length);
        var c = active[ai], x = c % NX, y = Math.floor(c / NX), best = -1, cnt = 0;
        for (var d = 0; d < 4; d++) {
          var nx = x + DX[d], ny = y + DY[d];
          if (nx < 0 || ny < 0 || nx >= NX || ny >= NY) continue;
          var nb = ny * NX + nx;
          if (open[nb] && find(nb) === find(c)) continue;
          cnt++;
          if (Math.random() * cnt < 1) best = nb;
        }
        if (best < 0) { active.splice(ai, 1); continue; }
        join(c, best);
        if (open[best]) { root[find(best)] = find(c); fresh[best] = Math.max(fresh[best], 0.7); fresh[c] = 1; return true; }
        open[best] = 1; root[best] = find(c); fresh[best] = 1; carved++;
        active.push(best);
        return true;
      }
      return false;
    }
    function bfs(from, depth) {
      dist.fill(-1); dist[from] = 0; queue[0] = from;
      var qh = 0, qt = 1, last = from;
      while (qh < qt) {
        var c = queue[qh++], x = c % NX, y = Math.floor(c / NX);
        last = c;
        if (dist[c] >= depth) continue;
        for (var d = 0; d < 4; d++) {
          if (!linked(c, d)) continue;
          var nb = (y + DY[d]) * NX + x + DX[d];
          if (dist[nb] < 0) { dist[nb] = dist[c] + 1; queue[qt++] = nb; }
        }
      }
      return last;
    }
    /* 触ったところから、通路に沿って光が広がる */
    function spread(from, amp, depth) {
      bfs(from, depth);
      for (var i = 0; i < N; i++) {
        if (dist[i] < 0) continue;
        var t = S.t + dist[i] * 0.03, a = amp * (1 - dist[i] / (depth + 1));
        if (arrT[i] > 1e8 || a > arrA[i]) { arrT[i] = Math.min(arrT[i], t); arrA[i] = a; }
      }
    }
    function spark(x, y, n) {
      for (var k = 0; k < n; k++) {
        var a = S.rand(0, 6.28), v = S.rand(20, 90);
        SX[sn] = x; SY[sn] = y; SVX[sn] = Math.cos(a) * v; SVY[sn] = Math.sin(a) * v; SL[sn] = 1;
        sn = (sn + 1) % SPN;
      }
    }
    function begin() {
      /* 入口は端のどこか。出口は、そこからいちばん遠いマス */
      start = W >= H ? Math.floor(Math.random() * NY) * NX : Math.floor(Math.random() * NX);
      goal = bfs(start, 1e6);
      stack.length = 0; stack.push(start); seen.fill(0); inPath.fill(0); seen[start] = inPath[start] = 1; pidx[start] = 0;
      hx = cx(start); hy = cy(start); phase = 'seek'; acc = 0; visA.fill(0);
    }
    function seek() {
      var c = stack[stack.length - 1];
      if (c === goal) { phase = 'shine'; timer = 0; spark(cx(c), cy(c), 26); S.ping(cx(c), cy(c), 0.5); spread(c, 0.8, 30); return; }
      var x = c % NX, y = Math.floor(c / NX), best = -1, cnt = 0, bd = 1e9, near = -1;
      for (var d = 0; d < 4; d++) {
        if (!linked(c, d)) continue;
        var nb = (y + DY[d]) * NX + x + DX[d];
        if (seen[nb]) continue;
        cnt++;
        if (Math.random() * cnt < 1) best = nb;
        var q = Math.abs(nb % NX - goal % NX) + Math.abs(Math.floor(nb / NX) - Math.floor(goal / NX));
        if (q < bd) { bd = q; near = nb; }
      }
      if (best >= 0) {
        if (Math.random() < 0.45) best = near;   // なんとなく出口のほうへ向かう
        seen[best] = inPath[best] = 1; pidx[best] = stack.length; visA[best] = 1; stack.push(best); wasPush = true;
      } else {
        /* 行き止まり。来た道を戻る */
        if (wasPush) {
          spark(cx(c), cy(c), 7);
          if (S.t - lastPing > 2.8) { S.ping(cx(c), cy(c), 0.2); lastPing = S.t; }
        }
        wasPush = false; inPath[c] = 0; stack.pop();
        if (!stack.length) begin();
      }
    }
    function upload() {
      for (var i = 0; i < N; i++) {
        var o = i * 4;
        geo[o] = roomA[i] * 255; geo[o + 1] = EA[i] * 255; geo[o + 2] = SA[i] * 255; geo[o + 3] = (pidx[i] % 24) / 24 * 255;
        lit[o] = Math.min(1, flood[i]) * 255; lit[o + 1] = pathA[i] * 255; lit[o + 2] = visA[i] * 255; lit[o + 3] = Math.min(1, fresh[i]) * 255;
      }
      S.tex('geo', NX, NY, geo, { fmt: 'rgba8', linear: false });
      S.tex('lit', NX, NY, lit, { fmt: 'rgba8', linear: false });
    }

    reset(Math.floor(N / 2 + NX / 2));
    /* 開いたときには、もう少しのびている */
    for (var k0 = 0; k0 < N * 0.12; k0++) carve();
    for (k0 = 0; k0 < N; k0++) { roomA[k0] = open[k0]; EA[k0] = E[k0]; SA[k0] = So[k0]; fresh[k0] *= 0.5; }
    upload();

    return {
      frame: function (dt) {
        var i, k, pal = S.pal, t = S.t, sp = S.k.speed;
        if (phase === 'grow') {
          acc += dt * N / (13 - sp * 9);
          while (acc >= 1) { acc -= 1; if (!carve()) { acc = 0; break; } }
          if (!active.length && carved >= N) { phase = 'rest'; timer = 0; }
          else if (!active.length) { for (i = 0; i < N; i++) if (!open[i]) { seed(i); break; } }
        } else if (phase === 'rest') {
          timer += dt; if (timer > 0.9) begin();
        } else if (phase === 'seek') {
          acc += dt * (9 + sp * 46);
          while (acc >= 1 && phase === 'seek') { acc -= 1; seek(); }
        } else if (phase === 'shine') {
          timer += dt;
          if (timer > 4.2) { phase = 'fade'; timer = 0; bfs(goal, 1e6); }
        } else if (phase === 'fade') {
          /* 出口から順に生け垣が閉じ、そこからまた新しい迷路がのびる */
          timer += dt;
          var far = 0, lim = timer / 0.022;
          for (i = 0; i < N; i++) {
            if (dist[i] > far) far = dist[i];
            if (dist[i] >= 0 && dist[i] < lim) { open[i] = 0; E[i] = 0; So[i] = 0; inPath[i] = 0; }
          }
          if (lim > far + 30) { reset(goal); }
        }

        var up = Math.min(1, dt * 7), fall = Math.pow(0.3, dt), ff = Math.pow(0.32, dt), vf = Math.pow(0.975, dt);
        for (i = 0; i < N; i++) {
          roomA[i] += (open[i] - roomA[i]) * up; EA[i] += (E[i] - EA[i]) * up; SA[i] += (So[i] - SA[i]) * up;
          if (arrT[i] <= t) { flood[i] = Math.max(flood[i], arrA[i]); arrT[i] = 1e9; arrA[i] = 0; }
          flood[i] = flood[i] > 0.002 ? flood[i] * fall : 0; fresh[i] = fresh[i] > 0.002 ? fresh[i] * ff : 0;
          pathA[i] += (inPath[i] - pathA[i]) * Math.min(1, dt * (inPath[i] ? 14 : 3.2));
          visA[i] = open[i] ? Math.max(0.42 * (seen[i] ? 1 : 0), visA[i] * vf) : visA[i] * fall;
        }
        upload();

        /* 光の層: のびている先、探している光、入口と出口、火の粉 */
        if (phase === 'grow') {
          for (k = Math.max(0, active.length - 14); k < active.length; k++) {
            var a = active[k], w = (k - (active.length - 14)) / 14;
            g.dot(cx(a), cy(a), cell * 0.5, pal[6], 0.1 + 0.3 * w);
          }
          if (active.length) { a = active[active.length - 1]; g.dot(cx(a), cy(a), cell * 0.2, pal[4], 0.9, 0.3); }
        }
        if (phase === 'seek' || phase === 'shine') {
          var hc = stack[stack.length - 1], q = Math.min(1, dt * (9 + sp * 46) * 0.9);
          hx += (cx(hc) - hx) * q; hy += (cy(hc) - hy) * q;
          var pu = 0.8 + 0.2 * Math.sin(t * 5);
          g.dot(hx, hy, cell * 1.5, pal[3], 0.22 * pu);
          g.dot(hx, hy, cell * 0.5, pal[4], 0.7);
          g.dot(hx, hy, cell * 0.22, pal[4], 1, 0.2);
          var br = 0.6 + 0.4 * Math.sin(t * 2.2);
          g.dot(cx(start), cy(start), cell * 0.75, pal[2], 0.35);
          g.dot(cx(goal), cy(goal), cell * (0.8 + 0.25 * br), pal[3], phase === 'shine' ? 0.6 : 0.2 + 0.25 * br);
          g.dot(cx(goal), cy(goal), cell * 0.2, pal[4], 0.8, 0.3);
        }
        for (k = 0; k < SPN; k++) {
          if (SL[k] <= 0) continue;
          SL[k] -= dt * 1.5; SX[k] += SVX[k] * dt; SY[k] += SVY[k] * dt; SVX[k] *= 0.96; SVY[k] *= 0.96;
          g.dot(SX[k], SY[k], 2.2, pal[3], Math.max(0, SL[k]), 0.4);
        }
        for (k = 0; k < held.length; k++) g.dot(held[k].x, held[k].y, cell * 1.1, pal[5], 0.16);
      },
      uniforms: function () { return { uGrid: [NX, NY] }; },
      down: function (p) {
        var c = at(p.x, p.y);
        held.push({ id: p.id, x: p.x, y: p.y, c: c });
        if (!open[c] && phase === 'grow') seed(c);
        if (open[c]) spread(c, 1, 46); else fresh[c] = 1;
      },
      drag: function (p) {
        for (var k = 0; k < held.length; k++) {
          var h = held[k];
          if (h.id !== p.id) continue;
          h.x = p.x; h.y = p.y;
          var c = at(p.x, p.y);
          if (c === h.c) return;
          /* なぞった先がまだ生け垣なら、そこへ通路を掘る */
          if (!open[c] && phase === 'grow') {
            var adj = Math.abs(c - h.c) === NX || (Math.abs(c - h.c) === 1 && Math.floor(c / NX) === Math.floor(h.c / NX));
            if (adj && open[h.c]) { open[c] = 1; root[c] = find(h.c); join(c, h.c); carved++; active.push(c); fresh[c] = 1; }
            else seed(c);
          }
          if (open[c]) spread(c, 0.85, 12);
          h.c = c;
          return;
        }
      },
      up: function (p) {
        for (var k = held.length - 1; k >= 0; k--) if (held[k].id === p.id) {
          if (open[held[k].c]) spread(held[k].c, 0.7, 30);
          held.splice(k, 1);
        }
      },
      set: function (k) { if (k === 'fresh') { roomA.fill(0); EA.fill(0); SA.fill(0); visA.fill(0); pathA.fill(0); reset(Math.floor(Math.random() * N)); } }
    };
  }
});
