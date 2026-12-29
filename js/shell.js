/**
 * PULSE の画面の枠。作品（js/stage.js）のまわりの、題名・移動・設定・一覧・音をまとめる。
 * 作品を移るときはページを読み込み直さない。中身だけ入れ替えるので、曲が途切れない。
 */
(function () {
  'use strict';
  var PULSE = window.PULSE, canvas = document.getElementById('stage');
  var stage = new PULSE.Stage(canvas);
  window.__stage = stage;                       // scripts/shoot.js が見る
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* 設定の値を URL から読む（#k=rain.550,look.1。スライダーは千分率、選択肢は番号） */
  function decodeState(hash, d) {
    var m = /[#&]k=([a-z0-9_.,-]+)/i.exec(hash || ''), pre = {};
    if (!m) return null;
    m[1].split(',').forEach(function (kv) {
      var i = kv.lastIndexOf('.'), k = kv.slice(0, i), n = +kv.slice(i + 1);
      var c = ((d && d.ctl) || []).filter(function (x) { return x.k === k; })[0];
      if (!c || c.act || isNaN(n)) return;
      pre[k] = c.opts ? Math.max(0, Math.min(c.opts.length - 1, Math.round(n))) : Math.max(0, Math.min(1, n / 1000));
    });
    return pre;
  }

  /* 撮影用（?shot=1）: 枠なしで作品だけを映す */
  if (PULSE.shot) {
    PULSE.loadPiece(PULSE.cur, function (d) {
      if (!d) { console.error('作品が読めない: ' + PULSE.cur); return; }
      stage.preset = decodeState(location.hash, d);
      stage.mount(PULSE.cur, d);
    });
    return;
  }

  var body = document.body, music = PULSE.music;
  var en = !/^ja\b/i.test(navigator.language || 'ja');
  var cur = PULSE.cur, mode = PULSE.mode, def = null, busy = false;

  /* ------------------------------------------------------------ 作品の並び */
  var order = [], info = {}, groupOf = {};
  $$('.room').forEach(function (room) {
    var g = room.getAttribute('data-g'), list = [];
    $$('.tile', room).forEach(function (t) {
      var a = $('a', t), n = t.getAttribute('data-n');
      info[n] = { g: g, title: a.getAttribute('data-t'), ja: a.getAttribute('data-j'), tile: t, added: t.getAttribute('data-a') || '' };
      list.push(n);
    });
    /* 一覧では「大きく見せる 1 本」が先頭に来ている。前後の移動は追加日の順にそろえる */
    list.sort(function (a, b) { return info[a].added < info[b].added ? -1 : info[a].added > info[b].added ? 1 : a < b ? -1 : 1; });
    groupOf[g] = list;
    order = order.concat(list);
  });

  /* ------------------------------------------------------------ 小物 */
  var toastEl = $('#toast'), toastT = 0;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.classList.add('is-on');
    clearTimeout(toastT); toastT = setTimeout(function () { toastEl.classList.remove('is-on'); }, 2200);
  }
  function store(k, v) {
    try {
      if (v === undefined) { var r = JSON.parse(localStorage.getItem(k)); return r == null ? null : r; }
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) { return null; }
  }
  function hexRgb(h) { h = h.replace('#', ''); if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; var n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  /* 作品の色から、枠の強調色を 1 つ選ぶ（いちばん鮮やかで、暗すぎない色） */
  function accent(pal) {
    var best = '#8fd6ff', bs = -1;
    (pal || []).forEach(function (h) {
      var c = hexRgb(h), mx = Math.max(c[0], c[1], c[2]), mn = Math.min(c[0], c[1], c[2]);
      if (mx < 150) return;
      var s = (mx - mn) / mx * (0.5 + mx / 510);
      if (s > bs) { bs = s; best = h; }
    });
    return best;
  }

  /* ------------------------------------------------------------ 題名の札 */
  var plate = $('#plate'), plWhere = $('#plWhere'), plN = $('#plN'), plTitle = $('#plTitle'), plJa = $('#plJa'), plDesc = $('#plDesc');
  plJa.addEventListener('click', function () {
    var open = !plate.classList.contains('is-open');
    plate.classList.toggle('is-open', open); plJa.setAttribute('aria-expanded', open);
  });
  function fillPlate(name, text) {
    var it = info[name], list = groupOf[it.g];
    plWhere.textContent = PULSE.groups[it.g] || '';
    plN.textContent = (list.indexOf(name) + 1) + ' / ' + list.length;
    plTitle.textContent = it.title;
    $('span', plJa).textContent = it.ja;
    if (text != null) plDesc.textContent = text;
    document.title = (it.ja ? it.ja + '｜' : '') + it.title + ' - PULSE';
    canvas.setAttribute('aria-label', it.ja || it.title);
  }

  /* ------------------------------------------------------------ 設定パネル */
  var panel = $('#panel'), panelBtn = $('[data-act="panel"]');
  function buildPanel() {
    var ctl = (def && def.ctl) || [];
    panel.textContent = '';
    panelBtn.hidden = !ctl.length;
    if (!ctl.length) { openPanel(false); return; }
    var acts = null;
    ctl.forEach(function (c) {
      if (c.act) {
        if (!acts) { acts = document.createElement('div'); acts.className = 'acts'; }
        var b = document.createElement('button'); b.type = 'button'; b.className = 'act'; b.textContent = c.label || c.k.toUpperCase();
        b.addEventListener('click', function () { stage.setCtl(c.k, (stage.S.k[c.k] || 0) + 1); });
        acts.appendChild(b); return;
      }
      var row = document.createElement('label'); row.className = 'ctl';
      var sp = document.createElement('span'); sp.textContent = c.label || c.k.toUpperCase(); row.appendChild(sp);
      if (c.opts) {
        var seg = document.createElement('div'); seg.className = 'seg';
        c.opts.forEach(function (o, i) {
          var sb = document.createElement('button'); sb.type = 'button'; sb.textContent = o;
          if (i === (stage.S.k[c.k] || 0)) sb.className = 'is-on';
          sb.addEventListener('click', function () {
            $$('button', seg).forEach(function (x) { x.classList.remove('is-on'); }); sb.classList.add('is-on');
            stage.setCtl(c.k, i);
          });
          seg.appendChild(sb);
        });
        row = document.createElement('div'); row.className = 'ctl'; row.appendChild(sp); row.appendChild(seg);
      } else {
        var r = document.createElement('input'); r.type = 'range'; r.min = 0; r.max = 1; r.step = 0.005; r.value = stage.S.k[c.k];
        r.setAttribute('aria-label', c.label || c.k);
        r.addEventListener('input', function () { stage.setCtl(c.k, +r.value); });
        row.appendChild(r);
      }
      panel.appendChild(row);
    });
    if (acts) panel.appendChild(acts);
  }
  function openPanel(on) { panel.hidden = !on; panelBtn.setAttribute('aria-expanded', on); }

  /* 設定の値を URL に残す（#k=rain.55,look.1） */
  function encodeState() {
    var ctl = (def && def.ctl) || [], out = [];
    ctl.forEach(function (c) {
      if (c.act) return;
      var v = stage.S.k[c.k], d = c.opts ? (c.v || 0) : (c.v == null ? 0.5 : c.v);
      if (Math.abs(v - d) < 0.004) return;
      out.push(c.k + '.' + (c.opts ? v : Math.round(v * 1000)));
    });
    return out.length ? '#k=' + out.join(',') : '';
  }

  /* ------------------------------------------------------------ 作品を映す */
  function show(name, d, hash) {
    def = d; cur = name;
    stage.preset = decodeState(hash, d);
    if (!stage.mount(name, d)) { body.classList.add('no-gl'); plate.classList.add('is-open'); return; }
    document.documentElement.style.setProperty('--ac', accent(d.pal));
    if (music) music.setPiece(name, d.music || {});
    buildPanel();
    syncFav();
    $$('.tile.is-cur').forEach(function (t) { t.classList.remove('is-cur'); });
    if (info[name]) info[name].tile.classList.add('is-cur');
    markSeen(name);
    ghostStop(); if (!touched) ghostLater(2600);
  }

  /** 別の作品へ移る */
  function go(name, opt) {
    opt = opt || {};
    if (!info[name] || busy) return;
    if (name === cur && !opt.force) { toTop(); return; }
    busy = true;
    openPanel(false);
    plate.classList.add('is-swap');
    stage.fadeTo = 0;
    var d = null, text = null, waited = false, done = false;
    function ready() {
      if (done || !waited || d === null || text === null) return;
      done = true; busy = false;
      if (!d) { stage.fadeTo = 1; plate.classList.remove('is-swap'); toast('読み込めませんでした'); return; }
      fillPlate(name, text);
      if (opt.push !== false) history.pushState({ p: name }, '', name + '.php');
      show(name, d, '');
      plate.classList.remove('is-swap');
      if (mode === 'top') { mode = 'piece'; var tg = $('.tagline'); if (tg) tg.hidden = true; }
      if (window.gtag) window.gtag('event', 'page_view', { page_location: location.href, page_title: document.title });
      if (navigator.sendBeacon) navigator.sendBeacon('api/hit.php?p=' + name);
    }
    setTimeout(function () { waited = true; ready(); }, 260);
    PULSE.loadPiece(name, function (x) { d = x || false; ready(); });
    fetch('pieces/' + name + '.json?v=' + PULSE.ver).then(function (r) { return r.json(); })
      .then(function (j) { text = (en && j.desc_en) || j.desc || ''; ready(); }, function () { text = ''; ready(); });
    if (!opt.stay) toTop();
  }
  function step(n) { var i = order.indexOf(cur); go(order[(i + n + order.length) % order.length]); }
  function shuffle() { var n; do { n = order[Math.floor(Math.random() * order.length)]; } while (n === cur && order.length > 1); go(n); }
  function toTop() { if (window.scrollY > 4) window.scrollTo({ top: 0, behavior: 'smooth' }); }

  window.addEventListener('popstate', function (e) {
    var m = /([a-z0-9_-]+)\.php$/.exec(location.pathname), n = (e.state && e.state.p) || (m && info[m[1]] ? m[1] : PULSE.cur);
    if (n !== cur) go(n, { push: false, stay: true });
  });

  /* ------------------------------------------------------------ 見た作品 */
  var seen = store('pulse_seen'); if (!Array.isArray(seen)) seen = [];
  seen.forEach(function (n) { if (info[n]) info[n].tile.classList.add('is-seen'); });
  function markSeen(name) {
    if (!info[name] || seen.indexOf(name) >= 0) return;
    seen.push(name); store('pulse_seen', seen);
    info[name].tile.classList.add('is-seen');
  }

  /* ------------------------------------------------------------ 見えない指
     まだ一度も触っていない人には、作品をひとりでになぞって見せる。触ったら二度と出さない */
  var touched = store('pulse_touched') === 1, ghostEl = $('#ghost'), ghostT = 0, ghostRaf = 0, ghostN = 0;
  function ghostAt(x, y) { ghostEl.style.transform = 'translate(' + x + 'px,' + y + 'px)'; }
  function ghostStop() {
    clearTimeout(ghostT); cancelAnimationFrame(ghostRaf); ghostRaf = 0;
    ghostEl.classList.remove('is-on'); stage.ghost('up');
  }
  function ghostLater(ms) { clearTimeout(ghostT); ghostT = setTimeout(ghostPlay, ms); }
  function ghostPlay() {
    if (touched || flowOn) return;
    if (document.hidden || body.classList.contains('is-browsing') || !stage.running || busy) { ghostLater(2000); return; }
    var W = window.innerWidth, H = window.innerHeight, dir = ghostN++ % 2 ? -1 : 1, t0 = performance.now(), LEN = 3000, pressed = false;
    function pos(u) {
      var e = u * u * (3 - 2 * u);
      return [W * (0.5 + dir * (e - 0.5) * (W > H ? 0.36 : 0.56)), H * (0.44 + 0.11 * Math.sin(e * 6.28))];
    }
    var q = pos(0); ghostAt(q[0], q[1]); ghostEl.classList.add('is-on');
    (function run(now) {
      var t = Math.max(0, now - t0 - 450);          // 輪が見えてから押す
      if (t > 0 && !pressed) { pressed = true; stage.ghost('down', q[0], q[1]); }
      var u = Math.min(1, Math.max(0, (t - 350) / LEN));
      q = pos(u); ghostAt(q[0], q[1]);
      if (pressed && u > 0) stage.ghost('move', q[0], q[1]);
      if (u >= 1) { ghostStop(); ghostLater(6500); return; }
      ghostRaf = requestAnimationFrame(run);
    })(t0);
  }
  canvas.addEventListener('pointerdown', function () {
    if (touched) return;
    touched = true; store('pulse_touched', 1); ghostStop();
  }, true);

  /* ------------------------------------------------------------ お気に入り */
  function favs() { var f = store('pulse_fav'); return Array.isArray(f) ? f : []; }
  var favBtn = $('[data-act="fav"]');
  function syncFav() {
    var f = favs();
    favBtn.setAttribute('aria-pressed', f.indexOf(cur) >= 0);
    $$('.tile-fav').forEach(function (b) { b.setAttribute('aria-pressed', f.indexOf(b.getAttribute('data-fav')) >= 0); });
  }
  function toggleFav(name) {
    var f = favs(), i = f.indexOf(name);
    if (i >= 0) f.splice(i, 1); else f.push(name);
    store('pulse_fav', f); syncFav();
    if (filterG === 'fav') applyFilter();
    return i < 0;
  }

  /* ------------------------------------------------------------ 流す（作品を順に映しつづける） */
  var flowOn = false, flowT = 0, flowBtn = $('[data-act="flow"]'), wake = null, FLOW_SEC = 45;
  function flow(on) {
    flowOn = on; clearTimeout(flowT);
    flowBtn.setAttribute('aria-pressed', on);
    body.classList.toggle('is-flow', on);
    if (on) {
      toTop(); openPanel(false); ghostStop();
      if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (w) { wake = w; }, function () {});
      flowT = setTimeout(flowNext, FLOW_SEC * 1000);
    } else if (wake) { wake.release(); wake = null; }
  }
  function flowNext() {
    if (!flowOn) return;
    if (!document.hidden) shuffle();
    flowT = setTimeout(flowNext, FLOW_SEC * 1000);
  }

  /* ------------------------------------------------------------ 音 */
  var soundBtn = $('[data-act="sound"]'), ask = $('#soundAsk');
  var snd = $('#snd'), vol = $('#vol'), volT = 0;
  function syncSound() { var on = !!(music && music.isOn()); soundBtn.setAttribute('aria-pressed', on); snd.classList.toggle('is-on', on); }
  /* 鳴らした直後は、触れる端末でも音量が見えるように少しのあいだ出しておく */
  function showVol() { snd.classList.add('is-open'); clearTimeout(volT); volT = setTimeout(function () { snd.classList.remove('is-open'); }, 4000); }
  if (music) {
    music.onChange(syncSound); syncSound();
    vol.value = music.volume();
    vol.addEventListener('input', function () { music.volume(+vol.value); showVol(); });
    /* 音のことは、一度触ってから聞く */
    if (music.state() === null) {
      var askOnce = function () {
        ['pointerup', 'pointercancel'].forEach(function (k) { canvas.removeEventListener(k, askOnce); });
        setTimeout(function () { if (music.state() === null) { ask.hidden = false; awake(); } }, 900);
      };
      ['pointerup', 'pointercancel'].forEach(function (k) { canvas.addEventListener(k, askOnce); });
    }
    ask.addEventListener('click', function (e) {
      var v = e.target.getAttribute && e.target.getAttribute('data-sound');
      if (!v) return;
      if (v === 'on') { music.enable(); showVol(); } else music.disable();
      ask.hidden = true;
    });
    stage.onPointer = function (kind, p) {
      if (kind === 'up') return;
      music.touch(kind, p.x / stage.W, p.y / stage.H, Math.sqrt(p.vx * p.vx + p.vy * p.vy));
    };
  } else { soundBtn.hidden = true; }

  /* ------------------------------------------------------------ 操作 */
  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-act],[data-fav],.tile a') : null;
    if (!t) { if (!panel.hidden && !panel.contains(e.target)) openPanel(false); return; }
    if (t.hasAttribute('data-fav')) { toggleFav(t.getAttribute('data-fav')); return; }
    if (t.matches('.tile a')) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      e.preventDefault(); go(t.parentNode.getAttribute('data-n')); return;
    }
    switch (t.getAttribute('data-act')) {
      case 'prev': step(-1); break;
      case 'next': step(1); break;
      case 'shuffle': shuffle(); break;
      case 'fav': toast(toggleFav(cur) ? 'お気に入りに入れました' : 'お気に入りから外しました'); break;
      case 'share': share(); break;
      case 'full': if (document.fullscreenElement) document.exitFullscreen(); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen(); break;
      case 'panel': openPanel(panel.hidden); break;
      case 'flow': flow(!flowOn); break;
      case 'sound': if (music) { music.toggle(); ask.hidden = true; if (music.isOn()) showVol(); } break;
      case 'browse': e.preventDefault(); $('#browse').scrollIntoView({ behavior: 'smooth' }); break;
      case 'top': toTop(); break;
    }
  });
  function share() {
    var url = location.origin + location.pathname.replace(/[^/]*$/, '') + cur + '.php' + encodeState();
    var ok = function () { toast('リンクをコピーしました'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(ok, function () { toast(url); });
    else toast(url);
  }
  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === 'Escape') { if (flowOn) flow(false); openPanel(false); return; }
    if (body.classList.contains('is-browsing')) return;
    if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'r') shuffle();
    else if (e.key === 'm' && music) { music.toggle(); ask.hidden = true; }
    else if (e.key === 'f') toggleFav(cur);
  });

  /* しばらく触らなければ、文字と操作を消す。なぞっている間も消す。まだ一度も触っていない人には、消さずに見せておく */
  var idleT = 0, dragT = 0, canHover = !!(window.matchMedia && matchMedia('(hover: hover)').matches);
  function awake() {
    body.classList.remove('is-idle');
    clearTimeout(idleT);
    idleT = setTimeout(function () {
      if ((!touched && !flowOn) || snd.classList.contains('is-open') || (!flowOn && canHover && $('.top:hover, .plate:hover, .rail:hover')) || !panel.hidden || !ask.hidden || document.activeElement && document.activeElement !== body && document.activeElement.matches('input')) { awake(); return; }
      body.classList.add('is-idle');
    }, flowOn ? 3500 : 8000);
  }
  ['pointermove', 'pointerdown', 'keydown', 'focusin'].forEach(function (k) {
    document.addEventListener(k, function (e) {
      if (k === 'pointermove' && e.pointerType !== 'mouse') return;
      if (dragT === -1 && k === 'pointermove') return;      // なぞっている最中は出さない
      awake();
    }, { passive: true });
  });
  canvas.addEventListener('pointerdown', function () { clearTimeout(dragT); dragT = setTimeout(function () { dragT = -1; body.classList.add('is-idle'); }, 500); });
  ['pointerup', 'pointercancel'].forEach(function (k) { canvas.addEventListener(k, function () { clearTimeout(dragT); dragT = 0; awake(); }); });
  awake();

  /* ------------------------------------------------------------ 一覧 */
  var browsing = false;
  function onScroll() {
    var y = window.scrollY, h = window.innerHeight, b = y > h * 0.3;
    if (b !== browsing) { browsing = b; body.classList.toggle('is-browsing', b); if (b && flowOn) flow(false); }
    /* 一覧が画面を覆ったら、作品を止めて電池を使わない */
    if (y >= h - 2) { if (stage.running) stage.stop(); } else if (!stage.running && !document.hidden) stage.start();
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', function () { if (document.hidden) stage.stop(); else onScroll(); });

  var q = $('#q'), filterG = '', none = $('#none');
  function applyFilter() {
    var words = (q.value || '').toLowerCase().split(/\s+/).filter(Boolean), any = false;
    var f = filterG === 'fav' ? favs() : null;
    function inG(t) {
      if (!filterG) return true;
      if (f) return f.indexOf(t.getAttribute('data-n')) >= 0;
      if (filterG === 'new') return t.hasAttribute('data-new');
      if (filterG === 'unseen') return !t.classList.contains('is-seen');
      return t.getAttribute('data-g') === filterG;
    }
    $$('.room').forEach(function (room) {
      var shown = 0;
      $$('.tile', room).forEach(function (t) {
        var ok = inG(t);
        if (ok && words.length) { var k = t.getAttribute('data-k'); ok = words.every(function (w) { return k.indexOf(w) >= 0; }); }
        t.hidden = !ok; if (ok) shown++;
      });
      room.hidden = !shown; if (shown) any = true;
    });
    none.hidden = any;
  }
  q.addEventListener('input', applyFilter);
  $('#chips').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    $$('#chips button').forEach(function (x) { x.classList.remove('is-on'); }); b.classList.add('is-on');
    filterG = b.getAttribute('data-g'); applyFilter();
  });

  /* ------------------------------------------------------------ 始める */
  history.replaceState({ p: cur }, '', location.href);
  PULSE.loadPiece(cur, function (d) {
    if (!d) { toast('読み込めませんでした'); return; }
    show(cur, d, location.hash);
  });
  if (mode === 'list') { window.scrollTo(0, $('#browse').offsetTop); }
  if (/[?&]flow=1/.test(location.search)) flow(true);
  var gm = /[?&]g=([a-z]+)/.exec(location.search);
  if (gm) { var chip = $('#chips [data-g="' + gm[1] + '"]'); if (chip) chip.click(); }
  onScroll();
})();
