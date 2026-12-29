<?php
/**
 * 作品を映す画面。トップ（index.php）・作品（piece.php）・一覧（contents.php）が同じこれを使う。
 * 必要: $cur（映す作品。pulseWorks() の 1 件）, $mode（'top' | 'piece' | 'list'）
 * 作品を移っても読み込み直さない（js/shell.js が中身だけ入れ替える）。曲が途切れないのはそのため。
 */
$works = pulseWorks();
$today = date('Y-m-d');
$esc = fn($s) => htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8');
$byGroup = [];
foreach ($works as $w) $byGroup[$w['group']][] = $w;
$idx = array_search($cur['page'], array_column($byGroup[$cur['group']], 'page'), true);

function pulseIcon(string $n): string
{
    static $d = [
        'prev' => '<path d="M15 5l-7 7 7 7"/>',
        'next' => '<path d="M9 5l7 7-7 7"/>',
        'shuffle' => '<path d="M3 7h3.5c2 0 3.2 1 4.3 2.8l2.4 4.4c1.1 1.8 2.3 2.8 4.3 2.8H21M3 17h3.5c1.3 0 2.3-.5 3.1-1.4M21 7h-3.5c-1.3 0-2.3.5-3.1 1.4M18 4l3 3-3 3M18 14l3 3-3 3"/>',
        'star' => '<path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
        'link' => '<path d="M10 14a4 4 0 0 0 5.7 0l3.5-3.5a4 4 0 0 0-5.7-5.7L12.3 6M14 10a4 4 0 0 0-5.7 0l-3.5 3.5a4 4 0 0 0 5.7 5.7L11.7 18"/>',
        'sliders' => '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
        'sound' => '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path class="on" d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/><path class="off" d="M16 9.5l5 5M21 9.5l-5 5"/>',
        'play' => '<path d="M7 4.5v15l12-7.5z"/>',
        'check' => '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
        'x' => '<path d="M6 6l12 12M18 6L6 18"/>',
        'up' => '<path d="M5 15l7-7 7 7"/>',
        'search' => '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
        'expand' => '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    ];
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' . ($d[$n] ?? '') . '</svg>';
}
?>
<canvas id="stage" aria-label="<?= $esc($cur['ja'] ?: $cur['title']) ?>"></canvas>
<noscript><div class="nojs"><p><?= $esc($cur['text']) ?></p><p>この作品を動かすには JavaScript が必要です。</p></div></noscript>

<?php if (!$isShot): ?>
<header class="top">
  <a class="logo" href="./" aria-label="PULSE トップ"><span class="logo-dot"></span>PULSE</a>
  <?php if ($mode === 'top'): ?><h1 class="tagline">数式で動く絵、<?= count($works) ?>本</h1><?php endif; ?>
  <nav class="top-nav" aria-label="メニュー">
    <a href="contents.php" data-act="browse">一覧</a>
    <button type="button" data-act="flow" aria-pressed="false"><?= pulseIcon('play') ?><span>流す</span></button>
    <a href="about.php">PULSE について</a>
    <span class="snd" id="snd">
      <button type="button" class="ic" data-act="sound" aria-label="音" aria-pressed="false"><?= pulseIcon('sound') ?></button>
      <span class="vol"><input type="range" id="vol" min="0" max="1" step="0.01" aria-label="音量"></span>
    </span>
  </nav>
</header>

<div class="sound-ask" id="soundAsk" hidden>
  <p>音を鳴らしますか？</p>
  <button type="button" data-sound="on">鳴らす</button>
  <button type="button" data-sound="off">鳴らさない</button>
</div>

<section class="plate" id="plate" aria-live="polite">
  <p class="plate-where"><span id="plWhere"><?= $mode === 'top' ? '今日の1本　' : '' ?><?= $esc(pulseCollectionName($cur['group'])) ?></span> <span class="plate-n" id="plN"><?= $idx + 1 ?> / <?= count($byGroup[$cur['group']]) ?></span></p>
  <<?= $mode === 'piece' ? 'h1' : 'h2' ?> class="plate-title" id="plTitle"><?= $esc($cur['title']) ?></<?= $mode === 'piece' ? 'h1' : 'h2' ?>>
  <button type="button" class="plate-ja" id="plJa" aria-expanded="false" aria-controls="plDesc"><span><?= $esc($cur['ja']) ?></span><?= pulseIcon('next') ?></button>
  <p class="plate-desc" id="plDesc"><?= $esc($cur['text']) ?></p>
</section>

<div class="ghost" id="ghost" aria-hidden="true"></div>

<nav class="rail" aria-label="作品の操作">
  <button type="button" data-act="prev" aria-label="前の作品"><?= pulseIcon('prev') ?></button>
  <button type="button" data-act="next" aria-label="次の作品"><?= pulseIcon('next') ?></button>
  <button type="button" data-act="shuffle" aria-label="ランダムに1本"><?= pulseIcon('shuffle') ?></button>
  <span class="rail-gap"></span>
  <button type="button" data-act="fav" aria-label="お気に入り" aria-pressed="false"><?= pulseIcon('star') ?></button>
  <button type="button" data-act="share" aria-label="リンクをコピー"><?= pulseIcon('link') ?></button>
  <button type="button" data-act="full" aria-label="全画面"><?= pulseIcon('expand') ?></button>
  <button type="button" data-act="panel" aria-label="設定" aria-expanded="false" aria-controls="panel" hidden><?= pulseIcon('sliders') ?></button>
</nav>
<aside class="panel" id="panel" aria-label="設定" hidden></aside>
<div class="toast" id="toast" role="status"></div>

<main class="browse" id="browse">
  <div class="browse-head">
    <<?= $mode === 'list' ? 'h1' : 'h2' ?> class="browse-title">作品一覧</<?= $mode === 'list' ? 'h1' : 'h2' ?>>
    <p class="browse-count"><b><?= count($works) ?></b>本</p>
    <label class="search"><?= pulseIcon('search') ?><input type="search" id="q" placeholder="名前や言葉でさがす（波、群れ、フラクタル）" autocomplete="off"></label>
    <div class="chips" id="chips">
      <button type="button" class="is-on" data-g="">すべて</button>
<?php foreach ($PULSE_COLLECTIONS as $key => $col): if (empty($byGroup[$key])) continue; ?>
      <button type="button" data-g="<?= $key ?>"><?= $esc($col['name']) ?></button>
<?php endforeach; ?>
<?php if (array_filter($works, fn($w) => $w['isNew'])): ?>
      <button type="button" data-g="new">新作</button>
<?php endif; ?>
      <button type="button" data-g="unseen">まだ見ていない</button>
      <button type="button" data-g="fav"><?= pulseIcon('star') ?>お気に入り</button>
    </div>
  </div>

<?php foreach ($PULSE_COLLECTIONS as $key => $col): if (empty($byGroup[$key])) continue;
    $items = $byGroup[$key];
    /* 大きく見せる 1 本は日付で入れ替わる */
    $fi = crc32($today . $key) % count($items);
    $ordered = array_merge([$items[$fi]], array_values(array_filter($items, fn($w) => $w['page'] !== $items[$fi]['page'])));
?>
  <section class="room" data-g="<?= $key ?>">
    <div class="room-head">
      <h3><?= $esc($col['name']) ?></h3>
      <p><?= $esc($col['promise']) ?></p>
    </div>
    <div class="tiles">
<?php foreach ($ordered as $i => $w): $th = pulseThumb($w['page']); ?>
      <div class="tile<?= $i === 0 ? ' tile--big' : '' ?>" data-n="<?= $w['page'] ?>" data-g="<?= $key ?>"<?= $w['isNew'] ? ' data-new' : '' ?> data-a="<?= $esc($w['added'] ?? '') ?>" data-k="<?= $esc(mb_strtolower($w['title'] . ' ' . $w['ja'] . ' ' . pulseLead($w['text']) . ' ' . $col['name'])) ?>">
        <a href="<?= $w['page'] ?>.php" data-t="<?= $esc($w['title']) ?>" data-j="<?= $esc($w['ja']) ?>">
          <span class="tile-img"><?php if ($th): ?><img src="<?= $th ?>" alt="" width="640" height="336" loading="lazy" decoding="async"><?php endif; ?><span class="tile-seen" role="img" aria-label="見た作品"><?= pulseIcon('check') ?></span></span>
          <span class="tile-cap"><b><?= $esc($w['title']) ?></b><i><?= $esc($w['ja']) ?></i><?php if ($i === 0): ?><span class="tile-lead"><?= $esc(pulseLead($w['text'])) ?></span><?php endif; ?></span>
          <?php if ($w['isNew']): ?><em class="tile-new">NEW</em><?php endif; ?>
        </a>
        <button type="button" class="tile-fav" data-fav="<?= $w['page'] ?>" aria-label="お気に入り" aria-pressed="false"><?= pulseIcon('star') ?></button>
      </div>
<?php endforeach; ?>
    </div>
  </section>
<?php endforeach; ?>
  <p class="browse-none" id="none" hidden>見つかりませんでした。</p>

  <footer class="foot">
    <a class="logo" href="./"><span class="logo-dot"></span>PULSE</a>
    <nav><a href="about.php">PULSE について</a><a href="https://subara3.com/">栖王ヴァルハラ３丁目</a><a href="https://steam.subara3.com/">Steam の本棚</a></nav>
    <button type="button" class="foot-up" data-act="top"><?= pulseIcon('up') ?>作品へ戻る</button>
  </footer>
</main>
<?php require __DIR__ . '/ad.php'; ?>
<?php endif; ?>

<script>
window.PULSE = { base: '', ver: <?= json_encode(pulsePiecesVersion()) ?>, cur: <?= json_encode($cur['page']) ?>, mode: <?= json_encode($mode) ?>, shot: <?= $isShot ? 'true' : 'false' ?>,
  groups: <?= json_encode(array_map(fn($c) => $c['name'], $PULSE_COLLECTIONS), JSON_UNESCAPED_UNICODE) ?> };
</script>
<script src="<?= pulseAsset('js/stage.js') ?>"></script>
<script src="pieces/<?= $cur['page'] ?>.js?v=<?= pulsePiecesVersion() ?>"></script>
<?php if (!$isShot): ?><script src="<?= pulseAsset('js/music.js') ?>"></script><?php endif; ?>
<script src="<?= pulseAsset('js/shell.js') ?>"></script>
</body>
</html>
