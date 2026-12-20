/// YAŞAM MODLARI — salon yok / ev / final / hastalık / dönüş gibi dönemlerde
/// programı ve yükü otomatik uyarlar. Saf fonksiyonlar, yan etki yok.
/// profile alanları: lifeMode, lifeModeSince, lifeModeUntil, lifeModeNote (ISO tarih).

export const LIFE_MODES = {
  normal: {
    id: "normal", label: "Normal Salon", emoji: "🏋️",
    desc: "Standart salon programı, tam yük. Makina overload hesaplarıyla ilerler.",
  },
  ara: {
    id: "ara", label: "Ara (salon yok)", emoji: "⏸️",
    desc: "Salona gidemediğin dönem: hafif vücut ağırlığı + mobilite ile kası koru, ritmi kaybetme.",
  },
  ev: {
    id: "ev", label: "Ev Antrenmanı", emoji: "🏠",
    desc: "Ekipmansız ev programı: şınav, sandalye dips, sırt çantası row ve tek bacak işleri.",
  },
  final: {
    id: "final", label: "Final Dönemi", emoji: "📚",
    desc: "Sınav haftaları: her gün sadece ilk 4 hareket, kısa ve net. Ders öncelik, idman destek.",
  },
  hasta: {
    id: "hasta", label: "Hastalık-Dinlenme", emoji: "🤒",
    desc: "Hastayken yük %50, sadece hafif mobilite. Ateş varsa idmanı tamamen bırak, dinlen.",
  },
  donus: {
    id: "donus", label: "Dönüş Haftası (%70)", emoji: "🔁",
    desc: "Aradan dönüş: 1 hafta %70 yükle eklemleri ve tendonu tekrar alıştır, sonra tam gaz.",
  },
};

/// Geçerli modu döndürür; bilinmeyen/boş değerde "normal".
/// (lifeModeUntil süresi dolmuşsa ne olacağına App karar verir.)
export function modeOf(profile) {
  const m = profile?.lifeMode;
  return m && LIFE_MODES[m] ? m : "normal";
}

