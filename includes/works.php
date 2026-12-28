<?php
/**
 * 作品の一覧。pieces/{name}.json を読むだけ（1 作品 = 1 ファイル。まとめの台帳は持たない）。
 */
require_once __DIR__ . '/collections.php';

/** 日本語以外のブラウザには英語の説明文を出す */
function pulseEnglish(): bool
{
    $al = strtolower($_SERVER['HTTP_ACCEPT_LANGUAGE'] ?? 'ja');
    return !str_starts_with($al, 'ja');
}

/** 全作品。コレクションの順 → 追加日の順。キーは作品名（= URL と pieces/ のファイル名） */
function pulseWorks(): array
{
    static $w = null;
    if ($w !== null) return $w;
    global $PULSE_COLLECTIONS;
    $w = [];
    $en = pulseEnglish();
    $newSince = date('Y-m-d', strtotime('-7 days'));
    foreach (glob(__DIR__ . '/../pieces/*.json') ?: [] as $f) {
        $d = json_decode((string) file_get_contents($f), true);
        if (!is_array($d) || empty($d['title']) || !isset($PULSE_COLLECTIONS[$d['group'] ?? ''])) continue;
        $d['page'] = basename($f, '.json');
        if (!is_file(__DIR__ . '/../pieces/' . $d['page'] . '.js')) continue;
        $d['ja'] = $d['ja'] ?? '';
        $d['text'] = ($en && !empty($d['desc_en'])) ? $d['desc_en'] : ($d['desc'] ?? '');
        $d['isNew'] = ($d['added'] ?? '') >= $newSince;
        $w[$d['page']] = $d;
    }
    $ord = array_flip(array_keys($PULSE_COLLECTIONS));
    uasort($w, fn($a, $b) => [$ord[$a['group']], $a['added'] ?? '', $a['page']] <=> [$ord[$b['group']], $b['added'] ?? '', $b['page']]);
    return $w;
}

/** 一覧用の絵（scripts/stills.js が撮る）。なければ null */
function pulseThumb(string $page): ?string
{
    $rel = 'img/thumb/' . $page . '.jpg';
    $abs = __DIR__ . '/../' . $rel;
    return is_file($abs) ? $rel . '?v=' . filemtime($abs) : null;
}

/** 共有したときの絵 */
function pulseOg(string $page): string
{
    $rel = 'img/ogp/' . $page . '.jpg';
    $abs = __DIR__ . '/../' . $rel;
    return 'https://pulse.subara3.com/' . (is_file($abs) ? $rel . '?v=' . filemtime($abs) : 'img/ogp.png?v=20261222');
}

/** ファイルの更新時刻を付けた URL（キャッシュを切り替えるため） */
function pulseAsset(string $rel): string
{
    $abs = __DIR__ . '/../' . $rel;
    return $rel . '?v=' . (is_file($abs) ? filemtime($abs) : '0');
}

/** 作品のコードが 1 つでも変わったら変わる番号（pieces/*.js のキャッシュ切り替え用） */
function pulsePiecesVersion(): string
{
    $m = 0;
    foreach (glob(__DIR__ . '/../pieces/*.js') ?: [] as $f) $m = max($m, filemtime($f));
    return (string) $m;
}
