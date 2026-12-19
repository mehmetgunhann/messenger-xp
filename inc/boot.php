<?php
/* Messenger XP — ortak başlangıç dosyası */
define('APP_VERSION', 'v3');
define('APP_ROOT', dirname(__DIR__));

if (!is_file(APP_ROOT . '/config.php')) {
    header('Location: install.php');
    exit;
}
$CFG = require APP_ROOT . '/config.php';

date_default_timezone_set('Europe/Istanbul');
error_reporting(E_ALL);
ini_set('display_errors', '0');

$__https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
    || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
$__path = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/') . '/';

ini_set('session.use_strict_mode', '1');
session_name('MSNXP');
session_set_cookie_params([
    'lifetime' => 0,
    'path'     => $__path,
    'secure'   => $__https,
    'httponly' => true,
    'samesite' => 'Lax',
]);
session_start();

require __DIR__ . '/functions.php';
require __DIR__ . '/mailer.php';
ensure_schema();
