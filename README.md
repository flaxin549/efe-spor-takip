# Efe Spor Takip

Kişisel spor/beslenme takip uygulaması (React + Vite + Capacitor, Android APK).

- Sekmeler: Ana panel, Antrenman (odak modu, progressive overload, dinlenme sayacı, PR), PT AI (Gemini, yazılı + sesli, fotoğraf analizi, yaşam modları), Beslenme (KYK Emirleri, öğünler, barkod, BİM fiyat/stok, tarifler), Market, Ayarlar.
- KYK Emirleri (v4): doğrulanmış günler gömülü (`src/data/kykMenu.js`, kaynak kykmenu.com.tr — yurt panosuyla doğrula); bilinmeyen gün boş gösterilir, uydurma menü yazılmaz. Aylık tablo metin yapıştırarak veya fotoğraftan PT AI ile yüklenir (`efe_kyk_menus`), yüklenen gün gömülü veriyi ezer. Her kaleme YE/YARIM/YEME emri + tahmini kcal/protein, protein açığına gram gram BİM kapatma planı, uyum işaretleme/streak/telafi (`efe_kyk_compliance`).
- Logo (v4): OLED siyah + lime kalın E. Kaynak `assets/logo.svg`, PNG'ler `scripts/generate-icon.py` ile üretilir. Adaptive icon, `capacitor:sync:after` hook'u (`scripts/apply-android-icon.mjs`) ile `assets/android-res/` altından Android `res/` klasörüne kopyalanır; workflow dosyası değişmeden APK'ya girer.
- Gün kayıtları (v4.6): sayaç = plan tikleri + KYK "Uydum" + ekstralar, tek dökümden (`src/utils/dayLog.js`) ana ekran/Besin/PT AI'da aynı toplam. PT yemek eklerken öğün slotu (kahvaltı/ara/akşam/gece) kodda zorunlu (slotsuz yemek eklenmez, öğün sorulur), kullanıcının söylediği öğün yemek/tik/Uydum aksiyonlarının hepsini ezer (olumsuz öğün sayılmaz), aynı yemek/öğün tekrar sayılmaz, düzeltme niyeti (düzelt/yanlış/toplam X olmalı) model sadece addFoods gönderse bile tik+Uydum+ekstra hepsini sıfırlayıp sadece söylenenleri yazar; düzeltmede listedeki yemekler toplamdır, aynı aksiyondaki tik/Uydum yok sayılır. "Sadece ekstraları temizle"de pozitif tik/Uydum aksiyonları da yok sayılır, saf sıfırlamada ("bugünü sıfırla", yemek söylenmeden) uydurma yemekler de yok sayılır ve toplam 0 olur, menüsüz öğünde Uydum yemek kaydını ezemez. Custom plan (customMeals) varken de tik+Uydum çifte sayılmaz. Sıfırlamanın Geri Al'ı Uydum işaretlerini de geri getirir. Besin ekranında "Günün Kayıtları"ndan tek tek silme + onaylı gün sıfırlama var. Test: `npm test`.
- Veriler cihazda saklanır (Capacitor Preferences). JSON yedek dışa/içe aktarılabilir (KYK menü/uyum dahil); API anahtarı yedeğe dahil edilmez.
- PT AI için Ayarlar'dan ücretsiz Google AI Studio Gemini API anahtarı girilir; anahtar yalnızca cihazda durur.

## Geliştirme
npm install && npm run build && npx cap sync android
