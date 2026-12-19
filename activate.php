<?php
/* Messenger XP — e-posta aktivasyonu */
require __DIR__ . '/inc/boot.php';
$tok = (string)($_GET['t'] ?? '');
$ok = false;
if (preg_match('/^[a-f0-9]{64}$/', $tok)) {
    $u = q('SELECT id FROM msn_users WHERE act_token=?', [token_hash($tok)])->fetch();
    if ($u) {
        q('UPDATE msn_users SET is_active=1, act_token=NULL WHERE id=?', [$u['id']]);
        create_default_folders((int)$u['id']);
        $ok = true;
    }
}
if ($ok) { header('Location: index.php?activated=1'); exit; }
?><!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Aktivasyon</title><link rel="stylesheet" href="assets/css/xp.css?<?= APP_VERSION ?>"><link rel="stylesheet" href="assets/css/login.css?<?= APP_VERSION ?>"></head>
<body class="login-body"><div class="lg-top"></div><div class="lg-mid"><div class="lg-card">
<h2>Aktivasyon bağlantısı geçersiz</h2>
<p>Bu bağlantı daha önce kullanılmış ya da hatalı olabilir. Hesabınız zaten etkinse doğrudan oturum açabilirsiniz.</p>
<p><a class="xbtn" href="index.php">Giriş ekranına dön</a></p></div></div><div class="lg-bottom"></div></body></html>
