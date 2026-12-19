<?php
/* Messenger XP — giriş / kayıt / aktivasyon / şifre sıfırlama uç noktası */
require __DIR__ . '/inc/boot.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') json_err('Geçersiz istek', 405);
csrf_check();
$in = input();
$a = (string)($_GET['a'] ?? '');

function send_activation(array $u): bool
{
    $tok = random_token();
    q('UPDATE msn_users SET act_token=? WHERE id=?', [token_hash($tok), $u['id']]);
    $url = base_url('activate.php?t=' . $tok);
    $html = mail_tpl('Hesabınızı etkinleştirin',
        '<p>Merhaba <b>' . e($u['display_name']) . '</b>,</p><p>Messenger XP hesabınız oluşturuldu. Oturum açabilmek için aşağıdaki bağlantıya tıklayarak hesabınızı etkinleştirin.</p>'
        . mail_button($url, 'Hesabımı etkinleştir') . '<p>Kullanıcı adınız: <b>' . e($u['username']) . '</b></p>');
    return smtp_send($u['email'], 'Messenger XP hesabınızı etkinleştirin', $html);
}

function too_many_attempts(): bool
{
    q('DELETE FROM msn_login_attempts WHERE created_at < NOW() - INTERVAL 1 DAY');
    return (int)q('SELECT COUNT(*) FROM msn_login_attempts WHERE ip=? AND created_at > NOW() - INTERVAL 15 MINUTE', [client_ip()])->fetchColumn() >= 10;
}

switch ($a) {

case 'login':
    if (too_many_attempts()) json_err('Çok fazla başarısız deneme yapıldı. Lütfen 15 dakika sonra tekrar deneyin.', 429);
    $login = strtolower(trim((string)($in['login'] ?? '')));
    $pass = (string)($in['password'] ?? '');
    if ($login === '' || $pass === '') json_err('Kullanıcı adı ve parola girin.');
    $u = q('SELECT * FROM msn_users WHERE username=? OR email=? LIMIT 1', [$login, $login])->fetch();
    if (!$u || !password_verify($pass, $u['pass_hash'])) {
        q('INSERT INTO msn_login_attempts (ip,created_at) VALUES (?,NOW())', [client_ip()]);
        usleep(400000);
        json_err('Kullanıcı adınızı veya parolanızı denetleyin ve yeniden yazın. Parolalarda büyük/küçük harf ayrımı vardır.');
    }
    if (!(int)$u['is_active']) json_err('Hesabınız henüz etkinleştirilmemiş. E-posta kutunuzdaki aktivasyon bağlantısına tıklayın.', 403, 'inactive');
    if (password_needs_rehash($u['pass_hash'], PASSWORD_DEFAULT)) {
        q('UPDATE msn_users SET pass_hash=? WHERE id=?', [password_hash($pass, PASSWORD_DEFAULT), $u['id']]);
    }
    q('DELETE FROM msn_login_attempts WHERE ip=?', [client_ip()]);
    session_regenerate_id(true);
    $_SESSION['uid'] = (int)$u['id'];
    visit_mark('user_id', (int)$u['id']);
    unset($_SESSION['csrf']);
    if ($u['status'] === 'offline') q("UPDATE msn_users SET status='online' WHERE id=?", [$u['id']]);
    q('UPDATE msn_users SET last_seen=NOW() WHERE id=?', [$u['id']]);
    json_out(['ok' => true, 'user' => ['username' => $u['username'], 'display_name' => $u['display_name']]]);

case 'register':
    $username = strtolower(trim((string)($in['username'] ?? '')));
    $email = strtolower(trim((string)($in['email'] ?? '')));
    $name = trim(strip_tags((string)($in['display_name'] ?? '')));
    $pass = (string)($in['password'] ?? '');
    $pass2 = (string)($in['password2'] ?? '');
    if (!valid_username($username)) json_err('Kullanıcı adı 3-24 karakter olmalı; yalnızca küçük harf, rakam, alt çizgi ve nokta kullanılabilir.');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 190) json_err('Geçerli bir e-posta adresi girin.');
    if (mb_strlen($pass) < 6) json_err('Parola en az 6 karakter olmalıdır.');
    if ($pass !== $pass2) json_err('Yazdığınız parolalar eşleşmiyor.');
    if (has_profanity($username)) json_err('Bu kullanıcı adı uygunsuz ifade içeriyor. Lütfen başka bir ad seçin.');
    if ($name === '') $name = $username;
    $name = filter_text($name);
    if (mb_strlen($name) > 64) $name = mb_substr($name, 0, 64);
    if (q('SELECT id FROM msn_users WHERE username=?', [$username])->fetch()) json_err('Bu kullanıcı adı zaten alınmış.');
    if (q('SELECT id FROM msn_users WHERE email=?', [$email])->fetch()) json_err('Bu e-posta adresiyle kayıtlı bir hesap var. Şifrenizi unuttuysanız sıfırlayabilirsiniz.');
    $quota = (int)($CFG['default_quota'] ?? 104857600);
    q('INSERT INTO msn_users (username,email,pass_hash,display_name,is_active,quota,created_at) VALUES (?,?,?,?,0,?,NOW())',
        [$username, $email, password_hash($pass, PASSWORD_DEFAULT), $name, $quota]);
    $id = (int)db()->lastInsertId();
    visit_mark('reg_user_id', $id);
    $u = q('SELECT * FROM msn_users WHERE id=?', [$id])->fetch();
    $sent = send_activation($u);
    json_out(['ok' => true, 'mail' => $sent, 'message' => $sent
        ? 'Hesabınız oluşturuldu! ' . $email . ' adresine bir aktivasyon bağlantısı gönderdik. Bağlantıya tıkladıktan sonra oturum açabilirsiniz.'
        : 'Hesabınız oluşturuldu ancak aktivasyon e-postası gönderilemedi. Lütfen site yöneticisiyle iletişime geçin.']);

