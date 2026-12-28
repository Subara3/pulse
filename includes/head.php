<?php
/**
 * <head> と <body> の開始。
 * 必要: $pageTitle, $pageDesc, $pageCanonical / 任意: $ogImage, $pieceSchema（作品の JSON-LD 用の配列）, $bodyClass
 */
require_once __DIR__ . '/works.php';
$isShot = (($_GET['shot'] ?? '') === '1') || (($_GET['preview'] ?? '') === '1');   // 撮影用。枠も音も計測も出さない
$ogImage = $ogImage ?? 'https://pulse.subara3.com/img/ogp.png?v=20261222';
header('Vary: Accept-Language');
$esc = fn($s) => htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8');
?>
<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title><?= $esc($pageTitle) ?></title>
<meta name="description" content="<?= $esc($pageDesc) ?>">
<link rel="canonical" href="<?= $esc($pageCanonical) ?>">
<meta property="og:title" content="<?= $esc($pageTitle) ?>">
<meta property="og:description" content="<?= $esc($pageDesc) ?>">
<meta property="og:url" content="<?= $esc($pageCanonical) ?>">
<meta property="og:type" content="website">
<meta property="og:site_name" content="PULSE">
<meta property="og:image" content="<?= $esc($ogImage) ?>">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="ja_JP">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@_subara3">
<meta name="twitter:title" content="<?= $esc($pageTitle) ?>">
<meta name="twitter:description" content="<?= $esc($pageDesc) ?>">
<meta name="twitter:image" content="<?= $esc($ogImage) ?>">
<meta name="theme-color" content="#07080b">
<link rel="icon" type="image/svg+xml" href="favicon.svg">
<link rel="apple-touch-icon" href="favicon.svg">
<script type="application/ld+json">
<?= json_encode([
    '@context' => 'https://schema.org', '@type' => 'WebSite', 'name' => 'PULSE', 'url' => 'https://pulse.subara3.com/',
    'description' => '数式と規則で動く絵を、眺めて触る作品集', 'inLanguage' => ['ja', 'en'],
    'publisher' => ['@type' => 'Organization', 'name' => '栖王ヴァルハラ３丁目', 'url' => 'https://subara3.com/',
        'sameAs' => ['https://subara3.com/', 'https://steam.subara3.com/', 'https://pulse.subara3.com/']],
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?>

</script>
<?php if (!empty($pieceSchema)): ?>
<script type="application/ld+json">
<?= json_encode([
    '@context' => 'https://schema.org', '@type' => 'CreativeWork', 'name' => $pageTitle, 'description' => $pageDesc,
    'url' => $pageCanonical, 'image' => $ogImage, 'inLanguage' => 'ja', 'genre' => 'Interactive Visualization',
    'accessMode' => ['visual', 'auditory'], 'dateCreated' => $pieceSchema['added'] ?? null, 'dateModified' => $pieceSchema['updated'] ?? ($pieceSchema['added'] ?? null),
    'isPartOf' => ['@type' => 'WebSite', 'name' => 'PULSE', 'url' => 'https://pulse.subara3.com/'],
    'publisher' => ['@type' => 'Organization', 'name' => '栖王ヴァルハラ３丁目', 'url' => 'https://subara3.com/'],
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?>

</script>
<script type="application/ld+json">
<?= json_encode([
    '@context' => 'https://schema.org', '@type' => 'BreadcrumbList', 'itemListElement' => [
        ['@type' => 'ListItem', 'position' => 1, 'name' => 'PULSE', 'item' => 'https://pulse.subara3.com/'],
        ['@type' => 'ListItem', 'position' => 2, 'name' => $pageTitle, 'item' => $pageCanonical]],
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?>

</script>
<?php endif; ?>
<?php if (!$isShot): ?>
<!-- Google Analytics 4（本番のドメインで開いたときだけ数える。Search Console の所有確認にも使っているので消さない） -->
<script>
if (/(^|\.)subara3\.com$/.test(location.hostname)) {
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=G-E7C627EQWW';
  document.head.append(s);
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { dataLayer.push(arguments); };
  gtag('js', new Date());
  gtag('config', 'G-E7C627EQWW', { anonymize_ip: true });
}
</script>
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-7086371722392050" crossorigin="anonymous"></script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;700&family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap" rel="stylesheet">
<?php endif; ?>
<link href="<?= pulseAsset('css/pulse.css') ?>" rel="stylesheet">
</head>
<body class="<?= $esc(($bodyClass ?? '') . ($isShot ? ' is-shot' : '')) ?>">
