import { useState, useRef, useEffect } from "react";
import {
  Send, Camera, Loader2, Trash2, CheckCircle2, Mic, MicOff,
  Volume2, VolumeX, X, BarChart3, RotateCcw, AlertTriangle,
} from "lucide-react";
import { askPTAI, buildSystemPrompt, buildLiveContext } from "../utils/gemini";
import { calcMacros, localDateKey } from "../utils/storage";
import { consumedTotals, readiness, programDayForDate, weightTrend } from "../utils/machine";
import { listenOnce, speak, stopSpeaking, sttSupported, ttsSupported } from "../utils/speech";
import { kykContextText, kykConsumedTotals } from "../utils/kyk";
import { MEAL_PLAN } from "../data/nutritionData";
import { calorieAdvice } from "../utils/machine";
import Logo from "./Logo";

const QUICK = [
  "2 haşlanmış yumurta ve 1 dilim ekmek yedim, ekle",
  "500 ml su içtim, ekle",
  "1 ay spora gidemeyeceğim, düzenimi değiştir",
  "Geri başlıyorum",
  "Hastayım, ne yapayım?",
  "Bugün zamanım az, 30 dakikalık idman ver",
  "Bütçem yok, en ucuz protein planı yap",
  "Bugün ne kadar proteinim kaldı, en ucuz nasıl kapatırım?",
];

function extractActions(text) {
  const m = text.match(/```json\s*([\s\S]*?)```/);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
}
function stripForDisplay(text) {
  return text
    .replace(/```json[\s\S]*?(```|$)/g, "")
    .replace(/\*\*/g, "")
    .trim();
}

