<?php
/* Messenger XP — bağımsız SMTP istemcisi (SSL 465 / STARTTLS 587 / şifresiz) */

function smtp_send(string $to, string $subject, string $html, ?string &$error = null): bool
{
    global $CFG;
    $s = $CFG['smtp'] ?? [];
    $fromAddr = $s['from'] ?: ($s['user'] ?? 'noreply@localhost');
    $fromName = $s['from_name'] ?? 'Messenger XP';

    $encSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';
    $encFrom = '=?UTF-8?B?' . base64_encode($fromName) . '?= <' . $fromAddr . '>';
    $host = parse_url($CFG['base_url'] ?? 'http://localhost', PHP_URL_HOST) ?: 'localhost';

    $headers = [
        'Date: ' . date('r'),
        'From: ' . $encFrom,
        'To: <' . $to . '>',
        'Subject: ' . $encSubject,
        'Message-ID: <' . bin2hex(random_bytes(12)) . '@' . $host . '>',
        'MIME-Version: 1.0',
        'Content-Type: text/html; charset=UTF-8',
        'Content-Transfer-Encoding: base64',
    ];
    $body = rtrim(chunk_split(base64_encode($html), 76, "\r\n"));

    // SMTP tanımlı değilse PHP mail() ile dene
    if (empty($s['host'])) {
        $h = $headers;
        $h = array_filter($h, function ($l) { return stripos($l, 'To:') !== 0 && stripos($l, 'Subject:') !== 0; });
        $ok = @mail($to, $encSubject, $body, implode("\r\n", $h));
        if (!$ok) $error = 'mail() başarısız (SMTP ayarlanmamış)';
        return $ok;
    }

    $secure = $s['secure'] ?? 'ssl';
    $port = (int)($s['port'] ?? 465);
    $verify = !empty($s['verify']);
    $ctx = stream_context_create(['ssl' => [
        'verify_peer' => $verify, 'verify_peer_name' => $verify, 'allow_self_signed' => !$verify,
    ]]);
    $remote = ($secure === 'ssl' ? 'ssl://' : 'tcp://') . $s['host'] . ':' . $port;
    $fp = @stream_socket_client($remote, $errno, $errstr, 15, STREAM_CLIENT_CONNECT, $ctx);
    if (!$fp) {
        $error = "SMTP bağlantısı kurulamadı: $errstr ($errno)";
        error_log('[msnxp] ' . $error);
        return false;
    }
    stream_set_timeout($fp, 20);

    $read = function () use ($fp) {
        $data = '';
        while (($line = fgets($fp, 1024)) !== false) {
            $data .= $line;
            if (strlen($line) < 4 || $line[3] === ' ') break;
        }
        return $data;
    };
    $cmd = function ($c, $expect) use ($fp, $read) {
        if ($c !== null) fwrite($fp, $c . "\r\n");
        $r = $read();
        $code = (int)substr($r, 0, 3);
        if (!in_array($code, (array)$expect, true)) {
            $shown = ($c !== null && stripos($c, 'AUTH') === false && strlen($c) < 80) ? $c : '(komut)';
            throw new RuntimeException("SMTP hatası: $shown -> " . trim($r));
        }
        return $r;
    };

    try {
        $cmd(null, 220);
        $cmd('EHLO ' . $host, 250);
        if ($secure === 'tls') {
            $cmd('STARTTLS', 220);
            $method = STREAM_CRYPTO_METHOD_TLS_CLIENT;
            if (defined('STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT')) $method |= STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT;
            if (defined('STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT')) $method |= STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT;
            if (!stream_socket_enable_crypto($fp, true, $method)) throw new RuntimeException('STARTTLS başlatılamadı');
            $cmd('EHLO ' . $host, 250);
        }
        if (($s['user'] ?? '') !== '') {
            $cmd('AUTH LOGIN', 334);
            $cmd(base64_encode($s['user']), 334);
            $cmd(base64_encode((string)$s['pass']), 235);
        }
        $cmd('MAIL FROM:<' . $fromAddr . '>', 250);
        $cmd('RCPT TO:<' . $to . '>', [250, 251]);
        $cmd('DATA', 354);
        fwrite($fp, implode("\r\n", $headers) . "\r\n\r\n" . $body . "\r\n.\r\n");
        $cmd(null, 250);
        try { $cmd('QUIT', 221); } catch (Throwable $e) {}
        fclose($fp);
        return true;
    } catch (Throwable $e) {
        $error = $e->getMessage();
        error_log('[msnxp] ' . $error);
        @fclose($fp);
        return false;
    }
}

/** XP mavi başlıklı basit e-posta şablonu */
function mail_tpl(string $title, string $contentHtml): string
{
    global $CFG;
    $site = htmlspecialchars($CFG['site_name'] ?? 'Messenger XP', ENT_QUOTES, 'UTF-8');
    $t = htmlspecialchars($title, ENT_QUOTES, 'UTF-8');
    return '<!DOCTYPE html><html><body style="margin:0;background:#5a7edc;font-family:Tahoma,Verdana,sans-serif">'
        . '<table width="100%" cellpadding="0" cellspacing="0" style="padding:30px 10px"><tr><td align="center">'
        . '<table width="520" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ece9d8;border:3px solid #0054e3;border-radius:8px 8px 0 0">'
        . '<tr><td style="background:#0058ee;background:linear-gradient(#0997ff,#0053ee 10%,#0050ee 40%,#0066ff 90%,#003dd7);color:#fff;font:bold 14px Trebuchet MS,Tahoma;padding:7px 10px">' . $site . ' — ' . $t . '</td></tr>'
        . '<tr><td style="padding:20px 22px;font-size:13px;color:#000;line-height:1.55">' . $contentHtml . '</td></tr>'
        . '</table><div style="color:#dfe8ff;font-size:11px;margin-top:10px">' . $site . '</div></td></tr></table></body></html>';
}

function mail_button(string $url, string $label): string
{
    $u = htmlspecialchars($url, ENT_QUOTES, 'UTF-8');
    return '<p style="margin:22px 0"><a href="' . $u . '" style="background:#3a9a2f;border:1px solid #1f6e12;border-radius:4px;color:#fff;padding:9px 18px;text-decoration:none;font-weight:bold">'
        . htmlspecialchars($label, ENT_QUOTES, 'UTF-8') . '</a></p>'
        . '<p style="font-size:11px;color:#555">Bağlantı çalışmıyorsa adresi tarayıcınıza yapıştırın:<br><span style="word-break:break-all">' . $u . '</span></p>';
}
