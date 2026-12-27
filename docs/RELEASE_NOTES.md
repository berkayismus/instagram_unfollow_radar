# Sürüm Notları

## 1.3.6

- Aboneliğini iptal eden kullanıcılar, ödedikleri dönemin sonuna kadar Premium’u kullanmaya devam eder.
- 24 saatlik limit dolduğunda çıkan Premium satırı artık Premium sekmesini açar.
- Premium sekmesi yıllık (19,99 USD) ve aylık (4,99 USD) fiyatı altı dilde gösterir.

Doğrulama: 85 otomatik test ve JavaScript sözdizimi kontrolleri.

## 1.3.5

- Uzantının yeni adı **Unfollow Radar: Unfollowers for Instagram**. Mağaza adı altı dilde yerelleştirildi; popup’ta kısa ad **Unfollow Radar** görünür.
- Sonuçlar sekmesi, son iki tam tarama arasında takipçi listenden çıkan hesapları tarihleriyle gösterir. İlk tam tarama başlangıç noktası olarak kaydedilir.
- Karşılaştırma hesap kimliğiyle yapılır; kullanıcı adı değişikliği ayrılma sayılmaz. Eksik veya durdurulan taramalar karşılaştırılmaz.
- Tamamlanan bir taramadan sonra Chrome Web Store yorum kartı görünür; iki düğmeden biri kartı o cihazda kalıcı olarak kapatır.
- Arayüz ve mağaza kısa açıklaması İspanyolca ve Fransızca olarak eklendi. Tarayıcı dili bölgesel bir sürümse (ör. es-MX, fr-CA) ilgili dil seçilir.
- Tarayıcı dili desteklenmiyorsa popup artık Türkçe yerine İngilizce açılır. Kayıtlı dil tercihi korunur.
- Geçmiş grafiğindeki tarihler artık üst üste binmez; haftada bir tarih, seçili dilin biçiminde gösterilir.
- **İstatistikleri sıfırla**, karşılaştırma için kaydedilen takipçi listesini de temizler.

Doğrulama: 84 otomatik test, JavaScript sözdizimi kontrolleri ve taklit Instagram yanıtlarıyla Chromium testi.

## 1.3.2

- Gumroad lisans etkinleştirme ve periyodik doğrulama istekleri gerçek `product_id` kullanacak şekilde düzeltildi.
- Her iki doğrulama akışı için regresyon testleri eklendi.

Doğrulama: 59 otomatik test ve JavaScript sözdizimi kontrolleri.

## 1.3.1

- Popup yeniden açıldığında canlı çalışma durumu ve işlenen kullanıcılar geri yüklenir.
- **Durdur**, geç gelen async güncellemelerin süreci yeniden canlandırmasını engeller.
- Instagram’ın HTML veya farklı şemadaki yanıtları güvenli biçimde sınıflandırılır.
- Ana unfollow/refollow endpoint’i HTTP 200 ile HTML döndürdüğünde web fallback öncesinde ve sonrasında ilişki durumu doğrulanır.
- Son API tanısı hesap kapsamında, yanıt gövdesi ve kullanıcı verisi olmadan saklanır.
- Popup, checkpoint, storage yarışı ve API fallback regresyon kapsamı genişletildi.

Doğrulama: 57 otomatik test ve deterministik Chrome Web Store paketi.
