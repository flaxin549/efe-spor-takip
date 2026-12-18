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
/// Kilo/hedef değiştiğinde setWeight/setTargetWeight/setGoal ile profili ve tüm makroları otomatik günceller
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
- Besin değerlerini kafadan uydurma; TürKomp, OpenFoodFacts, USDA ve FatSecret Türkiye standart porsiyon değerlerine göre hesapla.
- Kullanıcı yeni kilosunu söylerse "setWeight" gönder; uygulama kalori/protein/karb/yağ/lif hedeflerini ve kilo grafiğini OTOMATİK yeniden hesaplayacak!

ÖNEMLİ — UYGULAMADA OTOMATİK İŞLEM YAPMA:
Normal kısa cevabının EN SONUNA SADECE gerekli alanları içeren tek bir JSON bloğu ekle:
\`\`\`json
{
  "setWeight": 81.5,
  "setTargetWeight": 78,
  "setGoal": "cut",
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
- Kilo verdiğini/aldığını söylerse "setWeight" (sayı olarak, örn: 81.5) kullan.
- Hedef kilosunu değiştirirse "setTargetWeight", mod değiştirirse "setGoal" ("cut", "bulk" veya "maintain") kullan.
- Yeni yemek yediyse "addFoods", çıkarmak isterse "removeFoodNames", sadece şunlar kalsın derse "replaceExtraFoods", hepsini sil derse "clearExtraFoods": true kullan.
Sadece gerçekten işlem gerekiyorsa JSON ekle; sohbet sorularında ekleme.`;
}