/// Ev programı — 3 gün, vücut ağırlığı. homeKg = yaklaşık etkin yük (kg),
/// geçmiş yoksa başlangıç ağırlığı olarak kullanılır (tonaj hesabı için).
export const HOME_PROGRAM = [
  {
    id: 11, shortDay: "PZT", fullDay: "PAZARTESİ", code: "EV A",
    title: "İtiş + Core (Ev)",
    subtitle: "Şınav varyasyonları ve sandalye dips",
    exercises: [
      { id: "ev-a1", name: "Şınav (Push-Up)", target: "Göğüs", muscle: "Göğüs", repRange: "12-20", type: "compound", cue: "Vücut tek çizgi, göğüs yere 1 yumruk kala, tam kilitleme", alts: ["Deficit Push-Up (Kitap Üstü)", "Diamond Push-Up"], homeKg: 55 },
      { id: "ev-a2", name: "Pike Push-Up", target: "Ön/Yan Omuz", muscle: "Omuz", repRange: "8-12", type: "compound", cue: "Kalça yukarıda, başı ellerin arasına indir, dirsekler 45°", alts: ["Wall Handstand Push-Up (Negatif)", "Pike Push-Up (Ayak Sandalyede)"], homeKg: 45 },
      { id: "ev-a3", name: "Sandalye Dips", target: "Triceps", muscle: "Kol", repRange: "10-15", type: "compound", cue: "Sırt sandalyeye yakın, dirsek 90°'ye kadar in, omzu zorlama", alts: ["Diamond Push-Up", "Sırt Çantası Overhead Extension"], homeKg: 40 },
      { id: "ev-a4", name: "Deficit Push-Up (Kitap Üstü)", target: "Göğüs Esneme", muscle: "Göğüs", repRange: "10-15", type: "isolation", cue: "Eller kitap/sandalye üstünde, altta 1 sn bekle, derin esneme", alts: ["Şınav (Push-Up)", "Archer Push-Up"], homeKg: 55 },
      { id: "ev-a5", name: "Plank", target: "Core", muscle: "Karın", repRange: "40-60", type: "isolation", cue: "Saniye tut: kalça düşmesin, karnı ve kalçayı sık", alts: ["Dead Bug", "Hollow Body Hold"], homeKg: 30 },
      { id: "ev-a6", name: "Dead Bug", target: "Core Stabilite", muscle: "Karın", repRange: "8-12", type: "isolation", cue: "Bel yere yapışık, karşı kol-bacak yavaşça uzanır", alts: ["Plank", "Bird Dog"], homeKg: 15 },
    ],
  },
  {
    id: 12, shortDay: "ÇAR", fullDay: "ÇARŞAMBA", code: "EV B",
    title: "Çekiş + Bacak (Ev)",
    subtitle: "Kapı barfiksi / sırt çantası row + tek bacak",
    exercises: [
      { id: "ev-b1", name: "Kapı Barfiksi (Pull-Up)", target: "Sırt Genişliği", muscle: "Sırt", repRange: "5-10", type: "compound", cue: "Tam asılmadan başla, göğsü bara yaklaştır; yoksa masa altı row", alts: ["Masa Altı Row (Inverted Row)", "Sırt Çantası Row"], homeKg: 84 },
      { id: "ev-b2", name: "Sırt Çantası Row", target: "Orta Sırt", muscle: "Sırt", repRange: "10-15", type: "compound", cue: "Çantaya kitap doldur, gövde 45°, kürekleri sıkıştır", alts: ["Masa Altı Row (Inverted Row)", "Kapı Barfiksi (Pull-Up)"], homeKg: 20 },
      { id: "ev-b3", name: "Bulgarian Split Squat", target: "Quadriceps", muscle: "Bacak", repRange: "8-12", type: "compound", cue: "Arka ayak sandalyede, gövde hafif öne, diz ayak ucunu geçebilir", alts: ["Reverse Lunge", "Sırt Çantası Goblet Squat"], homeKg: 65 },
      { id: "ev-b4", name: "Glute Bridge (Tek Bacak)", target: "Kalça", muscle: "Bacak", repRange: "10-15", type: "isolation", cue: "Tepede 2 sn kalçayı sık, beli çukurlaştırma", alts: ["Glute Bridge", "Sırt Çantası Hip Thrust (Sandalye)"], homeKg: 40 },
      { id: "ev-b5", name: "Sırt Çantası Curl", target: "Biceps", muscle: "Kol", repRange: "10-15", type: "isolation", cue: "Dirsek sabit, savurmadan tam esneme-kısalma", alts: ["Kapı Barfiksi (Pull-Up)", "Havlu Curl (İzometrik)"], homeKg: 12 },
      { id: "ev-b6", name: "Standing Calf Raise (Basamak)", target: "Kalf", muscle: "Kalf", repRange: "15-25", type: "isolation", cue: "Basamak kenarında tam esneme, tepede 1 sn bekle", alts: ["Tek Bacak Calf Raise", "Seated Calf Raise (Çanta Dizde)"], homeKg: 84 },
    ],
  },
  {
    id: 13, shortDay: "CUM", fullDay: "CUMA", code: "EV C",
    title: "Full Body (Ev)",
    subtitle: "Haftanın kapanışı: itiş + çekiş + bacak",
    exercises: [
      { id: "ev-c1", name: "Archer Push-Up", target: "Göğüs (Tek Taraf)", muscle: "Göğüs", repRange: "6-10", type: "compound", cue: "Bir kol düz yana, yük diğer kolda; taraf değiştirerek yap", alts: ["Şınav (Push-Up)", "Diamond Push-Up"], homeKg: 60 },
      { id: "ev-c2", name: "Masa Altı Row (Inverted Row)", target: "Sırt", muscle: "Sırt", repRange: "10-15", type: "compound", cue: "Sağlam masa altında göğsü kenara çek, vücut tek çizgi", alts: ["Sırt Çantası Row", "Kapı Barfiksi (Pull-Up)"], homeKg: 50 },
      { id: "ev-c3", name: "Reverse Lunge", target: "Quadriceps + Kalça", muscle: "Bacak", repRange: "10-14", type: "compound", cue: "Geriye adım, ön diz sabit, gövdeden iterek kalk", alts: ["Bulgarian Split Squat", "Sırt Çantası Goblet Squat"], homeKg: 60 },
      { id: "ev-c4", name: "Diamond Push-Up", target: "Triceps", muscle: "Kol", repRange: "10-15", type: "isolation", cue: "Eller göğüs altında elmas, dirsekler vücuda yakın", alts: ["Sandalye Dips", "Şınav (Push-Up)"], homeKg: 55 },
      { id: "ev-c5", name: "Nordic Curl (Negatif)", target: "Hamstring", muscle: "Bacak", repRange: "4-8", type: "isolation", cue: "Ayaklar kanepe altında, yavaşça öne düş, elle iterek dön", alts: ["Sliding Leg Curl (Havlu)", "Glute Bridge (Tek Bacak)"], homeKg: 70 },
      { id: "ev-c6", name: "Hollow Body Hold", target: "Core", muscle: "Karın", repRange: "30-45", type: "isolation", cue: "Saniye tut: bel yere yapışık, kollar kulak yanında", alts: ["Plank", "Dead Bug"], homeKg: 25 },
    ],
  },
];

