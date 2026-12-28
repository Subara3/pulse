<?php /* 画面下の広告。広告が実際に入ったときだけ出す。空のまま帯だけが画面をふさぐことはしない。「流す」の間は隠す（css の body.is-flow） */ ?>
<div id="stickyAd" aria-label="広告">
  <button id="stickyAdClose" type="button" aria-label="広告を閉じる">AD <?= pulseIcon('x') ?></button>
  <div id="stickyAdBox">
    <ins class="adsbygoogle" style="display:block;height:90px" data-ad-client="ca-pub-7086371722392050" data-ad-slot="4953305789" data-ad-format="horizontal" data-full-width-responsive="false"></ins>
  </div>
</div>
<script>
(function () {
  var wrap = document.getElementById('stickyAd'), box = document.getElementById('stickyAdBox'), ins = box.querySelector('ins'), H = 90, keep = 0;
  try { if (sessionStorage.getItem('pulse_ad_closed')) { wrap.remove(); return; } } catch (e) {}
  try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
  function show() {
    if (wrap.classList.contains('is-shown')) return;
    wrap.classList.add('is-shown');
    document.documentElement.style.setProperty('--ad-h', H + 'px');
    keep = setInterval(function () { box.querySelectorAll('iframe').forEach(function (f) { f.style.maxHeight = H + 'px'; }); }, 500);
  }
  function hide() { wrap.classList.remove('is-shown'); document.documentElement.style.removeProperty('--ad-h'); clearInterval(keep); }
  /* AdSense は結果を data-ad-status（filled / unfilled）で返す */
  function check() { var st = ins.getAttribute('data-ad-status'); if (st === 'filled') show(); else if (st === 'unfilled') hide(); }
  if (window.MutationObserver) new MutationObserver(check).observe(ins, { attributes: true, attributeFilter: ['data-ad-status'] });
  check();
  var tries = 0, poll = setInterval(function () {
    var f = box.querySelector('iframe'); tries++;
    if (f && f.getBoundingClientRect().height > 20 && ins.getAttribute('data-ad-status') !== 'unfilled') { show(); clearInterval(poll); }
    else if (tries > 20 || ins.getAttribute('data-ad-status')) clearInterval(poll);
  }, 1000);
  document.getElementById('stickyAdClose').addEventListener('click', function () {
    hide(); try { sessionStorage.setItem('pulse_ad_closed', '1'); } catch (e) {}
    setTimeout(function () { wrap.remove(); }, 400);
  });
})();
</script>
