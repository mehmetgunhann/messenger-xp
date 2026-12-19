# Messenger XP

**Windows XP görünümlü, tarayıcıda çalışan MSN Messenger.**  
Ücretsiz ve açık kaynak (MIT). Herhangi bir PHP/MySQL hosting hesabına (cPanel, Plesk, DirectAdmin…) yüklenir, tek bir **install.php** ekranıyla kurulur. Mobil uyumludur.

> *Windows XP–style MSN Messenger that runs in the browser. Free & open source (MIT). Upload to any PHP/MySQL host and run `install.php`. English summary at the bottom.*

---

## Özellikler

| | |
|---|---|
| **Hoş Geldiniz ekranı** | XP oturum açma ekranı, kayıt, **SMTP ile e-posta aktivasyonu**, parola sıfırlama |
| **Masaüstü** | Başlat menüsü, görev çubuğu, saat, ağ/ses simgeleri, pencere sürükle-boyutlandır-küçült, sağ tık menüleri |
| **MSN Messenger** | Kişi ekleme/onaylama/engelleme, durumlar (Çevrimiçi, Meşgul, Dışarıda…), kişisel ileti, profil resmi, **titreşim**, ifadeler, “yazıyor…”, dosya gönderme, çevrimdışı ileti, bildirimler |
| **Bilgisayarım / C:** | Kullanıcı başına **100 MB** kişisel disk (doluluk çubuğu), Belgelerim + Masaüstü klasörleri, yükleme, klasör, yeniden adlandırma, Geri Dönüşüm Kutusu, ek kapasite talebi |
| **Uygulamalar** | Internet Explorer (çerçeveyi reddeden siteler için güvenli aracı), Windows Media Player, Not Defteri, Resim Görüntüleyici, Hesap Makinesi, Mayın Tarlası, Denetim Masası, UPLOAD sihirbazı |
| **Yönetim paneli** (`/admin`) | Ziyaretçi **sayacı** (IP, kalma süresi, kayıt olup olmadığı), kullanıcı yönetimi (sil / düzenle / aktif-pasif / parola ata), kapasite talepleri, **küfür filtresi** |

Gerçek zamanlı sohbet kısa aralıklı yoklama ile çalışır; Node.js, WebSocket veya ek sunucu servisi **gerekmez**.

## Gereksinimler

- PHP **7.4 – 8.3** (`pdo_mysql`, `mbstring`, `openssl`; önerilen: `curl`, `gd`, `fileinfo`)
- MySQL 5.7+ veya MariaDB 10.3+
- Apache (`.htaccess` desteği) — Nginx için aşağıdaki nota bakın
- E-posta aktivasyonu için bir SMTP hesabı (ör. hosting e-posta hesabınız)

## Kurulum (5 dakika)

1. **[Releases](../../releases)** bölümünden son sürüm zip'ini indirin *(ya da “Code → Download ZIP”)*.
2. Hosting panelinizde bir **MySQL veritabanı** ve **kullanıcı** oluşturun, kullanıcıya tüm yetkileri verin.
3. Zip'i sitenize yükleyip çıkarın — örn. `public_html/messenger/` (ana dizine de kurulabilir).
4. Tarayıcıda `https://alanadiniz.com/messenger/install.php` adresini açın; veritabanı, SMTP ve yönetici bilgilerini girip **Kur** deyin.
5. Kurulum bitince sunucudan **`install.php` dosyasını silin**.
6. Giriş: `https://alanadiniz.com/messenger/` • Yönetim: `https://alanadiniz.com/messenger/admin`

Kurulum `config.php` dosyasını oluşturur ve tabloları `msn_` önekiyle kurar; aynı veritabanını başka uygulamalarla paylaşabilirsiniz.

**SMTP örneği (cPanel):** sunucu `mail.alanadiniz.com`, port `465`, güvenlik `SSL`, kullanıcı `noreply@alanadiniz.com`.

## Güncelleme

Yeni sürümü aynı klasörün üzerine çıkarın. `config.php`, `storage/` (kullanıcı dosyaları) ve `install.lock` korunur; veritabanı ilk açılışta otomatik güncellenir. Gelen `install.php` dosyasını silin.

## Ayarlar (`config.php`)

