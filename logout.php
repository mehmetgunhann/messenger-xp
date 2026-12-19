<?php
/* Messenger XP — oturumu kapat */
require __DIR__ . '/inc/boot.php';
if (!empty($_SESSION['uid'])) {
    q('UPDATE msn_users SET last_seen=NULL, typing_to=NULL WHERE id=?', [(int)$_SESSION['uid']]);
}
$_SESSION = [];
if (ini_get('session.use_cookies')) {
    $p = session_get_cookie_params();
    setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
}
session_destroy();
$m = ($_GET['m'] ?? '') === 'switch' ? '' : '?bye=1';
header('Location: index.php' . $m);