case 'resend':
    $login = strtolower(trim((string)($in['login'] ?? '')));
    $u = q('SELECT * FROM msn_users WHERE (username=? OR email=?) AND is_active=0 LIMIT 1', [$login, $login])->fetch();
    if ($u) {
        if (!empty($_SESSION['resend_at']) && time() - $_SESSION['resend_at'] < 60) json_err('Lütfen bir dakika bekleyip tekrar deneyin.');
        $_SESSION['resend_at'] = time();
        send_activation($u);
    }
    json_out(['ok' => true, 'message' => 'Hesap etkin değilse aktivasyon e-postası yeniden gönderildi.']);

case 'forgot':
    $email = strtolower(trim((string)($in['email'] ?? '')));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) json_err('Geçerli bir e-posta adresi girin.');
    if (!empty($_SESSION['forgot_at']) && time() - $_SESSION['forgot_at'] < 60) json_err('Lütfen bir dakika bekleyip tekrar deneyin.');
    $_SESSION['forgot_at'] = time();
    $u = q('SELECT * FROM msn_users WHERE email=? AND is_active=1', [$email])->fetch();
    if ($u) {
        $tok = random_token();
        q('UPDATE msn_users SET reset_token=?, reset_expires=NOW() + INTERVAL 1 HOUR WHERE id=?', [token_hash($tok), $u['id']]);
        $html = mail_tpl('Parola sıfırlama', '<p>Merhaba <b>' . e($u['display_name']) . '</b>,</p><p>Parolanızı sıfırlamak için aşağıdaki bağlantıyı kullanın. Bağlantı 1 saat geçerlidir. Bu isteği siz yapmadıysanız e-postayı yok sayabilirsiniz.</p>'
            . mail_button(base_url('reset.php?t=' . $tok), 'Yeni parola belirle'));
        smtp_send($u['email'], 'Messenger XP parola sıfırlama', $html);
    }
    json_out(['ok' => true, 'message' => 'Bu adresle kayıtlı bir hesap varsa parola sıfırlama bağlantısı gönderildi.']);

case 'reset':
    $tok = (string)($in['token'] ?? '');
    $pass = (string)($in['password'] ?? '');
    if (mb_strlen($pass) < 6) json_err('Parola en az 6 karakter olmalıdır.');
    if ($pass !== (string)($in['password2'] ?? '')) json_err('Parolalar eşleşmiyor.');
    $u = q('SELECT id FROM msn_users WHERE reset_token=? AND reset_expires > NOW()', [token_hash($tok)])->fetch();
    if (!$u) json_err('Bağlantı geçersiz veya süresi dolmuş. Yeniden parola sıfırlama isteyin.');
    q('UPDATE msn_users SET pass_hash=?, reset_token=NULL, reset_expires=NULL WHERE id=?', [password_hash($pass, PASSWORD_DEFAULT), $u['id']]);
    json_out(['ok' => true, 'message' => 'Parolanız değiştirildi. Artık oturum açabilirsiniz.']);

default:
    json_err('Bilinmeyen işlem');
}
