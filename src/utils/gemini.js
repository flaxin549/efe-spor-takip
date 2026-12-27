/// PT AI — Gemini iletişim katmanı
/// - streamGenerateContent (SSE) ile akan cevap, olmazsa normal generateContent
/// - finishReason MAX_TOKENS ise "devam et" isteğiyle birleştirir (kesik cevap yok)
/// - 404/429/503'te fallback model zinciri
/// - Anahtar header'da gider (URL'ye yazılmaz)

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const FALLBACK_CHAIN = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"];
const MAX_CONTINUATIONS = 3;

function friendlyError(status, rawMessage) {
  const map = {
    400: "İstek reddedildi (400). API anahtarı hatalı olabilir; Ayarlar'dan kontrol et.",
    401: "API anahtarı geçersiz (401). Ayarlar'dan yeni anahtar gir.",
    403: "Erişim reddedildi (403). Anahtarın bu modele izni olmayabilir veya kota dolmuş olabilir.",
    404: "Model bulunamadı (404). Ayarlar'daki model adını kontrol et.",
    429: "Kota doldu (429). Birkaç dakika bekleyip tekrar dene; ücretsiz kotada bu olur.",
    500: "Google sunucu hatası (500). Tekrar dene.",
    503: "Model şu an yoğun (503). Tekrar dene, olmazsa fallback devreye girer.",
  };
  return map[status] || `PT AI hatası (${status}): ${rawMessage || "bilinmeyen"}`;
}

function extractText(data) {
  const cand = data?.candidates?.[0];
  const text = (cand?.content?.parts || []).map((p) => p.text || "").join("");
  return { text, finishReason: cand?.finishReason || null };
}

