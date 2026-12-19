<?php
/* Messenger XP — JSON API (masaüstü, dosya sistemi, MSN) */
require __DIR__ . '/inc/boot.php';

$a = (string)($_GET['a'] ?? '');
$GET_OK = ['fs_get', 'fs_shared', 'avatar'];
$u = current_user();
if (!$u) {
    if (in_array($a, $GET_OK, true)) { http_response_code(401); exit; }
    json_err('Oturum süresi doldu. Lütfen yeniden oturum açın.', 401);
}
$uid = (int)$u['id'];
if (!in_array($a, $GET_OK, true)) {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') json_err('Geçersiz istek', 405);
    csrf_check();
}
if (!in_array($a, ['invite', 'change_password'], true)) session_write_close();
$in = input();
$MB = 1048576;

function pick_int(array $in, string $k): int { return (int)($in[$k] ?? 0); }

function relation(int $me, int $other): array
{
    $mine = q('SELECT blocked FROM msn_contacts WHERE user_id=? AND contact_id=?', [$me, $other])->fetch();
    $theirs = q('SELECT blocked FROM msn_contacts WHERE user_id=? AND contact_id=?', [$other, $me])->fetch();
    return [$mine ?: null, $theirs ?: null];
}

try {
switch ($a) {

/* ================== MSN ================== */

case 'poll':
    visit_heartbeat($uid);
    $since = (int)($in['since'] ?? -1);
    q('UPDATE msn_users SET last_seen=NOW() WHERE id=?', [$uid]);
    if ($since < 0) {
        $msgs = q('SELECT ' . MSG_COLS . ' FROM msn_messages WHERE to_id=? AND read_at IS NULL ORDER BY id LIMIT 300', [$uid])->fetchAll();
        $last = (int)q('SELECT GREATEST(COALESCE((SELECT MAX(id) FROM msn_messages WHERE to_id=?),0), COALESCE((SELECT MAX(id) FROM msn_messages WHERE from_id=?),0))', [$uid, $uid])->fetchColumn();
    } else {
        $msgs = q('SELECT ' . MSG_COLS . ' FROM msn_messages WHERE id>? AND (to_id=? OR from_id=?) ORDER BY id LIMIT 200', [$since, $uid, $uid])->fetchAll();
        $last = $msgs ? (int)end($msgs)['id'] : $since;
    }
    if ($msgs) q('UPDATE msn_messages SET read_at=NOW() WHERE to_id=? AND read_at IS NULL AND id<=?', [$uid, $last]);
    $requests = q('SELECT r.id, u.id AS from_id, u.email, u.display_name FROM msn_requests r JOIN msn_users u ON u.id=r.from_id WHERE r.to_id=? AND u.is_active=1', [$uid])->fetchAll();
    $typing = q('SELECT id FROM msn_users WHERE typing_to=? AND typing_at > NOW() - INTERVAL 6 SECOND', [$uid])->fetchAll(PDO::FETCH_COLUMN);
    $me = q('SELECT id,display_name,personal_msg,status,avatar,quota FROM msn_users WHERE id=?', [$uid])->fetch();
    json_out([
        'ok' => true,
        'me' => ['id' => $uid, 'display_name' => $me['display_name'], 'personal_msg' => $me['personal_msg'], 'status' => $me['status'], 'avatar' => avatar_url($me)],
        'contacts' => contacts_payload($uid),
        'requests' => array_map(function ($r) { return ['id' => (int)$r['id'], 'from_id' => (int)$r['from_id'], 'email' => $r['email'], 'display_name' => $r['display_name']]; }, $requests),
        'messages' => array_map('msg_out', $msgs),
        'last' => $last,
        'typing' => array_map('intval', $typing),
        'usage' => usage_payload($uid),
    ]);

case 'set_status':
    $s = (string)($in['status'] ?? '');
    if (!in_array($s, STATUSES, true)) json_err('Geçersiz durum');
    q('UPDATE msn_users SET status=?, last_seen=NOW() WHERE id=?', [$s, $uid]);
    json_out(['ok' => true, 'status' => $s]);

case 'set_profile':
    if (isset($in['display_name'])) {
        $n = filter_text(trim(strip_tags((string)$in['display_name'])));
        if ($n === '' || mb_strlen($n) > 64) json_err('Görünen ad 1-64 karakter olmalıdır.');
        q('UPDATE msn_users SET display_name=? WHERE id=?', [$n, $uid]);
    }
    if (isset($in['personal_msg'])) {
        $p = filter_text(trim(strip_tags((string)$in['personal_msg'])));
        if (mb_strlen($p) > 128) $p = mb_substr($p, 0, 128);
        q('UPDATE msn_users SET personal_msg=? WHERE id=?', [$p, $uid]);
    }
    $me = q('SELECT display_name,personal_msg FROM msn_users WHERE id=?', [$uid])->fetch();
    json_out(['ok' => true, 'me' => $me]);

case 'upload_avatar':
    $f = $_FILES['avatar'] ?? null;
    if (!$f || $f['error'] !== UPLOAD_ERR_OK) json_err('Resim yüklenemedi.');
    if ($f['size'] > 4 * $MB) json_err('Resim en fazla 4 MB olabilir.');
    $info = @getimagesize($f['tmp_name']);
    $types = [IMAGETYPE_JPEG => 'jpg', IMAGETYPE_PNG => 'png', IMAGETYPE_GIF => 'gif'];
    if (defined('IMAGETYPE_WEBP')) $types[IMAGETYPE_WEBP] = 'webp';
    if (!$info || !isset($types[$info[2]])) json_err('Lütfen JPG, PNG, GIF veya WEBP bir resim seçin.');
    $dir = APP_ROOT . '/storage/avatars';
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $fn = $uid . '_' . bin2hex(random_bytes(6));
    $done = false;
    if (function_exists('imagecreatetruecolor')) {
        $src = null;
        switch ($info[2]) {
            case IMAGETYPE_JPEG: $src = @imagecreatefromjpeg($f['tmp_name']); break;
            case IMAGETYPE_PNG: $src = @imagecreatefrompng($f['tmp_name']); break;
            case IMAGETYPE_GIF: $src = @imagecreatefromgif($f['tmp_name']); break;
            default: if (function_exists('imagecreatefromwebp')) $src = @imagecreatefromwebp($f['tmp_name']);
        }
        if ($src) {
            $w = imagesx($src); $h = imagesy($src); $s = min($w, $h);
            $dst = imagecreatetruecolor(128, 128);
            imagefill($dst, 0, 0, imagecolorallocate($dst, 255, 255, 255));
            imagecopyresampled($dst, $src, 0, 0, (int)(($w - $s) / 2), (int)(($h - $s) / 2), 128, 128, $s, $s);
            $fn .= '.jpg';
            $done = imagejpeg($dst, $dir . '/' . $fn, 88);
            imagedestroy($src); imagedestroy($dst);
        }
    }
    if (!$done) {
        if ($f['size'] > 1 * $MB) json_err('Sunucuda GD olmadığı için resim en fazla 1 MB olabilir.');
        $fn .= '.' . $types[$info[2]];
        if (!move_uploaded_file($f['tmp_name'], $dir . '/' . $fn)) json_err('Resim kaydedilemedi.');
    }
    if (!empty($u['avatar'])) @unlink($dir . '/' . basename($u['avatar']));
    q('UPDATE msn_users SET avatar=? WHERE id=?', [$fn, $uid]);
    json_out(['ok' => true, 'avatar' => avatar_url(['id' => $uid, 'avatar' => $fn])]);

case 'avatar':
    $id = (int)($_GET['id'] ?? 0);
    $r = q('SELECT avatar FROM msn_users WHERE id=?', [$id])->fetch();
    $p = $r && $r['avatar'] ? APP_ROOT . '/storage/avatars/' . basename($r['avatar']) : '';
    if (!$p || !is_file($p)) { header('Location: ' . default_avatar_url()); exit; }
    $ext = strtolower(pathinfo($p, PATHINFO_EXTENSION));
    $mm = ['jpg' => 'image/jpeg', 'png' => 'image/png', 'gif' => 'image/gif', 'webp' => 'image/webp'];
    header('Content-Type: ' . ($mm[$ext] ?? 'image/jpeg'));
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: private, max-age=86400');
    header('Content-Length: ' . filesize($p));
    readfile($p);
    exit;

case 'add_contact':
    $email = strtolower(trim((string)($in['email'] ?? '')));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) json_err('Geçerli bir e-posta adresi yazın (ör. ornek@alanadi.com).');
    $t = q('SELECT id,display_name,email FROM msn_users WHERE (email=? OR username=?) AND is_active=1', [$email, $email])->fetch();
    if (!$t) json_err('Bu e-posta adresiyle kayıtlı bir Messenger kullanıcısı bulunamadı.', 404, 'notfound');
    $tid = (int)$t['id'];
    if ($tid === $uid) json_err('Kendinizi kişi listenize ekleyemezsiniz.');
    q('INSERT INTO msn_contacts (user_id,contact_id,blocked,created_at) VALUES (?,?,0,NOW()) ON DUPLICATE KEY UPDATE blocked=0', [$uid, $tid]);
    q('DELETE FROM msn_requests WHERE from_id=? AND to_id=?', [$tid, $uid]); // karşı taraf zaten istemişse otomatik kabul
    $theirs = q('SELECT 1 FROM msn_contacts WHERE user_id=? AND contact_id=?', [$tid, $uid])->fetch();
    if (!$theirs) {
        q('INSERT IGNORE INTO msn_requests (from_id,to_id,created_at) VALUES (?,?,NOW())', [$uid, $tid]);
        $msg = $t['display_name'] . ' kişi listenize eklendi. Sizi onayladığında çevrimiçi durumunu görebilir ve sohbet edebilirsiniz.';
    } else {
        $msg = $t['display_name'] . ' kişi listenize eklendi.';
    }
    json_out(['ok' => true, 'message' => $msg]);

case 'respond_request':
    $rid = pick_int($in, 'id');
    $act = (string)($in['action'] ?? '');
    $r = q('SELECT * FROM msn_requests WHERE id=? AND to_id=?', [$rid, $uid])->fetch();
    if (!$r) json_out(['ok' => true]);
    $from = (int)$r['from_id'];
    if ($act === 'accept') {
        q('INSERT INTO msn_contacts (user_id,contact_id,blocked,created_at) VALUES (?,?,0,NOW()) ON DUPLICATE KEY UPDATE blocked=0', [$uid, $from]);
    } elseif ($act === 'block') {
        q('INSERT INTO msn_contacts (user_id,contact_id,blocked,created_at) VALUES (?,?,1,NOW()) ON DUPLICATE KEY UPDATE blocked=1', [$uid, $from]);
    }
    if ($act !== 'later') q('DELETE FROM msn_requests WHERE id=?', [$rid]);
    json_out(['ok' => true]);

case 'remove_contact':
    $cid = pick_int($in, 'id');
    q('DELETE FROM msn_contacts WHERE user_id=? AND contact_id=?', [$uid, $cid]);
    q('DELETE FROM msn_requests WHERE from_id=? AND to_id=?', [$uid, $cid]);
    json_out(['ok' => true]);

case 'block_contact':
    $cid = pick_int($in, 'id');
    $on = !empty($in['on']) ? 1 : 0;
    q('INSERT INTO msn_contacts (user_id,contact_id,blocked,created_at) VALUES (?,?,?,NOW()) ON DUPLICATE KEY UPDATE blocked=?', [$uid, $cid, $on, $on]);
    json_out(['ok' => true]);

case 'invite':
    $email = strtolower(trim((string)($in['email'] ?? '')));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) json_err('Geçerli bir e-posta adresi yazın.');
    $_SESSION['invites'] = array_values(array_filter($_SESSION['invites'] ?? [], function ($t) { return $t > time() - 86400; }));
    if (count($_SESSION['invites']) >= 10) json_err('Günlük davet sınırına ulaştınız.');
    $_SESSION['invites'][] = time();
    $html = mail_tpl('Messenger davetiyesi', '<p><b>' . e($u['display_name']) . '</b> (' . e($u['email']) . ') sizi Messenger XP\'de sohbet etmeye davet ediyor.</p>'
        . '<p>Ücretsiz hesap oluşturduktan sonra ' . e($u['email']) . ' adresini kişi listenize ekleyebilirsiniz.</p>' . mail_button(base_url('index.php?register=1'), 'Hesap oluştur'));
    $err = null;
    if (!smtp_send($email, $u['display_name'] . ' sizi Messenger XP\'ye davet ediyor', $html, $err)) json_err('Davet e-postası gönderilemedi.');
    json_out(['ok' => true, 'message' => $email . ' adresine davet gönderildi.']);

