<?php
/* Messenger XP — giriş ekranı açıkken ziyaret süresini günceller */
require __DIR__ . '/inc/boot.php';
visit_heartbeat();
http_response_code(204);
