/* PANE — 部屋の窓。桟の向こうに、灯りのついた夜の街と、曇ったガラスを流れる雨粒。
   粒は JS で動かして 2D キャンバスに「レンズの傾き」として描き、シェーダーがそれを読んで向こうの灯りを屈折させる。
   曇りは GPU の上に覚えておき、粒が通ったところと指で拭いたところだけ晴れる */
PULSE.piece('pane', {
  pal: ['#04060a', '#111a27', '#ffb03a', '#ff4a36', '#35d6b0', '#ffe6bd', '#d94fa8', '#8fa3b8'],
  look: { bloom: 0.9, thr: 0.6, grain: 0.04, vig: 0.4 },
  music: { mood: 'night', touch: 'drop' },
  ink: true,
  order: 'ink frag glow',   // 2D の絵はそのままは見せない（frag が上から全部塗る）
  ctl: [
    { k: 'rain', label: 'RAIN', v: 0.5 },
    { k: 'fog', label: 'FOG', v: 0.5 },
    { k: 'wipe', label: 'WIPE', act: true }
  ],
  sims: [{
    /* r = 曇りの濃さ */
    name: 'fog', scale: 0.5, max: 640,
    frag: `
uniform float uInit;
uniform float uClear;
uniform vec4 uTr[6];   // 開いたときにもう流れている粒の跡: x, y, 幅
uniform vec4 uWp[5];   // 指で拭いた線分（無いときは x < -9000）
uniform vec2 uFg;      // 曇りの戻る速さ / 拭く幅
float segd(vec2 q, vec2 a, vec2 b) {
  vec2 pa = q - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0., 1.));
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  float f;
  if (uInit > .5) {
    f = 1.;
    for (int i = 0; i < 6; i++) {
      vec4 t = uTr[i];
      if (t.z <= 0. || xy.y > t.y) continue;
      float d = abs(xy.x - t.x - 9. * sin(xy.y * .021 + t.x));
      f = min(f, 1. - smoothstep(t.z * 1.3, t.z * .6, d) * sat(1. - (t.y - xy.y) / (uRes.y * .7)));
    }
    return vec4(f, 0., 0., 1.);
  }
  vec2 e = uPx;
  f = texture(uSelf, uv).r;
  float av = (texture(uSelf, uv + vec2(e.x, 0.)).r + texture(uSelf, uv - vec2(e.x, 0.)).r
            + texture(uSelf, uv + vec2(0., e.y)).r + texture(uSelf, uv - vec2(0., e.y)).r) * .25;
  f = min(1., mix(f, av, .06) + uDT * uFg.x);
  /* 粒の下は曇らない。粒が去ると、そこからまた曇っていく */
  f *= 1. - smoothstep(.15, .7, texture(uInk, uv).a);
  for (int i = 0; i < 5; i++) {
    vec4 w = uWp[i];
    if (w.x < -9000.) continue;
    f *= smoothstep(uFg.y * .55, uFg.y, segd(xy, w.xy, w.zw) + 3. * (n2(xy * .15) - .5));
  }
  return vec4(f * (1. - uClear), 0., 0., 1.);
}`
  }],
  frag: `
/* 窓の向こうの街の灯り。soft が大きいほどぼやける */
vec3 lights(vec2 q, float soft) {
  vec3 acc = vec3(0.);
  float ay = uRes.y / min(uRes.x, uRes.y);
  for (int L = 0; L < 3; L++) {
    float fl = float(L), cs = .95 - .3 * fl;
    vec2 g = q / cs + vec2(uT * (.012 - .016 * fl) / cs + fl * 7.3, fl * 3.1);
    vec2 id = floor(g), f = fract(g);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(float(i), float(j)), cid = id + o;
      vec2 h = h22(cid + fl * 17.);
      float k = h21(cid * 1.7 + fl * 5.);
      /* 灯りは画面の中ほどから下（通りの高さ）に多い */
      float yy = (cid.y + .5 - fl * 3.1) * cs / ay;
      float pr = .22 + .5 * exp(-(yy - .25) * (yy - .25) * 6.);
      if (k > pr) continue;
      float r = cs * (.17 + .2 * h.x) * (1. + .4 * soft), d = length(f - o - (.25 + .5 * h)) * cs;
      float m = smoothstep(r, r * (1. - mix(.06, .92, soft)), d);
      m *= 1. + (1. - soft) * .5 * smoothstep(r * .55, r * .95, d);
      float hue = fract(k / pr * 3.7 + h.y);
      vec3 col = hue < .45 ? uPal[2] : hue < .65 ? uPal[3] : hue < .8 ? uPal[4] : hue < .92 ? uPal[5] : uPal[6];
      acc += col * m * (.3 + .5 * h.y + .25 * fl) * (.8 + .2 * sin(uT * (.2 + h.x * .4) + k * 40.));
    }
  }
  return acc * .85;
}
/* 向かいの建物。窓に灯りがついている。soft が大きいほどぼやける */
vec4 city(vec2 q, float soft) {
  vec4 o = vec4(0.);
  for (int L = 0; L < 2; L++) {
    float fl = float(L), w = .62 - .16 * fl, x = q.x / w + fl * 3.7 + 11.3, id = floor(x), fx = fract(x), h = h21(vec2(id, fl + 2.));
    float s = mix(.006, .13, soft), top = mix(-.72, .12, h) + .22 * fl;
    float m = smoothstep(top - s, top + s, q.y) * smoothstep(0., s / w + .01, fx - .03) * smoothstep(0., s / w + .01, .97 - fx);
    vec3 b = mix(uPal[0], uPal[1], .35 + .5 * fl) * .8;
    vec2 g = vec2((fx - .1) / .8 * 4., (q.y - top - .07) / .125), c = floor(g), f = abs(fract(g) - .5);
    float on = step(.52, h21(c + id * 13. + fl * 57.)) * step(0., g.y) * step(0., g.x) * step(g.x, 4.);
    float bx = smoothstep(.34 + .3 * soft, .3 - .28 * soft, f.x) * smoothstep(.36 + .3 * soft, .32 - .3 * soft, f.y);
    vec3 lit = h21(c * 1.7 + id) < .78 ? mix(uPal[2], uPal[5], .35) : mix(uPal[4], uPal[7], .5);
    b += lit * on * bx * (.32 + .4 * h21(c + 3.)) * mix(1., .55, soft);
    o = mix(o, vec4(b, 1.), m);
  }
  return o;
}
/* 窓の桟と枠: x=桟までの距離（内側が負）, y=明るい縁の向き */
float bars(vec2 xy, float u) {
  float b = 13. * u, d = min(min(xy.x, uRes.x - xy.x) - 1.3 * b, xy.y - 1.3 * b);
  d = min(d, abs(xy.x - uRes.x * .5) - b);
  if (uRes.x > uRes.y) d = min(d, abs(xy.y - uRes.y * .4) - b);
  else d = min(d, min(abs(xy.y - uRes.y * .3), abs(xy.y - uRes.y * .62)) - b);
  return min(d, uRes.y - 2.6 * b - xy.y);
}
vec3 view(vec2 q, float soft) {
  vec4 b = city(q, soft);
  vec3 sky = mix(uPal[0], uPal[1], .3 + .6 * sat(q.y * .5 + .5)) * .9;
  return mix(sky, b.rgb, b.a) + lights(q, soft) * smoothstep(-.1, .55, q.y) * .8;
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec4 ink = texture(uInk, uv);
  float a = ink.a, fog = texture(u_fog, uv).r;
  vec3 night = mix(uPal[0], uPal[1], .25 + .6 * uv.y) + uPal[2] * .006 * exp(-(uv.y - .7) * (uv.y - .7) * 9.);
  /* 曇ったガラス越し: 灯りは大きくにじみ、全体に白い膜がかかる。細かい水の粒がざらつきになる */
  vec3 far = view(p, 1.);
  float bead = n2(xy * 1.3) * .6 + n2(xy * .37 + 9.) * .4;
  vec3 fogged = night * 1.3 + mix(far, vec3(lum(far)), .25) * (.42 + .2 * bead) + uPal[7] * (.012 + .028 * bead) * (1. + 3. * lum(far));
  /* 拭いたところ: 暗く澄んで、玉ぼけの輪郭が見える */
  vec3 clear = view(p, .1) * 1.35;
  vec3 c = mix(clear, fogged, fog);
  /* 曇りの縁に、押しのけられた水が細くたまる */
  c += uPal[7] * .05 * smoothstep(.0, .5, fog) * smoothstep(1., .5, fog);
  /* 粒の影 */
  c *= 1. - .3 * texture(uInk, uv - vec2(2.5, 4.) / uRes).a * (1. - a) * (.4 + .6 * fog);
  if (a > .02) {
    /* 粒はレンズ。向こうの景色を逆さに小さく映す */
    vec2 n = (ink.rg / a - .5) * 2.;
    float ed = length(n);
    vec3 dc = view(p - n * .55, .25) * 1.9 + far * .5 + uPal[7] * .02;
    dc *= 1. - .45 * smoothstep(.55, 1., ed) * sat(.6 - n.y);
    dc += (far * 1.8 + uPal[7] * .09) * pow(sat(dot(n, vec2(.3, .95))), 2.5);                  // 下の縁に集まる光
    dc += uPal[5] * 2.2 * pow(sat(dot(n, vec2(-.55, -.8)) - .08), 6.);      // 上の縁の小さな照り返し
    c = mix(c, dc, smoothstep(.02, .6, a));
  }
  float t = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 8000.) * uPtr.w;
  c += uPal[7] * t * .03;
  /* 桟: 部屋の中の灯りで、手前の面と縁がうっすら見える。ガラスには影が落ちる */
  float u = min(uRes.x, uRes.y) / 720., bd = bars(xy, u);
  c *= 1. - .55 * exp(-max(bd, 0.) / (9. * u));
  vec2 bn = vec2(bars(xy + vec2(1., 0.), u) - bd, bars(xy + vec2(0., 1.), u) - bd);
  vec3 wood = mix(uPal[1], uPal[2], .22) * (.34 + .16 * n2(xy * vec2(.02, .5)))
            + uPal[2] * .16 * smoothstep(-6. * u, 0., bd) * sat(.35 - dot(bn, vec2(.4, .9)));
  wood += far * .1 * smoothstep(-9. * u, 0., bd);
  c = mix(c, wood, smoothstep(1., -1., bd));
  return vec4(c, 1.);
}`,
  make: function (S) {
    var c = S.c, W = S.W, H = S.H, unit = Math.max(0.6, Math.min(W, H) / 720);
    /* 粒 1 つぶんの絵: 赤と緑にレンズの傾き、不透明度に粒の形を入れる */
    var SP = 64, spr = document.createElement('canvas');
    spr.width = spr.height = SP;
    (function () {
      var x2 = spr.getContext('2d'), im = x2.createImageData(SP, SP), d = im.data, hf = SP / 2 - 2;
      for (var y = 0; y < SP; y++) for (var x = 0; x < SP; x++) {
        var dx = (x + 0.5 - SP / 2) / hf, dy = (y + 0.5 - SP / 2) / hf, r = Math.hypot(dx, dy), o = (y * SP + x) * 4;
        if (r >= 1) continue;
        var f = 0.3 + 0.7 * r * r;
        d[o] = 127.5 + 127.5 * dx * f; d[o + 1] = 127.5 + 127.5 * dy * f; d[o + 2] = 255 * Math.sqrt(1 - r * r);
        d[o + 3] = 255 * Math.min(1, (1 - r) * hf / 1.5);
      }
      x2.putImageData(im, 0, 0);
    })();

    var drops = [], MAXD = 300, held = {}, acc = 0, clear = 0;
    var tr = new Float32Array(24), wp = new Float32Array(20), fg = new Float32Array(2);
    function add(x, y, r) {
      var d = { x: x, y: y, r: r, vx: 0, vy: 0, run: 0, crit: unit * S.rand(12.5, 18), ph: S.rand(0, 6.28), wait: 0, tr: 0, held: 0 };
      drops.push(d); return d;
    }
    function merge(a, b) {   // b を a に吸わせる
      var ma = a.r * a.r, mb = b.r * b.r, m = ma + mb;
      if (!a.held) { a.x = (a.x * ma + b.x * mb) / m; a.y = (a.y * ma + b.y * mb) / m; }
      a.r = Math.min(42 * unit, Math.sqrt(m));
    }
    function rain(x, y, r) {
      for (var i = 0; i < drops.length; i++) {
        var o = drops[i], dx = o.x - x, dy = o.y - y, rr = o.r + r * 0.5;
        if (dx * dx + dy * dy < rr * rr) { o.r = Math.min(42 * unit, Math.sqrt(o.r * o.r + r * r)); return; }
      }
      if (drops.length < MAXD) add(x, y, r);
    }
    /* 開いたとき: 窓じゅうに粒がつき、何本かはもう流れている */
    var i, n0 = Math.round(Math.min(230, 90 + W * H / 8000));
    for (i = 0; i < n0; i++) rain(S.rand(0, W), S.rand(0, H), unit * (3.5 + 11 * Math.pow(Math.random(), 2.2)));
    for (i = 0; i < 6; i++) {
      var tx = W * (i + S.rand(0.2, 0.8)) / 6, ty = H * S.rand(0.25, 0.85), d0 = add(tx + 9 * Math.sin(ty * 0.021 + tx), ty, unit * S.rand(19, 26));
      d0.run = 1; d0.vy = unit * 70; d0.crit = unit * 15;
      tr.set([tx, ty, d0.r * 0.8, 0], i * 4);
    }

    return {
      frame: function (dt) {
        var k, o, d, dx, dy, q, id, h;
        /* 雨 */
        acc += dt * (1 + S.k.rain * 17) * Math.min(1.6, W * H / 920000);
        while (acc > 1) { acc -= 1; rain(S.rand(0, W), S.rand(0, H), unit * (3.5 + 9 * Math.pow(Math.random(), 2))); }
        if (Math.random() < dt * 0.25) S.ping(S.rand(0, W), S.rand(0, H), 0.2);

        /* 指: 拭いた線分を渡し、まわりの粒を指の下へ集める */
        for (k = 0; k < 5; k++) wp[k * 4] = -9999;
        var live = {};
        for (k = 0; k < S.ptr.length && k < 5; k++) {
          q = S.ptr[k]; h = held[q.id]; live[q.id] = 1;
          if (!h) continue;
          wp.set([h.lx, h.ly, q.x, q.y], k * 4); h.lx = q.x; h.ly = q.y;
          h.d.x = q.x; h.d.y = q.y;
          var G = 150 * unit;
          for (i = drops.length - 1; i >= 0; i--) {
            o = drops[i];
            if (o === h.d || o.held) continue;
            dx = q.x - o.x; dy = q.y - o.y;
            var dd = dx * dx + dy * dy;
            if (dd > G * G) continue;
            dd = Math.sqrt(dd);
            if (dd < h.d.r + o.r * 0.6) { merge(h.d, o); drops.splice(i, 1); continue; }
            var pull = Math.min(1, dt * 5.5 * (1.2 - dd / G));
            o.x += dx * pull; o.y += dy * pull; o.run = 0; o.vy = 0;
          }
        }
        for (id in held) if (!live[id]) delete held[id];

        for (i = drops.length - 1; i >= 0; i--) {
          d = drops[i];
          if (d.held) continue;
          if (!d.run) {
            if (d.r > d.crit) { d.run = 1; d.vy = unit * 12; }
            else if (d.r < 5.5 * unit) { d.r -= dt * 0.14 * unit; if (d.r < 1.6 * unit) { drops.splice(i, 1); continue; } }
            continue;
          }
          /* 流れる粒: 大きいほど速い。ときどき引っかかって止まり、また動き出す */
          if (d.wait > 0) { d.wait -= dt; d.vy *= Math.pow(0.02, dt); }
          else {
            var want = unit * Math.max(45, Math.min(250, 55 + (d.r / unit - 15) * 13));
            d.vy += (want - d.vy) * Math.min(1, dt * 2.2);
            if (Math.random() < dt * 0.22) d.wait = S.rand(0.25, 0.9);
          }
          d.ph += (Math.random() - 0.5) * dt * 10;
          d.vx = Math.sin(d.ph) * d.vy * 0.2;
          d.x += d.vx * dt; d.y += d.vy * dt; d.tr += d.vy * dt;
          /* 跡に小さな粒を点々と残し、そのぶん少しずつやせる */
          if (d.tr > 30 * unit && drops.length < MAXD) {
            d.tr = S.rand(-6, 6) * unit;
            var rb = unit * S.rand(2.4, 5), b = add(d.x + S.rand(-2.5, 2.5) * unit, d.y - d.r * 1.15, rb);
            b.crit = 1e9;
            d.r = Math.sqrt(Math.max(1, d.r * d.r - rb * rb * 0.55));
          }
          if (d.y - d.r > H + 30) { drops.splice(i, 1); continue; }
          if (d.r < d.crit * 0.7) { d.run = 0; continue; }
          /* 行く手の粒を吸って太る */
          for (var j = drops.length - 1; j >= 0; j--) {
            o = drops[j];
            if (o === d || o.held || o.y < d.y - d.r * 0.6) continue;
            dx = o.x - d.x; dy = o.y - d.y; q = d.r + o.r * 0.45;
            if (dx * dx + dy * dy < q * q) { merge(d, o); drops.splice(j, 1); if (j < i) i--; }
          }
        }

        /* 粒を描く。流れている粒は縦に伸び、上に細い尾を引く */
        for (i = 0; i < drops.length; i++) {
          d = drops[i];
          var e = d.run ? 1.12 + Math.min(0.35, d.vy / (unit * 520)) : 1;
          if (d.run) c.drawImage(spr, d.x - d.r * 0.5, d.y - d.r * (e + 1.1), d.r, d.r * 1.7);
          c.drawImage(spr, d.x - d.r, d.y - d.r * e, d.r * 2, d.r * 2 * e);
        }
        fg[0] = 1 / (34 - S.k.fog * 28); fg[1] = 44 * unit;
        if (clear > 0) clear -= dt;
      },
      uniforms: function () { return { uTr: tr, uWp: wp, uFg: fg, uClear: clear > 0 ? 1 : 0 }; },
      down: function (p) {
        var d = add(p.x, p.y, 8 * unit); d.held = 1;
        held[p.id] = { d: d, lx: p.x, ly: p.y };
      },
      up: function (p) {
        var h = held[p.id];
        if (!h) return;
        /* 離すと、集めた水が流れ落ちる */
        h.d.held = 0; h.d.run = 1; h.d.vy = unit * 30; h.d.crit = Math.min(h.d.crit, h.d.r * 0.9);
        delete held[p.id];
      },
      set: function (k) { if (k === 'wipe') clear = 0.15; }
    };
  }
});