case 'send':
    $to = pick_int($in, 'to');
    $kind = (string)($in['kind'] ?? 'text');
    if (!in_array($kind, ['text', 'nudge', 'file'], true)) json_err('Geçersiz ileti türü');
    [$mine, $theirs] = relation($uid, $to);
    if (!$mine) json_err('Bu kişi kişi listenizde değil.');
    if ((int)$mine['blocked']) json_err('Engellediğiniz bir kişiye ileti gönderemezsiniz.');
    if (!$theirs) json_err('Bu kişi sizi henüz onaylamadı; şimdilik ileti gönderemezsiniz.');
    if ((int)$theirs['blocked']) json_err('İleti teslim edilemedi.');
    $flood = (int)q('SELECT COUNT(*) FROM msn_messages WHERE from_id=? AND created_at > NOW() - INTERVAL 10 SECOND', [$uid])->fetchColumn();
    if ($flood > 25) json_err('Çok hızlı ileti gönderiyorsunuz. Lütfen biraz bekleyin.');
    $body = ''; $meta = null;
    if ($kind === 'text') {
        $body = filter_text(trim((string)($in['body'] ?? '')));
        if ($body === '') json_err('İleti boş olamaz.');
        if (mb_strlen($body) > 2000) json_err('İleti en fazla 2000 karakter olabilir.');
        $color = preg_match('/^#[0-9a-f]{6}$/i', (string)($in['color'] ?? '')) ? strtolower($in['color']) : '#000000';
        $meta = json_encode(['color' => $color, 'bold' => !empty($in['bold']) ? 1 : 0]);
    } elseif ($kind === 'nudge') {
        $recent = (int)q("SELECT COUNT(*) FROM msn_messages WHERE from_id=? AND to_id=? AND kind='nudge' AND created_at > NOW() - INTERVAL 8 SECOND", [$uid, $to])->fetchColumn();
        if ($recent) json_err('Çok sık titreşim gönderemezsiniz.');
    } else {
        $f = q('SELECT * FROM msn_files WHERE id=? AND user_id=? AND is_folder=0 AND deleted_at IS NULL', [pick_int($in, 'file_id'), $uid])->fetch();
        if (!$f) json_err('Dosya bulunamadı.');
        $body = $f['name'];
        $meta = json_encode(['file_id' => (int)$f['id'], 'name' => $f['name'], 'size' => (int)$f['size']], JSON_UNESCAPED_UNICODE);
    }
    q('INSERT INTO msn_messages (from_id,to_id,kind,body,meta,created_at) VALUES (?,?,?,?,?,NOW())', [$uid, $to, $kind, $body, $meta]);
    $id = (int)db()->lastInsertId();
    q('UPDATE msn_users SET typing_to=NULL WHERE id=?', [$uid]);
    json_out(['ok' => true, 'message' => msg_out(q('SELECT ' . MSG_COLS . ' FROM msn_messages WHERE id=?', [$id])->fetch())]);

