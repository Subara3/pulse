<?php
/**
 * PULSE Chill Audio Engine（Web Audio API / 音源はサイン波のみ）
 *
 * ---------------------------------------------------------------------------
 * 考え方
 * ---------------------------------------------------------------------------
 * 各ページの 1200 箇所を超える SFX.play() 呼び出しを「効果音」ではなく
 * 「1つの曲の中の音符」として鳴らす。
 *
 *  - 音階はマイナー・ペンタトニック。どの音が同時に鳴っても濁らない。
 *  - コードは 4 つを約 7 秒ずつ巡回する。鳴る音は必ずその時のコード構成音。
 *  - 触った直後の 1 音はすぐ鳴る。続けて鳴る音だけ 1/16 グリッドにそろえ、連打をリズムにする。
 *  - 音色は TIMBRE の 5 種類。どれもサイン波の倍音の重ね方だけで作る（鈴・木・ガラス・しずく・やわらかい音）。
 *  - 触った場所が左右と高さになる。触っていないときに鳴る音は、小さく遠くから聞こえる。
 *  - キー（基音）はページ名から決まる。ページごとに響きが違い、再訪しても同じ。
 *  - 常時鳴り続ける低音のドローンは置かない（重低音のうなりが不快だったので 2026-11 に廃止）。
 *    代わりに、遠くで鳴る単音がときどき入る。
 *  - 低すぎる音は 1 オクターブずつ上げて鳴らす（FLOOR_HZ）。
 *
 * ---------------------------------------------------------------------------
 * 既存ページ向け API（変更なし・そのまま動く）
 * ---------------------------------------------------------------------------
 *   SFX.play('click');            // UI クリック
 *   SFX.play('toggle');           // モード切替
 *   SFX.play('spawn');            // エンティティ生成
 *   SFX.play('pop');              // エンティティ消滅
 *   SFX.play('collide');          // 衝突・接触
 *   SFX.play('ripple');           // 波紋・水滴
 *   SFX.play('tick');             // 刻み音
 *   SFX.play('move');             // 移動
 *   SFX.play('success');          // 決定・成功
 *   SFX.play('grow');             // 成長
 *   SFX.play('fail');             // 失敗
 *   SFX.play('correct');          // 正解
 *   SFX.play('complete');         // 完了
 *   SFX.play('type');             // タイプ
 *   SFX.play('collide', 50);      // 第2引数はスロットル(ms)
 *
 * ---------------------------------------------------------------------------
 * 追加 API
 * ---------------------------------------------------------------------------
 *   PulseAudio.enable() / disable() / toggle()   // 音のオンオフ
 *   PulseAudio.state()                           // 'on' | 'off' | null(未選択)
 *   PulseAudio.onChange(fn)                      // 状態変化の購読
 *   PulseAudio.note(semitone, opts)              // 基音からの半音で 1 音
 *   PulseAudio.chordNote(index, octave, opts)    // 今のコードの構成音
 *   PulseAudio.arp(list, spacing, opts)          // アルペジオ
 *   PulseAudio.sweep(from, to, steps, opts)      // スケール上のグリッサンド
 */

// プレビュー撮影（?preview=1）ではオーディオを一切積まない。
// 各ページ末尾からも直接 require されるので、header.php 側だけでなくここでも弾く。
// SFX の呼び出し自体は header.php の no-op スタブが受ける。
if (isset($_GET['preview']) && $_GET['preview'] === '1') return;
?>

