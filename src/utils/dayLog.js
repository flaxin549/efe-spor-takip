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
  // "kahvaltıya uydum demedim": öğün olumlu sayılmaz
  "demedim", "demiyorum",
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

/// Fiil kökü geçen kelimeler (ek + çevre kelimeleriyle). Olumsuz-fiil
/// koruması kök eşleşmesine değil eke bakar: "temizleme sakın",
/// "temizlemeden", "temizlemek istemiyorum", "temizlemeli miyim",
/// "sıfırlama sakın", "düzeltme yapma" düzeltme/sıfırlama isteği
/// DEĞİLDİR; model bu mesajda clearExtraFoods/resetDay gönderirse
/// kayıtlar korunur, sadece söylenen yemek eklenir.
/// isNegativeOrNonRequestVerbForm aşağıda tanımlı (function hoisting).
const DESTRUCTIVE_STEMS = ["temizle", "sifirla", "duzelt", "kaldir", "sil"];

function verbOccurrences(n, stems) {
  const words = n.split(" ").filter(Boolean);
  const occ = [];
  words.forEach((word, i) => {
    const stem = stems.find((s) => word.startsWith(s));
    if (!stem) return;
    const suffix = word.slice(stem.length);
    // İsim türevleri fiil değildir: temizleyici, düzeltici, silgi
    if (/^(yici|ici|leyici|gi)/.test(suffix)) return;
    occ.push({
      stem, suffix, word, index: i, words,
      after: words.slice(i + 1, i + 5).join(" "),
      before: words.slice(Math.max(0, i - 12), i),
    });
  });
  return occ;
}

/// "sakın/asla" fiilin hemen önünde (arada sadece nesne/zarf) ya da
/// hemen arkasındaysa olumsuzdur: "sakın ekstraları temizle",
/// "ekstraları sakın temizle", "ekstraları temizle sakın".
/// "sakın unutma ekstraları temizle"de sakın unutmayadır, engellemez.
function isWarnedOccurrence({ words, index }) {
  const next = words[index + 1];
  const next2 = words[index + 2] || "";
  if ((next === "sakin" || next === "asla")
    && !/^(unutma|unutmayin|bak|dur|bekle|soyleme)$/.test(next2)) return true;
  for (let j = index - 1; j >= Math.max(0, index - 4); j -= 1) {
    if (words[j] === "sakin" || words[j] === "asla") {
      const between = words.slice(j + 1, index);
      if (!between.some((w) => /^(unutma|unutmayin|bak|dur|bekle|soyleme|yedim|ictim|ekle|yap|et)$/.test(w))) return true;
    }
  }
  return false;
}

/// Fiil geçişi olumsuz / danışma / konuşanın kendi eylemi mi?
/// İsim-fiil + yardımcı ayrımı: "düzeltme yap", "düzeltme istiyorum",
/// "düzeltme lazım" olumlu istektir; "düzeltme yapma", "temizleme
/// sakın", "kayıtları temizleme" olumsuz emirdir.
function isNegativeVerbOccurrence(occ) {
  if (isWarnedOccurrence(occ)) return true;
  const { suffix, after } = occ;
  if (/^m[ea]$/.test(suffix)) {
    const yap = /^(?:islemi\s+|isini\s+)?yap(\w*)/.exec(after);
    if (yap) {
      const rest = after.slice(yap[0].length).trim();
      return isNegativeOrNonRequestVerbForm(`${yap[1]} ${rest}`);
    }
    if (/^(istiyorum|isterim|istiyoruz|lazim|gerek(?!\s+yok\b)|sart(?!\s+degil\b))/.test(after)) return false;
    return true;
  }
  return isNegativeOrNonRequestVerbForm(`${suffix} ${after}`);
}

function hasPositiveVerb(n, stems) {
  return verbOccurrences(n, stems).some((o) => !isNegativeVerbOccurrence(o));
}

/// Fiilin nesnesi günün tamamı mı? ("bugünü temizle", "her şeyi sil",
/// "günün hepsini temizle") Nesne fiile yakın olmalı; arada sakın/
/// sadece/ekstra/olumsuz fiil varsa nesne önceki cümlenindir:
/// "bugünü sıfırlama sakın, sadece ekstraları temizle"de temizle'nin
/// nesnesi ekstralardır, gün değildir.
function isDayObjectVerb(occ) {
  const window = occ.before.slice(-6);
  // Uzun ekstra tamlaması ("ekstra yemek kayıtlarının hepsini lütfen
  // hemen şimdi bir zahmet temizle") gün nesnesi değildir
  if (occ.before.slice(-10).some((w) => /^(ekstra|eklenen)/.test(w))) return false;
  for (let i = window.length - 1; i >= Math.max(0, window.length - 5); i -= 1) {
    if (/^(gun|bugun|her|hepsini|tamamini|kayitlari)/.test(window[i])) {
      const between = window.slice(i + 1);
      return !between.some((w) => /^(sakin|asla|sadece|yalnizca|ekstra|eklenen|temizle|sifirla|duzelt|sil|kaldir)/.test(w));
    }
  }
  return false;
}

/// Olumsuz yıkıcı fiillerin kapsamı: ekstralar mı, gün/kayıtlar mı,
/// tik/Uydum mu korunacak? Nesnesiz olumsuz fiil ("temizleme sakın")
/// hepsini korur; "düzeltme yapma"/"sıfırlama" gün kapsamıdır.
function negativeDestructiveScopes(n) {
  const scopes = { extras: false, day: false, marks: false, any: false };
  verbOccurrences(n, DESTRUCTIVE_STEMS).forEach((occ) => {
    if (!isNegativeVerbOccurrence(occ)) return;
    scopes.any = true;
    const ctx = `${occ.before.join(" ")} ${occ.after.split(" ").slice(0, 3).join(" ")}`;
    if (/\b(ekstra|eklenen)/.test(ctx)) scopes.extras = true;
    if (/\b(tik|uydum|isaret)/.test(ctx)) scopes.marks = true;
    if (/\b(gun|bugun|kayit|hepsi|hepsini|her|tum)/.test(ctx)
      || occ.stem === "sifirla" || occ.stem === "duzelt") scopes.day = true;
    if (!scopes.extras && !scopes.marks && !scopes.day) scopes.day = true;
  });
  return scopes;
}

/// Fiil geçişi olumsuz emir/dilek mi? ("dokunma", "dokunmayın",
/// "bozmasın", "dokunmayasın", "bozmadan", "sakın dokun",
/// "dokunmak istemiyorum") Edilgen olumsuz da öyle: "dokunulmasın",
/// "karışılmasın", "el sürülmesin", "oynanmasın", "kurcalanmasın",
/// "uğraşılmasın" (edilgen eki olumsuz ekin önündedir). Konuşanın
/// kendi eylemi ("dokundum", "dokunuyorum") ve olumlu emir/dilek
/// ("dokun", "boz", "dokunulsun") sayılmaz.
function isNegativeImperativeOccurrence(occ) {
  if (isWarnedOccurrence(occ)) return true;
  if (/^m[ea]$/.test(occ.suffix)) return true;
  return /^(?:[iu][ln]|n)?m/.test(occ.suffix)
    && isNegativeOrNonRequestVerbForm(`${occ.suffix} ${occ.after}`);
}

/// Semantik kayıt kilidi: yıkıcı/plan fiili olmadan da "dokunma /
/// kalsın / olduğu gibi bırak / bozma / olmasın" kayıtların
/// korunması demektir. "ekstralara/plana/kayıtlara dokunma",
/// "plan/kayıtlar kalsın", "günü olduğu gibi bırak", "planı bozma",
/// "plan değişikliği olmasın", "hiçbir şeyi değiştirme" + whey
/// içtimde model reset/clear/replace gönderse bile kayıtlar korunur,
/// sadece söylenen yemek eklenir. Eşanlamlar da kilitler:
/// "kayıtları/planı/ekstraları bırak", "plana elleme", "planı
/// kurcalama", "kayıtlarla oynama", "planla oynama/kurcalama"
/// (planla burada vasıta eki almış isimdir, "planla" emri değildir),
/// "kayıtlara el sürme/elini sürme", "kayıtlara/plana karışma",
/// "planla ilgili bir şey yapma", "böyle/aynı kalsın", nesnesiz
/// "dokunma/bozma/kalsın, whey içtim", "uydum işaretini ekleme /
/// işareti koyma" ve "uydum demedim". Edilgen olumsuzlar da
/// kilitler: "kayıtlara dokunulmasın/karışılmasın/el sürülmesin",
/// "planla oynanmasın/kurcalanmasın", "kayıtlarla oynanmasın".
/// "Planla uğraşma/uğraşmayın/uğraşılmasın" da kilittir (planla
/// vasıta eki almış isimdir, "planla" emri değildir), "planla
/// devam ediyorum/ediyoruz/et" de öyle (plan aynen sürüyor);
/// yalın "planla devam, whey içtim ekle" / "planla devam lütfen"
/// / "aynı planla devam", kipler "devam edilsin/ediliyor/
/// edilecek/etmeyi istiyorum/etmeyi düşünüyorum", ters "devam
/// planla" ve ters olumsuz "değiştirilmesin plan" da kilittir.
/// Zarf aralıklı "planla böyle/bu şekilde/olduğu gibi/eskisi
/// gibi/hep/yine devam", kipli ters "devam edelim/edeceğim/
/// edilsin/ediliyor/edilecek/etmeyi istiyorum/etmeyi
/// düşünüyorum/et/aynen/böyle planla", ters geçişsiz olumsuz
/// "değişmesin plan/menü", belirteçli ters "devam edelim bu
/// planla / devam bu/aynı planla / devam edilsin/ediliyor bu
/// planla / devam edelim aynı planla / devam edelim şu planla /
/// devam şu planla / devam edelim eski planla / devam edelim
/// mevcut haliyle planla", zarf eşanlamları "planla bu/mevcut/
/// şimdiki/olduğu haliyle/aynısıyla/hiç değişmeden/aynı/normal
/// devam", zarf bileşikleri "planla normal şekilde/mevcut
/// haliyle/şimdiki haliyle/bu haliyle/şu şekilde/eski haliyle
/// devam", geçişli olumsuz zarf-fiil "planla (hiç)
/// değiştirmeden devam" (tam kilit, replaceMeals de ezemez) ve
/// argo "planla devamkee / devamkeee planla / devam kanka
/// planla / devamke kanka planla / devam kankaa planla /
/// devamkeee lan planla" da kilittir. Olumsuz dilek devam kilit değildir:
/// "planla devam etmeyesin/etmeyeyim/etmeyesinler, planı
/// değiştir" meşru
/// plan değişikliğidir, uygulanır.
/// Olumlu karşılıkları kilit değildir: "plana dokun, değiştir",
/// "planı boz, yeni plan yaz", "plan değişikliği olsun",
/// "kayıtlara dokunulsun", "gece lor kalsın" (yemek adı, kayıt
/// öznesi yok), "moralimi bozma" / "bana dokunma" / "yemeğe el
/// sürme" / "işime karışma" / "işimle uğraşma" (nesne kayıt
/// değildir, nesnesiz de değildir). "Planla aram iyi / planla
/// uyumluyum" kilit değildir ama plan emri de değildir (aşağıda
/// isMealPlanChangeIntent planla vasıta ekini ayırır).
/// "Planla devam" kalıbının parçaları (normalize edilmiş metin):
/// zarf aralığı ("planla böyle/bu şekilde/şu şekilde/normal
/// şekilde/olduğu gibi/olduğu haliyle/mevcut haliyle/şimdiki
/// haliyle/bu haliyle/eski haliyle/eskisi gibi/hep/yine/aynen/
/// aynı şekilde/aynısıyla/hiç değişmeden/(hiç) değiştirmeden/
/// bu/şu/aynı/eski/mevcut/şimdiki/normal/kankaa/lan devam"),
/// ters kipler/belirteçler ("devam edelim/edeceğim/edilsin/
/// ediliyor/edilecek/etmeyi istiyorum/etmeyi düşünüyorum/et/
/// aynen/böyle/bu/şu/aynı/eski/mevcut haliyle/kankaa/lan
/// planla") ve olumsuz devam ("devam
/// etmeyesin/etmeyeyim/etmeyesinler/etme/etmeyi istemiyorum"
/// kilit değildir). Argo "devamke/devamkee/devamkeee" de devam
/// sayılır.
const DEVAM_ADVERB = "(?:boyle|(?:bu|su|ayni|normal|eski) sekilde|oldugu gibi"
  + "|(?:oldugu|bu|su|mevcut|simdiki|eski|normal|ayni) haliyle|eskisi gibi|hep|yine|aynen"
  + "|aynisiyla|hic degistirmeden|degistirmeden|hic degismeden|degismeden"
  + "|bu|su|ayni|eski|mevcut|simdiki|normal|kanka+|lan)";
