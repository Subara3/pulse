<?php
/** sitemap.xml（.htaccess が sitemap.xml をここへ渡す） */
require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/works.php';
header('Content-Type: application/xml; charset=UTF-8');
$base = 'https://pulse.subara3.com/';
$works = pulseWorks();
$latest = max(array_map(fn($w) => $w['updated'] ?? ($w['added'] ?? '2026-01-29'), $works) ?: ['2026-01-29']);
echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
echo '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">' . "\n";
foreach ([['', $latest], ['contents.php', $latest], ['about.php', date('Y-m-d', filemtime(__DIR__ . '/about.php'))]] as $u) {
    echo '  <url><loc>' . $base . $u[0] . '</loc><lastmod>' . $u[1] . "</lastmod></url>\n";
}
foreach ($works as $w) {
    $img = is_file(__DIR__ . '/img/ogp/' . $w['page'] . '.jpg') ? '<image:image><image:loc>' . $base . 'img/ogp/' . $w['page'] . '.jpg</image:loc></image:image>' : '';
    echo '  <url><loc>' . $base . $w['page'] . '.php</loc><lastmod>' . ($w['updated'] ?? ($w['added'] ?? $latest)) . '</lastmod>' . $img . "</url>\n";
}
echo "</urlset>\n";
