export const INITIAL_MARKET = [
  { id: "lor", name: "Aknaz Lor Peyniri (500g)", price: 54.5, prevPrice: 54.5, weeklyQty: 4, proteinPerPack: 65, stock: 1, unit: "paket", section: "Süt Dolabı", history: [{ date: "2026-12-18", price: 54.5 }] },
  { id: "fume", name: "Emin/Banvit Piliç Füme (150g)", price: 52.5, prevPrice: 52.5, weeklyQty: 2, proteinPerPack: 30, stock: 0, unit: "paket", section: "Şarküteri", history: [{ date: "2026-12-18", price: 52.5 }] },
  { id: "ton", name: "Derya Light Ton (2×160g)", price: 115, prevPrice: 115, weeklyQty: 1, proteinPerPack: 56, stock: 2, unit: "2'li", section: "Konserve", history: [{ date: "2026-12-18", price: 115 }] },
  { id: "nohut", name: "Yurdum Haşlanmış Nohut (400g)", price: 24.5, prevPrice: 24.5, weeklyQty: 2, proteinPerPack: 22, stock: 2, unit: "kutu", section: "Konserve", history: [{ date: "2026-12-18", price: 24.5 }] },
  { id: "lavas", name: "Unlux Tam Buğday Lavaş (8'li)", price: 29.5, prevPrice: 29.5, weeklyQty: 1, proteinPerPack: 32, stock: 1, unit: "paket", section: "Ekmek", history: [{ date: "2026-12-18", price: 29.5 }] },
  { id: "yulaf", name: "Kelly's Yulaf Ezmesi (500g)", price: 36.5, prevPrice: 36.5, weeklyQty: 1, proteinPerPack: 65, stock: 1, unit: "paket", section: "Kahvaltılık", history: [{ date: "2026-12-18", price: 36.5 }] },
  { id: "patlak", name: "Kelly's Pirinç Patlağı (100g)", price: 24.5, prevPrice: 24.5, weeklyQty: 2, proteinPerPack: 8, stock: 2, unit: "paket", section: "Atıştırmalık", history: [{ date: "2026-12-18", price: 24.5 }] },
  { id: "uzum", name: "Simbat Kuru Üzüm (500g)", price: 74.5, prevPrice: 74.5, weeklyQty: 0.25, proteinPerPack: 15, stock: 1, unit: "paket", section: "Kuruyemiş", history: [{ date: "2026-12-18", price: 74.5 }] },
  { id: "fistik", name: "Fıstıkçı Fıstık Ezmesi (320g)", price: 89.5, prevPrice: 89.5, weeklyQty: 0.25, proteinPerPack: 80, stock: 1, unit: "kavanoz", section: "Kahvaltılık", history: [{ date: "2026-12-18", price: 89.5 }] },
  { id: "whey", name: "Whey Protein Tozu (1kg)", price: 950, prevPrice: 950, weeklyQty: 0.25, proteinPerPack: 750, stock: 1, unit: "paket", section: "İnternet", history: [{ date: "2026-12-18", price: 950 }] },
  { id: "baharat", name: "Destan Tuz & Tarçın", price: 25, prevPrice: 25, weeklyQty: 0.25, proteinPerPack: 0, stock: 1, unit: "set", section: "Baharat", history: [{ date: "2026-12-18", price: 25 }] },
];

