<?php
/* Messenger XP — yardımcı fonksiyonlar */

function db(): PDO
{
    static $pdo = null;
    global $CFG;
    if ($pdo) return $pdo;
    $d = $CFG['db'];
    $pdo = new PDO(
        'mysql:host=' . $d['host'] . ';port=' . (int)($d['port'] ?? 3306) . ';dbname=' . $d['name'] . ';charset=utf8mb4',
        $d['user'], $d['pass'],
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false]
    );
    $pdo->exec("SET time_zone = '+03:00'");
    return $pdo;
}

function q(string $sql, array $p = []): PDOStatement
{
    $s = db()->prepare($sql);
    $s->execute($p);
    return $s;
}

function e($s): string { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }

function base_url(string $p = ''): string
{
    global $CFG;
    return rtrim($CFG['base_url'], '/') . '/' . ltrim($p, '/');
}

function csrf_token(): string
{
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(16));
    return $_SESSION['csrf'];
}

function csrf_check(): void
{
    $t = $_SERVER['HTTP_X_CSRF'] ?? ($_POST['csrf'] ?? '');
    if (!is_string($t) || empty($_SESSION['csrf']) || !hash_equals($_SESSION['csrf'], $t)) {
        json_err('Güvenlik doğrulaması başarısız. Sayfayı yenileyip tekrar deneyin.', 419);
    }
}

function json_out(array $d, int $code = 200): void
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($d, JSON_UNESCAPED_UNICODE);
    exit;
}

function json_err(string $m, int $code = 400, ?string $errCode = null): void
{
    $d = ['ok' => false, 'error' => $m];
    if ($errCode) $d['code'] = $errCode;
    json_out($d, $code);
}

function input(): array
{
    static $in = null;
    if ($in !== null) return $in;
    $ct = $_SERVER['CONTENT_TYPE'] ?? '';
    if (stripos($ct, 'application/json') !== false) {
        $in = json_decode((string)file_get_contents('php://input'), true);
        if (!is_array($in)) $in = [];
    } else {
        $in = $_POST;
    }
    return $in;
}

function current_user(): ?array
{
    static $u = false;
    if ($u !== false) return $u;
    $u = null;
    if (!empty($_SESSION['uid'])) {
        $r = q('SELECT * FROM msn_users WHERE id=? AND is_active=1', [(int)$_SESSION['uid']])->fetch();
        if ($r) $u = $r;
    }
    return $u;
}

