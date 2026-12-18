/// PT AI - Gemini API iletişim katmanı
/// Model: profile.aiModel (fallback: profile.aiFallbackModel)
export async function askPTAI({ apiKey, model, fallbackModel, systemPrompt, history = [], prompt, imageBase64, mimeType = "image/jpeg" }) {
  if (!apiKey?.trim()) {
    throw new Error("Ayarlar'dan ücretsiz Google AI Studio Gemini API anahtarını gir.");
  }

  /// Son 8 mesajı hafıza olarak tutar, JSON bloklarını geçmişten temizler
  const recent = history.slice(-8).map((m) => ({
    role: m.role === "user" ? "user" : "model",
    parts: [{ text: (m.text || "").replace(/```json[\s\S]*?```/g, "").trim() || "..." }],
  }));

  const currentParts = [{ text: prompt }];
  if (imageBase64) currentParts.push({ inlineData: { mimeType, data: imageBase64 } });

  const contents = [...recent, { role: "user", parts: currentParts }];

  const callModel = async (m) => {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${apiKey.trim()}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: systemPrompt ? { parts: [{ text: systemPrompt }] } : undefined,
        contents,
        generationConfig: { temperature: 0.4, maxOutputTokens: 4096 },
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw Object.assign(new Error(err?.error?.message || `HTTP ${res.status}`), { status: res.status });
    }
    const data = await res.json();
    return data?.candidates?.[0]?.content?.parts?.[0]?.text || "Yanıt alınamadı.";
  };

  try {
    return await callModel(model || "gemini-3.8-flash");
  } catch (e) {
    if (fallbackModel && (e.status === 429 || e.status === 404 || e.status === 503)) {
      return await callModel(fallbackModel);
    }
    throw e;
  }
}

/// PT AI Sistem Promptu: Dinamik makro hedefini (targetMacros) kullanır
/// Kalori hesaplamalarında TürKomp, OpenFoodFacts, USDA ve FatSecret standartlarını baz alır
export function buildSystemPrompt(profile, todayMeal, extraContext = "", targetMacros = null) {
  const goalKcal = targetMacros?.kcal || todayMeal?.kcal || 2540;
  const goalProt = targetMacros?.protein || todayMeal?.protein || 180;
  return `Sen "PT AI" adında hızlı, net ve samimi konuşan Türkçe bir kişisel antrenör ve beslenme koçusun.
Kullanıcı: ${profile.name}, ${profile.weight} kg, ${profile.height} cm, ${profile.age} yaş, hedef: ${profile.goal} (${profile.targetWeight} kg).
Salon: ${profile.gymName} (${profile.gymAddress}). Saatler: Pzt-Cmt ${profile.gymOpen}-${profile.gymClose}. PAZAR KAPALI!
Bugünkü DİNAMİK hedef (Ana ekranla birebir aynı): ${goalKcal} kcal / ${goalProt}g protein (${todayMeal?.name} - ${todayMeal?.type}).
${profile.deloadMode ? "DİKKAT: Deload haftası aktif (%70 ağırlık öner)." : ""}
${profile.injuryNote ? `Ağrı/Sakatlık Notu: ${profile.injuryNote}` : ""}
${extraContext}

KALORİ VE BESİN DEĞERİ KURALLARI:
- Besin değerlerini kafadan uydurma; TürKomp (Türkiye Ulusal Gıda Kompozisyon Veri Tabanı), OpenFoodFacts, USDA ve FatSecret Türkiye standart porsiyon değerlerine göre hesapla.
- Kullanıcı marka veya gramaj verdiyse ona sadık kal; vermediyse standart Türkiye porsiyonu kullan ve tahmin olduğunu kısaca belirt.

ÖNEMLİ — UYGULAMADA OTOMATİK İŞLEM YAPMA:
Kullanıcı bir şey yediğini/içtiğini, yemek eklemeni, YEMEK ÇIKARMANI/SİLMENİ, listeyi sıfırlamanı, kalori/öğün değiştirmeni, su içtiğini, yürüyüş yaptığını veya kilosunu söylerse, normal kısa cevabının EN SONUNA SADECE gerekli alanları içeren tek bir JSON bloğu ekle:
\`\`\`json
{
  "addFoods": [{"name": "Yemek adı", "kcal": 300, "protein": 20, "carb": 30, "fat": 10, "fiber": 3}],
  "replaceExtraFoods": [{"name": "Kalan yemek adı", "kcal": 300, "protein": 20, "carb": 30, "fat": 10, "fiber": 3}],
  "removeFoodNames": ["silinecek yemek adının bir kısmı"],
  "clearExtraFoods": true,
  "replaceMeals": ["1. öğün", "2. öğün"],
  "addWaterMl": 500,
  "setCardio": true,
  "setMood": 4
}
\`\`\`
KURALLAR:
- Yeni yemek yediyse "addFoods" kullan.
- "şunu çıkar / sil" derse "removeFoodNames" kullan.
- "hepsini sil, sadece şunlar kalsın" derse "replaceExtraFoods" kullan.
- "bugün eklenen tüm yemekleri sıfırla" derse "clearExtraFoods": true kullan.
- Öğün planını değiştiriyorsan "replaceMeals" da ekleyebilirsin.
Sadece gerçekten işlem gerekiyorsa JSON ekle; sohbet sorularında ekleme.`;
}