| Anahtar | Açıklama |
|---|---|
| `default_quota` | Yeni kullanıcı disk alanı (varsayılan 100 MB) |
| `max_upload` | Tek dosya yükleme sınırı (varsayılan 50 MB; `.user.ini` 64 MB'a izin verir) |
| `packages` | Ek kapasite paketleri (etiket, boyut, fiyat metni) |
| `smtp` | E-posta ayarları; `'verify' => true` SSL sertifikasını doğrular |

## Kendi görünümünüz (kod değiştirmeden)

- `assets/icons/` — aynı adlı PNG/GIF/ICO dosyaları koyarsanız yerleşik simgelerin yerine kullanılır (liste: `assets/icons/OKUBENI.txt`)
- `assets/sounds/` — `startup`, `message`, `online`, `nudge`… (`.mp3/.wav/.ogg`)
- `assets/wallpapers/` — kullanıcıların Denetim Masası'ndan seçebileceği duvar kağıtları

> Proje Microsoft'a ait simge, duvar kağıdı, ses veya logo **içermez**; tüm simgeler bu projeye özgü çizimlerdir. Telif hakkı size ait olmayan dosyaları kendi sunucunuza eklemek sizin sorumluluğunuzdadır.

## Güvenlik notları

- Parolalar `password_hash` (bcrypt) ile saklanır, açık hâlleri hiçbir yerde tutulmaz.
- Kullanıcı dosyaları `storage/` altında web'den doğrudan erişilemez biçimde saklanır, yalnızca oturum sahibine akıtılır.
- Tüm API çağrıları CSRF korumalıdır; giriş denemeleri IP başına sınırlıdır.
- Internet Explorer aracısı (`proxy.php`) yalnızca oturum açmış kullanıcılara açıktır, iç ağ adreslerini engeller ve gelen sayfaları yalıtılmış (sandbox) çalıştırır.
- Sayaç ziyaretçi IP adreslerini saklar; yayına almadan önce sitenize bir gizlilik / KVKK aydınlatma metni ekleyin.

**Nginx:** `.htaccess` kuralları çalışmaz. `config.php`, `install.lock`, `inc/` ve `storage/` yollarına erişimi `deny all;` ile kapatın.

## Sık sorulanlar

- **Bazı siteler Internet Explorer'da eksik görünüyor.** Çerçeveyi reddeden siteler güvenli modda açılır; giriş, video gibi bölümler çalışmayabilir. Sarı çubuktan sitenin tam hâli yeni sekmede açılır. Sunucuda PHP `curl` eklentisi açık olmalıdır.
- **Aktivasyon e-postası gelmiyor.** Kurulumdaki “test e-postası gönder” seçeneğiyle SMTP'yi deneyin; gerekirse `config.php` içindeki `smtp` ayarlarını düzeltin. Yönetici panelinden hesabı elle de etkinleştirebilirsiniz.

## Lisans

[MIT](LICENSE) — kişisel ve ticari kullanım dahil ücretsizdir; kopyalayabilir, değiştirebilir ve dağıtabilirsiniz. Lisans metnini korumanız yeterlidir.

“Windows”, “Internet Explorer”, “Windows Media Player” ve “MSN Messenger” Microsoft Corporation'ın ticari markalarıdır. Bu proje Microsoft ile bağlantılı değildir ve Microsoft tarafından desteklenmemektedir; adlar yalnızca anımsatıcı/nostaljik amaçla kullanılmıştır.

---

## English summary

**Messenger XP** is a nostalgic, mobile-friendly web app that recreates the Windows XP desktop around an MSN-style instant messenger: welcome screen with SMTP e-mail activation, desktop/start menu/taskbar, contacts with statuses, nudges, emoticons, typing indicator, file sharing and offline messages, a per-user 100 MB virtual C: drive with recycle bin, Internet Explorer (with a sandboxed proxy), Media Player, Notepad, Calculator, Minesweeper, and an admin panel with a visitor counter, user management and a profanity filter.

**Install:** create a MySQL database → upload & extract the release zip → open `/install.php` → enter DB/SMTP/admin details → delete `install.php`. Requires PHP 7.4–8.3 with `pdo_mysql`, `mbstring`, `openssl` (recommended: `curl`, `gd`). No Node.js or WebSocket server needed. UI language: Turkish.

Licensed under MIT. Not affiliated with Microsoft; all icons are original artwork.