function client_ip(): string { return substr((string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'), 0, 45); }

function fmt_bytes($b): string
{
    $b = (float)$b;
    if ($b >= 1073741824) return number_format($b / 1073741824, 2, ',', '.') . ' GB';
    if ($b >= 1048576) return number_format($b / 1048576, 1, ',', '.') . ' MB';
    if ($b >= 1024) return number_format($b / 1024, 0, ',', '.') . ' KB';
    return (int)$b . ' bayt';
}

function ini_bytes($v): int
{
    $v = trim((string)$v);
    if ($v === '' || $v === '-1') return PHP_INT_MAX;
    $n = (int)$v;
    switch (strtolower(substr($v, -1))) {
        case 'g': $n *= 1024;
        case 'm': $n *= 1024;
        case 'k': $n *= 1024;
    }
    return $n;
}

function effective_max_upload(): int
{
    global $CFG;
    return (int)min((int)($CFG['max_upload'] ?? 52428800), ini_bytes(ini_get('upload_max_filesize')), ini_bytes(ini_get('post_max_size')));
}

function random_token(): string { return bin2hex(random_bytes(32)); }
function token_hash(string $t): string { return hash('sha256', $t); }

function storage_dir(int $uid): string
{
    $d = APP_ROOT . '/storage/u' . $uid;
    if (!is_dir($d)) @mkdir($d, 0755, true);
    return $d;
}

function file_path(array $f): string { return storage_dir((int)$f['user_id']) . '/' . $f['stored']; }

function user_usage(int $uid): int
{
    return (int)q('SELECT COALESCE(SUM(size),0) FROM msn_files WHERE user_id=?', [$uid])->fetchColumn();
}

function bin_count(int $uid): int
{
    return (int)q('SELECT COUNT(*) FROM msn_files WHERE user_id=? AND deleted_at IS NOT NULL', [$uid])->fetchColumn();
}

function usage_payload(int $uid): array
{
    $quota = (int)q('SELECT quota FROM msn_users WHERE id=?', [$uid])->fetchColumn();
    return ['used' => user_usage($uid), 'quota' => $quota, 'bin' => bin_count($uid)];
}

/** Veritabanı güncellemeleri (v1 → v2 → v3), her sürümde bir kez çalışır */
function ensure_schema(): void
{
    $flag = APP_ROOT . '/storage/.schema_v3';
    if (is_file($flag)) return;
    try {
        $has = q("SHOW COLUMNS FROM msn_files LIKE 'special'")->fetch();
        if (!$has) db()->exec('ALTER TABLE msn_files ADD COLUMN special VARCHAR(16) NULL AFTER stored');
        foreach (schema_v3() as $sql) db()->exec($sql);
        @file_put_contents($flag, date('c'));
    } catch (Throwable $e) {
        error_log('[msnxp] şema güncellemesi: ' . $e->getMessage());
    }
}

function schema_v3(): array
{
    $o = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    return [
        "CREATE TABLE IF NOT EXISTS msn_visits (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            vkey CHAR(32) NOT NULL,
            ip VARCHAR(45) NOT NULL,
            ua VARCHAR(255) NOT NULL DEFAULT '',
            first_at DATETIME NOT NULL,
            last_at DATETIME NOT NULL,
            pages INT UNSIGNED NOT NULL DEFAULT 1,
            user_id INT UNSIGNED NULL,
            reg_user_id INT UNSIGNED NULL,
            KEY k_vkey (vkey, last_at), KEY k_first (first_at), KEY k_ip (ip)
        ) $o",
        "CREATE TABLE IF NOT EXISTS msn_settings (
            k VARCHAR(40) NOT NULL PRIMARY KEY,
            v MEDIUMTEXT NOT NULL
        ) $o",
    ];
}

/* ---------- Ayarlar ---------- */
function setting_get(string $k, string $def = ''): string
{
    static $cache = [];
    if (array_key_exists($k, $cache)) return $cache[$k];
    try { $v = q('SELECT v FROM msn_settings WHERE k=?', [$k])->fetchColumn(); } catch (Throwable $e) { $v = false; }
    return $cache[$k] = ($v === false ? $def : (string)$v);
}
function setting_set(string $k, string $v): void
{
    q('INSERT INTO msn_settings (k,v) VALUES (?,?) ON DUPLICATE KEY UPDATE v=VALUES(v)', [$k, $v]);
}

/* ---------- Ziyaretçi sayacı ---------- */
function is_bot_ua(string $ua): bool
{
    return $ua === '' || (bool)preg_match('/bot|crawl|spider|slurp|preview|facebookexternalhit|curl|wget|python|headless|monitor|uptime/i', $ua);
}

/** Sayfa açılışında çağrılır: aynı tarayıcıdan 30 dk içindeki ziyareti sürdürür, yoksa yeni ziyaret açar */
function track_visit(?int $userId = null): void
{
    $ua = substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255);
    if (is_bot_ua($ua)) return;
    try {
        $vk = (string)($_COOKIE['msnxp_v'] ?? '');
        if (!preg_match('/^[a-f0-9]{32}$/', $vk)) {
            $vk = bin2hex(random_bytes(16));
            setcookie('msnxp_v', $vk, ['expires' => time() + 31536000, 'path' => '/', 'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off', 'httponly' => true, 'samesite' => 'Lax']);
        }
        $id = (int)q('SELECT id FROM msn_visits WHERE vkey=? AND last_at > NOW() - INTERVAL 30 MINUTE ORDER BY id DESC LIMIT 1', [$vk])->fetchColumn();
        if ($id) {
            q('UPDATE msn_visits SET last_at=NOW(), pages=pages+1, ip=?, user_id=COALESCE(?,user_id) WHERE id=?', [client_ip(), $userId, $id]);
        } else {
            q('INSERT INTO msn_visits (vkey,ip,ua,first_at,last_at,pages,user_id) VALUES (?,?,?,NOW(),NOW(),1,?)', [$vk, client_ip(), $ua, $userId]);
            $id = (int)db()->lastInsertId();
        }
        $_SESSION['visit_id'] = $id;
    } catch (Throwable $e) {
        error_log('[msnxp] sayaç: ' . $e->getMessage());
    }
}