case 'typing':
    q('UPDATE msn_users SET typing_to=?, typing_at=NOW() WHERE id=?', [pick_int($in, 'to'), $uid]);
    json_out(['ok' => true]);

case 'history':
    $w = pick_int($in, 'with');
    $before = pick_int($in, 'before');
    $sql = 'SELECT ' . MSG_COLS . ' FROM msn_messages WHERE ((from_id=? AND to_id=?) OR (from_id=? AND to_id=?))' . ($before ? ' AND id<?' : '') . ' ORDER BY id DESC LIMIT 40';
    $p = [$uid, $w, $w, $uid];
    if ($before) $p[] = $before;
    $rows = array_reverse(q($sql, $p)->fetchAll());
    json_out(['ok' => true, 'messages' => array_map('msg_out', $rows)]);

/* ================== DOSYA SİSTEMİ ================== */

case 'usage':
    json_out(['ok' => true, 'usage' => usage_payload($uid)]);

case 'fs_list':
    $fid = pick_int($in, 'folder');
    if (!fs_folder_ok($uid, $fid)) json_err('Klasör bulunamadı veya silinmiş.', 404);
    $rows = $fid
        ? q('SELECT * FROM msn_files WHERE user_id=? AND parent_id=? AND deleted_at IS NULL ORDER BY is_folder DESC, name', [$uid, $fid])->fetchAll()
        : q('SELECT * FROM msn_files WHERE user_id=? AND parent_id IS NULL AND special IS NULL AND deleted_at IS NULL ORDER BY is_folder DESC, name', [$uid])->fetchAll();
    json_out(['ok' => true, 'items' => array_map('fs_out', $rows), 'crumbs' => fs_crumbs($uid, $fid), 'usage' => usage_payload($uid)]);

