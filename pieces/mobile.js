/* MOBILE — 天井から吊ったモビール。壁と、壁に落ちるやわらかい影はシェーダー、針金と塗った板は 2D、板の照りと風は光の層で描く */
PULSE.piece('mobile', {
  pal: ['#07080a', '#434854', '#e2402a', '#f3bb2e', '#2c66d8', '#f4efe4', '#15161a', '#c6c9d0'],
  look: { bloom: 0.45, thr: 0.86, grain: 0.04, vig: 0.42, emit: 0.1 },
  music: { mood: 'drift', touch: 'chime' },
  ink: true,
  ctl: [
    { k: 'wind', label: 'WIND', v: 0.45 },
    { k: 'shape', opts: ['ROUND', 'LEAF'] },
    { k: 'shuffle', label: 'SHUFFLE', act: true }
  ],
  frag: `
uniform vec4 uPl[16];   // 板の影: 中心 x, y, 半径 x, y
uniform vec4 uRd[12];   // 棒の影: x0, y0, x1, y1
uniform float uNP, uNR, uUnit;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  /* 壁: 左上から灯りが当たる塗り壁 */
  vec2 lp = p - vec2(-.25, -.3);
  float lamp = exp(-dot(lp, lp) * .3);
  vec3 c = mix(uPal[0], uPal[1], .12 + .88 * lamp) * (.86 + .22 * fbm2(p * 2.2 + 5.) + .05 * n2(xy * .4));
  float sh = 1.;
  int NP = int(uNP + .5), NR = int(uNR + .5);
  for (int i = 0; i < 16; i++) {
    if (i >= NP) break;
    vec4 e = uPl[i];
    vec2 d = (xy - e.xy) / e.zw; float k = length(d);
    float dist = (k - 1.) * k / max(length(d / e.zw), 1e-4);
    sh *= 1. - .62 * smoothstep(13. * uUnit, -11. * uUnit, dist);
  }
  for (int i = 0; i < 12; i++) {
    if (i >= NR) break;
    vec2 a = uRd[i].xy, pa = xy - a, ba = uRd[i].zw - a;
    float d = length(pa - ba * sat(dot(pa, ba) / max(dot(ba, ba), 1e-4)));
    sh *= 1. - .3 * smoothstep(5. * uUnit, 0., d);
  }
  return vec4(c * sh, 1.);
}`,
  make: function (S) {
    var c = S.c, g = S.g, W = S.W, H = S.H;
    var unit = Math.max(0.6, Math.min(1.3, Math.min(W, H) / 720));
    var TILT = 0.22, F0 = 1700, CX = W / 2, CY = H * 0.42;
    var nodes = [], leaves = [], rods = [], root = null, order = [];
    var asp = H / W, LMAX, RB, LB, DECAY, Y0, SP;
    var uPl = new Float32Array(64), uRd = new Float32Array(48);
    var t = S.rand(0, 50), wx = 0, wz = 0, wAng = 0;
    var NPF = 90, puff = new Float32Array(NPF * 5), pn = 0;   // 風の筋: x, y, vx, vy, 残り
    var bag = [];

    function base(level, parent) {
      return { level: level, parent: parent, phi: S.rand(0, 6.283), w: S.rand(-0.25, 0.25), w0: S.rand(0.05, 0.16) * (Math.random() < 0.5 ? -1 : 1),
        ox: 0, oz: 0, vx: 0, vz: 0, ph: S.rand(0, 6.283), fq: S.rand(0.05, 0.13), cd: S.rand(0.5, 1), tq: 0,
        hx: 0, hy: 0, hz: 0, X: 0, Y: 0, Z: 0, lx: NaN, lz: 0, sx: 0, sy: 0, sc: 1 };
    }
    function makeLeaf(level, r) {
      var n = base(level, null);
      n.leaf = true;
      n.r = r || RB * Math.max(0.62, 1.3 - 0.1 * level) * S.rand(0.82, 1.12);
      n.m = n.r * n.r / (RB * RB);
      n.s = SP * S.rand(0.2, 0.85);
      /* 色: 赤・黄・青・白・黒を、かたよらないように配る */
      if (!bag.length) { bag = [2, 3, 4, 5, 6, 2, 4, 3, 5, 2]; for (var q = bag.length - 1; q > 0; q--) { var e = (Math.random() * (q + 1)) | 0, tm = bag[q]; bag[q] = bag[e]; bag[e] = tm; } }
      n.col = bag.pop();
      n.w0 = S.rand(0.15, 0.4) * (Math.random() < 0.5 ? -1 : 1);
      n.lean = S.rand(-0.5, 0.5);
      nodes.push(n); leaves.push(n);
      return n;
    }
    function makeRod(level, A, B) {
      if (Math.random() < 0.5) { var tmp = A; A = B; B = tmp; }
      var n = base(level, null);
      n.leaf = false; n.A = A; n.B = B; A.parent = n; B.parent = n;
      n.L = LB * Math.pow(DECAY, level) * S.rand(0.9, 1.1);
      /* 支点: 重いほうが短い腕になる（端に寄りすぎないようにする） */
      n.a = n.L * Math.max(0.26, Math.min(0.74, B.m / (A.m + B.m))); n.b = n.L - n.a;
      n.m = A.m + B.m;
      n.I = A.m * n.a * n.a + B.m * n.b * n.b;
      n.s = level === 0 ? Y0 : SP * S.rand(0.75, 1.05);
      nodes.push(n); rods.push(n);
      return n;
    }
    /* 片方に板、もう片方に次の段が下がる、という棒を何段もつなぐ */
    function chain(level, depth) {
      if (depth <= 0) return makeLeaf(level);
      var sub = chain(level + 1, depth - 1);
      return makeRod(level, makeLeaf(level + 1), sub);
    }
    function bottom(n, y) {
      y += n.s;
      if (n.leaf) return y + n.r * 2.3;
      return Math.max(bottom(n.A, y + n.a * 0.09), bottom(n.B, y + n.b * 0.09));
    }
    function build() {
      var wideScreen = asp < 0.8;
      LMAX = wideScreen ? 5 : 4;
      RB = Math.min(W, H) * (wideScreen ? 0.108 : 0.13);
      LB = W * (wideScreen ? 0.46 : 0.42);
      DECAY = wideScreen ? 0.72 : 0.82;
      Y0 = Math.max(H * 0.08, LB * TILT * 0.6);
      SP = (H * 0.86 - Y0 - RB * 2) / (LMAX + 0.4);
      nodes = []; leaves = []; rods = []; bag = [];
      root = makeRod(0, chain(1, wideScreen ? 4 : 3), chain(1, 3));
      for (var it = 0; it < 3; it++) {
        var k = (H * 0.9 - Y0) / Math.max(1, bottom(root, 0) - Y0);
        k = Math.max(0.6, Math.min(1.8, k));
        for (var q = 0; q < nodes.length; q++) if (nodes[q] !== root) nodes[q].s *= k;
      }
      order = nodes.slice();
    }
    function place(n, x, y, z) {
      n.hx = x; n.hy = y; n.hz = z;
      /* 吊り点が動くと、下がっているものは遅れてついてくる */
      if (n.lx === n.lx) { n.ox -= (x - n.lx) * 0.6; n.oz -= (z - n.lz) * 0.6; }
      n.lx = x; n.lz = z;
      n.X = x + n.ox; n.Y = y + n.s; n.Z = z + n.oz;
      n.sc = F0 / (F0 + n.Z);
      n.sx = CX + (n.X - CX) * n.sc; n.sy = CY + (n.Y + n.Z * TILT - CY) * n.sc;
      if (n.leaf) return;
      var co = Math.cos(n.phi), si = Math.sin(n.phi);
      place(n.A, n.X - n.a * co, n.Y + n.a * 0.09, n.Z - n.a * si);
      place(n.B, n.X + n.b * co, n.Y + n.b * 0.09, n.Z + n.b * si);
    }
    function scr(x, y, z, o) { var s = F0 / (F0 + z); o[0] = CX + (x - CX) * s; o[1] = CY + (y + z * TILT - CY) * s; }
    var pa = [0, 0], pb = [0, 0];

    function force(n, fx, fz, dt) {   // 板にかかる力: 板が揺れ、上の棒が回る
      n.vx += fx * 0.22 / n.m * dt; n.vz += fz * 0.22 / n.m * dt;
      n.w += (fx * Math.sin(n.phi) - fz * Math.cos(n.phi)) * 0.004 * dt + Math.hypot(fx, fz) * n.lean * 0.004 * dt;
      for (var p = n.parent; p; p = p.parent) p.tq += (n.X - p.X) * fz - (n.Z - p.Z) * fx;
    }
    function step(dt) {
      t += dt;
      var windK = S.k.wind, i, n, q, ptrs = S.ptr;
      wAng = t * 0.045 + Math.sin(t * 0.11) * 1.3;
      var mag = windK * (60 + 45 * Math.sin(t * 0.19 + 1) * Math.sin(t * 0.067));
      wx = Math.cos(wAng) * mag; wz = Math.sin(wAng) * mag;
      for (i = 0; i < rods.length; i++) rods[i].tq = 0;
      for (i = 0; i < leaves.length; i++) {
        n = leaves[i];
        var fx = wx * n.cd * (0.6 + 0.4 * Math.sin(t * n.fq * 5 + n.ph)), fz = wz * n.cd * (0.6 + 0.4 * Math.cos(t * n.fq * 4 + n.ph));
        /* なぞっている指: 動いた向きに風が吹く */
        for (q = 0; q < ptrs.length; q++) {
          var dx = n.sx - ptrs[q].x, dy = n.sy - ptrs[q].y, R = 230 * unit;
          var fo = Math.exp(-(dx * dx + dy * dy) / (R * R));
          fx += Math.max(-900, Math.min(900, ptrs[q].vx)) * 1.1 * fo; fz += Math.max(-900, Math.min(900, ptrs[q].vy)) * 1.1 * fo;
        }
        force(n, fx, fz, dt);
        n.w += (n.w0 * (0.4 + windK) * Math.sin(t * n.fq * 2 + n.ph) - n.w) * 0.5 * dt;
        n.w = Math.max(-3.2, Math.min(3.2, n.w));
        n.phi += n.w * dt;
      }
      for (i = 0; i < nodes.length; i++) {
        n = nodes[i];
        var K = n.leaf ? 6 : 3.2, C = n.leaf ? 1.3 : 1.6;
        n.vx += (-n.ox * K - n.vx * C) * dt; n.vz += (-n.oz * K - n.vz * C) * dt;
        n.ox += n.vx * dt; n.oz += n.vz * dt;
        var lim = 90 * unit;
        n.ox = Math.max(-lim, Math.min(lim, n.ox)); n.oz = Math.max(-lim, Math.min(lim, n.oz));
        if (n.leaf) continue;
        var drive = n.w0 * (0.35 + windK * 1.3) * (0.55 + 0.45 * Math.sin(t * n.fq + n.ph));
        n.w += (n.tq / n.I * 1.0 + (drive - n.w) * 0.28) * dt;
        n.w = Math.max(-1.5, Math.min(1.5, n.w));
        n.phi += n.w * dt;
      }
    }
    function gust(x, y) {   // 押したところから風が広がる
      var i, n, R = 300 * unit;
      for (i = 0; i < leaves.length; i++) {
        n = leaves[i];
        var dx = n.sx - x, dy = n.sy - y, d = Math.hypot(dx, dy) || 1, fo = Math.exp(-d * d / (R * R)) * 16000;
        for (var k = 0; k < rods.length; k++) rods[k].tq = 0;
        force(n, dx / d * fo, dy / d * fo, 0.016);
        for (var p = n.parent; p; p = p.parent) p.w += p.tq / p.I * 0.016;
      }
      for (i = 0; i < 26; i++) {
        var a = i / 26 * 6.283 + S.rand(-0.1, 0.1), sp = S.rand(220, 420) * unit, o = (pn++ % NPF) * 5;
        puff[o] = x + Math.cos(a) * 14; puff[o + 1] = y + Math.sin(a) * 14; puff[o + 2] = Math.cos(a) * sp; puff[o + 3] = Math.sin(a) * sp; puff[o + 4] = 1;
      }
    }
    function byDepth(a, b) { return b.Z - a.Z; }

    function plate(n) {
      var r = n.r * n.sc, cs = Math.cos(n.phi), w = Math.max(0.035, Math.abs(cs));
      var x = n.sx, y = n.sy + r, far = Math.max(0, Math.min(1, 0.5 + n.Z / 700));
      var lit = 0.62 + 0.38 * Math.abs(Math.cos(n.phi - 0.6));   // 灯りのほうを向くと明るい
      var leaf = S.k.shape === 1;
      function path(ox, oy) {
        c.beginPath();
        if (leaf) {
          var k = r * (cs < 0 ? -1 : 1) * w, yy = y + oy, xx = x + ox;
          c.moveTo(xx, yy - r * 1.18);
          c.bezierCurveTo(xx + k * 1.25, yy - r * 1.0, xx + k * 1.15, yy + r * 0.85, xx + k * 0.1, yy + r * 1.18);
          c.bezierCurveTo(xx - k * 1.1, yy + r * 0.9, xx - k * 0.6, yy - r * 0.6, xx, yy - r * 1.18);
        } else c.ellipse(x + ox, y + oy, r * w, r, 0, 0, 6.2832);
      }
      /* 板の厚み → 面 → 上からの光 */
      path(2.2 * unit * (1 - w), 1.6 * unit); c.fillStyle = S.mixc(n.col, 0, 0.6); c.fill();
      path(0, 0);
      var gr = c.createLinearGradient(x - r * w, y - r, x + r * w, y + r);
      var dark = (1 - lit) * 0.75 + far * 0.2;
      gr.addColorStop(0, S.mixc(n.col, n.col === 6 ? 1 : 5, 0.22 * lit));
      gr.addColorStop(0.45, S.mixc(n.col, 0, dark * 0.6));
      gr.addColorStop(1, S.mixc(n.col, 0, Math.min(0.85, dark + 0.3)));
      c.fillStyle = gr; c.fill();
      c.lineWidth = 1.2 * unit; c.strokeStyle = n.col === 6 ? S.col(7, 0.4) : S.mixc(n.col, 5, 0.35, 0.5); c.stroke();
      /* 正面を向いた瞬間の照り */
      var gl = Math.pow(Math.abs(Math.cos(n.phi - 0.6)), 10);
      if (gl > 0.05) g.dot(x - r * w * 0.3, y - r * 0.4, r * 0.55, S.pal[n.col === 6 ? 7 : 5], 0.16 * gl * (n.col === 6 ? 0.5 : 1));
    }
    function rod(n) {
      var co = Math.cos(n.phi), si = Math.sin(n.phi);
      scr(n.X - n.a * co, n.Y + n.a * 0.09, n.Z - n.a * si, pa); scr(n.X + n.b * co, n.Y + n.b * 0.09, n.Z + n.b * si, pb);
      var far = Math.max(0, Math.min(1, 0.5 + n.Z / 700));
      /* 支点を頂にした、ゆるい弓なりの針金 */
      c.lineWidth = (4.2 - far * 1.4) * unit * n.sc;
      c.strokeStyle = S.mixc(7, 0, 0.04 + far * 0.38);
      c.beginPath();
      c.moveTo(pa[0], pa[1]); c.quadraticCurveTo((pa[0] + n.sx) / 2, n.sy, n.sx, n.sy); c.quadraticCurveTo((pb[0] + n.sx) / 2, n.sy, pb[0], pb[1]);
      c.stroke();
      c.fillStyle = S.col(7, 0.9);
      c.beginPath(); c.arc(pa[0], pa[1], 2.4 * unit, 0, 6.2832); c.fill();
      c.beginPath(); c.arc(pb[0], pb[1], 2.4 * unit, 0, 6.2832); c.fill();
      c.beginPath(); c.arc(n.sx, n.sy, 2.6 * unit, 0, 6.2832); c.fill();
    }
    function string(n) {
      scr(n.hx, n.hy, n.hz, pa);
      c.lineWidth = 1.5 * unit; c.strokeStyle = S.col(7, 0.7);
      c.beginPath(); c.moveTo(pa[0], pa[1]); c.lineTo(n.sx, n.sy); c.stroke();
    }

    build();
    place(root, CX, 0, 0);

    return {
      frame: function (dt) {
        var i, n, o;
        step(dt);
        place(root, CX, 0, 0);
        order.sort(byDepth);
        c.lineCap = 'round';
        var np = 0, nr = 0;
        for (i = 0; i < order.length; i++) {
          n = order[i];
          string(n);
          if (n.leaf) {
            plate(n);
            if (np < 16) {
              /* 壁までの遠さに応じて、影は右下へずれて大きくなる */
              var wd = 420 * unit - n.Z * 0.6, r = n.r * n.sc;
              o = np * 4; np++;
              uPl[o] = n.sx + wd * 0.2; uPl[o + 1] = n.sy + r + wd * 0.26;
              uPl[o + 2] = Math.max(3, r * Math.max(0.06, Math.abs(Math.cos(n.phi))) * 1.05); uPl[o + 3] = r * (S.k.shape === 1 ? 1.2 : 1.05);
            }
          } else {
            rod(n);
            if (nr < 12) {
              var wr = 420 * unit - n.Z * 0.6;
              o = nr * 4; nr++;
              uRd[o] = pa[0] + wr * 0.2; uRd[o + 1] = pa[1] + wr * 0.26; uRd[o + 2] = pb[0] + wr * 0.2; uRd[o + 3] = pb[1] + wr * 0.26;
            }
          }
        }
        this.np = np; this.nr = nr;
        /* 風の筋 */
        for (i = 0; i < NPF; i++) {
          o = i * 5;
          if (puff[o + 4] <= 0) continue;
          var x0 = puff[o], y0 = puff[o + 1];
          puff[o] += puff[o + 2] * dt; puff[o + 1] += puff[o + 3] * dt;
          var dm = Math.pow(0.12, dt); puff[o + 2] *= dm; puff[o + 3] *= dm; puff[o + 4] -= dt * 1.5;
          g.line(x0 - puff[o + 2] * 0.05, y0 - puff[o + 3] * 0.05, puff[o], puff[o + 1], 2.2 * unit, S.pal[5], 0.22 * Math.max(0, puff[o + 4]), 1);
        }
        for (i = 0; i < S.ptr.length; i++) g.dot(S.ptr[i].x, S.ptr[i].y, 60 * unit, S.pal[5], 0.035);
      },
      uniforms: function () { return { uPl: uPl, uRd: uRd, uNP: this.np || 0, uNR: this.nr || 0, uUnit: unit }; },
      down: function (p) { gust(p.x, p.y); },
      drag: function (p) {
        var sp = Math.hypot(p.vx, p.vy);
        if (sp > 120 && Math.random() < 0.6) {
          var o = (pn++ % NPF) * 5, k = Math.min(1, 380 / sp);
          puff[o] = p.x + S.rand(-18, 18); puff[o + 1] = p.y + S.rand(-18, 18); puff[o + 2] = p.vx * k; puff[o + 3] = p.vy * k; puff[o + 4] = 0.8;
        }
      },
      set: function (k) { if (k === 'shuffle') { build(); place(root, CX, 0, 0); } }
    };
  }
});
