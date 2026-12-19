<?php
/* Messenger XP — Yönetim Paneli (v3) */
require __DIR__ . '/inc/boot.php';
$MB = 1048576;
$flash = '';
$err = '';

/* ---------- Yönetici girişi ---------- */
if (($_POST['act'] ?? '') === 'login') {
    if (!hash_equals(csrf_token(), (string)($_POST['csrf'] ?? ''))) exit('Güvenlik doğrulaması başarısız.');
    $cnt = (int)q('SELECT COUNT(*) FROM msn_login_attempts WHERE ip=? AND created_at > NOW() - INTERVAL 15 MINUTE', [client_ip()])->fetchColumn();
    $login = strtolower(trim((string)($_POST['login'] ?? '')));
    $r = $cnt < 10 ? q('SELECT * FROM msn_users WHERE (username=? OR email=?) AND is_active=1 AND is_admin=1 LIMIT 1', [$login, $login])->fetch() : null;
    if ($r && password_verify((string)($_POST['password'] ?? ''), $r['pass_hash'])) {
        session_regenerate_id(true);
        $_SESSION['uid'] = (int)$r['id'];
        unset($_SESSION['csrf']);
        header('Location: admin.php');
        exit;
    }
    q('INSERT INTO msn_login_attempts (ip,created_at) VALUES (?,NOW())', [client_ip()]);
    usleep(400000);
    $err = $cnt >= 10 ? 'Çok fazla başarısız deneme. 15 dakika sonra tekrar deneyin.' : 'Kullanıcı adı / parola hatalı veya yönetici yetkiniz yok.';
}
if (($_GET['p'] ?? '') === 'logout') {
    $_SESSION = [];
    session_destroy();
    header('Location: admin.php');
    exit;
}

$u = current_user();
$tok = csrf_token();

function page_head(string $title): void
{ ?><!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title><?= e($title) ?> — Messenger XP Yönetim</title><link rel="stylesheet" href="assets/css/xp.css?<?= APP_VERSION ?>"><link rel="stylesheet" href="assets/css/admin.css?<?= APP_VERSION ?>"><style><?= icon_css() ?></style></head><body class="adm-body"><?php }

if (!$u || !(int)$u['is_admin']) {
    page_head('Giriş'); ?>
<div class="window adm-login"><div class="title-bar"><span class="ico ico-lock s16"></span><div class="title-bar-text">Yönetim Paneli — Giriş</div></div>
<div class="window-body"><form method="post" class="adm-form">
  <div class="adm-lhead"><span class="ico ico-lock s48"></span><div><b>Messenger XP Yönetim Paneli</b><br><small>Yalnızca yönetici hesapları giriş yapabilir.</small></div></div>
  <?php if ($err): ?><div class="adm-err"><?= e($err) ?></div><?php endif; ?>
  <?php if ($u && !(int)$u['is_admin']): ?><div class="adm-err">Oturum açtığınız hesabın yönetici yetkisi yok.</div><?php endif; ?>
  <input type="hidden" name="csrf" value="<?= e($tok) ?>"><input type="hidden" name="act" value="login">
  <label>Kullanıcı adı veya e-posta<input name="login" required autocomplete="username"></label>
  <label>Parola<input type="password" name="password" required autocomplete="current-password"></label>
  <div><button class="xbtn def">Giriş yap</button> <a href="index.php">Ana ekrana dön</a></div>
</form></div></div></body></html><?php
    exit;
}

