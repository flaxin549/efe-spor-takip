/// GÜN KAYITLARI — tek kaynak dökümü + PT AI yemek aksiyonları (saf fonksiyonlar).
///
/// Kök neden (v4.6 öncesi bug): PT AI yemek eklerken öğün slotu yoktu
/// (addFoods sadece isim/kcal taşıyordu), model "akşam yedim"i markMeal
/// indeksiyle tahmin edip kahvaltıyı işaretleyebiliyordu. "Düzelt/temizle"
/// dediğinde clearExtraFoods sadece ekstraları siliyordu; plan tikleri
/// (checkedMeals, öğün başına plan payı) ve KYK "Uydum" işaretleri
/// (kykCompliance) sayaçta kalıyordu. Sayaç = tikler + ekstralar + Uydum
/// olduğu için PT "düzelttim" dese bile toplam şişik kalıyordu (3022 kcal).
///
/// Bu modül üç şeyi tek yerden yönetir:
/// 1. dayEntries: günün her kaydını (tik / Uydum / ekstra) kcal+protein
///    katkısıyla listeler; toplamı machine.consumedTotals ile birebir aynıdır.
///    Ana ekran, Besin ekranı ve PT bağlamı aynı dökümü kullanır.
/// 2. applyDayFoodActions: PT aksiyonlarını uygular — slot zorunlu,
///    kullanıcının açıkça söylediği slot modeli ezer, aynı yemek tekrar
///    eklenmez (dedupe), düzeltme isteği tik+Uydum+ekstra hepsini sıfırlar.
/// 3. resetDayFoodState: kullanıcının "bu günü sıfırla" yolu.

export const MEAL_SLOTS = ["kahvalti", "ara", "aksam", "gece"];
export const SLOT_LABEL = { kahvalti: "Kahvaltı", ara: "Ara öğün", aksam: "Akşam", gece: "Gece" };
export const SLOT_EMOJI = { kahvalti: "🌅", ara: "🥪", aksam: "🌙", gece: "🌌" };

/// Türkçe normalize (eşleştirme için): küçük harf + aksan sadeleştirme
export function normName(s) {
  return String(s || "")
    .toLocaleLowerCase("tr-TR")
    .replaceAll("ı", "i").replaceAll("ş", "s").replaceAll("ğ", "g")
    .replaceAll("ü", "u").replaceAll("ö", "o").replaceAll("ç", "c")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ").trim();
}

/// Herhangi bir slot yazımını kanonik slota çevirir; bilinmiyorsa null.
export function normalizeSlot(v) {
  if (!v) return null;
  const n = normName(v);
  if (MEAL_SLOTS.includes(n)) return n;
  if (/kahvalt|sabah/.test(n)) return "kahvalti";
  if (/aksam/.test(n)) return "aksam";
  if (/gece|yatmadan/.test(n)) return "gece";
  if (/ara|ogle|ikindi|antrenman sonrasi/.test(n)) return "ara";
  return null;
}

/// Plan öğününün slotu: 0 = kahvaltı; "KYK akşam" içeren = akşam
/// (antrenman gününde akşam+gece tek öğün satırındadır, slot akşamdır);
/// sadece "yatmadan" içeren = gece; gerisi ara öğün.
export function slotForPlanMeal(mealsList, index) {
  const list = mealsList || [];
  if (index === 0 && list.length) return "kahvalti";
  const n = normName(list[index]);
  if (/kyk aksam|aksam yemegi/.test(n)) return "aksam";
  if (/yatmadan|gece/.test(n)) return "gece";
  if (/kahvalt/.test(n)) return "kahvalti";
  return "ara";
}

/// Slotun plan listesindeki karşılığı (markMeal "aksam" gibi geldiğinde).
export function planIndexForSlot(mealsList, slot) {
  const list = mealsList || [];
  if (!list.length || !slot) return -1;
  if (slot === "kahvalti") return 0;
  const exact = list.findIndex((_, i) => slotForPlanMeal(list, i) === slot);
  if (exact >= 0) return exact;
  // Antrenman gününde gece, akşam satırının içindedir ("+ yatmadan 150g lor")
  if (slot === "gece") return list.findIndex((m) => /yatmadan/.test(normName(m)));
  return -1;
}

const SLOT_KEYWORDS = [
  ["kahvalti", /kahvalt|sabah/],
  ["ara", /ara ogun|ogle|ikindi/],
  ["aksam", /aksam/],
  ["gece", /gece|yatmadan/],
];

