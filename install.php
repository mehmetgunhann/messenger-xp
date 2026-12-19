<?php
/* Messenger XP — Tek adımlı kurulum (v1) */
error_reporting(E_ALL);
ini_set('display_errors', '0');
date_default_timezone_set('Europe/Istanbul');
$ROOT = __DIR__;
$VERSION = 'v3';
function h($s) { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }

$locked = is_file($ROOT . '/install.lock');
$scheme = ((!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https')) ? 'https' : 'http';
$guess = $scheme . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost') . rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/');

$checks = [
    'cURL (Internet Explorer güvenli görüntüleme)' => [extension_loaded('curl'), false],
    'PHP 7.4 veya üzeri (' . PHP_VERSION . ')' => [version_compare(PHP_VERSION, '7.4', '>='), true],
    'PDO MySQL eklentisi' => [extension_loaded('pdo_mysql'), true],
    'mbstring eklentisi' => [extension_loaded('mbstring'), true],
    'OpenSSL (SMTP SSL/TLS için)' => [extension_loaded('openssl'), true],
    'Kurulum klasörü yazılabilir' => [is_writable($ROOT), true],
    'GD (profil resmi küçültme — isteğe bağlı)' => [extension_loaded('gd'), false],
];
$checksOk = true;
foreach ($checks as $c) if ($c[1] && !$c[0]) $checksOk = false;

function schema(): array
{
    $o = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    return [
        "CREATE TABLE IF NOT EXISTS msn_users (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(32) NOT NULL,
            email VARCHAR(190) NOT NULL,
            pass_hash VARCHAR(255) NOT NULL,
            display_name VARCHAR(64) NOT NULL,
            personal_msg VARCHAR(160) NOT NULL DEFAULT '',
            status VARCHAR(12) NOT NULL DEFAULT 'online',
            avatar VARCHAR(80) NULL,
            wallpaper VARCHAR(160) NOT NULL DEFAULT 'color:#004e98',
            sound_on TINYINT(1) NOT NULL DEFAULT 1,
            is_active TINYINT(1) NOT NULL DEFAULT 0,
            is_admin TINYINT(1) NOT NULL DEFAULT 0,
            act_token CHAR(64) NULL,
            reset_token CHAR(64) NULL,
            reset_expires DATETIME NULL,
            quota BIGINT UNSIGNED NOT NULL DEFAULT 104857600,
            last_seen DATETIME NULL,
            typing_to INT UNSIGNED NULL,
            typing_at DATETIME NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_username (username), UNIQUE KEY uq_email (email),
            KEY k_act (act_token), KEY k_reset (reset_token), KEY k_typing (typing_to)
        ) $o",
        "CREATE TABLE IF NOT EXISTS msn_contacts (
            user_id INT UNSIGNED NOT NULL,
            contact_id INT UNSIGNED NOT NULL,
            blocked TINYINT(1) NOT NULL DEFAULT 0,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (user_id, contact_id), KEY k_contact (contact_id)
        ) $o",
        "CREATE TABLE IF NOT EXISTS msn_requests (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            from_id INT UNSIGNED NOT NULL,
            to_id INT UNSIGNED NOT NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_pair (from_id, to_id), KEY k_to (to_id)
        ) $o",
        "CREATE TABLE IF NOT EXISTS msn_messages (
            id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            from_id INT UNSIGNED NOT NULL,
            to_id INT UNSIGNED NOT NULL,
            kind VARCHAR(8) NOT NULL DEFAULT 'text',
            body TEXT NOT NULL,
            meta VARCHAR(500) NULL,
            created_at DATETIME NOT NULL,
            read_at DATETIME NULL,
            KEY k_to (to_id, id), KEY k_from (from_id, id), KEY k_unread (to_id, read_at)
        ) $o",
        "CREATE TABLE IF NOT EXISTS msn_files (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            user_id INT UNSIGNED NOT NULL,
            parent_id INT UNSIGNED NULL,
            name VARCHAR(160) NOT NULL,
            is_folder TINYINT(1) NOT NULL DEFAULT 0,
            size BIGINT UNSIGNED NOT NULL DEFAULT 0,
            mime VARCHAR(100) NULL,
            stored VARCHAR(80) NULL,
            special VARCHAR(16) NULL,
            deleted_at DATETIME NULL,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL,
            KEY k_parent (user_id, parent_id), KEY k_del (user_id, deleted_at)
        ) $o",
        "CREATE TABLE IF NOT EXISTS msn_quota_requests (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            user_id INT UNSIGNED NOT NULL,
            pkg VARCHAR(20) NOT NULL,
            label VARCHAR(60) NOT NULL,
            bytes BIGINT UNSIGNED NOT NULL,
            price VARCHAR(40) NOT NULL DEFAULT '',
            status VARCHAR(10) NOT NULL DEFAULT 'pending',
            created_at DATETIME NOT NULL,
            handled_at DATETIME NULL,
            KEY k_user (user_id), KEY k_status (status)
        ) $o",
        "CREATE TABLE IF NOT EXISTS msn_login_attempts (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            ip VARCHAR(45) NOT NULL,
            created_at DATETIME NOT NULL,
            KEY k_ip (ip, created_at)
        ) $o",
    ];
}

