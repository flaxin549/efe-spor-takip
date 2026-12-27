/// KYK menü motoru — saf fonksiyonlar (storage/UI yok, test edilebilir).
/// Sınıflandırıcı kural tabanlıdır; kcal/protein standart KYK porsiyonu tahminidir.
/// Bilinmeyen kalemde muhafazakâr tahmin + estimated:true ("tahmini" işareti).
/// Emir dili katıdır: YE / YARIM / YEME. Alternatif sunulmaz.

import { EMBEDDED_KYK_MENU } from "../data/kykMenu.js";

/// Türkçe normalize: küçük harf + aksan sadeleştirme (eşleştirme için)
export function normTr(s) {
  return String(s || "")
    .toLocaleLowerCase("tr-TR")
    .replaceAll("ı", "i").replaceAll("ş", "s").replaceAll("ğ", "g")
    .replaceAll("ü", "u").replaceAll("ö", "o").replaceAll("ç", "c")
    .replace(/\s+/g, " ").trim();
}

const has = (n, ...words) => words.some((w) => n.includes(w));

/// Kalemi sınıflandırır: {cat, kcal, protein, estimated}
/// Sıra önemli: tatlı/kızartma/hamur, protein kelimesi içerse bile önce yakalanır
/// (örn. "Ispanaklı Börek", "Peynirli Açma", "Çikolatalı Milföy Börek").
export function classifyItem(name) {
  const n = normTr(name);
  // Tatlı
  if (has(n, "sekerpare", "baklava", "sutlac", "kazandibi", "profiterol", "tiramisu",
    "revani", "kunefe", "asure", "puding", "muhallebi", "tatli", "cikolatali", "helva"))
    return { cat: "dessert", kcal: 320, protein: 4, estimated: false };
  // Kızartma
  if (has(n, "kizartma", "kroket", "cipsi", "cips", "kizarmis", "sigara boregi", "pacanga"))
    return { cat: "fried", kcal: has(n, "kroket") ? 260 : 310, protein: 4, estimated: false };
  // Hamur işi
  if (has(n, "acma", "pogaca", "borek", "milfoy", "kek", "kurabiye", "simit", "gozleme",
    "pide", "lahmacun", "pizza", "kruvasan", "corek", "katmer", "bazlama"))
    return {
      cat: "pastry",
      kcal: has(n, "simit") ? 270 : has(n, "milfoy", "borek") ? 340 : 300,
      protein: has(n, "peynirli", "kasarli") ? 8 : 6,
      estimated: false,
    };
  // İşlenmiş et (sosis/sucuk/salam) — protein kalitesi düşük, yağ+tuz yüksek
  if (has(n, "sosis", "sucuk", "salam"))
    return { cat: "processed", kcal: 230, protein: 7, estimated: false };
  // Yumurta
  if (has(n, "haslanmis yumurta", "haslama yumurta"))
    return { cat: "egg", kcal: 78, protein: 6, estimated: false };
  if (has(n, "omlet"))
    return { cat: "egg", kcal: has(n, "kasarli", "peynirli") ? 220 : 185, protein: has(n, "kasarli", "peynirli") ? 14 : 11, estimated: false };
  if (has(n, "menemen"))
    return { cat: "egg", kcal: 165, protein: 8, estimated: false };
  if (has(n, "yumurta"))
    return { cat: "egg", kcal: 120, protein: 7, estimated: true };
  // Çorba
  if (has(n, "corba", "corbasi")) {
    if (has(n, "mercimek")) return { cat: "soup", kcal: 150, protein: 7, estimated: false };
    if (has(n, "tarhana")) return { cat: "soup", kcal: 140, protein: 5, estimated: false };
    if (has(n, "yayla")) return { cat: "soup", kcal: 130, protein: 5, estimated: false };
    if (has(n, "dugun")) return { cat: "soup", kcal: 155, protein: 7, estimated: false };
    if (has(n, "misir")) return { cat: "soup_cream", kcal: 180, protein: 4, estimated: false };
    if (has(n, "kremali", "krema")) return { cat: "soup_cream", kcal: 190, protein: 4, estimated: false };
    return { cat: "soup", kcal: 150, protein: 5, estimated: true };
  }
  // Çiğ köfte / kısır (bulgur bazlı) — "köfte" eşleşmesinden önce
  if (has(n, "cig kofte", "kisir"))
    return { cat: "bulgur_dish", kcal: 225, protein: 6, estimated: false };
  // Ana protein (et/tavuk/balık)
  if (has(n, "doner"))
    return { cat: "protein_main", kcal: 380, protein: 26, estimated: false };
  if (has(n, "kofte"))
    return { cat: "protein_main", kcal: 300, protein: 24, estimated: false };
  if (has(n, "tavuk", "pilic", "hindi"))
    return { cat: "protein_main", kcal: has(n, "begendili", "soslu", "kremali") ? 330 : 290, protein: 31, estimated: false };
  if (has(n, "balik", "hamsi", "somon", "levrek", "cipura", "uskumru"))
    return { cat: "protein_main", kcal: 280, protein: 30, estimated: false };
  if (has(n, "etli", "dana", "kuzu", "kavurma", "tas kebabi", "kebap", "biftek", "antrikot", "sote", "guvec", "haslama et"))
    return { cat: "protein_main", kcal: 320, protein: 28, estimated: true };
  // Baklagil ana yemek
  if (has(n, "kuru fasulye", "nohut yemegi", "mercimek yemegi", "barbunya"))
    return { cat: "legume", kcal: 280, protein: 13, estimated: false };
  // Peynir / süt ürünleri
  if (has(n, "kasar"))
    return { cat: "cheese", kcal: 110, protein: 7, estimated: false };
  if (has(n, "krem peynir"))
    return { cat: "cheese_cream", kcal: 95, protein: 2, estimated: false };
  if (has(n, "beyaz peynir", "ezine"))
    return { cat: "cheese", kcal: 90, protein: 5, estimated: false };
  if (has(n, "lor", "kesik", "cokelek"))
    return { cat: "cheese", kcal: 85, protein: 8, estimated: false };
  if (has(n, "peynir"))
    return { cat: "cheese", kcal: 100, protein: 6, estimated: true };
  if (has(n, "yogurt", "ayran", "cacik"))
    return { cat: "dairy", kcal: 95, protein: 5, estimated: false };
  if (has(n, "sut"))
    return { cat: "dairy", kcal: 120, protein: 6, estimated: false };
  // Pilav / makarna / bulgur
  if (has(n, "bulgur"))
    return { cat: "bulgur", kcal: 260, protein: 7, estimated: false };
  if (has(n, "pilav", "pirinc"))
    return { cat: "rice", kcal: 305, protein: 5, estimated: false };
  if (has(n, "makarna", "spagetti", "eriste", "kuskus"))
    return { cat: "pasta", kcal: 320, protein: 9, estimated: false };
  // Patates salatası / püresi
  if (has(n, "patates salatasi", "patates puresi"))
    return { cat: "potato", kcal: 205, protein: 3, estimated: false };
  // Etsiz sebze yemeği
  if (has(n, "etsiz") || has(n, "taze fasulye", "patlican", "kabak", "ispanak yemegi",
    "bamya", "pirasa", "karnabahar", "brokoli", "bezelye", "mantar", "semizotu", "enginar"))
    return {
      cat: "veg_dish",
      kcal: has(n, "patates") ? 225 : 175,
      protein: 4,
      estimated: false,
    };
  if (has(n, "patates"))
    return { cat: "potato", kcal: 220, protein: 4, estimated: true };
  // Salata / söğüş / zeytin / meyve
  if (has(n, "salata", "sogus", "mevsim sebzeleri", "yesillik", "domates", "salatalik"))
    return { cat: "salad", kcal: 45, protein: 1, estimated: false };
  if (has(n, "zeytin") && !n.includes("zeytinyag"))
    return { cat: "olive", kcal: 60, protein: 0, estimated: false };
  if (has(n, "elma", "armut", "portakal", "mandalina", "muz", "meyve", "kavun", "karpuz", "uzum"))
    return { cat: "fruit", kcal: 85, protein: 1, estimated: true };
  if (has(n, "ekmek"))
    return { cat: "bread", kcal: 75, protein: 2, estimated: false };
  if (has(n, "bal", "recel", "pekmez", "tahin", "fistik ezmesi", "nutella", "tereyagi", "margarin"))
    return { cat: "spread", kcal: 130, protein: 1, estimated: false };
  if (has(n, "corba")) return { cat: "soup", kcal: 150, protein: 5, estimated: true };
  // Bilinmeyen: muhafazakâr tahmin
  return { cat: "unknown", kcal: 250, protein: 6, estimated: true };
}