<script>
/* PulseAudio: 音の状態管理と合成。header.php から読み込まれ、ページ本体より先に立つ。 */
window.PulseAudio = (function () {
  'use strict';

  var STORE_KEY = 'pulse_audio';

  /* ---------------------------------------------------------------- 状態 */
  var choice = null;                  // 'on' | 'off' | null（未選択）
  try { choice = localStorage.getItem(STORE_KEY); } catch (e) { choice = null; }
  if (choice !== 'on' && choice !== 'off') choice = null;

  var listeners = [];
  var reduceMotion = false;
  try {
    reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) {}

  /* ------------------------------------------------------------ 音楽設定 */
  /* ページ名からキーを決める。同じページなら毎回同じ響きになる。 */
  var slug = (location.pathname.split('/').pop() || 'index').replace(/\.php$/, '') || 'index';
  function hashOf(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return h >>> 0;
  }
  var H = hashOf(slug);

  /* 基音は A1 付近の 7 通り。低めに置いて、上に積んでいく。 */
  var ROOT_TABLE = [55.00, 58.27, 61.74, 65.41, 69.30, 73.42, 82.41];
  var ROOT = ROOT_TABLE[H % ROOT_TABLE.length];

  /* マイナー・ペンタトニック */
  var SCALE = [0, 3, 5, 7, 10];

  /* コード進行（基音からの度数 + 構成音）。7.2 秒 = 1 コード。進行は 3 通りあり、ページ名で決まる */
  var m7 = [0, 3, 7, 10, 14], M7 = [0, 4, 7, 11, 14], m7s = [0, 3, 7, 10, 12], d7 = [0, 4, 7, 10, 14];
  var PROGS = [
    [[0, m7], [8, M7], [3, M7], [10, d7]],     // i - VI - III - VII
    [[0, m7], [5, m7], [8, M7], [7, m7s]],     // i - iv - VI - v
    [[8, M7], [10, d7], [0, m7], [3, M7]]      // VI - VII - i - III
  ];
  var PROG = PROGS[(H >>> 8) % PROGS.length].map(function (c) { return { deg: c[0], tones: c[1] }; });
  var BAR = 7.2;          // 1 コードの長さ（秒）
  var GRID = 0.15;        // 発音のクオンタイズ幅（1/16 相当）

  /* 音色。[周波数の倍率, 強さ, 長さの倍率] を重ねる。上の倍音ほど早く消えるので、耳に刺さらない */
  var TIMBRE = {
    soft:  [[1, 1, 1], [2, 0.10, 0.5]],
    bell:  [[1, 1, 1], [2, 0.26, 0.7], [3.01, 0.10, 0.4], [5.42, 0.035, 0.16]],
    wood:  [[1, 1, 1], [3.93, 0.20, 0.22], [9.2, 0.04, 0.08]],
    glass: [[1, 1, 1], [2.76, 0.22, 0.45], [5.4, 0.06, 0.2]],
    drop:  [[1, 1, 1], [2, 0.14, 0.4]]
  };

  /* 最後に触った場所。音の左右と高さに使う */
  var touch = { x: 0.5, y: 0.5, t: -1e9 };
  function track(e) {
    if (e.type === 'pointermove' && e.buttons === 0 && e.pointerType === 'mouse') return;
    touch.x = e.clientX / (window.innerWidth || 1);
    touch.y = e.clientY / (window.innerHeight || 1);
    touch.t = performance.now();
  }
  ['pointerdown', 'pointermove'].forEach(function (k) { window.addEventListener(k, track, { passive: true, capture: true }); });
  function touching() { return performance.now() - touch.t < 450; }
  /* 上のほうを触ると 1 オクターブ高い */
  function lift() { return touching() && touch.y < 0.33 ? 1 : 0; }

  /* ------------------------------------------------------ オーディオ資源 */
  var ctx = null;
  var master = null, tone = null, dryBus = null, fxSend = null;
  var farBus = null, convolver = null;
  var padGain = null, padOscs = [], padGains = [], padLfo = null;
  var built = false, padRunning = false;

  var MASTER_VOL = 0.72;   /* 全体音量 */
  var MAX_VOICES = 18;
  /* これより低い音は、同じ音名のままオクターブを上げる。低い帯域のうなりを出さない */
  var FLOOR_HZ = 165;
  var voices = 0, lastAt = 0;
  var recentSlots = [];   // 同一グリッド・同一音程の重複を潰す

  function ready() { return ctx && built && choice === 'on'; }

  /* リバーブ用のインパルス応答をその場で作る（外部ファイルを持たない方針） */
  function makeImpulse(seconds, decay) {
    var rate = ctx.sampleRate, len = Math.floor(rate * seconds), pre = Math.floor(rate * 0.018);
    var buf = ctx.createBuffer(2, len, rate);
    for (var c = 0; c < 2; c++) {
      var d = buf.getChannelData(c), lp = 0;
      for (var i = pre; i < len; i++) {
        var u = (i - pre) / (len - pre);
        /* 残響は後ろほど高い音から消える。ざらつきが減って、広い部屋の響きになる */
        lp += ((Math.random() * 2 - 1) - lp) * (0.5 - 0.42 * Math.sqrt(u));
        d[i] = lp * Math.pow(1 - u, decay);
      }
    }
    return buf;
  }

  function build() {
    if (built) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC(); } catch (e) { return; }

    master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(ctx.destination);

    /* 同時発音が増えても割れないように均す */
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.knee.value = 14;
    comp.ratio.value = 5;
    comp.attack.value = 0.006;
    comp.release.value = 0.28;
    comp.connect(master);

    /* チルに寄せるための全体ローパス */
    tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 4800;
    tone.Q.value = 0.6;
    tone.connect(comp);

    dryBus = ctx.createGain();
    dryBus.gain.value = 0.9;
    dryBus.connect(tone);

    /* 触っていないときの音が通る道。直接の音を小さくして、響きだけを残す */
    farBus = ctx.createGain();
    farBus.gain.value = 0.32;
    farBus.connect(tone);

    /* ディレイ。左 → 右 → 左 と行き来しながら消えていく */
    fxSend = ctx.createGain();
    fxSend.gain.value = 0.5;
    var a = echo(0.36, -0.65), b = echo(0.36, 0.65), back = ctx.createGain();
    back.gain.value = 0.3;
    fxSend.connect(a.input); a.output.connect(b.input);
    b.output.connect(back); back.connect(a.input);

    /* リバーブ。インパルス応答の生成は数十 ms かかり、そのままだと
       最初のクリックのフレームを落とす（描画ループを持つページに響く）。
       ここでは繋がず、次のタスクで作って後から挿す。 */
    setTimeout(buildReverb, 0);

    /* アンビエントパッド */
    padGain = ctx.createGain();
    padGain.gain.value = 0.0001;
    padGain.connect(tone);
    padGain.connect(fxSend);

    built = true;
  }

  function echo(time, pan) {
    var d = ctx.createDelay(1.5), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    d.delayTime.value = time;
    lp.type = 'lowpass'; lp.frequency.value = 2000;
    g.gain.value = 0.5;
    d.connect(lp); lp.connect(g);
    if (ctx.createStereoPanner) {
      var p = ctx.createStereoPanner(); p.pan.value = pan;
      g.connect(p); p.connect(tone);
    } else g.connect(tone);
    return { input: d, output: lp };
  }

  function buildReverb() {
    if (!ctx || convolver) return;
    convolver = ctx.createConvolver();
    convolver.buffer = makeImpulse(3.4, 2.6);
    var revGain = ctx.createGain();
    revGain.gain.value = 0.7;
    fxSend.connect(convolver);
    convolver.connect(revGain);
    revGain.connect(tone);
  }

  /* -------------------------------------------------------------- 音楽時間 */
  function barIndex() {
    if (!ctx) return 0;
    return Math.floor(ctx.currentTime / BAR) % PROG.length;
  }
  function chord() { return PROG[barIndex()]; }

  /* 現在のコードの i 番目の構成音（基音からの半音） */
  function chordSemi(i, octave) {
    var c = chord();
    var t = c.tones[((i % c.tones.length) + c.tones.length) % c.tones.length];
    return c.deg + t + (octave || 0) * 12;
  }
  /* スケール上の i 番目（基音からの半音） */
  function scaleSemi(i, octave) {
    var n = SCALE.length;
    var idx = ((i % n) + n) % n;
    var oct = Math.floor(i / n) + (octave || 0);
    return SCALE[idx] + oct * 12;
  }

  function freqOf(semi) { return ROOT * Math.pow(2, semi / 12); }

  function snap(t) { return Math.ceil(t / GRID) * GRID; }

  /* 同じ瞬間に同じ音程が重ならないようにする（連打を 1 音にまとめる） */
  function slotFree(at, semi) {
    var key = Math.round(at / GRID) + ':' + semi;
    if (recentSlots.indexOf(key) !== -1) return false;
    recentSlots.push(key);
    if (recentSlots.length > 64) recentSlots.shift();
    return true;
  }

  /* ------------------------------------------------------------------ 発音 */
  /**
   * 1 音。サイン波をいくつか重ねて作る。opts:
   *   vol      音量（既定 0.07）
   *   dur      減衰までの秒数（既定 1.3）
   *   attack   立ち上がり秒（既定 0.012）
   *   at       発音時刻のオフセット秒（既定 0）
   *   voice    音色（TIMBRE の名前。既定 soft。shimmer: true なら bell）
   *   glide    終端の周波数比（例 0.5 で 1 オクターブ下へ）
   *   bend     出だしの周波数比。すぐ本来の高さへ寄る（例 0.6 でしずくの「ぽちゃん」）
   *   quantize false でグリッドにそろえない
   *   pan      -1..1（既定は触った場所。触っていなければ、ばらける）
   *   far      true で遠くから聞こえる（既定は、触っていないとき true）
   */
  function note(semi, opts) {
    if (!ready()) return;
    opts = opts || {};
    if (voices >= MAX_VOICES) return;

    var now = ctx.currentTime, off = opts.at || 0, at = now + off;
    /* 間があいた後の 1 音はすぐ鳴らす。続けて鳴る音だけをグリッドにそろえる */
    if (opts.quantize !== false && at - lastAt < 0.4) at = snap(at);
    if (!slotFree(at, semi)) return;
    if (at > lastAt) lastAt = at;

    var near = touching();
    var far = opts.far == null ? !near : opts.far;
    var dur = opts.dur == null ? 1.3 : opts.dur;
    /* 毎回少しだけ強さを変える。機械的な連打に聞こえない */
    var vol = (opts.vol == null ? 0.07 : opts.vol) * (0.86 + Math.random() * 0.24);
    var atk = opts.attack == null ? 0.012 : opts.attack;
    var f = freqOf(semi);
    while (f * (opts.bend || 1) < FLOOR_HZ) f *= 2;
    if (f > 12000) return;
    /* 高い音ほど耳につくので、少し弱める */
    if (f > 700) vol *= Math.pow(700 / f, 0.45);

    var bus = ctx.createGain(), out = bus;
    var pan = opts.pan != null ? opts.pan : near ? (touch.x * 2 - 1) * 0.75 : (Math.random() * 2 - 1) * 0.6;
    if (ctx.createStereoPanner) {
      out = ctx.createStereoPanner();
      out.pan.value = Math.max(-1, Math.min(1, pan));
      bus.connect(out);
    }
    out.connect(far ? farBus : dryBus);
    out.connect(fxSend);

    var parts = TIMBRE[opts.voice || (opts.shimmer ? 'bell' : 'soft')] || TIMBRE.soft;
    if (dur > 1.5) parts = parts.concat([[1.0017, 0.35, 1]]);   /* わずかにずれた音を重ねて、ゆっくり揺らす */
    voices++;
    var last = null;
    for (var i = 0; i < parts.length; i++) {
      var fq = f * parts[i][0], d = Math.max(0.05, dur * parts[i][2]);
      if (fq > 9000) continue;
      var osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(fq * (opts.bend || 1), at);
      if (opts.bend) osc.frequency.exponentialRampToValueAtTime(fq, at + 0.07);
      if (opts.glide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, fq * opts.glide), at + d * 0.85);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * parts[i][1]), at + Math.min(atk, d * 0.5));
      g.gain.exponentialRampToValueAtTime(0.0001, at + d);
      osc.connect(g); g.connect(bus);
      osc.start(at); osc.stop(at + d + 0.06);
      if (!last) last = osc;
    }
    last.onended = function () {
      voices--;
      try { bus.disconnect(); if (out !== bus) out.disconnect(); } catch (e) {}
    };
  }

  function arp(semis, spacing, opts) {
    opts = opts || {};
    var sp = spacing == null ? 0.11 : spacing;
    for (var i = 0; i < semis.length; i++) {
      var o = {};
      for (var k in opts) if (Object.prototype.hasOwnProperty.call(opts, k)) o[k] = opts[k];
      o.at = (opts.at || 0) + i * sp;
      o.quantize = false;
      note(semis[i], o);
    }
  }

  /* --------------------------------------------------------------- パッド */
  function startPad() {
    if (!ready() || padRunning || reduceMotion) return;
    padRunning = true;

    /* 以前はここでサイン波 4 本のドローンを常時鳴らしていた。重低音のうなりになるので廃止した。 */

    /* 遠くで鳴る単音。何も操作していなくても部屋が静かにならない。 */
    (function chime() {
      var wait = 7000 + Math.random() * 11000;
      setTimeout(function () {
        if (ready() && padRunning && document.visibilityState === 'visible') {
          note(chordSemi(2 + Math.floor(Math.random() * 3), 2), {
            vol: 0.05, dur: 3.4, attack: 0.08, voice: 'bell', far: true,
            pan: (Math.random() * 2 - 1) * 0.6
          });
        }
        chime();
      }, wait);
    })();

    /* ときどき、今のコードの和音が 3 つ、息をするようにふくらんで消える。間は必ずあける（鳴りっぱなしにしない）。
       低いうなりにならないよう、中くらいの高さだけを使う */
    (function breath() {
      setTimeout(function () {
        if (ready() && padRunning && document.visibilityState === 'visible') {
          for (var i = 0; i < 3; i++) {
            note(chordSemi(i, 2), { vol: 0.02, dur: 6.5, attack: 2.6 + i * 0.3, far: true, quantize: false, pan: (i - 1) * 0.7 });
          }
        }
        breath();
      }, 9000 + Math.random() * 9000);
    })();
  }

  function stopPad() {
    if (!padRunning) return;
    padRunning = false;
    try { padGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.6); } catch (e) {}
    var oscs = padOscs.slice(), lfo = padLfo;
    padOscs = []; padGains = []; padLfo = null;
    setTimeout(function () {
      for (var i = 0; i < oscs.length; i++) { try { oscs[i].stop(); oscs[i].disconnect(); } catch (e) {} }
      if (lfo) { try { lfo.stop(); lfo.disconnect(); } catch (e) {} }
    }, 2500);
  }

  /* ------------------------------------------------------------ オンオフ */
  function fadeMasterTo(v) {
    if (!ctx) return;
    try { master.gain.setTargetAtTime(Math.max(0.0001, v), ctx.currentTime, 0.35); } catch (e) {}
  }

  function emit() {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](choice); } catch (e) {}
    }
  }

  function persist() {
    try { localStorage.setItem(STORE_KEY, choice); } catch (e) {}
  }

  function enable() {
    choice = 'on';
    persist();
    build();
    if (ctx && ctx.state === 'suspended') ctx.resume();
    fadeMasterTo(document.visibilityState === 'hidden' ? 0.0001 : MASTER_VOL);
    startPad();
    emit();
  }

  function disable() {
    choice = 'off';
    persist();
    stopPad();
    fadeMasterTo(0.0001);
    emit();
  }

  /* タブが隠れている間は鳴らさない */
  document.addEventListener('visibilitychange', function () {
    if (!ctx || choice !== 'on') return;
    if (document.visibilityState === 'hidden') fadeMasterTo(0.0001);
    else { if (ctx.state === 'suspended') ctx.resume(); fadeMasterTo(MASTER_VOL); }
  });

  /* 「音あり」を選んだ状態で再訪した場合。自動再生は許可されないので、
     最初の操作で AudioContext を起こす。
     ただし AudioContext の生成そのものに数十 ms かかり、それを最初のクリックで
     やると描画ループを持つページがフレームを落とす。生成は読み込み後の暇な時間に
     済ませておき、操作時は resume() だけにする。 */
  if (choice === 'on') {
    var boot = function () { build(); };
    if (window.requestIdleCallback) window.requestIdleCallback(boot, { timeout: 2500 });
    else setTimeout(boot, 700);

    var wake = function () {
      build();
      if (ctx && ctx.state === 'suspended') ctx.resume();
      fadeMasterTo(document.visibilityState === 'hidden' ? 0.0001 : MASTER_VOL);
      startPad();
      document.removeEventListener('pointerdown', wake);
      document.removeEventListener('keydown', wake);
      document.removeEventListener('touchstart', wake);
      document.removeEventListener('wheel', wake);
    };
    document.addEventListener('pointerdown', wake, { passive: true });
    document.addEventListener('keydown', wake);
    document.addEventListener('touchstart', wake, { passive: true });
    document.addEventListener('wheel', wake, { passive: true });
  }

  return {
    state: function () { return choice; },
    isEnabled: function () { return choice === 'on'; },
    enable: enable,
    disable: disable,
    toggle: function () { if (choice === 'on') disable(); else enable(); },
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
    note: note,
    arp: arp,
    chordSemi: chordSemi,
    scaleSemi: scaleSemi,
    chordNote: function (i, oct, opts) { note(chordSemi(i, oct), opts); },
    bar: barIndex,
    ready: ready,
    /* 調整・検証用 */
    context: function () { return ctx; },
    buses: function () { return { master: master, dry: dryBus, fx: fxSend, far: farBus, pad: padGain }; },
    lift: lift,
    /* 別の枠（iframe）の中で起きた操作を伝える。ambient.js が使う */
    touch: track,
    setVolume: function (v) { if (ctx) master.gain.setTargetAtTime(Math.max(0.0001, v), ctx.currentTime, 0.2); }
  };
})();