$errors = [];
$ok = false;
$mailNote = '';
$val = function ($k, $d = '') { return isset($_POST[$k]) ? trim((string)$_POST[$k]) : $d; };

if (!$locked && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $db = ['host' => $val('db_host', 'localhost'), 'port' => (int)$val('db_port', '3306'), 'name' => $val('db_name'), 'user' => $val('db_user'), 'pass' => (string)($_POST['db_pass'] ?? '')];
    $base = rtrim($val('base_url', $guess), '/');
    $secure = in_array($val('smtp_secure'), ['ssl', 'tls', 'none'], true) ? $val('smtp_secure') : 'ssl';
    $smtp = ['host' => $val('smtp_host'), 'port' => (int)$val('smtp_port', '465'), 'secure' => $secure, 'user' => $val('smtp_user'),
             'pass' => (string)($_POST['smtp_pass'] ?? ''), 'from' => $val('smtp_from'), 'from_name' => $val('smtp_from_name', 'Messenger XP'), 'verify' => false];
    $ad = ['username' => strtolower($val('ad_user')), 'email' => strtolower($val('ad_email')), 'pass' => (string)($_POST['ad_pass'] ?? ''), 'name' => $val('ad_name')];

    if (!$checksOk) $errors[] = 'Zorunlu sunucu gereksinimleri karşılanmıyor.';
    if ($db['name'] === '' || $db['user'] === '') $errors[] = 'Veritabanı adı ve kullanıcısı zorunludur.';
    if (!filter_var($base, FILTER_VALIDATE_URL)) $errors[] = 'Site adresi geçerli bir URL olmalıdır.';
    if (!preg_match('/^[a-z0-9_.]{3,24}$/', $ad['username'])) $errors[] = 'Yönetici kullanıcı adı 3-24 karakter olmalı (a-z, 0-9, _ .).';
    if (!filter_var($ad['email'], FILTER_VALIDATE_EMAIL)) $errors[] = 'Yönetici e-posta adresi geçersiz.';
    if (strlen($ad['pass']) < 8) $errors[] = 'Yönetici parolası en az 8 karakter olmalı.';
    if ($ad['name'] === '') $ad['name'] = $ad['username'];
    if ($smtp['from'] === '') $smtp['from'] = $smtp['user'];

    $pdo = null;
    if (!$errors) {
        try {
            $pdo = new PDO('mysql:host=' . $db['host'] . ';port=' . $db['port'] . ';dbname=' . $db['name'] . ';charset=utf8mb4', $db['user'], $db['pass'],
                [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
        } catch (PDOException $e) {
            $errors[] = 'Veritabanına bağlanılamadı: ' . $e->getMessage();
        }
    }
    if (!$errors) {
        try {
            $pdo->exec("SET time_zone = '+03:00'");
            foreach (schema() as $sql) $pdo->exec($sql);
            try { $pdo->exec('ALTER TABLE msn_files ADD COLUMN special VARCHAR(16) NULL AFTER stored'); } catch (PDOException $e) { /* zaten var */ }
            require_once $ROOT . '/inc/functions.php';
            foreach (schema_v3() as $sql) $pdo->exec($sql);

            $hash = password_hash($ad['pass'], PASSWORD_DEFAULT);
            $st = $pdo->prepare('SELECT id FROM msn_users WHERE username=? OR email=? LIMIT 1');
            $st->execute([$ad['username'], $ad['email']]);
            $adminId = (int)$st->fetchColumn();
            if ($adminId) {
                $pdo->prepare('UPDATE msn_users SET pass_hash=?, is_admin=1, is_active=1, act_token=NULL WHERE id=?')->execute([$hash, $adminId]);
            } else {
                $pdo->prepare('INSERT INTO msn_users (username,email,pass_hash,display_name,is_active,is_admin,quota,created_at) VALUES (?,?,?,?,1,1,?,NOW())')
                    ->execute([$ad['username'], $ad['email'], $hash, $ad['name'], 1073741824]);
                $adminId = (int)$pdo->lastInsertId();
            }
            foreach (['Resimlerim', 'Müziğim', 'Videolarım'] as $n) {
                $c = $pdo->prepare('SELECT COUNT(*) FROM msn_files WHERE user_id=? AND parent_id IS NULL AND name=? AND is_folder=1');
                $c->execute([$adminId, $n]);
                if (!(int)$c->fetchColumn()) {
                    $pdo->prepare('INSERT INTO msn_files (user_id,parent_id,name,is_folder,size,created_at,updated_at) VALUES (?,NULL,?,1,0,NOW(),NOW())')->execute([$adminId, $n]);
                }
            }
            $c = $pdo->prepare("SELECT COUNT(*) FROM msn_files WHERE user_id=? AND special='desktop'");
            $c->execute([$adminId]);
            if (!(int)$c->fetchColumn()) {
                $pdo->prepare("INSERT INTO msn_files (user_id,parent_id,name,is_folder,size,special,created_at,updated_at) VALUES (?,NULL,'Masaüstü',1,0,'desktop',NOW(),NOW())")->execute([$adminId]);
            }

            $MB = 1048576;
            $cfg = [
                'db' => $db,
                'base_url' => $base,
                'site_name' => $val('site_name', 'Messenger XP') ?: 'Messenger XP',
                'smtp' => $smtp,
                'admin_email' => $ad['email'],
                'default_quota' => 100 * $MB,
                'max_upload' => 50 * $MB,
                // Ek kapasite paketleri — fiyatları ve boyutları buradan düzenleyebilirsiniz
                'packages' => [
                    ['id' => 'p100', 'label' => '+100 MB', 'bytes' => 100 * $MB, 'price' => ''],
                    ['id' => 'p500', 'label' => '+500 MB', 'bytes' => 500 * $MB, 'price' => ''],
                    ['id' => 'p1g', 'label' => '+1 GB', 'bytes' => 1024 * $MB, 'price' => ''],
                ],
                'version' => $VERSION,
            ];
            $php = "<?php\n// Messenger XP yapılandırması — install.php tarafından " . date('d.m.Y H:i') . " tarihinde oluşturuldu\nreturn " . var_export($cfg, true) . ";\n";
            if (file_put_contents($ROOT . '/config.php', $php) === false) throw new RuntimeException('config.php yazılamadı (klasör izinlerini kontrol edin).');
            @chmod($ROOT . '/config.php', 0640);

            foreach (['/storage', '/storage/avatars', '/storage/u' . $adminId] as $d) if (!is_dir($ROOT . $d)) @mkdir($ROOT . $d, 0755, true);
            $deny = "<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n  Order allow,deny\n  Deny from all\n</IfModule>\n";
            file_put_contents($ROOT . '/storage/.htaccess', $deny);
            file_put_contents($ROOT . '/storage/index.html', '');
            @mkdir($ROOT . '/storage', 0755, true);
            file_put_contents($ROOT . '/storage/.schema_v3', 'ok');
            file_put_contents($ROOT . '/install.lock', 'Kuruldu: ' . date('c') . ' (' . $VERSION . ")\n");
            $ok = true;

            if (!empty($_POST['send_test'])) {
                define('APP_ROOT', $ROOT);
                $CFG = $cfg;
                require $ROOT . '/inc/mailer.php';
                $err = null;
                $sent = smtp_send($ad['email'], 'SMTP test e-postası', mail_tpl('SMTP testi', '<p>Tebrikler! Messenger XP e-posta ayarlarınız çalışıyor.</p>'), $err);
                $mailNote = $sent ? 'Test e-postası ' . $ad['email'] . ' adresine gönderildi.' : 'Test e-postası gönderilemedi: ' . $err . ' — config.php içindeki smtp ayarlarını düzeltebilirsiniz.';
            }
        } catch (Throwable $e) {
            $errors[] = 'Kurulum sırasında hata: ' . $e->getMessage();
        }
    }
}
?><!DOCTYPE html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Messenger XP Kurulumu</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#5a7edc;font:12px Tahoma,Verdana,sans-serif;padding:24px 10px}
.win{max-width:680px;margin:0 auto;background:#0054e3;border-radius:8px 8px 0 0;padding:0 3px 3px;box-shadow:3px 3px 12px rgba(0,0,0,.4)}
.tb{height:30px;display:flex;align-items:center;padding:0 8px;color:#fff;font:bold 13px "Trebuchet MS",Tahoma;text-shadow:1px 1px #0f1089;background:linear-gradient(180deg,#0997ff,#0053ee 8%,#0050ee 40%,#06f 88%,#005bff 95%,#003dd7);border-radius:7px 7px 0 0;margin:0 -3px}
.body{background:#ece9d8;padding:16px 18px}
fieldset{border:1px solid #d0d0bf;border-radius:4px;margin:0 0 14px;padding:10px 12px;background:#f7f6ef}
legend{color:#0046d5;font-weight:bold;padding:0 4px}
.row{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:8px}.row label{flex:1 1 200px;display:flex;flex-direction:column;gap:3px}
input,select{height:23px;border:1px solid #7f9db9;padding:2px 5px;font:12px Tahoma;background:#fff}
.btn{min-width:110px;height:27px;border:1px solid #003c74;border-radius:3px;background:linear-gradient(#fff,#ecebe6 86%,#d6d0c5);font:bold 12px Tahoma;cursor:pointer}
.btn:hover{box-shadow:inset 0 0 0 2px #fbc761}
.ck{display:flex;justify-content:space-between;padding:3px 0;border-bottom:1px dotted #ccc}.ok{color:#1d7a1d;font-weight:bold}.no{color:#c00;font-weight:bold}.opt{color:#a66a00;font-weight:bold}
.err{background:#fff0f0;border:1px solid #d99;color:#900;padding:8px 10px;margin-bottom:12px;border-radius:3px}
.good{background:#effbea;border:1px solid #8c8;color:#145214;padding:12px;border-radius:3px;margin-bottom:12px}
small{color:#555}a{color:#0046d5}
</style></head><body>
<div class="win"><div class="tb">Messenger XP Kurulum Sihirbazı (<?= h($VERSION) ?>)</div><div class="body">
<?php if ($locked && !$ok): ?>
  <div class="good"><b>Kurulum zaten tamamlanmış.</b><br>Yeniden kurmak için sunucudaki <code>install.lock</code> dosyasını silin. Güvenlik için <code>install.php</code> dosyasını silmeniz önerilir.<br><br><a href="index.php">Giriş ekranına git &raquo;</a></div>
<?php elseif ($ok): ?>
  <div class="good"><b>Kurulum başarıyla tamamlandı!</b><br><br>
  Yönetici hesabınız: <b><?= h($ad['username']) ?></b> (1 GB depolama alanıyla)<br>
  <?php if ($mailNote): ?><br><?= h($mailNote) ?><br><?php endif; ?>
  <br><b>Önemli:</b> Güvenlik için sunucudan <code>install.php</code> dosyasını silin.<br><br>
  <a class="btn" style="display:inline-block;padding:5px 14px;text-decoration:none;color:#000" href="index.php">Giriş ekranını aç</a></div>
<?php else: ?>
  <?php if ($errors): ?><div class="err"><?= implode('<br>', array_map('h', $errors)) ?></div><?php endif; ?>
  <fieldset><legend>Sunucu Gereksinimleri</legend>
  <?php foreach ($checks as $label => $c): ?>
    <div class="ck"><span><?= h($label) ?></span><span class="<?= $c[0] ? 'ok' : ($c[1] ? 'no' : 'opt') ?>"><?= $c[0] ? 'Tamam' : ($c[1] ? 'Eksik' : 'Yok (isteğe bağlı)') ?></span></div>
  <?php endforeach; ?>
  </fieldset>
  <form method="post" autocomplete="off">
  <fieldset><legend>1. MySQL Veritabanı</legend>
    <div class="row"><label>Sunucu<input name="db_host" value="<?= h($val('db_host', 'localhost')) ?>"></label><label style="flex:0 1 90px">Port<input name="db_port" value="<?= h($val('db_port', '3306')) ?>"></label></div>
    <div class="row"><label>Veritabanı adı<input name="db_name" value="<?= h($val('db_name')) ?>" required></label><label>Kullanıcı<input name="db_user" value="<?= h($val('db_user')) ?>" required></label><label>Parola<input type="password" name="db_pass"></label></div>
    <small>cPanel &gt; MySQL Veritabanları bölümünden veritabanı ve kullanıcı oluşturup kullanıcıya TÜM YETKİLER verin. Tablolar <b>msn_</b> önekiyle oluşturulur.</small>
  </fieldset>
  <fieldset><legend>2. Site</legend>
    <div class="row"><label>Site adresi (sonunda / olmadan)<input name="base_url" value="<?= h($val('base_url', $guess)) ?>"></label><label>Site adı<input name="site_name" value="<?= h($val('site_name', 'Messenger XP')) ?>"></label></div>
  </fieldset>
  <fieldset><legend>3. SMTP (aktivasyon ve şifre e-postaları)</legend>
    <div class="row"><label>SMTP sunucusu<input name="smtp_host" value="<?= h($val('smtp_host', 'mail.' . preg_replace('/^www\./', '', $_SERVER['HTTP_HOST'] ?? 'alanadi.com'))) ?>"></label><label style="flex:0 1 90px">Port<input name="smtp_port" value="<?= h($val('smtp_port', '465')) ?>"></label>
      <label style="flex:0 1 150px">Güvenlik<select name="smtp_secure"><option value="ssl">SSL (465)</option><option value="tls" <?= $val('smtp_secure') === 'tls' ? 'selected' : '' ?>>STARTTLS (587)</option><option value="none" <?= $val('smtp_secure') === 'none' ? 'selected' : '' ?>>Yok (25)</option></select></label></div>
    <div class="row"><label>SMTP kullanıcı (e-posta)<input name="smtp_user" value="<?= h($val('smtp_user')) ?>"></label><label>SMTP parola<input type="password" name="smtp_pass"></label></div>
    <div class="row"><label>Gönderen adresi<input name="smtp_from" value="<?= h($val('smtp_from')) ?>" placeholder="Boşsa SMTP kullanıcısı"></label><label>Gönderen adı<input name="smtp_from_name" value="<?= h($val('smtp_from_name', 'Messenger XP')) ?>"></label></div>
    <label><input type="checkbox" name="send_test" value="1" checked style="height:auto"> Kurulumdan sonra yönetici adresine test e-postası gönder</label>
  </fieldset>
  <fieldset><legend>4. Yönetici Hesabı</legend>
    <div class="row"><label>Kullanıcı adı<input name="ad_user" value="<?= h($val('ad_user', 'admin')) ?>" required></label><label>Görünen ad<input name="ad_name" value="<?= h($val('ad_name')) ?>"></label></div>
    <div class="row"><label>E-posta<input type="email" name="ad_email" value="<?= h($val('ad_email')) ?>" required></label><label>Parola (en az 8)<input type="password" name="ad_pass" required></label></div>
  </fieldset>
  <div style="text-align:right"><button class="btn" type="submit" <?= $checksOk ? '' : 'disabled' ?>>Kur &raquo;</button></div>
  </form>
<?php endif; ?>
</div></div></body></html>