/** Sayfa açıkken süreyi günceller (en fazla 50 sn'de bir yazar) */
function visit_heartbeat(?int $userId = null): void
{
    $id = (int)($_SESSION['visit_id'] ?? 0);
    if (!$id) return;
    try {
        q('UPDATE msn_visits SET last_at=NOW(), user_id=COALESCE(?,user_id) WHERE id=? AND last_at < NOW() - INTERVAL 50 SECOND', [$userId, $id]);
    } catch (Throwable $e) {}
}

function visit_mark(string $col, int $userId): void
{
    $id = (int)($_SESSION['visit_id'] ?? 0);
    if (!$id || !in_array($col, ['user_id', 'reg_user_id'], true)) return;
    try { q("UPDATE msn_visits SET $col=?, last_at=NOW() WHERE id=?", [$userId, $id]); } catch (Throwable $e) {}
}

/* ---------- Küfür filtresi ---------- */
const DEFAULT_BAD_WORDS = "# Her satıra bir kelime. Sonuna * konan kelime, ekleriyle birlikte yakalanır (ör. kelime* → kelimeler, kelimeyi).
# Yıldızsız kelimeler yalnızca tek başına yazıldığında yakalanır. # ile başlayan satırlar açıklamadır.
amk
amq
aq
amına*
amina*
amcık*
amcik*
orospu*
orosbu*
oç
oc
piç*
siktir*
sikerim*
sikeyim*
sikik*
sikim
sikiş*
sikis*
sikici*
yarrak*
yarak
yarağ*
yarram*
göt
götün*
götveren*
gotveren*
ibne*
kahpe*
kaltak*
pezevenk*
puşt*
pust*
şerefsiz*
serefsiz*
ananı*
ananın*
anani*
anasını*
avradını*
gavat*
dalyarak*
yavşak*
yavsak*
fuck*
motherfucker*
shit
bitch*
asshole*";

/** Tek karakteri karşılaştırma için sadeleştirir (her karakter tam olarak bir karaktere dönüşür) */
function norm_char(string $c): string
{
    static $map = ['I' => 'i', 'İ' => 'i', '0' => 'o', '1' => 'i', '3' => 'e', '4' => 'a', '@' => 'a', '$' => 's', '5' => 's', '7' => 't', '!' => 'i'];
    if (isset($map[$c])) return $map[$c];
    $l = mb_strtolower($c, 'UTF-8');
    return mb_strlen($l) === 1 ? $l : $c;
}

function profanity_regex(): ?string
{
    static $re = false;
    if ($re !== false) return $re;
    $re = null;
    if (setting_get('filter_on', '1') !== '1') return $re;
    $alts = [];
    foreach (preg_split('/\r?\n|,/', setting_get('bad_words', DEFAULT_BAD_WORDS)) as $w) {
        $w = trim($w);
        if ($w === '' || $w[0] === '#') continue;
        $prefix = substr($w, -1) === '*';
        $w = rtrim($w, '*');
        $chars = preg_split('//u', $w, -1, PREG_SPLIT_NO_EMPTY);
        if (!$chars) continue;
        $parts = [];
        foreach ($chars as $c) $parts[] = preg_quote(norm_char($c), '/') . '+';
        $alts[] = implode('[\s._\-*]{0,2}', $parts) . ($prefix ? '[\p{L}\p{N}]*' : '(?![\p{L}\p{N}])');
    }
    if ($alts) $re = '/(?<![\p{L}\p{N}])(?:' . implode('|', $alts) . ')/u';
    return $re;
}