const DEVAM_POSITIVE_KIP = "(?:et|edin|ediniz|etsin|etsinler|edelim|edeyim|edesin|edesiniz"
  + "|ediyor(?:um|uz|sun|sunuz|lar)?|edeceg(?:im|iz)|edeceks(?:in|iniz)|edecek(?:ler)?"
  + "|eder(?:im|iz|sin|siniz|ler)?|ett(?:im|ik|in|iniz|i|iler)"
  + "|edilsin|ediliyor|edilecek|edildi|edilir"
  + "|(?:etmeyi|etmek)\\s+(?:istiyorum|istiyoruz|isterim|isteriz|dusunuyorum|dusunuyoruz))";
const DEVAM_NEGATIVE_ET = "(?:etme(?:yin|yiniz|sin|sinler|sene|yelim|yalim|yesinler|yesin|yesiniz|yeyim|yeler|sen|sek|seniz)?(?![a-z])"
  + "|etm(?:iyorum|iyoruz|iyorsun|iyorsunuz|iyor|em|ez|eyece\\w*)"
  + "|edem\\w*|edilme\\w*"
  + "|(?:etmek|etmeyi)\\s+(?:istem\\w*|dusunm\\w*|yok\\b)"
  + "|etmey[ea]\\s+gerek\\s+yok\\b)";

function hasSemanticRecordLock(n) {
  const recordObject = /^(ekstra|eklenen|plan|kayit|gun|bugun|tik|uydum|isaret|menu|ogun|her|hicbir)/;
  const words = n.split(" ").filter(Boolean);
  // Fiil cümle başında ya da yemek söyleminden hemen sonraysa
  // nesnesizdir: "dokunma, whey içtim", "whey ekle dokunma",
  // "kalsın, whey içtim". Nesne araya girdiyse ("moralimi bozma",
  // "gece lor kalsın") nesnesiz sayılmaz.
  const bareBefore = (i) => i === 0
    || /^(sakin|asla|lutfen|sadece|yalnizca|ve|ama|ekle|ekleyin|yedim|ictim)$/
      .test(words[i - 1] || "");
  // Nesne + dokunma/bozma ve eşanlamları elleme/kurcalama/oynama/
  // karışma/uğraşma (nesne fiile yakın olmalı); nesnesiz dokunma/
  // bozma/karışma/uğraşma da kilitler. "Planla oynama/kurcalama/
  // uğraşma"da planla kayıt nesnesidir (vasıta eki), plan emri
  // değildir. Edilgen olumsuzlar da buradan geçer:
  // "kayıtlara dokunulmasın/karışılmasın", "planla oynanmasın/
  // kurcalanmasın/uğraşılmasın", "kayıtlarla oynanmasın".
  const touchOrSpoil = verbOccurrences(n, ["dokun", "boz", "elle", "kurcala", "oyna", "karis", "ugras"])
    .some((o) => isNegativeImperativeOccurrence(o)
      && (o.before.slice(-4).some((w) => recordObject.test(w)) || bareBefore(o.index)));
  if (touchOrSpoil) return true;
  // El sürme deyimi: "kayıtlara el sürme", "plana elini sürmeyin",
  // "sakın kayıtlara el sür", edilgen "kayıtlara el sürülmesin",
  // nesnesiz "el sürme, whey içtim".
  // Nesne kayıt değilse ("yemeğe el sürme") kilit değildir.
  const handOff = verbOccurrences(n, ["sur"]).some((o) => {
    if (!isNegativeImperativeOccurrence(o)) return false;
    const elIndex = o.before.map((w, i) => (/^el(?:i|ini|imi|leri|lerini|ler)?$/.test(w) ? i : -1))
      .filter((i) => i >= o.before.length - 3).pop();
    if (elIndex === undefined) return false;
    const beforeEl = o.before.slice(0, elIndex);
    if (beforeEl.slice(-4).some((w) => recordObject.test(w))) return true;
    if (o.after.split(" ").filter(Boolean).slice(0, 3)
      .some((w) => recordObject.test(w))) return true;
    const prev = beforeEl[beforeEl.length - 1] || "";
    return !prev || /^(sakin|asla|lutfen|sadece|yalnizca|ve|ama|ekle|ekleyin|yedim|ictim)$/.test(prev);
  });
  if (handOff) return true;
  // "Planla/kayıtlarla ilgili bir şey yapma": ilgili/alakalı/hakkında
  // + olumsuz yap/et. Olumlu "planla ilgili bir şey yap" kilit değildir.
  if (/\b(plan|kayit|ekstra|eklenen|menu|ogun|gun|bugun|tik|isaret|uydum)\w*\s+(?:ilgili|alakali|hakkinda)\b(?:\s+\w+){0,4}?\s+(?:yapma|yapmayin|yapmayiniz|yapmasin|yapmasinlar|yapmasana|etme|etmeyin|etmeyiniz|etmesin|etmesinler|etmesene)\b/.test(n)) return true;
  if (/\b(plan|kayit|ekstra|eklenen|menu|ogun|gun|bugun|tik|isaret|uydum)\w*\s+(?:ilgili|alakali|hakkinda)\b(?:\s+\w+){0,3}?\s+(?:sakin|asla)(?:\s+\w+){0,3}?\s+(?:yap|et)\b/.test(n)) return true;
  // Kayıt nesnesi + bırak: "kayıtları/planı/ekstraları bırak",
  // "bırak planı". "Bırakma" (olumsuz) kilit değildir.
  const leaveAlone = verbOccurrences(n, ["birak"]).some((o) => (
    /^(?:in|iniz|iver(?:in)?|sin(?:lar)?|alim|elim|sana|sene)?$/.test(o.suffix)
    && (o.before.slice(-4).some((w) => recordObject.test(w))
      || o.after.split(" ").filter(Boolean).slice(0, 3)
        .some((w) => recordObject.test(w)))
  ));
  if (leaveAlone) return true;
  // İşaret eklemeyi yasaklamak da kilittir: "uydum işaretini
  // ekleme", "işareti koyma/koymayın/koymasınlar", "sakın işareti
  // koy", edilgen "işaret eklenmesin/konulmasın/atılmasın".
  // Model bu mesajda kayıt silerse/değiştirirse korunur.
  const markAddBan = verbOccurrences(n, ["ekle", "koy", "kon", "at", "yaz", "isaretle"])
    .some((o) => isNegativeImperativeOccurrence(o)
      && o.before.slice(-3).some((w) => /^(isaret|tik|uydum)/.test(w)));
  if (markAddBan) return true;
  // Planla devam etmek planın aynen sürmesidir, kilittir: yalın
  // "planla devam, whey içtim ekle" / "planla devam lütfen" /
  // "aynı planla devam" da, kipler de ("devam et/ediyorum/
  // edilsin/ediliyor/edilecek/etmeyi istiyorum/etmeyi
  // düşünüyorum") ve ters "devam planla, whey içtim ekle" de
  // öyle (planla burada vasıta eki almış isimdir, "planla" emri
  // değildir; meşru emir "bugünü planla" korunur). Zarf aralıklı
  // "planla böyle/bu şekilde/olduğu gibi/eskisi gibi/hep/yine
  // devam", kipli ters "devam edelim/edeceğim/edilsin/ediliyor/
  // edilecek/etmeyi istiyorum/etmeyi düşünüyorum/et/aynen/böyle
  // planla", belirteçli ters "devam edelim bu/şu/eski planla /
  // devam bu/aynı/şu planla / devam edelim mevcut haliyle
  // planla", zarf eşanlamları "planla bu/mevcut/şimdiki/olduğu
  // haliyle/aynısıyla/hiç değişmeden/aynı/normal devam", zarf
  // bileşikleri "planla normal şekilde/mevcut haliyle/şimdiki
  // haliyle/bu haliyle/şu şekilde/eski haliyle devam", geçişli
  // "planla (hiç) değiştirmeden devam" (tam kilit) ve argo
  // "planla devamkee / devamkeee planla / devam kanka planla /
  // devamke kanka planla / devam kankaa planla / devamkeee lan
  // planla" da kilittir. Olumsuz devam
  // kilit değildir: "planla devam etmek/etmeyi istemiyorum",
  // "devam etme/etmeyeceğim/edemiyorum/edilmesin" ve olumsuz
  // dilek "planla devam etmeyesin/etmeyeyim/etmeyesinler,
  // planı değiştir" plan değişikliğine
  // açıktır, meşru istek uygulanır.
  const devamNegative = new RegExp(
    `\\bplanla\\s+(?:${DEVAM_ADVERB}\\s+){0,3}devam(?:ke+)?\\s+${DEVAM_NEGATIVE_ET}`,
  ).test(n)
    || new RegExp(
      `\\bdevam(?:ke+)?\\s+${DEVAM_NEGATIVE_ET}\\s+(?:${DEVAM_ADVERB}\\s+)?planla\\b`,
    ).test(n);
  const devamForward = new RegExp(
    `\\bplanla\\s+(?:${DEVAM_ADVERB}\\s+){0,3}devam(?:ke+)?\\b`,
  ).test(n);
  const devamReverse = new RegExp(
    `\\bdevam(?:ke+)?(?:\\s+(?:${DEVAM_ADVERB}|${DEVAM_POSITIVE_KIP})){0,3}\\s+planla\\b`,
  ).test(n);
  if (!devamNegative && (devamForward || devamReverse)) return true;
  // Ters olumsuz plan fiili de kilittir (nesne fiilden sonra):
  // "değiştirilmesin plan, whey içtim ekle", "değiştirmesinler
  // planı", "güncellenmesin menü". Olumlu ters kilit değildir:
  // "değiştirilsin plan" / "değiştir planı" meşru istektir.
  const invertedNegativeChange = verbOccurrences(n, ["degistir", "guncelle", "yenile", "duzenle", "ayarla"])
    .some((o) => isNegativeVerbOccurrence(o)
      && o.after.split(" ").filter(Boolean).slice(0, 3)
        .some((w) => recordObject.test(w)));
  if (invertedNegativeChange) return true;
  // Ters geçişsiz olumsuz da kilittir (özne fiilden sonra):
  // "değişmesin plan/menü, whey içtim ekle" ("plan değişmesin"
  // özne-önce hâli aşağıda). Olumlu "değişsin plan" kilit değildir.
  if (/\bdegismesin(?:ler)?\s+(?:\w+\s+){0,2}?(plan|menu|kayit|ekstra|eklenen|gun|bugun|tik|uydum|isaret|ogun)\w*\b/.test(n)) return true;
  // Plan revize/optimize edilmesin: olumsuzluk edilgen et
  // fiilindedir ("revize etme" olumsuz plan fiili yolundan geçer,
  // "revize edilmesin/edilmemeli/edilmeden" buradan; ters
  // "revize edilmesin plan" da öyle, nesne fiilden sonra olabilir).
  const revizePassiveBan = verbOccurrences(n, ["ed"]).some((o) => (
    /^(?:[iu][ln]|n)m/.test(o.suffix)
    && isNegativeOrNonRequestVerbForm(`${o.suffix} ${o.after}`)
    && /\b(revize|optimize)\b/.test(o.before.join(" "))
    && (o.before.slice(-6).some((w) => recordObject.test(w))
      || o.after.split(" ").filter(Boolean).slice(0, 3)
        .some((w) => recordObject.test(w)))
  ));
  if (revizePassiveBan) return true;
  // "Uydum demedim/demiyorum": uyum bildirimi reddi, kayıt kilidi
  if (userDeniedUydumFromText(n)) return true;
  // Hiçbir + olumsuz değiştirme/yıkıcı fiil: "hiçbir şeyi değiştirme",
  // "hiçbir kaydı silme", "hiçbir şeye dokunma" (yukarısı da yakalar)
  const nothingVerb = verbOccurrences(n, [
    "degistir", "guncelle", "yenile", "duzenle", "ayarla",
    "temizle", "sil", "kaldir", "duzelt", "sifirla", "dokun", "boz",
    "elle", "kurcala", "oyna", "karis", "ugras",
  ]).some((o) => isNegativeVerbOccurrence(o)
    && o.before.slice(-5).some((w) => w === "hicbir"));
  if (nothingVerb) return true;
  // Böyle/aynı kalsın-dursun ve nesnesiz kalsın/dursun:
  // "böyle kalsın", "aynı şekilde kalsın", "kalsın, whey içtim"
  if (/\b(boyle|ayni)(?:\s+sekilde)?\s+(kalsin|dursun)(lar)?\b/.test(n)) return true;
  if (words.some((w, i) => /^(kalsin|dursun)(lar)?$/.test(w) && bareBefore(i))) return true;
  // Kayıt öznesi + kalsın/dursun: "plan kalsın", "kayıtlar olduğu
  // gibi kalsın", "ekstralar aynen kalsın", "uydum işareti kalsın",
  // "her şey kalsın". Yemek adı özne ise ("gece lor kalsın") kilit yok.
  if (/\b(plan|kayit|ekstra|eklenen|gun|bugun|tik|uydum|isaret|menu|ogun|her sey|hicbir sey)\w*(?:\s+(?!(?:yedim|ictim|temizle|sil|kaldir|degistir)\w*\b)\w+){0,3}?\s+(kalsin|dursun)(lar)?\b/.test(n)) return true;
  // Olduğu gibi / aynen bırak-kalsın-dursun: "günü olduğu gibi
  // bırak", "planı aynen bırak", yalın "olduğu gibi kalsın"
  if (/\b(oldugu gibi|aynen)\s+(birak(?:in|iniz|iver|sin)?|kalsin|dursun)\b/.test(n)) return true;
  // Plan değişikliği olmasın / değişiklik olmasın
  // ("değişiklik olsun" meşru plan isteğidir, kilit değildir)
  if (/\bdegisikli[kg]\w*\s+olmasin(?:lar)?\b/.test(n)) return true;
  // Kayıt öznesi değişmesin: "plan değişmesin", "kayıtlar değişmesin",
  // "hiçbir şey değişmesin"
  if (/\b(plan|kayit|ekstra|eklenen|gun|bugun|tik|uydum|isaret|menu|ogun|her sey|hicbir sey)\w*(?:\s+\w+){0,2}?\s+degismesin(?:ler)?\b/.test(n)) return true;
  return false;
}

