<?php
/**
 * PULSE コレクション定義（12分類）
 *
 * data/contents.json の "group" キーがここのキーと対応する。
 * 分類を増減するときは scripts/check_policy.py も必ず通すこと。
 */

$PULSE_COLLECTIONS = [
    'chaos' => [
        'name' => '予測できないもの',
        'en' => 'CHAOS',
        'promise' => '最初のズレが尾を引く。',
        'icon' => 'fa-hurricane',
    ],
    'grow' => [
        'name' => '育つもの',
        'en' => 'GROWTH',
        'promise' => '決めなくても育つ。',
        'icon' => 'fa-seedling',
    ],
    'flow' => [
        'name' => '流れるもの',
        'en' => 'FLOW',
        'promise' => '水や空気、波の広がり。',
        'icon' => 'fa-water',
    ],
    'swarm' => [
        'name' => '群れるもの',
        'en' => 'SWARM',
        'promise' => '近くの相手を見るだけでそろう。',
        'icon' => 'fa-crow',
    ],
    'lattice' => [
        'name' => '格子のもの',
        'en' => 'LATTICE',
        'promise' => 'マス目の決まりごとから模様が出る。',
        'icon' => 'fa-border-all',
    ],
    'number' => [
        'name' => '数えるもの',
        'en' => 'NUMBER',
        'promise' => '数の並びを点で打つと形になる。',
        'icon' => 'fa-hashtag',
    ],
    'curve' => [
        'name' => '描くもの',
        'en' => 'CURVE',
        'promise' => '式をそのまま線にする。',
        'icon' => 'fa-bezier-curve',
    ],
    'fractal' => [
        'name' => '繰り返すもの',
        'en' => 'FRACTAL',
        'promise' => '寄っても同じ顔が出る。',
        'icon' => 'fa-snowflake',
    ],
    'light' => [
        'name' => '光るもの',
        'en' => 'LIGHT',
        'promise' => '曲がりや重なりで縞ができる。',
        'icon' => 'fa-lightbulb',
    ],
    'force' => [
        'name' => '引き合うもの',
        'en' => 'FORCE',
        'promise' => '重力や電気の引っ張り合い。',
        'icon' => 'fa-magnet',
    ],
    'tile' => [
        'name' => '敷き詰めるもの',
        'en' => 'TILING',
        'promise' => 'すき間なく埋める。',
        'icon' => 'fa-shapes',
    ],
    'mind' => [
        'name' => '探すもの',
        'en' => 'SEARCH',
        'promise' => '迷路や網をたどる。',
        'icon' => 'fa-compass',
    ],
];

/** 説明文の最初の 1 文。一覧やトップでは「何が起きているか」だけを出し、触り方までは書かない */
function pulseLead(string $desc): string
{
    $s = trim(strip_tags($desc));
    $p = mb_strpos($s, '。');
    return $p === false ? $s : mb_substr($s, 0, $p + 1);
}

/** コレクションキー → 表示名 */
function pulseCollectionName(string $key): string
{
    global $PULSE_COLLECTIONS;
    return $PULSE_COLLECTIONS[$key]['name'] ?? $key;
}

/** そのコレクションに属する作品だけを返す */
function pulseByCollection(array $contents, string $key): array
{
    return array_values(array_filter($contents, fn($c) => ($c['group'] ?? '') === $key));
}

/** プレビュー動画/静止画のパスを解決（無ければ null） */
function pulsePreview(string $page, string $ext, string $base = ''): ?string
{
    $rel = 'img/previews/' . $page . '.' . $ext;
    $abs = __DIR__ . '/../' . $rel;
    return file_exists($abs) ? $base . $rel . '?v=' . filemtime($abs) : null;
}

/**
 * 日付から決まる「今日の1本」。同じ日なら誰が見ても同じ、日が変われば変わる。
 */
function pulsePickOfTheDay(array $contents, string $ymd): ?array
{
    global $PULSE_COLLECTIONS;
    $pool = array_values(array_filter(
        $contents,
        fn($c) => isset($c['group']) && isset($PULSE_COLLECTIONS[$c['group']])
    ));
    if (!$pool) return null;
    $seed = crc32('pulse-' . $ymd);
    return $pool[$seed % count($pool)];
}