/// Kullanıcı mesajında AÇIKÇA tek bir öğün slotu geçiyorsa onu döndürür.
/// "akşam yediğimi yaz" -> "aksam". İki slot geçiyorsa ("akşam X, gece Y")
/// null döner: o zaman her yemeğin slotunu model ayrı ayrı vermelidir.
/// Amaç: model slotu yanlış tahmin etse bile kullanıcının sözü kazanır.
export function explicitSlotFromText(text) {
  const n = normName(text);
  const found = SLOT_KEYWORDS.filter(([, re]) => re.test(n)).map(([slot]) => slot);
  return found.length === 1 ? found[0] : null;
}

/// Kullanıcı düzeltme/sıfırlama mı istiyor? ("düzelt", "sıfırla", "yanlış olmuş"…)
export function isCorrectionIntent(text) {
  return /duzelt|sifirla|temizle|hepsini sil|yanlis|fazla say|sisik|toplam.*olmali/.test(normName(text));
}

/// İki yemek aynı kayıt mı? Aynı gün içinde: slotlar uyumlu (ikisi de
/// biliniyorsa aynı slot; biri bilinmiyorsa isim+kcal yeter), isim benzer
/// (birebir / biri diğerini içeriyor / kelime örtüşmesi yüksek) ve kcal yakın.
/// Aynı yemek farklı slotta (ara lor + gece lor) meşrudur, engellenmez.
export function isDuplicateFood(existing, candidate) {
  if (!existing || !candidate) return false;
  const slotA = normalizeSlot(existing.slot);
  const slotB = normalizeSlot(candidate.slot);
  if (slotA && slotB && slotA !== slotB) return false;
  const kcalA = Number(existing.kcal) || 0;
  const kcalB = Number(candidate.kcal) || 0;
  if (Math.abs(kcalA - kcalB) > Math.max(20, Math.max(kcalA, kcalB) * 0.12)) return false;
  const a = normName(existing.name);
  const b = normName(candidate.name);
  if (!a || !b) return false;
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length >= 8 && long.includes(short)) return true;
  const wordsA = new Set(a.split(" ").filter((w) => w.length > 2));
  const wordsB = new Set(b.split(" ").filter((w) => w.length > 2));
  if (!wordsA.size || !wordsB.size) return false;
  const shared = [...wordsA].filter((w) => wordsB.has(w)).length;
  return shared / Math.min(wordsA.size, wordsB.size) >= 0.75;
}

/// Günün kayıt dökümü: her tik / Uydum / ekstra ayrı satır, katkısıyla.
/// consumed: machine.consumedTotals çıktısı (tek toplam kaynağı).
/// Satırların kcal/protein toplamı consumed ile birebir aynıdır;
/// Uydum'un kapsadığı tik 0 kcal ile görünür (çifte sayım yok ama kayıt silinebilir).
export function dayEntries({ dailyLog, consumed, kykTotals, complianceDay } = {}) {
  const mealsList = consumed?.mealsList || [];
  const per = consumed?.perMeal || { kcal: 0, protein: 0 };
  const covered = new Set(consumed?.coveredMealIndices || []);
  const entries = [];

  const checked = [...new Set((dailyLog?.checkedMeals || [])
    .map(Number)
    .filter((i) => Number.isInteger(i) && i >= 0 && i < mealsList.length))];
  checked.forEach((i) => {
    const isCovered = covered.has(i);
    entries.push({
      id: `tick-${i}`, kind: "tick", index: i,
      slot: slotForPlanMeal(mealsList, i),
      label: mealsList[i],
      kcal: isCovered ? 0 : per.kcal,
      protein: isCovered ? 0 : per.protein,
      counted: !isCovered,
      note: isCovered ? "Plan tiki — kalorisi KYK \"Uydum\" içinde sayıldı" : "Plan tiki (öğün payı)",
    });
  });

  [["breakfast", "kahvalti", "KYK kahvaltı — Uydum"],
   ["dinner", "aksam", "KYK akşam — Uydum"]].forEach(([key, slot, label]) => {
    if (complianceDay?.[key] !== "uydum") return;
    const meal = kykTotals?.meals?.[key] || null;
    entries.push({
      id: `uydum-${key}`, kind: "uydum", index: key, slot, label,
      kcal: meal ? meal.kcal : 0,
      protein: meal ? meal.protein : 0,
      counted: !!meal,
      note: meal ? "KYK emirleri + plan ekleri (tahmini)" : "Menü yok — sayaca 0 işlendi",
    });
  });

  (dailyLog?.extraFoods || []).forEach((f, idx) => {
    entries.push({
      id: `extra-${idx}`, kind: "extra", index: idx,
      slot: normalizeSlot(f.slot),
      source: f.source || null,
      label: f.name,
      kcal: Math.max(0, Number(f.kcal) || 0),
      protein: Math.max(0, Number(f.protein) || 0),
      counted: true,
      note: f.source === "pt" ? "PT AI ekledi" : "Ekstra kayıt",
    });
  });

  const slotOrder = (e) => (e.slot ? MEAL_SLOTS.indexOf(e.slot) : MEAL_SLOTS.length);
  entries.sort((a, b) => slotOrder(a) - slotOrder(b));
  // Proteinler tam sayıya yuvarlanır; yuvarlama farkı en büyük kayda
  // işlenir ki satır toplamı sayaç toplamıyla birebir aynı olsun.
  entries.forEach((e) => { e.protein = Math.round(e.protein); e.kcal = Math.round(e.kcal); });
  const proteinDiff = (consumed?.protein || 0) - entries.reduce((s, e) => s + e.protein, 0);
  if (proteinDiff !== 0 && entries.length) {
    const biggest = [...entries].sort((a, b) => b.protein - a.protein)[0];
    biggest.protein += proteinDiff;
  }
  const sumKind = (kind, k) => entries.filter((e) => e.kind === kind).reduce((s, e) => s + e[k], 0);
  return {
    entries,
    parts: {
      tickKcal: sumKind("tick", "kcal"), tickProtein: sumKind("tick", "protein"),
      uydumKcal: sumKind("uydum", "kcal"), uydumProtein: sumKind("uydum", "protein"),
      extraKcal: sumKind("extra", "kcal"), extraProtein: sumKind("extra", "protein"),
    },
    totalKcal: consumed?.kcal || 0,
    totalProtein: consumed?.protein || 0,
  };
}