/// Kullanıcı gerçekten "uydum" dedi mi? İşarete atıf uyum bildirimi
/// değildir: "uydum işaretini kaldırma/silme", "uydum işaretine
/// dokunma", "uydum işareti kalsın", "uydum demedim", "uydum mu"
/// sayılmaz; model bu mesajda kahvaltı Uydum'u eklerse toplam şişer
/// (3340 yerine 3504). "Kahvaltıya/akşam KYK'ya uydum" ve "uydum
/// işaretini ekle/koy" gerçek bildirim/istektir; ekle/koy işarete
/// bitişik olmalı (arada sadece zarf): "uydum işaretini kaldırma,
/// whey ekle"de ekle whey'edir, işaret ekleme isteği değildir.
/// Aynı mesajda ikinci gerçek bildirim varsa ("uydum işaretini
/// kaldırma, kahvaltıya uydum") o sayılır.
function userSaidUydumFromText(n) {
  const words = n.split(" ").filter(Boolean);
  for (let i = 0; i < words.length; i += 1) {
    if (words[i] !== "uydum") continue;
    const next = words[i + 1] || "";
    if (/^isaret/.test(next)) {
      const following = words.slice(i + 2, i + 5);
      let j = 0;
      while (j < following.length
        && /^(hemen|simdi|lutfen|bir|zahmet|de|da)$/.test(following[j])) j += 1;
      if (/^(ekle|ekleyin|koy|koyun|yaz|yazin|isaretle|isaretleyin)$/
        .test(following[j] || "")) return true;
      continue;
    }
    if (/^(mi|mu|demedim|demiyorum|demem|degil|yok)$/.test(next)) continue;
    return true;
  }
  return false;
}

/// Kullanıcı uyum bildirimini açıkça reddetti mi? "uydum demedim",
/// "kahvaltıya uydum demedim/demiyorum/demem": model bu mesajda
/// Uydum eklerse uydurmadır, eklenmez (3340, 3504 değil).
function userDeniedUydumFromText(n) {
  return /\buydum\s+(?:demedim|demiyorum|demem)\b/.test(n);
}

/// Mesaj Uydum işaretinin kendisinden mi söz ediyor? ("uydum
/// işaretini kaldır/kaldırma/silme/dokunma/kalsın") Gerçek uyum
/// bildirimi yoksa modelin eklediği Uydum uydurmadır.
function mentionsUydumMark(n) {
  const words = n.split(" ").filter(Boolean);
  return words.some((w, i) => w === "uydum" && /^isaret/.test(words[i + 1] || ""));
}

