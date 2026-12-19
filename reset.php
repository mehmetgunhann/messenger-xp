<?php
/* Messenger XP — yeni parola belirleme sayfası */
require __DIR__ . '/inc/boot.php';
$tok = (string)($_GET['t'] ?? '');
?><!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="csrf" content="<?= e(csrf_token()) ?>">
<title>Parola Sıfırla</title><link rel="stylesheet" href="assets/css/xp.css?<?= APP_VERSION ?>"><link rel="stylesheet" href="assets/css/login.css?<?= APP_VERSION ?>"></head>
<body class="login-body"><div class="lg-top"></div><div class="lg-mid"><div class="lg-card">
<h2>Yeni parola belirleyin</h2>
<form id="f" class="lg-form">
  <input type="hidden" name="token" value="<?= e($tok) ?>">
  <label>Yeni parola<input type="password" name="password" required minlength="6" autocomplete="new-password"></label>
  <label>Yeni parola (tekrar)<input type="password" name="password2" required minlength="6" autocomplete="new-password"></label>
  <div class="lg-actions"><button class="xbtn" type="submit">Parolayı değiştir</button> <a href="index.php">Giriş ekranı</a></div>
  <div id="msg" class="lg-msg" hidden></div>
</form></div></div><div class="lg-bottom"></div>
<script>
document.getElementById('f').addEventListener('submit', async function (e) {
  e.preventDefault();
  var fd = Object.fromEntries(new FormData(this).entries()), m = document.getElementById('msg');
  var r = await fetch('auth.php?a=reset', {method:'POST', headers:{'Content-Type':'application/json','X-CSRF':document.querySelector('meta[name=csrf]').content}, body:JSON.stringify(fd)});
  var j = {}; try { j = await r.json(); } catch (x) { j = {ok:false, error:'Sunucu hatası'}; }
  m.hidden = false; m.className = 'lg-msg ' + (j.ok ? 'good' : 'bad'); m.textContent = j.ok ? j.message : j.error;
  if (j.ok) setTimeout(function () { location.href = 'index.php'; }, 1800);
});
</script></body></html>
