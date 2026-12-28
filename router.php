<?php
/**
 * 手元で動かすときの入口: php -S 127.0.0.1:8899 router.php
 * 本番では .htaccess が同じことをする（/{作品名}.php → piece.php?p={作品名}）。
 */
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if ($path !== '/' && is_file(__DIR__ . $path)) return false;
if ($path === '/sitemap.xml') { require __DIR__ . '/sitemap.php'; return true; }
if (preg_match('#^/([a-z0-9_-]+)\.php$#', $path, $m)) {
    $_GET['p'] = $m[1];
    require __DIR__ . '/piece.php';
    return true;
}
if ($path === '/') { require __DIR__ . '/index.php'; return true; }
http_response_code(404);
echo 'not found';
