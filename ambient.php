<?php
/**
 * 流す。作品を数分ごとに入れ替えながら、画面いっぱいに映し続けるページ。
 *
 * 作品ページを ?preview=1（ナビ・広告・音なし）で iframe に読み、2 枚を重ねてゆっくり溶かす。
 * 動かしているのは js/ambient.js。作品ではないので contents.json には載せない。
 *
 *   ambient.php             全部をまぜて流す
 *   ambient.php?g=flow      そのコレクションだけ
 *   ambient.php?fav=1       お気に入りだけ（お気に入りはブラウザに保存されているので JS で絞る）
 *   ambient.php?from=waves  その作品から始める
 */
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
recordPageView('ambient');
require_once __DIR__ . '/includes/contents-data.php';

$pageName = 'ambient';
$pageTitle = '流す - PULSE';
$pageDesc = '数式で動く絵を、数分ごとに入れ替えながら画面いっぱいに映します。流れている絵には、そのまま触れます。';
$pageCanonical = 'https://pulse.subara3.com/ambient.php';
$noAds = true;

$_g = isset($_GET['g']) ? preg_replace('/[^a-z]/', '', (string)$_GET['g']) : '';
$_pool = $works;
if ($_g !== '') {
    $_only = array_values(array_filter($works, fn($c) => $c['group'] === $_g));
    if ($_only) $_pool = $_only;
}
$_from = isset($_GET['from']) ? preg_replace('/[^a-z0-9_-]/', '', (string)$_GET['from']) : '';
$_row = fn($c) => ['p' => $c['page'], 't' => $c['title'], 'g' => $c['group'],
                   'c' => $PULSE_COLLECTIONS[$c['group']]['name'] ?? ''];

$extraStyle = '
html, body { height: 100%; overflow: hidden; background: var(--ink-1); }
.drift-stage { position: fixed; inset: 0; background: var(--ink-1); }
.drift-frame {
  position: absolute; inset: 0; width: 100%; height: 100%; border: 0;
  opacity: 0; transition: opacity 2.6s ease-in-out;
}
.drift-frame.is-on { opacity: 1; }

/* 操作は、マウスを動かすか画面を軽くたたいたときだけ出る */
.drift-bar {
  position: fixed; left: 50%; bottom: calc(1.4rem + env(safe-area-inset-bottom, 0px)); z-index: 20;
  display: flex; align-items: center; gap: .15rem;
  max-width: calc(100vw - 1.5rem); padding: .35rem .5rem .35rem 1.1rem;
  background: rgba(13, 34, 56, .84); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
  border: 1px solid var(--line-mid); border-radius: 999px;
  transform: translate(-50%, 0);
  transition: opacity .6s var(--ease), visibility .6s;
}
body.is-idle .drift-bar { opacity: 0; visibility: hidden; }
body.is-idle { cursor: none; }
.drift-now {
  min-width: 0; margin-right: .6rem; line-height: 1.3; text-decoration: none; color: var(--text);
}
.drift-now b {
  display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-family: var(--font-display); font-size: .88rem; letter-spacing: .08em;
}
.drift-now span { display: block; font-size: .66rem; color: var(--text-3); white-space: nowrap; }
.drift-now:hover b { color: var(--teal); }
.drift-bar button, .drift-bar .drift-exit {
  flex: none; min-width: 40px; height: 40px; padding: 0; display: grid; place-items: center;
  border: 0; border-radius: 999px; background: transparent; color: var(--text-2);
  font: 500 .76rem var(--font-body); text-decoration: none; cursor: pointer;
  transition: background var(--dur) var(--ease), color var(--dur) var(--ease);
}
.drift-bar button:hover, .drift-bar .drift-exit:hover { background: var(--teal-soft); color: var(--teal); }
.drift-bar .drift-min { padding: 0 .7rem; white-space: nowrap; }
.drift-bar [hidden] { display: none; }

/* はじめの一押し。押さなくても後ろで流れ始めていて、しばらくすると消える */
.drift-start {
  position: fixed; inset: 0; z-index: 10; display: grid; place-items: center; pointer-events: none;
  transition: opacity .9s var(--ease), visibility .9s;
}
.drift-start.is-off { opacity: 0; visibility: hidden; }
.drift-start .btn { pointer-events: auto; padding: .95rem 1.7rem; font-size: .95rem; }

/* 音の案内は操作の列の上に出し、眺め始めたら引っ込める（あとは列の中の音ボタンで選べる） */
.pa-prompt.pa-prompt { bottom: calc(5.4rem + env(safe-area-inset-bottom, 0px)); transition: opacity .9s var(--ease), visibility .9s; }
body.is-settled .pa-prompt { animation: none; opacity: 0; visibility: hidden; }

.drift-empty {
  position: fixed; inset: 0; z-index: 15; display: grid; place-content: center; gap: 1.4rem;
  justify-items: center; padding: 2rem; text-align: center; line-height: 2; color: var(--text-2);
}
.drift-empty[hidden] { display: none; }

@media (max-width: 560px) {
  .drift-bar { padding-left: .9rem; gap: 0; }
  .drift-bar button, .drift-bar .drift-exit { min-width: 36px; }
  .drift-bar .drift-min { padding: 0 .4rem; }
  .drift-now { max-width: 24vw; margin-right: .2rem; }
  .drift-now span { display: none; }
}
';

require_once __DIR__ . '/includes/header.php';
?>
<main class="drift-stage" id="driftStage" aria-label="流れている作品"></main>

<div class="drift-start is-off" id="driftStart">
  <button type="button" class="btn btn--primary" id="driftGo"><i class="fa-solid fa-expand" aria-hidden="true"></i> 全画面で流す</button>
</div>

<div class="drift-empty" id="driftEmpty" hidden>
  <p>お気に入りがまだありません。<br>作品の星を押すと、ここで流せるようになります。</p>
  <a class="btn btn--primary" href="ambient.php">全部を流す</a>
</div>

<div class="drift-bar" id="driftBar" role="toolbar" aria-label="流す操作">
  <a class="drift-now" id="driftNow" href="index.php" title="この作品のページをひらく"><b id="driftTitle">PULSE</b><span id="driftCol"></span></a>
  <button type="button" id="driftPrev" title="前の作品" aria-label="前の作品"><i class="fa-solid fa-chevron-left" aria-hidden="true"></i></button>
  <button type="button" id="driftPause" title="この作品で止める" aria-label="この作品で止める" aria-pressed="false"><i class="fa-solid fa-pause" aria-hidden="true"></i></button>
  <button type="button" id="driftNext" title="次の作品" aria-label="次の作品"><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>
  <button type="button" class="drift-min" id="driftMin" title="入れ替わるまでの時間"></button>
  <button type="button" id="driftFull" title="全画面" aria-label="全画面"><i class="fa-solid fa-expand" aria-hidden="true"></i></button>
  <a class="drift-exit" id="driftExit" href="index.php" title="流すのをやめる" aria-label="流すのをやめる"><i class="fa-solid fa-xmark" aria-hidden="true"></i></a>
</div>

<script>
window.PULSE_DRIFT = <?php echo json_encode([
    'works' => array_map($_row, $_pool),
    'from'  => $_from,
    'fav'   => ($_GET['fav'] ?? '') === '1',
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG); ?>;
</script>
<script src="js/ambient.js?v=20261222" defer></script>
<noscript><p style="position:fixed;inset:0;display:grid;place-items:center">このページを見るには JavaScript が必要です。</p></noscript>
</body>
</html>