/// Kullanıcı yemek söyledi mi? "yedim/içtim" kadar "whey ekle" de
/// yemek ekleme söylemidir (içtim'siz de kilit altında whey
/// eklenir, 3340; 3220 değil). Nesne fiilden sonra da olabilir:
/// "kayıtları bırak/dokunma/plan kalsın, ekle whey" ve extrasOnly
/// varyantı "sadece ekstraları temizle, ekle whey" (2270) — önceki
/// cümlenin fiili (bırak/dokunma/kalsın/temizle) ekle'nin nesnesi
/// değildir, cümle sınırıdır. Ama "işareti/tiki ekle" yemek
/// değildir, işaret eklemedir: kilit altında modelin uydurduğu
/// yemek bu söylemle meşrulaşmaz ("işareti ekle whey" de hayır,
/// ekle işaretedir). Olumsuz ekleme de sayılmaz: "whey ekleme",
/// "işareti ekleme". "Plan/kayıtlar kalsın" yemek söylemi değildir
/// (semantik kilit), "gece lor kalsın" öyledir.
function userMentionedFoodFromText(n, semanticLock) {
  if (/\b(yedim|yemis|ictim|icmis|yiyorum|iciyorum|tukettim)/.test(n)) return true;
  if (/\bkalsin\b/.test(n) && !semanticLock) return true;
  const words = n.split(" ").filter(Boolean);
  const skip = /^(hemen|simdi|lutfen|bir|zahmet|de|da|i|artik)$/;
  // Ekle'nin nesnesi olabilecek yemek-dışı isimler
  const nonFoodNoun = /^(isaret|tik|uydum|plan|kayit|menu|ogun|gun|bugun|ekstra|eklenen|sey|hicbir)/;
  // Önceki cümlenin fiili / bağlaç: ekle'nin nesnesi değildir,
  // nesne fiilden sonra aranır ("bırak, ekle whey")
  const clauseBoundary = /^(sakin|asla|sadece|yalnizca|ve|ama|birak\w*|dokun\w*|kalsin|dursun|temizle\w*|sil\w*|kaldir\w*|duzelt\w*|sifirla\w*|bozma\w*|elleme\w*|kurcala\w*|oyna\w*|karisma\w*|surme\w*|degistir\w*|guncelle\w*|yenile\w*|yapma\w*|etme\w*|planla|devam(?:ke+)?)$/;
  return verbOccurrences(n, ["ekle"]).some((o) => {
    const positive = /^(?:yin|yiniz|yiver(?:in)?|sene|sana)?$/.test(o.suffix)
      || (/^r$/.test(o.suffix) && /^(misin|misiniz)\b/.test(o.after))
      || (/^yebilir(?:sin|siniz)?$/.test(o.suffix)
        && /^(misin|misiniz)\b/.test(o.after))
      || (/^meni$/.test(o.suffix) && /^istiyorum\b/.test(o.after));
    if (!positive) return false;
    // Nesne fiilden önce: "whey ekle", "whey hemen/de ekle"
    let j = o.index - 1;
    while (j >= 0 && skip.test(words[j])) j -= 1;
    if (j >= 0 && !nonFoodNoun.test(words[j]) && !clauseBoundary.test(words[j])) return true;
    // Nesne fiilden sonra, sadece fiilden önce nesne yoksa ya da
    // önceki kelime cümle sınırıysa: "ekle whey", "bırak, ekle
    // whey", "temizle, ekle lütfen whey" evet; "işareti ekle whey"
    // hayır (ekle işaretedir), "ekle işareti" hayır.
    if (j >= 0 && !clauseBoundary.test(words[j])) return false;
    const afterWords = o.after.split(" ").filter(Boolean);
    let k = 0;
    while (k < afterWords.length && skip.test(afterWords[k])) k += 1;
    const afterWord = afterWords[k] || "";
    return !!afterWord && !nonFoodNoun.test(afterWord)
      && !clauseBoundary.test(afterWord);
  });
}

