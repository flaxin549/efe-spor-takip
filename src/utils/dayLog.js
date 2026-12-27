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
  if (/kahvalt|sabah|breakfast/.test(n)) return "kahvalti";
  if (/aksam|dinner|supper/.test(n)) return "aksam";
  if (/gece|yatmadan|night/.test(n)) return "gece";
  if (/ara|ogle|ikindi|antrenman sonrasi|lunch|snack/.test(n)) return "ara";
  return null;
}

/// Plan öğününün slotu: metindeki öğün adı kazanır ("Kahvaltı: …",
/// "Akşam: …", "Gece: …" gibi PT AI customMeals satırları dahil).
/// Antrenman gününde akşam+gece tek satırdadır ("KYK akşam … + yatmadan
/// lor"), slot akşamdır. Öğün adı yoksa 0 = kahvaltı, gerisi ara öğün.
export function slotForPlanMeal(mealsList, index) {
  const list = mealsList || [];
  const n = normName(list[index]);
  if (/kahvalt|sabah/.test(n)) return "kahvalti";
  if (/aksam/.test(n)) return "aksam";
  if (/yatmadan|gece/.test(n)) return "gece";
  if (/ara ogun|ogle|ikindi/.test(n)) return "ara";
  return index === 0 && list.length ? "kahvalti" : "ara";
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

const NEGATION_WORDS = new Set([
  "yapmadim", "yemedim", "icmedim", "atladim", "kacirdim",
  "yemiyorum", "yapmiyorum", "icmiyorum", "yok", "yoktu", "degil",
]);

/// Kullanıcı mesajında OLUMLU geçen öğün slotları (sırayla, tekil).
/// Olumsuz öğün sayılmaz: "akşam yedim kahvaltı yapmadım" -> ["aksam"],
/// "kahvaltı yapmadım" -> []. Olumsuzluk, slot kelimesinden sonraki
/// birkaç kelime içinde (başka bir slot başlamadan) aranır.
export function explicitSlotsFromText(text) {
  const words = normName(text).split(" ").filter(Boolean);
  const occurrences = [];
  words.forEach((w, i) => {
    let slot = null;
    if (/^(kahvalti|sabah)/.test(w)) slot = "kahvalti";
    else if (/^aksam/.test(w)) slot = "aksam";
    else if (/^(gece|yatmadan)/.test(w)) slot = "gece";
    else if (/^(ogle|ikindi)/.test(w)) slot = "ara";
    else if (w === "ara" && /^ogun/.test(words[i + 1] || "")) slot = "ara";
    if (slot) occurrences.push({ slot, i });
  });
  const positive = [];
  occurrences.forEach(({ slot, i }) => {
    // Olumsuzluk sadece slottan sonra aranır: "kahvaltı yapmadım akşam
    // yedim"de yapmadım kahvaltınındır, akşamı olumsuz yapmaz.
    let negated = false;
    for (let j = i + 1; !negated && j < Math.min(words.length, i + 6); j += 1) {
      const next = occurrences.find((o) => o.i === j);
      if (next && next.slot !== slot) break;
      if (NEGATION_WORDS.has(words[j])) negated = true;
    }
    if (!negated && !positive.includes(slot)) positive.push(slot);
  });
  return positive;
}

/// Kullanıcı mesajında AÇIKÇA tek bir öğün slotu geçiyorsa onu döndürür.
/// "akşam yediğimi yaz" -> "aksam". İki olumlu slot geçiyorsa
/// ("akşam X, gece Y") null döner: o zaman her yemeğin slotunu model
/// ayrı ayrı vermelidir. Amaç: model slotu yanlış tahmin etse bile
/// kullanıcının sözü kazanır (yemekte de tikte de Uydum'da da).
export function explicitSlotFromText(text) {
  const found = explicitSlotsFromText(text);
  return found.length === 1 ? found[0] : null;
}

/// Kullanıcı düzeltme/sıfırlama mı istiyor? ("düzelt", "sıfırla",
/// "yanlış olmuş", "toplam 1070 olmalı", "çifte saymış"…)
export function isCorrectionIntent(text) {
  return /duzelt|sifirla|temizle|hepsini sil|yanlis|hatali|fazla (say|yaz|isle)|sisik|toplam.*olmal|cifte say|iki (kere|kez) say/.test(normName(text));
}

/// Kullanıcı AÇIKÇA sadece ekstraların temizlenmesini mi istiyor?
/// Cümlede "ekstra" geçmesi yetmez: "düzelt, ekstra kayıtlar şişirmiş,
/// toplam 1070 olmalı" tam düzeltmedir. Sadece "sadece ekstraları
/// temizle" kalıbı ya da düzeltme işareti olmadan "ekstraları temizle"
/// denirse ekstralarla sınırlıdır (tikler + Uydum durur).
/// Olumsuzlama kapsamı genişletir: "sadece ekstralar değil tikler de
/// yanlış" ekstralarla sınırlı DEĞİLDİR, tam düzeltmedir. Uzun
/// olumsuzlama da öyle: "sadece ekstra yemek kayıtlarının hepsi
/// değil tikler de yanlış" (ekstra ile değil arasında 3+ kelime).
/// "Ekstra yemek kayıtlarının hepsini temizle/sil" ekstralarla
/// sınırlıdır (hepsini, ekstra kayıtların hepsidir; günün hepsi
/// değil), zarf araya girse de: "hepsini hemen şimdi temizle",
/// "hepsini bir zahmet temizle", "hepsini lütfen hemen şimdi temizle".
export function isExtrasOnlyIntent(text) {
  const n = normName(text);
  // "sadece ekstralar değil ..." / "ekstra kayıtlar değil ..." /
  // "sadece ekstra yemek kayıtlarının hepsi değil tikler de ..." /
  // "değil sadece ekstralar, tikler de ...": olumsuzlanan ekstralardır.
  // Fiil araya girdiyse ("ekstraları temizle, tikler yanlış değil")
  // olumsuzlama ekstralara ait değildir, kapsam dar kalır.
  if (/\b(ekstra|eklenen)\w*(?:\s+(?!(?:temizle|sil|kaldir|duzelt)\w*\b)\w+){0,6}?\s+degil\b/.test(n)) return false;
  if (/\bdegil\s+(sadece|yalnizca)\s+(ekstra|eklenen)/.test(n)) return false;
  if (/\b(sadece|yalnizca)\s+(ekstra|eklenen)/.test(n)) return true;
  const strong = /duzelt|yanlis|hatali|sifirla|sisik|sisir|fazla (say|yaz)|toplam.*olmal|cifte|dahil|birlikte|(gunu|bugunu|her seyi)(?:\s+\w+){0,3}?\s+(temizle|sil|kaldir)|(gunun|bugunun)\s+(hepsini|tamamini|kayitlarini|her seyi)/.test(n);
  // Ekstra ... temizle/sil/kaldır: isim tamlaması + zarflar
  // ("yemek kayıtlarının hepsini hemen şimdi bir zahmet") araya
  // girebilir. Araya tik/Uydum/gün girerse kapsam ekstralarla
  // sınırlı değildir ("ekstralar ve tikleri temizle" tam temizlik).
  return !strong && /\b(ekstra|eklenen)\w*(?:\s+(?!(?:tik|uydum|gun|bugun)\w*\b)\w+){0,10}?\s+(temizle|sil|kaldir)/.test(n);
}

/// Fiil kökünden sonrası olumsuz / danışma / konuşanın kendi eylemi
/// mi? rest: kökten sonraki ek + devamı ("me sakin", "mek
/// istemiyorum", "meli miyim", "meden sadece...", "ir misin").
/// Olumsuz ek koruması: kök eşleşmesi yetmez, ek de istek olmalı.
/// "planı değiştirme sakın", "planı yenileme", "planı güncellemeden
/// sadece ekstraları temizle", "planı değiştirmek istemiyorum",
/// "planı değiştirmeli miyim" plan değişikliği DEĞİLDİR; model bu
/// mesajda replaceMeals gönderirse plan ve tikler korunur.
/// Mastar/isim-fiil nötrdür: "değiştirmek istiyorum", "değiştirmeni
/// istiyorum", "değiştirmem lazım" meşru istektir, sadece olumsuz
/// devamla ("istemiyorum", "gerek yok", "değil") elenir.
function isNegativeOrNonRequestVerbForm(rest) {
  const suffix = (rest || "").split(" ")[0];
  const after = (rest || "").slice(suffix.length).trim();
  if (!suffix) return false; // yalın emir: değiştir / güncelle / yenile
  // Olumsuz şimdiki/geniş/geçmiş/öğrenilen: değiştirmiyorum,
  // değiştirmez, değiştirmedi(m), değiştirmemiş, ayarlamaz
  if (/^m[iu]yor/.test(suffix)) return true;
  if (/^m[ea]z/.test(suffix)) return true;
  if (/^m[ea]d[iu]/.test(suffix)) return true;
  if (/^m[ea]m[iu]s/.test(suffix)) return true;
  // -meli/-malı: "değiştirmeli miyim" danışmadır, istek değildir
  if (/^m[ea]l[iu]/.test(suffix)) return true;
  // -meden/-maksızın: güncellemeden, değiştirmeden, ayarlamaksızın
  if (/^m[ea](?:d[ea]n|ks[iu]z[iu]n)/.test(suffix)) return true;
  // Olumsuz emir: değiştirme, yenileme, değiştirmeyin(iz),
  // değiştirmesin, değiştirmeyelim, ayarlamayın, ayarlamasın
  if (/^m[ea]$/.test(suffix)) return true;
  if (/^m[ea]y(?:in|iniz|elim|alim)$/.test(suffix)) return true;
  if (/^m[ea]s(?:in|iniz)$/.test(suffix)) return true;
  // Olumsuz zarf-fiil: değiştirmeyip, değiştirmeyince
  if (/^m[ea]y(?:ip|ince)$/.test(suffix)) return true;
  // 1. tekil olumsuz geniş: değiştirmem / ayarlamam ("değiştirmem
  // lazım" isim-fiildir, meşru istektir)
  if (/^m[ea]m$/.test(suffix)
    && !/^(lazim|gerek|gerekiyor|sart)\b/.test(after)) return true;
  // Mastar/isim-fiil + olumsuz devam: değiştirmek istemiyorum,
  // değiştirmeyi istemem, değiştirmeni istemiyorum, değiştirmeye
  // gerek yok, değiştirmek zorunda değilim, değiştirmek değil
  if (/^m[ea](?:k|y[iu]|y[ea]|n[iu]|n[iu]z[iu]|s[iu]n[iu]|m[iu]|m[iu]z[iu]|n|n[iu]z|s[iu]|m[iu]z|leri|lerini)$/.test(suffix)
    && /^(?:(?:hic|asla)\s+)?(?:istem[iu]yor\w*|istemem\b|istemez\w*|istemed\w*|gerek yok\w*|gerekmez\b|lazim degil\w*|sart degil\w*|zorunda degil\w*|mecbur degil\w*|niyetim yok\b|degil\b)/.test(after)) return true;
  // Danışma sorusu: değiştirsem mi, güncellesem mi, değiştireyim mi
  if (/^(?:s[ea][mk]|y?[ea]y[iu]m)$/.test(suffix)
    && /^(mi|mu|sence)\b/.test(after)) return true;
  // Konuşanın kendi eylemi istek değildir: planı değiştirdim /
  // değiştireceğim / değiştiriyorum / değiştiririm, değiştirince
  if (/^[dt][iu](?:m|n|k|niz|ler)?$/.test(suffix)) return true;
  if (/^y?[ea]c[ea]g[iu](?:m|z)$/.test(suffix)) return true;
  if (/^[iu]yorum$/.test(suffix)) return true;
  if (/^(?:irim|rim)$/.test(suffix)) return true;
  if (/^y?[iu]nc[ea]$/.test(suffix)) return true;
  return false;
}

/// Kullanıcı AÇIKÇA öğün planının değiştirilmesini mi istiyor?
/// "öğün planımı değiştir", "yeni öğün planı yaz", "planı baştan yaz"
/// evet; "akşam planı yedim", "sadece ekstraları temizle", "bugünü
/// sıfırla", "gece lor yedim ekle" hayır. Olumsuz istek de hayır:
/// "planı değiştirme sakın", "planı yenileme", "planı güncellemeden
/// ...", "planı değiştirmek istemiyorum", "planı değiştirmeli
/// miyim", "sakın planı değiştir". Plan kelimesinin geçmesi yetmez,
/// değiştirme/oluşturma fiili olumlu istek kipiyle gerekir.
export function isMealPlanChangeIntent(text) {
  const n = normName(text);
  // "sakın/asla" nesne+fiilin hemen önündeyse ya da arada ise
  // ("sakın planı değiştir", "planı sakın değiştir") olumsuzdur;
  // "sakın unutma planı değiştir"de sakın unutmayadır, engellemez.
  const warned = (match, verb) => {
    const prefix = verb ? match[0].slice(0, match[0].lastIndexOf(verb)) : match[0];
    return /\b(sakin|asla)\b/.test(prefix)
      || /\b(sakin|asla)(?:\s+(?:yeni|bir|bana|bugunun|bugunu))*\s*$/
        .test(n.slice(Math.max(0, match.index - 30), match.index));
  };
  const planla = /\b(planla|planlar)\b/.exec(n);
  if (planla && !warned(planla, planla[1])) return true;
  // Nesne + değiştirme fiili: "öğün planımı değiştir", "menüyü
  // güncelle", "öğün düzenimi yenile", "öğün planımı hemen şimdi
  // bir zahmet değiştir". Fiil eki olumsuz/danışma ise sayılmaz.
  const changeRe = /\b(plan|ogun|menu|diyet)\w*(?:\s+(?!(?:yedim|ictim|yiyorum|iciyorum|temizle|sil|kaldir)\w*\b)\w+){0,4}?\s+(degistir|guncelle|yenile|duzenle|ayarla)(\w*(?:\s+\w+){0,3})?/g;
  for (const match of n.matchAll(changeRe)) {
    if (!warned(match, match[2]) && !isNegativeOrNonRequestVerbForm(match[3] || "")) return true;
  }
  // "öğün planını düzelt" / "planı hemen düzelt": düzelt sadece
  // nesneye bitişik ya da zarf aralığıyla plan değişikliğidir
  // ("plan kaydını düzelt" kayıt düzeltmesidir, plan değişmez).
  const duzeltRe = /\b(plan|ogun|menu|diyet)\w*(?:\s+(?:hemen|simdi|lutfen|bir|zahmet|artik|bastan|yeniden)){0,3}?\s+duzelt(\w*(?:\s+\w+){0,3})?/g;
  for (const match of n.matchAll(duzeltRe)) {
    if (!warned(match, "duzelt") && !isNegativeOrNonRequestVerbForm(match[2] || "")) return true;
  }
  // Nesne + oluşturma fiili (emir/rica kipi; "planı yaptım" geçmişi,
  // "yeni plan yazma/yazmak istemiyorum/yazmalı mıyım" olumsuzları
  // sayılmaz): "yeni öğün planı yaz", "bana plan yap", "planı baştan yaz"
  const createRe = /\b(plan|ogun|menu|diyet)\w*(?:\s+\w+){0,3}?\s+(yaz|yazar|olustur|olusturur|hazirla|hazirlar|yap|yapar|ver|verir|gonder)(sana)?\b/g;
  for (const match of n.matchAll(createRe)) {
    if (!warned(match, match[2])) return true;
  }
  return false;
}

/// PT'nin replaceMeals (öğün planı listesi) aksiyonunu uygular — ama
/// sadece kullanıcı açıkça plan değişikliği istediyse. İstemediyse
/// uydurma replaceMeals yok sayılır: plan (customMeals) da tikler de
/// ezilmez. Bu koruma dayLog dışında (PTAITab'da) koşulsuz uygulanınca
/// "sadece ekstraları temizle" / "bugünü sıfırla" / normal yemek
/// mesajında modelin gönderdiği replaceMeals tikleri siliyordu.
/// Meşru plan değişikliğinde eski tikler indeks bazlı olduğu için
/// temizlenir (yeni listede karşılığı yok), ekstralar + Uydum durur.
export function applyReplaceMeals({ dailyLog, act, userText } = {}) {
  if (!Array.isArray(act?.replaceMeals) || !act.replaceMeals.length) {
    return { dailyLog, applied: false, dailyChanged: false, logs: [] };
  }
  if (!isMealPlanChangeIntent(userText)) {
    return {
      dailyLog, applied: false, dailyChanged: false,
      logs: ["Öğün planı değiştirilmedi (plan değişikliği istemedin, plan ve tikler korundu)"],
    };
  }
  return {
    dailyLog: { ...(dailyLog || {}), customMeals: act.replaceMeals.map(String), checkedMeals: [] },
    applied: true, dailyChanged: true,
    logs: ["Bugünün öğün planı güncellendi"],
  };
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
  // Satırlar tam sayıya yuvarlanır (ondalıklı kcal/protein kayıtları
  // dahil); yuvarlama farkı en büyük kayda işlenir ki satır toplamı
  // sayaç toplamıyla birebir aynı olsun — kcal'da da protein'de de.
  entries.forEach((e) => { e.protein = Math.round(e.protein); e.kcal = Math.round(e.kcal); });
  const totalKcal = Math.round(consumed?.kcal || 0);
  const totalProtein = Math.round(consumed?.protein || 0);
  [["kcal", totalKcal], ["protein", totalProtein]].forEach(([key, total]) => {
    const diff = total - entries.reduce((s, e) => s + e[key], 0);
    if (diff !== 0 && entries.length) {
      const biggest = [...entries].sort((a, b) => b[key] - a[key])[0];
      biggest[key] += diff;
    }
  });
  const sumKind = (kind, k) => entries.filter((e) => e.kind === kind).reduce((s, e) => s + e[k], 0);
  return {
    entries,
    parts: {
      tickKcal: sumKind("tick", "kcal"), tickProtein: sumKind("tick", "protein"),
      uydumKcal: sumKind("uydum", "kcal"), uydumProtein: sumKind("uydum", "protein"),
      extraKcal: sumKind("extra", "kcal"), extraProtein: sumKind("extra", "protein"),
    },
    totalKcal,
    totalProtein,
  };
}

/// Günün yemek kayıtlarını sıfırlar: tikler + ekstralar + Uydum işaretleri.
/// Su/uyku/mod/kreatin ve öğün planı (customMeals) korunur.
/// previous: Geri Al için sıfırlama öncesi durum (Uydum işaretleri dahil).
export function resetDayFoodState(dailyLog, complianceDay) {
  return {
    dailyLog: { ...(dailyLog || {}), checkedMeals: [], extraFoods: [] },
    complianceDay: {},
    hadAny: !!((dailyLog?.checkedMeals || []).length
      || (dailyLog?.extraFoods || []).length
      || complianceDay?.breakfast || complianceDay?.dinner),
    previous: { dailyLog: dailyLog || {}, complianceDay: complianceDay || {} },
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

/// Yemek adı ana öğünün kendisini mi anlatıyor? ("KYK akşam yemeği",
/// "Akşam yemeği", "Kahvaltı tabağı") Tatlı/ekstra değildir; aynı öğün
/// Uydum ile de sayılıyorsa ikisi birden yazılamaz.
function isMainMealFood(raw, slot) {
  const name = normName(raw?.name);
  return /\bkyk\b/.test(name)
    || (slot === "aksam" && /aksam yemegi|dinner/.test(name))
    || (slot === "kahvalti" && /kahvalti|breakfast/.test(name));
}

/// PT AI yemek aksiyonlarını uygular. Saf: yeni dailyLog + günün compliance
/// işaretlerini ve kullanıcıya gösterilecek log satırlarını döndürür.
///
/// Desteklenen alanlar:
/// - resetDay: true -> tik+Uydum+ekstra sıfırla
/// - replaceDayFoods: [yemek...] -> sıfırla + sadece bunlar (toplam budur)
/// - addFoods: [{name,kcal,protein,carb,fat,fiber,slot}] (dedupe'li)
/// - removeFoodNames / clearExtraFoods / replaceExtraFoods (sadece ekstralar)
/// - markMeal / markMeals: öğün no (1..n), "all" veya slot ("aksam")
/// - unmarkMeal / clearCheckedMeals
/// - setKykMark: {breakfast:"uydum"|"uymadim"|null, dinner:...}
/// - clearKykMarks: true
///
/// Korumalar (model saparsa şişme geri gelmesin diye):
/// - Slot zorunludur: slotu çözülemeyen yemek eklenmez, öğün sorulur;
///   liste (replace*) içinde slotsuz varsa liste tümden uygulanmaz ve
///   mevcut kayıtlar korunur. Slot önceliği: addFoods'ta kullanıcının
///   açık öğünü, liste değişimlerinde her yemeğin kendi slotu
///   (çok slotlu liste tek slota zorlanmaz).
/// - Kullanıcının açık öğünü tik/Uydum aksiyonunu da ezer: "akşam planı
///   yedim" + markMeal:1 kahvaltıya değil akşama işlenir, markMeal:"all"
///   tek öğüne iner. Olumsuz öğün ("kahvaltı yapmadım") sayılmaz.
/// - Düzeltme niyeti (düzelt/yanlış/toplam X olmalı…) + yemek/tik/Uydum
///   aksiyonu = tam sıfırlama + sadece söylenenler. Model sadece
///   addFoods gönderip clear'ı unutsa bile şişik kayıtlar temizlenir.
///   "Ekstra" kelimesi bunu engellemez; sadece açıkça "sadece
///   ekstraları temizle" denirse işlem ekstralarla sınırlı kalır.
/// - Düzeltmede listedeki yemekler toplamın kendisidir: aynı aksiyonda
///   gelen plan tiki / Uydum yok sayılır (çifte sayım). Yemeksiz
///   düzeltmede tik/Uydum yeniden yazımın kendisidir ama saf
///   sıfırlamada ("bugünü sıfırla" + markMeal:"all") o da yok sayılır.
/// - Saf sıfırlamada (yemek/öğün söylenmeden "bugünü sıfırla") modelin
///   uydurduğu yemekler de yok sayılır; toplam 0 olur. Kullanıcı yemek
///   söylediyse ("sıfırla, akşam lor yedim") bu düzeltmedir, yemek kalır.
/// - "Sadece ekstraları temizle" kapsamında pozitif tik/Uydum aksiyonları
///   da yok sayılır; işlem ekstralarla sınırlıdır, tikler + Uydum durur.
///   Negatif aksiyonlar da (clearCheckedMeals, unmarkMeal(s),
///   clearKykMarks, setKykMark null/uymadim) yok sayılır. Kullanıcı
///   yemek söylemediyse (yedim/içtim/kalsın yoksa) modelin uydurduğu
///   addFoods/replaceExtraFoods/replaceDayFoods yemekleri de yok
///   sayılır, sadece ekstralar temizlenir; "gece lor kalsın" gibi
///   açık yemek söylemi meşru yolu korur.
/// - Aynı öğün yemek + tik/Uydum ile iki kez sayılmaz; KYK ana öğünü
///   hem yemek hem Uydum olarak geldiyse biri kazanır. Menüsüz öğünde
///   Uydum 0 kcal sayacağı için yemek varken Uydum uygulanmaz, yemek
///   kaydı korunur (kykMenuDay: günün menüsü, null = menü yok,
///   undefined = bilinmiyor). Kullanıcı "uydum" demediyse aynı
///   aksiyondaki ana yemek + Uydum'da da yemek kaydı kazanır.
export function applyDayFoodActions({ dailyLog, complianceDay, act, mealsList, userText, kykMenuDay } = {}) {
  const logs = [];
  if (!act || typeof act !== "object") {
    return { dailyLog, complianceDay: complianceDay || {}, logs, dailyChanged: false, complianceChanged: false };
  }
  let next = { ...(dailyLog || {}), checkedMeals: [...(dailyLog?.checkedMeals || [])], extraFoods: [...(dailyLog?.extraFoods || [])] };
  let marks = { ...(complianceDay || {}) };
  let dailyChanged = false;
  let complianceChanged = false;
  const list = mealsList || [];
  const n = normName(userText);
  const explicitSlots = explicitSlotsFromText(userText);
  const explicitSlot = explicitSlots.length === 1 ? explicitSlots[0] : null;
  const correction = isCorrectionIntent(userText);
  const extrasOnly = isExtrasOnlyIntent(userText);
  // "düzeltme yapayım, bir de whey içtim ekle": ekleme niyeti, gün silinmez
  const additiveOnly = /(bir de|ayrica|ek olarak|ustune)/.test(n)
    && !/toplam.*olmal|sadece|yalnizca|yanlis|sifirla/.test(n);
  const allText = /hepsi|hepsini|tumu|tum ogun|butun ogun|tamamini|tamamen|iki ogun|her iki|ikisinde/.test(n);
  // Saf sıfırlama: yemek/öğün söylenmeden sadece silme isteği.
  // Yemek söylendiyse ("sıfırla, akşam lor yedim" / "bir de whey içtim" /
  // "sadece lor kalsın") düzeltmedir, saf sıfırlama değildir.
  const userMentionedFood = /\b(yedim|yemis|ictim|icmis|yiyorum|iciyorum|tukettim|kalsin)/.test(n);
  const pureResetText = /(sifirla|hepsini sil|gunu temizle|bugunu temizle)/.test(n)
    && !userMentionedFood
    && !/uydum|plan/.test(n) && explicitSlots.length === 0;
  const pureReset = pureResetText && !extrasOnly;
  // "Sadece ekstraları temizle" + yemek söylemi yok: modelin gönderdiği
  // yemekler uydurmadır, yok sayılır. "Gece lor kalsın" / "whey içtim"
  // denmişse yemek meşrudur, ekstralarla birlikte işlenir.
  const extrasOnlyNoFood = extrasOnly && !userMentionedFood;
  const skipInventedFoods = pureReset || extrasOnlyNoFood;

  // --- Yemek listelerini slotlarıyla hazırla (slot zorunlu) ---
  const slotFromName = (name) => {
    const s = explicitSlotsFromText(name);
    return s.length === 1 ? s[0] : null;
  };
  const prepFoods = (foods, mode) => {
    const items = (foods || []).map((raw) => ({
      raw, own: normalizeSlot(raw?.slot) || slotFromName(raw?.name),
    }));
    const distinct = [...new Set(items.map((x) => x.own).filter(Boolean))];
    return items.map(({ raw, own }) => ({
      raw,
      // addFoods: kullanıcının tek açık öğünü hepsini ezer.
      // Liste değişimi: çok slotlu listede her yemek kendi slotunda
      // kalır (gece lor akşama zorlanmaz); tek slotlu listede açık öğün ezer.
      slot: mode === "add" || distinct.length < 2 ? explicitSlot || own : own || explicitSlot,
    }));
  };
  const validateFoods = (prepped, wholeList) => {
    const invalid = prepped.filter((x) => !x.slot);
    invalid.forEach((x) => logs.push(
      `Öğün belirtilmediği için eklenmedi: ${x.raw?.name || "Yemek"} — hangi öğün olduğunu söyle (kahvaltı/ara/akşam/gece), öyle ekleyeyim.`));
    if (wholeList && invalid.length) return null;
    return prepped.filter((x) => x.slot);
  };
  // Saf sıfırlamada ve yemeksiz extrasOnly'de modelin uydurduğu yemekler
  // hiç hazırlanmaz: slotsuz olsalar bile "öğün sor" akışı sıfırlamayı /
  // ekstraların temizlenmesini bloklayamaz.
  const inventedFoodCount = [act.replaceDayFoods, act.replaceExtraFoods, act.addFoods]
    .reduce((s, v) => s + (Array.isArray(v) ? v.length : 0), 0);
  const replaceDayPrepped = !skipInventedFoods && Array.isArray(act.replaceDayFoods)
    ? validateFoods(prepFoods(act.replaceDayFoods, "list"), true) : null;
  const replaceExtraPrepped = !skipInventedFoods && Array.isArray(act.replaceExtraFoods)
    ? validateFoods(prepFoods(act.replaceExtraFoods, "list"), true) : null;
  const addPrepped = !skipInventedFoods && Array.isArray(act.addFoods)
    ? validateFoods(prepFoods(act.addFoods, "add"), false) : [];
  const listRejected = !skipInventedFoods && ((Array.isArray(act.replaceDayFoods) && !replaceDayPrepped)
    || (Array.isArray(act.replaceExtraFoods) && !replaceExtraPrepped));
  const allAddRejected = !skipInventedFoods && Array.isArray(act.addFoods)
    && act.addFoods.length > 0 && addPrepped.length === 0;
  if (listRejected || allAddRejected) {
    // Sor akışı: öğün netleşene kadar hiçbir kayıt değişmez (veri korunur)
    logs.push("Mevcut kayıtlar korundu; öğünü söyleyince ekleyeyim.");
    return { dailyLog: next, complianceDay: marks, logs, dailyChanged: false, complianceChanged: false };
  }

  // "Sadece ekstraları temizle" dendiyse model replaceDayFoods/resetDay
  // gönderse bile işlem ekstralarla sınırlıdır; tikler + Uydum durur.
  const effectiveReplaceDay = extrasOnly ? null : replaceDayPrepped;
  const effectiveReplaceExtra = replaceExtraPrepped ?? (extrasOnly ? replaceDayPrepped : null);
  const appliedFoods = effectiveReplaceDay ?? effectiveReplaceExtra ?? addPrepped;
  const hasFoods = appliedFoods.length > 0;
  const hasFoodAction = act.clearExtraFoods === true
    || effectiveReplaceDay !== null || effectiveReplaceExtra !== null || addPrepped.length > 0;

  const markValues = [act.markMeal, ...(Array.isArray(act.markMeals) ? act.markMeals : [])]
    .filter((v) => v !== undefined && v !== null);
  const unmarkValues = [act.unmarkMeal, ...(Array.isArray(act.unmarkMeals) ? act.unmarkMeals : [])]
    .filter((v) => v !== undefined && v !== null);
  const kykMark = act.setKykMark && typeof act.setKykMark === "object" ? act.setKykMark : {};
  const uydumRequested = ["breakfast", "dinner"].filter((k) => kykMark[k] === "uydum");
  const hasPositiveMark = markValues.length > 0 || uydumRequested.length > 0;

  const correctionEscalation = correction && !extrasOnly && !additiveOnly
    && (hasFoodAction || hasPositiveMark);
  // Saf sıfırlama niyeti tek başına yeter: model resetDay'i unutup sadece
  // uydurma yemek/tik/Uydum gönderse bile gün sıfırlanır, toplam 0 olur.
  const wantsReset = !extrasOnly
    && (pureReset || act.resetDay === true || effectiveReplaceDay !== null || correctionEscalation);
  const correctionContext = wantsReset;

  // --- Uydum işaretlerinden hangileri geçerli? ---
  const slotToKykKey = { kahvalti: "breakfast", aksam: "dinner" };
  const kykKeyToSlot = { breakfast: "kahvalti", dinner: "aksam" };
  const kykKeyLabel = { breakfast: "Kahvaltı", dinner: "Akşam" };
  // Menüsüz öğünde Uydum sayaca 0 işler; aynı öğüne ana yemek de
  // geldiyse Uydum yemeği ezemez, kayıt kaybı olur. kykMenuDay
  // undefined ise menü durumu bilinmiyor, eski davranış sürer.
  const menuMissing = (key) => kykMenuDay !== undefined && !(kykMenuDay?.[key]?.length);
  const mainFoodKeys = new Set(appliedFoods
    .filter((x) => slotToKykKey[x.slot] && isMainMealFood(x.raw, x.slot))
    .map((x) => slotToKykKey[x.slot]));
  const userSaidUydum = /uydum/.test(n);
  let allowedUydumKeys = [];
  const uydumLogs = [];
  if (uydumRequested.length) {
    if (extrasOnly) {
      uydumLogs.push("Uydum işareti atlandı (sadece ekstralar temizleniyor, tikler ve Uydum duruyor)");
    } else if (correctionContext && hasFoods) {
      uydumLogs.push("Uydum işareti atlandı (düzeltmede listedeki yemekler toplamın kendisi, çifte sayım yok)");
    } else if (correctionContext && pureReset) {
      uydumLogs.push("Uydum işareti atlandı (sadece sıfırlama istedin)");
    } else {
      let keys = [...uydumRequested];
      if (explicitSlots.length === 1) {
        const key = slotToKykKey[explicitSlots[0]];
        if (!key) {
          uydumLogs.push(`Uydum işareti atlandı (${SLOT_LABEL[explicitSlots[0]]} KYK öğünü değil)`);
          keys = [];
        } else {
          if (keys.some((k) => k !== key)) {
            uydumLogs.push(`KYK işareti ${kykKeyLabel[key]} öğününe yazıldı (sen ${SLOT_LABEL[explicitSlots[0]]} dedin)`);
          }
          keys = [key];
        }
      } else if (explicitSlots.length >= 2) {
        const kept = keys.filter((k) => explicitSlots.includes(kykKeyToSlot[k]));
        if (kept.length < keys.length) uydumLogs.push("Söylediğin öğünler dışındaki Uydum işareti atlandı");
        keys = kept;
      }
      if (correctionContext && !hasFoods && keys.length === 2 && !allText && explicitSlots.length < 2) {
        uydumLogs.push("İki öğüne birden Uydum atlandı (hangi öğün olduğunu söyle)");
        keys = [];
      }
      // Ekstralar temizlenmiyorsa ve aynı öğün zaten ana yemek olarak
      // kayıtlıysa Uydum ikinci kez sayar; yemek kaydı kazanır.
      const extrasCleared = wantsReset || act.clearExtraFoods === true || effectiveReplaceExtra !== null;
      if (!extrasCleared) {
        keys = keys.filter((k) => {
          const slot = kykKeyToSlot[k];
          const existingMain = (next.extraFoods || [])
            .some((f) => normalizeSlot(f.slot) === slot && isMainMealFood(f, slot));
          if (existingMain) {
            uydumLogs.push(`KYK ${kykKeyLabel[k]} Uydum atlandı (${SLOT_LABEL[slot]} zaten yemek olarak kayıtlı, çifte sayım yok)`);
          }
          return !existingMain;
        });
      }
      // Aynı aksiyonda ana yemek + Uydum: menü yoksa Uydum 0 sayar ve
      // yemek kaydı kaybolur; kullanıcı "uydum" demediyse de somut
      // yemek kaydı modelin Uydum tahminini ezer. İki durumda da
      // Uydum uygulanmaz, yemek korunur.
      keys = keys.filter((k) => {
        if (!mainFoodKeys.has(k)) return true;
        if (menuMissing(k)) {
          uydumLogs.push(`KYK ${kykKeyLabel[k]} Uydum atlandı (menü yok, yemek kaydı korundu)`);
          return false;
        }
        if (!userSaidUydum) {
          uydumLogs.push(`KYK ${kykKeyLabel[k]} Uydum atlandı (yemek kaydı sayılıyor, çifte sayım yok)`);
          return false;
        }
        return true;
      });
      allowedUydumKeys = keys;
    }
  }

  const doReset = () => {
    const r = resetDayFoodState(next, marks);
    next = r.dailyLog;
    marks = r.complianceDay;
    dailyChanged = true;
    complianceChanged = true;
    logs.push("Gün sıfırlandı (tikler + Uydum + ekstralar temizlendi)");
  };

  const addFoodsDeduped = (items) => {
    (items || []).forEach(({ raw, slot }) => {
      const f = cleanFood(raw, slot);
      if ((next.extraFoods || []).some((e) => isDuplicateFood(e, f))) {
        logs.push(`Zaten kayıtlı, tekrar eklenmedi: ${f.name}`);
        return;
      }
      next.extraFoods = [...(next.extraFoods || []), f];
      dailyChanged = true;
      logs.push(`+${f.name} (${SLOT_LABEL[f.slot]}) (${f.kcal} kcal, ${f.protein}g P)`);
      // Ana öğün yemek olarak yazıldıysa aynı plan satırının eski tiki
      // ikinci kez sayar; yemek kaydı daha net, tik kaldırılır.
      if (isMainMealFood(f, f.slot)) {
        const idx = planIndexForSlot(list, f.slot);
        if (idx >= 0 && next.checkedMeals.includes(idx)) {
          next.checkedMeals = next.checkedMeals.filter((x) => x !== idx);
          logs.push(`${SLOT_LABEL[slotForPlanMeal(list, idx)]} plan tiki kaldırıldı (yemek kaydı sayılıyor, çifte sayım yok)`);
        }
      }
    });
  };

  // KYK ana öğünü Uydum ile sayılıyorsa (mevcut işaret ya da bu aksiyonda
  // geçerli olan) ayrıca yemek olarak eklenmez. Düzeltmede listedeki
  // yemekler toplamdır; orada Uydum zaten yok sayıldığı için filtre de yok.
  const filterUydumCovered = (items) => {
    const cover = { ...(wantsReset ? {} : marks) };
    allowedUydumKeys.forEach((k) => { cover[k] = "uydum"; });
    ["breakfast", "dinner"].forEach((k) => {
      if (k in kykMark && kykMark[k] !== "uydum") delete cover[k];
    });
    // Menüsüz öğünde mevcut Uydum 0 sayar; ana yemek geldiyse yemek
    // kaydı kazanır ve işaret kaldırılır (menü sonra yüklenirse
    // Uydum + yemek çifte saymasın diye işaret de durmaz).
    (items || []).forEach(({ raw, slot }) => {
      const key = slotToKykKey[slot];
      if (key && cover[key] === "uydum" && !allowedUydumKeys.includes(key)
        && menuMissing(key) && isMainMealFood(raw, slot)) {
        delete cover[key];
        if (marks[key] === "uydum") {
          marks = { ...marks };
          delete marks[key];
          complianceChanged = true;
          logs.push(`KYK ${kykKeyLabel[key]} Uydum işareti kaldırıldı (menü yok, yemek kaydı sayılıyor)`);
        }
      }
    });
    return (items || []).filter(({ raw, slot }) => {
      const key = slotToKykKey[slot];
      const covered = key && cover[key] === "uydum" && isMainMealFood(raw, slot);
      if (covered) logs.push(`KYK öğünü Uydum ile sayıldı, ayrıca eklenmedi: ${raw.name}`);
      return !covered;
    });
  };

  // 1) Sıfırlama / günün tamamını değiştirme
  if (wantsReset) doReset();
  if (pureReset && inventedFoodCount > 0) {
    logs.push("Yemek kaydı atlandı (sadece sıfırlama istedin)");
  }
  if (extrasOnlyNoFood && inventedFoodCount > 0) {
    logs.push("Yemek kaydı atlandı (sadece ekstraları temizle dedin, yemek söylemedin)");
  }

  // 2) Yemekler
  if (effectiveReplaceDay) {
    addFoodsDeduped(effectiveReplaceDay);
  } else {
    // "Sadece ekstraları temizle" niyeti tek başına yeter: model
    // clearExtraFoods'u unutup sadece uydurma tik/Uydum gönderse bile
    // ekstralar temizlenir, tikler + Uydum durur.
    if (!wantsReset && !effectiveReplaceExtra
      && (act.clearExtraFoods === true || extrasOnly)) {
      next.extraFoods = [];
      dailyChanged = true;
      logs.push("Eklenen yemekler temizlendi (tikler ve Uydum duruyor)");
    }
    if (effectiveReplaceExtra) {
      next.extraFoods = [];
      dailyChanged = true;
      addFoodsDeduped(filterUydumCovered(effectiveReplaceExtra));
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
      if (addPrepped.length) addFoodsDeduped(filterUydumCovered(addPrepped));
    }
  }

  // 3) Plan tikleri
  const resolveMealIndex = (v) => {
    if (v === "all") return "all";
    const slot = normalizeSlot(v);
    if (slot && typeof v === "string" && !/^\d+$/.test(v.trim())) return planIndexForSlot(list, slot);
    const idx = Number(v) - 1;
    return Number.isInteger(idx) && idx >= 0 && idx < list.length ? idx : -1;
  };
  const explicitIndices = new Set(
    explicitSlots.map((s) => planIndexForSlot(list, s)).filter((i) => i >= 0));
  // Değerleri indekslere açar; kullanıcının açık öğün(ler)i modeli ezer:
  // tek öğün söylediyse her tik o öğüne iner, çok öğün söylediyse
  // söylenmeyen öğüne tik atılamaz.
  const expandMealValues = (values) => {
    let indices = [];
    let allRequested = false;
    values.forEach((v) => {
      if (v === "all") {
        allRequested = true;
        indices.push(...list.map((_, i) => i));
      } else {
        const idx = resolveMealIndex(v);
        if (idx >= 0) indices.push(idx);
      }
    });
    indices = [...new Set(indices)];
    if (list.length && indices.length >= list.length) allRequested = true;
    if (explicitSlots.length === 1) {
      const idx = planIndexForSlot(list, explicitSlots[0]);
      return { indices: idx >= 0 && indices.length ? [idx] : [], allRequested, remapped: !(indices.length === 1 && indices[0] === idx) };
    }
    if (explicitSlots.length >= 2) {
      const kept = indices.filter((i) => explicitIndices.has(i));
      return { indices: kept, allRequested, remapped: kept.length < indices.length };
    }
    return { indices, allRequested, remapped: false };
  };

  if (act.clearCheckedMeals === true && extrasOnly) {
    logs.push("Plan tikleri kaldırılmadı (sadece ekstralar temizleniyor, tikler ve Uydum duruyor)");
  } else if (act.clearCheckedMeals === true && !wantsReset) {
    const targets = explicitSlots.length ? explicitIndices : null;
    const before = next.checkedMeals.length;
    next.checkedMeals = targets
      ? next.checkedMeals.filter((i) => !targets.has(i))
      : [];
    if (next.checkedMeals.length !== before) {
      dailyChanged = true;
      logs.push("Plan tikleri temizlendi");
    }
  }
  if (unmarkValues.length && extrasOnly) {
    logs.push("Plan tiki kaldırılmadı (sadece ekstralar temizleniyor, tikler ve Uydum duruyor)");
  } else if (unmarkValues.length) {
    const { indices } = expandMealValues(unmarkValues);
    indices.forEach((idx) => {
      if (next.checkedMeals.includes(idx)) {
        next.checkedMeals = next.checkedMeals.filter((x) => x !== idx);
        dailyChanged = true;
        logs.push(`${SLOT_LABEL[slotForPlanMeal(list, idx)]} tiki kaldırıldı`);
      }
    });
  }
  if (markValues.length) {
    if (extrasOnly) {
      logs.push("Plan tiki atlandı (sadece ekstralar temizleniyor, tikler ve Uydum duruyor)");
    } else if (correctionContext && hasFoods) {
      logs.push("Plan tiki atlandı (düzeltmede listedeki yemekler toplamın kendisi, çifte sayım yok)");
    } else if (correctionContext && pureReset) {
      logs.push("Plan tiki atlandı (sadece sıfırlama istedin)");
    } else {
      const { indices, allRequested, remapped } = expandMealValues(markValues);
      if (allRequested && correctionContext && !allText && explicitSlots.length === 0) {
        logs.push("Tüm öğün tiki atlandı (düzeltmede sadece söylediğin öğün sayılır)");
      } else {
        if (remapped && indices.length) {
          logs.push(explicitSlots.length === 1
            ? `Tik ${SLOT_LABEL[explicitSlots[0]]} öğününe yazıldı (sen ${SLOT_LABEL[explicitSlots[0]]} dedin)`
            : "Söylediğin öğünler dışındaki tikler atlandı");
        }
        // Aynı aksiyonda yemek gelen plan satırına tik çifte sayar
        // (akşam+gece tek satırsa gece yemeği de akşam tikini engeller).
        const foodPlanIndices = new Set(appliedFoods
          .map((x) => planIndexForSlot(list, x.slot)).filter((i) => i >= 0));
        // Önceden ana yemek olarak kayıtlı öğüne de tik atılmaz
        (next.extraFoods || []).forEach((f) => {
          const slot = normalizeSlot(f.slot);
          if (slot && isMainMealFood(f, slot)) {
            const idx = planIndexForSlot(list, slot);
            if (idx >= 0) foodPlanIndices.add(idx);
          }
        });
        // Uydum'un kapsadığı plan satırına da tik atılmaz
        const finalMarks = { ...marks };
        ["breakfast", "dinner"].forEach((k) => {
          if (k in kykMark && kykMark[k] !== "uydum") delete finalMarks[k];
        });
        allowedUydumKeys.forEach((k) => { finalMarks[k] = "uydum"; });
        const uydumPlanIndices = new Set();
        if (finalMarks.breakfast === "uydum") uydumPlanIndices.add(planIndexForSlot(list, "kahvalti"));
        if (finalMarks.dinner === "uydum") {
          uydumPlanIndices.add(planIndexForSlot(list, "aksam"));
          uydumPlanIndices.add(planIndexForSlot(list, "gece"));
        }
        indices.forEach((idx) => {
          const slot = slotForPlanMeal(list, idx);
          if (foodPlanIndices.has(idx)) {
            logs.push(`${SLOT_LABEL[slot]} tiki atlandı (yemek zaten eklendi, çifte sayım yok)`);
            return;
          }
          if (uydumPlanIndices.has(idx)) {
            logs.push(`${SLOT_LABEL[slot]} tiki atlandı (KYK Uydum zaten sayıyor)`);
            return;
          }
          if (!next.checkedMeals.includes(idx)) {
            next.checkedMeals = [...next.checkedMeals, idx].sort((a, b) => a - b);
            dailyChanged = true;
            logs.push(`${SLOT_LABEL[slot]} öğünü işaretlendi`);
          }
        });
      }
    }
  }

  // 4) KYK Uydum işaretleri (kaldırma/uymadım aynen, Uydum süzgeçten geçti;
  // extrasOnly kapsamında kaldırma/uymadım da yok sayılır)
  if (act.clearKykMarks === true && extrasOnly) {
    logs.push("KYK Uydum işaretleri kaldırılmadı (sadece ekstralar temizleniyor, tikler ve Uydum duruyor)");
  } else if (act.clearKykMarks === true && !wantsReset) {
    const keys = explicitSlots.length
      ? explicitSlots.map((s) => slotToKykKey[s]).filter(Boolean)
      : ["breakfast", "dinner"];
    const kept = { ...marks };
    let removed = false;
    keys.forEach((k) => { if (kept[k]) { delete kept[k]; removed = true; } });
    if (removed) {
      marks = kept;
      complianceChanged = true;
      logs.push("KYK Uydum işaretleri temizlendi");
    }
  }
  ["breakfast", "dinner"].forEach((key) => {
    if (!(key in kykMark)) return;
    const v = kykMark[key];
    if (v === "uydum") return; // allowedUydumKeys üzerinden uygulanır
    if (extrasOnly) {
      logs.push(`KYK ${kykKeyLabel[key]} işareti değiştirilmedi (sadece ekstralar temizleniyor, tikler ve Uydum duruyor)`);
      return;
    }
    if (v === "uymadim") {
      if (marks[key] !== v) {
        marks = { ...marks, [key]: v };
        complianceChanged = true;
        logs.push(`KYK ${kykKeyLabel[key]}: Uymadım`);
      }
    } else if (v === null && marks[key]) {
      marks = { ...marks };
      delete marks[key];
      complianceChanged = true;
      logs.push(`KYK ${kykKeyLabel[key]} işareti kaldırıldı`);
    }
  });
  allowedUydumKeys.forEach((key) => {
    if (marks[key] !== "uydum") {
      marks = { ...marks, [key]: "uydum" };
      complianceChanged = true;
      logs.push(`KYK ${kykKeyLabel[key]}: Uydum (sayaca işlendi)`);
    }
  });
  logs.push(...uydumLogs);

  return { dailyLog: next, complianceDay: marks, logs, dailyChanged, complianceChanged };
}