const REASON = {
  dessert: "Tatlı yasak. Şeker kalorisi hedefi yer, proteini sıfır.",
  fried: "Kızartma yasak. Yağ emmiş kalori, protein yok.",
  pastry: "Hamur işi yasak. Rafine un + yağ; tokluk vermeden kalori yakar.",
  processed: "İşlenmiş et: yağ ve tuz yüksek, protein kalitesi düşük. Yeme.",
  egg: "Saf protein. Tabağın ilk biteni bu olacak.",
  soup: "Hacim + tokluk, kalorisi düşük. İç.",
  soup_cream: "Kremalı/nişastalı çorba: gizli kalori. Yarım kase.",
  protein_main: "Ana protein kaynağın. Tamamını bitir, sosunu sıyırma.",
  legume: "Baklagil: protein + lif. Bitir.",
  cheese: "Protein + kalsiyum. Ye.",
  cheese_cream: "Krem peynir: yağ çok, protein yok denecek kadar az. Yeme.",
  dairy: "Yoğurt/ayran: protein + tokluk. Ye/iç.",
  salad: "Hacim bedava. Tabağı doldur.",
  olive: "Birkaç tane ye, fazlası yağ kalorisi.",
  fruit: "Meyve: lif + vitamin. Ye, ikincisini alma.",
  spread: "Şeker/yağ bombası. Yeme.",
  unknown: "Bu kalemi tanımıyorum; muhafazakâr tahminle yarım porsiyon. Protein değilse bırak.",
};

