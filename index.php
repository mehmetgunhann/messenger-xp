<?php
/* Messenger XP — Hoş Geldiniz (oturum açma) ekranı */
require __DIR__ . '/inc/boot.php';
if (current_user()) { header('Location: desktop.php'); exit; }
track_visit();
$site = $CFG['site_name'] ?? 'Messenger XP';
$notice = '';
if (isset($_GET['activated'])) $notice = 'Hesabınız etkinleştirildi! Şimdi oturum açabilirsiniz.';
elseif (isset($_GET['expired'])) $notice = 'Oturumunuzun süresi doldu. Lütfen yeniden oturum açın.';
elseif (isset($_GET['bye'])) $notice = 'Oturumunuz kapatıldı.';
?><!DOCTYPE html>
<html lang="tr"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="csrf" content="<?= e(csrf_token()) ?>">
<meta name="theme-color" content="#00309c">
<title>Hoş geldiniz — <?= e($site) ?></title>
<link rel="stylesheet" href="assets/css/xp.css?<?= APP_VERSION ?>">
<link rel="stylesheet" href="assets/css/login.css?<?= APP_VERSION ?>">
<style><?= icon_css() ?></style>
</head>
<body class="login-body">
<div class="lg-top"></div>
<div class="lg-mid">
  <div class="lg-left">
    <div class="lg-brand">
      <span class="ico ico-msn s48"></span>
      <div class="lg-title"><?= e($site) ?></div>
    </div>
    <p class="lg-hint" id="lgHint">Başlamak için kullanıcı adınızı tıklatın</p>
  </div>
  <div class="lg-divider"></div>
  <div class="lg-right">
    <div id="lgNotice" class="lg-msg good" <?= $notice ? '' : 'hidden' ?>><?= e($notice) ?></div>
    <div id="tiles"></div>

    <form id="fRegister" class="lg-form" hidden autocomplete="off">
      <h3>Yeni hesap oluştur</h3>
      <label>Kullanıcı adı<input name="username" required pattern="[a-zA-Z0-9_.]{3,24}" maxlength="24" autocomplete="username" placeholder="ör. mehmet.xp"></label>
      <label>E-posta adresi<input type="email" name="email" required maxlength="190" autocomplete="email"></label>
      <label>Görünen ad (Messenger'da görünür)<input name="display_name" maxlength="64"></label>
      <label>Parola<input type="password" name="password" required minlength="6" autocomplete="new-password"></label>
      <label>Parola (tekrar)<input type="password" name="password2" required minlength="6" autocomplete="new-password"></label>
      <div class="lg-actions"><button class="xbtn" type="submit">Hesap oluştur</button><a href="#" data-back>Geri</a></div>
    </form>

    <form id="fForgot" class="lg-form" hidden>
      <h3>Parolamı unuttum</h3>
      <label>Hesabınıza kayıtlı e-posta adresi<input type="email" name="email" required></label>
      <div class="lg-actions"><button class="xbtn" type="submit">Sıfırlama bağlantısı gönder</button><a href="#" data-back>Geri</a></div>
    </form>

    <div id="lgMsg" class="lg-msg" hidden></div>
  </div>
</div>
<div class="lg-bottom">
  <button class="lg-power" id="btnPower" type="button"><span class="ico ico-shutdown s32"></span><span>Bilgisayarı kapat</span></button>
  <div class="lg-bottom-text">Oturum açtıktan sonra görünen adınızı, resminizi ve<br>parolanızı Denetim Masası'ndan değiştirebilirsiniz.</div>
</div>

<div id="welcome" class="lg-welcome" hidden>
  <div class="lg-top"></div><div class="lg-mid"><div class="lg-welcome-text">hoş geldiniz</div></div><div class="lg-bottom"></div>
</div>
<div id="poweroff" class="lg-off" hidden><div>Artık bilgisayarınızı kapatmanız güvenlidir.<br><small>Geri dönmek için tıklatın</small></div></div>

<script>window.LOGIN_CFG = {avatar: <?= json_encode(default_avatar_url()) ?>, register: <?= isset($_GET['register']) ? 'true' : 'false' ?>};</script>
<script src="assets/js/login.js?<?= APP_VERSION ?>"></script>
</body></html>