/// Ara / hastalık dönemi — 2 gün hafif mobilite + vücut ağırlığı, 2'şer set.
/// Amaç performans değil: kan dolaşımı, eklem açıklığı, ritmi koruma.
export const LIGHT_PROGRAM = [
  {
    id: 21, shortDay: "PZT", fullDay: "PAZARTESİ", code: "HAFİF A",
    title: "Mobilite + Hafif İtiş",
    subtitle: "RPE 5-6'yı geçme, nefes rahat kalsın",
    exercises: [
      { id: "hf-a1", name: "Cat-Cow + Thoracic Rotation", target: "Omurga Mobilitesi", muscle: "Mobilite", repRange: "8-10", type: "isolation", cue: "Yavaş nefesle, ağrısız aralıkta hareket et", alts: ["Child's Pose", "90/90 Hip Switch"], homeKg: 5, sets: 2, restSec: 45 },
      { id: "hf-a2", name: "Duvar Şınavı (Wall Push-Up)", target: "Göğüs", muscle: "Göğüs", repRange: "12-15", type: "compound", cue: "Hafif açı, tam kontrol; zorlanmadan bitir", alts: ["Şınav (Diz Üstü)", "Şınav (Push-Up)"], homeKg: 25, sets: 2, restSec: 60 },
      { id: "hf-a3", name: "Sırt Çantası Row (Hafif)", target: "Sırt", muscle: "Sırt", repRange: "10-12", type: "compound", cue: "Az kitap, kürekleri nazikçe sıkıştır", alts: ["Masa Altı Row (Inverted Row)", "Band Pull-Apart"], homeKg: 10, sets: 2, restSec: 60 },
      { id: "hf-a4", name: "Glute Bridge", target: "Kalça", muscle: "Bacak", repRange: "12-15", type: "isolation", cue: "Tepede 1 sn sık, beli zorlama", alts: ["Bird Dog", "Dead Bug"], homeKg: 30, sets: 2, restSec: 45 },
      { id: "hf-a5", name: "Dead Bug", target: "Core Stabilite", muscle: "Karın", repRange: "8-10", type: "isolation", cue: "Bel yere yapışık, yavaş ve kontrollü", alts: ["Plank (Diz Üstü)", "Bird Dog"], homeKg: 12, sets: 2, restSec: 45 },
    ],
  },
  {
    id: 22, shortDay: "PER", fullDay: "PERŞEMBE", code: "HAFİF B",
    title: "Mobilite + Hafif Bacak",
    subtitle: "Eklemleri yağla, kası uyandır, yorma",
    exercises: [
      { id: "hf-b1", name: "90/90 Hip Switch", target: "Kalça Mobilitesi", muscle: "Mobilite", repRange: "8-10", type: "isolation", cue: "Dizleri yanlara devir, gövde dik kalsın", alts: ["Cat-Cow + Thoracic Rotation", "Child's Pose"], homeKg: 5, sets: 2, restSec: 45 },
      { id: "hf-b2", name: "Sandalye Squat (Box Squat)", target: "Quadriceps", muscle: "Bacak", repRange: "10-12", type: "compound", cue: "Sandalyeye hafifçe değip kalk, dizler dışa", alts: ["Reverse Lunge (Destekli)", "Glute Bridge"], homeKg: 45, sets: 2, restSec: 60 },
      { id: "hf-b3", name: "Şınav (Diz Üstü)", target: "Göğüs", muscle: "Göğüs", repRange: "10-15", type: "compound", cue: "Vücut dizden başa tek çizgi, rahat tempo", alts: ["Duvar Şınavı (Wall Push-Up)", "Şınav (Push-Up)"], homeKg: 35, sets: 2, restSec: 60 },
      { id: "hf-b4", name: "Standing Calf Raise (Basamak)", target: "Kalf", muscle: "Kalf", repRange: "15-20", type: "isolation", cue: "Tam esneme, tepede bekle, acele etme", alts: ["Seated Calf Raise (Çanta Dizde)"], homeKg: 84, sets: 2, restSec: 45 },
      { id: "hf-b5", name: "Bird Dog", target: "Core + Bel", muscle: "Karın", repRange: "8-10", type: "isolation", cue: "Karşı kol-bacak uzanır, kalça dönmesin", alts: ["Dead Bug", "Plank (Diz Üstü)"], homeKg: 12, sets: 2, restSec: 45 },
    ],
  },
];

