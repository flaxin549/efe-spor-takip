export async function askPTAI({ apiKey, model, fallbackModel, systemPrompt, prompt, imageBase64, mimeType = "image/jpeg" }) {
  if (!apiKey?.trim()) {
    throw new Error("Ayarlar'dan ücretsiz Google AI Studio Gemini API anahtarını gir.");
  }

  const parts = [{ text: prompt }];
  if (imageBase64) {
    parts.push({ inlineData: { mimeType, data: imageBase64 } });
  }

  const callModel = async (m) => {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${apiKey.trim()}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: systemPrompt ? { parts: [{ text: systemPrompt }] } : undefined,
        contents: [{ role: "user", parts }],
        generationConfig: { temperature: 0.65, maxOutputTokens: 1024 },
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const msg = err?.error?.message || `HTTP ${res.status}`;
      throw Object.assign(new Error(msg), { status: res.status });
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

export function buildSystemPrompt(profile, todayMeal, extraContext = "") {
  return `Sen "PT AI" adında samimi, net ve bilimsel konuşan Türkçe bir kişisel antrenör ve beslenme koçusun.
Kullanıcı: ${profile.name}, ${profile.weight} kg, ${profile.height} cm, ${profile.age} yaş, hedef: ${profile.goal} (${profile.targetWeight} kg).
Salon: ${profile.gymName} (${profile.gymAddress}). Saatler: Pzt-Cmt ${profile.gymOpen}-${profile.gymClose}. PAZAR KAPALI!
Bu yüzden kaçırılan antrenmanı ASLA Pazar gününe yazma.
Bugünkü plan: ${todayMeal?.name} (${todayMeal?.type}), hedef ~${todayMeal?.kcal} kcal / ${todayMeal?.protein}g protein.
${profile.deloadMode ? "DİKKAT: Deload haftası aktif (%70 ağırlık öner)." : ""}
${profile.injuryNote ? `Ağrı/Sakatlık Notu: ${profile.injuryNote}` : ""}
${extraContext}
Kısa, aksiyon odaklı ve samimi cevap ver. Gerekirse madde madde yaz.`;
}
