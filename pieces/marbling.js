/* MARBLING — 水面に落としたインクの輪を、落とした順・引いた順の「操作の列」として持ち、
   画素ごとに新しい操作から逆にたどって色を決める。だから輪の縁はどこまでもくっきりする。
   古くなった操作は 1 つずつ下絵（base）に焼きこむ */
(function () {
  var MAXU = 48;
  /* 1 つの操作を逆にたどる（base と pic の両方に入れる） */
  var OPS = `
vec3 inkCol(float k, float sh) { return uPal[2 + int(k + .5)] * (1. + sh); }
/* いちばん下の層: 水面いっぱいに散らしたインクの粒（石目）。暗い筋は、あいだに残った水 */
vec4 stone(vec2 q) {
  vec3 v = voro(q / (sqrt(uRes.x * uRes.y) * .075));
  /* 半分は濃い藍。残りを 5 色で分ける */
  float pk = fract(v.z * 13.7);
  vec3 c = inkCol(pk < .5 ? 5. : floor((pk - .5) * 9.99), (fract(v.z * 17.3) - .5) * .3);
  if (v.x < .2 + .14 * fract(v.z * 3.1)) c = inkCol(floor(fract(v.z * 7.7) * 5.99), 0.) * (1. - .4 * smoothstep(.75, 1., v.x / (.2 + .14 * fract(v.z * 3.1))));
  return vec4(c * (.12 + .88 * smoothstep(.0, .07, v.y)), 1.);
}
/* a = 中心 x, y / 輪: 半径の 2 乗 ・ 線: ずらす量 x, y    b = 種類（0 以上: インクの色 / -1: 指の線 / -2: 櫛） */
bool undo(inout vec2 q, vec4 a, vec4 b, out vec4 hit) {
  hit = vec4(0.);
  vec2 d = q - a.xy;
  if (b.x >= 0.) {
    float d2 = dot(d, d);
    if (d2 < a.z) {
      float t = d2 / a.z;
      /* インクの中の細かい抜けと、濃さのむら。インクと一緒に伸びる */
      vec3 v = voro(d * .05 + b.x * 9.1 + a.xy * .01);
      float sp = smoothstep(.17, .1, v.x) * step(.5, v.z);
      vec3 c = inkCol(b.x, b.z) * (1.07 - .14 * t) * (.9 + .2 * n2(d * .022 + b.x * 3.));
      c = mix(c, c * 1.35 + .04, sp * .55) * (1. - .45 * smoothstep(.86, 1., t));
      hit = vec4(c, 1.);
      return true;
    }
    q = a.xy + d * sqrt(1. - a.z / d2);
  } else if (b.x > -1.5) {
    vec2 g = q - a.zw * exp(-length(d) * b.y);
    g = q - a.zw * exp(-length(g - a.xy) * b.y);
    q -= a.zw * exp(-length(g - a.xy) * b.y);
  } else {
    float e = dot(d, vec2(-sin(b.w), cos(b.w)));
    if (b.z > 0.) e = mod(e + b.z * .5, b.z) - b.z * .5;
    q -= a.zw * exp(-abs(e) * b.y);
  }
  return false;
}
`;
  PULSE.piece('marbling', {
    pal: ['#04060b', '#0b1422', '#a8222b', '#1c3278', '#d9a13a', '#1c7c74', '#dfe4ea', '#0b0f2a'],
    look: { bloom: 0.4, thr: 0.86, grain: 0.03, vig: 0.3 },
    music: { mood: 'drift', touch: 'drop' },
    ctl: [
      { k: 'drops', label: 'DROPS', v: 0.5 },
      { k: 'comb', label: 'COMB', v: 0.5 },
      { k: 'clear', label: 'CLEAR', act: true }
    ],
    sims: [{
      /* 下絵: 古い操作を焼きこんだ絵。rgb=色（a を掛けてある）, a=インクがあるか */
      name: 'base', scale: 1, max: 1600,
      frag: OPS + `
uniform float uInit;
uniform float uBake;
uniform vec4 uBakeA, uBakeB;
/* 下絵を 16 画素ぶんの曲面で読む（何度写してもぼやけにくい）。行き過ぎは、まわり 4 画素の範囲に収める */
vec4 samp(vec2 q) {
  vec2 b = q / uRes;
  if (b.x < 0. || b.y < 0. || b.x > 1. || b.y > 1.) return stone(q);
  vec2 ts = vec2(textureSize(uSelf, 0)), st = b * ts, tc = floor(st - .5) + .5, f = st - tc;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f);
  vec2 w12 = w1 + w2, t0 = (tc - 1.) / ts, t3 = (tc + 2.) / ts, t12 = (tc + w2 / w12) / ts;
  vec4 r = (texture(uSelf, vec2(t0.x, t0.y)) * w0.x + texture(uSelf, vec2(t12.x, t0.y)) * w12.x + texture(uSelf, vec2(t3.x, t0.y)) * w3.x) * w0.y
         + (texture(uSelf, vec2(t0.x, t12.y)) * w0.x + texture(uSelf, vec2(t12.x, t12.y)) * w12.x + texture(uSelf, vec2(t3.x, t12.y)) * w3.x) * w12.y
         + (texture(uSelf, vec2(t0.x, t3.y)) * w0.x + texture(uSelf, vec2(t12.x, t3.y)) * w12.x + texture(uSelf, vec2(t3.x, t3.y)) * w3.x) * w3.y;
  vec4 c0 = texture(uSelf, tc / ts), c1 = texture(uSelf, (tc + vec2(1., 0.)) / ts), c2 = texture(uSelf, (tc + vec2(0., 1.)) / ts), c3 = texture(uSelf, (tc + 1.) / ts);
  return clamp(r, min(min(c0, c1), min(c2, c3)), max(max(c0, c1), max(c2, c3)));
}
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  if (uInit > .5) return stone(xy);
  if (uBake < .5) return texture(uSelf, uv);
  vec2 q = xy; vec4 hit;
  if (undo(q, uBakeA, uBakeB, hit)) return hit;
  return samp(q);
}`
    }, {
      /* 今の絵: 新しい操作から順に逆へたどり、どのインクにも当たらなければ下絵を見る */
      name: 'pic', scale: 1.5, max: 1440,
      frag: OPS + `
uniform vec4 uOpA[${MAXU}];
uniform vec4 uOpB[${MAXU}];
uniform int uN;
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 q = xy; vec4 hit;
  for (int i = 0; i < ${MAXU}; i++) {
    if (i >= uN) break;
    int k = uN - 1 - i;
    if (undo(q, uOpA[k], uOpB[k], hit)) return hit;
  }
  vec2 b = q / uRes;
  if (b.x < 0. || b.y < 0. || b.x > 1. || b.y > 1.) return stone(q);
  return texture(u_base, b);
}`
    }],
    frag: `
vec4 pix(vec2 xy, vec2 uv, vec2 p) {
  vec2 e = 1. / vec2(textureSize(u_pic, 0));
  vec4 c0 = texture(u_pic, uv);
  vec4 cl = texture(u_pic, uv - vec2(e.x, 0.)), cr = texture(u_pic, uv + vec2(e.x, 0.));
  vec4 cu = texture(u_pic, uv - vec2(0., e.y)), cd = texture(u_pic, uv + vec2(0., e.y));
  float edge = sat((length(cr - cl) + length(cd - cu)) * 1.5);
  /* 水: ほぼ黒。インクの無いところに、底の暗い模様がうっすら見える */
  vec3 water = mix(uPal[0], uPal[1], .35 + .65 * fbm2(p * 1.7 + uT * .02));
  vec3 c = water * (1. - c0.a) + c0.rgb;
  /* 顔料のむら */
  c *= .84 + .3 * (fbm2(xy * .018) * .65 + n2(xy * .75) * .35);
  /* 色の境目に細い影、左上からの光で縁が少し明るむ */
  float rise = (lum(cl.rgb) - lum(cr.rgb)) * .6 + (lum(cu.rgb) - lum(cd.rgb)) * .8;
  c *= 1. - edge * .34;
  c += vec3(1., .97, .9) * max(rise, 0.) * .22;
  /* 水面のつや: ゆっくり動く大きな映りこみ */
  float sh = fbm2(p * .8 + vec2(uT * .025, -uT * .018));
  c += vec3(.75, .88, 1.) * pow(sh, 7.) * .3;
  float t = exp(-dot(xy - uPtr.xy, xy - uPtr.xy) / 7000.) * uPtr.w;
  c += vec3(1.) * t * .035;
  return vec4(c, 1.);
}`,
    make: function (S) {
      var W = S.W, H = S.H, U = Math.sqrt(W * H), CAP = 40;
      var ops = [], A = new Float32Array(MAXU * 4), B = new Float32Array(MAXU * 4);
      var bakeA = new Float32Array(4), bakeB = new Float32Array(4), bake = 0;
      var INKW = [0.17, 0.22, 0.14, 0.14, 0.07, 0.26];
      var hold = {}, nHold = 0, lastInk = -1, site = null;
      var tDrop = 0.3, tComb = 1.4, flip = 0;

      function pickInk() {
        var k, n = 0;
        do { var r = Math.random(); k = 0; while (k < 5 && r > INKW[k]) { r -= INKW[k]; k++; } n++; } while (k === lastInk && n < 8);
        lastInk = k; return k;
      }
      function drop(x, y, R, born, grow) {
        var o = { k: 0, x: x, y: y, R: R, born: born, grow: grow || 1.8, ink: pickInk(), sh: S.rand(-0.14, 0.14) };
        ops.push(o); return o;
      }
      function rake(ang, Z, sp, born, dur) {
        ops.push({ k: 2, x: S.rand(0, W), y: S.rand(0, H), ang: ang, Z: Z, z0: 0, is: 1 / (sp > 0 ? sp * 0.26 : U * 0.05), sp: sp, born: born, dur: dur });
      }
      /* 自動のしずく。3 回に 1 回は、前と同じ場所に落として二重三重の輪にする */
      function autoDrop(born) {
        if (site && Math.random() < 0.36) { site.R *= 0.72; drop(site.x + S.rand(-6, 6), site.y + S.rand(-6, 6), site.R, born); }
        else { site = { x: S.rand(0.04, 0.96) * W, y: S.rand(0.04, 0.96) * H, R: U * S.rand(0.035, 0.095) }; drop(site.x, site.y, site.R, born); }
      }
      function autoRake(born, dur) {
        /* 縦・横・斜めの櫛を、向きを入れ替えながら引く */
        var base = [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4][Math.floor(Math.random() * 4)];
        flip = 1 - flip;
        var single = Math.random() < 0.25;
        rake(base + flip * Math.PI + S.rand(-0.12, 0.12), U * S.rand(0.1, 0.24), single ? 0 : U * S.rand(0.085, 0.15), born, dur);
      }
      /* 開いたときから、もう何滴も落ちて一度櫛を引いた水面にしておく */
      (function () {
        for (var i = 0; i < 24; i++) autoDrop(-99);
        autoRake(-99, 1);
        for (i = 0; i < 9; i++) autoDrop(-99);
      })();

      function ease(x) { x = x < 0 ? 0 : x > 1 ? 1 : x; return 1 - (1 - x) * (1 - x) * (1 - x); }
      function sm(x) { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
      function put(o, a, b, i, t) {
        var j = i * 4;
        if (o.k === 0) {
          var r = Math.max(o.min || 0, o.R * ease((t - o.born) / o.grow));
          a[j] = o.x; a[j + 1] = o.y; a[j + 2] = r * r; a[j + 3] = 0;
          b[j] = o.ink; b[j + 1] = 0; b[j + 2] = o.sh; b[j + 3] = 0;
        } else if (o.k === 1) {
          a[j] = o.x; a[j + 1] = o.y; a[j + 2] = o.vx; a[j + 3] = o.vy;
          b[j] = -1; b[j + 1] = o.is; b[j + 2] = 0; b[j + 3] = 0;
        } else {
          var z = o.Z * sm((t - o.born) / o.dur) - o.z0;
          a[j] = o.x; a[j + 1] = o.y; a[j + 2] = Math.cos(o.ang) * z; a[j + 3] = Math.sin(o.ang) * z;
          b[j] = -2; b[j + 1] = o.is; b[j + 2] = o.sp; b[j + 3] = o.ang;
        }
      }

      return {
        frame: function (dt) {
          var t = S.t, id, h, p, i;
          /* 押さえているあいだ、インクが湧き続ける。0.55 秒ごとに次の色が内側から出る */
          var live = {};
          for (i = 0; i < S.ptr.length; i++) live[S.ptr[i].id] = S.ptr[i];
          for (id in hold) {
            h = hold[id]; p = live[id];
            if (!p) { delete hold[id]; nHold--; continue; }
            if (!h.moved) {
              h.o.R = Math.min(U * 0.2, h.o.R + U * 0.07 * dt);
              if (t > h.next && ops.length < MAXU - 2) {
                h.o = drop(h.x0, h.y0, U * 0.03, t, 0.5); h.o.min = 5; h.next = t + 0.55;
              }
            } else {
              /* なぞった分だけ、指のまわりのインクを引きずる */
              var dx = p.x - h.lx, dy = p.y - h.ly, len = Math.hypot(dx, dy);
              if (len >= 5 && ops.length < MAXU - 1) {
                ops.push({ k: 1, x: (p.x + h.lx) / 2, y: (p.y + h.ly) / 2, vx: dx, vy: dy, is: 1 / Math.max(U * 0.045, len / 0.4) });
                h.lx = p.x; h.ly = p.y;
              }
            }
          }
          if (!nHold) {
            tDrop -= dt; tComb -= dt;
            if (tDrop < 0) {
              tDrop = (2.2 - S.k.drops * 2) * S.rand(0.7, 1.3);
              autoDrop(t);
              if (Math.random() < 0.4) S.ping(site.x, site.y, 0.3);
            }
            if (tComb < 0 && S.k.comb > 0.02) {
              tComb = (18 - S.k.comb * 16) * S.rand(0.8, 1.25);
              autoRake(t, 4.2);
            }
          }
          /* あふれた分は、いちばん古い操作から下絵に焼きこむ（1 フレームに 1 つ） */
          bake = 0;
          if (ops.length > CAP) {
            var o = ops.shift();
            put(o, bakeA, bakeB, 0, t); bake = 1;
            /* 引いている途中の櫛は、残りをあとから続ける */
            if (o.k === 2 && t - o.born < o.dur) { o.z0 += o.Z * sm((t - o.born) / o.dur) - o.z0; ops.push(o); }
          }
          A.fill(0); B.fill(0);
          for (i = 0; i < ops.length && i < MAXU; i++) put(ops[i], A, B, i, t);
        },
        uniforms: function () { return { uOpA: A, uOpB: B, uN: Math.min(ops.length, MAXU), uBake: bake, uBakeA: bakeA, uBakeB: bakeB }; },
        down: function (p) {
          if (ops.length >= MAXU - 2) return;
          var o = drop(p.x, p.y, U * 0.04, S.t, 0.45); o.min = 9;
          hold[p.id] = { o: o, x0: p.x, y0: p.y, lx: p.x, ly: p.y, moved: false, next: S.t + 0.55 };
          nHold++;
        },
        drag: function (p) {
          var h = hold[p.id];
          if (h && !h.moved && Math.hypot(p.x - h.x0, p.y - h.y0) > 7) { h.moved = true; h.lx = h.x0; h.ly = h.y0; }
        },
        up: function (p) { if (hold[p.id]) { delete hold[p.id]; nHold--; } },
        set: function (k) { if (k === 'clear') { ops.length = 0; site = null; S.resetSim('base'); tDrop = 0.2; } }
      };
    }
  });
})();
