# Chrome Web Store Metni

Bu dosya mağaza formuna kopyalanacak kısa metinleri içerir. Teknik dokümantasyon değildir.

## Türkçe

### Kısa açıklama

Instagram’da geri takip etmeyenleri bulun; filtreler, dry-run, undo ve güvenli gecikmelerle yönetin.

### Açıklama

Instagram Unfollow Radar, tarayıcıdaki mevcut Instagram oturumunuzu kullanarak takipçi ve takip edilen listelerini karşılaştırır. Geri takip etmeyen hesapları belirler ve isterseniz otomatik olarak takipten çıkarır.

Öne çıkanlar:

- Whitelist ve anahtar kelime filtreleri
- Gerçek işlem yapmayan dry-run modu
- İşlemler arasında 5–10 saniye rastgele gecikme
- Son 10 işlem için undo
- Popup yeniden açıldığında çalışma durumu ve işlenen kullanıcıları geri yükleme
- 30 günlük istatistik
- Türkçe, İngilizce, Almanca ve Brezilya Portekizcesi arayüz
- Ücretsiz planda 10, Premium’da 500 işlem/24 saat
- İzleme listesi: ücretsiz 1, Premium 10 hesap
- Premium CSV dışa aktarımı

Güvenlik için eksik takipçi listesinde işlem yapılmaz, aynı anda tek sekme çalışır ve aktif Instagram hesabı değişirse otomasyon durur. Ana unfollow/refollow endpoint’i HTTP 200 ile HTML döndürürse ilişki durumu doğrulanır; yalnızca gerekirse web fallback kullanılır ve sonuç tekrar kontrol edilir.

Instagram verileri geliştirici sunucusuna gönderilmez. Premium lisans etkinleştirme işlemi Gumroad API’siyle yapılır. Bu uzantı Instagram veya Meta ile bağlantılı değildir.

## English

### Short description

Find Instagram non-followers with filters, dry-run, undo, randomized delays, and local processing.

### Description

Instagram Unfollow Radar compares followers and following lists through your existing Instagram browser session. It identifies non-followers and can automatically unfollow them.

Highlights:

- Whitelist and keyword filters
- Dry-run mode with no real actions
- Random 5–10 second action delays
- Undo for the 10 most recent actions
- Live run and processed-user restoration when the popup is reopened
- 30-day statistics
- Turkish, English, German, and Brazilian Portuguese UI
- 10 actions/24h on Free, 500 on Premium
- Watch list: 1 account on Free, 10 on Premium
- Premium CSV export

For safety, the extension stops on incomplete follower data, allows only one active automation tab, and stops if the active Instagram account changes. If the primary unfollow/refollow endpoint returns HTML with HTTP 200, the extension checks the current relationship, uses the web fallback only when needed, and verifies the result.

Instagram data is not sent to a developer-operated server. Optional Premium activation contacts the Gumroad API. This extension is not affiliated with Instagram or Meta.

## İzin açıklamaları

- `storage`: ayarları ve işlem verilerini cihazda saklamak
- `alarms`: Premium lisansını periyodik olarak yeniden doğrulamak
- `instagram.com`: listeleme ve kullanıcı tarafından başlatılan follow/unfollow işlemleri
- `api.gumroad.com`: isteğe bağlı Premium lisans doğrulaması
