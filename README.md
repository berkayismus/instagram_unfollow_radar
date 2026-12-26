# Unfollow Radar: Unfollowers for Instagram

Instagram’da oturumunuz açıkken takipçi ve takip edilen listelerini karşılaştıran Chrome uzantısıdır. Geri takip etmeyen hesapları filtrelere göre belirler ve rastgele gecikmelerle otomatik olarak takipten çıkarabilir.

[**Add to Chrome – Ücretsiz kur**](https://chromewebstore.google.com/detail/instagram-unfollow-radar/ncadolhpnfdjcbpageifkhjakmlncoab?utm_source=github&utm_medium=referral&utm_campaign=readme_install)

![Unfollow Radar sonuç ekranı. Geri takip etmeyen hesaplar ve koruma listesine eklenen hesaplar görünüyor.](work/chrome-store-screenshots/01-results.png)

> Bu proje Instagram’ın belgelenmemiş web API’lerini kullanır. Instagram değişiklikleri işlevleri bozabilir; yoğun kullanım hesap kısıtlamasına yol açabilir.

## Planlar

| Özellik | Ücretsiz | Premium |
|---|---:|---:|
| 24 saatlik unfollow limiti | 10 | 500 |
| İzleme listesi | 1 hesap | 10 hesap |
| Filtreler, yerel önizleme, geri alma, istatistik | ✓ | ✓ |
| CSV dışa aktarma | — | ✓ |

Premium Gumroad üzerinden etkinleştirilir: [cayliverse.gumroad.com/l/vnzrgn](https://cayliverse.gumroad.com/l/vnzrgn).
Lisans durumu 12 saatte bir doğrulanır; geçici ağ kesintilerinde en fazla 72 saatlik offline süre uygulanır.

## Temel özellikler

- Takipçi ve takip edilen listelerini karşılaştırma
- Whitelist ve anahtar kelime filtreleri
- Cihazda kayıtlı son taramayı açılışta gösteren önizleme
- İşlemler arasında 5–10 saniye rastgele bekleme
- Son 10 işlemi geri alma
- 30 günlük istatistik ve Premium CSV dışa aktarımı
- Türkçe, İngilizce, Almanca, Brezilya Portekizcesi, İspanyolca ve Fransızca arayüz
- Aynı anda yalnızca bir Instagram sekmesinde otomasyon
- Instagram hız sınırında ilerlemeyi saklama ve kullanıcı isteğiyle devam
- Popup kapatılıp açıldığında çalışan süreci ve işlenen kullanıcıları geri yükleme
- Instagram hesabına göre ayrı kota, filtre, geçmiş ve izleme verisi
- Çalışma sırasında hesap değişirse güvenli durdurma
- Giriş, challenge, rate-limit, ağ ve sunucu hatalarında ayrı güvenli davranış
- İzleme listesinde yalnızca tam alınan snapshot’ları karşılaştırma

Otomasyon günlük kotaya ulaşana, açıkça durdurulana veya güvenlik koşullarından biri tetiklenene kadar ek onay istemeden devam eder.

## Geliştirici kurulumu

1. Depoyu indirin.
2. Chrome’da `chrome://extensions` sayfasını açın.
3. **Developer mode** seçeneğini etkinleştirin.
4. **Load unpacked** ile proje klasörünü seçin.
5. Instagram’ı açıp giriş yaptıktan sonra uzantıyı çalıştırın.

## Kullanım

1. İlk kullanımda **Listeyi tara** düğmesine basın. Tarama Instagram’dan listeleri okur.
2. **Sonuçlar** sekmesi son tamamlanan taramayı cihazdan açar. Filtreler kayıtlı listeye yerelde uygulanır. Güncel bir liste için **Listeyi yenile** düğmesine basın.
3. Takipten çıkmak için **Otomatik takipten çıkma** bölümünü açıp işlemi onaylayın. İşlem geçmişi, kota ve **Geri Al** düğmesi **Geçmiş** sekmesindedir.
4. Instagram taramayı sınırlarsa ilerleme saklanır. Instagram bir bekleme süresi verdiyse bu sürenin sonunda **Taramaya devam et** düğmesini kullanın.
5. Popup’ı kapatmak çalışan bir süreci durdurmaz. **Taramayı durdur** kaydedilmiş ilerlemeyi korur. Takipten çıkma sırasında **Durdur** mevcut işlem kuyruğunu sonlandırır.

## Gizlilik

Instagram verileri geliştirici sunucusuna gönderilmez. Takipçi karşılaştırması tarayıcıda yapılır ve ayarlar/geçmiş `chrome.storage.local` içinde tutulur. Premium etkinleştirmede lisans anahtarı Gumroad API’sine gönderilir; ayrıntılar [gizlilik politikasında](docs/PRIVACY_POLICY.md) açıklanır.

## Geliştirme

```bash
npm test          # testler
npm run check     # testler + JavaScript sözdizimi
npm run package   # deterministik mağaza ZIP'i
```

Ana yapı:

```text
manifest.json
src/background/   extension-geneli çalışma kilidi
src/content/      Instagram API, storage, filtre, otomasyon, watchlist
src/popup/        popup arayüzü ve olaylar
src/shared/       sabitler, i18n ve ortak limitler
locales/          TR, EN, DE, PT-BR, ES, FR çeviriler
tests/            Node tabanlı regresyon testleri
```

Belgeler:

- [Özellikler](docs/FEATURES.md)
- [Premium](docs/PREMIUM.md)
- [Teknik mimari](docs/TECHNICAL.md)
- [Gizlilik politikası](docs/PRIVACY_POLICY.md)
- [Yol haritası](docs/ROADMAP.md)
- [Sürüm notları](docs/RELEASE_NOTES.md)

## English

Unfollow Radar is a Chrome extension that compares your followers and following lists, applies local filters, and can automatically unfollow non-followers with randomized delays. Data processing stays in the browser; Premium activation contacts Gumroad. See the documents above for implementation and privacy details.

[How to see who doesn’t follow you back on Instagram](https://berkayismus.github.io/instagram_unfollow_radar/instagram-non-followers/)

Also available in [Turkish](https://berkayismus.github.io/instagram_unfollow_radar/instagram-non-followers/tr/), [German](https://berkayismus.github.io/instagram_unfollow_radar/instagram-non-followers/de/), [Brazilian Portuguese](https://berkayismus.github.io/instagram_unfollow_radar/instagram-non-followers/pt-br/), [Spanish](https://berkayismus.github.io/instagram_unfollow_radar/instagram-non-followers/es/), and [French](https://berkayismus.github.io/instagram_unfollow_radar/instagram-non-followers/fr/).

More guides:

- [How to see who unfollowed you on Instagram](https://berkayismus.github.io/instagram_unfollow_radar/who-unfollowed-me-instagram/)
- [Como saber quem deixou de te seguir no Instagram](https://berkayismus.github.io/instagram_unfollow_radar/quem-deixou-de-seguir-instagram/) (Portuguese)
- [See who doesn’t follow you back on Instagram without sharing your password](https://berkayismus.github.io/instagram_unfollow_radar/instagram-unfollowers-without-password/)
- [Como ver quem não te segue de volta no Instagram sem dar sua senha](https://berkayismus.github.io/instagram_unfollow_radar/quem-nao-segue-de-volta-sem-senha/) (Portuguese)
