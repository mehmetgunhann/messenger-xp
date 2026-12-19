<?php
/* Messenger XP — Internet Explorer için güvenli sayfa aracısı (v2)
 * Çerçeve içinde açılmayı reddeden siteleri (X-Frame-Options / frame-ancestors)
 * sunucu üzerinden getirip yalıtılmış (sandbox) olarak gösterir.
 * - Yalnızca oturum açmış kullanıcılar kullanabilir
 * - Yalnızca http/https; iç ağ / yerel IP adresleri engellenir (SSRF koruması)
 * - Gelen sayfa "sandbox" CSP ile sunulur: masaüstüne, çerezlere ve oturuma erişemez
 */
require __DIR__ . '/inc/boot.php';

function proxy_page(string $title, string $msg, string $url = ''): void
{
    http_response_code(200);
    header('Content-Type: text/html; charset=utf-8');
    header("Content-Security-Policy: sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox");
    $u = htmlspecialchars($url, ENT_QUOTES, 'UTF-8');
    echo '<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>' . e($title) . '</title><style>body{font:13px Tahoma,Verdana,sans-serif;margin:0;background:#fff;color:#000}'
        . '.w{max-width:640px;margin:40px auto;padding:0 20px}h1{font:bold 18px Tahoma;color:#1e3f96;border-bottom:1px solid #b9cef0;padding-bottom:8px}li{margin:4px 0}a{color:#0046d5}</style></head><body><div class="w">'
        . '<h1>' . e($title) . '</h1><p>' . $msg . '</p>'
        . ($u ? '<ul><li>Adresi doğru yazdığınızdan emin olun.</li><li>Sayfayı <a href="' . $u . '" target="_blank" rel="noopener">yeni sekmede açmayı</a> deneyin.</li></ul>' : '')
        . '</div></body></html>';
    exit;
}

if (!current_user()) proxy_page('Oturum kapalı', 'Bu sayfayı görüntülemek için yeniden oturum açın.');
if (!function_exists('curl_init')) proxy_page('Sayfa görüntülenemiyor', 'Sunucuda PHP cURL eklentisi etkin değil. cPanel &gt; PHP Seçici bölümünden <b>curl</b> eklentisini açın.');

// Basit hız sınırı: 10 dakikada 200 sayfa
$now = time();
$_SESSION['px'] = array_values(array_filter($_SESSION['px'] ?? [], function ($t) use ($now) { return $t > $now - 600; }));
if (count($_SESSION['px']) >= 200) proxy_page('Çok fazla istek', 'Kısa sürede çok fazla sayfa açtınız. Lütfen birkaç dakika bekleyin.');
$_SESSION['px'][] = $now;
session_write_close();

$url = trim((string)($_GET['u'] ?? ''));
if (!preg_match('#^https?://#i', $url)) $url = 'https://' . ltrim($url, '/');

function ip_public(string $ip): bool
{
    return (bool)filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE);
}

/** URL'yi doğrular, ana bilgisayarı genel bir IP'ye çözer. [host, port, ip] döner. */
function check_url(string $url): array
{
    $p = parse_url($url);
    if (!$p || empty($p['host']) || !in_array(strtolower($p['scheme'] ?? ''), ['http', 'https'], true)) throw new RuntimeException('Geçersiz adres.');
    if (isset($p['user']) || isset($p['pass'])) throw new RuntimeException('Bu adres biçimi desteklenmiyor.');
    $host = strtolower(trim($p['host'], '[]'));
    $port = (int)($p['port'] ?? (strtolower($p['scheme']) === 'https' ? 443 : 80));
    if (!in_array($port, [80, 443, 8080, 8443], true)) throw new RuntimeException('Bu bağlantı noktasına erişilemez.');
    if ($host === 'localhost' || substr($host, -6) === '.local' || substr($host, -9) === '.internal') throw new RuntimeException('Yerel adreslere erişilemez.');
    if (filter_var($host, FILTER_VALIDATE_IP)) {
        $ip = $host;
    } else {
        $ips = @gethostbynamel($host) ?: [];
        if (!$ips) throw new RuntimeException('Sunucu bulunamadı.');
        $ip = $ips[0];
    }
    if (!ip_public($ip)) throw new RuntimeException('Yerel ağ adreslerine erişilemez.');
    return [$host, $port, $ip];
}