/* SFX: 既存 1200 箇所の呼び出し口。中身は PulseAudio の音符に置き換わっている。
   const にすると TDZ が生まれ、これより前に走る初期化コードの bare な SFX 参照が
   ReferenceError でページ全体を殺す。window への代入のままにしておくこと。 */
window.SFX = (function () {
  'use strict';

  var PA = window.PulseAudio;
  var lastPlayed = {};
  var lastAny = 0;
  var lastDegree = 2;

  /* 直前の音から近い構成音を選ぶ。跳躍が減って旋律らしく聞こえる。 */
  function nextDegree(spread) {
    var d = lastDegree + (Math.random() < 0.5 ? -1 : 1) * (1 + Math.floor(Math.random() * (spread || 2)));
    if (d < 0) d += 5;
    lastDegree = d % 5;
    return lastDegree;
  }

  var sounds = {

    /* --- ビジュアライゼーション向け --- */

    /* 生成。上の方で澄んだ音が 1 つ灯る */
    spawn: function () {
      PA.note(PA.chordSemi(nextDegree(2), 1 + PA.lift()), { vol: 0.12, dur: 2.2, attack: 0.008, voice: 'bell' });
    },

    /* 消滅。5 度から根音へ落ちる */
    pop: function () {
      PA.note(PA.chordSemi(2, 1 + PA.lift()), { vol: 0.1, dur: 0.7, glide: 0.66, attack: 0.005, voice: 'drop' });
    },

    /* 衝突。木を軽くたたいたように短く鳴る */
    collide: function () {
      PA.note(PA.chordSemi(nextDegree(2), 1), { vol: 0.1, dur: 0.5, attack: 0.003, voice: 'wood' });
    },

    /* 波紋。下から跳ね上がる、しずくの音 */
    ripple: function () {
      PA.note(PA.chordSemi(nextDegree(3), 1 + PA.lift()), { vol: 0.12, dur: 2.4, attack: 0.005, bend: 0.62, voice: 'drop' });
    },

    /* 刻み。音楽の中の点。うるさくしない */
    tick: function () {
      PA.note(PA.chordSemi(nextDegree(1), 2), { vol: 0.05, dur: 0.5, attack: 0.003, voice: 'glass' });
    },

    /* 切替。根音から 5 度へ */
    toggle: function () {
      PA.arp([PA.chordSemi(0, 1), PA.chordSemi(2, 1)], 0.1, { vol: 0.085, dur: 1.2, attack: 0.005, voice: 'glass' });
    },

    /* --- UI 向け --- */

    click: function () {
      PA.note(PA.chordSemi(nextDegree(2), 1), { vol: 0.1, dur: 1.1, attack: 0.005, voice: 'glass' });
    },

    move: function () {
      PA.note(PA.chordSemi(nextDegree(1), 1 + PA.lift()), { vol: 0.06, dur: 1.1, attack: 0.05, voice: 'soft' });
    },

    /* 成功。三和音を駆け上がる */
    success: function () {
      PA.arp([PA.chordSemi(0, 1), PA.chordSemi(1, 1), PA.chordSemi(2, 1)], 0.1,
        { vol: 0.095, dur: 1.6, attack: 0.008, shimmer: true });
    },

    /* 成長。スケールを 5 段のぼる */
    grow: function () {
      var s = [];
      for (var i = 0; i < 5; i++) s.push(PA.scaleSemi(i + 5, 0));
      PA.arp(s, 0.09, { vol: 0.075, dur: 1.4, attack: 0.012, voice: 'bell' });
    },

    /* 失敗。同じ音階のまま降りる。刺さない */
    fail: function () {
      PA.arp([PA.chordSemi(2, 1), PA.chordSemi(1, 0), PA.chordSemi(0, 0)], 0.14,
        { vol: 0.09, dur: 1.8, attack: 0.01 });
    },

    correct: function () {
      PA.arp([PA.chordSemi(2, 1), PA.chordSemi(0, 2)], 0.09, { vol: 0.09, dur: 1.5, shimmer: true });
    },

    type: function () {
      PA.note(PA.chordSemi(3 + Math.floor(Math.random() * 2), 2), { vol: 0.034, dur: 0.35, attack: 0.003 });
    },

    /* 完了。四和音 + 低音の支え */
    complete: function () {
      PA.arp([PA.chordSemi(0, 1), PA.chordSemi(1, 1), PA.chordSemi(2, 1), PA.chordSemi(3, 2)], 0.11,
        { vol: 0.095, dur: 2.2, attack: 0.01, shimmer: true });
      PA.note(PA.chordSemi(0, -1), { vol: 0.07, dur: 3.0, attack: 0.05 });
    }
  };

  return {
    play: function (name, throttleMs) {
      if (!PA || !PA.ready()) return;
      var fn = sounds[name];
      if (!fn) return;

      var now = performance.now();
      /* 呼び出しが集中してもリズムが潰れないよう、全体にも下限を置く */
      if (now - lastAny < 26) return;
      if (throttleMs) {
        if (lastPlayed[name] && now - lastPlayed[name] < throttleMs) return;
      }
      lastPlayed[name] = now;
      lastAny = now;
      window.__pulseSfxAt = now;   // 汎用インタラクション層がページの沈黙を判定するのに使う
      fn();
    },
    /* 旧 API 互換 */
    toggle: function () { if (PA) PA.toggle(); },
    isEnabled: function () { return PA ? PA.isEnabled() : false; }
  };
})();

