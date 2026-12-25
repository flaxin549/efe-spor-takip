/// KYK yemekhane menüsü — GÖMÜLÜ (doğrulanmış) veri.
/// Kaynak: kykmenu.com.tr üzerinden alınmış günler. Uydurma menü YOK:
/// bilinmeyen gün/öğün boş bırakılır, uygulama "menü yok, yükle" gösterir.
/// Kullanıcının yüklediği aylık tablo (efe_kyk_menus) aynı tarihte bunun üstüne yazar.
/// dinner: null = o akşamın menüsü bilinmiyor (öğün yok demek değil).

export const KYK_MENU_SOURCE = "kykmenu.com.tr (gömülü veri) — yurt panosuyla doğrula";

export const EMBEDDED_KYK_MENU = {
  "2026-11-30": {
    breakfast: ["Haşlanmış Yumurta", "Patates Salatası", "Kaşar Peynir", "Sade Poğaça"],
    dinner: ["Etsiz Taze Fasulye", "Tarhana Çorba", "Pirinç Pilavı", "Yayla Çorba", "Kasap Köfte", "Piliç Sarma", "Şekerpare"],
  },
  "2026-12-21": {
    breakfast: ["Kaşarlı Omlet", "Salçalı Sosis", "Peynirli Açma", "Kaşar Peynir", "Zeytinli Açma"],
    dinner: ["Beğendili Tavuk Külbastı", "Domatesli Bulgur Pilavı", "Etsiz Patlıcan Yemeği", "Tarhana Çorba", "Düğün Çorba", "Çiğ Köfte"],
  },
  "2026-12-22": {
    breakfast: ["Patates Kızartması", "Haşlanmış Yumurta", "Beyaz Peynir", "Sade Kek"],
    dinner: ["Etsiz Patates Yemeği", "Patates Kızartması", "Mercimek Çorba", "Karışık Salata", "Mısır Çorba", "Tavuk Döner", "Makarna"],
  },
  "2026-12-23": {
    breakfast: ["Soğan Cipsi", "Krem Peynir", "Menemen", "Simit"],
    dinner: null,
  },
  "2026-12-24": {
    breakfast: ["Haşlanmış Yumurta", "Ispanaklı Börek", "Patates Kroket", "Kaşar Peynir", "Peynirli (kesik)"],
    dinner: null,
  },
  "2026-12-26": {
    breakfast: ["Mevsim Sebzeleri Söğüş", "Haşlanmış Yumurta", "Beyaz Peynir", "Sade Poğaça"],
    dinner: null,
  },
  "2026-12-27": {
    breakfast: ["Çikolatalı Milföy Börek", "Patates Salatası", "Peynirli Omlet", "Kaşar Peynir"],
    dinner: null,
  },
};

/// Sabit kurallar kartı — her gün geçerli, pazarlık yok.
export const KYK_FIXED_RULES = [
  { title: "Tatlı: YOK", text: "Şekerpare, kek, sütlaç, baklava… Tek lokma bile yok. Tatlı tepsisini tabağa koyma." },
  { title: "Kızartma: YOK", text: "Patates kızartması, kroket, cips, kızarmış hamur… Tabağa girmez. Yağ kalorisi proteini boğar." },
  { title: "Ekmek: antrenman günü 1 dilim, OFF günü 0", text: "İkinci dilim yok. Ekmek yerine protein + salata ile doy." },
  { title: "Pilav/makarna: antrenman günü YARIM, OFF günü YOK", text: "Bulgur istisna: antrenman günü tam, OFF günü yarım. Soslu/yağlıysa bir kademe daha kıs." },
  { title: "Protein önce bitir", text: "Et/tavuk/köfte/yumurta/yoğurt tabağın ilk biteni olacak. Protein bitmeden karbonhidrata geçme." },
  { title: "İki çorba varsa birini seç", text: "Mercimek/tarhana/yayla öncelikli. İkisini de içme; ikinci kase gizli kaloridir." },
];