/// Kullanıcı düzeltme/sıfırlama mı istiyor? ("düzelt", "sıfırla",
/// "yanlış olmuş", "toplam 1070 olmalı", "çifte saymış"…)
/// Olumsuz kipler sayılmaz: "ekstraları temizleme sakın", "bugünü
/// sıfırlamadan whey içtim", "düzeltme yapma", "yanlış değil".
export function isCorrectionIntent(text) {
  const n = normName(text);
  if (hasPositiveVerb(n, ["duzelt", "temizle", "sifirla"])) return true;
  // "hepsini sil" / "kayıtları sil" olumluysa; "hepsini silme" değil
  if (verbOccurrences(n, ["sil"]).some((o) => !isNegativeVerbOccurrence(o)
    && /\b(hepsini|hepsi|her seyi|tumunu|tamamini|kayitlari|gunu|bugunu)\b/.test(o.before.join(" ")))) return true;
  // "yanlış değil" düzeltme değildir; "yanlış değil mi" sorusu öyledir
  if (/\b(yanlis|hatali)\b(?!\s+degil\b(?!\s+(mi|mu)\b))/.test(n)) return true;
  if (/\bsisik\b(?!\s+degil\b)/.test(n)) return true;
  // "fazla/çifte saymış" evet, "fazla/çifte sayma" hayır
  if (verbOccurrences(n, ["say", "yaz", "isle"]).some((o) => !isNegativeVerbOccurrence(o)
    && /\b(fazla|cifte|iki kere|iki kez)\b/.test(o.before.join(" ")))) return true;
  if (/toplam.*olmal/.test(n)) return true;
  return false;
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
/// Olumsuz fiil ekstraları korur: "ekstraları temizleme sakın",
/// "ekstraları silme", "ekstraları temizlemeden whey içtim",
/// "ekstraları temizlemek istemiyorum", "ekstraları temizlemeli
/// miyim" extrasOnly DEĞİLDİR, ekstralar silinmez. Güçlü işaretler
/// de olumlu kipe bakar: "bugünü sıfırlama sakın, sadece ekstraları
/// temizle" / "düzeltme yapma, sadece ekstraları temizle" ekstralarla
/// sınırlıdır, gün sıfırlanmaz.
export function isExtrasOnlyIntent(text) {
  const n = normName(text);
  // "sadece ekstralar değil ..." / "ekstra kayıtlar değil ..." /
  // "sadece ekstra yemek kayıtlarının hepsi değil tikler de ..." /
  // "değil sadece ekstralar, tikler de ...": olumsuzlanan ekstralardır.
  // Fiil araya girdiyse ("ekstraları temizle, tikler yanlış değil")
  // olumsuzlama ekstralara ait değildir, kapsam dar kalır.
  if (/\b(ekstra|eklenen)\w*(?:\s+(?!(?:temizle|sil|kaldir|duzelt)\w*\b)\w+){0,6}?\s+degil\b/.test(n)) return false;
  if (/\bdegil\s+(sadece|yalnizca)\s+(ekstra|eklenen)/.test(n)) return false;
  // Ekstra ... temizle/sil/kaldır geçişleri (olumlu/olumsuz ayrımıyla):
  // isim tamlaması + zarflar ("yemek kayıtlarının hepsini hemen şimdi
  // bir zahmet") araya girebilir. Araya tik/Uydum/gün girerse kapsam
  // ekstralarla sınırlı değildir ("ekstralar ve tikleri temizle").
  // Fiil sonrası devam ikinci "sadece ekstraları temizle" ifadesini
  // yutamaz: "ekstraları temizlemesinler, sadece ekstraları temizle"de
  // açık olumlu kapsam kazanır, işlem ekstralarla sınırlıdır (2150).
  const extrasVerbRe = /\b(ekstra|eklenen)\w*((?:\s+(?!(?:tik|uydum|gun|bugun)\w*\b)\w+){0,10}?)\s+(temizle|sil|kaldir)(\w*(?:\s+(?!(?:ekstra|eklenen|sadece|yalnizca)\w*\b)\w+){0,3})?/g;
  let hasPositiveExtrasVerb = false;
  let hasNegativeExtrasVerb = false;
  for (const match of n.matchAll(extrasVerbRe)) {
    const between = match[2] || "";
    const rest = match[4] || "";
    // Yalın fiilde rest boşlukla başlar (" temizle sakın"): ek yok,
    // sakın sonraki kelimedir. Ekli fiilde rest ekle başlar.
    const suffix = rest === "" || rest.startsWith(" ") ? "" : rest.split(" ")[0];
    const after = rest.slice(suffix.length).trim();
    const warned = /\b(sakin|asla)\b/.test(between)
      || /\b(sakin|asla)(?:\s+ha)?\s*$/.test(n.slice(Math.max(0, match.index - 20), match.index))
      || /^(sakin|asla)\b(?!\s+(unutma|unutmayin|bak|dur|bekle|soyleme)\b)/.test(after)
      || (suffix === "" && /^(sakin|asla)\b/.test(rest.trim()));
    const negative = warned || isNegativeVerbOccurrence({
      stem: match[3], suffix, after,
      words: n.split(" ").filter(Boolean), index: -1,
    });
    if (negative) hasNegativeExtrasVerb = true;
    else hasPositiveExtrasVerb = true;
  }
  // Fiil önce, nesne sonra: "temizleme ekstraları sakın"
  if (!hasPositiveExtrasVerb && !hasNegativeExtrasVerb) {
    const scopes = negativeDestructiveScopes(n);
    if (scopes.extras) hasNegativeExtrasVerb = true;
  }
  if (hasNegativeExtrasVerb && !hasPositiveExtrasVerb) return false;
  if (/\b(sadece|yalnizca)\s+(ekstra|eklenen)/.test(n)) {
    // "sadece ekstralar kalsın" temizleme isteği değildir
    if (!hasPositiveExtrasVerb
      && /\b(sadece|yalnizca)\s+(ekstra|eklenen)\w*(?:\s+\w+){0,4}?\s+kalsin\b/.test(n)) return false;
    return true;
  }
  const dayVerb = verbOccurrences(n, ["temizle", "sil", "kaldir"])
    .some((o) => !isNegativeVerbOccurrence(o) && isDayObjectVerb(o));
  const strong = hasPositiveVerb(n, ["duzelt", "sifirla", "sisir"])
    || /\b(yanlis|hatali)\b(?!\s+degil\b(?!\s+(mi|mu)\b))/.test(n)
    || /\bsisik\b(?!\s+degil\b)/.test(n)
    || verbOccurrences(n, ["say", "yaz", "isle"]).some((o) => !isNegativeVerbOccurrence(o)
      && /\b(fazla|cifte|iki kere|iki kez)\b/.test(o.before.join(" ")))
    || /toplam.*olmal/.test(n)
    || /\bcifte\b(?!\s+saym[ea]\b)/.test(n)
    || /\bdahil\b(?!\s+degil\b)/.test(n) || /\bbirlikte\b/.test(n)
    || dayVerb;
  return !strong && hasPositiveExtrasVerb;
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
/// Ek kapsamı: değiştirmesene/yenilemesene/güncellemesene,
/// değiştirmesen iyi olur, değiştirmeyeceğim, değiştirmemelisin,
/// değiştirmene/değiştirmenize gerek yok, değiştirmek yok,
/// değiştirmeyiver, olumsuz dilek değiştirmeyesin(iz)/
/// yenilemeyesin/güncellemeyesin/değiştirmeyeyim/
/// sıfırlamayasın/temizlemeyesin/revize etmeyesin, olumsuz
/// zarf-fiil değiştirmeyerek/değiştirmeyeli ve olumsuz emir
/// 3. çoğul değiştirmesinler/temizlemesinler/sıfırlamasınlar/
/// düzeltmesinler de olumsuzdur.
/// Edilgen olumsuz da aynı eklerle kurulur, edilgen eki olumsuz
/// ekin önündedir: dokunulmasın, karışılmasın, el sürülmesin,
/// oynanmasın, kurcalanmasın, uğraşılmasın, kayıtlar silinmesin,
/// tikler kaldırılmasın, plan değiştirilmesin/güncellenmesin,
/// ekstralar temizlenmesin, gün sıfırlanmasın, kayıtlar
/// düzeltilmesin (ve dokunulmamalı, silinmeden, temizlenmeyecek,
/// değiştirilmemesi lazım gibi devamları). Edilgen eki atılıp
/// kalan ek aynı kurallarla değerlendirilir; olumlu edilgen
/// ("plan değiştirilsin", "ekstralar temizlensin", "kayıtlara
/// dokunulsun") olumsuz değildir, meşru istektir.
/// "planı değiştirelim mi" danışma değildir, birlikte yapma
/// önerisidir, istek sayılır.
function isNegativeOrNonRequestVerbForm(rest) {
  const raw = rest || "";
  // Yalın fiilde rest boşlukla başlar: ek yok, devam sonraki kelimedir
  const suffix = raw.startsWith(" ") ? "" : raw.split(" ")[0];
  const after = raw.slice(suffix.length).trim();
  // Fiilin hemen arkasında sakın/asla: "planı değiştir sakın",
  // "ekstraları temizle sakın" ("sakın unutma" hariç)
  if (/^(sakin|asla)\b(?!\s+(unutma|unutmayin|bak|dur|bekle|soyleme)\b)/.test(after)) return true;
  if (!suffix) return false; // yalın emir: değiştir / güncelle / yenile
  // Edilgen olumsuz: edilgen eki (-(ı/i/u/ü)l, ünlü sonrası -n,
  // l sonrası -(ı/i)n) olumsuz ekin önündedir; ek atılır, kalan
  // olumsuz ek aynı kurallarla değerlendirilir: dokunul-masın,
  // karışıl-masın, sürül-mesin, oynan-masın, kurcalan-masın,
  // uğraşıl-masın, silin-mesin, kaldırıl-masın, değiştiril-mesin,
  // temizlen-mesin, sıfırlan-masın, düzeltil-mesin,
  // güncellen-mesin, dokunul-mamalı, silin-meden,
  // temizlen-meyecek, değiştiril-memesi. Olumlu edilgende
  // (değiştiril-sin, temizlen-sin, dokunul-sun) kalan ek m ile
  // başlamaz, buraya girmez.
  const passive = /^(?:[iu][ln]|n)(m.*)$/.exec(suffix);
  if (passive) return isNegativeOrNonRequestVerbForm(`${passive[1]} ${after}`);
  // Olumsuz şimdiki/geniş/geçmiş/öğrenilen: değiştirmiyorum,
  // değiştirmez, değiştirmedi(m), değiştirmemiş, ayarlamaz
  if (/^m[iu]yor/.test(suffix)) return true;
  if (/^m[ea]z/.test(suffix)) return true;
  if (/^m[ea]d[iu]/.test(suffix)) return true;
  if (/^m[ea]m[iu]s/.test(suffix)) return true;
  // -meli/-malı: "değiştirmeli miyim" danışmadır, istek değildir
  if (/^m[ea]l[iu]/.test(suffix)) return true;
  // Olumsuz gereklilik: değiştirmemelisin, ayarlamamalısın,
  // değiştirmemeliyim, yenilememeli
  if (/^m[ea]m[ea]l[iu]/.test(suffix)) return true;
  // Olumsuz gelecek: değiştirmeyeceğim, yenilemeyecek,
  // ayarlamayacağız, güncellemeyeceksin
  if (/^m[ea]y[ea]c[ea][gk]/.test(suffix)) return true;
  // -meden/-maksızın: güncellemeden, değiştirmeden, ayarlamaksızın
  if (/^m[ea](?:d[ea]n|ks[iu]z[iu]n)/.test(suffix)) return true;
  // Olumsuz emir: değiştirme, yenileme, değiştirmeyin(iz),
  // değiştirmesin, değiştirmeyelim, ayarlamayın, ayarlamasın,
  // 3. çoğul değiştirmesinler/temizlemesinler/sıfırlamasınlar/
  // düzeltmesinler/ayarlamasınlar
  if (/^m[ea]$/.test(suffix)) return true;
  if (/^m[ea]y(?:in|iniz|elim|alim)$/.test(suffix)) return true;
  if (/^m[ea]s[iu]n(?:[iu]z|l[ea]r)?$/.test(suffix)) return true;
  // Olumsuz emir + sene/sana: değiştirmesene, yenilemesene,
  // güncellemesene, ayarlamasana, temizlemesene, silmesene
  if (/^m[ea]s[ea]n[ea]$/.test(suffix)) return true;
  // Olumsuz dilek: değiştirmeyesin(iz), yenilemeyesin,
  // güncellemeyesin, değiştirmeyeyim, sıfırlamayasın,
  // temizlemeyesin, revize/optimize etmeyesin, değiştirmeyelim
  // (yalın -meye/-maya isim-fiil yönelmesi olabilir, sayılmaz:
  // "değiştirmeye gerek var" meşru istek kalır)
  if (/^m[ea]y[ea](?:y[iu]m|s[iu]n(?:[iu]z)?|l[iu]m|l[ea]r)$/.test(suffix)) return true;
  // Olumsuz zarf-fiil: değiştirmeyerek, değiştirmeyeli,
  // temizlemeyerek, sıfırlamayarak, silmeyeli
  if (/^m[ea]y[ea]r[ea]k$/.test(suffix)) return true;
  if (/^m[ea]y[ea]l[iu](?:d[ea]n)?$/.test(suffix)) return true;
  // Olumsuz şart: değiştirmesen iyi olur, ayarlamasan, değiştirmesek,
  // değiştirmeseniz, yenilemesen
  if (/^m[ea]s[ea](?:m|n|k|niz|nize|ler)?$/.test(suffix)) return true;
  // Olumsuz zarf-fiil: değiştirmeyip, değiştirmeyince
  if (/^m[ea]y(?:ip|ince)$/.test(suffix)) return true;
  // Olumsuz tezlik: değiştirmeyiver, yenilemeyiver, ayarlamayıver,
  // temizlemeyiver
  if (/^m[ea]y[iu]ver/.test(suffix)) return true;
  // Olumsuz mastar: değiştirmemek lazım, ayarlamamak gerek
  if (/^m[ea]m[ea]k$/.test(suffix)) return true;
  // Olumsuz isim-fiil iyelik: dokunmaması/değiştirmemesi lazım,
  // dokunmaman(ız)/değiştirmemen(iz) lazım (edilgeni yukarıdan
  // soyulur: dokunulmaması, değiştirilmemesi)
  if (/^m[ea]m[ea](?:s[iu](?:n[iu]z|n|m[iu]z|leri)?|n|n[iu]z|m|m[iu]z)$/.test(suffix)) return true;
  // 1. tekil olumsuz geniş: değiştirmem / ayarlamam ("değiştirmem
  // lazım" isim-fiildir, meşru istektir)
  if (/^m[ea]m$/.test(suffix)
    && !/^(lazim|gerek|gerekiyor|sart)\b/.test(after)) return true;
  // Mastar/isim-fiil + olumsuz devam: değiştirmek istemiyorum,
  // değiştirmeyi istemem, değiştirmeni istemiyorum, değiştirmeye
  // gerek yok, değiştirmene/değiştirmenize gerek yok, ayarlamana
  // gerek yok, değiştirmek yok, değiştirmek zorunda değilim
  if (/^m[ea](?:k|y[iu]|y[ea]|n[iu]|n[ea]|n[iu]z[iu]|n[iu]z[ea]|s[iu]n[iu]|m[iu]|m[iu]z[iu]|n|n[iu]z|s[iu]|m[iu]z|leri|lerini)$/.test(suffix)
    && /^(?:(?:hic|asla)\s+)?(?:istem[iu]yor\w*|istemem\b|istemez\w*|istemed\w*|gerek yok\w*|gerekmez\b|lazim degil\w*|sart degil\w*|zorunda degil\w*|mecbur degil\w*|niyetim yok\b|yok\b|degil\b)/.test(after)) return true;
  // Danışma sorusu: değiştirsem mi, güncellesem mi, değiştireyim mi
  // ("değiştirelim mi" öneridir, danışma sayılmaz)
  if (/^(?:s[ea][mk]|y?[ea]y[iu]m)$/.test(suffix)
    && /^(mi|mu|sence)\b/.test(after)) return true;
  // Konuşanın kendi eylemi istek değildir: planı değiştirdim /
  // değiştireceğim / değiştiriyorum / güncelliyorum / değiştiririm,
  // silerim, değiştirince
  if (/^[dt][iu](?:m|n|k|niz|ler)?$/.test(suffix)) return true;
  if (/^y?[ea]c[ea](?:g[iu](?:m|z)|ks[iu]n(?:[iu]z)?|k(?:ler)?)$/.test(suffix)) return true;
  if (/^(?:yor|[iu]yor)\w*$/.test(suffix)) return true;
  if (/^(?:irim|erim|rim)$/.test(suffix)) return true;
  if (/^y?[iu]nc[ea]$/.test(suffix)) return true;
  return false;
}

/// Kullanıcı AÇIKÇA öğün planının değiştirilmesini mi istiyor?
/// "öğün planımı değiştir", "yeni öğün planı yaz", "planı baştan yaz",
/// "planı revize et", "planı optimize et", "öğün planında değişiklik
/// istiyorum", "planı değiştirelim mi" evet; "akşam planı yedim",
/// "sadece ekstraları temizle", "bugünü sıfırla", "gece lor yedim
/// ekle" hayır. Olumsuz istek de hayır: "planı değiştirme sakın",
/// "planı yenileme", "planı güncellemeden ...", "planı değiştirmek
/// istemiyorum", "planı değiştirmeli miyim", "planı değiştirmesene",
/// "planı değiştirmesen iyi olur", "planı değiştirmeyeceğim",
/// "planı değiştirmemelisin", "planı değiştirmene gerek yok",
/// "planı değiştirmek yok", "planı değiştirmeyiver", "sakın planı
/// değiştir", "planı revize etme", "planında değişiklik istemiyorum".
/// Semantik kilit de hayırdır: "planla oynama/kurcalama" (planla
/// vasıta eki almış isimdir), "planla ilgili bir şey yapma",
/// "kayıtlara el sürme/karışma", "plan kalsın" plan değişikliği
/// değildir; meşru emir "bugünü planla" korunur. Edilgen olumsuz
/// da hayırdır: "plan değiştirilmesin/güncellenmesin/revize
/// edilmesin", "planla oynanmasın/kurcalanmasın/uğraşılmasın".
/// "Planla uğraşma/uğraşmayın" kilit, "planla devam ediyorum" /
/// yalın "planla devam" / "devam planla" / "değiştirilmesin plan"
/// / zarf aralıklı "planla böyle/hep/yine/bu/mevcut/şimdiki/
/// olduğu haliyle/aynısıyla/hiç değişmeden/aynı/normal devam" /
/// zarf bileşikleri "planla normal şekilde/mevcut haliyle/
/// şimdiki haliyle/bu haliyle/şu şekilde/eski haliyle devam" /
/// "planla (hiç) değiştirmeden devam" / kipli/belirteçli ters
/// "devam edelim/et/aynen/böyle/bu/aynı/şu/eski/mevcut haliyle
/// planla" / "değişmesin plan/menü" / argo "planla devamkee /
/// devamkeee planla / devam kanka/kankaa planla / devamke kanka
/// planla / devamkeee lan planla"
/// semantik kilit; geçişsiz olumlu "plan değişsin / değişsin
/// plan" ve "planla devam etmeyesinler, planı değiştir" meşru
/// plan isteğidir,
/// "planla aram iyi / planla uyumluyum" ise
/// sadece durum bildirimidir: hiçbiri plan emri değildir,
/// replaceMeals planı ezemez. Plan kelimesinin geçmesi yetmez,
/// değiştirme/oluşturma fiili olumlu istek kipiyle gerekir.
export function isMealPlanChangeIntent(text) {
  const n = normName(text);
  if (hasSemanticRecordLock(n)) return false;
  // "sakın/asla" nesne+fiilin hemen önündeyse ya da arada ise
  // ("sakın planı değiştir", "planı sakın değiştir") olumsuzdur;
  // "sakın unutma planı değiştir"de sakın unutmayadır, engellemez.
  const warned = (match, verb) => {
    const prefix = verb ? match[0].slice(0, match[0].lastIndexOf(verb)) : match[0];
    return /\b(sakin|asla)\b/.test(prefix)
      || /\b(sakin|asla)(?:\s+(?:yeni|bir|bana|bugunun|bugunu))*\s*$/
        .test(n.slice(Math.max(0, match.index - 30), match.index));
  };
  // Fiilin hemen arkasında sakın/asla: "planı değiştir sakın",
  // "yeni plan yaz sakın" ("sakın unutma" hariç)
  const warnedAfter = (match) => /^\s+(sakin|asla)\b(?!\s+(unutma|unutmayin|bak|dur|bekle|soyleme)\b)/
    .test(n.slice(match.index + match[0].length));
  // "planla" emri ("bugünü planla", "günü planlar mısın") meşrudur;
  // vasıta eki almış isim ("planla oynama/kurcalama/uğraşma/
  // oynanmasın/kurcalanmasın/uğraşılmasın/ilgili/birlikte/devam
  // ediyorum", zarf aralıklı "planla böyle/hep/yine/normal
  // şekilde/mevcut haliyle/bu haliyle/şu şekilde/eski haliyle/
  // (hiç) değiştirmeden devam", kipli/belirteçli ters "devam
  // edelim/et/aynen/böyle/bu/aynı/şu/eski/mevcut haliyle
  // planla", argo "planla devamkee / devamkeee planla / devam
  // kanka/kankaa planla / devamke kanka planla / devamkeee lan
  // planla") ve durum bildirimi
  // ("planla aram iyi", "planla uyumluyum/uyum içindeyim",
  // "planla iyiyim/mutluyum/
  // anlaşıyorum") ile çoğul isim ("planlar kalsın") emir değildir.
  for (const planla of n.matchAll(/\b(planla|planlar)\b/g)) {
    const afterPlanla = n.slice(planla.index + planla[0].length).trim();
    const nextWord = afterPlanla.split(" ")[0] || "";
    // "devam planla" / kipli/belirteçli ters "devam edelim/et/
    // aynen/böyle/bu/aynı/şu/eski/mevcut haliyle planla" /
    // "devamkeee/devam kanka/kankaa/devamkeee lan planla" vasıta
    // eki almış isimdir, plan
    // emri değildir (semantik kilit yukarıda da yakalar; burada
    // da açıkça ayrılır). Arada sadece zarf/kip olmalı: "devam
    // et, bugünü planla" meşru emirdir, ayrılmaz.
    const beforePlanla = n.slice(0, planla.index).trim();
    if (new RegExp(
      `\\bdevam(?:ke+)?(?:\\s+(?:${DEVAM_ADVERB}|${DEVAM_POSITIVE_KIP})){0,3}$`,
    ).test(beforePlanla)) continue;
    // Zarf aralıklı "planla böyle/bu şekilde/şu şekilde/normal
    // şekilde/olduğu gibi/olduğu haliyle/mevcut haliyle/şimdiki
    // haliyle/bu haliyle/eski haliyle/eskisi gibi/hep/yine/bu/şu/
    // mevcut/şimdiki/aynısıyla/hiç değişmeden/(hiç)
    // değiştirmeden/aynı/normal devam" ve "planla devamkee" de
    // emir değildir;
    // yalın zarf ("böyle planla") meşru emir olarak kalır.
    if (new RegExp(`^(?:${DEVAM_ADVERB}\\s+){0,3}devam(?:ke+)?\\b`)
      .test(afterPlanla)) continue;
    if (/^(oyna\w*|kurcala\w*|dokun\w*|elle\w*|bozma\w*|karis\w*|ugras\w*|aram\w*|uyum\w*|iyiyim|mutluyum|anlas\w*|ilgili|alakali|hakkinda|birlikte|devam(?:ke+)?|kalsin|dursun|degismesin)$/
      .test(nextWord)) continue;
    if (!warned(planla, planla[1]) && !warnedAfter(planla)) return true;
  }
  // Nesne + değiştirme fiili: "öğün planımı değiştir", "menüyü
  // güncelle", "öğün düzenimi yenile", "öğün planımı hemen şimdi
  // bir zahmet değiştir". Fiil eki olumsuz/danışma ise sayılmaz.
  const changeRe = /\b(plan|ogun|menu|diyet)\w*(?:\s+(?!(?:yedim|ictim|yiyorum|iciyorum|temizle|sil|kaldir)\w*\b)\w+){0,4}?\s+(degistir|guncelle|yenile|duzenle|ayarla)(\w*(?:\s+\w+){0,3})?/g;
  for (const match of n.matchAll(changeRe)) {
    if (!warned(match, match[2]) && !isNegativeOrNonRequestVerbForm(match[3] || "")) return true;
  }
  // Ters olumlu da istektir: "değiştirilsin plan", "değiştir
  // planı" (ters olumsuz "değiştirilmesin plan" semantik kilittir,
  // yukarıda elendi; konuşanın kendi eylemi "değiştirdim planı"
  // istek değildir).
  const invertedChange = verbOccurrences(n, ["degistir", "guncelle", "yenile", "duzenle", "ayarla"])
    .some((o) => !isNegativeVerbOccurrence(o)
      && o.after.split(" ").filter(Boolean).slice(0, 3)
        .some((w) => /^(plan|ogun|menu|diyet)/.test(w)));
  if (invertedChange) return true;
  // Geçişsiz olumlu dilek de plan isteğidir: "plan değişsin",
  // "öğün planı değişsin", ters "değişsin plan / değişsin bu plan".
  // Olumsuz "plan değişmesin / değişmesin plan" semantik kilittir
  // (yukarıda elendi); "plan değişsin istemiyorum" istek değildir.
  const degissinRe = /\b(plan|ogun|menu|diyet)\w*(?:\s+(?!(?:yedim|ictim|yiyorum|iciyorum|temizle|sil|kaldir)\w*\b)\w+){0,2}?\s+degissin(?:ler)?\b(?!\s+(?:istemiyorum|istemiyoruz|istemem|demiyorum)\b)/g;
  for (const match of n.matchAll(degissinRe)) {
    if (!warned(match, "degissin")) return true;
  }
  const invertedDegissinRe = /\bdegissin(?:ler)?(?:\s+(?!(?:yedim|ictim|yiyorum|iciyorum|temizle|sil|kaldir)\w*\b)\w+){0,2}?\s+(plan|ogun|menu|diyet)\w*\b/g;
  for (const match of n.matchAll(invertedDegissinRe)) {
    if (!warned(match, "degissin")) return true;
  }
  // "öğün planını düzelt" / "planı hemen düzelt": düzelt sadece
  // nesneye bitişik ya da zarf aralığıyla plan değişikliğidir
  // ("plan kaydını düzelt" kayıt düzeltmesidir, plan değişmez).
  const duzeltRe = /\b(plan|ogun|menu|diyet)\w*(?:\s+(?:hemen|simdi|lutfen|bir|zahmet|artik|bastan|yeniden)){0,3}?\s+duzelt(\w*(?:\s+\w+){0,3})?/g;
  for (const match of n.matchAll(duzeltRe)) {
    if (!warned(match, "duzelt") && !isNegativeOrNonRequestVerbForm(match[2] || "")) return true;
  }
  // Nesne + revize/optimize et: "planı revize et", "öğün planımı
  // hemen optimize eder misin", "planı revize etmek istiyorum",
  // "planı revize edelim mi" evet; "planı revize etme", "revize
  // etmek istemiyorum", "revize etmeli miyim", "revize etmesene",
  // "revize etmene gerek yok", "revize etmek yok" hayır. Olumsuzluk
  // et fiilinin ekindedir, aynı koruma uygulanır.
  const revizeRe = /\b(plan|ogun|menu|diyet)\w*(?:\s+(?!(?:yedim|ictim|yiyorum|iciyorum|temizle|sil|kaldir)\w*\b)\w+){0,4}?\s+(revize|optimize)\s+(?:et|ed)(\w*(?:\s+\w+){0,3})?/g;
  for (const match of n.matchAll(revizeRe)) {
    if (!warned(match, match[2]) && !isNegativeOrNonRequestVerbForm(match[3] || "")) return true;
  }
  // Nesne + değişiklik + istek: "öğün planında değişiklik istiyorum",
  // "planımda bir değişiklik yapar mısın", "plan değişikliği lazım"
  // evet; "planında değişiklik istemiyorum/yapma/gerek yok/yok" hayır.
  const degisiklikRe = /\b(plan|ogun|menu|diyet)\w*((?:\s+(?!(?:yedim|ictim|yiyorum|iciyorum|temizle|sil|kaldir)\w*\b)\w+){0,3}?)\s+degisikli[kg]\w*((?:\s+\w+){0,4})?/g;
  for (const match of n.matchAll(degisiklikRe)) {
    if (warned(match, "degisikli")) continue;
    const after = (match[3] || "").trim();
    if (/^(istiyorum|isterim|istiyoruz|olsun)\b/.test(after)) return true;
    if (/^(lazim|gerek(?!\s+yok\b)|sart(?!\s+degil\b))\b/.test(after)) return true;
    const yap = /^yap(\w*)((?:\s+\w+){0,3})?/.exec(after);
    if (yap && !isNegativeOrNonRequestVerbForm(`${yap[1]}${yap[2] || ""}`)) return true;
  }
  // Nesne + oluşturma fiili (emir/rica kipi; "planı yaptım" geçmişi,
  // "yeni plan yazma/yazmak istemiyorum/yazmalı mıyım" olumsuzları
  // sayılmaz): "yeni öğün planı yaz", "bana plan yap", "planı baştan yaz"
  const createRe = /\b(plan|ogun|menu|diyet)\w*(?:\s+\w+){0,3}?\s+(yaz|yazar|olustur|olusturur|hazirla|hazirlar|yap|yapar|ver|verir|gonder)(sana)?\b/g;
  for (const match of n.matchAll(createRe)) {
    if (!warned(match, match[2]) && !warnedAfter(match)) return true;
  }
  return false;
}

/// PT'nin replaceMeals (öğün planı listesi) aksiyonunu uygular — ama
/// sadece kullanıcı açıkça plan değişikliği istediyse. İstemediyse
/// uydurma replaceMeals yok sayılır: plan (customMeals) da tikler de
/// ezilmez. Bu koruma dayLog dışında (PTAITab'da) koşulsuz uygulanınca
/// "sadece ekstraları temizle" / "bugünü sıfırla" / normal yemek
/// mesajında modelin gönderdiği replaceMeals tikleri siliyordu.
/// Semantik kilit bu yolda da kontrol edilir: "planla oynama/
/// kurcalama", "planla ilgili bir şey yapma", "kayıtlara el sürme/
/// karışma", "plan kalsın" + whey içtimde replaceMeals sapması
/// planı ve tikleri ezemez (3340, 2210 değil). Meşru emir "bugünü
/// planla" kilit değildir, uygulanır. Meşru plan değişikliğinde
/// eski tikler indeks bazlı olduğu için temizlenir (yeni listede
/// karşılığı yok), ekstralar + Uydum durur.
export function applyReplaceMeals({ dailyLog, act, userText } = {}) {
  if (!Array.isArray(act?.replaceMeals) || !act.replaceMeals.length) {
    return { dailyLog, applied: false, dailyChanged: false, logs: [] };
  }
  if (hasSemanticRecordLock(normName(userText))) {
    return {
      dailyLog, applied: false, dailyChanged: false,
      logs: ["Öğün planı değiştirilmedi (kayıtlara dokunma dedin, plan ve tikler korundu)"],
    };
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
/// - Olumsuz temizleme/sıfırlama kayıtları kilitler: "ekstraları
///   temizleme sakın/silme/temizlemeden/temizlemek istemiyorum/
///   temizlemeli miyim, whey içtim ekle" ekstraları silmez, "bugünü
///   sıfırlama sakın/sıfırlamadan/düzeltme yapma/kayıtları temizleme,
///   whey içtim" günü sıfırlamaz; model clearExtraFoods/resetDay/
///   replaceDayFoods/replaceExtraFoods/tik-Uydum kaldırma gönderse
///   bile mevcut kayıtlar korunur, sadece söylenen yemek eklenir
///   (liste yemekleri ekleme sayılır). Açık olumlu kapsam kazanır:
///   "bugünü sıfırlama sakın, sadece ekstraları temizle"de sadece
///   ekstralar temizlenir. Olumsuz dilek/zarf-fiil ve olumsuz emir
///   3. çoğul da kilitler: "ekstraları temizlemeyesin/temizlemesinler,
///   whey içtim", "bugünü sıfırlamayasın/sıfırlamasınlar, whey
///   içtim", "planı değiştirmesinler", "kayıtları düzeltmesinler".
///   Edilgen olumsuz da kilitler: "kayıtlara dokunulmasın/
///   karışılmasın/el sürülmesin", "planla oynanmasın/kurcalanmasın/
///   uğraşılmasın", "kayıtlarla oynanmasın", "kayıtlar silinmesin",
///   "tikler kaldırılmasın", "plan değiştirilmesin", "ekstralar
///   temizlenmesin" (extrasOnly/düzeltme sayılmaz, ekstralar
///   silinmez) + whey içtimde her sapmada kayıtlar korunur (3340).
///   Semantik kilit de öyle: "ekstralara/plana/kayıtlara dokunma",
///   "plan/kayıtlar/tikler/işaretler kalsın", "günü olduğu gibi
///   bırak", "kayıtları/planı/ekstraları bırak", "plana elleme",
///   "planı kurcalama", "kayıtlarla oynama", "planla oynama/
///   kurcalama/uğraşma/uğraşmayın", "planla ilgili bir şey yapma",
///   "planla devam ediyorum", zarf aralıklı "planla böyle/bu
///   şekilde/olduğu gibi/eskisi gibi/hep/yine devam", kipli ters
///   "devam edelim/edeceğim/edilsin/ediliyor/edilecek/etmeyi
///   istiyorum/etmeyi düşünüyorum/et/aynen/böyle/bu/aynı planla",
///   zarf eşanlamları "planla bu/mevcut/şimdiki/olduğu haliyle/
///   aynısıyla/hiç değişmeden/aynı/normal devam", zarf
///   bileşikleri "planla normal şekilde/mevcut haliyle/şimdiki
///   haliyle/bu haliyle/şu şekilde/eski haliyle devam", "planla
///   (hiç) değiştirmeden devam" (tam kilit), belirteçli ters
///   "devam edelim şu/eski/mevcut haliyle planla / devam şu
///   planla", ters geçişsiz olumsuz "değişmesin plan/menü", argo
///   "planla devamkee / devamkeee planla / devam kanka/kankaa
///   planla / devamke kanka planla / devamkeee lan planla",
///   "kayıtlara el sürme/karışma",
///   "böyle/aynı kalsın", nesnesiz "dokunma/bozma/kalsın", "planı
///   bozma", "plan değişikliği olmasın", "hiçbir şeyi değiştirme",
///   "uydum işaretini ekleme/işareti koyma" + whey içtimde model
///   reset/clear/replace gönderse bile kayıtlar korunur; kilit
///   replaceMeals yolunda da kontrol edilir, plan ezilemez (3340,
///   2210 değil), "bugünü planla" meşru emirdir. "Planla aram iyi /
///   planla uyumluyum" plan emri değildir, replaceMeals ezemez.
///   Kilit altında içtim'siz "whey ekle" de, nesne fiilden sonra
///   "kayıtları bırak/dokunma/plan kalsın, ekle whey" de yemek
///   eklemedir, eklenir (3340; extrasOnly varyantı "sadece
///   ekstraları temizle, ekle whey" 2270); "işareti ekle" yemek
///   değildir. "Tikler/işaretler
///   kalsın" tik isteği değildir, markMeal:"all" sapması tik
///   ekleyemez (3905 değil).
/// - "Uydum işaretini kaldırma/silme, whey içtim" ve "uydum
///   demedim / kahvaltıya uydum demedim, whey içtim" uyum
///   bildirimi değildir; model kahvaltı Uydum'u eklerse yok
///   sayılır (toplam şişmez, 3340). "Uydum işaretini kaldırma,
///   whey ekle"de ekle whey'edir, işaret ekleme isteği değildir.
///   Gerçek "kahvaltıya uydum" bildirimi meşrudur.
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
  // Semantik kilit: "plana/kayıtlara dokunma", "plan/kayıtlar
  // kalsın", "günü olduğu gibi bırak", "kayıtları bırak", "plana
  // elleme", "planı kurcalama", "kayıtlarla oynama", "böyle/aynı
  // kalsın", nesnesiz dokunma/bozma/kalsın, "planı bozma", "plan
  // değişikliği olmasın", "hiçbir şeyi değiştirme", "uydum
  // işaretini ekleme/işareti koyma", "uydum demedim" de kayıtları
  // kilitler; model reset/clear/replace gönderse bile korunur.
  const semanticLock = hasSemanticRecordLock(n);
  // Saf sıfırlama: yemek/öğün söylenmeden sadece silme isteği.
  // Yemek söylendiyse ("sıfırla, akşam lor yedim" / "bir de whey içtim" /
  // "sadece lor kalsın" / içtim'siz "whey ekle") düzeltmedir, saf
  // sıfırlama değildir. "Plan/kayıtlar kalsın" ve "işareti ekle"
  // yemek söylemi değildir, kilit/işaret söylemidir.
  const userMentionedFood = userMentionedFoodFromText(n, semanticLock);
  // Olumsuz temizleme/sıfırlama kilidi: olumsuz fiil kapsamındaki
  // kayıtlar model aksiyonuyla silinemez. Açık olumlu sıfırlama/
  // düzeltme fiili ya da olumlu extrasOnly kapsamı kilidi o kapsamda
  // açar ("bugünü sıfırlama sakın, sadece ekstraları temizle").
  const negScopes = negativeDestructiveScopes(n);
  // Olumsuz plan fiili de kayıtları kilitler: "planı değiştirmesene,
  // whey içtim"de model tik/Uydum/ekstra silemez, sadece whey eklenir
  const negativePlanVerb = verbOccurrences(n, ["degistir", "guncelle", "yenile", "duzenle", "ayarla"])
    .some((o) => isNegativeVerbOccurrence(o)
      && /\b(plan|ogun|menu|diyet)/.test(o.before.join(" ")))
    || verbOccurrences(n, ["et"]).some((o) => isNegativeVerbOccurrence(o)
      && /\b(revize|optimize)\b/.test(o.before.join(" "))
      && /\b(plan|ogun|menu|diyet)/.test(o.before.join(" ")))
    || (/\b(plan|ogun|menu|diyet)/.test(n)
      && /\bdegisikli[kg]\w*\s+(istemiyorum|istemem|yapm\w*|gerek yok|yok)\b/.test(n));
  const negProtected = negScopes.any || negativePlanVerb || semanticLock;
  const positiveResetVerb = hasPositiveVerb(n, ["sifirla", "duzelt"])
    || verbOccurrences(n, ["temizle", "sil", "kaldir"]).some((o) => !isNegativeVerbOccurrence(o) && isDayObjectVerb(o));
  const positiveMarksRemoval = verbOccurrences(n, ["sil", "kaldir"])
    .some((o) => !isNegativeVerbOccurrence(o)
      && /\b(tik|uydum|isaret)/.test(`${o.before.join(" ")} ${o.after}`));
  const blockReset = negProtected && !positiveResetVerb;
  const blockExtrasClear = negProtected && !extrasOnly && !positiveResetVerb;
  const blockMarksClear = negProtected && !positiveResetVerb && !positiveMarksRemoval;
  const protectedNoChange = negProtected && !extrasOnly && !positiveResetVerb;
  // Saf sıfırlama olumlu fiil ister: "bugünü sıfırlama sakın" /
  // "hepsini silme" / "günü temizlemeden" saf sıfırlama değildir.
  const pureResetVerb = verbOccurrences(n, ["sifirla", "temizle", "sil"])
    .some((o) => !isNegativeVerbOccurrence(o)
      && (o.stem === "sifirla" || isDayObjectVerb(o)));
  const pureResetText = pureResetVerb
    && !userMentionedFood
    && !/uydum|plan/.test(n) && explicitSlots.length === 0;
  const pureReset = pureResetText && !extrasOnly && !blockReset;
  // "Sadece ekstraları temizle" + yemek söylemi yok: modelin gönderdiği
  // yemekler uydurmadır, yok sayılır. "Gece lor kalsın" / "whey içtim"
  // denmişse yemek meşrudur, ekstralarla birlikte işlenir. Kilitli
  // kayıtta da yemeksiz söylemde uydurma yemek eklenemez.
  const extrasOnlyNoFood = extrasOnly && !userMentionedFood;
  const protectedNoFood = protectedNoChange && !userMentionedFood;
  const skipInventedFoods = pureReset || extrasOnlyNoFood || protectedNoFood;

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
  // Kilitli kayıtta (olumsuz temizleme/sıfırlama) replaceDay/
  // replaceExtra listesi silme yapamaz; listedeki söylenen yemek
  // ekleme sayılır, mevcut kayıtlar korunur.
  const effectiveReplaceDay = extrasOnly || blockReset ? null : replaceDayPrepped;
  const effectiveReplaceExtra = blockExtrasClear
    ? null
    : replaceExtraPrepped ?? (extrasOnly ? replaceDayPrepped : null);
  const protectedAddFoods = !effectiveReplaceExtra && (blockReset || blockExtrasClear)
    ? [...(replaceDayPrepped || []), ...(replaceExtraPrepped || [])]
    : [];
  const appliedFoods = effectiveReplaceDay ?? effectiveReplaceExtra
    ?? [...protectedAddFoods, ...addPrepped];
  const hasFoods = appliedFoods.length > 0;
  const hasFoodAction = act.clearExtraFoods === true
    || effectiveReplaceDay !== null || effectiveReplaceExtra !== null
    || protectedAddFoods.length > 0 || addPrepped.length > 0;
  if (act.resetDay === true && blockReset) {
    logs.push("Gün sıfırlanmadı (sıfırlama/temizleme istemedin, kayıtlar korundu)");
  }
  if ((replaceDayPrepped || replaceExtraPrepped) && protectedAddFoods.length) {
    logs.push("Mevcut kayıtlar korundu (temizleme/sıfırlama istemedin, söylenen yemek eklendi)");
  }

  const markValues = [act.markMeal, ...(Array.isArray(act.markMeals) ? act.markMeals : [])]
    .filter((v) => v !== undefined && v !== null);
  const unmarkValues = [act.unmarkMeal, ...(Array.isArray(act.unmarkMeals) ? act.unmarkMeals : [])]
    .filter((v) => v !== undefined && v !== null);
  const kykMark = act.setKykMark && typeof act.setKykMark === "object" ? act.setKykMark : {};
  const uydumRequested = ["breakfast", "dinner"].filter((k) => kykMark[k] === "uydum");
  const hasPositiveMark = markValues.length > 0 || uydumRequested.length > 0;

  const correctionEscalation = correction && !extrasOnly && !additiveOnly && !blockReset
    && (hasFoodAction || hasPositiveMark);
  // Saf sıfırlama niyeti tek başına yeter: model resetDay'i unutup sadece
  // uydurma yemek/tik/Uydum gönderse bile gün sıfırlanır, toplam 0 olur.
  // Kilitli kayıtta modelin resetDay'i de yok sayılır.
  const wantsReset = !extrasOnly && !blockReset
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
  // "Uydum işaretini kaldırma/silme" uyum bildirimi değildir;
  // işaretin kendisinden söz ediliyorsa ve gerçek "uydum" bildirimi
  // yoksa modelin eklediği Uydum (örn. kahvaltı) yok sayılır.
  const userSaidUydum = userSaidUydumFromText(n);
  const uydumMarkMentioned = mentionsUydumMark(n);
  let allowedUydumKeys = [];
  const uydumLogs = [];
  if (uydumRequested.length) {
    if (extrasOnly) {
      uydumLogs.push("Uydum işareti atlandı (sadece ekstralar temizleniyor, tikler ve Uydum duruyor)");
    } else if ((uydumMarkMentioned || userDeniedUydumFromText(n)) && !userSaidUydum) {
      uydumLogs.push("Uydum işareti atlandı (uydum işaretinden söz ettin, uyum bildirimi yapmadın, kayıtlar korundu)");
    } else if (protectedNoChange && !userSaidUydum) {
      uydumLogs.push("Uydum işareti atlandı (temizleme/sıfırlama istemedin, kayıtlar korundu)");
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
      const extrasCleared = wantsReset
        || (act.clearExtraFoods === true && !blockExtrasClear)
        || effectiveReplaceExtra !== null;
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
      // Kilitli/extrasOnly kapsamda işaret kaldırma uygulanmaz;
      // kapsama da silinmez, yoksa ana yemek Uydum üstüne eklenir
      const removalBlocked = extrasOnly
        || (blockMarksClear && !(kykMark[k] === "uymadim" && /uymadim/.test(n)));
      if (k in kykMark && kykMark[k] !== "uydum" && !removalBlocked) delete cover[k];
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
  if (protectedNoFood && inventedFoodCount > 0) {
    logs.push("Yemek kaydı atlandı (temizleme/sıfırlama istemedin, yemek söylemedin, kayıtlar korundu)");
  }

  // 2) Yemekler
  if (effectiveReplaceDay) {
    addFoodsDeduped(effectiveReplaceDay);
  } else {
    // "Sadece ekstraları temizle" niyeti tek başına yeter: model
    // clearExtraFoods'u unutup sadece uydurma tik/Uydum gönderse bile
    // ekstralar temizlenir, tikler + Uydum durur. Kilitli kayıtta
    // modelin clearExtraFoods'u yok sayılır, ekstralar silinmez.
    if (act.clearExtraFoods === true && blockExtrasClear) {
      logs.push("Ekstralar temizlenmedi (temizleme istemedin, ekstralar korundu)");
    } else if (!wantsReset && !effectiveReplaceExtra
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
      const positiveRemoval = hasPositiveVerb(n, ["sil", "kaldir"]);
      if (Array.isArray(act.removeFoodNames) && act.removeFoodNames.length
        && blockExtrasClear && !positiveRemoval) {
        logs.push("Yemek çıkarılmadı (temizleme istemedin, kayıtlar korundu)");
      } else if (Array.isArray(act.removeFoodNames) && act.removeFoodNames.length) {
        const terms = act.removeFoodNames.map((t) => normName(t)).filter(Boolean);
        const before = (next.extraFoods || []).length;
        next.extraFoods = (next.extraFoods || []).filter(
          (f) => !terms.some((t) => normName(f.name).includes(t)));
        if (before !== next.extraFoods.length) {
          dailyChanged = true;
          logs.push(`${before - next.extraFoods.length} yemek çıkarıldı`);
        }
      }
      const toAdd = [...protectedAddFoods, ...addPrepped];
      if (toAdd.length) addFoodsDeduped(filterUydumCovered(toAdd));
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

  const mealNegationStatement = /yapmadim|yemedim|atladim|kacirdim/.test(n);
  if (act.clearCheckedMeals === true && extrasOnly) {
    logs.push("Plan tikleri kaldırılmadı (sadece ekstralar temizleniyor, tikler ve Uydum duruyor)");
  } else if (act.clearCheckedMeals === true && blockMarksClear && !mealNegationStatement) {
    logs.push("Plan tikleri kaldırılmadı (temizleme/sıfırlama istemedin, tikler korundu)");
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
  } else if (unmarkValues.length && blockMarksClear && !mealNegationStatement) {
    logs.push("Plan tiki kaldırılmadı (temizleme/sıfırlama istemedin, tikler korundu)");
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
  // Kilit altında tik ancak kullanıcı açıkça tik/plan öğünü
  // söylediyse atılır: "plan kalsın, whey içtim"de plan kelimesi
  // geçmesi modelin uydurma tikini meşru yapmaz; "akşam planı
  // yedim işaretle" meşrudur (açık öğün modeli ezer). Çoğul isim
  // fiil değildir: "tikler/işaretler kalsın/dursun", "tiklere/
  // işaretlere dokunma" tik isteği sayılmaz (markMeal:"all"
  // sapması 3905 yapamaz, 3340 kalır); "işaretler misin" fiildir.
  const userRequestedTick = /\b(?:isaretle|tikle)(?:yin|yiniz|yiver(?:in)?|sin|sene|sana)?\b/.test(n)
    || /\b(?:isaretler|tikler)\s+(?:misin|misiniz)\b/.test(n)
    || /\b(?:isaretle|tikle)yebilir(?:sin|siniz)?\s+(?:misin|misiniz)\b/.test(n)
    || /\b(?:isaretlemeni|tiklemeni)\s+istiyorum\b/.test(n)
    || (explicitSlots.length > 0 && /\b(plan|ogun)/.test(n)
      && /\b(yedim|yemis|tamamladim|bitirdim)\b/.test(n));
  if (markValues.length) {
    if (extrasOnly) {
      logs.push("Plan tiki atlandı (sadece ekstralar temizleniyor, tikler ve Uydum duruyor)");
    } else if (protectedNoChange && !userRequestedTick) {
      logs.push("Plan tiki atlandı (temizleme/sıfırlama istemedin, kayıtlar korundu)");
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
          const removalBlocked = extrasOnly
            || (blockMarksClear && !(kykMark[k] === "uymadim" && /uymadim/.test(n)));
          if (k in kykMark && kykMark[k] !== "uydum" && !removalBlocked) delete finalMarks[k];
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
  } else if (act.clearKykMarks === true && blockMarksClear) {
    logs.push("KYK Uydum işaretleri kaldırılmadı (temizleme/sıfırlama istemedin, Uydum korundu)");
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
    if (blockMarksClear && !(v === "uymadim" && /uymadim/.test(n))) {
      logs.push(`KYK ${kykKeyLabel[key]} işareti değiştirilmedi (temizleme/sıfırlama istemedin, Uydum korundu)`);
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
