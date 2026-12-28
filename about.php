<?php
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
require_once __DIR__ . '/includes/works.php';
recordPageView('about');

$works = pulseWorks();
$n = count($works);
$count = [];
foreach ($works as $w) $count[$w['group']] = ($count[$w['group']] ?? 0) + 1;

$pageTitle = 'PULSE について | PULSE';
$pageDesc = 'PULSE は、数式と規則で動く絵を' . $n . '本集めたサイトです。どの作品にも共通することと、作品の分け方を説明しています。';
$pageCanonical = 'https://pulse.subara3.com/about.php';
$bodyClass = 'is-doc';
require __DIR__ . '/includes/head.php';
?>
<header class="top">
  <a class="logo" href="./" aria-label="PULSE トップ"><span class="logo-dot"></span>PULSE</a>
  <nav class="top-nav" aria-label="メニュー">
    <a href="contents.php">一覧</a>
    <a href="random.php">ランダムに1本</a>
  </nav>
</header>

<main class="doc">
  <h1>PULSE について</h1>
  <p class="lede">
    PULSE は、水面の波や鳥の群れ、結晶の成長、マンデルブロ集合などを、数式と規則で動かして描いた作品集です。
    どの作品も開くとすぐに動き出し、クリックやドラッグで動きが変わります。いまは <?= $n ?> 本あります。
  </p>

  <h2>どの作品にも共通すること</h2>
  <dl>
    <dt>開くとすぐに動き出す</dt>
    <dd>読み込みが終わるとすぐに描き始め、何もしなくても動き続けます。</dd>
    <dt>触ると変わる</dt>
    <dd>クリックやドラッグをすると、その場所に波が立ったり、粒が集まったりします。スマートフォンでは指でなぞります。点数や正解はありません。</dd>
    <dt>文字とボタンは消える</dt>
    <dd>題名とボタンは、しばらく触らないと消えて、作品だけが残ります。マウスを動かすか画面を押すと戻ります。</dd>
    <dt>曲が流れ続ける</dt>
    <dd>音を鳴らす設定にすると静かな曲が流れ、触ったときの音がその曲に重なります。作品を移っても曲は途切れません。最初は鳴らない状態で、右上の音のボタンか M キーで切り替えられます。</dd>
    <dt>少しずつ増えて変わる</dt>
    <dd>毎日 1 本ずつ足しながら、前からある作品にも手を入れています。見劣りするものは外すこともあります。</dd>
  </dl>

  <h2>作りかた</h2>
  <dl>
    <dt>見た目</dt>
    <dd>暗い地に、作品ごとに決めた数色で描いています。明るいところは、まわりに光がにじみます。</dd>
    <dt>技術</dt>
    <dd>WebGL2 と JavaScript で描いています。外部のライブラリは使っていません。</dd>
    <dt>音</dt>
    <dd>音はすべてブラウザの中で合成しています。音声ファイルは使っていません。曲の雰囲気と、触ったときの音色は作品ごとに決まっています。</dd>
    <dt>キー操作</dt>
    <dd>← → で前後の作品、R でランダムに 1 本、F でお気に入り、M で音の切り替えです。</dd>
  </dl>

  <h2>分け方の一覧</h2>
  <p>学問の分野ではなく、画面で何が起きるかで 12 のコレクションに分けています。</p>
  <dl style="margin-top:1.4rem">
<?php foreach ($PULSE_COLLECTIONS as $key => $col): if (empty($count[$key])) continue; ?>
    <dt><a href="contents.php?g=<?= $key ?>" style="color:inherit;text-underline-offset:3px"><?= htmlspecialchars($col['name']) ?></a></dt>
    <dd><?= htmlspecialchars($col['promise']) ?>（<?= $count[$key] ?> 本）</dd>
<?php endforeach; ?>
  </dl>

  <h2>このサイトについて</h2>
  <dl>
    <dt>運営</dt><dd><a href="https://subara3.com/">栖王ヴァルハラ３丁目</a></dd>
    <dt>開始</dt><dd>2026年1月29日</dd>
    <dt>いま</dt><dd><?= $n ?> 本 ／ 12 のコレクション</dd>
  </dl>

  <h2 id="feedback">見たいもの・気になったこと</h2>
  <form class="fb" id="fb">
    <textarea id="fbMsg" required rows="4" maxlength="1000" aria-label="見たいもの・気になったこと"></textarea>
    <button type="submit" id="fbSend">送る</button>
    <p id="fbNote" role="status"></p>
  </form>
</main>
<script>
(function () {
  var f = document.getElementById('fb'), msg = document.getElementById('fbMsg'), btn = document.getElementById('fbSend'), note = document.getElementById('fbNote');
  f.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!msg.value.trim()) return;
    btn.disabled = true;
    fetch('api/feedback.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: msg.value.trim(), page: 'about' }) })
      .then(function (r) { if (!r.ok) throw 0; msg.value = ''; note.textContent = '受け取りました。ありがとうございます。'; })
      .catch(function () { note.textContent = '送れませんでした。時間をおいてもう一度お試しください。'; })
      .then(function () { btn.disabled = false; });
  });
})();
</script>
</body>
</html>