/* ---------- İşlemler ---------- */
$uid = (int)$u['id'];
$p = (string)($_GET['p'] ?? 'visits');
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!hash_equals($tok, (string)($_POST['csrf'] ?? ''))) exit('Güvenlik doğrulaması başarısız. Sayfayı yenileyin.');
    $act = (string)($_POST['act'] ?? '');
    $id = (int)($_POST['id'] ?? 0);
    switch ($act) {
        case 'toggle':
            if ($id === $uid) { $flash = 'Kendi hesabınızı pasifleştiremezsiniz.'; break; }
            $on = (int)q('SELECT is_active FROM msn_users WHERE id=?', [$id])->fetchColumn();
            q('UPDATE msn_users SET is_active=?, act_token=NULL, last_seen=IF(?=0,NULL,last_seen) WHERE id=?', [$on ? 0 : 1, $on ? 0 : 1, $id]);
            if (!$on) create_default_folders($id);
            $flash = $on ? 'Hesap pasifleştirildi.' : 'Hesap etkinleştirildi.';
            break;
        case 'delete':
            if ($id === $uid) { $flash = 'Kendi hesabınızı silemezsiniz.'; break; }
            $name = q('SELECT username FROM msn_users WHERE id=?', [$id])->fetchColumn();
            if ($name !== false) { delete_user($id); $flash = '"' . $name . '" kullanıcısı ve tüm verileri silindi.'; }
            break;
        case 'save_user':
            $username = strtolower(trim((string)$_POST['username']));
            $email = strtolower(trim((string)$_POST['email']));
            $dn = trim(strip_tags((string)$_POST['display_name']));
            $mbq = max(1, (int)$_POST['quota_mb']);
            if (!valid_username($username)) { $err = 'Kullanıcı adı 3-24 karakter olmalı (a-z, 0-9, _ .).'; $p = 'edit'; break; }
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) { $err = 'E-posta adresi geçersiz.'; $p = 'edit'; break; }
            if (q('SELECT id FROM msn_users WHERE (username=? OR email=?) AND id<>?', [$username, $email, $id])->fetch()) { $err = 'Bu kullanıcı adı veya e-posta başka bir hesapta kullanılıyor.'; $p = 'edit'; break; }
            $isAdmin = $id === $uid ? 1 : (!empty($_POST['is_admin']) ? 1 : 0);
            q('UPDATE msn_users SET username=?, email=?, display_name=?, quota=?, is_admin=? WHERE id=?', [$username, $email, $dn !== '' ? mb_substr($dn, 0, 64) : $username, $mbq * $MB, $isAdmin, $id]);
            $np = (string)($_POST['new_password'] ?? '');
            if ($np !== '') {
                if (mb_strlen($np) < 6) { $err = 'Yeni parola en az 6 karakter olmalı. Diğer bilgiler kaydedildi.'; $p = 'edit'; break; }
                q('UPDATE msn_users SET pass_hash=? WHERE id=?', [password_hash($np, PASSWORD_DEFAULT), $id]);
            }
            $flash = 'Kullanıcı bilgileri kaydedildi' . ($np !== '' ? ' ve parola değiştirildi.' : '.');
            $p = 'users';
            break;
        case 'approve':
        case 'reject':
            $r = q("SELECT r.*, u.email, u.display_name FROM msn_quota_requests r JOIN msn_users u ON u.id=r.user_id WHERE r.id=? AND r.status='pending'", [$id])->fetch();
            if ($r) {
                if ($act === 'approve') {
                    q('UPDATE msn_users SET quota=quota+? WHERE id=?', [(int)$r['bytes'], $r['user_id']]);
                    q("UPDATE msn_quota_requests SET status='approved', handled_at=NOW() WHERE id=?", [$id]);
                    smtp_send($r['email'], 'Ek kapasiteniz tanımlandı', mail_tpl('Ek kapasite', '<p>Merhaba <b>' . e($r['display_name']) . '</b>,</p><p><b>' . e($r['label']) . '</b> ek kapasite talebiniz onaylandı ve Yerel Disk (C:) alanınıza eklendi.</p>'));
                    $flash = 'Talep onaylandı, kapasite eklendi.';
                } else {
                    q("UPDATE msn_quota_requests SET status='rejected', handled_at=NOW() WHERE id=?", [$id]);
                    $flash = 'Talep reddedildi.';
                }
            }
            break;
        case 'filter':
            setting_set('filter_on', !empty($_POST['filter_on']) ? '1' : '0');
            setting_set('bad_words', str_replace("\r\n", "\n", (string)($_POST['bad_words'] ?? '')));
            $flash = 'Küfür filtresi ayarları kaydedildi.';
            break;
        case 'filter_reset':
            setting_set('bad_words', DEFAULT_BAD_WORDS);
            $flash = 'Kelime listesi varsayılana döndürüldü.';
            break;
        case 'visits_clear':
            db()->exec('TRUNCATE TABLE msn_visits');
            $flash = 'Sayaç sıfırlandı.';
            break;
    }
}

