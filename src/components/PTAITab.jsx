import { useState, useRef, useEffect } from "react";
import { Send, Camera, Sparkles, Loader2, Trash2, CheckCircle2, Mic, MicOff, Volume2, VolumeX } from "lucide-react";
import { askPTAI, buildSystemPrompt } from "../utils/gemini";
import { calcMacros, localDateKey } from "../utils/storage";
import { listenOnce, speak, stopSpeaking, sttSupported, ttsSupported } from "../utils/speech";

const QUICK = [
  "2 haşlanmış yumurta ve 1 dilim ekmek yedim, ekle",
  "500 ml su içtim, ekle",
  "Bugün yorgunum, öğün ve idmanı hafiflet",
  "Kilo verdim, güncel kilomu ve hedeflerimi güncelle",
];

function extractActions(text) {
  const m = text.match(/```json\s*([\s\S]*?)```/);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
}

/// PT AI Sekmesi: Yemek/su/kardiyo yanında setWeight, setTargetWeight ve setGoal ile tüm hedefleri otomatik günceller
export default function PTAITab({ profile, setProfile, bodyweights, setBodyweights, todayPlan, dailyLog, setDailyLog, market, messages, setMessages }) {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [aiStep, setAiStep] = useState("Düşünüyor...");
  useEffect(() => {
    if (!loading) return;
    const steps = ["Düşünüyor...", "TürKomp & makro analiz ediliyor...", "Kalori & hedefler güncelleniyor..."];
    let i = 0; setAiStep(steps[0]);
    const iv = setInterval(() => { i = (i + 1) % steps.length; setAiStep(steps[i]); }, 1400);
    return () => clearInterval(iv);
  }, [loading]);
  const [imgPreview, setImgPreview] = useState(null);
  const [listening, setListening] = useState(false);
  const [voiceReply, setVoiceReply] = useState(false);
  const [imgBase64, setImgBase64] = useState(null);
  const fileRef = useRef();
  const endRef = useRef();

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, loading]);

  const onFile = (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { setImgPreview(reader.result); setImgBase64(reader.result.split(",")[1]); };
    reader.readAsDataURL(file);
  };

  /// AI aksiyonlarını hem dailyLog hem profile/bodyweights üzerine uygular
  const applyActions = (act) => {
    if (!act) return [];
    const logs = [];
    const next = { ...dailyLog };
    let nextProfile = { ...profile };
    let profileChanged = false;

    const cleanFood = (f) => ({
      name: f.name || "Yemek",
      kcal: Number(f.kcal) || 0,
      protein: Number(f.protein) || 0,
      carb: Number(f.carb) || 0,
      fat: Number(f.fat) || 0,
      fiber: Number(f.fiber) || 0,
    });

    /// Kilo, hedef kilo ve mod güncelleme -> calcMacros otomatik yeniden hesaplar
    if (Number(act.setWeight) > 30 && Number(act.setWeight) < 250) {
      const w = Number(act.setWeight);
      nextProfile.weight = w;
      profileChanged = true;
      const today = localDateKey();
      if (setBodyweights) {
        const list = [...(bodyweights || [])];
        const idx = list.findIndex((x) => x.date === today);
        if (idx >= 0) list[idx] = { ...list[idx], kg: w };
        else list.push({ date: today, kg: w, waist: 0 });
        setBodyweights(list);
      }
      const newMacros = calcMacros(nextProfile, todayPlan?.type === "Antrenman");
      logs.push(`Kilo: ${w} kg • Yeni hedef: ${newMacros.kcal} kcal / ${newMacros.protein}g P`);
    }
    if (Number(act.setTargetWeight) > 30 && Number(act.setTargetWeight) < 250) {
      nextProfile.targetWeight = Number(act.setTargetWeight);
      profileChanged = true;
      logs.push(`Hedef kilo: ${nextProfile.targetWeight} kg`);
    }
    if (["cut", "bulk", "maintain"].includes(act.setGoal)) {
      nextProfile.goal = act.setGoal;
      profileChanged = true;
      const newMacros = calcMacros(nextProfile, todayPlan?.type === "Antrenman");
      logs.push(`Mod: ${act.setGoal.toUpperCase()} (${newMacros.kcal} kcal)`);
    }
    if (profileChanged && setProfile) setProfile(nextProfile);

    if (act.clearExtraFoods === true) {
      next.extraFoods = [];
      logs.push("Eklenen tüm yemekler temizlendi");
    }

    if (Array.isArray(act.replaceExtraFoods)) {
      const cleaned = act.replaceExtraFoods.map(cleanFood);
      next.extraFoods = cleaned;
      logs.push(cleaned.length ? `Yemekler güncellendi (${cleaned.map((f) => f.name).join(", ")})` : "Eklenen yemekler sıfırlandı");
    } else {
      if (Array.isArray(act.removeFoodNames) && act.removeFoodNames.length) {
        const terms = act.removeFoodNames.map((t) => String(t).toLowerCase().trim()).filter(Boolean);
        const before = (next.extraFoods || []).length;
        next.extraFoods = (next.extraFoods || []).filter((f) => !terms.some((t) => (f.name || "").toLowerCase().includes(t)));
        const removed = before - next.extraFoods.length;
        if (removed > 0) logs.push(`${removed} yemek çıkarıldı`);
      }
      if (Array.isArray(act.addFoods) && act.addFoods.length) {
        const cleaned = act.addFoods.map(cleanFood);
        next.extraFoods = [...(next.extraFoods || []), ...cleaned];
        logs.push(...cleaned.map((f) => `+${f.name} (${f.kcal} kcal, ${f.protein}g P)`));
      }
    }

    if (Array.isArray(act.replaceMeals) && act.replaceMeals.length) {
      next.customMeals = act.replaceMeals;
      next.checkedMeals = [];
      logs.push("Bugünün öğün listesi güncellendi");
    }
    if (Number(act.addWaterMl) > 0) {
      next.water = (next.water || 0) + Number(act.addWaterMl);
      logs.push(`+${act.addWaterMl} ml su eklendi`);
    }
    if (typeof act.setCardio === "boolean") {
      next.cardio = act.setCardio;
      logs.push(act.setCardio ? "Yürüyüş işaretlendi (+180 kcal)" : "Yürüyüş kaldırıldı");
    }
    if (Number(act.setMood) >= 1 && Number(act.setMood) <= 5) {
      next.mood = Number(act.setMood);
      logs.push(`Ruh hali: ${act.setMood}/5`);
    }
    if (logs.some((l) => !l.startsWith("Kilo:") && !l.startsWith("Hedef kilo:") && !l.startsWith("Mod:"))) {
      setDailyLog(next);
    }
    return logs;
  };

  const send = async (textOverride) => {
    const prompt = (textOverride ?? input).trim();
    if (!prompt && !imgBase64) return;
    const userMsg = { role: "user", text: prompt || "Bu fotoğrafı analiz et ve yemekse ekle." };
    const nextMsgs = [...messages, userMsg];
    setMessages(nextMsgs);
    setInput("");
    setLoading(true);
    try {
      const targetMacros = calcMacros(profile, todayPlan?.type === "Antrenman");
      const extraNow = (dailyLog.extraFoods || []).map((f) => `${f.name} (${f.kcal} kcal, ${f.protein}g P)`).join(", ") || "yok";
      const extra = `Bugünkü uyku/ruh hali: ${dailyLog.mood || "-"}/5. Su: ${dailyLog.water || 0}ml. Bugün eklenen yemekler: ${extraNow}. Güncel BİM fiyatları: ${market.map((m) => `${m.name}: ${m.price}TL`).join(", ")}.`;
      const reply = await askPTAI({
        apiKey: profile.apiKey, model: profile.aiModel, fallbackModel: profile.aiFallbackModel,
        systemPrompt: buildSystemPrompt(profile, todayPlan, extra, targetMacros),
        history: messages, prompt: userMsg.text, imageBase64: imgBase64,
      });
      const actions = extractActions(reply);
      const applied = applyActions(actions);
      const cleanText = reply.replace(/```json[\s\S]*?```/g, "").replace(/\*\*/g, "").trim();
      setMessages([...nextMsgs, { role: "ai", text: cleanText, applied }]);
      if (voiceReply) speak(cleanText);
      setImgPreview(null); setImgBase64(null);
    } catch (err) {
      setMessages([...nextMsgs, { role: "ai", text: `⚠️ ${err.message}` }]);
    } finally { setLoading(false); }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-140px)]">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-2xl bg-lime/20 border border-lime/40 flex items-center justify-center text-lime"><Sparkles className="w-5 h-5" /></div>
          <div><h2 className="font-bold text-base">PT AI v3 Final</h2><p className="text-[11px] text-slate-400">Hafızalı • Kilo/Makro oto • TürKomp</p></div>
        </div>
        <button onClick={() => setMessages([{ role: "ai", text: "Hafıza temizlendi Efe! Ne yedin veya kilon değişti mi?" }])} className="p-2 rounded-xl bg-card2 text-slate-400"><Trash2 className="w-4 h-4" /></button>
      </div>

      <div className="flex-1 overflow-y-auto space-y-3 pr-1 pb-2">
        {messages.map((m, i) => (
          <div key={i} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
            <div className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${m.role === "user" ? "bg-lime text-oled font-medium" : "glass text-slate-100"}`}>
              {m.text}
            </div>
            {m.applied?.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {m.applied.map((a, idx) => (
                  <span key={idx} className="text-[10px] font-bold bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 px-2 py-0.5 rounded-full flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> {a}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
        {loading && <div className="flex items-center gap-2 text-xs text-lime px-2"><Loader2 className="w-4 h-4 animate-spin" /> {aiStep}</div>}
        <div ref={endRef} />
      </div>

      <div className="flex gap-1.5 overflow-x-auto py-2">
        {QUICK.map((q) => <button key={q} onClick={() => send(q)} className="shrink-0 text-[11px] px-3 py-1.5 rounded-full bg-card2 border border-white/10 text-slate-300">{q}</button>)}
      </div>

      {imgPreview && (
        <div className="relative w-20 h-20 mb-2">
          <img src={imgPreview} className="w-full h-full object-cover rounded-xl border border-lime/40" />
          <button onClick={() => { setImgPreview(null); setImgBase64(null); }} className="absolute -top-1 -right-1 bg-rose-500 text-white rounded-full w-5 h-5 text-xs">×</button>
        </div>
      )}

      <div className="flex gap-2 pt-1 pb-2">
        <button onClick={() => {
          if (listening) return;
          setListening(true);
          listenOnce({ onResult: (t) => { if (t.trim()) send(t); }, onError: (e) => setMessages((m) => [...m, { role: "ai", text: "⚠️ " + e }]), onEnd: () => setListening(false) });
        }} disabled={!sttSupported()} title={sttSupported() ? "Sesli sor" : "Ses tanıma desteklenmiyor"} className={`p-3 rounded-2xl border border-white/10 disabled:opacity-40 ${listening ? "bg-rose-500 text-white animate-pulse" : "bg-card2 text-lime"}`}>{listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}</button>
        <button onClick={() => { const v = !voiceReply; setVoiceReply(v); if (!v) stopSpeaking(); }} disabled={!ttsSupported()} title="Sesli cevap" className={`p-3 rounded-2xl border border-white/10 disabled:opacity-40 ${voiceReply ? "bg-lime text-oled" : "bg-card2 text-slate-300"}`}>{voiceReply ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}</button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={onFile} className="hidden" />
        <button onClick={() => fileRef.current?.click()} className="p-3 rounded-2xl bg-card2 border border-white/10 text-sky-400"><Camera className="w-5 h-5" /></button>
        <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} placeholder="Örn: 80 kiloyum / 2 yumurta yedim..." className="flex-1 bg-card border border-white/10 rounded-2xl px-4 text-sm outline-none focus:border-lime/50" />
        <button onClick={() => send()} disabled={loading} className="p-3 rounded-2xl bg-lime text-oled font-bold disabled:opacity-50"><Send className="w-5 h-5" /></button>
      </div>
    </div>
  );
}
