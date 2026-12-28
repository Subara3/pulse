<?php
/** 「流す」は作品の画面に入った。古い URL はトップの「流す」へ送る。 */
header('Location: ./?flow=1', true, 301);
