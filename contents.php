<?php
/** 一覧。トップと同じ画面を、一覧の位置から始める（?g=flow でコレクションを絞る）。 */
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/access_log.php';
require_once __DIR__ . '/includes/works.php';
recordPageView('contents');

$works = pulseWorks();
$cur = pulsePickOfTheDay($works, date('Y-m-d'));
$n = count($works);
$pageTitle = '作品一覧（' . $n . '本）- PULSE';
$pageDesc = 'PULSE の作品' . $n . '本の一覧。流れるもの、群れるもの、育つものなど 12 のコレクションから選べます。名前や言葉でもさがせます。';
$pageCanonical = 'https://pulse.subara3.com/contents.php';
$mode = 'list';
require __DIR__ . '/includes/head.php';
require __DIR__ . '/includes/stage.php';
