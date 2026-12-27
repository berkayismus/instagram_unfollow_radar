# Premium

## Plan farkları

| Özellik | Ücretsiz | Premium |
|---|---:|---:|
| 24 saatlik unfollow limiti | 10 | 500 |
| İzleme listesi | 1 | 10 |
| CSV dışa aktarma | — | ✓ |

Diğer temel özellikler iki planda da kullanılabilir.

Fiyat: yıllık 19,99 USD veya aylık 4,99 USD. Gumroad’daki ürün metni: [GUMROAD_DESCRIPTION.md](./GUMROAD_DESCRIPTION.md).

## Etkinleştirme

1. Premium sekmesindeki Gumroad bağlantısından lisans satın alın.
2. Lisans anahtarını uzantıya girin.
3. Uzantı anahtarı Gumroad `licenses/verify` API’siyle doğrular.
4. Başarılı sonuçta Premium durumu, lisans anahtarı ve satın alma e-postası yerel depolamaya yazılır.

Lisans durumu popup açılışında kontrol edilir; son doğrulamadan 12 saat geçmişse Gumroad ile yeniden doğrulanır. Aynı kontrol 12 saatlik arka plan alarmıyla da çalışır. İade ve dispute/chargeback Premium erişimini hemen kaldırır. Biten, iptal edilen veya yenilenemeyen abonelikte erişim, Gumroad’un bildirdiği bitiş tarihinde kapanır. Gumroad’a ağ nedeniyle ulaşılamazsa son başarılı doğrulamadan sonra en fazla 72 saatlik offline grace period uygulanır; Gumroad’un geçerli bir olumsuz yanıtı grace period kullanmaz.

**Lisansı Kaldır** yalnızca cihazdaki Premium durumunu temizler; Gumroad aboneliğini iptal etmez. Abonelik Gumroad üzerinden yönetilir.

## Teknik davranış

- Premium bayrağı yerel depolamada tutulur.
- Yeniden doğrulama kullanım sayısını artırmaz.
- Premium’dan ücretsize dönüldüğünde izleme listesi ücretsiz limite kırpılır.

Gizlilik ayrıntıları: [PRIVACY_POLICY.md](./PRIVACY_POLICY.md).