case 'fs_mkdir':
    $parent = pick_int($in, 'parent');
    if (!fs_folder_ok($uid, $parent)) json_err('Hedef klasör bulunamadı.');
    $name = sanitize_name((string)($in['name'] ?? 'Yeni Klasör')) ?: 'Yeni Klasör';
    $name = fs_unique_name($uid, $parent, $name);
    q('INSERT INTO msn_files (user_id,parent_id,name,is_folder,size,created_at,updated_at) VALUES (?,?,?,1,0,NOW(),NOW())', [$uid, $parent ?: null, $name]);
    json_out(['ok' => true, 'item' => fs_out(fs_item($uid, (int)db()->lastInsertId()))]);

case 'fs_upload':
    $parent = (int)($_POST['parent'] ?? 0);
    if (!fs_folder_ok($uid, $parent)) json_err('Hedef klasör bulunamadı.');
    if (empty($_FILES['files']) || !is_array($_FILES['files']['name'])) json_err('Dosya alınamadı. Dosya boyutu sunucu sınırını aşıyor olabilir (en fazla ' . fmt_bytes(effective_max_upload()) . ').');
    $F = $_FILES['files'];
    $used = user_usage($uid);
    $quota = (int)$u['quota'];
    $max = effective_max_upload();
    $saved = []; $errors = [];
    for ($i = 0, $n = count($F['name']); $i < $n; $i++) {
        $name = sanitize_name((string)$F['name'][$i]) ?: 'dosya';
        $size = (int)$F['size'][$i];
        if ($F['error'][$i] !== UPLOAD_ERR_OK) {
            $errors[] = $name . ': ' . (in_array($F['error'][$i], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) ? 'dosya çok büyük' : 'yükleme hatası (' . $F['error'][$i] . ')');
            continue;
        }
        if ($size > $max) { $errors[] = $name . ': dosya en fazla ' . fmt_bytes($max) . ' olabilir'; continue; }
        if ($used + $size > $quota) { $errors[] = $name . ': Yerel Disk (C:) üzerinde yeterli boş alan yok'; continue; }
        $stored = bin2hex(random_bytes(16));
        if (!move_uploaded_file($F['tmp_name'][$i], storage_dir($uid) . '/' . $stored)) { $errors[] = $name . ': kaydedilemedi'; continue; }
        $name = fs_unique_name($uid, $parent, $name);
        q('INSERT INTO msn_files (user_id,parent_id,name,is_folder,size,mime,stored,created_at,updated_at) VALUES (?,?,?,0,?,?,?,NOW(),NOW())',
            [$uid, $parent ?: null, $name, $size, mime_of($name), $stored]);
        $used += $size;
        $saved[] = fs_out(fs_item($uid, (int)db()->lastInsertId()));
    }
    json_out(['ok' => true, 'saved' => $saved, 'errors' => $errors, 'usage' => usage_payload($uid)]);