/** Uygunsuz kelimeleri yıldızla maskeler */
function filter_text(string $s): string
{
    $re = profanity_regex();
    if (!$re || $s === '') return $s;
    $orig = preg_split('//u', $s, -1, PREG_SPLIT_NO_EMPTY);
    $ns = implode('', array_map('norm_char', $orig));
    if (!preg_match_all($re, $ns, $m, PREG_OFFSET_CAPTURE)) return $s;
    foreach ($m[0] as $hit) {
        $start = mb_strlen(substr($ns, 0, $hit[1]), 'UTF-8');
        $len = mb_strlen($hit[0], 'UTF-8');
        for ($i = $start; $i < $start + $len && $i < count($orig); $i++) {
            if (!preg_match('/\s/u', $orig[$i])) $orig[$i] = '*';
        }
    }
    return implode('', $orig);
}

function has_profanity(string $s): bool { return filter_text($s) !== $s; }

/** Kullanıcıyı tüm verileriyle siler */
function delete_user(int $id): void
{
    foreach (q('SELECT * FROM msn_files WHERE user_id=? AND is_folder=0 AND stored IS NOT NULL', [$id])->fetchAll() as $f) @unlink(file_path($f));
    $dir = APP_ROOT . '/storage/u' . $id;
    if (is_dir($dir)) { foreach (glob($dir . '/*') ?: [] as $x) @unlink($x); @rmdir($dir); }
    $av = q('SELECT avatar FROM msn_users WHERE id=?', [$id])->fetchColumn();
    if ($av) @unlink(APP_ROOT . '/storage/avatars/' . basename($av));
    q('DELETE FROM msn_files WHERE user_id=?', [$id]);
    q('DELETE FROM msn_messages WHERE from_id=? OR to_id=?', [$id, $id]);
    q('DELETE FROM msn_contacts WHERE user_id=? OR contact_id=?', [$id, $id]);
    q('DELETE FROM msn_requests WHERE from_id=? OR to_id=?', [$id, $id]);
    q('DELETE FROM msn_quota_requests WHERE user_id=?', [$id]);
    q('UPDATE msn_visits SET user_id=NULL WHERE user_id=?', [$id]);
    q('DELETE FROM msn_users WHERE id=?', [$id]);
}

/** Kullanıcının Masaüstü klasörünün kimliği (yoksa oluşturur) */
function desktop_folder_id(int $uid): int
{
    $id = (int)q("SELECT id FROM msn_files WHERE user_id=? AND special='desktop' LIMIT 1", [$uid])->fetchColumn();
    if (!$id) {
        q("INSERT INTO msn_files (user_id,parent_id,name,is_folder,size,special,created_at,updated_at) VALUES (?,NULL,'Masaüstü',1,0,'desktop',NOW(),NOW())", [$uid]);
        $id = (int)db()->lastInsertId();
    }
    q('UPDATE msn_files SET deleted_at=NULL WHERE id=?', [$id]);
    return $id;
}

/** Kullanıcıya gösterilen konum etiketi: Belgelerim\... veya Masaüstü\... */
function fs_path_label(int $uid, int $parentId): string
{
    $cr = $parentId ? fs_crumbs($uid, $parentId) : [];
    if ($cr && !empty($cr[0]['special'])) {
        array_shift($cr);
        return 'Masaüstü' . ($cr ? '\\' . implode('\\', array_column($cr, 'name')) : '');
    }
    return 'Belgelerim' . ($cr ? '\\' . implode('\\', array_column($cr, 'name')) : '');
}

function create_default_folders(int $uid): void
{
    desktop_folder_id($uid);
    foreach (['Resimlerim', 'Müziğim', 'Videolarım'] as $n) {
        $ex = q('SELECT id FROM msn_files WHERE user_id=? AND parent_id IS NULL AND name=? AND is_folder=1 AND special IS NULL AND deleted_at IS NULL', [$uid, $n])->fetch();
        if (!$ex) q('INSERT INTO msn_files (user_id,parent_id,name,is_folder,size,created_at,updated_at) VALUES (?,NULL,?,1,0,NOW(),NOW())', [$uid, $n]);
    }
    storage_dir($uid);
}