/// Moda göre etkin program. final: salon günlerinin ilk 4 hareketi (kopya,
/// orijinal program değişmez). normal/donus: salon programının kendisi.
export function effectiveProgram(profile, gymProgram) {
  const mode = modeOf(profile);
  if (mode === "ev") return HOME_PROGRAM;
  if (mode === "ara" || mode === "hasta") return LIGHT_PROGRAM;
  if (mode === "final") {
    return (gymProgram || []).map((day) => ({
      ...day,
      subtitle: `${day.subtitle || ""} • Final: ilk 4 hareket`.trim(),
      exercises: (day.exercises || []).slice(0, 4).map((ex) => ({ ...ex })),
    }));
  }
  return gymProgram || [];
}

/// Yük katsayısı: dönüş/deload %70, hastalık %50 (çakışırsa en düşük geçerli).
export function loadFactor(profile) {
  const mode = modeOf(profile);
  let factor = 1;
  if (mode === "donus" || profile?.deloadMode) factor = Math.min(factor, 0.7);
  if (mode === "hasta") factor = Math.min(factor, 0.5);
  return factor;
}

/// Ana ekran banner'ı: normal modda null, diğerlerinde {title, text}.
/// lifeModeUntil varsa kalan günü de söyler.
export function modeBanner(profile) {
  const mode = modeOf(profile);
  if (mode === "normal") return null;
  const info = LIFE_MODES[mode];
  let text = info.desc;
  if (profile?.lifeModeUntil) {
    const today = isoToday();
    const diff = Math.round((Date.parse(profile.lifeModeUntil) - Date.parse(today)) / 86400000);
    if (diff > 0) text += ` Bitmesine ${diff} gün kaldı (${profile.lifeModeUntil}).`;
    else if (diff === 0) text += " Bugün son gün.";
    else text += ` Süresi ${-diff} gün önce doldu; modu güncellemek ister misin?`;
  }
  if (profile?.lifeModeNote) text += ` Not: ${profile.lifeModeNote}`;
  return { title: `${info.emoji} ${info.label}`, text };
}

/// Mod değişikliğini profile uygular, YENİ profile nesnesi döndürür.
/// mode "normal" ise mod alanlarını temizler. donus varsayılan 7 gün sürer.
export function applyLifeModePatch(profile, { mode, days, note } = {}) {
  const next = { ...(profile || {}) };
  const valid = mode && LIFE_MODES[mode] ? mode : "normal";
  if (valid === "normal") {
    next.lifeMode = "normal";
    next.lifeModeSince = null;
    next.lifeModeUntil = null;
    next.lifeModeNote = "";
    return next;
  }
  const today = isoToday();
  const span = Number(days) > 0 ? Math.round(Number(days)) : valid === "donus" ? 7 : null;
  next.lifeMode = valid;
  next.lifeModeSince = today;
  next.lifeModeUntil = span ? addDaysIso(today, span) : null;
  next.lifeModeNote = note ? String(note).trim() : "";
  return next;
}

// --- tarih yardımcıları (yerel gün, UTC kayması yok) ---
function isoToday() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function addDaysIso(iso, days) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