/* ---------- Yardımcılar ---------- */
function form_btn(string $act, int $id, string $label, string $tok, string $cls = '', string $confirm = '', string $icon = ''): string
{
    return '<form method="post" class="inl"' . ($confirm ? ' onsubmit="return confirm(\'' . e($confirm) . '\')"' : '') . '><input type="hidden" name="csrf" value="' . e($tok) . '"><input type="hidden" name="act" value="' . $act . '"><input type="hidden" name="id" value="' . $id . '">'
        . '<button class="xbtn sm ' . $cls . '">' . ($icon ? '<span class="ico ico-' . $icon . ' s16"></span>' : '') . e($label) . '</button></form>';
}
function device(string $ua): string
{
    $os = preg_match('/Android/i', $ua) ? 'Android' : (preg_match('/iPhone|iPad|iPod/i', $ua) ? 'iOS' : (preg_match('/Windows/i', $ua) ? 'Windows' : (preg_match('/Mac OS X|Macintosh/i', $ua) ? 'macOS' : (preg_match('/Linux/i', $ua) ? 'Linux' : '?'))));
    $br = preg_match('/Edg\//', $ua) ? 'Edge' : (preg_match('/OPR\/|Opera/', $ua) ? 'Opera' : (preg_match('/SamsungBrowser/', $ua) ? 'Samsung' : (preg_match('/Firefox\//', $ua) ? 'Firefox' : (preg_match('/Chrome\//', $ua) ? 'Chrome' : (preg_match('/Safari\//', $ua) ? 'Safari' : '?')))));
    $mob = preg_match('/Mobile|Android|iPhone|iPad/i', $ua) ? '📱' : '💻';
    return $mob . ' ' . $br . ' / ' . $os;
}
function dur(int $s): string
{
    if ($s < 60) return $s . ' sn';
    $m = intdiv($s, 60);
    return $m < 60 ? $m . ' dk ' . ($s % 60) . ' sn' : intdiv($m, 60) . ' sa ' . ($m % 60) . ' dk';
}

$pending = (int)q("SELECT COUNT(*) FROM msn_quota_requests WHERE status='pending'")->fetchColumn();
$onlineNow = (int)q('SELECT COUNT(*) FROM msn_visits WHERE last_at > NOW() - INTERVAL 2 MINUTE')->fetchColumn();
$menu = [
    'visits' => ['counter', 'Sayaç', $onlineNow ? $onlineNow . ' sitede' : ''],
    'users' => ['user', 'Kullanıcılar', (string)q('SELECT COUNT(*) FROM msn_users')->fetchColumn()],
    'quota' => ['storage', 'Kapasite Talepleri', $pending ? (string)$pending : ''],
    'filter' => ['block', 'Küfür Filtresi', setting_get('filter_on', '1') === '1' ? 'açık' : 'kapalı'],
];
$active = $p === 'edit' ? 'users' : $p;
page_head($menu[$active][1] ?? 'Yönetim');
?>
<div class="adm">
  <aside class="adm-side">
    <div class="adm-brand"><span class="ico ico-msn s32"></span><div><b>Messenger XP</b><small>Yönetim Paneli <?= APP_VERSION ?></small></div></div>
    <div class="tp-group"><div class="tp-head">Yönetim</div><div class="tp-body">
      <?php foreach ($menu as $k => $m): ?>
        <a class="adm-link<?= $active === $k ? ' on' : '' ?>" href="admin.php?p=<?= $k ?>"><span class="ico ico-<?= $m[0] === 'counter' ? 'network' : $m[0] ?> s16"></span><span><?= e($m[1]) ?></span><?php if ($m[2] !== ''): ?><i><?= e($m[2]) ?></i><?php endif; ?></a>
      <?php endforeach; ?>
    </div></div>
    <div class="tp-group"><div class="tp-head">Diğer</div><div class="tp-body">
      <a class="adm-link" href="desktop.php"><span class="ico ico-display s16"></span><span>Masaüstüne dön</span></a>
      <a class="adm-link" href="admin.php?p=logout"><span class="ico ico-logoff s16"></span><span>Çıkış</span></a>
    </div></div>
    <div class="adm-me">Oturum: <b><?= e($u['username']) ?></b></div>
  </aside>
  <main class="adm-main">
  <?php if ($flash): ?><div class="adm-flash"><?= e($flash) ?></div><?php endif; ?>
  <?php if ($err): ?><div class="adm-err"><?= e($err) ?></div><?php endif; ?>