function sanitize_name(string $n): string
{
    $n = preg_replace('/[\\\\\/:*?"<>|\x00-\x1f]/u', '', $n);
    $n = preg_replace('/\s+/u', ' ', (string)$n);
    $n = trim((string)$n, " .\t");
    if (mb_strlen($n) > 150) $n = mb_substr($n, 0, 150);
    return $n;
}

function mime_of(string $name): string
{
    $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
    $m = [
        'txt' => 'text/plain', 'log' => 'text/plain', 'md' => 'text/plain', 'csv' => 'text/plain', 'ini' => 'text/plain', 'json' => 'text/plain',
        'xml' => 'text/plain', 'css' => 'text/plain', 'js' => 'text/plain', 'php' => 'text/plain', 'html' => 'text/plain', 'htm' => 'text/plain',
        'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'gif' => 'image/gif', 'webp' => 'image/webp', 'bmp' => 'image/bmp',
        'svg' => 'application/octet-stream',
        'mp3' => 'audio/mpeg', 'wav' => 'audio/wav', 'ogg' => 'audio/ogg', 'oga' => 'audio/ogg', 'm4a' => 'audio/mp4', 'aac' => 'audio/aac', 'flac' => 'audio/flac',
        'mp4' => 'video/mp4', 'm4v' => 'video/mp4', 'webm' => 'video/webm', 'ogv' => 'video/ogg', 'mov' => 'video/quicktime',
        'pdf' => 'application/pdf', 'zip' => 'application/zip', 'rar' => 'application/x-rar-compressed',
        'doc' => 'application/msword', 'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'xls' => 'application/vnd.ms-excel', 'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ];
    return $m[$ext] ?? 'application/octet-stream';
}

/** Dosyayı Range desteğiyle akıtır. Yalnızca güvenli türler satır içi açılır. */
function stream_file(string $path, string $name, string $mime, bool $inline): void
{
    if (!is_file($path)) { http_response_code(404); exit('Dosya bulunamadı'); }
    while (ob_get_level()) ob_end_clean();
    $size = filesize($path);
    $safe = (bool)preg_match('#^(image/(png|jpeg|gif|webp|bmp)|audio/|video/|text/plain)#', $mime);
    $inline = $inline && $safe;
    if ($mime === 'text/plain') $mime = 'text/plain; charset=utf-8';
    header('Content-Type: ' . ($inline ? $mime : 'application/octet-stream'));
    header('X-Content-Type-Options: nosniff');
    header("Content-Security-Policy: default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox");
    header('Accept-Ranges: bytes');
    header('Cache-Control: private, max-age=3600');
    $ascii = preg_replace('/[^\x20-\x7e]/', '_', str_replace('"', '', $name));
    header('Content-Disposition: ' . ($inline ? 'inline' : 'attachment') . '; filename="' . $ascii . '"; filename*=UTF-8\'\'' . rawurlencode($name));

    $start = 0; $end = $size - 1;
    if (isset($_SERVER['HTTP_RANGE']) && preg_match('/bytes=(\d*)-(\d*)/', $_SERVER['HTTP_RANGE'], $m)) {
        if ($m[1] === '' && $m[2] !== '') { $start = max(0, $size - (int)$m[2]); }
        else { $start = (int)$m[1]; if ($m[2] !== '') $end = min((int)$m[2], $size - 1); }
        if ($start > $end || $start >= $size) {
            http_response_code(416);
            header("Content-Range: bytes */$size");
            exit;
        }
        http_response_code(206);
        header("Content-Range: bytes $start-$end/$size");
    }
    header('Content-Length: ' . ($end - $start + 1));
    if ($_SERVER['REQUEST_METHOD'] === 'HEAD') exit;
    $fp = fopen($path, 'rb');
    fseek($fp, $start);
    $left = $end - $start + 1;
    @set_time_limit(0);
    while ($left > 0 && !feof($fp)) {
        $chunk = fread($fp, (int)min(65536, $left));
        if ($chunk === false) break;
        echo $chunk;
        $left -= strlen($chunk);
        flush();
    }
    fclose($fp);
    exit;
}