/// Tek öğün için emir listesi üretir.
/// ctx: {isTraining, goal, trendStatus} trendStatus: calorieAdvice status
/// ("slow" cut yavaş → karbonhidrat bir kademe kısılır; "fast" → antrenman günü gevşer)
export function mealVerdicts(items, ctx = {}) {
  const { isTraining = true, goal = "cut", trendStatus = null } = ctx;
  const classified = (items || []).map((name) => ({ name, ...classifyItem(name) }));
  const hasProteinMain = classified.some((c) => c.cat === "protein_main" || c.cat === "legume");
  const soups = classified.filter((c) => c.cat === "soup" || c.cat === "soup_cream");
  const bestSoup = soups.length > 1
    ? [...soups].sort((a, b) => b.protein - a.protein || a.kcal - b.kcal)[0]
    : null;
  const strictCarb = goal === "cut" && trendStatus === "slow";
  const looseCarb = goal === "cut" && trendStatus === "fast";

  return classified.map((c) => {
    let verdict, reason = REASON[c.cat] || "";
    switch (c.cat) {
      case "dessert": case "fried": case "pastry": case "processed":
      case "cheese_cream": case "spread":
        verdict = "YEME"; break;
      case "egg": case "protein_main": case "legume": case "cheese":
      case "dairy": case "salad": case "fruit":
        verdict = "YE"; break;
      case "olive":
        verdict = "YARIM"; break;
      case "soup": case "soup_cream":
        if (bestSoup && c !== bestSoup) {
          verdict = "YEME";
          reason = `İki çorba var; ${bestSoup.name} içilecek, ikinci kase yok.`;
        } else {
          verdict = c.cat === "soup_cream" ? "YARIM" : "YE";
        }
        break;
      case "veg_dish":
        if (hasProteinMain) {
          verdict = "YEME";
          reason = "Etsiz alternatif bu; proteinli ana yemeği seçtin. İkisini birden alma.";
        } else {
          verdict = "YE";
          reason = "Proteinli ana yemek yok; sebze yemeğini bitir, protein açığını BİM planıyla kapat.";
        }
        break;
      case "bulgur":
        verdict = isTraining ? "YE" : "YARIM";
        reason = isTraining
          ? "Bulgur: lifli karbonhidrat, antrenman günü tam porsiyon."
          : "OFF günü bulgur yarım. Karbonhidratı kıs, proteini kısmı yok.";
        if (strictCarb && isTraining) { verdict = "YARIM"; reason = "Kilo yavaş iniyor: bulgur bile yarım. Açığı buradan kapatıyoruz."; }
        break;
      case "rice": case "pasta":
        if (isTraining) {
          verdict = looseCarb ? "YE" : "YARIM";
          reason = looseCarb
            ? "Kilo hızlı iniyor, kas riski var: antrenman günü tam porsiyon ye."
            : "Antrenman günü yarım porsiyon. Fazlası yağ olarak döner.";
        } else {
          verdict = "YEME";
          reason = "OFF günü pilav/makarna yok. Karbonhidrat hakkın yulaftan geldi.";
        }
        break;
      case "bulgur_dish": case "potato":
        verdict = isTraining && !strictCarb ? "YARIM" : "YEME";
        reason = verdict === "YARIM"
          ? "Bulgur/patates bazlı, yağlı: yarım porsiyon, fazlası yok."
          : "OFF günü (veya kilo yavaşken) bu tabak yok. Nişasta + yağ, protein yok.";
        break;
      case "bread":
        verdict = isTraining ? "YARIM" : "YEME";
        reason = isTraining ? "Ekmek hakkı 1 dilim. İkincisi yok." : "OFF günü ekmek yok.";
        break;
      default:
        verdict = "YARIM";
    }
    const factor = verdict === "YE" ? 1 : verdict === "YARIM" ? 0.5 : 0;
    return {
      ...c, verdict, reason,
      plannedKcal: Math.round(c.kcal * factor),
      plannedProtein: Math.round(c.protein * factor * 10) / 10,
    };
  });
}

/// Günün iki öğünü + toplamlar
export function dayVerdicts(day, ctx = {}) {
  const breakfast = day?.breakfast?.length ? mealVerdicts(day.breakfast, ctx) : null;
  const dinner = day?.dinner?.length ? mealVerdicts(day.dinner, ctx) : null;
  const sum = (list, k) => (list || []).reduce((s, v) => s + v[k], 0);
  return {
    breakfast, dinner,
    plannedKcal: Math.round(sum(breakfast, "plannedKcal") + sum(dinner, "plannedKcal")),
    plannedProtein: Math.round((sum(breakfast, "plannedProtein") + sum(dinner, "plannedProtein")) * 10) / 10,
    hasMenu: !!(breakfast || dinner),
  };
}

/// Gömülü + yüklenen menüleri ÖĞÜN ÖĞÜN birleştirir: yüklenen kahvaltı
/// sadece kahvaltıyı, yüklenen akşam sadece akşamı ezer; öbür öğün
/// (gömülü ya da daha önce yüklenmiş) aynen kalır.
export function mergeMenus(uploaded) {
  const days = {};
  for (const [date, day] of Object.entries(EMBEDDED_KYK_MENU)) {
    days[date] = { breakfast: day.breakfast || null, dinner: day.dinner || null };
  }
  const uploadedDays = uploaded?.days || {};
  for (const [date, day] of Object.entries(uploadedDays)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && day && typeof day === "object") {
      const base = days[date] || { breakfast: null, dinner: null };
      days[date] = {
        breakfast: Array.isArray(day.breakfast) && day.breakfast.length ? day.breakfast : base.breakfast,
        dinner: Array.isArray(day.dinner) && day.dinner.length ? day.dinner : base.dinner,
      };
    }
  }
  return days;
}