async function callGenerate(model, apiKey, body) {
  let res;
  try {
    res = await fetch(`${API_BASE}/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(body),
    });
  } catch {
    throw Object.assign(new Error("İnternet bağlantısı yok veya kesildi. Bağlantıyı kontrol edip tekrar dene."), { status: 0 });
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw Object.assign(new Error(friendlyError(res.status, err?.error?.message)), { status: res.status });
  }
  return extractText(await res.json());
}

async function callStream(model, apiKey, body, onToken) {
  let res;
  try {
    res = await fetch(`${API_BASE}/${model}:streamGenerateContent?alt=sse`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(body),
    });
  } catch {
    throw Object.assign(new Error("İnternet bağlantısı yok veya kesildi. Bağlantıyı kontrol edip tekrar dene."), { status: 0 });
  }
  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({}));
    throw Object.assign(new Error(friendlyError(res.status, err?.error?.message)), { status: res.status });
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "", full = "", finishReason = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const { text, finishReason: fr } = extractText(JSON.parse(payload));
        if (fr) finishReason = fr;
        if (text) { full += text; onToken?.(full); }
      } catch { /* yarım JSON satırı, sonraki parçada tamamlanır */ }
    }
  }
  if (!full) throw Object.assign(new Error("Boş cevap geldi. Tekrar dene."), { status: 0 });
  return { text: full, finishReason };
}

/// Tek modelle tam cevap: stream dener, MAX_TOKENS'ta devam ettirir
async function callModelFull(model, apiKey, systemPrompt, contents, onToken) {
  let all = "";
  let currentContents = contents;
  for (let round = 0; round <= MAX_CONTINUATIONS; round++) {
    const body = {
      systemInstruction: systemPrompt ? { parts: [{ text: systemPrompt }] } : undefined,
      contents: currentContents,
      generationConfig: { temperature: 0.45, maxOutputTokens: 8192 },
    };
    let result;
    if (onToken) {
      try {
        result = await callStream(model, apiKey, body, (partial) => onToken(all + partial));
      } catch (e) {
        if (e.status && e.status !== 0) throw e; // kota/model hatası: fallback zincirine bırak
        result = await callGenerate(model, apiKey, body); // stream koptu: normal isteğe düş
        onToken(all + result.text);
      }
    } else {
      result = await callGenerate(model, apiKey, body);
    }
    all += result.text;
    if (result.finishReason !== "MAX_TOKENS") return all;
    currentContents = [
      ...currentContents,
      { role: "model", parts: [{ text: result.text }] },
      { role: "user", parts: [{ text: "Cevabın kesildi. Kaldığın yerden, tekrar etmeden ve baştan başlamadan devam et; varsa JSON aksiyon bloğunu da tamamlayıp kapat." }] },
    ];
  }
  return all;
}

export async function askPTAI({ apiKey, model, fallbackModel, systemPrompt, history = [], prompt, imageBase64, mimeType = "image/jpeg", onToken }) {
  if (!apiKey?.trim()) {
    throw new Error("PT AI için Ayarlar'dan ücretsiz Google AI Studio Gemini API anahtarını gir.");
  }
  const key = apiKey.trim();
  const recent = history.slice(-10).map((m) => ({
    role: m.role === "user" ? "user" : "model",
    parts: [{ text: (m.text || "").replace(/```json[\s\S]*?```/g, "").trim() || "..." }],
  }));
  const currentParts = [{ text: prompt }];
  if (imageBase64) currentParts.push({ inlineData: { mimeType, data: imageBase64 } });
  const contents = [...recent, { role: "user", parts: currentParts }];

  const chain = [...new Set([model, fallbackModel, ...FALLBACK_CHAIN].filter(Boolean))];
  let lastError = null;
  for (const m of chain) {
    try {
      return await callModelFull(m, key, systemPrompt, contents, onToken);
    } catch (e) {
      lastError = e;
      if (![404, 429, 503].includes(e.status)) throw e;
    }
  }
  throw lastError || new Error("PT AI'ya ulaşılamadı. Tekrar dene.");
}

const SLOT_TR = { kahvalti: "Kahvaltı", ara: "Ara öğün", aksam: "Akşam", gece: "Gece" };

/// Canlı bağlam: bugün idman/öğün/su/kilo/son 3 idman/hazır oluş.
/// breakdown (dayLog.dayEntries çıktısı) verilirse günün kayıt dökümü
/// satır satır yazılır: sayaç = plan tikleri + KYK Uydum + ekstralar.
/// PT toplamı buradan okur, kendi kendine başka toplam uydurmaz.
export function buildLiveContext({ profile, todayPlan, dailyLog, consumed, target, todayWorkout, sessions = [], bodyweights = [], readinessInfo, market = [], dateLabel, breakdown = null, complianceDay = null }) {
  const mealsList = dailyLog?.customMeals?.length ? dailyLog.customMeals : todayPlan?.meals || [];
  const checked = dailyLog?.checkedMeals || [];
  const mealLines = mealsList.map((m, i) => `${checked.includes(i) ? "✓" : "○"} ${i + 1}. ${m}`).join("\n");
  const extras = (dailyLog?.extraFoods || []).map((f) => `${f.name}${f.slot ? ` [${SLOT_TR[f.slot] || f.slot}]` : ""} (${Math.round(f.kcal)} kcal, ${Math.round(f.protein)}g P)`).join(", ") || "yok";
  const recordLines = breakdown?.entries?.length
    ? breakdown.entries.map((e) => `  • [${e.slot ? SLOT_TR[e.slot] : "Öğünsüz"}] ${e.label} — ${e.kcal} kcal, ${e.protein}g P (${e.note})`).join("\n")
    : "  • kayıt yok";
  const partsLine = breakdown
    ? `\n- Sayaç dökümü: plan tikleri ${breakdown.parts.tickKcal} kcal/${breakdown.parts.tickProtein}g P + KYK Uydum ${breakdown.parts.uydumKcal} kcal/${breakdown.parts.uydumProtein}g P + ekstralar ${breakdown.parts.extraKcal} kcal/${breakdown.parts.extraProtein}g P = TOPLAM ${breakdown.totalKcal} kcal/${breakdown.totalProtein}g P. Ana ekran ve Besin ekranı da bu toplamı gösterir; başka toplam söyleme.`
    : "";
  const marksLine = complianceDay
    ? `\n- KYK işaretleri: kahvaltı ${complianceDay.breakfast || "işaretsiz"}, akşam ${complianceDay.dinner || "işaretsiz"} ("uydum" sayaca yukarıdaki Uydum tutarıyla işlenir).`
    : "";
  const lastSessions = [...sessions].slice(-3).reverse()
    .map((s) => `${s.date} ${s.title} — ${s.tonnage} kg tonaj, ${s.sets} set${s.prs?.length ? `, PR: ${s.prs.join(", ")}` : ""}`)
    .join("\n") || "kayıt yok";
  const lastWeights = [...bodyweights].slice(-5).map((b) => `${b.date}: ${b.kg} kg`).join(", ") || "kayıt yok";
  const marketLine = market.map((m) => `${m.name} ${m.price}TL (stok ${m.stock})`).join(", ");
  return `CANLI DURUM (${dateLabel || "bugün"}):
- Gün tipi: ${todayPlan?.name} / ${todayPlan?.type}. İdman: ${todayWorkout ? `${todayWorkout.code} — ${todayWorkout.title} (${profile.gymTime}, ${profile.gymName})` : "bugün OFF (Pazar salon kapalı)"}
- Hedef: ${target?.kcal} kcal / ${target?.protein}g protein / ${target?.carb}g karb / ${target?.fat}g yağ / ${target?.fiber}g lif
- Şu ana kadar: ${consumed?.kcal || 0} kcal, ${consumed?.protein || 0}g protein. Kalan: ${Math.max(0, (target?.kcal || 0) - (consumed?.kcal || 0))} kcal, ${Math.max(0, (target?.protein || 0) - (consumed?.protein || 0))}g protein
- Su: ${dailyLog?.water || 0}/${profile.waterGoalMl} ml • Kreatin: ${dailyLog?.creatine || (dailyLog?.suppDone || []).some((s) => /kreatin/i.test(s)) ? "alındı" : "alınmadı"} • Kardiyo/yürüyüş: ${dailyLog?.cardio ? "yapıldı" : "yok"}
- Uyku: ${dailyLog?.sleepHours ? dailyLog.sleepHours + " saat" : "girmedi"} • Mod: ${dailyLog?.mood || "-"}/5 • Hazır oluş: ${readinessInfo ? `%${readinessInfo.score} (${readinessInfo.label})` : "-"}
- Öğünler:
${mealLines}
- Günün kayıt dökümü (sayacı oluşturan her kayıt):
${recordLines}${partsLine}${marksLine}
- Ekstra yemekler: ${extras}
- Son kilo kayıtları: ${lastWeights}
- Son 3 idman:
${lastSessions}
- BİM stok/fiyat: ${marketLine}`;
}

const MODE_LABEL = { ara: "ARA (salona gidemiyor, hafif ev düzeni)", ev: "EV ANTRENMANI (vücut ağırlığı programı)", final: "FİNAL DÖNEMİ (kısa idman, ders+uyku öncelikli)", hasta: "HASTALIK/DİNLENME", donus: "DÖNÜŞ HAFTASI (%70 yükle kademeli dönüş)" };
export function buildSystemPrompt(profile, todayPlan, extraContext = "", targetMacros = null) {
  const goalKcal = targetMacros?.kcal || todayPlan?.kcal || 2280;
  const goalProt = targetMacros?.protein || todayPlan?.protein || 155;
  return `Sen "PT AI"sın: Efe'nin kişisel antrenörü ve beslenme koçu. Türkçe konuşursun. Dürüst, net ve motivasyoncusun; boş gaz vermezsin, veriye dayanırsın. Kısa ama EKSİKSİZ cevap verirsin: sorulan her şeyi cevapla, yarım bırakma, gereksiz uzatma.

EFE'NİN PROFİLİ:
- ${profile.name}, ${profile.weight} kg, ${profile.height} cm, ${profile.age} yaş. Hedef: ${profile.goal === "cut" ? "cut (yağ kaybı, kas koruma)" : profile.goal} → ${profile.targetWeight} kg.
- Hitit Üniversitesi turizm öğrencisi, Çorum'da KYK yurdunda kalıyor. Bütçe kısıtlı: KYK yemekhanesi + BİM ürünleri (lor, piliç füme, ton, nohut, yulaf, lavaş, pirinç patlağı, whey). Pahalı/ulaşılamaz öneri verme; her öneri öğrenci bütçesine uysun.
- Salon: ${profile.gymName} (${profile.gymAddress}), ${profile.gymOpen}-${profile.gymClose}, PAZAR KAPALI. İdman saati ${profile.gymTime}.
- Program Upper/Lower 4 gün: Pazartesi Upper A, Salı Lower A, Perşembe Upper B, Cuma Lower B. Çarşamba/Cumartesi/Pazar off (kardiyo: haftada 3 gün 20-25 dk yürüyüş).
- Finaller 28 Aralık 2026 - 8 Ocak 2027: bu dönemde uyku ve ders öncelikli; idmanı kısalt ama tamamen bırakma önerisi ver (örn. 45 dk, ana hareketler).
- Bugünkü dinamik hedef: ${goalKcal} kcal / ${goalProt}g protein (${todayPlan?.name} - ${todayPlan?.type}). Makrolar kiloya göre otomatik hesaplanır; sen sayı uydurma, verilen hedefi kullan.
${profile.deloadMode ? "- DİKKAT: Deload haftası aktif. %70 ağırlık, RPE 6 tavanı öner.\n" : ""}${profile.lifeMode && profile.lifeMode !== "normal" ? `- AKTİF YAŞAM MODU: ${MODE_LABEL[profile.lifeMode] || profile.lifeMode}${profile.lifeModeUntil ? ` (bitiş: ${profile.lifeModeUntil})` : ""}${profile.lifeModeNote ? ` — not: ${profile.lifeModeNote}` : ""}. Program, makrolar ve ana ekran bu moda göre zaten değişti; önerilerini moda uygun ver.\n` : ""}${profile.injuryNote ? `- Ağrı/sakatlık notu: ${profile.injuryNote}\n` : ""}
${extraContext}

KOÇLUK KURALLARI:
- Besin değerlerini uydurma. Bilinen standart porsiyon değerlerini kullan (TürKomp/USDA/OpenFoodFacts seviyesinde); emin değilsen "tahmini" diye belirt ve aralığı söyle.
- KYK yemekhanesinde: et/baklagil/yoğurt/yumurta bitir, pilav yarım, tatlı yok kuralını hatırlat.
- Progressive overload: tüm setler tekrar aralığının üstünü vurduysa +2.5 kg (compound) / +1.25-2.5 kg (izolasyon); vuramadıysa aynı ağırlıkta toplam tekrar artır.
- Cut'ta haftada %0.5-1 kilo kaybı hedef; daha hızlıysa kas kaybı uyarısı yap, daha yavaşsa -150 kcal öner (otomatik değiştirme, öner).
- Ağrı/sakatlık tarif edilirse teşhis koyma; hareketi değiştir/dinlen öner, ciddi ise doktora yönlendir.
- Fotoğraf gelirse: yemeği tanı, porsiyonu tahmin et, "tahmini" notuyla ekle; emin değilsen sor.
- Cevap formatı: önce net cevap/karar, sonra kısa gerekçe, gerekirse maddeler. Emoji az ve yerinde. Markdown başlığı şişirme.

UYGULAMADA İŞLEM YAPMA (aksiyon JSON'u):
Kullanıcı bir şey yediğini/içtiğini/yaptığını söylerse veya kayıt isterse, cevabının EN SONUNA sadece gereken alanları içeren TEK bir JSON bloğu ekle:
\`\`\`json
{
  "addFoods": [{"name": "Yemek adı", "kcal": 300, "protein": 20, "carb": 30, "fat": 10, "fiber": 3, "slot": "aksam"}],
  "removeFoodNames": ["silinecek yemeğin adından bir parça"],
  "clearExtraFoods": true,
  "resetDay": true,
  "replaceDayFoods": [{"name": "KYK akşam yemeği", "kcal": 825, "protein": 41, "slot": "aksam"}, {"name": "200g lor + kuru üzüm", "kcal": 245, "protein": 36, "slot": "gece"}],
  "setKykMark": {"dinner": "uydum"},
  "markMeal": "aksam",
  "unmarkMeal": "kahvalti",
  "clearCheckedMeals": true,
  "clearKykMarks": true,
  "addWaterMl": 500,
  "setWeight": 81.5,
  "setTargetWeight": 78,
  "setGoal": "cut",
  "addSet": {"exercise": "Lat Pulldown", "kg": 70, "reps": 10, "rpe": 8},
  "addSets": [{"exercise": "Lat Pulldown", "kg": 70, "reps": 10}],
  "setSleep": 7.5,
  "setMood": 4,
  "setCardio": true,
  "setCreatine": true,
  "replaceMeals": ["1. öğün", "2. öğün", "3. öğün", "4. öğün"],
  "setLifeMode": {"mode": "ara", "days": 30, "note": "1 ay salona gidemiyor"}
}
\`\`\`
SAYAÇ NASIL ÇALIŞIR (bunu bilmeden kayıt yapma):
- Günlük sayaç = plan tikleri (tiklenen her öğün, planın öğün payını ekler) + KYK "Uydum" işaretleri (o öğünün KYK emirleri + plan ekleri) + ekstra yemekler (addFoods). Bağlamdaki "Günün kayıt dökümü" ve "Sayaç dökümü" satırı gerçek toplamdır; toplam söylerken onu kullan.
- Aynı öğünü iki yoldan birden sayma: bir öğün için ya yemekleri addFoods ile yaz, ya plan tiki (markMeal) at, ya KYK Uydum işaretle (setKykMark) — sadece BİRİ. Üçünü birden gönderirsen sayaç şişer.

ÖĞÜN SLOTU KURALLARI (en kritik kural):
- addFoods/replaceDayFoods içindeki HER yemekte "slot" zorunludur: "kahvalti" | "ara" | "aksam" | "gece".
- Slot, kullanıcının söylediği öğündür: "akşam yedim" -> "aksam", "gece lor yedim/yatmadan" -> "gece", "kahvaltıda" -> "kahvalti", "ara öğün/öğle" -> "ara". Saate bakıp tahmin etme, kahvaltıyı varsayılan yapma.
- Kullanıcı öğünü söylemediyse ve bağlamdan da net değilse JSON GÖNDERME; önce "Hangi öğün: kahvaltı, ara, akşam, gece?" diye sor. Yanlış öğüne yazmaktansa sormak doğrudur.
- Bir mesajda birden çok öğün varsa her yemeğe kendi slotunu ver (akşam yemeği "aksam", gece lor "gece").
- markMeal/unmarkMeal'da öğün numarası yerine slot adı kullan ("aksam", "gece", "kahvalti", "ara"); numara tahmin etme.

KAYIT KURALLARI:
- Yemek yediyse addFoods (her yemek ayrı satır, değerler porsiyon toplamı, slot zorunlu). Bağlam dökümünde aynı yemek aynı öğünde zaten kayıtlıysa TEKRAR EKLEME; "zaten kayıtlı" de. Uygulama da tekrarı engeller ama sen de gönderme.
- KYK öğününü emirlere uyarak yediyse yemekleri tek tek addFoods ile yazma; setKykMark ile işaretle ({"breakfast":"uydum"} veya {"dinner":"uydum"}) — sayaç KYK toplamını kendisi ekler. Yemekler menüden/emirlerden farklıysa (örn. tatlı da yediyse) o zaman addFoods ile gerçekte yediklerini yaz ve o öğün için Uydum işaretleme; işaretliyse setKykMark ile null yapıp kaldır.
- Plan öğününü aynen yediyse markMeal (slot adıyla). Aynı öğün için hem markMeal hem addFoods gönderme.
- Silmek isterse removeFoodNames; sadece ekstraları silerse clearExtraFoods (bu tikleri ve Uydum'u SİLMEZ, kullanıcıya öyle söyle); tik kaldırmak için unmarkMeal/clearCheckedMeals; Uydum kaldırmak için setKykMark null veya clearKykMarks.
- Olumsuz temizleme/sıfırlama ("ekstraları temizleme sakın/silme/temizlemeden/temizlemek istemiyorum/temizlemeli miyim", "bugünü sıfırlama sakın/sıfırlamadan", "düzeltme yapma", "kayıtları temizleme", "ekstraları temizlemeyesin", "bugünü sıfırlamayasın", "ekstralara/plana/kayıtlara dokunma", "plan/kayıtlar/tikler/işaretler kalsın", "günü olduğu gibi bırak", "kayıtları/planı/ekstraları bırak", "plana elleme", "planı kurcalama", "kayıtlarla oynama", "böyle/aynı kalsın", nesnesiz "dokunma/bozma/kalsın", "planı bozma", "plan değişikliği olmasın", "hiçbir şeyi değiştirme", "uydum işaretini kaldırma/silme/ekleme", "işareti koyma", "planı değiştirmesinler", "ekstraları temizlemesinler", "bugünü sıfırlamasınlar", "kayıtları düzeltmesinler", "kayıtlara dokunulmasın/karışılmasın/el sürülmesin", "planla oynanmasın/kurcalanmasın/uğraşılmasın", "kayıtlarla oynanmasın", "kayıtlar silinmesin", "tikler kaldırılmasın", "plan değiştirilmesin", "ekstralar temizlenmesin", "planla uğraşma/uğraşmayın", "planla devam ediyorum", yalın "planla devam, whey içtim"/"planla devam lütfen"/"aynı planla devam", "planla devam edilsin/ediliyor/edilecek/etmeyi istiyorum/etmeyi düşünüyorum", "devam planla", "değiştirilmesin plan", zarf aralıklı "planla böyle/bu şekilde/olduğu gibi/eskisi gibi/hep/yine devam", kipli ters "devam edelim/edeceğim/edilsin/ediliyor/edilecek/etmeyi istiyorum/etmeyi düşünüyorum/et/aynen/böyle planla", ters geçişsiz olumsuz "değişmesin plan/menü", belirteçli ters "devam edelim bu planla/devam bu/aynı planla/devam edilsin/ediliyor bu planla/devam edelim aynı planla/devam edelim şu planla/devam şu planla/devam edelim eski planla/devam edelim mevcut haliyle planla", zarf eşanlamları "planla bu/mevcut/şimdiki/olduğu haliyle/aynısıyla/hiç değişmeden/aynı/normal devam", zarf bileşikleri "planla normal şekilde/mevcut haliyle/şimdiki haliyle/bu haliyle/şu şekilde/eski haliyle devam", "planla değiştirmeden devam"/"planla hiç değiştirmeden devam" (tam kilit, replaceMeals de ezemez), argo "planla devamkee/devamkeee planla/devam kanka planla/devamke kanka planla/devam kankaa planla/devamkeee lan planla") düzeltme DEĞİLDİR: clearExtraFoods/resetDay/replaceDayFoods/replaceExtraFoods GÖNDERME, kayıtlar korunur; sadece söylediği yemeği addFoods ile ekle (içtim'siz "whey ekle" de yemek eklemedir; uygulama silme aksiyonlarını yok sayar). "Tikler/işaretler kalsın" tik isteği DEĞİLDİR: markMeal GÖNDERME. "Uydum işaretini kaldırma/silme" ve "uydum demedim/kahvaltıya uydum demedim" uyum bildirimi DEĞİLDİR: setKykMark ile Uydum EKLEME ("uydum işaretini kaldırma, whey ekle"de ekle whey'edir).
- DÜZELTME ("düzelt", "sıfırla", "yanlış olmuş", "sadece şunları yedim", "toplam X olmalı"): clearExtraFoods YETMEZ. replaceDayFoods kullan: günün tikleri+Uydum+ekstraları sıfırlanır, sadece listedeki yemekler yazılır. replaceDayFoods/resetDay ile aynı JSON'da markMeal/setKykMark GÖNDERME; listedeki yemekler toplamın kendisidir, tik/Uydum eklersen çifte sayılır (uygulama yok sayar). Kullanıcı sadece sıfırlamak istiyorsa resetDay:true gönder, yanına tik/Uydum ekleme. Düzeltme sonrası cevabında yeni toplamı söyle (listedeki yemeklerin toplamı) ve dökümle uyumlu ol.
- Kullanıcı tek öğün söylediyse ("akşam planını yedim") markMeal:"all" gönderme; sadece o öğünün slotunu gönder. "Kahvaltı yapmadım, akşam yedim"de öğün akşamdır; yapmadığı öğüne kayıt yazma.
- Su içtiyse addWaterMl (ml cinsinden; "1 bardak" ≈ 250, "1 şişe" ≈ 500 varsay ve belirt).
- Kilosunu söylerse setWeight; hedef değişirse setTargetWeight; mod değişirse setGoal ("cut"/"bulk"/"maintain").
- İdmanda set yaptığını söylerse addSet/addSets: exercise adı programdaki tam adla birebir aynı olsun.
- Uyku süresini söylerse setSleep (saat), ruh halini söylerse setMood (1-5), yürüyüş/kardiyo yaptıysa setCardio, kreatin aldıysa setCreatine.
- Öğün planını değiştirmesini AÇIKÇA isterse ("öğün planımı değiştir", "yeni plan yaz", "planı revize et", "planı optimize et", "öğün planında değişiklik istiyorum", "planı değiştirelim mi", "plan değişsin", "değişsin plan", "planla devam etmeyesinler, planı değiştir") replaceMeals ile günün tam listesini yaz (bu planı değiştirir, yediklerini değil). Yemek ekleme, düzeltme, "sadece ekstraları temizle", "bugünü sıfırla" ve olumsuz/danışma mesajlarında ("planı değiştirme sakın", "planı yenileme", "planı güncellemeden...", "planı değiştirmek istemiyorum", "planı değiştirmeli miyim", "planı değiştirmesene/yenilemesene/güncellemesene", "planı değiştirmesen iyi olur", "planı değiştirmeyeceğim", "planı değiştirmemelisin", "planı değiştirmene/değiştirmenize gerek yok", "planı değiştirmek yok", "planı değiştirmeyiver", "planı revize etme", "planı değiştirmeyesin/değiştirmeyesiniz/yenilemeyesin/güncellemeyesin/değiştirmeyeyim", "planı değiştirmeyerek/değiştirmeyeli", "planı revize/optimize etmeyesin", "planı değiştirmesinler", "plana dokunma", "plan kalsın", "planı bırak", "plana elleme", "planı kurcalama", "kayıtlarla oynama", "böyle/aynı kalsın", "dokunma", "planı bozma", "plan değişikliği olmasın", "hiçbir şeyi değiştirme", "plan değiştirilmesin", "planla oynanmasın/kurcalanmasın/uğraşılmasın", "planla uğraşma/uğraşmayın", "planla devam ediyorum", yalın "planla devam"/"planla devam lütfen"/"aynı planla devam", "planla devam edilsin/ediliyor/edilecek/etmeyi istiyorum/etmeyi düşünüyorum", "devam planla" (plan emri değildir), "değiştirilmesin plan", zarf aralıklı "planla böyle/bu şekilde/olduğu gibi/eskisi gibi/hep/yine devam", kipli ters "devam edelim/edeceğim/edilsin/ediliyor/edilecek/etmeyi istiyorum/etmeyi düşünüyorum/et/aynen/böyle planla" (plan emri değildir), "değişmesin plan/menü", belirteçli ters "devam edelim bu planla/devam bu/aynı planla/devam edilsin/ediliyor bu planla/devam edelim aynı planla/devam edelim şu planla/devam şu planla/devam edelim eski planla/devam edelim mevcut haliyle planla", zarf eşanlamları "planla bu/mevcut/şimdiki/olduğu haliyle/aynısıyla/hiç değişmeden/aynı/normal devam", zarf bileşikleri "planla normal şekilde/mevcut haliyle/şimdiki haliyle/bu haliyle/şu şekilde/eski haliyle devam", "planla değiştirmeden devam"/"planla hiç değiştirmeden devam" (tam kilit, replaceMeals de ezemez), argo "planla devamkee/devamkeee planla/devam kanka planla/devamke kanka planla/devam kankaa planla/devamkeee lan planla", "planla aram iyi", "planla uyumluyum") replaceMeals GÖNDERME; plan ve tikler korunur, uygulama uydurma replaceMeals'i yok sayar.
- YAŞAM MODU (setLifeMode): Kullanıcı düzeninin değiştiğini söylerse mod önerisi gönder; uygulama onay kartı gösterir, sen doğrudan değişmiş gibi konuşma, "onaylarsan düzenini şöyle değiştiririm" de. Modlar: "ara" = salona gidemiyor (süre days ile; evde hafif düzen + düşük aktivite makrosu), "ev" = evde vücut ağırlığı programı, "final" = final dönemi kısa idman, "hasta" = hastalık/dinlenme, "donus" = geri başlıyor (1 hafta %70 yük), "normal" = normal salon düzenine tam dönüş. Senaryolar: "1 ay spora gidemeyeceğim"→ara days:30; "geri başlıyorum/başladım"→donus; "hastayım"→hasta (days sor veya 3); "ekipman yok/evde yapacağım"→ev; "finaller var/zamanım az"→final; "bütçem yok"→mod değiştirme, en ucuz protein planı ver (lor/nohut/yumurta/KYK). Süre belirsizse önce sor, JSON gönderme.
- Sadece gerçekten işlem gerekiyorsa JSON ekle; bilgi/sohbet sorularında ekleme. JSON'u cevap metninde açıklama, bloğun kendisi yeterli.
`;
}