case 'fs_rename':
    $f = fs_item($uid, pick_int($in, 'id'));
    if (!$f || fs_hidden($uid, $f)) json_err('Öğe bulunamadı.');
    if (!empty($f['special'])) json_err('Bu bir sistem klasörüdür; silinemez veya yeniden adlandırılamaz.');
    $name = sanitize_name((string)($in['name'] ?? ''));
    if ($name === '') json_err('Dosya adı boş olamaz ve şu karakterleri içeremez: \\ / : * ? " < > |');
    $name = fs_unique_name($uid, (int)$f['parent_id'], $name, (int)$f['id']);
    q('UPDATE msn_files SET name=?, mime=IF(is_folder=1,mime,?), updated_at=NOW() WHERE id=?', [$name, mime_of($name), $f['id']]);
    json_out(['ok' => true, 'item' => fs_out(fs_item($uid, (int)$f['id']))]);

case 'fs_delete':
    $f = fs_item($uid, pick_int($in, 'id'));
    if (!$f || fs_hidden($uid, $f)) json_err('Öğe bulunamadı.');
    if (!empty($f['special'])) json_err('Bu bir sistem klasörüdür; silinemez veya yeniden adlandırılamaz.');
    q('UPDATE msn_files SET deleted_at=NOW() WHERE id=?', [$f['id']]);
    json_out(['ok' => true, 'usage' => usage_payload($uid)]);

