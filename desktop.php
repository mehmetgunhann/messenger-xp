<?php
/* Messenger XP — Masaüstü */
require __DIR__ . '/inc/boot.php';
$u = current_user();
if (!$u) { header('Location: index.php'); exit; }
$uid = (int)$u['id'];
create_default_folders($uid);
track_visit($uid);
q('UPDATE msn_users SET last_seen=NOW() WHERE id=?', [$uid]);
$cfg = [
    'csrf' => csrf_token(),
    'version' => APP_VERSION,
    'site' => $CFG['site_name'] ?? 'Messenger XP',
    'user' => [
        'id' => $uid, 'username' => $u['username'], 'email' => $u['email'], 'display_name' => $u['display_name'],
        'personal_msg' => $u['personal_msg'], 'status' => $u['status'], 'wallpaper' => $u['wallpaper'],
        'sound_on' => (int)$u['sound_on'], 'is_admin' => (int)$u['is_admin'], 'avatar' => avatar_url($u),
    ],
    'usage' => usage_payload($uid),
    'sounds' => sound_urls(),
    'packages' => $CFG['packages'] ?? [],
    'maxUpload' => effective_max_upload(),
    'desktopId' => desktop_folder_id($uid),
    'defaultAvatar' => default_avatar_url(),
];
$name = e($u['display_name']);
?><!DOCTYPE html>
<html lang="tr"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#245edb">
<title><?= e($cfg['site']) ?></title>
<link rel="stylesheet" href="assets/css/xp.css?<?= APP_VERSION ?>">
<link rel="stylesheet" href="assets/css/apps.css?<?= APP_VERSION ?>">
<style><?= icon_css() ?></style>
</head>
<body class="xp-desktop">
<div id="desktop">
  <div id="desk-icons"></div>
  <div id="windows"></div>
</div>