export const MEAL_PLAN = {
  1: { name: "Pazartesi", type: "Antrenman", kcal: 2260, protein: 182, meals: ["KYK kahvaltı + 80g ıslatılmış yulaf + tarçın + 1 tk fıstık ezmesi", "150g Aknaz lor + 15g kuru üzüm + 4 pirinç patlağı + tuzlu su", "1,5 ölçek whey + 150g piliç füme + 2 tam buğday lavaş", "KYK akşam yemeği (et/baklagil+yoğurt) + yatmadan 150g lor"], nightPrep: ["Kaseye 80g yulaf + tarçın + su koy", "Shaker'a 1,5 ölçek whey hazırla", "Salon çıkışı BİM'den 1 paket piliç füme al"] },
  2: { name: "Salı", type: "Antrenman", kcal: 2240, protein: 178, meals: ["KYK kahvaltı + 80g ıslatılmış yulaf + tarçın + 1 tk fıstık ezmesi", "150g Aknaz lor + 15g kuru üzüm + 4 pirinç patlağı + tuzlu su", "1,5 ölçek whey + 1 kutu Derya ton + 2 lavaş (1. kutu)", "KYK akşam yemeği + yatmadan 150g lor"], nightPrep: ["Kaseye 80g yulaf + tarçın + su koy", "Shaker'a 1,5 ölçek whey hazırla", "Baza altından 1 kutu ton + 2 lavaş çıkar"] },
  3: { name: "Çarşamba", type: "OFF", kcal: 1950, protein: 152, meals: ["KYK kahvaltı + 60g ıslatılmış yulaf + tarçın", "1 kutu süzülmüş Yurdum nohut (400g) + 3 pirinç patlağı", "KYK akşam (et/baklagil+yoğurt+çorba; pilav yarım, tatlı yok)", "Yatmadan 1 saat önce 200g lor + tarçın + 15g kuru üzüm"], nightPrep: ["Kaseye 60g yulaf + tarçın + su koy", "Masaya 1 kutu nohut + 3 pirinç patlağı bırak", "BİM'den Perşembe için füme + yeni lor al"] },
  4: { name: "Perşembe", type: "Antrenman", kcal: 2260, protein: 182, meals: ["KYK kahvaltı + 80g ıslatılmış yulaf + tarçın + 1 tk fıstık ezmesi", "150g Aknaz lor + 15g kuru üzüm + 4 pirinç patlağı + tuzlu su", "1,5 ölçek whey + 150g piliç füme + 2 lavaş", "KYK akşam yemeği + yatmadan 150g lor"], nightPrep: ["Kaseye 80g yulaf + tarçın + su koy", "Shaker'a 1,5 ölçek whey koy", "Dolapta piliç füme hazır olduğundan emin ol"] },
  5: { name: "Cuma", type: "Antrenman", kcal: 2220, protein: 175, meals: ["KYK kahvaltı + 80g ıslatılmış yulaf + tarçın + 1 tk fıstık ezmesi", "150g Aknaz lor + 15g kuru üzüm + 4 pirinç patlağı + tuzlu su", "2 ölçek whey + 100g Aknaz lor + 2 lavaş (En ekonomik gün)", "KYK akşam yemeği + yatmadan 150g lor"], nightPrep: ["Kaseye 80g yulaf + tarçın + su koy", "Shaker'a 2 ölçek whey hazırla"] },
  6: { name: "Cumartesi", type: "OFF", kcal: 1940, protein: 156, meals: ["KYK kahvaltı + 60g ıslatılmış yulaf + tarçın", "1 kutu süzülmüş Derya ton + 3 pirinç patlağı (2. kutu)", "KYK akşam (pilav yarım, tatlı yok)", "Yatmadan 1 saat önce 200g lor + tarçın + 15g kuru üzüm"], nightPrep: ["Kaseye 60g yulaf + tarçın + su koy", "1 kutu ton balığını hazır bırak"] },
  0: { name: "Pazar", type: "OFF", kcal: 1950, protein: 152, meals: ["KYK kahvaltı + 60g ıslatılmış yulaf + tarçın", "1 kutu süzülmüş Yurdum nohut + 3 pirinç patlağı", "KYK akşam (pilav yarım, tatlı yok)", "Yatmadan 1 saat önce 200g lor + tarçın + 15g kuru üzüm"], nightPrep: ["Pazar gündüz BİM'den haftalık kuru stokları yenile", "Kaseye 80g yulaf + tarçın + su koy (Pzt için)"] },
};

export const RECIPES = [
  { name: "Soğuk Demleme Yulaf", kcal: 360, protein: 14, desc: "80g (off 60g) yulaf + tarçın + su, sabaha 1 tk fıstık ezmesi." },
  { name: "Pump Lor Kasesi", kcal: 245, protein: 24, desc: "150g lor + 15g kuru üzüm + bol tarçın + 4 pirinç patlağı + tuzlu su." },
  { name: "Antrenman Sonrası Dürüm", kcal: 540, protein: 68, desc: "2 lavaş arasına 150g piliç füme (veya ton) + 1,5 ölçek whey." },
  { name: "Off Gün Nohut Tabağı", kcal: 390, protein: 22, desc: "Süzülmüş/yıkanmış nohut + tuz + pul biber + 3 pirinç patlağı." },
  { name: "Gece Kas Koruma Kasesi", kcal: 215, protein: 26, desc: "Yatmadan 1 saat önce 150-200g lor + tarçın." },
];

export const RULES = [
  "Al–Bitir–Yenisini Al: Dolapta aynı anda sadece 1 paket (500g) Aknaz lor tut.",
  "Piliç Füme Taktiği: Pzt & Per salon çıkışı tek paket al, hemen tüket.",
  "Baza Altı: Yulaf, whey, ton, nohut, lavaş, pirinç patlağı oda sıcaklığında.",
  "KYK Yemekhane: Et/yoğurt/yumurta bitir, pilav yarım, tatlı yok.",
  "Su & Kardiyo: Günde 3–3,5 L su, haftada 3 gün 20–25 dk yürüyüş.",
];