function default_avatar_url(): string
{
    foreach (['png', 'jpg', 'gif'] as $x) {
        if (is_file(APP_ROOT . '/assets/icons/avatar.' . $x)) return 'assets/icons/avatar.' . $x;
    }
    return 'assets/img/user.svg';
}

function avatar_url(array $u): string
{
    if (!empty($u['avatar'])) return 'api.php?a=avatar&id=' . (int)$u['id'] . '&v=' . substr(md5($u['avatar']), 0, 8);
    return default_avatar_url();
}

/** assets/icons/<ad>.png varsa onu, yoksa yerleşik SVG'yi kullanan CSS üretir. */
function icon_css(): string
{
    $css = '';
    foreach (glob(APP_ROOT . '/assets/img/*.svg') ?: [] as $svg) {
        $n = basename($svg, '.svg');
        $url = 'assets/img/' . $n . '.svg';
        foreach (['png', 'gif', 'ico', 'webp', 'svg'] as $x) {
            $p = APP_ROOT . '/assets/icons/' . $n . '.' . $x;
            if (is_file($p)) { $url = 'assets/icons/' . $n . '.' . $x . '?' . filemtime($p); break; }
        }
        $css .= '.ico-' . $n . '{background-image:url("' . $url . '")}';
    }
    return $css;
}

function sound_urls(): array
{
    $out = [];
    foreach (['startup', 'logoff', 'message', 'online', 'nudge', 'error', 'ding'] as $n) {
        foreach (['mp3', 'wav', 'ogg'] as $x) {
            if (is_file(APP_ROOT . '/assets/sounds/' . $n . '.' . $x)) { $out[$n] = 'assets/sounds/' . $n . '.' . $x; break; }
        }
    }
    return $out;
}

function wallpaper_list(): array
{
    $out = [];
    foreach (glob(APP_ROOT . '/assets/wallpapers/*') ?: [] as $f) {
        if (preg_match('/\.(jpe?g|png|gif|webp)$/i', $f)) $out[] = basename($f);
    }
    sort($out);
    return $out;
}

function valid_username(string $u): bool { return (bool)preg_match('/^[a-z0-9_.]{3,24}$/', $u); }

/* ---------- Dosya sistemi yardımcıları ---------- */

function fs_item(int $uid, int $id): ?array
{
    if ($id <= 0) return null;
    $r = q('SELECT * FROM msn_files WHERE id=? AND user_id=?', [$id, $uid])->fetch();
    return $r ?: null;
}

function fs_hidden(int $uid, array $f): bool
{
    if ($f['deleted_at']) return true;
    $p = (int)$f['parent_id']; $guard = 0;
    while ($p && $guard++ < 64) {
        $x = fs_item($uid, $p);
        if (!$x || $x['deleted_at']) return true;
        $p = (int)$x['parent_id'];
    }
    return false;
}

function fs_folder_ok(int $uid, int $id): bool
{
    if ($id === 0) return true;
    $f = fs_item($uid, $id);
    return $f && (int)$f['is_folder'] === 1 && !fs_hidden($uid, $f);
}

function fs_crumbs(int $uid, int $id): array
{
    $out = []; $guard = 0;
    while ($id && $guard++ < 64) {
        $x = fs_item($uid, $id);
        if (!$x) break;
        array_unshift($out, ['id' => (int)$x['id'], 'name' => $x['name'], 'special' => $x['special'] ?? null]);
        $id = (int)$x['parent_id'];
    }
    return $out;
}

