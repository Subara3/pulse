<?php
/**
 * 作品のページ。/{name}.php はすべてここへ来る（.htaccess の RewriteRule、手元では router.php）。
 * 作品そのものは pieces/{name}.js、題名と説明は pieces/{name}.json。
 */
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/works.php';

$p = preg_replace('/[^a-z0-9_-]/', '', $_GET['p'] ?? '');
$works = pulseWorks();
if (!isset($works[$p])) {
    /* 廃止した作品は、引き継いだ作品へ送る（ふだんは .htaccess の Redirect 301 が先に送る） */
    $merged = json_decode((string) @file_get_contents(__DIR__ . '/data/merged.json'), true) ?: [];
    $to = $merged[$p]['to'] ?? '';
    if ($to !== '' && isset($works[$to])) { header('Location: /' . $to . '.php', true, 301); exit; }
    http_response_code(404);
    $cur = pulsePickOfTheDay($works, date('Y-m-d'));
    $pageTitle = 'ページが見つかりません - PULSE';
    $pageDesc = 'このページはありません。いまある作品は一覧から選べます。';
    $pageCanonical = 'https://pulse.subara3.com/';
    $mode = 'top';
    require __DIR__ . '/includes/head.php';
    require __DIR__ . '/includes/stage.php';
    exit;
}
$cur = $works[$p];
if (empty($_GET['shot'])) {
    require_once __DIR__ . '/includes/access_log.php';
    recordPageView($p);
}
$pageTitle = ($cur['ja'] !== '' ? $cur['ja'] . '｜' : '') . $cur['title'] . ' - PULSE';
$pageDesc = $cur['text'];
$pageCanonical = 'https://pulse.subara3.com/' . $p . '.php';
$ogImage = pulseOg($p);
$pieceSchema = $cur;
$mode = 'piece';
require __DIR__ . '/includes/head.php';
require __DIR__ . '/includes/stage.php';
