# Sürüm Notları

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