$MAX = 8 * 1048576;
$body = ''; $ctype = ''; $code = 0; $final = $url;
try {
    for ($hop = 0; $hop < 6; $hop++) {
        [$host, $port, $ip] = check_url($final);
        $body = ''; $headers = [];
        $ch = curl_init($final);
        curl_setopt_array($ch, [
            CURLOPT_RESOLVE => [$host . ':' . $port . ':' . $ip], // DNS sabitleme (rebinding koruması)
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_CONNECTTIMEOUT => 8,
            CURLOPT_TIMEOUT => 20,
            CURLOPT_ENCODING => '',
            CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
            CURLOPT_HTTPHEADER => [
                'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                'Accept-Language: tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
            ],
            CURLOPT_USERAGENT => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
            CURLOPT_HEADERFUNCTION => function ($c, $line) use (&$headers) {
                $p = strpos($line, ':');
                if ($p !== false) $headers[strtolower(trim(substr($line, 0, $p)))] = trim(substr($line, $p + 1));
                return strlen($line);
            },
            CURLOPT_WRITEFUNCTION => function ($c, $chunk) use (&$body, $MAX) {
                $body .= $chunk;
                return strlen($body) > $MAX ? 0 : strlen($chunk);
            },
        ]);
        curl_exec($ch);
        $err = curl_errno($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        if ($err && strlen($body) <= $MAX) throw new RuntimeException('Sunucuya bağlanılamadı.');
        if (strlen($body) > $MAX) throw new RuntimeException('Sayfa çok büyük (8 MB üzeri).');
        if ($code >= 300 && $code < 400 && !empty($headers['location'])) {
            $final = resolve_url($final, $headers['location']);
            continue;
        }
        $ctype = $headers['content-type'] ?? 'text/html';
        break;
    }
} catch (RuntimeException $ex) {
    proxy_page('Sayfa görüntülenemiyor', e($ex->getMessage()), $url);
}

/** Göreli URL'yi mutlak yapar */
function resolve_url(string $base, string $rel): string
{
    if (preg_match('#^[a-z][a-z0-9+.-]*:#i', $rel)) return $rel;
    $b = parse_url($base);
    $origin = $b['scheme'] . '://' . $b['host'] . (isset($b['port']) ? ':' . $b['port'] : '');
    if (strpos($rel, '//') === 0) return $b['scheme'] . ':' . $rel;
    if (strpos($rel, '/') === 0) return $origin . $rel;
    $dir = preg_replace('#/[^/]*$#', '/', $b['path'] ?? '/');
    return $origin . $dir . $rel;
}

// Ortak başlıklar: yalıtılmış köken, kendi kökenimize erişim yok
header_remove('X-Frame-Options');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header('Cache-Control: private, max-age=120');

$isHtml = stripos($ctype, 'text/html') !== false || stripos($ctype, 'xhtml') !== false;
if (!$isHtml) {
    // HTML olmayan içerik (resim, PDF vb.): yalıtılmış olarak aynen aktar
    $safe = preg_match('#^(image/(png|jpeg|gif|webp|avif)|text/plain|application/pdf|video/|audio/)#i', $ctype) ? $ctype : 'application/octet-stream';
    header('Content-Type: ' . $safe);
    header('Content-Security-Policy: sandbox');
    if ($safe === 'application/octet-stream') {
        header('Content-Disposition: attachment; filename="' . preg_replace('/[^A-Za-z0-9._-]/', '_', basename(parse_url($final, PHP_URL_PATH) ?: 'dosya')) . '"');
    }
    echo $body;
    exit;
}

// Sayfanın kendi CSP / X-Frame-Options meta etiketlerini kaldır
$body = preg_replace('#<meta[^>]+http-equiv\s*=\s*["\']?(content-security-policy|x-frame-options|refresh)["\']?[^>]*>#i', '', $body);
$body = preg_replace('#<base\b[^>]*>#i', '', $body);

$finalJs = json_encode($final, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP);
$inject = '<base href="' . htmlspecialchars($final, ENT_QUOTES, 'UTF-8') . '">'
    . '<script>(function(){var U=' . $finalJs . ';'
    . 'function post(m){try{parent.postMessage(m,"*")}catch(e){}}'
    . 'function abs(h){try{return new URL(h,U).href}catch(e){return null}}'
    . 'document.addEventListener("click",function(e){if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey)return;var a=e.target.closest&&e.target.closest("a[href]");if(!a)return;var h=a.getAttribute("href");if(!h||h.charAt(0)==="#"||/^(javascript|mailto|tel):/i.test(h))return;var u=abs(h);if(!u||!/^https?:/i.test(u))return;e.preventDefault();post({ieNav:u});},true);'
    . 'document.addEventListener("submit",function(e){var f=e.target;if(!f||(f.method||"get").toLowerCase()!=="get")return;var u=abs(f.getAttribute("action")||U);if(!u)return;e.preventDefault();var q=new URLSearchParams(new FormData(f)).toString();var x=new URL(u);x.search=q;post({ieNav:x.href});},true);'
    . 'window.open=function(u){var x=abs(u);if(x)post({ieNav:x});return null};'
    . 'function t(){post({ieTitle:document.title,ieUrl:U})}if(document.readyState!=="loading")t();else document.addEventListener("DOMContentLoaded",t);'
    . '})();</script>';

if (preg_match('#<head\b[^>]*>#i', $body, $m, PREG_OFFSET_CAPTURE)) {
    $pos = $m[0][1] + strlen($m[0][0]);
    $body = substr($body, 0, $pos) . $inject . substr($body, $pos);
} else {
    $body = $inject . $body;
}

// Kendi kökenimizden sunulduğu için: kesinlikle yalıtılmış (allow-same-origin YOK)
header('Content-Type: ' . $ctype);
header('Content-Security-Policy: sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals');
header('X-Proxy-Url: ' . preg_replace('/[\r\n]/', '', $final));
echo $body;