/// Günün yemek kayıtlarını sıfırlar: tikler + ekstralar + Uydum işaretleri.
/// Su/uyku/mod/kreatin ve öğün planı (customMeals) korunur.
export function resetDayFoodState(dailyLog, complianceDay) {
  return {
    dailyLog: { ...(dailyLog || {}), checkedMeals: [], extraFoods: [] },
    complianceDay: {},
    hadAny: !!((dailyLog?.checkedMeals || []).length
      || (dailyLog?.extraFoods || []).length
      || complianceDay?.breakfast || complianceDay?.dinner),
  };
}

const nn = (v) => Math.max(0, Math.round(Number(v) || 0));
function cleanFood(f, slotOverride) {
  const slot = slotOverride || normalizeSlot(f?.slot);
  return {
    name: String(f?.name || "Yemek").slice(0, 80),
    kcal: nn(f?.kcal), protein: nn(f?.protein),
    carb: nn(f?.carb), fat: nn(f?.fat), fiber: nn(f?.fiber),
    ...(slot ? { slot } : {}),
    source: "pt",
  };
}

/// PT AI yemek aksiyonlarını uygular. Saf: yeni dailyLog + günün compliance
/// işaretlerini ve kullanıcıya gösterilecek log satırlarını döndürür.
///
/// Desteklenen alanlar:
/// - resetDay: true -> tik+Uydum+ekstra sıfırla (sonra aynı aksiyondaki
///   addFoods/setKykMark/markMeal uygulanır)
/// - replaceDayFoods: [yemek...] -> sıfırla + sadece bunlar
/// - addFoods: [{name,kcal,protein,carb,fat,fiber,slot}] (dedupe'li)
/// - removeFoodNames / clearExtraFoods / replaceExtraFoods (sadece ekstralar)
/// - markMeal / markMeals: öğün no (1..n), "all" veya slot ("aksam")
/// - unmarkMeal / clearCheckedMeals
/// - setKykMark: {breakfast:"uydum"|"uymadim"|null, dinner:...}
/// - clearKykMarks: true
///
/// Korumalar:
/// - Kullanıcı mesajında tek slot açıkça geçiyorsa addFoods slotu odur
///   (model kahvaltı dese bile "akşam yedim" akşama yazılır).
/// - Kullanıcı düzeltme istiyorsa ve model sadece ekstraları temizliyorsa
///   (eski bug) işlem tam sıfırlamaya yükseltilir.
/// - Aynı aksiyonda aynı slot için hem yemek ekleme hem plan tiki varsa
///   tik atlanır (çifte sayım); yemek kaydı kazanır, logda söylenir.
/// - "KYK akşam" adlı yemek + dinner Uydum aynı aksiyondaysa yemek atlanır
///   (Uydum zaten sayıyor).
export function applyDayFoodActions({ dailyLog, complianceDay, act, mealsList, userText } = {}) {
  const logs = [];
  if (!act || typeof act !== "object") {
    return { dailyLog, complianceDay: complianceDay || {}, logs, dailyChanged: false, complianceChanged: false };
  }
  let next = { ...(dailyLog || {}), checkedMeals: [...(dailyLog?.checkedMeals || [])], extraFoods: [...(dailyLog?.extraFoods || [])] };
  let marks = { ...(complianceDay || {}) };
  let dailyChanged = false;
  let complianceChanged = false;
  const list = mealsList || [];
  const explicitSlot = explicitSlotFromText(userText);
  const correction = isCorrectionIntent(userText);
  const onlySaid = /\bsadece\b|\byalnizca\b/.test(normName(userText));

  const doReset = () => {
    const r = resetDayFoodState(next, marks);
    next = r.dailyLog;
    marks = r.complianceDay;
    dailyChanged = true;
    complianceChanged = true;
    logs.push("Gün sıfırlandı (tikler + Uydum + ekstralar temizlendi)");
  };

  const addFoodsDeduped = (foods, { useExplicitSlot }) => {
    const added = [];
    (foods || []).forEach((raw) => {
      const f = cleanFood(raw, useExplicitSlot ? explicitSlot : null);
      if ((next.extraFoods || []).some((e) => isDuplicateFood(e, f))) {
        logs.push(`Zaten kayıtlı, tekrar eklenmedi: ${f.name}`);
        return;
      }
      next.extraFoods = [...(next.extraFoods || []), f];
      added.push(f);
      dailyChanged = true;
      logs.push(`+${f.name}${f.slot ? ` (${SLOT_LABEL[f.slot]})` : ""} (${f.kcal} kcal, ${f.protein}g P)`);
    });
    return added;
  };

  // 1) Sıfırlama / günün tamamını değiştirme
  const hasFoodAction = act.clearExtraFoods === true || Array.isArray(act.replaceExtraFoods)
    || (Array.isArray(act.addFoods) && act.addFoods.length > 0);
  // "ekstraları temizle" açıkça sadece ekstralar demektir, tam sıfırlama değil
  const extrasOnly = /ekstra|eklenen/.test(normName(userText));
  const wantsReset = act.resetDay === true
    || Array.isArray(act.replaceDayFoods)
    || (correction && !extrasOnly && hasFoodAction
      && (act.clearExtraFoods === true || Array.isArray(act.replaceExtraFoods) || onlySaid));
  if (wantsReset) doReset();

  if (Array.isArray(act.replaceDayFoods)) {
    // Çok slotlu düzeltme: her yemeğin kendi slotu geçerli, eksikse açık slot
    addFoodsDeduped(act.replaceDayFoods.map((f) => (
      normalizeSlot(f?.slot) || !explicitSlot ? f : { ...f, slot: explicitSlot }
    )), { useExplicitSlot: false });
  } else {
    // 2) Ekstra yemekler: temizle / değiştir / sil / ekle
    if (!wantsReset && act.clearExtraFoods === true) {
      next.extraFoods = [];
      dailyChanged = true;
      logs.push("Eklenen yemekler temizlendi (tikler ve Uydum duruyor)");
    }
    if (Array.isArray(act.replaceExtraFoods)) {
      next.extraFoods = [];
      dailyChanged = true;
      addFoodsDeduped(act.replaceExtraFoods, { useExplicitSlot: true });
      logs.push("Ekstra yemek listesi güncellendi");
    } else {
      if (Array.isArray(act.removeFoodNames) && act.removeFoodNames.length) {
        const terms = act.removeFoodNames.map((t) => normName(t)).filter(Boolean);
        const before = (next.extraFoods || []).length;
        next.extraFoods = (next.extraFoods || []).filter(
          (f) => !terms.some((t) => normName(f.name).includes(t)));
        if (before !== next.extraFoods.length) {
          dailyChanged = true;
          logs.push(`${before - next.extraFoods.length} yemek çıkarıldı`);
        }
      }
      if (Array.isArray(act.addFoods) && act.addFoods.length) {
        // KYK öğünü hem Uydum hem yemek olarak geldiyse yemek çifte sayar
        const kykMark = act.setKykMark || {};
        const foods = act.addFoods.filter((raw) => {
          const slot = explicitSlot || normalizeSlot(raw?.slot);
          const isKykMeal = /\bkyk\b/.test(normName(raw?.name));
          const coveredByMark = isKykMeal
            && ((slot === "kahvalti" && (kykMark.breakfast === "uydum" || marks.breakfast === "uydum"))
              || (slot === "aksam" && (kykMark.dinner === "uydum" || marks.dinner === "uydum")));
          if (coveredByMark) logs.push(`KYK öğünü Uydum ile sayıldı, ayrıca eklenmedi: ${raw.name}`);
          return !coveredByMark;
        });
        addFoodsDeduped(foods, { useExplicitSlot: true });
      }
    }
  }

  // 3) Plan tikleri
  if (act.clearCheckedMeals === true && !wantsReset) {
    next.checkedMeals = [];
    dailyChanged = true;
    logs.push("Plan tikleri temizlendi");
  }
  const resolveMealIndex = (v) => {
    if (v === "all") return "all";
    const slot = normalizeSlot(v);
    if (slot && typeof v === "string" && !/^\d+$/.test(v.trim())) return planIndexForSlot(list, slot);
    const idx = Number(v) - 1;
    return Number.isInteger(idx) && idx >= 0 && idx < list.length ? idx : -1;
  };
  const unmarks = [act.unmarkMeal, ...(Array.isArray(act.unmarkMeals) ? act.unmarkMeals : [])]
    .filter((v) => v !== undefined && v !== null);
  unmarks.forEach((v) => {
    const idx = resolveMealIndex(v);
    if (idx === "all") {
      if (next.checkedMeals.length) { next.checkedMeals = []; dailyChanged = true; logs.push("Plan tikleri temizlendi"); }
    } else if (idx >= 0 && next.checkedMeals.includes(idx)) {
      next.checkedMeals = next.checkedMeals.filter((x) => x !== idx);
      dailyChanged = true;
      logs.push(`${SLOT_LABEL[slotForPlanMeal(list, idx)]} tiki kaldırıldı`);
    }
  });
  const marksToAdd = [act.markMeal, ...(Array.isArray(act.markMeals) ? act.markMeals : [])]
    .filter((v) => v !== undefined && v !== null);
  // Aynı aksiyonda aynı slota yemek eklendiyse tik çifte sayar; yemek kazanır.
  const addedSlots = new Set((Array.isArray(act.addFoods) ? act.addFoods : [])
    .map((f) => explicitSlot || normalizeSlot(f?.slot)).filter(Boolean));
  marksToAdd.forEach((v) => {
    const idx = resolveMealIndex(v);
    if (idx === "all") {
      if (addedSlots.size) { logs.push("Tüm öğün tiki atlandı (yemekler zaten eklendi, çifte sayım yok)"); return; }
      next.checkedMeals = list.map((_, i) => i);
      dailyChanged = true;
      logs.push("Tüm öğünler işaretlendi");
      return;
    }
    if (idx < 0) return;
    const slot = slotForPlanMeal(list, idx);
    // Kullanıcı tek öğün söylediyse başka öğüne tik atılamaz
    // ("akşam yedim" deyince kahvaltının işaretlenmesi eski bug'dı)
    if (explicitSlot && slot !== explicitSlot && addedSlots.size) {
      logs.push(`${SLOT_LABEL[slot]} tiki atlandı (sen ${SLOT_LABEL[explicitSlot]} dedin)`);
      return;
    }
    if (addedSlots.has(slot)) {
      logs.push(`${SLOT_LABEL[slot]} tiki atlandı (yemek zaten eklendi, çifte sayım yok)`);
      return;
    }
    if (!next.checkedMeals.includes(idx)) {
      next.checkedMeals = [...next.checkedMeals, idx].sort((a, b) => a - b);
      dailyChanged = true;
      logs.push(`${SLOT_LABEL[slot]} öğünü işaretlendi`);
    }
  });

  // 4) KYK Uydum işaretleri
  if (act.clearKykMarks === true && !wantsReset) {
    if (marks.breakfast || marks.dinner) {
      marks = {};
      complianceChanged = true;
      logs.push("KYK Uydum işaretleri temizlendi");
    }
  }
  if (act.setKykMark && typeof act.setKykMark === "object") {
    [["breakfast", "Kahvaltı"], ["dinner", "Akşam"]].forEach(([key, label]) => {
      if (!(key in act.setKykMark)) return;
      const v = act.setKykMark[key];
      if (v === "uydum" || v === "uymadim") {
        if (marks[key] !== v) {
          marks = { ...marks, [key]: v };
          complianceChanged = true;
          logs.push(`KYK ${label}: ${v === "uydum" ? "Uydum (sayaca işlendi)" : "Uymadım"}`);
        }
      } else if (v === null && marks[key]) {
        marks = { ...marks };
        delete marks[key];
        complianceChanged = true;
        logs.push(`KYK ${label} işareti kaldırıldı`);
      }
    });
  }

  return { dailyLog: next, complianceDay: marks, logs, dailyChanged, complianceChanged };
}