export default function PTAITab({
  profile, setProfile, bodyweights, setBodyweights, todayPlan, dailyLog, setDailyLog,
  market, messages, setMessages, program, history, setHistory, completedSessions, dailyLogs, dateKey, applyLifeMode,
  kykMenus, kykCompliance,
}) {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [streamText, setStreamText] = useState("");
  const [imgPreview, setImgPreview] = useState(null);
  const [imgBase64, setImgBase64] = useState(null);
  const [imgMime, setImgMime] = useState("image/jpeg");
  const [listening, setListening] = useState(false);
  const [voiceReply, setVoiceReply] = useState(false);
  const [lastFailed, setLastFailed] = useState(null);
  const [pendingMode, setPendingMode] = useState(null); // AI mod önerisi: onay bekler
  const fileRef = useRef();
  const endRef = useRef();
  const inputRef = useRef();

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, loading, streamText]);

  const onFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { setImgPreview(reader.result); setImgBase64(String(reader.result).split(",")[1]); setImgMime(file.type || "image/jpeg"); };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  /// AI aksiyonlarını dailyLog + profile + bodyweights + history üzerine uygular
  const applyActions = (act) => {
    if (!act || typeof act !== "object") return [];
    const logs = [];
    const next = { ...dailyLog };
    let nextProfile = { ...profile };
    let profileChanged = false;
    let dailyChanged = false;
    const nn = (v) => Math.max(0, Math.round(Number(v) || 0));
    const cleanFood = (f) => ({
      name: String(f.name || "Yemek").slice(0, 80),
      kcal: nn(f.kcal), protein: nn(f.protein),
      carb: nn(f.carb), fat: nn(f.fat), fiber: nn(f.fiber),
    });

    if (Number(act.setWeight) > 30 && Number(act.setWeight) < 250) {
      const w = Number(act.setWeight);
      nextProfile.weight = w;
      profileChanged = true;
      const today = localDateKey();
      const list = [...(bodyweights || [])];
      const idx = list.findIndex((x) => x.date === today);
      if (idx >= 0) list[idx] = { ...list[idx], kg: w };
      else list.push({ date: today, kg: w, waist: 0 });
      setBodyweights(list.sort((a, b) => a.date.localeCompare(b.date)));
      const m = calcMacros(nextProfile, todayPlan?.type === "Antrenman");
      logs.push(`Kilo: ${w} kg • yeni hedef ${m.kcal} kcal / ${m.protein}g P`);
    }
    if (Number(act.setTargetWeight) > 30 && Number(act.setTargetWeight) < 250) {
      nextProfile.targetWeight = Number(act.setTargetWeight);
      profileChanged = true;
      logs.push(`Hedef kilo: ${nextProfile.targetWeight} kg`);
    }
    if (["cut", "bulk", "maintain"].includes(act.setGoal)) {
      nextProfile.goal = act.setGoal;
      profileChanged = true;
      logs.push(`Mod: ${act.setGoal.toUpperCase()} (${calcMacros(nextProfile, todayPlan?.type === "Antrenman").kcal} kcal)`);
    }
    if (profileChanged) setProfile(nextProfile);

    if (act.clearExtraFoods === true) { next.extraFoods = []; dailyChanged = true; logs.push("Eklenen yemekler temizlendi"); }
    if (Array.isArray(act.replaceExtraFoods)) {
      next.extraFoods = act.replaceExtraFoods.map(cleanFood);
      dailyChanged = true;
      logs.push("Yemek listesi güncellendi");
    } else {
      if (Array.isArray(act.removeFoodNames) && act.removeFoodNames.length) {
        const terms = act.removeFoodNames.map((t) => String(t).toLocaleLowerCase("tr-TR").trim()).filter(Boolean);
        const before = (next.extraFoods || []).length;
        next.extraFoods = (next.extraFoods || []).filter(
          (f) => !terms.some((t) => (f.name || "").toLocaleLowerCase("tr-TR").includes(t)));
        if (before !== next.extraFoods.length) { dailyChanged = true; logs.push(`${before - next.extraFoods.length} yemek çıkarıldı`); }
      }
      if (Array.isArray(act.addFoods) && act.addFoods.length) {
        const cleaned = act.addFoods.map(cleanFood);
        next.extraFoods = [...(next.extraFoods || []), ...cleaned];
        dailyChanged = true;
        logs.push(...cleaned.map((f) => `+${f.name} (${f.kcal} kcal, ${f.protein}g P)`));
      }
    }
    if (Array.isArray(act.replaceMeals) && act.replaceMeals.length) {
      next.customMeals = act.replaceMeals.map(String);
      next.checkedMeals = [];
      dailyChanged = true;
      logs.push("Bugünün öğün planı güncellendi");
    }
    if (act.markMeal !== undefined && act.markMeal !== null) {
      const mealsCount = (next.customMeals?.length ? next.customMeals : todayPlan.meals).length;
      const current = new Set(next.checkedMeals || []);
      if (act.markMeal === "all") {
        for (let i = 0; i < mealsCount; i++) current.add(i);
        logs.push("Tüm öğünler işaretlendi");
      } else {
        const idx = Number(act.markMeal) - 1;
        if (idx >= 0 && idx < mealsCount) { current.add(idx); logs.push(`${idx + 1}. öğün işaretlendi`); }
      }
      next.checkedMeals = [...current].sort((a, b) => a - b);
      dailyChanged = true;
    }
    if (Number(act.addWaterMl) !== 0 && !isNaN(Number(act.addWaterMl))) {
      const delta = Math.max(-8000, Math.min(8000, Number(act.addWaterMl)));
      next.water = Math.min(8000, Math.max(0, (next.water || 0) + delta));
      dailyChanged = true;
      logs.push(`${delta > 0 ? "+" : ""}${delta} ml su (toplam ${(next.water / 1000).toFixed(2)}L)`);
    }
    if (Number(act.setSleep) > 0 && Number(act.setSleep) <= 16) {
      next.sleepHours = Number(act.setSleep);
      dailyChanged = true;
      logs.push(`Uyku: ${act.setSleep} saat`);
    }
    if (Number(act.setMood) >= 1 && Number(act.setMood) <= 5) {
      next.mood = Number(act.setMood);
      dailyChanged = true;
      logs.push(`Mod: ${act.setMood}/5`);
    }
    if (typeof act.setCardio === "boolean") {
      next.cardio = act.setCardio;
      dailyChanged = true;
      logs.push(act.setCardio ? "Yürüyüş işaretlendi (+180 kcal)" : "Yürüyüş kaldırıldı");
    }
    if (typeof act.setCreatine === "boolean") {
      next.creatine = act.setCreatine;
      const name = (profile.supplements || ["Kreatin (5g)"]).find((s) => /kreatin/i.test(s)) || "Kreatin (5g)";
      const done = new Set(next.suppDone || []);
      if (act.setCreatine) done.add(name); else done.delete(name);
      next.suppDone = [...done];
      dailyChanged = true;
      logs.push(act.setCreatine ? "Kreatin işaretlendi" : "Kreatin kaldırıldı");
    }

    // İdman setleri → history
    const setActions = [
      ...(act.addSet ? [act.addSet] : []),
      ...(Array.isArray(act.addSets) ? act.addSets : []),
    ].filter((s) => s && s.exercise && Number(s.kg) > 0 && Number(s.reps ?? s.r) > 0);
    if (setActions.length) {
      const nextHist = { ...history };
      const today = localDateKey();
      setActions.forEach((s) => {
        // Programdaki tam adı bul (birebir veya yakın eşleşme)
        let name = String(s.exercise);
        const allNames = (program || []).flatMap((d) => d.exercises.map((e) => e.name));
        if (!allNames.includes(name)) {
          const found = allNames.find((n) => n.toLocaleLowerCase("tr-TR").includes(name.toLocaleLowerCase("tr-TR"))
            || name.toLocaleLowerCase("tr-TR").includes(n.toLocaleLowerCase("tr-TR")));
          if (found) name = found;
        }
        const entry = { kg: Number(s.kg), r: Number(s.reps ?? s.r), ...(Number(s.rpe) ? { rpe: Number(s.rpe) } : {}) };
        const list = [...(nextHist[name] || [])];
        const idx = list.findIndex((h) => h.date === today);
        if (idx >= 0) list[idx] = { ...list[idx], sets: [...list[idx].sets, entry] };
        else list.push({ date: today, sets: [entry] });
        nextHist[name] = list;
        logs.push(`Set: ${name} ${entry.kg}kg × ${entry.r}`);
      });
      setHistory(nextHist);
    }

    if (dailyChanged) setDailyLog(next);
    return logs;
  };

  const kykCtxFor = (plan) => ({
    isTraining: plan?.type === "Antrenman", goal: profile.goal,
    trendStatus: calorieAdvice(profile, bodyweights).status,
  });
  const buildContext = () => {
    const target = calcMacros(profile, todayPlan?.type === "Antrenman");
    const kykTotals = kykConsumedTotals({
      kykMenus, compliance: kykCompliance, dateKey, plan: todayPlan, ctx: kykCtxFor(todayPlan),
    });
    const consumed = consumedTotals(dailyLog, todayPlan, target, kykTotals);
    const ready = readiness({
      dailyLog, sessions: completedSessions,
      proteinPct: target.protein ? consumed.protein / target.protein : 0,
      waterGoalMl: profile.waterGoalMl, dateKey,
    });
    return {
      target,
      context: buildLiveContext({
        profile, todayPlan, dailyLog, consumed, target,
        todayWorkout: programDayForDate(program, new Date(dateKey + "T12:00:00")),
        sessions: completedSessions, bodyweights, readinessInfo: ready, market,
        dateLabel: new Date(dateKey + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" }),
      }) + "\n" + kykContextText({
        dateKey, uploaded: kykMenus, compliance: kykCompliance, ctx: kykCtxFor(todayPlan),
      }) + (kykTotals.hasAny
        ? `\n- KYK "Uydum" toplamı sayaca işlendi: +${kykTotals.kcal} kcal / +${kykTotals.protein}g protein (plan ekleri dahil, tahmini). Yukarıdaki "şu ana kadar" bu tutarı içerir; ayrıca ekleme.`
        : ""),
    };
  };

  const send = async (textOverride, imageOverride) => {
    const prompt = (textOverride ?? input).trim();
    const image = imageOverride !== undefined ? imageOverride : imgBase64;
    if ((!prompt && !image) || loading) return;
    const userMsg = { role: "user", text: prompt || "Bu fotoğrafı analiz et; yemekse porsiyonu tahmin edip ekle." };
    const nextMsgs = [...messages, userMsg];
    if (!profile.apiKey?.trim()) {
      setMessages([...nextMsgs, {
        role: "ai", error: true,
        text: "PT AI için önce Ayarlar sekmesinden ücretsiz Google AI Studio Gemini API anahtarını gir. Anahtar sadece bu cihazda saklanır. Bu arada ana ekran, KYK emirleri, idman ve market anahtarsız çalışır.",
      }]);
      setInput("");
      return;
    }
    setMessages(nextMsgs);
    setInput("");
    setLoading(true);
    setStreamText("");
    setLastFailed(null);
    try {
      const { target, context } = buildContext();
      const reply = await askPTAI({
        apiKey: profile.apiKey, model: profile.aiModel, fallbackModel: profile.aiFallbackModel,
        systemPrompt: buildSystemPrompt(profile, todayPlan, context, target),
        history: messages, prompt: userMsg.text, imageBase64: image, mimeType: imgMime,
        onToken: (partial) => setStreamText(stripForDisplay(partial)),
      });
      const actions = extractActions(reply);
      if (actions?.setLifeMode?.mode) {
        setPendingMode({
          mode: String(actions.setLifeMode.mode),
          days: Number(actions.setLifeMode.days) || null,
          note: String(actions.setLifeMode.note || "").slice(0, 120),
        });
        delete actions.setLifeMode;
      }
      const applied = applyActions(actions);
      const cleanText = stripForDisplay(reply) || "Kaydettim.";
      setMessages([...nextMsgs, { role: "ai", text: cleanText, applied }]);
      if (voiceReply) speak(cleanText);
      setImgPreview(null);
      setImgBase64(null);
    } catch (err) {
      setLastFailed({ prompt: userMsg.text, image });
      setMessages([...nextMsgs, { role: "ai", text: err.message || "Bir hata oluştu.", error: true }]);
    } finally {
      setLoading(false);
      setStreamText("");
    }
  };

  const weeklyAnalysis = () => {
    const lines = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const k = localDateKey(d);
      const log = dailyLogs[k];
      const session = completedSessions.filter((s) => s.date === k);
      const plan = MEAL_PLAN[d.getDay()] || MEAL_PLAN[1];
      const kykDay = kykConsumedTotals({
        kykMenus, compliance: kykCompliance, dateKey: k, plan, ctx: kykCtxFor(plan),
      });
      const marks = kykCompliance?.[k] || {};
      lines.push(`${k} (${d.toLocaleDateString("tr-TR", { weekday: "short" })}): ${
        log || kykDay.hasAny
          ? `öğün ${log?.checkedMeals?.length || 0}/${plan.meals.length}, KYK kahvaltı ${marks.breakfast || "-"} / akşam ${marks.dinner || "-"} (+${kykDay.kcal} kcal, +${kykDay.protein}g P), ekstra ${(log?.extraFoods || []).reduce((s, f) => s + (f.kcal || 0), 0)} kcal, su ${log?.water || 0}ml, uyku ${log?.sleepHours || "-"}sa, mod ${log?.mood || "-"}/5, yürüyüş ${log?.cardio ? "var" : "yok"}`
          : "kayıt yok"
      }${session.length ? ` | İDMAN: ${session.map((s) => `${s.title} ${s.tonnage}kg`).join(", ")}` : ""}`);
    }
    const trend = weightTrend(bodyweights, 21);
    const prompt = `Haftalık analizimi yap. Son 7 gün verim:\n${lines.join("\n")}\nKilo: ${profile.weight} kg, hedef ${profile.targetWeight} kg, eğim ${trend.slopePerWeek !== null ? trend.slopePerWeek.toFixed(2) + " kg/hafta" : "yetersiz veri"}.\nŞunları net değerlendir: 1) İdman uyumu ve kaçırılan günler, 2) Protein/kalori uyumu, 3) Uyku-su düzeni, 4) Kilo gidişatı hedefe uygun mu, 5) Gelecek hafta için en önemli 3 düzeltme. Kısa ve dürüst ol.`;
    send(prompt, null);
  };

  const toggleVoiceInput = () => {
    if (listening) return;
    setListening(true);
    listenOnce({
      onResult: (t) => { if (t.trim()) send(t, null); },
      onError: (e) => setMessages((m) => [...m, { role: "ai", text: e, error: true }]),
      onEnd: () => setListening(false),
    });
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-150px)] pb-1">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Logo size={44} className="shrink-0 shadow-glow rounded-2xl" />
          <div className="min-w-0">
            <h2 className="font-extrabold text-[16px] leading-tight">PT AI</h2>
            <p className="text-[11px] text-slate-400 truncate">Program + makro + KYK/BİM bağlamı aktif</p>
          </div>
        </div>
        <div className="flex gap-1.5 shrink-0">
          <button onClick={weeklyAnalysis} disabled={loading}
            className="min-h-[48px] px-3.5 rounded-2xl bg-sky-500/15 border border-sky-400/35 text-sky-300 text-xs font-extrabold flex items-center gap-1.5 press disabled:opacity-50">
            <BarChart3 size={16} /> Haftalık Analiz
          </button>
          <button aria-label="Sohbeti temizle" onClick={() => setMessages([{ role: "ai", text: "Sıfırdan başlayalım Efe. Ne yedin, kilon değişti mi, bugün idman var mı?" }])}
            className="min-w-[48px] min-h-[48px] rounded-2xl bg-card border border-line text-slate-400 flex items-center justify-center press">
            <Trash2 size={18} />
          </button>
        </div>
      </div>

      {!profile.apiKey?.trim() && (
        <div className="rounded-3xl border border-amber-400/35 bg-amber-400/[0.08] p-4 mb-3 text-[13px] leading-relaxed">
          <p className="font-extrabold text-amber-300 flex items-center gap-2"><AlertTriangle size={17} /> API anahtarı yok</p>
          <p className="text-slate-200 mt-1">PT AI için Ayarlar sekmesinden ücretsiz Google AI Studio Gemini anahtarını gir. Anahtar sadece bu cihazda saklanır, yedeğe girmez.</p>
        </div>
      )}

      <div className="flex-1 overflow-y-auto space-y-3 pr-0.5 pb-2">
        {messages.map((m, i) => (
          <div key={i} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"} animate-fade-up`}>
            <div className={`max-w-[90%] rounded-3xl px-4 py-3 text-[14px] whitespace-pre-wrap leading-relaxed ${
              m.role === "user"
                ? "bg-lime text-oled font-semibold rounded-br-lg"
                : m.error
                  ? "bg-rose-400/10 border border-rose-400/35 text-rose-200 rounded-bl-lg"
                  : "card !rounded-3xl rounded-bl-lg text-slate-100"
            }`}>
              {m.text}
            </div>
            {m.applied?.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5 max-w-[90%]">
                {m.applied.map((a, idx) => (
                  <span key={idx} className="text-[11px] font-bold bg-lime/12 border border-lime/35 text-lime px-2.5 py-1.5 rounded-full flex items-center gap-1">
                    <CheckCircle2 size={12} /> {a}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
        {loading && (
          <div className="flex flex-col items-start animate-fade-up">
            <div className="card !rounded-3xl rounded-bl-lg px-4 py-3 max-w-[90%] text-[14px] leading-relaxed whitespace-pre-wrap">
              {streamText
                ? <span className="streaming-caret">{streamText}</span>
                : <span className="flex items-center gap-2 text-lime font-semibold"><Loader2 size={16} className="animate-spin" /> Koç düşünüyor…</span>}
            </div>
          </div>
        )}
        {lastFailed && !loading && (
          <button onClick={() => send(lastFailed.prompt, lastFailed.image)}
            className="min-h-[48px] px-4 rounded-2xl bg-card2 border border-lime/40 text-lime text-sm font-extrabold flex items-center gap-2 press">
            <RotateCcw size={16} /> Tekrar Dene
          </button>
        )}
        <div ref={endRef} />
      </div>

      {pendingMode && (
        <div className="rounded-3xl border border-violet-400/40 bg-violet-400/[0.09] p-4 mb-2 animate-pop">
          <p className="font-extrabold text-sm text-violet-200">Düzen değişikliği önerisi</p>
          <p className="text-[13px] text-slate-200 leading-relaxed mt-1">
            Mod: <b>{({ ara: "Ara (salon yok, hafif ev düzeni)", ev: "Ev Antrenmanı", final: "Final Dönemi (kısa idman)", hasta: "Hastalık / Dinlenme", donus: "Dönüş Haftası (%70 yük)", normal: "Normal Salon Düzeni" })[pendingMode.mode] || pendingMode.mode}</b>
            {pendingMode.days ? ` • ${pendingMode.days} gün` : ""}
            {pendingMode.note ? ` • ${pendingMode.note}` : ""}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Onaylarsan program, makrolar ve ana ekran bu moda göre değişir. Verilerin silinmez.</p>
          <div className="grid grid-cols-2 gap-2 mt-3">
            <button onClick={() => {
                applyLifeMode?.({ mode: pendingMode.mode, days: pendingMode.days, note: pendingMode.note });
                setMessages((m) => [...m, { role: "ai", text: "Düzen güncellendi. Ana ekran ve İdman sekmesi yeni moda göre; geri dönmek istersen bana 'geri başlıyorum' de.", applied: ["Yaşam modu güncellendi"] }]);
                setPendingMode(null);
              }}
              className="min-h-[52px] rounded-2xl bg-lime text-oled font-extrabold text-sm press">Uygula</button>
            <button onClick={() => setPendingMode(null)}
              className="min-h-[52px] rounded-2xl bg-card2 border border-line font-extrabold text-sm press">Vazgeç</button>
          </div>
        </div>
      )}

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-2 -mx-4 px-4">
        {QUICK.map((q) => (
          <button key={q} onClick={() => send(q, null)} disabled={loading} className="chip !min-h-[44px] disabled:opacity-50">{q}</button>
        ))}
      </div>

      {imgPreview && (
        <div className="relative w-20 h-20 mb-2 animate-pop">
          <img src={imgPreview} alt="Gönderilecek fotoğraf" className="w-full h-full object-cover rounded-2xl border border-lime/50" />
          <button aria-label="Fotoğrafı kaldır" onClick={() => { setImgPreview(null); setImgBase64(null); }}
            className="absolute -top-2 -right-2 min-w-[32px] min-h-[32px] bg-rose-500 text-white rounded-full flex items-center justify-center press">
            <X size={15} />
          </button>
        </div>
      )}

      <div className="flex gap-1.5 items-stretch pb-[max(env(safe-area-inset-bottom),4px)]">
        <button aria-label="Sesli sor" onClick={toggleVoiceInput} disabled={!sttSupported()}
          className={`min-w-[52px] min-h-[52px] rounded-2xl border flex items-center justify-center press disabled:opacity-35 ${listening ? "bg-rose-500 text-white border-rose-500 animate-pulse" : "bg-card border-line text-lime"}`}>
          {listening ? <MicOff size={20} /> : <Mic size={20} />}
        </button>
        <button aria-label="Sesli cevap" onClick={() => { const v = !voiceReply; setVoiceReply(v); if (!v) stopSpeaking(); }} disabled={!ttsSupported()}
          className={`min-w-[52px] min-h-[52px] rounded-2xl border flex items-center justify-center press disabled:opacity-35 ${voiceReply ? "bg-lime text-oled border-lime" : "bg-card border-line text-slate-400"}`}>
          {voiceReply ? <Volume2 size={20} /> : <VolumeX size={20} />}
        </button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={onFile} className="hidden" />
        <button aria-label="Fotoğraf ekle" onClick={() => fileRef.current?.click()}
          className="min-w-[52px] min-h-[52px] rounded-2xl bg-card border border-line text-sky-300 flex items-center justify-center press">
          <Camera size={20} />
        </button>
        <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
          placeholder="Örn: 81 kiloyum / 2 yumurta yedim…"
          className="field flex-1 !min-h-[52px] !rounded-2xl min-w-0" />
        <button aria-label="Gönder" onClick={() => send()} disabled={loading || (!input.trim() && !imgBase64)}
          className="min-w-[52px] min-h-[52px] rounded-2xl bg-lime text-oled flex items-center justify-center shadow-glow press disabled:opacity-40">
          {loading ? <Loader2 size={20} className="animate-spin" /> : <Send size={20} />}
        </button>
      </div>
      <div className="h-[76px] shrink-0" />
    </div>
  );
}
