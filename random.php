<?php
/** ランダムに 1 本ひらく（?g=flow でコレクションを絞る） */
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/works.php';
$pool = array_values(pulseWorks());
$g = preg_replace('/[^a-z]/', '', $_GET['g'] ?? '');
if ($g !== '') {
    $in = array_values(array_filter($pool, fn($w) => $w['group'] === $g));
    if ($in) $pool = $in;
}
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Location: ' . ($pool ? $pool[array_rand($pool)]['page'] . '.php' : './'), true, 302);
