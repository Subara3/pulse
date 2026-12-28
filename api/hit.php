<?php
/** 読み込み直さずに作品を移ったときの閲覧数（js/shell.js が sendBeacon で呼ぶ） */
require_once __DIR__ . '/../includes/config.php';
$p = preg_replace('/[^a-z0-9_-]/', '', $_GET['p'] ?? '');
if ($p !== '' && is_file(__DIR__ . '/../pieces/' . $p . '.json')) recordPageView($p);
http_response_code(204);
