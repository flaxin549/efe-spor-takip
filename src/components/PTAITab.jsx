import { useState, useRef } from "react";
import { Send, Camera, Sparkles, Loader2, Trash2, Check } from "lucide-react";
import { askPTAI, buildSystemPrompt } from "../utils/gemini";

const QUICK = [
  "Bugün çok yorgunum, programı hafiflet",
  "Bugünün öğün listesini yeniden düzenle",
  "Bugün +400 kcal fazla yedim, nasıl dengeleyim?",
  "BİM'de en ucuz protein hangisi?",
];

function extractMeals(text) {
  const m = text.match(/```json\s*([\s\S]*?)```/);
  if (!m) return null;
  try {
    const obj = JSON.parse(m[1]);
    return Array.isArray(obj.meals) ? obj.meals : null;
  } catch { return null; }
}

export default function PTAITab({ profile, todayPlan, dailyLog, setDailyLog, market, messages, setMessages }) {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [imgPreview, setImgPreview] = useState(null);
  const [imgBase64, setImgBase64] = useState(null);
  const fileRef = useRef();

  const onFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { setImgPreview(reader.result); setImgBase64(reader.result.split(",")[1]); };
    reader.readAsDataURL(file);
  };

  const send = async (textOverride) => {
    const prompt = (textOverride ?? input).trim();
    if (!prompt && !imgBase64) return;
    const userMsg = { role: "user", text: prompt || "Bu fotoğrafı analiz et." };
    const nextMsgs = [...messages, userMsg];
    setMessages(nextMsgs);
    setInput("");
    setLoading(true);
    try {
      const extra = `Bugünkü uyku/ruh hali: ${dailyLog.mood || "-"}/5. Mevcut BİM fiyatları: ${market.map((m) => `${m.name}: ${m.price}TL`).join(", ")}.
Eğer kullanıcı bugünün öğün listesini değiştirmeni veya yeniden planlamanı isterse, cevabının EN SONUNA şu formatta JSON bloğu ekle:
\`\`\`json
{"meals": ["1. öğün özeti", "2. öğün özeti", "3. öğün özeti", "4. öğün özeti"]}
\`\`\``;
      const reply = await askPTAI({
        apiKey: profile.apiKey, model: profile.aiModel, fallbackModel: profile.aiFallbackModel,
        systemPrompt: buildSystemPrompt(profile, todayPlan, extra), prompt: userMsg.text, imageBase64: imgBase64,
      });
      setMessages([...nextMsgs, { role: "ai", text: reply, meals: extractMeals(reply) }]);
      setImgPreview(null); setImgBase64(null);
    } catch (err) {
      setMessages([...nextMsgs, { role: "ai", text: `⚠️ ${err.message}` }]);
    } finally { setLoading(false); }
  };

  const applyMeals = (meals) => {
    setDailyLog({ ...dailyLog, customMeals: meals, checkedMeals: [] });
    setMessages([...messages, { role: "ai", text: "✓ Bugünün öğün listesi Ana Sayfa'da güncellendi!" }]);
  };

  return (
    <div className="flex flex-col h-[calc(100vh-145px)]">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-2xl bg-lime/20 border border-lime/40 flex items-center justify-center text-lime"><Sparkles className="w-5 h-5" /></div>
          <div><h2 className="font-bold text-base">PT AI</h2><p className="text-[11px] text-slate-400">{profile.aiModel} • Listeni günceller</p></div>
        </div>
        <button onClick={() => setMessages([{ role: "ai", text: "Selam Efe! Bugün enerji nasıl? Öğünlerini değiştirmemi istersen yaz, direkt listene uygulayayım." }])} className="p-2 rounded-xl bg-card2 text-slate-400"><Trash2 className="w-4 h-4" /></button>
      </div>

      <div className="flex-1 overflow-y-auto space-y-3 pr-1 pb-2">
        {messages.map((m, i) => (
          <div key={i} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
            <div className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${m.role === "user" ? "bg-lime text-oled font-medium" : "glass text-slate-100"}`}>
              {m.text.replace(/```json[\s\S]*?```/g, "").trim()}
            </div>
            {m.meals && (
              <button onClick={() => applyMeals(m.meals)} className="mt-1.5 text-xs font-bold bg-lime text-oled px-3 py-1.5 rounded-xl flex items-center gap-1">
                <Check className="w-3.5 h-3.5" /> Bugünün Öğün Listesine Uygula
              </button>
            )}
          </div>
        ))}
        {loading && <div className="flex items-center gap-2 text-xs text-lime px-2"><Loader2 className="w-4 h-4 animate-spin" /> PT AI düşünüyor...</div>}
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
        <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={onFile} className="hidden" />
        <button onClick={() => fileRef.current?.click()} className="p-3 rounded-2xl bg-card2 border border-white/10 text-sky-400"><Camera className="w-5 h-5" /></button>
        <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} placeholder="PT AI'ye yaz..." className="flex-1 bg-card border border-white/10 rounded-2xl px-4 text-sm outline-none focus:border-lime/50" />
        <button onClick={() => send()} disabled={loading} className="p-3 rounded-2xl bg-lime text-oled font-bold disabled:opacity-50"><Send className="w-5 h-5" /></button>
      </div>
    </div>
  );
}
