/* KALEIDOSCOPE — 万華鏡。油に浮いた色ガラスのかけらを 2D キャンバスの「部屋」に描き、
   シェーダーが合わせ鏡のように折り返して画面いっぱいに映す。筒が回ると、かけらは重さで部屋の中を流れる */
PULSE.piece('kaleidoscope', {
  pal: ['#07040c', '#1a0a2a', '#ff2f5e', '#ffb32a', '#1fd6a0', '#3a6bff', '#b455ff', '#fff6e6'],
  look: { bloom: 0.75, thr: 0.7, grain: 0.03, vig: 0.42 },
  music: { mood: 'glass', touch: 'glass' },
  ink: true,
  order: 'ink frag glow',     // キャンバスは部屋の絵。そのまま見せず、シェーダーが上から全部塗る
  ctl: [
    { k: 'spin', label: 'SPIN', v: 0.4 },
    { k: 'fold', opts: ['5', '6', '8'], v: 1 },
    { k: 'shake', label: 'SHAKE', act: true }
  ],
  frag: `
uniform float uRot;    // 筒の回り具合
uniform float uN;      // 対称の数
uniform vec2 uCh;      // 部屋の大きさ
uniform float uSwap;   // 縦長の画面では、部屋を縦に持つ
uniform float uZoom;
/* 合わせ鏡: 角度を扇形に、半径を 0..1 に折り返す */
vec2 fold(vec2 q, out float ring, out float seam) {
  float r = length(q), sec = TAU / uN;
  float a = mod(atan(q.y, q.x) + uRot, sec);
  a = min(a, sec - a);
  float rr = mod(r, 2.);
  ring = floor(r);
  rr = 1. - abs(rr - 1.);
  seam = min(min(a, sec * .5 - a) * r, abs(r - 1. - 2. * floor(r * .5)));
  return rr * vec2(cos(a), sin(a));
}
vec3 glass(vec2 w) {
  vec2 t = w / uCh;
  if (uSwap > .5) t = t.yx;
  return pow(texture(uInk, t).rgb, vec3(2.2));
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  p *= uZoom;
  float ring, seam, r0, s0;
  vec3 c = vec3(0.);
  float px = PS(1.) * .35 * uZoom;
  c += glass(fold(p + vec2(px, px * .4), r0, s0));
  c += glass(fold(p + vec2(-px * .4, px), r0, s0));
  c += glass(fold(p + vec2(-px, -px * .4), r0, s0));
  c += glass(fold(p + vec2(px * .4, -px), ring, seam));
  c *= .25;
  /* 明るいガラスは光を通して、まわりへにじむ */
  c = c * .95 + c * c * .9;
  /* 鏡の継ぎ目はわずかに暗く、映りを重ねるほど少し沈む */
  c *= mix(.62, 1., smoothstep(0., PS(2.2) * uZoom, seam));
  c *= pow(.8, ring);
  c += uPal[1] * .25 * (1. - sat(length(p) * .6));
  float t = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 16000.) * uPtr.w;
  c *= 1. + t * .9;
  return vec4(c, 1.);
}`,
  make: function (S) {
    var c = S.c, W = S.W, H = S.H;
    var CW = 1.08, CH = 0.68, swap = H > W, zoom = swap ? 0.74 : 0.86;
    var NS = [5, 6, 8], rot = S.rand(0, 6.28);
    var pieces = [], sparks = [], grab = {};
    var BASE = 36, id = 0, NSD = 34;
    var seeds = new Float32Array(NSD * 4);   // u, v, 大きさ, 位相

    function shape(kind) {
      var v = [], n, i, a, r;
      if (kind === 0) {           // 割れたガラスの かけら
        n = 3 + Math.floor(Math.random() * 3); a = S.rand(0, 6.28);
        for (i = 0; i < n; i++) { r = S.rand(0.62, 1); v.push(Math.cos(a) * r, Math.sin(a) * r); a += 6.283 / n * S.rand(0.75, 1.25); }
      } else if (kind === 1) {    // 細長い棒
        v.push(-1, -0.16, 1, -0.22, 1, 0.2, -1, 0.14);
      }
      return v;
    }
    function make(u, v, s, kind, ci) {
      if (kind == null) { var q = Math.random(); kind = q < 0.52 ? 0 : q < 0.68 ? 1 : q < 0.9 ? 2 : 3; }
      var pts = shape(kind);
      return { id: id++, cx: S.rand(-0.18, 0.18), cy: S.rand(-0.18, 0.18), u: u, v: v, vu: 0, vv: 0, a: S.rand(0, 6.28), w: S.rand(-0.3, 0.3), s: s, kind: kind, pts: pts,
        ci: ci == null ? 2 + Math.floor(Math.random() * 5) : ci, buoy: S.rand(0.35, 1) * (Math.random() < 0.5 ? -1 : 1),
        al: S.rand(0.72, 0.94), life: -1, age: 0, ph: S.rand(0, 6.28) };
    }
    function sector() { return Math.PI / NS[S.k.fold | 0]; }
    function scatter() {
      var half = sector();
      var r = Math.sqrt(S.rand(0.02, 1.05)), a = S.rand(-0.08, half + 0.08);
      return [r * Math.cos(a), r * Math.sin(a)];
    }
    for (var i = 0; i < BASE; i++) { var q = scatter(); pieces.push(make(q[0], q[1], S.rand(0.045, 0.13))); }
    for (i = 0; i < NSD; i++) { q = scatter(); seeds.set([q[0], q[1], S.rand(0.006, 0.013), S.rand(0, 6.28)], i * 4); }

    /* 画面の点（CSS px）が、部屋のどこを映しているか */
    function fold(x, y) {
      var m = Math.min(W, H) / 2 / zoom, px = (x - W / 2) / m, py = (y - H / 2) / m;
      var r = Math.hypot(px, py), sec = sector() * 2;
      var a = ((Math.atan2(py, px) + rot) % sec + sec) % sec;
      a = Math.min(a, sec - a);
      var rr = r % 2; rr = 1 - Math.abs(rr - 1);
      return [rr * Math.cos(a), rr * Math.sin(a)];
    }
    function push(u, v, R, f) {
      for (var k = 0; k < pieces.length; k++) {
        var p = pieces[k], du = p.u - u, dv = p.v - v, d = Math.hypot(du, dv) || 0.001;
        if (d < R) { var g = f * (1 - d / R); p.vu += du / d * g; p.vv += dv / d * g; p.w += (Math.random() - 0.5) * g * 6; }
      }
    }

    function poly(pts, k, o) {
      c.beginPath(); c.moveTo(pts[0] * k + o, pts[1] * k + o);
      for (var j = 2; j < pts.length; j += 2) c.lineTo(pts[j] * k + o, pts[j + 1] * k + o);
      c.closePath();
    }
    function draw(p) {
      var s = p.s, k = 1, j, gr;
      if (p.life > 0) k = Math.min(1, p.age * 3) * Math.min(1, (p.life - p.age) * 0.8);
      if (k <= 0) return;
      c.save(); c.translate(p.u, p.v); c.rotate(p.a); c.scale(s * (0.6 + 0.4 * k), s * (0.6 + 0.4 * k));
      var al = p.al * k;
      if (p.kind === 2) {            // 丸い玉: 中に光の点が入る
        gr = c.createRadialGradient(-0.2, -0.22, 0.02, 0, 0, 0.64);
        gr.addColorStop(0, S.mixc(p.ci, 7, 0.75, al)); gr.addColorStop(0.3, S.col(p.ci, al)); gr.addColorStop(1, S.mixc(p.ci, 0, 0.72, al));
        c.fillStyle = gr; c.beginPath(); c.arc(0, 0, 0.62, 0, 6.2832); c.fill();
        c.lineWidth = 0.05; c.strokeStyle = S.mixc(p.ci, 7, 0.4, al * 0.8); c.stroke();
      } else if (p.kind === 3) {     // 輪
        c.beginPath(); c.arc(0, 0, 0.8, 0, 6.2832);
        c.lineWidth = 0.3; c.strokeStyle = S.mixc(p.ci, 0, 0.3, al); c.stroke();
        c.lineWidth = 0.09; c.strokeStyle = S.mixc(p.ci, 7, 0.55, al); c.stroke();
      } else {                       // かけら・棒: 切り子の面ごとに明るさを変える
        gr = c.createLinearGradient(-1, -1, 1, 1);
        gr.addColorStop(0, S.mixc(p.ci, 7, 0.1, al)); gr.addColorStop(0.5, S.col(p.ci, al * 0.95)); gr.addColorStop(1, S.mixc(p.ci, 0, 0.6, al * 0.9));
        poly(p.pts, 1, 0); c.fillStyle = gr; c.fill();
        var n = p.pts.length / 2;
        for (j = 0; j < n; j++) {
          var q = (j + 1) % n, sh = Math.sin(j * 2.4 + p.ph);
          c.fillStyle = sh > 0 ? 'rgba(255,255,255,' + (sh * 0.26 * k) + ')' : 'rgba(0,0,10,' + (-sh * 0.34 * k) + ')';
          c.beginPath(); c.moveTo(p.cx, p.cy); c.lineTo(p.pts[j * 2], p.pts[j * 2 + 1]); c.lineTo(p.pts[q * 2], p.pts[q * 2 + 1]); c.fill();
        }
        poly(p.pts, 1, 0);
        c.lineWidth = 0.07; c.lineJoin = 'round'; c.strokeStyle = S.mixc(p.ci, 7, 0.6, al); c.stroke();
      }
      c.restore();
    }

    return {
      frame: function (dt) {
        var half = sector(), k, p;
        rot += dt * (0.02 + S.k.spin * 0.22);
        /* 筒が回ると、部屋から見た「下」が回る */
        var gu = Math.cos(1.5708 + rot), gv = Math.sin(1.5708 + rot), G = 0.3;
        for (k = pieces.length - 1; k >= 0; k--) {
          p = pieces[k];
          if (p.life > 0) { p.age += dt; if (p.age > p.life) { pieces.splice(k, 1); continue; } }
          var au = gu * G * p.buoy, av = gv * G * p.buoy;
          /* 油のゆるい流れ */
          au += 0.1 * Math.sin(S.t * 0.21 + p.ph + p.v * 5); av += 0.1 * Math.cos(S.t * 0.17 + p.ph * 1.7 + p.u * 5);
          /* 扇形の部屋の壁 */
          var r = Math.hypot(p.u, p.v) || 0.001, a = Math.atan2(p.v, p.u);
          if (r > 1.02) { au -= p.u / r * (r - 1.02) * 30; av -= p.v / r * (r - 1.02) * 30; }
          if (a < -0.1) { au += -p.v / r * (-0.1 - a) * 20; av += p.u / r * (-0.1 - a) * 20; }
          if (a > half + 0.1) { au -= -p.v / r * (a - half - 0.1) * 20; av -= p.u / r * (a - half - 0.1) * 20; }
          /* 重なりすぎない */
          for (var j = 0; j < pieces.length; j++) {
            if (j === k) continue;
            var o = pieces[j], du = p.u - o.u, dv = p.v - o.v, d2 = du * du + dv * dv, R = (p.s + o.s) * 0.75;
            if (d2 < R * R && d2 > 1e-8) { var d = Math.sqrt(d2), f = (1 - d / R) * 4 * o.s / (p.s + o.s); au += du / d * f; av += dv / d * f; }
          }
          /* 指で捕まえた かけら は指についてくる */
          for (var gi in grab) {
            var gp = grab[gi], eu = gp.u - p.u, ev = gp.v - p.v, ed = Math.hypot(eu, ev);
            if (ed < 0.3 && p.life < 0) { var gf = (1 - ed / 0.3) * 9; au += eu * gf; av += ev * gf; }
          }
          p.vu += au * dt; p.vv += av * dt;
          var dm = Math.pow(0.03, dt);
          p.vu *= dm; p.vv *= dm; p.w *= Math.pow(0.5, dt);
          p.u += p.vu * dt; p.v += p.vv * dt;
          p.a += (p.w + (p.vu * gv - p.vv * gu) * 2.5) * dt;
        }

        /* 部屋の絵: 暗い地、色のついた明かり、ガラス */
        c.globalCompositeOperation = 'source-over';
        c.fillStyle = S.col(0, 1); c.fillRect(0, 0, W, H);
        c.save();
        if (swap) c.transform(0, H / CW, W / CH, 0, 0, 0); else c.transform(W / CW, 0, 0, H / CH, 0, 0);
        c.globalCompositeOperation = 'lighter';
        for (k = 0; k < 5; k++) {
          var bu = 0.55 + 0.45 * Math.sin(S.t * 0.05 * (k + 1) + k * 2.1), bv = 0.3 + 0.3 * Math.cos(S.t * 0.04 * (k + 2) + k);
          var bg = c.createRadialGradient(bu, bv, 0, bu, bv, 0.5);
          bg.addColorStop(0, S.col(2 + k, 0.2)); bg.addColorStop(1, S.col(2 + k, 0));
          c.fillStyle = bg; c.fillRect(0, 0, CW, CH);
        }
        /* 油に浮いた細かい粒 */
        for (k = 0; k < NSD; k++) {
          var o4 = k * 4, su = seeds[o4], sv = seeds[o4 + 1], sp = seeds[o4 + 3], sb = Math.sin(sp * 7);
          su += (gu * 0.03 * sb + 0.02 * Math.sin(S.t * 0.3 + sp + sv * 6)) * dt; sv += (gv * 0.03 * sb + 0.02 * Math.cos(S.t * 0.26 + sp * 2 + su * 6)) * dt;
          var sr = Math.hypot(su, sv), sa = Math.atan2(sv, su);
          if (sr > 1.04 || sa < -0.12 || sa > half + 0.12) { var ns = scatter(); su = ns[0]; sv = ns[1]; }
          seeds[o4] = su; seeds[o4 + 1] = sv;
          c.fillStyle = S.mixc(2 + k % 5, 7, 0.6, 0.55 + 0.4 * Math.sin(S.t * 0.8 + sp));
          c.beginPath(); c.arc(su, sv, seeds[o4 + 2], 0, 6.2832); c.fill();
        }
        c.globalCompositeOperation = 'source-over';
        for (k = 0; k < pieces.length; k++) draw(pieces[k]);
        c.restore();
        c.globalCompositeOperation = 'source-over';
      },
      uniforms: function () { return { uRot: rot, uN: NS[S.k.fold | 0], uCh: [CW, CH], uSwap: swap ? 1 : 0, uZoom: zoom }; },
      down: function (p) {
        var q = fold(p.x, p.y);
        push(q[0], q[1], 0.32, 0.9);
        /* 大きな かけら が入る。増えすぎたら、古いものから消えていく */
        var big = make(q[0], q[1], S.rand(0.15, 0.2), Math.random() < 0.7 ? 0 : 2);
        big.life = 26; big.buoy *= 0.5; pieces.push(big);
        grab[p.id] = { u: q[0], v: q[1], n: 0 };
      },
      drag: function (p) {
        var g = grab[p.id]; if (!g) return;
        var q = fold(p.x, p.y);
        g.n += Math.hypot(q[0] - g.u, q[1] - g.v);
        g.u = q[0]; g.v = q[1];
        /* 指の跡に小さな かけら が落ちる */
        if (g.n > 0.07 && pieces.length < BASE + 60) {
          g.n = 0;
          var sm = make(q[0] + S.rand(-0.02, 0.02), q[1] + S.rand(-0.02, 0.02), S.rand(0.025, 0.045), Math.random() < 0.5 ? 2 : 0);
          sm.life = S.rand(7, 12); sm.al = 0.95; pieces.push(sm);
        }
      },
      up: function (p) { delete grab[p.id]; },
      set: function (k) {
        if (k === 'shake') for (var j = 0; j < pieces.length; j++) { pieces[j].vu += S.rand(-1.2, 1.2); pieces[j].vv += S.rand(-1.2, 1.2); pieces[j].w += S.rand(-4, 4); }
      }
    };
  }
});
