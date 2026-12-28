<?php /* 仮: 後で本物の枠に置き換える */ $p = preg_replace('/[^a-z0-9_-]/', '', $_GET['p'] ?? 'waves'); ?>
<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{position:fixed;inset:0;width:100vw;height:100vh;touch-action:none;display:block}</style>
<canvas id="stage"></canvas>
<script src="js/stage.js?v=<?= filemtime(__DIR__ . '/js/stage.js') ?>"></script>
<script>
var st=new PULSE.Stage(document.getElementById('stage'));window.__stage=st;
PULSE.ver=Date.now();
PULSE.loadPiece(<?= json_encode($p) ?>,function(d){ if(!d){console.error('作品が読めない');return;} st.mount(<?= json_encode($p) ?>,d); });
</script>
