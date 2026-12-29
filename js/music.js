/**
 * PULSE music — 流れ続ける静かな曲を、その場で合成して鳴らす（音声ファイルなし）。
 *
 * 考え方
 *  - 主音はサイトを開いているあいだ変わらない。作品を移ると、同じ主音の上で旋法・速さ・楽器の厚みだけが
 *    次の小節から入れ替わる（mood）。だから作品をまたいでも曲が途切れない。
 *  - 和音は旋法の音だけで積む。旋律と、触ったときの音は 5 音（ペンタトニック）から選ぶので、何を触っても濁らない。
 *  - 楽器はどれもオシレーターの組み合わせ: 電子ピアノ（FM）、パッド、鈴、ガラス、しずく、弦、木琴、風鈴。
 *  - 鳴りっぱなしの低音は置かない。いちばん低い音でも 123Hz、パッドは 147Hz から上。全体に 90Hz のハイパスをかける。
 *
 * 使い方（js/shell.js から）
 *   PULSE.music.enable() / disable() / toggle() / state()
 *   PULSE.music.setPiece(name, { mood, touch })
 *   PULSE.music.touch('down'|'drag', x01, y01, speed)   … 指
 *   PULSE.music.ping(x01, y01, vel)                    … 作品の中の出来事
 */
(function () {
  'use strict';
  var PULSE = window.PULSE = window.PULSE || {};

  var MODES = {
    aeolian: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], lydian: [0, 2, 4, 6, 7, 9, 11],
    ionian: [0, 2, 4, 5, 7, 9, 11], mixo: [0, 2, 4, 5, 7, 9, 10]
  };
  var PENT_MINOR = [0, 2, 3, 4, 6], PENT_MAJOR = [0, 1, 2, 4, 5];   // 旋法の何番目の音を使うか

  /* mood: 旋法 / 速さ / 和音の進み方 / 層の厚み / 響きの量 */
  var MOODS = {
    night: { mode: 'aeolian', bpm: 60, len: 1, prog: [[0, 5, 2, 6], [0, 3, 5, 4], [5, 6, 0, 0], [0, 2, 5, 3]], pad: 1, keys: 0.7, mel: 0.5, bass: 0.8, lead: 'bell', comp: 'keys', oct: 0, wet: 0.5, bright: 0.55 },
    rain: { mode: 'dorian', bpm: 66, len: 1, prog: [[0, 3, 0, 6], [0, 1, 3, 0], [0, 6, 3, 3], [0, 4, 3, 0]], pad: 0.8, keys: 0.55, mel: 0.5, bass: 0.6, lead: 'drop', comp: 'keys', oct: 0, wet: 0.6, bright: 0.5, air: 'rain' },
    dawn: { mode: 'lydian', bpm: 70, len: 1, prog: [[0, 1, 0, 5], [0, 4, 1, 0], [0, 1, 5, 4]], pad: 0.9, keys: 0.8, mel: 0.6, bass: 0.7, lead: 'bell', comp: 'keys', oct: 0, wet: 0.5, bright: 0.8 },
    deep: { mode: 'aeolian', bpm: 52, len: 2, prog: [[0, 5], [0, 3], [5, 0], [0, 2]], pad: 1.25, keys: 0.3, mel: 0.4, bass: 0.5, lead: 'soft', comp: 'keys', oct: 0, wet: 0.75, bright: 0.35 },
    glass: { mode: 'ionian', bpm: 74, len: 1, prog: [[0, 5, 3, 4], [0, 2, 3, 4], [3, 0, 4, 5]], pad: 0.55, keys: 0.75, mel: 0.55, bass: 0.5, lead: 'chime', comp: 'glass', oct: 1, wet: 0.6, bright: 0.9 },
    wood: { mode: 'ionian', bpm: 78, len: 1, prog: [[0, 3, 5, 4], [5, 3, 0, 4], [0, 4, 5, 3]], pad: 0.5, keys: 0.85, mel: 0.5, bass: 0.7, lead: 'pluck', comp: 'mallet', oct: 0, wet: 0.4, bright: 0.65 },
    warm: { mode: 'mixo', bpm: 64, len: 1, prog: [[0, 6, 3, 0], [0, 4, 3, 3], [0, 3, 6, 3]], pad: 0.9, keys: 1, mel: 0.45, bass: 0.9, lead: 'soft', comp: 'keys', oct: 0, wet: 0.45, bright: 0.6 },
    drift: { mode: 'lydian', bpm: 56, len: 2, prog: [[0, 1], [0, 5], [1, 0]], pad: 1.2, keys: 0.35, mel: 0.5, bass: 0.4, lead: 'chime', comp: 'pluck', oct: 0, wet: 0.7, bright: 0.6, air: 'wind' }
  };

  /* 伴奏の型: [16 分の何拍目, 和音の何番目の音, オクターブ, 強さ] */
  var PATTERNS = [
    [[0, 0, 0, 0.8], [3, 2, 0, 0.5], [6, 1, 1, 0.6], [10, 3, 0, 0.5], [12, 2, 1, 0.45]],
    [[0, 0, 0, 0.75], [2, 2, 0, 0.45], [4, 1, 1, 0.55], [8, 3, 0, 0.6], [11, 4, 0, 0.4], [14, 2, 1, 0.4]],
    [[0, 1, 0, 0.6], [0.4, 2, 0, 0.55], [0.8, 3, 0, 0.6], [10, 4, 0, 0.45]],
    [[0, 0, 0, 0.7], [4, 2, 0, 0.5], [6, 3, 0, 0.5], [8, 1, 1, 0.6], [12, 4, 0, 0.45]],
    [[2, 2, 0, 0.5], [5, 1, 1, 0.55], [8, 0, 0, 0.65], [11, 3, 0, 0.45], [13, 2, 1, 0.4]],
    [[0, 0, 0, 0.7], [6, 3, 0, 0.5], [8, 2, 1, 0.55]]
  ];
  /* 8 小節ごとの場面: 層の出入り */
  var SECTIONS = [
    { keys: 0.8, mel: 0.6, bass: 1 }, { keys: 1, mel: 1, bass: 1 }, { keys: 0.5, mel: 0.9, bass: 0.5 },
    { keys: 0.3, mel: 0.75, bass: 0 }, { keys: 1, mel: 0.4, bass: 1 }
  ];

  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; } return h >>> 0; }
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  /* ------------------------------------------------------------------ 本体 */
  function Engine(ctx, opts) {
    opts = opts || {};
    this.ctx = ctx;
    this.rnd = rng(opts.seed || 20261229);
    this.tonic = 50 + (opts.tonic == null ? 0 : opts.tonic);   // D3 を基準に
    this.mood = MOODS.night; this.moodName = 'night'; this.pendingMood = null;
    this.touchInst = 'bell'; this.pieceSeed = 1;
    this.voices = 0; this.maxVoices = opts.maxVoices || 46;
    this.bar = 0; this.nextBar = 0; this.sec = { keys: 0, mel: 0, bass: 0 }; this.secBar = 0; this.secIdx = -1;
    this.progIdx = 0; this.pattern = PATTERNS[0]; this.motif = null;
    this.prevVoicing = null; this.chord = null; this.chordUntil = 0;
    this.energy = 0; this.lastTouch = -9; this.lastDrag = -9; this.lastPing = -9; this.lastDeg = 5;
    this.build();
  }

  Engine.prototype.build = function () {
    var c = this.ctx;
    var master = this.master = c.createGain(); master.gain.value = 1.25;
    var comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 3.5; comp.attack.value = 0.01; comp.release.value = 0.3;
    var hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 90; hp.Q.value = 0.5;
    var lp = this.tone = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7000; lp.Q.value = 0.4;
    var bus = this.bus = c.createGain();
    bus.connect(hp); hp.connect(lp); lp.connect(comp); comp.connect(master);
    this.out = master;

    /* 響き（リバーブ）: 減衰するノイズから部屋の響きを作る */
    var rev = c.createConvolver(); rev.buffer = this.impulse(4.2, 2.4);
    var revIn = this.revIn = c.createGain(); revIn.gain.value = 1;
    var revOut = this.revOut = c.createGain(); revOut.gain.value = 0.5;
    var pre = c.createDelay(0.1); pre.delayTime.value = 0.022;
    revIn.connect(pre); pre.connect(rev); rev.connect(revOut); revOut.connect(bus);

    /* やまびこ（ディレイ）: 左右を行き来しながら消える */
    var dIn = this.delIn = c.createGain();
    var dl = this.dl = c.createDelay(2), dr = this.dr = c.createDelay(2);
    var fb = c.createGain(); fb.gain.value = 0.34;
    var dlp = c.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2400;
    var pl = c.createStereoPanner(); pl.pan.value = -0.7;
    var pr = c.createStereoPanner(); pr.pan.value = 0.7;
    var dOut = c.createGain(); dOut.gain.value = 0.5;
    dIn.connect(dl); dl.connect(dlp); dlp.connect(dr); dr.connect(fb); fb.connect(dl);
    dlp.connect(pl); dr.connect(pr); pl.connect(dOut); pr.connect(dOut); dOut.connect(bus); dOut.connect(revIn);
    this.setTempo(this.mood.bpm);

    /* パッド用の、ゆっくり揺れるフィルター */
    var pf = this.padFilter = c.createBiquadFilter(); pf.type = 'lowpass'; pf.frequency.value = 1100; pf.Q.value = 0.3;
    var pg = this.padBus = c.createGain(); pg.gain.value = 1;
    pf.connect(pg); pg.connect(bus);
    var prv = c.createGain(); prv.gain.value = 0.7; pg.connect(prv); prv.connect(revIn);
    var lfo = c.createOscillator(); lfo.frequency.value = 0.07;
    var lg = c.createGain(); lg.gain.value = 260; lfo.connect(lg); lg.connect(pf.frequency); lfo.start();
    this.lfo = lfo;
  };

  Engine.prototype.impulse = function (sec, decay) {
    var c = this.ctx, rate = c.sampleRate, len = Math.floor(rate * sec), buf = c.createBuffer(2, len, rate), r = this.rnd;
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch), lp = 0, lp2 = 0;
      for (var i = 0; i < len; i++) {
        var u = i / len, w = r() * 2 - 1;
        lp += (w - lp) * (0.62 - 0.5 * Math.sqrt(u));     // 後ろほど高い音から消える
        lp2 += (lp - lp2) * 0.9;
        var e = Math.pow(1 - u, decay) * (i < rate * 0.004 ? i / (rate * 0.004) : 1);
        d[i] = (lp - lp2 * 0.15) * e * 0.9;
      }
      /* 最初の反射をいくつか置く */
      for (var k = 0; k < 7; k++) { var at = Math.floor(rate * (0.008 + r() * 0.07)); d[at] += (r() * 2 - 1) * 0.5; }
    }
    return buf;
  };

  Engine.prototype.setTempo = function (bpm) {
    this.bpm = bpm; this.step = 60 / bpm / 4; this.barDur = this.step * 16;
    var t = this.ctx.currentTime;
    this.dl.delayTime.setTargetAtTime(this.step * 3, t, 0.4);
    this.dr.delayTime.setTargetAtTime(this.step * 3, t, 0.4);
  };

  /* ---------------------------------------------------------------- 音階 */
  Engine.prototype.deg = function (n) {   // 旋法の n 番目（7 で 1 オクターブ）→ 主音からの半音
    var m = MODES[this.mood.mode], o = Math.floor(n / 7);
    return m[((n % 7) + 7) % 7] + o * 12;
  };
  Engine.prototype.pent = function (i) {  // 5 音の i 番目（5 で 1 オクターブ）→ 主音からの半音
    var major = this.mood.mode === 'ionian' || this.mood.mode === 'mixo' || this.mood.mode === 'lydian';
    var p = major ? PENT_MAJOR : PENT_MINOR, o = Math.floor(i / 5);
    return MODES[this.mood.mode][p[((i % 5) + 5) % 5]] + o * 12;
  };
  /* 和音 d（0..6）の k 番目の音（根・3・5・7・9）→ 主音からの半音 */
  Engine.prototype.chordTone = function (d, k) { return this.deg(d + k * 2); };

  /* ---------------------------------------------------------------- 楽器 */
  Engine.prototype.voice = function (t, pan, dry, rev, del) {
    var c = this.ctx, g = c.createGain(), p = c.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan || 0));
    g.connect(p);
    var a = c.createGain(); a.gain.value = dry; p.connect(a); a.connect(this.bus);
    if (rev > 0) { var b = c.createGain(); b.gain.value = rev; p.connect(b); b.connect(this.revIn); }
    if (del > 0) { var d = c.createGain(); d.gain.value = del; p.connect(d); d.connect(this.delIn); }
    return { g: g, p: p };
  };
  Engine.prototype.osc = function (type, f, t, stop, dest, det) {
    var o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (det) o.detune.setValueAtTime(det, t);
    o.connect(dest); o.start(t); o.stop(stop);
    return o;
  };
  Engine.prototype.env = function (param, t, atk, peak, dur) {
    param.setValueAtTime(0.0001, t);
    param.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + atk);
    param.exponentialRampToValueAtTime(0.0001, t + atk + dur);
  };
  Engine.prototype.done = function (osc, v) {
    var self = this; this.voices++;
    osc.onended = function () { self.voices--; try { v.g.disconnect(); v.p.disconnect(); } catch (e) {} };
  };

  /**
   * 1 音鳴らす。inst: keys / bell / glass / drop / pluck / mallet / chime / soft / bass
   * o: { vel 0..1, pan -1..1, far 0..1（遠くから聞こえる度合い）, dur 長さの倍率 }
   */
  Engine.prototype.note = function (inst, midi, t, o) {
    if (this.voices > this.maxVoices) return;
    o = o || {};
    var c = this.ctx, f = mtof(midi), vel = o.vel == null ? 0.7 : o.vel, far = o.far || 0, dm = o.dur || 1;
    if (f > 5200 || f < 60) return;
    t = Math.max(t, c.currentTime + 0.001) + (this.rnd() - 0.5) * 0.012;
    var wet = this.mood.wet, hi = Math.pow(Math.min(1, 520 / f), 0.4);   // 高い音は少し弱める
    var dry = (1 - far * 0.65), rev = wet * (0.35 + far * 0.8), del = 0.18 + far * 0.1;
    var v, o1, o2, m, mg, a, dur, self = this;
    function sine(fr, lvl, len, atk) {
      var g = c.createGain(); self.env(g.gain, t, atk || 0.004, lvl, len); g.connect(v.g);
      return self.osc('sine', fr, t, t + len + (atk || 0.004) + 0.05, g);
    }
    switch (inst) {
      case 'keys':   /* 電子ピアノ: FM。打った瞬間だけ倍音が多く、すぐ丸くなる */
        dur = 2.6 * Math.pow(Math.min(1.6, 330 / f), 0.35) * dm;
        v = this.voice(t, o.pan, dry, rev * 0.8, del);
        a = c.createGain(); this.env(a.gain, t, 0.005, 0.27 * vel * hi, dur); a.connect(v.g);
        o1 = this.osc('sine', f, t, t + dur + 0.1, a);
        mg = c.createGain(); mg.gain.setValueAtTime(f * (0.7 + vel * 2.1), t); mg.gain.exponentialRampToValueAtTime(f * 0.12, t + 0.35); mg.gain.exponentialRampToValueAtTime(f * 0.02, t + dur);
        m = this.osc('sine', f, t, t + dur + 0.1, mg); mg.connect(o1.frequency);
        sine(f * 7.02, 0.035 * vel * hi, 0.1, 0.002);
        this.done(o1, v); break;
      case 'bell':   /* 鈴: 非整数倍の FM。長く残る */
        dur = 3.6 * dm; v = this.voice(t, o.pan, dry, rev * 1.1, del * 1.2);
        a = c.createGain(); this.env(a.gain, t, 0.004, 0.12 * vel * hi, dur); a.connect(v.g);
        o1 = this.osc('sine', f, t, t + dur + 0.1, a);
        mg = c.createGain(); mg.gain.setValueAtTime(f * (0.9 + vel), t); mg.gain.exponentialRampToValueAtTime(f * 0.01, t + 1.1);
        m = this.osc('sine', f * 3.51, t, t + dur + 0.1, mg); mg.connect(o1.frequency);
        sine(f * 2.0, 0.03 * vel * hi, dur * 0.5);
        this.done(o1, v); break;
      case 'glass':
        dur = 2.2 * dm; v = this.voice(t, o.pan, dry, rev, del);
        o1 = sine(f, 0.13 * vel * hi, dur, 0.003); sine(f * 2.76, 0.032 * vel * hi, dur * 0.45, 0.003); sine(f * 5.4, 0.01 * vel * hi, dur * 0.2, 0.003);
        this.done(o1, v); break;
      case 'drop':   /* しずく: 下から跳ね上がる */
        dur = 1.7 * dm; v = this.voice(t, o.pan, dry, rev * 1.1, del);
        a = c.createGain(); this.env(a.gain, t, 0.004, 0.16 * vel * hi, dur); a.connect(v.g);
        o1 = this.osc('sine', f * 0.6, t, t + dur + 0.1, a); o1.frequency.exponentialRampToValueAtTime(f, t + 0.065);
        sine(f * 2, 0.02 * vel * hi, dur * 0.35);
        this.done(o1, v); break;
      case 'pluck':  /* 弦: 明るく鳴って、すぐこもる */
        dur = 1.6 * dm; v = this.voice(t, o.pan, dry, rev * 0.8, del);
        var fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = 1.2;
        fl.frequency.setValueAtTime(Math.min(9000, f * 7), t); fl.frequency.exponentialRampToValueAtTime(f * 1.4, t + 0.3);
        a = c.createGain(); this.env(a.gain, t, 0.003, 0.15 * vel * hi, dur); fl.connect(a); a.connect(v.g);
        o1 = this.osc('triangle', f, t, t + dur + 0.1, fl);
        var sg = c.createGain(); sg.gain.value = 0.28; sg.connect(fl); this.osc('sawtooth', f, t, t + dur + 0.1, sg, 4);
        this.done(o1, v); break;
      case 'mallet': /* 木琴 */
        dur = 1.15 * dm; v = this.voice(t, o.pan, dry, rev * 0.7, del * 0.8);
        o1 = sine(f, 0.2 * vel * hi, dur, 0.002); sine(f * 4, 0.045 * vel * hi, 0.2, 0.002); sine(f * 9.2, 0.012 * vel, 0.06, 0.001);
        this.done(o1, v); break;
      case 'chime':  /* 風鈴 */
        dur = 3.4 * dm; v = this.voice(t, o.pan, dry * 0.9, rev * 1.2, del * 1.3);
        o1 = sine(f, 0.09 * vel * hi, dur, 0.003); sine(f * 2.41, 0.035 * vel * hi, dur * 0.7, 0.003); sine(f * 3.87, 0.016 * vel * hi, dur * 0.4, 0.003);
        this.done(o1, v); break;
      case 'bass':   /* 低い支え。鳴らしっぱなしにしない */
        dur = 1.9 * dm; v = this.voice(t, 0, 1, rev * 0.25, 0);
        var bl = c.createBiquadFilter(); bl.type = 'lowpass'; bl.frequency.value = 520;
        a = c.createGain(); this.env(a.gain, t, 0.025, 0.13 * vel, dur); bl.connect(a); a.connect(v.g);
        o1 = this.osc('sine', f, t, t + dur + 0.1, bl);
        var tg = c.createGain(); tg.gain.value = 0.3; tg.connect(bl); this.osc('triangle', f, t, t + dur + 0.1, tg);
        this.done(o1, v); break;
      default:       /* soft */
        dur = 1.8 * dm; v = this.voice(t, o.pan, dry, rev, del);
        o1 = sine(f, 0.15 * vel * hi, dur, 0.06); sine(f * 2, 0.016 * vel * hi, dur * 0.5, 0.06);
        this.done(o1, v);
    }
  };

  /* パッド: 和音をゆっくりふくらませて、次の和音と重ねながら消す */
  Engine.prototype.padChord = function (midis, t, hold, level) {
    var c = this.ctx, g = c.createGain(), atk = 2.4, rel = 3.6, end = t + hold + rel;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(level, t + atk);
    g.gain.setValueAtTime(level, t + Math.max(atk, hold));
    g.gain.linearRampToValueAtTime(0.0001, end);
    g.connect(this.padFilter);
    var last = null;
    for (var i = 0; i < midis.length; i++) {
      var f = mtof(midis[i]), w = c.createGain(); w.gain.value = (i === 0 ? 0.05 : 0.04) * Math.pow(Math.min(1, 330 / f), 0.5);
      var pn = c.createStereoPanner(); pn.pan.value = (i / Math.max(1, midis.length - 1) - 0.5) * 1.1;
      w.connect(pn); pn.connect(g);
      this.osc('triangle', f, t, end + 0.1, w, -7);
      last = this.osc('triangle', f, t, end + 0.1, w, 7);
      var s = c.createGain(); s.gain.value = 0.25; s.connect(w); this.osc('sine', f * 2, t, end + 0.1, s, 3);
    }
    var self = this; this.voices += 2;
    last.onended = function () { self.voices -= 2; try { g.disconnect(); } catch (e) {} };
  };

  /* --------------------------------------------------------------- 進行 */
  Engine.prototype.voicing = function (d) {
    /* 根音は低め、その上に 3・7・5（か 9）を、前の和音から動きが小さくなるように置く */
    var base = this.tonic, root = base + this.chordTone(d, 0);
    while (root < 50) root += 12; while (root > 61) root -= 12;
    var classes = [this.chordTone(d, 1), this.chordTone(d, 3), this.rnd() < 0.5 ? this.chordTone(d, 2) : this.chordTone(d, 4)];
    var prev = this.prevVoicing, out = [root], targets = prev ? prev.slice(1) : [root + 7, root + 12, root + 16];
    for (var i = 0; i < 3; i++) {
      var pc = ((base + classes[i]) % 12 + 12) % 12, best = 0, bd = 99;
      for (var m = 57; m <= 79; m++) if (m % 12 === pc && out.indexOf(m) === -1) { var dd = Math.abs(m - targets[i]); if (dd < bd) { bd = dd; best = m; } }
      out.push(best || root + 12);
    }
    this.prevVoicing = out;
    return out;
  };

  Engine.prototype.newSection = function () {
    var i;
    if (this.secIdx < 0) i = 2;   // 始まりは少し薄く
    else do { i = Math.floor(this.rnd() * SECTIONS.length); } while (i === this.secIdx);
    this.secIdx = i; this.sec = SECTIONS[i]; this.secBar = 0;
    var M = this.mood;
    this.prog = M.prog[Math.floor(this.rnd() * M.prog.length)];
    this.pattern = PATTERNS[Math.floor(this.rnd() * PATTERNS.length)];
    /* 旋律の種: 2 小節ぶんの数音。5 音の上を 1〜2 段ずつ動く */
    var n = 3 + Math.floor(this.rnd() * 3), s = 0, p = 5 + Math.floor(this.rnd() * 4), mo = [];
    for (var k = 0; k < n; k++) {
      mo.push({ s: s, p: p, len: 1 + this.rnd() });
      s += [2, 3, 4, 4, 6, 8][Math.floor(this.rnd() * 6)];
      p += [-2, -1, -1, 1, 1, 2][Math.floor(this.rnd() * 6)];
      p = Math.max(3, Math.min(12, p));
      if (s >= 30) break;
    }
    this.motif = mo;
  };

  Engine.prototype.scheduleBar = function (t) {
    var M = this.mood, r = this.rnd, i;
    if (this.pendingMood) {
      this.mood = M = this.pendingMood; this.pendingMood = null;
      this.setTempo(M.bpm); this.secBar = 0; this.prog = null;
      this.tone.frequency.setTargetAtTime(2600 + M.bright * 6500, t, 1.5);
      this.padFilter.frequency.setTargetAtTime(700 + M.bright * 1100, t, 1.5);
      this.revOut.gain.setTargetAtTime(0.35 + M.wet * 0.4, t, 1.5);
      this.setAir(M.air, t);
    }
    if (!this.prog || this.secBar >= 8) this.newSection();
    var sec = this.sec, step = this.step, e = Math.min(1, this.energy);
    var ci = Math.floor(this.secBar / M.len) % this.prog.length, d = this.prog[ci];
    var newChord = this.secBar % M.len === 0;
    if (newChord) {
      this.chord = d; this.chordUntil = t + this.barDur * M.len;
      this.padChord(this.voicing(d), t, this.barDur * M.len, 0.52 * M.pad);
      if (sec.bass > 0 && M.bass > 0) {
        var b = this.tonic + this.chordTone(d, 0); while (b < 47) b += 12; while (b > 58) b -= 12;
        this.note('bass', b, t, { vel: 0.75 * M.bass });
        if (r() < 0.4) this.note('bass', b + (r() < 0.5 ? 7 : 12), t + step * 10, { vel: 0.45 * M.bass, dur: 0.7 });
      }
    }
    /* 伴奏 */
    var kd = sec.keys * (0.45 + 0.55 * M.keys) * (0.85 + e * 0.3), pat = this.pattern, oc = 12 * M.oct;
    for (i = 0; i < pat.length; i++) {
      var n = pat[i];
      if (r() > kd * (i === 0 ? 1.3 : 1)) continue;
      this.note(M.comp, this.tonic + 12 + oc + this.chordTone(d, n[1]) + 12 * n[2], t + n[0] * step,
        { vel: n[3] * (0.75 + r() * 0.35), pan: (r() - 0.5) * 0.7, far: 0.15 });
    }
    /* 旋律: 2 小節うたって、2 小節休む */
    var ph = this.secBar % 4;
    if (ph < 2 && r() < sec.mel * (0.5 + M.mel) && this.motif) {
      var shift = this.secBar >= 4 ? (r() < 0.5 ? 1 : -1) : 0;
      for (i = 0; i < this.motif.length; i++) {
        var mo = this.motif[i], ms = mo.s - ph * 16;
        if (ms < 0 || ms >= 16) continue;
        this.note(M.lead, this.tonic + 12 + oc + this.pent(mo.p + shift), t + ms * step,
          { vel: 0.5 + r() * 0.25, pan: (r() - 0.5) * 0.9, far: 0.35, dur: mo.len });
      }
    }
    this.secBar++; this.bar++;
    this.energy *= 0.86;
  };

  /** until（秒）までの音符を予約する */
  Engine.prototype.advance = function (until) {
    if (!this.nextBar) this.nextBar = this.ctx.currentTime + 0.15;
    while (this.nextBar < until) { this.scheduleBar(this.nextBar); this.nextBar += this.barDur; }
  };

  /* 雨・風の、ごく薄い地の音 */
  Engine.prototype.setAir = function (kind, t) {
    var c = this.ctx;
    if (!this.airGain) {
      var len = c.sampleRate * 3, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = this.rnd() * 2 - 1;
      var src = c.createBufferSource(); src.buffer = buf; src.loop = true;
      var f = this.airFilter = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3000; f.Q.value = 0.6;
      var g = this.airGain = c.createGain(); g.gain.value = 0.0001;
      src.connect(f); f.connect(g); g.connect(this.bus);
      var rg = c.createGain(); rg.gain.value = 0.5; g.connect(rg); rg.connect(this.revIn);
      src.start(t || 0);
    }
    var lvl = kind === 'rain' ? 0.012 : kind === 'wind' ? 0.02 : 0.0001;
    this.airFilter.frequency.setTargetAtTime(kind === 'wind' ? 620 : 3600, t, 2);
    this.airFilter.Q.setTargetAtTime(kind === 'wind' ? 1.4 : 0.5, t, 2);
    this.airGain.gain.setTargetAtTime(lvl, t, 2.5);
  };

  Engine.prototype.setPiece = function (name, m) {
    m = m || {};
    var mood = MOODS[m.mood] ? m.mood : 'night';
    this.touchInst = m.touch || 'bell';
    this.pieceSeed = hash(name || 'pulse');
    if (mood !== this.moodName || !this.started) { this.moodName = mood; this.pendingMood = MOODS[mood]; }
    this.started = true;
  };

  /* 今の和音に近い 5 音を返す（主音からの半音） */
  Engine.prototype.pick = function (x, y) {
    var idx = Math.floor(Math.max(0, Math.min(0.999, x)) * 10);          // 横: 2 オクターブ
    var semi = this.pent(idx) + (y < 0.34 ? 12 : y > 0.75 ? -12 : 0);
    if (this.chord != null && this.rnd() < 0.55) {
      /* 半分は和音の音へ寄せる */
      var best = semi, bd = 99;
      for (var k = 0; k < 4; k++) for (var o = -12; o <= 24; o += 12) {
        var ct = this.chordTone(this.chord, k) % 12 + o, dd = Math.abs(ct - semi);
        if (dd < bd) { bd = dd; best = ct; }
      }
      if (bd <= 2) semi = best;
    }
    return this.tonic + 12 + 12 * this.mood.oct + semi;
  };
  Engine.prototype.grid = function (t) { var s = this.step, base = this.nextBar - this.barDur; return base + Math.ceil((t - base) / s - 0.35) * s; };

  Engine.prototype.touch = function (kind, x, y, speed) {
    var t = this.ctx.currentTime, pan = (x * 2 - 1) * 0.8;
    if (kind === 'down') {
      if (t - this.lastTouch < 0.05) return;
      this.lastTouch = t;
      this.note(this.touchInst, this.pick(x, y), t, { vel: 0.85, pan: pan });
      this.energy = Math.min(1.5, this.energy + 0.25);
    } else if (kind === 'drag') {
      var at = this.grid(t);
      if (at - this.lastDrag < this.step * 0.9) return;
      this.lastDrag = at;
      this.note(this.touchInst, this.pick(x, y), at, { vel: 0.38 + Math.min(0.3, (speed || 0) / 3000), pan: pan, far: 0.1 });
      this.energy = Math.min(1.5, this.energy + 0.06);
    }
  };
  Engine.prototype.ping = function (x, y, vel) {
    var t = this.ctx.currentTime, at = this.grid(t);
    if (at - this.lastPing < this.step * 1.9) return;
    this.lastPing = at;
    this.note(this.touchInst, this.pick(x, y), at, { vel: 0.22 + 0.35 * Math.min(1, vel), pan: (x * 2 - 1) * 0.9, far: 0.75 });
  };

  PULSE.MusicEngine = Engine;
  PULSE.MOODS = MOODS;

  /* ---------------------------------------------------- 画面から使う窓口 */
  var KEY = 'pulse_audio', choice = null, eng = null, ctx = null, timer = 0, listeners = [], pending = null, FULL = 1.25, VOL = FULL, level = 0.8;
  try { choice = localStorage.getItem(KEY); } catch (e) {}
  if (choice !== 'on' && choice !== 'off') choice = null;
  try { var lv = parseFloat(localStorage.getItem('pulse_vol')); if (lv >= 0 && lv <= 1) level = lv; } catch (e) {}
  /* 耳に自然な上がり方にする。0.8 で元の大きさ */
  function gainOf(v) { return FULL * Math.pow(v / 0.8, 2); }
  VOL = gainOf(level);
  var off = /[?&](shot|preview)=1/.test(location.search);

  function emit() { listeners.forEach(function (f) { try { f(choice); } catch (e) {} }); }
  function tick() { if (eng && ctx.state === 'running') eng.advance(ctx.currentTime + 0.6); }
  function boot() {
    if (eng || off) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { return; }
    eng = new Engine(ctx, { seed: (Date.now() & 0xffffff) + 7, tonic: Math.floor(Math.random() * 8) - 3 });
    eng.master.gain.value = 0.0001;
    eng.master.connect(ctx.destination);
    if (pending) eng.setPiece(pending[0], pending[1]);
    timer = setInterval(tick, 120);
  }
  function fade(v) { if (eng) eng.master.gain.setTargetAtTime(Math.max(0.0001, v), ctx.currentTime, 0.5); }

  var api = PULSE.music = {
    state: function () { return choice; },
    isOn: function () { return choice === 'on'; },
    onChange: function (f) { listeners.push(f); },
    enable: function () {
      choice = 'on'; try { localStorage.setItem(KEY, 'on'); } catch (e) {}
      boot();
      if (ctx) { if (ctx.state !== 'running') ctx.resume(); eng.nextBar = Math.max(eng.nextBar, ctx.currentTime + 0.1); tick(); fade(VOL); }
      emit();
    },
    disable: function () {
      choice = 'off'; try { localStorage.setItem(KEY, 'off'); } catch (e) {}
      fade(0.0001);
      if (ctx) setTimeout(function () { if (choice === 'off' && ctx.state === 'running') ctx.suspend(); }, 1600);
      emit();
    },
    volume: function (v) {
      if (v === undefined) return level;
      level = Math.max(0, Math.min(1, v)); VOL = gainOf(level);
      try { localStorage.setItem('pulse_vol', String(level)); } catch (e) {}
      if (eng && choice === 'on') eng.master.gain.setTargetAtTime(Math.max(0.0001, VOL), ctx.currentTime, 0.06);
    },
    toggle: function () { if (choice === 'on') api.disable(); else api.enable(); },
    setPiece: function (name, m) { pending = [name, m]; if (eng) eng.setPiece(name, m); },
    touch: function (kind, x, y, sp) { if (eng && choice === 'on' && ctx.state === 'running') eng.touch(kind, x, y, sp); },
    ping: function (x, y, v) { if (eng && choice === 'on' && ctx.state === 'running' && !document.hidden) eng.ping(x, y, v); }
  };

  /* 「鳴らす」を選んで再訪した人: 自動では鳴らせないので、最初の操作で起こす */
  if (choice === 'on' && !off) {
    var wake = function () {
      ['pointerdown', 'keydown', 'touchstart'].forEach(function (k) { document.removeEventListener(k, wake, true); });
      if (choice === 'on') api.enable();
    };
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (k) { document.addEventListener(k, wake, true); });
  }
  document.addEventListener('visibilitychange', function () {
    if (!eng || choice !== 'on') return;
    if (document.hidden) { fade(0.0001); setTimeout(function () { if (document.hidden && ctx.state === 'running') ctx.suspend(); }, 1500); }
    else { ctx.resume().then(function () { eng.nextBar = Math.max(eng.nextBar, ctx.currentTime + 0.1); tick(); fade(VOL); }); }
  });
})();
