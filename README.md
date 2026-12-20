# Efe Spor Takip

Kişisel spor/beslenme takip uygulaması (React + Vite + Capacitor, Android APK).

- Sekmeler: Ana panel, Antrenman (progressive overload, dinlenme sayacı, PR), PT AI (Gemini Flash, yazılı + sesli, fotoğraf analizi), Beslenme (öğünler, barkod, BİM fiyat/stok), Ayarlar.
- Veriler cihazda saklanır (Capacitor Preferences). JSON yedek dışa/içe aktarılabilir; API anahtarı yedeğe dahil edilmez.
- PT AI için Ayarlar'dan ücretsiz Google AI Studio Gemini API anahtarı girilir; anahtar yalnızca cihazda durur.

## Geliştirme
npm install && npm run build && npx cap sync android
