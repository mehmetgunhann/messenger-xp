<?php
/* /messenger/admin adresini yönetim paneline yönlendirir (sonunda / olsun olmasın) */
$base = rtrim(str_replace('\\', '/', dirname(dirname($_SERVER['SCRIPT_NAME'] ?? '/messenger/admin/index.php'))), '/');
header('Location: ' . $base . '/admin.php' . (!empty($_SERVER['QUERY_STRING']) ? '?' . $_SERVER['QUERY_STRING'] : ''));
exit;