function fs_unique_name(int $uid, int $parent, string $name, int $excludeId = 0): string
{
    $base = $name; $ext = '';
    if (preg_match('/^(.+?)(\.[^.\s]{1,10})$/u', $name, $m)) { $base = $m[1]; $ext = $m[2]; }
    $n = $name; $i = 1;
    while (true) {
        $p = [$uid];
        $sql = 'SELECT COUNT(*) FROM msn_files WHERE user_id=? AND ';
        if ($parent) { $sql .= 'parent_id=?'; $p[] = $parent; } else { $sql .= 'parent_id IS NULL'; }
        $sql .= ' AND name=? AND deleted_at IS NULL AND special IS NULL AND id<>?';
        $p[] = $n; $p[] = $excludeId;
        if (!(int)q($sql, $p)->fetchColumn()) return $n;
        $i++;
        $n = $base . ' (' . $i . ')' . $ext;
    }
}

function fs_out(array $r): array
{
    return [
        'id' => (int)$r['id'], 'name' => $r['name'], 'is_folder' => (int)$r['is_folder'], 'size' => (int)$r['size'],
        'mime' => $r['mime'], 'parent_id' => $r['parent_id'] === null ? 0 : (int)$r['parent_id'],
        'created' => $r['created_at'], 'modified' => $r['updated_at'],
    ];
}

function fs_descendant_ids(int $uid, int $id): array
{
    $all = []; $queue = [$id];
    while ($queue) {
        $cur = array_shift($queue);
        foreach (q('SELECT id FROM msn_files WHERE user_id=? AND parent_id=?', [$uid, $cur])->fetchAll(PDO::FETCH_COLUMN) as $c) {
            $all[] = (int)$c; $queue[] = (int)$c;
        }
    }
    return $all;
}

function fs_purge(int $uid, int $id): void
{
    $ids = array_merge([$id], fs_descendant_ids($uid, $id));
    foreach ($ids as $i) {
        $f = fs_item($uid, $i);
        if (!$f) continue;
        if (!$f['is_folder'] && $f['stored']) {
            // Paylaşılmış kopyalar bağımsız saklanır; fiziksel dosyayı silebiliriz
            @unlink(file_path($f));
        }
        q('DELETE FROM msn_files WHERE id=? AND user_id=?', [$i, $uid]);
    }
}

/* ---------- MSN yardımcıları ---------- */

function contacts_payload(int $uid): array
{
    $rows = q("SELECT u.id,u.email,u.display_name,u.personal_msg,u.status,u.avatar,c.blocked,
            (u.last_seen IS NOT NULL AND u.last_seen > NOW() - INTERVAL 45 SECOND) AS fresh,
            (SELECT COUNT(*) FROM msn_contacts r WHERE r.user_id=u.id AND r.contact_id=? AND r.blocked=0) AS mutual
        FROM msn_contacts c JOIN msn_users u ON u.id=c.contact_id
        WHERE c.user_id=? AND u.is_active=1 ORDER BY u.display_name", [$uid, $uid])->fetchAll();
    $out = [];
    foreach ($rows as $r) {
        $mutual = (int)$r['mutual'] > 0;
        $st = $r['status'];
        if (!(int)$r['fresh'] || !$mutual || (int)$r['blocked'] || $st === 'invisible' || $st === 'offline') $st = 'offline';
        $out[] = [
            'id' => (int)$r['id'], 'email' => $r['email'], 'display_name' => $r['display_name'],
            'personal_msg' => $mutual ? $r['personal_msg'] : '', 'status' => $st,
            'avatar' => $mutual ? avatar_url($r) : default_avatar_url(),
            'blocked' => (int)$r['blocked'], 'pending' => $mutual ? 0 : 1,
        ];
    }
    return $out;
}

function msg_out(array $m): array
{
    return [
        'id' => (int)$m['id'], 'from_id' => (int)$m['from_id'], 'to_id' => (int)$m['to_id'], 'kind' => $m['kind'],
        'body' => $m['body'], 'meta' => $m['meta'] ? json_decode($m['meta'], true) : null, 'ts' => (int)$m['ts'],
    ];
}

const MSG_COLS = 'id,from_id,to_id,kind,body,meta,UNIX_TIMESTAMP(created_at) AS ts';
const STATUSES = ['online', 'busy', 'brb', 'away', 'phone', 'lunch', 'invisible', 'offline'];