export function menuForDate(uploaded, dateKey) {
  const days = mergeMenus(uploaded);
  const day = days[dateKey] || null;
  const isUploaded = !!(uploaded?.days && uploaded.days[dateKey]);
  return { day, source: day ? (isUploaded ? "yüklediğin tablo" : "gömülü veri (kykmenu.com.tr)") : null };
}

// ---------- Aylık tablo metin ayrıştırıcı ----------

const MONTHS_TR = {
  ocak: 1, subat: 2, mart: 3, nisan: 4, mayis: 5, haziran: 6,
  temmuz: 7, agustos: 8, eylul: 9, ekim: 10, kasim: 11, aralik: 12,
};

function isoDate(y, m, d) {
  if (!(y >= 2020 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCDate() !== d || dt.getUTCMonth() !== m - 1) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/// Uzunluğu koruyan normalize (indeksler orijinal satırla aynı kalır)
function normKeepLen(s) {
  return String(s || "").toLocaleLowerCase("tr-TR")
    .replaceAll("ı", "i").replaceAll("ş", "s").replaceAll("ğ", "g")
    .replaceAll("ü", "u").replaceAll("ö", "o").replaceAll("ç", "c");
}

function splitItems(text) {
  return String(text || "")
    .split(/[,;•·\t|]+/)
    .map((s) => s.replace(/^[\s\-*•·\d.)]+/, "").trim())
    .filter((s) => s.length > 1 && !/^(kahvalti|aksam|sabah|ogle|menu)$/.test(normTr(s)));
}

/// Esnek formatlar:
///  21.12.2026 Kahvaltı: a, b  Akşam: c, d
///  21 Aralık 2026 Pazartesi \n Kahvaltı: ... \n Akşam: ...
///  21/12/2026 | a, b | c, d        (tablo kopyası, sekme de olur)
///  21 Kahvaltı: ...                 (ay/yıl parametrelerinden)
/// Dönen: {days: {"YYYY-MM-DD": {breakfast:[], dinner:[]|null}}, count}
/// onlyMeal: "breakfast" | "dinner" verilirse sadece o öğün alınır;
/// etiketsiz satırlar o öğüne yazılır, öbür öğünün kalemleri atılır.
export function parseMenuText(text, { month, year, onlyMeal } = {}) {
  const days = {};
  let current = null; // {date, meal}
  const ensure = (date) => (days[date] = days[date] || { breakfast: [], dinner: [] });
  const addItems = (date, meal, items) => {
    if (!date || !items.length) return;
    if (onlyMeal && meal !== onlyMeal) return;
    const day = ensure(date);
    for (const it of items) if (!day[meal].includes(it)) day[meal].push(it);
  };

  for (const rawLine of String(text || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const n = normKeepLen(line);

    // Tarih bul
    let date = null, rest = line;
    let m = line.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) { date = isoDate(+m[1], +m[2], +m[3]); rest = line.slice(m.index + m[0].length); }
    if (!date) {
      m = line.match(/(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?/);
      if (m) {
        const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : year;
        date = isoDate(y, +m[2], +m[1]);
        rest = line.slice(m.index + m[0].length);
      }
    }
    if (!date) {
      m = n.match(/(\d{1,2})\s+(ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik)(?:\s+(\d{4}))?/);
      if (m) {
        date = isoDate(m[3] ? +m[3] : year, MONTHS_TR[m[2]], +m[1]);
        // rest: orijinal satırda ay adından sonrasını kabaca al
        const idx = n.indexOf(m[2]) + m[2].length;
        rest = line.slice(Math.min(idx, line.length));
        rest = rest.replace(/^\s*\d{4}/, "");
      }
    }
    if (!date && month && year) {
      m = line.match(/^(\d{1,2})(?:\s|$|[.)-])/);
      if (m && +m[1] >= 1 && +m[1] <= 31 && (/kahvalti|aksam|sabah/.test(n) || /[\t|]/.test(line) || (onlyMeal && line.includes(",")))) {
        date = isoDate(year, month, +m[1]);
        rest = line.slice(m[0].length);
      }
    }

    if (date) {
      current = { date, meal: onlyMeal || "breakfast" };
      ensure(date);
    }
    if (!current) continue;

    // Öğün etiketleri satırı böl
    const body = date ? rest : line;
    const bn = normKeepLen(body);
    const labelRe = /(kahvalti|sabah|aksam|ogle)\s*[:-]/g;
    const labels = [...bn.matchAll(labelRe)];
    if (labels.length) {
      labels.forEach((lm, i) => {
        const meal = lm[1] === "aksam" || lm[1] === "ogle" ? "dinner" : "breakfast";
        const start = lm.index + lm[0].length;
        const end = i + 1 < labels.length ? labels[i + 1].index : body.length;
        addItems(current.date, meal, splitItems(body.slice(start, end)));
        current.meal = meal;
      });
    } else if (body.includes("|") || body.includes("\t")) {
      // Tablo satırı: ilk hücre kahvaltı, ikinci akşam
      const cells = body.split(/[|\t]/).map((c) => c.trim()).filter(Boolean);
      if (cells.length >= 2) {
        addItems(current.date, "breakfast", splitItems(cells[0]));
        addItems(current.date, "dinner", splitItems(cells[1]));
      } else if (cells.length === 1) {
        addItems(current.date, current.meal, splitItems(cells[0]));
      }
    } else {
      const items = splitItems(body.replace(/^(pazartesi|sali|carsamba|persembe|cuma|cumartesi|pazar)\b/i, ""));
      // Sadece gün adı içeren satırı yemeğe çevirme
      if (items.length && !/^(pazartesi|sali|carsamba|persembe|cuma|cumartesi|pazar)$/.test(normTr(body))) {
        addItems(current.date, current.meal, items);
      }
    }
  }

  for (const [date, day] of Object.entries(days)) {
    if (!day.breakfast.length && !day.dinner.length) delete days[date];
    else {
      if (!day.breakfast.length) day.breakfast = null;
      if (!day.dinner.length) day.dinner = null;
    }
  }
  return { days, count: Object.keys(days).length };
}

/// PT AI fotoğraf cevabından JSON menü çıkarır ve doğrular.
/// onlyMeal verilirse sadece o öğün alınır, öbürü null kalır.
export function parseMenuJson(text, onlyMeal) {
  const m = String(text || "").match(/\{[\s\S]*\}/);
  if (!m) return { days: {}, count: 0 };
  let obj;
  try { obj = JSON.parse(m[0]); } catch { return { days: {}, count: 0 }; }
  const rawDays = obj.days || obj;
  const days = {};
  for (const [date, day] of Object.entries(rawDays || {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !day || typeof day !== "object") continue;
    const clean = (arr) => (Array.isArray(arr)
      ? arr.map((s) => String(s).trim()).filter((s) => s.length > 1).slice(0, 12)
      : []);
    const breakfast = onlyMeal === "dinner" ? [] : clean(day.breakfast || day.kahvalti);
    const dinner = onlyMeal === "breakfast" ? [] : clean(day.dinner || day.aksam);
    if (breakfast.length || dinner.length) {
      days[date] = { breakfast: breakfast.length ? breakfast : null, dinner: dinner.length ? dinner : null };
    }
  }
  return { days, count: Object.keys(days).length };
}

// ---------- Protein açığı + BİM kapatma planı ----------

/// Öğün planı metninden KYK dışı protein tahmini (lor/whey/füme/ton/nohut/yulaf…)
export function planOtherProtein(meals) {
  let protein = 0;
  const found = [];
  for (const meal of meals || []) {
    const n = normTr(meal);
    if (n.includes("kyk") && !/(lor|whey|fume|ton|nohut|yulaf)/.test(n)) continue;
    const grab = (re, perGram, label) => {
      const m = n.match(re);
      if (m) { const p = Math.round(+m[1].replace(",", ".") * perGram); protein += p; found.push(`${label} ~${p}g`); }
    };
    grab(/(\d+(?:[.,]\d+)?)\s*g?\s*(?:aknaz|mis\s*)?lor/, 0.15, "lor");
    grab(/(\d+(?:[.,]\d+)?)\s*olcek whey/, 24, "whey");
    grab(/(\d+(?:[.,]\d+)?)\s*g?\s*(?:pilic\s*)?fume/, 0.19, "füme");
    if (n.includes("ton")) { protein += 20; found.push("ton 80g ~20g"); }
    if (n.includes("nohut")) { protein += 12; found.push("nohut 175g ~12g"); }
    grab(/(\d+(?:[.,]\d+)?)\s*g?\s*(?:islatilmis\s*)?yulaf/, 0.13, "yulaf");
    if (n.includes("lavas")) { protein += 8; found.push("lavaş ~8g"); }
  }
  return { protein, found };
}

function packGrams(item) {
  const m = String(item.name || "").match(/\((\d+)\s*[x×]\s*(\d+)\s*g\)/) ||
    String(item.name || "").match(/\((\d+(?:[.,]\d+)?)\s*(kg|g)\)/i);
  if (!m) return null;
  if (m[2] && /^\d+$/.test(m[2])) return +m[1] * +m[2];
  const v = parseFloat(String(m[1]).replace(",", "."));
  return m[2]?.toLowerCase() === "kg" ? v * 1000 : v;
}

/// Açığı gram gram kapatır: en ucuz TL/g önce, günlük pratik tavanlarla.
/// Dönen satırlar: {name, grams, protein, cost, stock}
export function bimGapPlan(gapProtein, market) {
  if (!(gapProtein > 0)) return { lines: [], covered: 0, totalCost: 0, remaining: 0 };
  const CAPS = { lor: 300, whey: 60, fume: 150, ton: 160, nohut: 200 };
  const candidates = (market || [])
    .filter((m) => m.proteinPerPack > 0 && m.price > 0 && CAPS[m.id] && packGrams(m))
    .map((m) => ({
      ...m,
      grams: packGrams(m),
      proteinPerGram: m.proteinPerPack / packGrams(m),
      tlPerProtein: m.price / m.proteinPerPack,
      cap: CAPS[m.id],
    }))
    .sort((a, b) => a.tlPerProtein - b.tlPerProtein);

  const lines = [];
  let remaining = gapProtein;
  for (const c of candidates) {
    if (remaining <= 2) break;
    const needGrams = Math.ceil((remaining / c.proteinPerGram) / 10) * 10;
    const grams = Math.min(c.cap, needGrams);
    if (grams < 10) continue;
    const protein = Math.round(grams * c.proteinPerGram);
    lines.push({
      id: c.id, name: c.name, grams, protein,
      cost: Math.round((c.price * grams / c.grams) * 10) / 10,
      stock: c.stock ?? 0,
    });
    remaining -= protein;
  }
  return {
    lines,
    covered: lines.reduce((s, l) => s + l.protein, 0),
    totalCost: Math.round(lines.reduce((s, l) => s + l.cost, 0) * 10) / 10,
    remaining: Math.max(0, Math.round(remaining)),
  };
}

// ---------- Uyum / streak / telafi ----------

/// compliance: {"YYYY-MM-DD": {breakfast:"uydum"|"uymadim", dinner:...}}
export function complianceStats(compliance, todayKey) {
  const entries = Object.entries(compliance || {}).sort(([a], [b]) => a.localeCompare(b));
  let marked = 0, ok = 0, marked7 = 0, ok7 = 0;
  const cutoff7 = shiftDate(todayKey, -6);
  for (const [date, day] of entries) {
    for (const meal of ["breakfast", "dinner"]) {
      const v = day?.[meal];
      if (v !== "uydum" && v !== "uymadim") continue;
      marked += 1; if (v === "uydum") ok += 1;
      if (date >= cutoff7 && date <= todayKey) { marked7 += 1; if (v === "uydum") ok7 += 1; }
    }
  }
  // Streak: bugün işaretlenmemişse dünden başla; bir günde işaretli öğünlerin
  // hepsi "uydum" ise gün temiz sayılır.
  let streak = 0;
  let cursor = todayKey;
  const dayClean = (date) => {
    const day = compliance?.[date];
    if (!day) return null;
    const vals = ["breakfast", "dinner"].map((k) => day[k]).filter(Boolean);
    if (!vals.length) return null;
    return vals.every((v) => v === "uydum");
  };
  if (dayClean(cursor) === null) cursor = shiftDate(cursor, -1);
  while (dayClean(cursor) === true) { streak += 1; cursor = shiftDate(cursor, -1); if (streak > 365) break; }
  return {
    marked, ok,
    score: marked ? Math.round((ok / marked) * 100) : null,
    score7: marked7 ? Math.round((ok7 / marked7) * 100) : null,
    streak,
  };
}

export function shiftDate(dateKey, deltaDays) {
  const d = new Date(`${dateKey}T12:00:00`);
  d.setDate(d.getDate() + deltaDays);
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/// Uymama telafisi: sonraki öğün net emirlerle düzeltilir, protein hedefi düşmez.
export function compensationPlan(meal) {
  if (meal === "breakfast") {
    return [
      "Akşam KYK: sadece protein + çorba + salata. Pilav/makarna/ekmek hakkın bugün bitti.",
      "Ara öğünde lor 200g ye; protein hedefi aynen duruyor, kaçamak proteinden kesilmez.",
      "Bugün +20 dk yürüyüş ekle ve suyu 3,5 L'ye tamamla.",
      "Yarın kahvaltıda emirler aynen geçerli; telafi diye öğün atlama.",
    ];
  }
  return [
    "Yarın kahvaltı: sadece yumurta + peynir + söğüş. Hamur işi ve ekmek yok.",
    "Yarın ara öğün karbonhidratı (yulaf/patlak) yarıya in; lor ve whey tam kalır.",
    "Yarın +20 dk yürüyüş ekle, suyu 3,5 L'ye tamamla.",
    "Protein hedefi düşmez: açığı lor/whey ile kapat, kaçamağı karbonhidrattan öde.",
  ];
}

// ---------- Plan ekleri: KYK öğünüyle tek listede birleştirme ----------

/// Plan öğün metnindeki bilinen ekleri (yulaf/lor/whey…) kalem kalem çıkarır.
/// "KYK kahvaltı + 80g yulaf + 1 tk fıstık ezmesi" → [{name, kcal, protein}]
/// Bilinmeyen segment (tarçın, tuzlu su…) atlanır; makro tahmini standarttır.
const EXTRA_FOODS = [
  // [anahtar, kcal/100g, protein/100g] — gram yazıyorsa gramla çarpılır.
  // Lor/füme/ton/nohut değerleri 27.12.2026'da doğrulanan ürün değerleri.
  ["yulaf", 380, 13], ["lor", 108, 15], ["kuru uzum", 300, 3],
  ["fume", 103, 19], ["nohut", 139, 7], ["ton", 190, 24.8],
  ["ekmek", 250, 9],
];
export function parsePlanExtras(mealText) {
  const out = [];
  for (const rawSeg of String(mealText || "").split("+")) {
    const seg = rawSeg.trim().replace(/[()]/g, " ").replace(/\s+/g, " ").trim();
    const n = normTr(seg);
    if (!seg || n.includes("kyk")) continue;
    const grams = Number((n.match(/(\d+(?:[.,]\d+)?)\s*g\b/) || [])[1]?.replace(",", ".")) || null;
    let kcal = null, protein = null;
    let segName = seg;
    const whey = n.match(/(\d+(?:[.,]\d+)?)\s*olcek whey/);
    const peanut = n.match(/(\d+(?:[.,]\d+)?)\s*tk fistik ezmesi/);
    const lavas = n.match(/(\d+)\s*(?:tam bugday\s*)?lavas/);
    const patlak = n.match(/(\d+)\s*pirinc patlagi/);
    if (whey) { const s = +whey[1].replace(",", "."); kcal = 120 * s; protein = 24 * s; }
    else if (peanut) { const s = +peanut[1].replace(",", "."); kcal = 95 * s; protein = 4 * s; }
    else if (lavas) { kcal = 120 * +lavas[1]; protein = 4 * +lavas[1]; }
    else if (patlak) { kcal = 27 * +patlak[1]; protein = 0.5 * +patlak[1]; }
    else {
      const food = EXTRA_FOODS.find(([key]) => n.includes(key));
      if (!food) continue;
      const g = grams || (food[0] === "ton" ? 80 : food[0] === "nohut" ? 175 : food[0] === "fume" ? 60 : food[0] === "ekmek" ? 60 : 100);
      kcal = food[1] * g / 100; protein = food[2] * g / 100;
      if (!grams) segName = `${segName} (${g}g)`;
    }
    out.push({
      name: segName.charAt(0).toLocaleUpperCase("tr-TR") + segName.slice(1),
      kcal: Math.round(kcal), protein: Math.round(protein * 10) / 10,
    });
  }
  return out;
}

/// Günün planını tek görünüme böler: kahvaltı ekleri, ara öğünler,
/// akşam + gece ekleri. Böylece KYK menüsüyle plan ayrı ayrı görünmez.
export function splitPlanMeals(meals) {
  const list = meals || [];
  const dinnerIdx = list.findIndex((m) => normTr(m).includes("kyk aksam"));
  const breakfastExtras = list.length ? parsePlanExtras(list[0]) : [];
  const dinnerExtras = [];
  const dinnerIndices = [];
  const ara = [];
  list.forEach((meal, i) => {
    if (i === 0) return;
    const n = normTr(meal);
    if (i === dinnerIdx || n.includes("yatmadan")) {
      dinnerExtras.push(...parsePlanExtras(meal));
      dinnerIndices.push(i);
    } else ara.push({ index: i, text: meal });
  });
  const sum = (arr, k) => Math.round(arr.reduce((s, x) => s + x[k], 0) * 10) / 10;
  return {
    breakfastExtras, dinnerExtras, ara,
    // Plan listesindeki karşılıklar: kahvaltı her zaman 0. indeks;
    // akşam + gece (yatmadan) öğünleri dinnerIndices içinde.
    // KYK "uydum" toplamı bu indeksleri kapsar (çifte sayım engeli).
    breakfastIndex: list.length ? 0 : null,
    dinnerIndices,
    extrasKcal: Math.round(sum(breakfastExtras, "kcal") + sum(dinnerExtras, "kcal")),
    extrasProtein: sum([...breakfastExtras, ...dinnerExtras], "protein"),
  };
}

// ---------- "Uydum" işaretinden türetilen tüketim toplamı ----------
//
// Kök neden (v4.5 öncesi bug): KykTab.setMark sadece compliance'a yazıyordu,
// ana ekran sayacı (machine.consumedTotals) ise sadece checkedMeals +
// extraFoods sayıyordu; "Uydum" işaretlemek kalori/protein sayacını
// değiştirmiyordu. Çözüm türetilen toplamdır: ayrıca bir sayaç saklanmaz,
// toplam her render'da compliance + menü + plandan hesaplanır. İşaret
// kaldırılınca / "uymadim" olunca toplam kendiliğinden düşer.
//
// Karb/yağ/lif KYK kalemlerinde bilinmez; protein kalorisi (protein×4)
// düşüldükten sonra kalan kalori, kalem kategorisine göre karb/yağ arasında
// bölüştürülür. Bu bir TAHMİNDİR (estimated: true) — kcal/protein de
// standart porsiyon tahminidir, karb/yağ bir kademe daha yaklaşıktır.

/// Kalan kalorinin (protein dışı) karb payı, kategori bazlı tahmin.
const CARB_SHARE = {
  dessert: 0.8, fried: 0.45, pastry: 0.65, processed: 0.1, egg: 0.05,
  soup: 0.65, soup_cream: 0.6, protein_main: 0.1, legume: 0.65,
  cheese: 0.1, cheese_cream: 0.15, dairy: 0.5, salad: 0.7, olive: 0,
  fruit: 0.95, spread: 0.6, rice: 0.85, pasta: 0.85, bulgur: 0.85,
  bulgur_dish: 0.7, potato: 0.8, veg_dish: 0.6, bread: 0.8, unknown: 0.55,
};

function estimateCarbFatFiber(kcal, protein, carbShare) {
  const rest = Math.max(0, (Number(kcal) || 0) - (Number(protein) || 0) * 4);
  const carb = (rest * carbShare) / 4;
  return { carb, fat: (rest * (1 - carbShare)) / 9, fiber: carb * 0.07 };
}

/// Plan ekleri (yulaf/lor/whey…) için isimden karb payı tahmini.
function extraCarbShare(name) {
  const n = normTr(name);
  if (has(n, "fistik")) return 0.15;
  if (has(n, "yulaf", "lavas", "patlagi", "ekmek", "uzum")) return 0.82;
  if (has(n, "nohut")) return 0.68;
  if (has(n, "lor", "whey", "fume", "ton")) return 0.1;
  return 0.55;
}

const EMPTY_KYK_TOTALS = {
  kcal: 0, protein: 0, carb: 0, fat: 0, fiber: 0,
  estimated: true, hasAny: false,
  meals: { breakfast: null, dinner: null },
  coveredMealIndices: [], coveredSlots: [],
};

/// compliance'da "uydum" işaretli öğünlerin tüketim toplamı:
/// o öğünün YE/YARIM kalemleri (plannedKcal/plannedProtein) + öğünün plan
/// ekleri (kahvaltı ekleri / akşam+gece ekleri).
/// coveredMealIndices + coveredSlots: bu toplamın kapsadığı plan
/// öğünleri — consumedTotals, aynı öğün checkedMeals ile de işaretliyse
/// plan payını bir kez daha saymasın diye bu öğünleri düşer (çifte sayım
/// engeli). Slotlar customMeals (PT AI planı) varken de eşleşir; akşam
/// Uydum'u yatmadan eklerini de içerdiği için gece slotunu da kapsar.
/// Menü yoksa / işaret yoksa / "uymadim" ise o öğün 0'dır.
export function kykConsumedTotals({ kykMenus, compliance, dateKey, plan, ctx } = {}) {
  const marks = (dateKey && compliance?.[dateKey]) || {};
  if (!dateKey || !plan?.meals?.length) return { ...EMPTY_KYK_TOTALS };
  if (marks.breakfast !== "uydum" && marks.dinner !== "uydum") return { ...EMPTY_KYK_TOTALS };
  const { day } = menuForDate(kykMenus, dateKey);
  if (!day) return { ...EMPTY_KYK_TOTALS };
  const verdicts = dayVerdicts(day, ctx || {});
  const split = splitPlanMeals(plan.meals);

  const mealTotal = (list, extras) => {
    const t = { kcal: 0, protein: 0, carb: 0, fat: 0, fiber: 0 };
    const add = (kcal, protein, share) => {
      t.kcal += kcal; t.protein += protein;
      const est = estimateCarbFatFiber(kcal, protein, share);
      t.carb += est.carb; t.fat += est.fat; t.fiber += est.fiber;
    };
    (list || []).forEach((v) => add(v.plannedKcal, v.plannedProtein, CARB_SHARE[v.cat] ?? 0.55));
    (extras || []).forEach((x) => add(x.kcal, x.protein, extraCarbShare(x.name)));
    return {
      kcal: Math.round(t.kcal),
      protein: Math.round(t.protein * 10) / 10,
      carb: Math.round(t.carb), fat: Math.round(t.fat), fiber: Math.round(t.fiber),
    };
  };

  const meals = { breakfast: null, dinner: null };
  const coveredMealIndices = [];
  const coveredSlots = [];
  if (marks.breakfast === "uydum" && verdicts.breakfast) {
    meals.breakfast = mealTotal(verdicts.breakfast, split.breakfastExtras);
    if (split.breakfastIndex !== null) coveredMealIndices.push(split.breakfastIndex);
    coveredSlots.push("kahvalti");
  }
  if (marks.dinner === "uydum" && verdicts.dinner) {
    meals.dinner = mealTotal(verdicts.dinner, split.dinnerExtras);
    coveredMealIndices.push(...split.dinnerIndices);
    coveredSlots.push("aksam", "gece");
  }
  const parts = [meals.breakfast, meals.dinner].filter(Boolean);
  if (!parts.length) return { ...EMPTY_KYK_TOTALS };
  const sumK = (k) => parts.reduce((s, p) => s + p[k], 0);
  return {
    kcal: Math.round(sumK("kcal")),
    protein: Math.round(sumK("protein")),
    carb: Math.round(sumK("carb")),
    fat: Math.round(sumK("fat")),
    fiber: Math.round(sumK("fiber")),
    estimated: true, hasAny: true, meals, coveredMealIndices, coveredSlots,
  };
}

/// PT AI bağlam metni: günün menüsü + emirler + uyum
export function kykContextText({ dateKey, uploaded, ctx, compliance }) {
  const { day, source } = menuForDate(uploaded, dateKey);
  const stats = complianceStats(compliance, dateKey);
  const today = compliance?.[dateKey] || {};
  const lines = [`KYK MENÜ EMİRLERİ (${dateKey}):`];
  if (!day || (!day.breakfast && !day.dinner)) {
    lines.push("- Bugünün KYK menüsü uygulamada yok (uydurma; Efe'ye menüyü yüklemesini söyle).");
  } else {
    const v = dayVerdicts(day, ctx);
    const fmt = (list) => (list || []).map((x) => `${x.verdict} ${x.name} (~${x.kcal} kcal/${x.protein}g P${x.estimated ? ", tahmini" : ""})`).join("; ");
    if (v.breakfast) lines.push(`- Kahvaltı emirleri: ${fmt(v.breakfast)}`);
    else lines.push("- Kahvaltı menüsü bilinmiyor.");
    if (v.dinner) lines.push(`- Akşam emirleri: ${fmt(v.dinner)}`);
    else lines.push("- Akşam menüsü bilinmiyor.");
    lines.push(`- Emirlerle KYK'dan gelecek: ~${v.plannedKcal} kcal / ~${v.plannedProtein}g protein (kaynak: ${source}; yurt panosuyla doğrulanmalı).`);
  }
  lines.push(`- Uyum: bugün kahvaltı ${today.breakfast || "işaretlenmedi"}, akşam ${today.dinner || "işaretlenmedi"}; streak ${stats.streak} gün; son 7 gün uyum ${stats.score7 === null ? "veri yok" : "%" + stats.score7}.`);
  lines.push("- KYK kuralları katı: tatlı yok, kızartma yok, ekmek antrenman günü 1 dilim / OFF 0, pilav-makarna antrenman yarım / OFF yok. Efe uymadığını söylerse telafi planı ver, protein hedefini düşürme.");
  return lines.join("\n");
}
