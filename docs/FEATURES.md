# Özellikler

Bu belge ürün davranışının kısa özetidir. Teknik ayrıntılar için [TECHNICAL.md](./TECHNICAL.md), planlar için [PREMIUM.md](./PREMIUM.md) kullanılır.

## Otomasyon

- Takipçi listesi tamamen alınmadan unfollow aşaması başlamaz.
- Takip edilen hesaplar, takipçi kümesiyle karşılaştırılır.
- Whitelist veya anahtar kelime filtresine uyan hesaplar atlanır.
- Gerçek işlemler arasında 5–10 saniye rastgele gecikme uygulanır.
- Tarama aşaması, sayfa imleci ve işlem kuyruğu yerelde saklanır. Instagram hız sınırı bildirirse kullanıcı aynı düğmeyle devam eder.
- Liste taraması takip durumunu değiştirmez. Açılışta ve filtre değişikliklerinde son tamamlanan liste cihazdan gösterilir. Otomatik takipten çıkma ayrı bir onayla başlar.
- Tamamlanan her liste taraması, takipçi listesini aynı hesabın önceki tam taramasıyla karşılaştırır ve listeden çıkanları iki tarama tarihiyle gösterir. İlk tam tarama yalnızca başlangıç noktasıdır. Kullanıcı adı değişikliği ayrılma sayılmaz; dondurulan, silinen veya kullanıcının çıkardığı hesaplar da listede görünebilir. Tüm planlarda ücretsizdir ve takip durumunu değiştirmez.
- Popup yeniden açıldığında canlı durum ve son 50 işlenen kullanıcı geri yüklenir; popup’ı kapatmak otomasyonu durdurmaz.
- Ücretsiz plan 10, Premium plan 500 gerçek unfollow ile sınırlıdır; pencere 24 saattir.
- Otomasyon günlük kotaya veya güvenli durdurma koşuluna kadar ek onay istemeden devam eder.
- Ayrı bir tarama-sonrası ön onay ekranı yoktur.

## Güvenlik

- Eksik takipçi taraması hiçbir unfollow yapmadan sona erer.
- Eksik, durdurulmuş veya hız sınırına takılmış tarama takipçi karşılaştırmasını ve kayıtlı listeyi değiştirmez.
- Aynı anda yalnızca bir Instagram sekmesi otomasyon çalıştırabilir.
- Aktif Instagram hesabı değişirse süreç durur.
- Giriş/challenge gereksinimi, rate-limit, ağ, sunucu ve geçersiz API yanıtları ayrı sınıflandırılır; bekleyen kuyruk hata halinde korunur.
- Kaydedilmiş ilerleme aynı hesapta ve aynı işlem türünde, en fazla 24 saat içinde sürdürülür.
- Filtreler, kota, geçmiş, undo, watchlist ve çalışma ilerlemesi Instagram hesap kimliğine göre ayrılır.
- Dry-run gerçek kota veya unfollow istatistiği tüketmez.
- Undo, Instagram refollow isteği başarılı olduktan sonra kuyruktan silinir.
- Ana unfollow/refollow endpoint’i HTTP 200 ile HTML döndürürse ilişki durumu doğrulanır; gerekirse web fallback bir kez çalışır ve sonucu tekrar kontrol edilir.
- **Durdur**, bekleyen checkpoint yazıları dahil çalışma durumunu terminal biçimde temizler.

## Filtreler ve geçmiş

- Kullanıcı adı veya görünen ad için anahtar kelime filtresi
- Kalıcı whitelist
- Son 10 işlem için undo
- Son 30 gün istatistiği
- Premium için CSV dışa aktarımı

## İzleme listesi

- Ücretsiz planda 1, Premium’da 10 hesap
- Manuel yenileme
- Listeye eklenme anından sonraki 24 saat içinde algılanan yeni takipler
- Yalnızca tam alınan following snapshot’ları karşılaştırılır
- Eksik, gizli veya tutarsız API verisi baseline’ı değiştirmez

İzleme sonucu Instagram’ın sunduğu verilere bağlıdır; özel veya çok büyük hesaplarda tam liste alınamayabilir.

## Arayüz

- Türkçe, İngilizce, Almanca, Brezilya Portekizcesi, İspanyolca ve Fransızca; tarayıcı dili desteklenmiyorsa İngilizce
- Açık/koyu tema
- Tamamlanan bir taramadan sonra Sonuçlar sekmesinde Chrome Web Store yorum kartı; iki düğmeden biri kartı o cihazda kalıcı olarak kapatır
- Ana, Filtreler, İzleme, İstatistikler ve Premium sekmeleri

Premium lisanslar 12 saatte bir yeniden doğrulanır; iade, chargeback ve biten abonelikte plan düşürülür. Geçici ağ kesintilerinde son başarılı kontrolden itibaren en fazla 72 saat offline kullanım sağlanır.