<?php
/* ================= SAYAÇ ================= */
if ($active === 'visits'):
    $range = (string)($_GET['r'] ?? 'today');
    $where = ['today' => 'first_at >= CURDATE()', '7' => 'first_at >= NOW() - INTERVAL 7 DAY', '30' => 'first_at >= NOW() - INTERVAL 30 DAY', 'all' => '1=1'][$range] ?? 'first_at >= CURDATE()';
    $only = (string)($_GET['f'] ?? '');
    $w2 = $where . ($only === 'reg' ? ' AND v.reg_user_id IS NOT NULL' : ($only === 'online' ? ' AND v.last_at > NOW() - INTERVAL 2 MINUTE' : ''));
    $st = q("SELECT COUNT(*) AS visits, COUNT(DISTINCT ip) AS ips, COALESCE(AVG(TIMESTAMPDIFF(SECOND, first_at, last_at)),0) AS avgsec,
        SUM(reg_user_id IS NOT NULL) AS regs, SUM(user_id IS NOT NULL) AS logged FROM msn_visits WHERE $where")->fetch();
    $pg = max(1, (int)($_GET['pg'] ?? 1));
    $per = 50;
    $total = (int)q("SELECT COUNT(*) FROM msn_visits v WHERE $w2")->fetchColumn();
    $rows = q("SELECT v.*, TIMESTAMPDIFF(SECOND, v.first_at, v.last_at) AS secs, (v.last_at > NOW() - INTERVAL 2 MINUTE) AS live,
        ru.username AS reg_name, lu.username AS login_name
        FROM msn_visits v LEFT JOIN msn_users ru ON ru.id=v.reg_user_id LEFT JOIN msn_users lu ON lu.id=v.user_id
        WHERE $w2 ORDER BY v.last_at DESC LIMIT $per OFFSET " . (($pg - 1) * $per))->fetchAll();
    $conv = $st['visits'] ? round($st['regs'] / $st['visits'] * 100, 1) : 0;
    $qs = function ($extra) use ($range, $only) { return 'admin.php?' . http_build_query(array_merge(['p' => 'visits', 'r' => $range, 'f' => $only], $extra)); };
?>
  <h1>Sayaç <small><?= e(preg_replace('#^https?://#', '', rtrim($CFG['base_url'] ?? '', '/'))) ?> ziyaretleri</small></h1>
  <div class="adm-tabs">
    <?php foreach (['today' => 'Bugün', '7' => 'Son 7 gün', '30' => 'Son 30 gün', 'all' => 'Tümü'] as $k => $l): ?>
      <a class="<?= $range === $k ? 'on' : '' ?>" href="<?= e($qs(['r' => $k, 'pg' => 1])) ?>"><?= $l ?></a>
    <?php endforeach; ?>
    <span class="sp"></span>
    <a class="<?= $only === '' ? 'on' : '' ?>" href="<?= e($qs(['f' => '', 'pg' => 1])) ?>">Tüm ziyaretler</a>
    <a class="<?= $only === 'online' ? 'on' : '' ?>" href="<?= e($qs(['f' => 'online', 'pg' => 1])) ?>">Şu an sitede</a>
    <a class="<?= $only === 'reg' ? 'on' : '' ?>" href="<?= e($qs(['f' => 'reg', 'pg' => 1])) ?>">Kayıt olanlar</a>
  </div>
  <div class="adm-stats">
    <div><span>Ziyaret</span><b><?= (int)$st['visits'] ?></b></div>
    <div><span>Tekil IP</span><b><?= (int)$st['ips'] ?></b></div>
    <div class="live"><span>Şu an sitede</span><b><?= $onlineNow ?></b></div>
    <div><span>Ort. kalma süresi</span><b><?= dur((int)$st['avgsec']) ?></b></div>
    <div><span>Hesap oluşturan</span><b><?= (int)$st['regs'] ?></b></div>
    <div><span>Kayıt oranı</span><b>%<?= str_replace('.', ',', (string)$conv) ?></b></div>
    <div><span>Giriş yapan ziyaret</span><b><?= (int)$st['logged'] ?></b></div>
  </div>
  <div class="adm-tablewrap"><table class="adm-t">
    <tr><th>IP adresi</th><th>Giriş zamanı</th><th>Son görülme</th><th>Kaldığı süre</th><th>Sayfa</th><th>Kullanıcı oluşturdu mu?</th><th>Giriş yapan</th><th>Cihaz</th></tr>
    <?php if (!$rows): ?><tr><td colspan="8" class="empty">Bu aralıkta ziyaret yok.</td></tr><?php endif; ?>
    <?php foreach ($rows as $r): ?>
    <tr>
      <td><?= $r['live'] ? '<span class="dot" title="Şu an sitede"></span>' : '' ?><code><?= e($r['ip']) ?></code></td>
      <td><?= e(date('d.m.Y H:i', strtotime($r['first_at']))) ?></td>
      <td><?= e(date('H:i:s', strtotime($r['last_at']))) ?></td>
      <td><b><?= round($r['secs'] / 60, 1) ?> dk</b><br><small><?= dur((int)$r['secs']) ?></small></td>
      <td><?= (int)$r['pages'] ?></td>
      <td><?= $r['reg_user_id'] ? '<span class="yes">✔ Evet</span> — ' . e($r['reg_name'] ?? '(silinmiş)') : '<span class="no">Hayır</span>' ?></td>
      <td><?= $r['login_name'] ? e($r['login_name']) : '—' ?></td>
      <td title="<?= e($r['ua']) ?>"><?= e(device($r['ua'])) ?></td>
    </tr>
    <?php endforeach; ?>
  </table></div>
  <div class="adm-pager">
    <span><?= $total ?> kayıt</span>
    <?php if ($pg > 1): ?><a class="xbtn sm" href="<?= e($qs(['pg' => $pg - 1])) ?>">« Önceki</a><?php endif; ?>
    <?php if ($pg * $per < $total): ?><a class="xbtn sm" href="<?= e($qs(['pg' => $pg + 1])) ?>">Sonraki »</a><?php endif; ?>
    <span class="sp"></span>
    <?= form_btn('visits_clear', 0, 'Sayacı sıfırla', $tok, '', 'Tüm ziyaret kayıtları silinecek. Emin misiniz?', 'delete') ?>
  </div>
  <p class="adm-note">Ziyaret: aynı tarayıcıdan 30 dakikadan uzun ara verilmeden yapılan gezinme. Kalma süresi, sayfa açık kaldığı sürece dakikada bir güncellenir. Arama motoru botları sayılmaz.</p>

<?php
/* ================= KULLANICILAR ================= */
elseif ($active === 'users' && $p !== 'edit'):
    $s = trim((string)($_GET['s'] ?? ''));
    $params = [];
    $w = '1=1';
    if ($s !== '') { $w = '(u.username LIKE ? OR u.email LIKE ? OR u.display_name LIKE ?)'; $params = array_fill(0, 3, '%' . $s . '%'); }
    $users = q("SELECT u.*, (SELECT COALESCE(SUM(size),0) FROM msn_files f WHERE f.user_id=u.id) AS used,
        (u.last_seen IS NOT NULL AND u.last_seen > NOW() - INTERVAL 45 SECOND) AS online
        FROM msn_users u WHERE $w ORDER BY u.id DESC LIMIT 500", $params)->fetchAll();
?>
  <h1>Kullanıcılar <small><?= count($users) ?> hesap</small></h1>
  <form class="adm-search" method="get"><input type="hidden" name="p" value="users"><input type="search" name="s" value="<?= e($s) ?>" placeholder="Kullanıcı adı, e-posta veya ad ara..."><button class="xbtn sm">Ara</button></form>
  <div class="adm-tablewrap"><table class="adm-t">
    <tr><th class="act">İşlemler</th><th>Kullanıcı adı</th><th>E-posta</th><th>Parola</th><th>Durum</th><th>Disk</th><th>Kayıt</th></tr>
    <?php if (!$users): ?><tr><td colspan="7" class="empty">Kullanıcı bulunamadı.</td></tr><?php endif; ?>
    <?php foreach ($users as $r): $self = (int)$r['id'] === $uid; ?>
    <tr class="<?= $r['is_active'] ? '' : 'off' ?>">
      <td class="act">
        <?= $self ? '<button class="xbtn sm" disabled><span class="ico ico-delete s16"></span>Sil</button>' : form_btn('delete', (int)$r['id'], 'Sil', $tok, 'danger', '"' . $r['username'] . '" kullanıcısı; dosyaları, mesajları ve kişileriyle birlikte KALICI olarak silinecek. Emin misiniz?', 'delete') ?>
        <a class="xbtn sm" href="admin.php?p=edit&amp;id=<?= (int)$r['id'] ?>"><span class="ico ico-rename s16"></span>Düzenle</a>
        <?= $self ? '<button class="xbtn sm" disabled>Aktif</button>' : form_btn('toggle', (int)$r['id'], $r['is_active'] ? 'Aktif' : 'Pasif', $tok, $r['is_active'] ? 'on' : 'offb', '', $r['is_active'] ? '' : '') ?>
      </td>
      <td><b><?= e($r['username']) ?></b><?= $r['is_admin'] ? ' <span class="tag">yönetici</span>' : '' ?><br><small><?= e($r['display_name']) ?></small></td>
      <td><?= e($r['email']) ?></td>
      <td><span class="pw" title="Parolalar şifreli saklanır, görüntülenemez. Düzenle'den yeni parola atayabilirsiniz.">•••••••• <small>şifreli</small></span></td>
      <td><?= !$r['is_active'] ? '<span class="no">' . ($r['act_token'] ? 'E-posta onayı bekliyor' : 'Pasif') . '</span>' : ($r['online'] ? '<span class="yes">● Çevrimiçi</span>' : 'Çevrimdışı') ?></td>
      <td><?= fmt_bytes($r['used']) ?> / <?= fmt_bytes($r['quota']) ?></td>
      <td><?= e(date('d.m.Y H:i', strtotime($r['created_at']))) ?></td>
    </tr>
    <?php endforeach; ?>
  </table></div>
  <p class="adm-note">Aktif/Pasif düğmesi hesabın durumunu gösterir; tıklayınca değiştirir. Pasif hesaplar oturum açamaz. Parolalar güvenlik gereği geri çözülemez biçimde (bcrypt) saklanır; unutulan parola için Düzenle'den yeni parola atayın.</p>

<?php
/* ================= KULLANICI DÜZENLE ================= */
elseif ($p === 'edit'):
    $eid = (int)($_GET['id'] ?? ($_POST['id'] ?? 0));
    $r = q('SELECT * FROM msn_users WHERE id=?', [$eid])->fetch();
    if (!$r): ?><div class="adm-err">Kullanıcı bulunamadı.</div><?php else: ?>
  <h1>Kullanıcıyı düzenle <small><?= e($r['username']) ?></small></h1>
  <form method="post" class="adm-form wide">
    <input type="hidden" name="csrf" value="<?= e($tok) ?>"><input type="hidden" name="act" value="save_user"><input type="hidden" name="id" value="<?= (int)$r['id'] ?>">
    <div class="row"><label>Kullanıcı adı<input name="username" value="<?= e($r['username']) ?>" required></label><label>E-posta<input type="email" name="email" value="<?= e($r['email']) ?>" required></label></div>
    <div class="row"><label>Görünen ad<input name="display_name" value="<?= e($r['display_name']) ?>"></label><label>Disk kotası (MB)<input type="number" min="1" name="quota_mb" value="<?= (int)round($r['quota'] / $MB) ?>"></label></div>
    <div class="row"><label>Yeni parola <small>(değiştirmek istemiyorsanız boş bırakın)</small><input type="text" name="new_password" autocomplete="new-password" minlength="6" placeholder="En az 6 karakter"></label>
      <label class="chk"><input type="checkbox" name="is_admin" value="1" <?= $r['is_admin'] ? 'checked' : '' ?> <?= (int)$r['id'] === $uid ? 'disabled' : '' ?>> Yönetici yetkisi</label></div>
    <p class="adm-note">Kayıt: <?= e($r['created_at']) ?> • Durum: <?= $r['is_active'] ? 'Aktif' : 'Pasif' ?> • Kullanılan disk: <?= fmt_bytes(user_usage((int)$r['id'])) ?></p>
    <div><button class="xbtn def">Kaydet</button> <a class="xbtn" href="admin.php?p=users">İptal</a></div>
  </form>
  <?php endif; ?>

<?php
/* ================= KAPASİTE TALEPLERİ ================= */
elseif ($active === 'quota'):
    $reqs = q("SELECT r.*, u.username, u.email FROM msn_quota_requests r JOIN msn_users u ON u.id=r.user_id ORDER BY (r.status='pending') DESC, r.id DESC LIMIT 200")->fetchAll();
?>
  <h1>Kapasite Talepleri</h1>
  <div class="adm-tablewrap"><table class="adm-t">
    <tr><th class="act">İşlem</th><th>Kullanıcı</th><th>Paket</th><th>Fiyat</th><th>Durum</th><th>Tarih</th></tr>
    <?php if (!$reqs): ?><tr><td colspan="6" class="empty">Talep yok.</td></tr><?php endif; ?>
    <?php foreach ($reqs as $r): ?>
    <tr><td class="act"><?= $r['status'] === 'pending' ? form_btn('approve', (int)$r['id'], 'Onayla', $tok, 'on') . form_btn('reject', (int)$r['id'], 'Reddet', $tok, 'danger') : '—' ?></td>
      <td><?= e($r['username']) ?><br><small><?= e($r['email']) ?></small></td><td><?= e($r['label']) ?></td><td><?= e($r['price']) ?></td>
      <td class="st-<?= e($r['status']) ?>"><?= ['pending' => 'Bekliyor', 'approved' => 'Onaylandı', 'rejected' => 'Reddedildi'][$r['status']] ?? e($r['status']) ?></td><td><?= e($r['created_at']) ?></td></tr>
    <?php endforeach; ?>
  </table></div>

<?php
/* ================= KÜFÜR FİLTRESİ ================= */
elseif ($active === 'filter'):
    $test = (string)($_GET['t'] ?? '');
?>
  <h1>Küfür Filtresi</h1>
  <form method="post" class="adm-form wide">
    <input type="hidden" name="csrf" value="<?= e($tok) ?>"><input type="hidden" name="act" value="filter">
    <label class="chk"><input type="checkbox" name="filter_on" value="1" <?= setting_get('filter_on', '1') === '1' ? 'checked' : '' ?>> Filtre açık</label>
    <p class="adm-note">Filtre; sohbet iletilerinde, görünen adlarda ve kişisel iletilerde uygunsuz kelimeleri <b>****</b> ile gizler, uygunsuz kullanıcı adıyla kayıt olunmasını engeller.
      Büyük/küçük harf, harf tekrarı (kelimeeee), araya nokta/boşluk koyma (k.e.l.i.m.e) ve rakamla yazma (k3l1m3) denemelerini de yakalar.</p>
    <label>Yasaklı kelimeler <small>(her satıra bir kelime; sonuna <b>*</b> eklerseniz ekleriyle birlikte yakalanır)</small>
      <textarea name="bad_words" rows="18" spellcheck="false"><?= e(setting_get('bad_words', DEFAULT_BAD_WORDS)) ?></textarea></label>
    <div><button class="xbtn def">Kaydet</button></div>
  </form>
  <div class="adm-inline"><?= form_btn('filter_reset', 0, 'Varsayılan listeye dön', $tok, '', 'Kelime listesi varsayılana döndürülecek. Emin misiniz?') ?></div>
  <form class="adm-search" method="get" style="margin-top:14px"><input type="hidden" name="p" value="filter"><input name="t" value="<?= e($test) ?>" placeholder="Filtreyi denemek için bir cümle yazın"><button class="xbtn sm">Dene</button></form>
  <?php if ($test !== ''): ?><div class="adm-flash">Sonuç: <b><?= e(filter_text($test)) ?></b></div><?php endif; ?>
<?php endif; ?>
  </main>
</div>
</body></html>