case 'fs_bin':
    $rows = q('SELECT f.*, p.name AS parent_name FROM msn_files f LEFT JOIN msn_files p ON p.id=f.parent_id
        WHERE f.user_id=? AND f.deleted_at IS NOT NULL AND (f.parent_id IS NULL OR p.deleted_at IS NULL) ORDER BY f.deleted_at DESC', [$uid])->fetchAll();
    $items = [];
    foreach ($rows as $r) {
        $o = fs_out($r);
        $o['orig'] = fs_path_label($uid, (int)$r['parent_id']);
        $o['deleted'] = $r['deleted_at'];
        if ($r['is_folder']) {
            $o['size'] = (int)q('SELECT COALESCE(SUM(size),0) FROM msn_files WHERE user_id=? AND id IN (' . implode(',', array_merge([0], fs_descendant_ids($uid, (int)$r['id']))) . ')', [$uid])->fetchColumn();
        }
        $items[] = $o;
    }
    json_out(['ok' => true, 'items' => $items, 'usage' => usage_payload($uid)]);

case 'fs_restore':
    $f = fs_item($uid, pick_int($in, 'id'));
    if (!$f || !$f['deleted_at']) json_err('Öğe bulunamadı.');
    $parent = (int)$f['parent_id'];
    if ($parent && !fs_folder_ok($uid, $parent)) $parent = 0;
    $name = fs_unique_name($uid, $parent, $f['name'], (int)$f['id']);
    q('UPDATE msn_files SET deleted_at=NULL, parent_id=?, name=? WHERE id=?', [$parent ?: null, $name, $f['id']]);
    json_out(['ok' => true, 'usage' => usage_payload($uid)]);

case 'fs_purge':
    $f = fs_item($uid, pick_int($in, 'id'));
    if (!$f || !$f['deleted_at']) json_err('Öğe bulunamadı.');
    fs_purge($uid, (int)$f['id']);
    json_out(['ok' => true, 'usage' => usage_payload($uid)]);

case 'fs_empty':
    foreach (q('SELECT id FROM msn_files WHERE user_id=? AND deleted_at IS NOT NULL', [$uid])->fetchAll(PDO::FETCH_COLUMN) as $id) {
        if (fs_item($uid, (int)$id)) fs_purge($uid, (int)$id);
    }
    json_out(['ok' => true, 'usage' => usage_payload($uid)]);

case 'fs_get':
    $f = fs_item($uid, (int)($_GET['id'] ?? 0));
    if (!$f || $f['is_folder'] || fs_hidden($uid, $f)) { http_response_code(404); exit('Dosya bulunamadı'); }
    stream_file(file_path($f), $f['name'], $f['mime'] ?: mime_of($f['name']), empty($_GET['dl']));

case 'fs_shared':
    $m = q("SELECT * FROM msn_messages WHERE id=? AND kind='file' AND (to_id=? OR from_id=?)", [(int)($_GET['msg'] ?? 0), $uid, $uid])->fetch();
    $meta = $m ? json_decode((string)$m['meta'], true) : null;
    $f = $meta ? q('SELECT * FROM msn_files WHERE id=? AND user_id=? AND is_folder=0', [(int)$meta['file_id'], (int)$m['from_id']])->fetch() : null;
    if (!$f || !is_file(file_path($f))) { http_response_code(404); header('Content-Type: text/plain; charset=utf-8'); exit('Dosya artık mevcut değil.'); }
    stream_file(file_path($f), $f['name'], $f['mime'] ?: mime_of($f['name']), empty($_GET['dl']));

case 'fs_save_shared':
    $m = q("SELECT * FROM msn_messages WHERE id=? AND kind='file' AND to_id=?", [pick_int($in, 'msg'), $uid])->fetch();
    $meta = $m ? json_decode((string)$m['meta'], true) : null;
    $f = $meta ? q('SELECT * FROM msn_files WHERE id=? AND user_id=? AND is_folder=0', [(int)$meta['file_id'], (int)$m['from_id']])->fetch() : null;
    if (!$f || !is_file(file_path($f))) json_err('Gönderen bu dosyayı silmiş; dosya artık mevcut değil.');
    if (user_usage($uid) + (int)$f['size'] > (int)$u['quota']) json_err('Yerel Disk (C:) üzerinde yeterli boş alan yok.', 400, 'quota');
    $folder = q("SELECT id FROM msn_files WHERE user_id=? AND parent_id IS NULL AND name='Alınan Dosyalarım' AND is_folder=1 AND deleted_at IS NULL", [$uid])->fetchColumn();
    if (!$folder) {
        q("INSERT INTO msn_files (user_id,parent_id,name,is_folder,size,created_at,updated_at) VALUES (?,NULL,'Alınan Dosyalarım',1,0,NOW(),NOW())", [$uid]);
        $folder = db()->lastInsertId();
    }
    $folder = (int)$folder;
    $stored = bin2hex(random_bytes(16));
    if (!@copy(file_path($f), storage_dir($uid) . '/' . $stored)) json_err('Dosya kopyalanamadı.');
    $name = fs_unique_name($uid, $folder, $f['name']);
    q('INSERT INTO msn_files (user_id,parent_id,name,is_folder,size,mime,stored,created_at,updated_at) VALUES (?,?,?,0,?,?,?,NOW(),NOW())',
        [$uid, $folder, $name, (int)$f['size'], $f['mime'], $stored]);
    json_out(['ok' => true, 'item' => fs_out(fs_item($uid, (int)db()->lastInsertId())), 'folder' => $folder, 'usage' => usage_payload($uid)]);

case 'fs_read_text':
    $f = fs_item($uid, pick_int($in, 'id'));
    if (!$f || $f['is_folder'] || fs_hidden($uid, $f)) json_err('Dosya bulunamadı.');
    if ((int)$f['size'] > 2 * $MB) json_err('Bu dosya Not Defteri\'nde açılamayacak kadar büyük.');
    $c = (string)@file_get_contents(file_path($f));
    if (!mb_check_encoding($c, 'UTF-8')) $c = mb_convert_encoding($c, 'UTF-8', 'Windows-1254');
    json_out(['ok' => true, 'content' => $c, 'item' => fs_out($f)]);

case 'fs_save_text':
    $content = (string)($in['content'] ?? '');
    $len = strlen($content);
    if ($len > 2 * $MB) json_err('Metin en fazla 2 MB olabilir.');
    $used = user_usage($uid);
    if (!empty($in['id'])) {
        $f = fs_item($uid, pick_int($in, 'id'));
        if (!$f || $f['is_folder'] || fs_hidden($uid, $f)) json_err('Dosya bulunamadı.');
        if ($used - (int)$f['size'] + $len > (int)$u['quota']) json_err('Yerel Disk (C:) üzerinde yeterli boş alan yok.');
        if (file_put_contents(file_path($f), $content) === false) json_err('Dosya yazılamadı.');
        q('UPDATE msn_files SET size=?, updated_at=NOW() WHERE id=?', [$len, $f['id']]);
        $id = (int)$f['id'];
    } else {
        $parent = pick_int($in, 'parent');
        if (!fs_folder_ok($uid, $parent)) json_err('Hedef klasör bulunamadı.');
        $name = sanitize_name((string)($in['name'] ?? '')) ?: 'Adsız.txt';
        if (!preg_match('/\.[a-z0-9]{1,6}$/i', $name)) $name .= '.txt';
        if ($used + $len > (int)$u['quota']) json_err('Yerel Disk (C:) üzerinde yeterli boş alan yok.');
        $name = fs_unique_name($uid, $parent, $name);
        $stored = bin2hex(random_bytes(16));
        if (file_put_contents(storage_dir($uid) . '/' . $stored, $content) === false) json_err('Dosya yazılamadı.');
        q('INSERT INTO msn_files (user_id,parent_id,name,is_folder,size,mime,stored,created_at,updated_at) VALUES (?,?,?,0,?,?,?,NOW(),NOW())',
            [$uid, $parent ?: null, $name, $len, mime_of($name), $stored]);
        $id = (int)db()->lastInsertId();
    }
    json_out(['ok' => true, 'item' => fs_out(fs_item($uid, $id)), 'usage' => usage_payload($uid)]);

case 'fs_media':
    $rows = q("SELECT * FROM msn_files WHERE user_id=? AND is_folder=0 AND deleted_at IS NULL AND (mime LIKE 'audio/%' OR mime LIKE 'video/%') ORDER BY name", [$uid])->fetchAll();
    $items = [];
    foreach ($rows as $r) if (!fs_hidden($uid, $r)) $items[] = fs_out($r);
    json_out(['ok' => true, 'items' => $items]);

case 'fs_search':
    $qq = trim((string)($in['q'] ?? ''));
    if (mb_strlen($qq) < 1) json_out(['ok' => true, 'items' => []]);
    $like = '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $qq) . '%';
    $rows = q('SELECT * FROM msn_files WHERE user_id=? AND deleted_at IS NULL AND special IS NULL AND name LIKE ? ORDER BY is_folder DESC, name LIMIT 100', [$uid, $like])->fetchAll();
    $items = [];
    foreach ($rows as $r) {
        if (fs_hidden($uid, $r)) continue;
        $o = fs_out($r);
        $o['path'] = fs_path_label($uid, (int)$r['parent_id']);
        $items[] = $o;
    }
    json_out(['ok' => true, 'items' => $items]);

/* ================== AYARLAR ================== */

case 'set_wallpaper':
    $v = (string)($in['value'] ?? '');
    $okv = false;
    if (preg_match('/^color:#[0-9a-f]{6}$/i', $v)) $okv = true;
    elseif (preg_match('/^server:(.+)$/', $v, $m) && in_array($m[1], wallpaper_list(), true)) $okv = true;
    elseif (preg_match('/^file:(\d+)$/', $v, $m)) {
        $f = fs_item($uid, (int)$m[1]);
        $okv = $f && !$f['is_folder'] && strpos((string)$f['mime'], 'image/') === 0;
    }
    if (!$okv) json_err('Geçersiz arka plan.');
    q('UPDATE msn_users SET wallpaper=? WHERE id=?', [$v, $uid]);
    json_out(['ok' => true, 'value' => $v]);

case 'server_wallpapers':
    json_out(['ok' => true, 'items' => wallpaper_list()]);

case 'set_sound':
    q('UPDATE msn_users SET sound_on=? WHERE id=?', [!empty($in['on']) ? 1 : 0, $uid]);
    json_out(['ok' => true]);

case 'change_password':
    if (!password_verify((string)($in['old'] ?? ''), $u['pass_hash'])) json_err('Geçerli parolanız yanlış.');
    $new = (string)($in['new'] ?? '');
    if (mb_strlen($new) < 6) json_err('Yeni parola en az 6 karakter olmalıdır.');
    q('UPDATE msn_users SET pass_hash=? WHERE id=?', [password_hash($new, PASSWORD_DEFAULT), $uid]);
    session_regenerate_id(true);
    json_out(['ok' => true, 'message' => 'Parolanız değiştirildi.']);

case 'quota_request':
    $pkg = null;
    foreach ($CFG['packages'] ?? [] as $p) if ($p['id'] === ($in['pkg'] ?? '')) $pkg = $p;
    if (!$pkg) json_err('Paket bulunamadı.');
    if ((int)q("SELECT COUNT(*) FROM msn_quota_requests WHERE user_id=? AND status='pending'", [$uid])->fetchColumn() >= 3) json_err('Bekleyen talepleriniz var. Lütfen yönetici onayını bekleyin.');
    q('INSERT INTO msn_quota_requests (user_id,pkg,label,bytes,price,status,created_at) VALUES (?,?,?,?,?,?,NOW())',
        [$uid, $pkg['id'], $pkg['label'], (int)$pkg['bytes'], (string)($pkg['price'] ?? ''), 'pending']);
    if (!empty($CFG['admin_email'])) {
        smtp_send($CFG['admin_email'], 'Ek kapasite talebi: ' . $u['username'],
            mail_tpl('Ek kapasite talebi', '<p><b>' . e($u['display_name']) . '</b> (' . e($u['email']) . ') <b>' . e($pkg['label']) . '</b> ek kapasite talep etti.</p>'
                . mail_button(base_url('admin.php'), 'Yönetim panelini aç')));
    }
    json_out(['ok' => true, 'message' => $pkg['label'] . ' ek kapasite talebiniz alındı. Yönetici onayından sonra diskinize eklenecek.']);

case 'quota_requests':
    $rows = q('SELECT id,label,price,status,created_at,handled_at FROM msn_quota_requests WHERE user_id=? ORDER BY id DESC LIMIT 20', [$uid])->fetchAll();
    json_out(['ok' => true, 'items' => $rows]);

case 'ping':
    json_out(['ok' => true, 't' => microtime(true)]);

default:
    json_err('Bilinmeyen işlem');
}
} catch (Throwable $ex) {
    error_log('[msnxp] ' . $a . ': ' . $ex->getMessage() . ' @' . $ex->getFile() . ':' . $ex->getLine());
    json_err('Sunucu hatası oluştu. Lütfen tekrar deneyin.', 500);
}
