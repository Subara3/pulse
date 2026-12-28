<?php
/** トップ。開くと「今日の1本」が動いている。下へ送ると一覧。 */
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
require_once __DIR__ . '/includes/works.php';
recordPageView('index');

$works = pulseWorks();
$cur = pulsePickOfTheDay($works, date('Y-m-d'));
$n = count($works);
$pageTitle = 'PULSE — 数式で動く絵' . $n . '本｜水面・群れ・フラクタル・反応拡散ほか';
$pageDesc = '雨の水面、鳥の群れ、マンデルブロ集合、反応拡散、ペンローズタイル。数式で動く絵' . $n . '本。触ると変わる。';
$pageCanonical = 'https://pulse.subara3.com/';
$mode = 'top';
require __DIR__ . '/includes/head.php';
require __DIR__ . '/includes/stage.php';