/* ---------------------------------------------------------------------------
   汎用インタラクション層
   SFX を呼んでいないページ（一覧・ログ・about など、および音の薄いページ）でも
   触れば音が返るようにする。ページ自身が鳴らしている間は黙る。
   --------------------------------------------------------------------------- */
(function () {
  'use strict';
  var PA = window.PulseAudio;
  if (!PA) return;

  var lastTouch = 0;
  var lastMoveNote = 0;

  function pageIsSpeaking() {
    return window.__pulseSfxAt && (performance.now() - window.__pulseSfxAt) < 1200;
  }

  /* 画面上の位置を音程に変換する。横 = 音階、縦 = 高さ。 */
  function noteAt(x, y, opts) {
    var w = window.innerWidth || 1, h = window.innerHeight || 1;
    var step = Math.floor((x / w) * 10);              // 2 オクターブ分のスケール
    var oct = y < h * 0.45 ? 2 : 1;
    PA.note(PA.scaleSemi(step, oct), opts);
  }

  document.addEventListener('pointerdown', function (e) {
    if (!PA.ready() || pageIsSpeaking()) return;
    var t = performance.now();
    if (t - lastTouch < 60) return;
    lastTouch = t;
    noteAt(e.clientX, e.clientY, {
      vol: 0.1, dur: 1.8, attack: 0.006, voice: 'bell',
      pan: (e.clientX / (window.innerWidth || 1)) * 1.4 - 0.7
    });
  }, { passive: true });

  document.addEventListener('pointermove', function (e) {
    if (!PA.ready() || pageIsSpeaking()) return;
    if (e.buttons !== 1 && e.pointerType !== 'touch') return;
    var t = performance.now();
    if (t - lastMoveNote < 150) return;
    lastMoveNote = t;
    noteAt(e.clientX, e.clientY, {
      vol: 0.05, dur: 1.2, attack: 0.02,
      pan: (e.clientX / (window.innerWidth || 1)) * 1.4 - 0.7
    });
  }, { passive: true });

  /* リンクやボタンの上を通ったときの小さな返事 */
  var lastHover = 0;
  document.addEventListener('pointerover', function (e) {
    if (!PA.ready() || pageIsSpeaking()) return;
    var el = e.target;
    if (!el || !el.closest) return;
    if (!el.closest('a, button, .control-btn, .card, .fp-item')) return;
    var t = performance.now();
    if (t - lastHover < 90) return;
    lastHover = t;
    PA.note(PA.chordSemi(1 + Math.floor(Math.random() * 3), 2), { vol: 0.036, dur: 0.9, attack: 0.006 });
  }, { passive: true });
})();
</script>