<div id="startmenu" hidden>
  <div class="sm-top"><span class="sm-avatar" style="background-image:url('<?= e($cfg['user']['avatar']) ?>')"></span><span class="sm-user"><?= $name ?></span></div>
  <div class="sm-cols">
    <div class="sm-left">
      <div class="sm-item big" data-run="ie"><span class="ico ico-ie s32"></span><div><b>Internet</b><small>Internet Explorer</small></div></div>
      <div class="sm-item big" data-run="msn"><span class="ico ico-msn s32"></span><div><b>Messenger</b><small>MSN Messenger</small></div></div>
      <div class="sm-sep"></div>
      <div class="sm-item big" data-run="wmp"><span class="ico ico-wmp s32"></span><div>Windows Media Player</div></div>
      <div class="sm-item big" data-run="notepad"><span class="ico ico-notepad s32"></span><div>Not Defteri</div></div>
      <div class="sm-item big" data-run="calc"><span class="ico ico-calc s32"></span><div>Hesap Makinesi</div></div>
      <div class="sm-item big" data-run="mines"><span class="ico ico-minesweeper s32"></span><div>Mayın Tarlası</div></div>
      <div class="sm-item big" data-run="explorer"><span class="ico ico-my_docs s32"></span><div>Windows Gezgini</div></div>
      <div class="sm-spacer"></div>
      <div class="sm-sep"></div>
      <div class="sm-allprog" id="smAll"><b>Tüm Programlar</b><span class="sm-arrow"></span></div>
    </div>
    <div class="sm-right">
      <div class="sm-item b" data-run="docs"><span class="ico ico-my_docs s24"></span>Belgelerim</div>
      <div class="sm-item b" data-run="pics"><span class="ico ico-my_pics s24"></span>Resimlerim</div>
      <div class="sm-item b" data-run="music"><span class="ico ico-my_music s24"></span>Müziğim</div>
      <div class="sm-item b" data-run="computer"><span class="ico ico-computer s24"></span>Bilgisayarım</div>
      <div class="sm-item" data-run="network"><span class="ico ico-network s24"></span>Ağ Bağlantılarım</div>
      <div class="sm-sep r"></div>
      <div class="sm-item" data-run="control"><span class="ico ico-control_panel s24"></span>Denetim Masası</div>
      <?php if ((int)$u['is_admin']): ?><div class="sm-item" data-run="admin"><span class="ico ico-lock s24"></span>Yönetim Paneli</div><?php endif; ?>
      <div class="sm-sep r"></div>
      <div class="sm-item" data-run="help"><span class="ico ico-help s24"></span>Yardım ve Destek</div>
      <div class="sm-item" data-run="search"><span class="ico ico-search s24"></span>Ara</div>
      <div class="sm-item" data-run="runbox"><span class="ico ico-run s24"></span>Çalıştır...</div>
    </div>
  </div>
  <div class="sm-bottom">
    <button data-run="logoff"><span class="ico ico-logoff s24"></span>Oturumu Kapat</button>
    <button data-run="shutdown"><span class="ico ico-shutdown s24"></span>Bilgisayarı Kapat</button>
  </div>
  <div id="allprog" class="sm-sub" hidden>
    <div class="sm-item" data-sub="acc"><span class="ico ico-accessories s16"></span>Donatılar<span class="sm-tri"></span></div>
    <div class="sm-subgrp" data-grp="acc" hidden>
      <div class="sm-item" data-run="calc"><span class="ico ico-calc s16"></span>Hesap Makinesi</div>
      <div class="sm-item" data-run="notepad"><span class="ico ico-notepad s16"></span>Not Defteri</div>
      <div class="sm-item" data-run="explorer"><span class="ico ico-my_docs s16"></span>Windows Gezgini</div>
      <div class="sm-item" data-run="runbox"><span class="ico ico-run s16"></span>Çalıştır...</div>
    </div>
    <div class="sm-item" data-sub="games"><span class="ico ico-games s16"></span>Oyunlar<span class="sm-tri"></span></div>
    <div class="sm-subgrp" data-grp="games" hidden>
      <div class="sm-item" data-run="mines"><span class="ico ico-minesweeper s16"></span>Mayın Tarlası</div>
    </div>
    <div class="sm-sep"></div>
    <div class="sm-item" data-run="ie"><span class="ico ico-ie s16"></span>Internet Explorer</div>
    <div class="sm-item" data-run="msn"><span class="ico ico-msn s16"></span>MSN Messenger</div>
    <div class="sm-item" data-run="wmp"><span class="ico ico-wmp s16"></span>Windows Media Player</div>
    <div class="sm-item" data-run="control"><span class="ico ico-control_panel s16"></span>Denetim Masası</div>
  </div>
</div>

<div id="taskbar">
  <button id="startbtn" type="button" aria-label="Başlat"><span class="ico ico-start s16"></span><i>başlat</i></button>
  <div id="quicklaunch">
    <button type="button" data-run="showdesk" title="Masaüstünü Göster"><span class="ico ico-display s16"></span></button>
    <button type="button" data-run="ie" title="Internet Explorer'ı Başlat"><span class="ico ico-ie s16"></span></button>
    <button type="button" data-run="msn" title="MSN Messenger"><span class="ico ico-msn s16"></span></button>
  </div>
  <div id="task-buttons"></div>
  <div id="tray">
    <span id="tray-msn" class="tray-ico" title="MSN Messenger"><span class="ico ico-msn s16"></span><i class="tray-st"></i></span>
    <span id="tray-vol" class="tray-ico" title="Ses"><span class="ico ico-volume s16"></span></span>
    <span id="tray-net" class="tray-ico" title="Yerel Ağ Bağlantısı"><span class="ico ico-network s16"></span></span>
    <span id="clock"></span>
  </div>
</div>
<div id="toasts"></div>

<script>window.APP_CFG = <?= json_encode($cfg, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?>;</script>
<script src="assets/js/core.js?<?= APP_VERSION ?>"></script>
<script src="assets/js/apps.js?<?= APP_VERSION ?>"></script>
<script src="assets/js/msn.js?<?= APP_VERSION ?>"></script>
</body></html>
