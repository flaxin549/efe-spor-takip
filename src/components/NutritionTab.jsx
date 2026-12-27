import { useState, useRef, useEffect, useMemo } from "react";
import {
  CheckCircle2, Plus, ShoppingCart, BookOpen, Utensils, Trash2, Copy,
  Barcode, Loader2, Camera, X, Zap, TrendingDown, TrendingUp, Package,
} from "lucide-react";
import { RECIPES, RULES } from "../data/nutritionData";
import { lookupBarcode } from "../utils/proHelpers";
import { calcMacros, localDateKey } from "../utils/storage";
import { consumedTotals, calorieAdvice } from "../utils/machine";
import { kykConsumedTotals } from "../utils/kyk";
import { dayEntries, resetDayFoodState, MEAL_SLOTS, SLOT_LABEL, SLOT_EMOJI } from "../utils/dayLog";
import { Bar, SectionTitle, Stepper } from "./ui";
import KykTab from "./KykTab";

function playTik() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 1100;
    gain.gain.value = 0.25;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.08);
    navigator.vibrate?.(80);
  } catch { /* ses yok */ }
}

/// Sık kullanılan hızlı eklemeler (standart porsiyon, yaklaşık)
const QUICK_FOODS = [
  { name: "Lor peyniri 150g", kcal: 165, protein: 20, carb: 5, fat: 7, fiber: 0 },
  { name: "Whey 1 ölçek", kcal: 120, protein: 24, carb: 3, fat: 2, fiber: 0 },
  { name: "Haşlanmış yumurta", kcal: 78, protein: 6, carb: 1, fat: 5, fiber: 0 },
  { name: "Piliç füme 150g", kcal: 165, protein: 30, carb: 3, fat: 3, fiber: 0 },
  { name: "Ton balığı 1 kutu", kcal: 180, protein: 28, carb: 0, fat: 7, fiber: 0 },
  { name: "Yulaf 80g", kcal: 304, protein: 10, carb: 54, fat: 5, fiber: 8 },
  { name: "Tam buğday lavaş", kcal: 120, protein: 4, carb: 22, fat: 2, fiber: 3 },
  { name: "Pirinç patlağı x4", kcal: 116, protein: 3, carb: 24, fat: 1, fiber: 1 },
  { name: "Nohut 1 kutu", kcal: 360, protein: 18, carb: 54, fat: 6, fiber: 14 },
  { name: "Fıstık ezmesi 1 tk", kcal: 95, protein: 4, carb: 3, fat: 8, fiber: 1 },
];

export default function NutritionTab({ profile, todayPlan, dailyLog, setDailyLog, market, setMarket, onCopyYesterday, dailyLogs = {}, bodyweights = [], dateKey, kykMenus, setKykMenus, kykCompliance, setKykCompliance }) {
  const [sub, setSub] = useState("kyk");
  const [food, setFood] = useState({ name: "", kcal: "", protein: "", carb: "", fat: "", fiber: "" });
  const [showMacros, setShowMacros] = useState(false);
  const [showAllMacros, setShowAllMacros] = useState(false);
  const [barcode, setBarcode] = useState("");
  const [bcLoading, setBcLoading] = useState(false);
  const [bcError, setBcError] = useState("");
  const [scanning, setScanning] = useState(false);
  const [pending, setPending] = useState(null);
  const [grams, setGrams] = useState(100);
  const [addSlot, setAddSlot] = useState("ara"); // eklenen yemeğin öğünü (kullanıcı seçer)
  const [confirmReset, setConfirmReset] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const scanTimerRef = useRef(null);

  const target = calcMacros(profile, todayPlan.type === "Antrenman");
  const kykTotals = kykConsumedTotals({
    kykMenus, compliance: kykCompliance, dateKey, plan: todayPlan,
    ctx: { isTraining: todayPlan.type === "Antrenman", goal: profile.goal, trendStatus: calorieAdvice(profile, bodyweights).status },
  });
  const consumed = consumedTotals(dailyLog, todayPlan, target, kykTotals);

  // Sık yenenler: son 21 günün ekstralarından frekans
  const frequent = useMemo(() => {
    const map = new Map();
    Object.values(dailyLogs).forEach((log) => (log?.extraFoods || []).forEach((f) => {
      const key = (f.name || "").toLowerCase();
      if (!key) return;
      const cur = map.get(key) || { ...f, count: 0 };
      cur.count += 1;
      map.set(key, cur);
    }));
    return [...map.values()].filter((f) => f.count >= 2).sort((a, b) => b.count - a.count).slice(0, 6);
  }, [dailyLogs]);

  const stopCamera = () => {
    if (scanTimerRef.current) clearInterval(scanTimerRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanning(false);
  };
  useEffect(() => () => stopCamera(), []);

  const fetchProduct = async (code) => {
    setBcLoading(true);
    setBcError("");
    try {
      const p = await lookupBarcode(code);
      if (p) { setPending(p); setGrams(100); }
      else setBcError("Bu barkod OpenFoodFacts'te bulunamadı. Elle ekleyebilir veya PT AI'ya sorabilirsin.");
    } catch {
      setBcError("Bağlantı hatası. İnterneti kontrol edip tekrar dene.");
    } finally {
      setBcLoading(false);
    }
  };

  const startScan = async () => {
    if (!("BarcodeDetector" in window)) {
      setBcError("Bu cihaz canlı barkod okuyucuyu desteklemiyor. Barkod numarasını elle girip Ara'ya bas.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      setScanning(true);
      setTimeout(() => {
        if (videoRef.current) { videoRef.current.srcObject = stream; videoRef.current.play(); }
      }, 100);
      const detector = new window.BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128"] });
      scanTimerRef.current = setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length > 0) {
            playTik();
            stopCamera();
            setBarcode(codes[0].rawValue);
            fetchProduct(codes[0].rawValue);
          }
        } catch { /* kare okunamadı */ }
      }, 350);
    } catch {
      setBcError("Kamera izni verilmedi. Ayarlar'dan izin ver veya barkodu elle gir.");
      stopCamera();
    }
  };

  const addFood = (item) => setDailyLog({
    ...dailyLog,
    extraFoods: [...(dailyLog.extraFoods || []), {
      slot: addSlot, ...item,
      // Tam sayı sakla: satır/toplam yuvarlaması tutarlı kalsın
      kcal: Math.round(Number(item.kcal) || 0), protein: Math.round(Number(item.protein) || 0),
      carb: Math.round(Number(item.carb) || 0), fat: Math.round(Number(item.fat) || 0),
      fiber: Math.round(Number(item.fiber) || 0),
    }],
  });

  // Günün kayıt dökümü (tikler + Uydum + ekstralar) — ana ekran ve PT ile aynı toplam
  const breakdown = dayEntries({
    dailyLog, consumed, kykTotals, complianceDay: kykCompliance?.[dateKey] || {},
  });
  const deleteEntry = (entry) => {
    if (entry.kind === "tick") {
      setDailyLog({ ...dailyLog, checkedMeals: (dailyLog.checkedMeals || []).filter((i) => i !== entry.index) });
    } else if (entry.kind === "uydum") {
      const all = { ...(kykCompliance || {}) };
      const day = { ...(all[dateKey] || {}) };
      delete day[entry.index];
      if (Object.keys(day).length) all[dateKey] = day; else delete all[dateKey];
      // setDailyLog ikinci parametreyle: Geri Al Uydum işaretini de getirir
      setDailyLog(dailyLog, all);
    } else {
      delExtra(entry.index);
    }
  };
  const resetDay = () => {
    const r = resetDayFoodState(dailyLog, kykCompliance?.[dateKey] || {});
    const all = { ...(kykCompliance || {}) };
    delete all[dateKey];
    // Tek çağrı: Geri Al tikleri + ekstraları + Uydum işaretlerini geri getirir
    setDailyLog(r.dailyLog, all);
    setConfirmReset(false);
  };

  const confirmPending = () => {
    if (!pending) return;
    const f = grams / 100;
    addFood({
      name: `${pending.name} (${grams}g)`,
      kcal: Math.round(pending.kcal * f), protein: Math.round(pending.protein * f),
      carb: Math.round(pending.carb * f), fat: Math.round(pending.fat * f), fiber: Math.round(pending.fiber * f),
    });
    setPending(null);
    setBarcode("");
  };

  const addManual = () => {
    if (!food.name.trim()) return;
    const nn = (v) => Math.max(0, Number(v) || 0);
    addFood({
      name: food.name.trim(), kcal: nn(food.kcal), protein: nn(food.protein),
      carb: nn(food.carb), fat: nn(food.fat), fiber: nn(food.fiber),
    });
    setFood({ name: "", kcal: "", protein: "", carb: "", fat: "", fiber: "" });
  };

  const delExtra = (idx) => setDailyLog({ ...dailyLog, extraFoods: (dailyLog.extraFoods || []).filter((_, i) => i !== idx) });

  const updatePrice = (id, val) => {
    const p = parseFloat(String(val).replace(",", "."));
    if (isNaN(p) || p <= 0) return;
    if (p === market.find((m) => m.id === id)?.price) return; // degismediyse gecmis sisirme
    setMarket(market.map((m) => (m.id === id
      ? { ...m, prevPrice: m.price, price: p, history: [...(m.history || []), { date: localDateKey(), price: p }] }
      : m)));
  };
  const updateStock = (id, delta) => setMarket(market.map((m) => (m.id === id ? { ...m, stock: Math.max(0, (m.stock || 0) + delta) } : m)));

  const weeklyTotal = market.reduce((s, m) => s + (Number(m.price) || 0) * (Number(m.weeklyQty) || 0), 0);
  const cheapest = [...market].filter((m) => m.proteinPerPack > 0 && m.price > 0)
    .sort((a, b) => a.price / a.proteinPerPack - b.price / b.proteinPerPack)[0];
  const lowStock = market.filter((m) => (m.stock || 0) <= 0);

  const macroRows = [
    ["Kalori", consumed.kcal, target.kcal + consumed.burned, "kcal", "#A3E635"],
    ["Protein", consumed.protein, target.protein, "g", "#38BDF8"],
    ["Karbonhidrat", consumed.carb, target.carb, "g", "#FBBF24"],
    ["Yağ", consumed.fat, target.fat, "g", "#FB923C"],
    ["Lif", consumed.fiber, target.fiber, "g", "#A78BFA"],
  ];

  return (
    <div className="space-y-3.5 pb-32">
      {/* Makro ilerleme */}
      <section className="card-lime p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-extrabold text-[15px]">{todayPlan.name} • {todayPlan.type}</h3>
          <span className="text-xs font-bold text-slate-300 tabular-nums">
            Kalan <b className={target.kcal + consumed.burned - consumed.kcal < 0 ? "text-rose-300" : "text-lime"}>
              {target.kcal + consumed.burned - consumed.kcal} kcal
            </b>
          </span>
        </div>
        {(showAllMacros ? macroRows : macroRows.slice(0, 2)).map(([label, val, max, unit, color]) => (
          <div key={label}>
            <div className="flex justify-between text-xs font-bold mb-1">
              <span className="text-slate-300">{label}</span>
              <span className="tabular-nums">{val} <span className="text-slate-500">/ {max} {unit}</span></span>
            </div>
            <Bar value={val} max={max} color={color} height={9} />
          </div>
        ))}
        {kykTotals.hasAny && (
          <p className="text-[11px] font-bold text-lime tabular-nums">
            KYK "Uydum" sayaca işlendi: +{kykTotals.kcal} kcal • +{kykTotals.protein}g P (plan ekleri dahil, karb/yağ tahmini)
          </p>
        )}
        <button onClick={() => setShowAllMacros(!showAllMacros)} className="text-[11px] font-bold text-sky-300 press min-h-[32px]">
          {showAllMacros ? "Karb/yağ/lifi gizle" : "Karb / yağ / lif göster"}
        </button>
      </section>

      {/* Günün kayıtları: sayacı oluşturan her şey, tek tek silinebilir */}
      <section className="card p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <SectionTitle icon={Utensils}>Günün Kayıtları</SectionTitle>
          <span className="text-xs font-extrabold text-lime tabular-nums">
            Toplam {breakdown.totalKcal} kcal • {breakdown.totalProtein}g P
          </span>
        </div>
        <p className="text-[11px] text-slate-400 leading-relaxed tabular-nums">
          Plan tikleri {breakdown.parts.tickKcal} + KYK Uydum {breakdown.parts.uydumKcal} + ekstralar {breakdown.parts.extraKcal} kcal.
          Ana ekran ve PT AI da bu toplamı gösterir. Yanlış kayıt varsa buradan sil.
        </p>
        {breakdown.entries.length === 0 ? (
          <p className="text-[13px] text-slate-400">Bu gün için yemek kaydı yok. Sayaç 0.</p>
        ) : (
          <div className="space-y-1.5">
            {breakdown.entries.map((e) => (
              <div key={e.id} className="flex items-center gap-2 bg-oled/60 border border-line rounded-2xl pl-3 pr-1.5 py-1.5">
                <span className="text-base shrink-0" aria-hidden>{e.slot ? SLOT_EMOJI[e.slot] : "🍽️"}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[13px] font-semibold leading-snug">
                    <span className="text-lime font-extrabold">{e.slot ? SLOT_LABEL[e.slot] : "Öğünsüz"}</span>
                    {" • "}{e.label}
                  </span>
                  <span className="block text-[11px] text-sky-300 tabular-nums">
                    {e.kcal} kcal • {e.protein}g P • {e.note}
                  </span>
                </span>
                <button aria-label={`Kaydı sil: ${e.label}`} onClick={() => deleteEntry(e)}
                  className="min-w-[48px] min-h-[48px] rounded-xl text-rose-400 flex items-center justify-center press"><Trash2 size={17} /></button>
              </div>
            ))}
          </div>
        )}
        {breakdown.entries.length > 0 && !confirmReset && (
          <button onClick={() => setConfirmReset(true)}
            className="w-full min-h-[52px] rounded-2xl bg-rose-400/10 border border-rose-400/40 text-rose-300 text-sm font-extrabold flex items-center justify-center gap-2 press">
            <Trash2 size={17} /> Bu Günü Sıfırla (tik + Uydum + ekstralar)
          </button>
        )}
        {confirmReset && (
          <div className="rounded-2xl bg-rose-400/10 border border-rose-400/40 p-3.5 space-y-2.5 animate-pop">
            <p className="text-[13px] font-bold text-rose-200 leading-relaxed">
              Seçili günün tüm yemek kayıtları silinsin mi? Plan tikleri, KYK Uydum işaretleri ve eklenen yemekler gider, sayaç 0 olur. Su/uyku/mod kalır.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={resetDay} className="min-h-[52px] rounded-2xl bg-rose-500 text-white font-extrabold text-sm press">Evet, Sıfırla</button>
              <button onClick={() => setConfirmReset(false)} className="min-h-[52px] rounded-2xl bg-card2 border border-line font-extrabold text-sm press">Vazgeç</button>
            </div>
          </div>
        )}
      </section>

      <div className="grid grid-cols-4 gap-2">
        {[["kyk", "Öğünler", Utensils], ["meals", "Ekle", Plus], ["market", "BİM", ShoppingCart], ["recipes", "Tarif", BookOpen]].map(([id, label, Icon]) => (
          <button key={id} onClick={() => setSub(id)}
            className={`min-h-[52px] rounded-2xl text-[13px] font-extrabold flex items-center justify-center gap-1.5 border press ${sub === id ? "bg-lime text-oled border-lime shadow-glow" : "bg-card border-line text-slate-300"}`}>
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>

      {scanning && (
        <section className="card-lime p-3.5 space-y-2.5 animate-pop">
          <div className="flex justify-between items-center">
            <p className="text-sm font-extrabold text-lime">Barkodu kameraya tut…</p>
            <button aria-label="Kamerayı kapat" onClick={stopCamera} className="min-w-[48px] min-h-[48px] rounded-2xl bg-card2 flex items-center justify-center text-rose-300 press"><X size={19} /></button>
          </div>
          <video ref={videoRef} playsInline muted className="w-full h-52 object-cover rounded-2xl bg-black" />
        </section>
      )}

      {pending && (
        <section className="card-lime p-4 space-y-3 animate-pop">
          <p className="font-extrabold text-lime">Ürün bulundu</p>
          <div className="bg-oled/70 border border-line rounded-2xl p-3.5">
            <p className="font-bold">{pending.name}</p>
            <p className="text-xs text-slate-300 mt-1 tabular-nums">
              100g: {pending.kcal} kcal • {pending.protein}g P • {pending.carb}g K • {pending.fat}g Y • {pending.fiber}g lif
            </p>
          </div>
          <div>
            <p className="label mb-1.5">Kaç gram yedin?</p>
            <Stepper value={grams} onChange={setGrams} step={10} min={5} max={2000} suffix="g" accent />
            <p className="text-xs text-slate-300 mt-2 tabular-nums">
              = <b className="text-lime">{Math.round(pending.kcal * grams / 100)} kcal</b> • {Math.round(pending.protein * grams / 100)}g protein
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={confirmPending} className="btn-primary !min-h-[52px]">Ekle</button>
            <button onClick={() => setPending(null)} className="btn-ghost">Vazgeç</button>
          </div>
        </section>
      )}

      {sub === "kyk" && (
        <KykTab profile={profile} market={market} bodyweights={bodyweights} dateKey={dateKey}
          kykMenus={kykMenus} setKykMenus={setKykMenus}
          compliance={kykCompliance} setCompliance={setKykCompliance}
          dailyLog={dailyLog} setDailyLog={setDailyLog} />
      )}

      {sub === "meals" && (
        <div className="space-y-3.5 animate-fade-up">
          {(todayPlan.nightPrep || []).length > 0 && (
            <section className="card p-4 space-y-1">
              <SectionTitle>🌙 Gece Hazırlığı</SectionTitle>
              {todayPlan.nightPrep.map((n, i) => {
                const done = (dailyLog.prepDone || []).includes(i);
                return (
                  <button key={i} onClick={() => setDailyLog({
                    ...dailyLog,
                    prepDone: done ? dailyLog.prepDone.filter((x) => x !== i) : [...(dailyLog.prepDone || []), i],
                  })} className={`w-full min-h-[44px] text-left text-[13px] flex items-center gap-2 press ${done ? "text-violet-300 line-through" : "text-slate-200"}`}>
                    <CheckCircle2 size={16} className={done ? "text-violet-300" : "text-slate-600"} /> {n}
                  </button>
                );
              })}
              <button onClick={onCopyYesterday} className="chip !min-h-[40px] !text-sky-300 mt-1">
                <Copy size={14} /> Dünün işaretlerini kopyala
              </button>
            </section>
          )}

          {/* Hızlı ekleme */}
          <section className="card p-4 space-y-3">
            <SectionTitle icon={Zap}>Hızlı Ekle</SectionTitle>
            <div>
              <p className="label mb-2">Hangi öğün?</p>
              <div className="grid grid-cols-4 gap-1.5">
                {MEAL_SLOTS.map((slot) => (
                  <button key={slot} onClick={() => setAddSlot(slot)}
                    className={`min-h-[48px] rounded-2xl text-xs font-extrabold border press ${addSlot === slot ? "bg-lime text-oled border-lime" : "bg-card2 border-line text-slate-300"}`}>
                    {SLOT_EMOJI[slot]} {SLOT_LABEL[slot]}
                  </button>
                ))}
              </div>
            </div>
            {frequent.length > 0 && (
              <div>
                <p className="label mb-2">Sık yediklerin</p>
                <div className="flex flex-wrap gap-1.5">
                  {frequent.map((f) => (
                    <button key={f.name} onClick={() => addFood({ name: f.name, kcal: f.kcal, protein: f.protein, carb: f.carb || 0, fat: f.fat || 0, fiber: f.fiber || 0, ...(f.slot ? { slot: f.slot } : {}) })}
                      className="chip !min-h-[44px]">
                      <Plus size={14} className="text-lime" /> {f.name}
                      <span className="text-slate-500 tabular-nums">{f.kcal} kcal</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div>
              <p className="label mb-2">BİM / KYK standartları (yaklaşık)</p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_FOODS.map((f) => (
                  <button key={f.name} onClick={() => addFood({ ...f })} className="chip !min-h-[44px]">
                    <Plus size={14} className="text-lime" /> {f.name}
                    <span className="text-slate-500 tabular-nums">{f.kcal} kcal • {f.protein}g P</span>
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Barkod + manuel */}
          <section className="card p-4 space-y-3">
            <SectionTitle icon={Barcode}>Barkod & Manuel Ekle</SectionTitle>
            <div className="flex gap-2">
              <button onClick={startScan} className="min-h-[52px] px-4 rounded-2xl bg-lime/15 border border-lime/40 text-lime text-sm font-extrabold flex items-center gap-1.5 press">
                <Camera size={18} /> Tara
              </button>
              <input value={barcode} onChange={(e) => setBarcode(e.target.value)} inputMode="numeric"
                placeholder="Barkod numarası" className="field flex-1" />
              <button onClick={() => barcode.trim() && fetchProduct(barcode)} disabled={bcLoading}
                className="min-h-[52px] px-4 rounded-2xl bg-sky-500/15 border border-sky-400/35 text-sky-300 text-sm font-extrabold flex items-center gap-1.5 press disabled:opacity-50">
                {bcLoading ? <Loader2 size={17} className="animate-spin" /> : <Barcode size={17} />} Ara
              </button>
            </div>
            {bcError && <p className="text-xs text-rose-300 bg-rose-400/10 border border-rose-400/30 rounded-2xl px-3.5 py-3">{bcError}</p>}

            <div className="grid grid-cols-12 gap-2">
              <input value={food.name} onChange={(e) => setFood({ ...food, name: e.target.value })}
                placeholder="Yemek adı" className="field col-span-6" />
              <input type="number" inputMode="numeric" value={food.kcal} onChange={(e) => setFood({ ...food, kcal: e.target.value })}
                placeholder="kcal" className="field col-span-2 !px-1 text-center" />
              <input type="number" inputMode="numeric" value={food.protein} onChange={(e) => setFood({ ...food, protein: e.target.value })}
                placeholder="P (g)" className="field col-span-2 !px-1 text-center" />
              <button onClick={addManual} aria-label="Yemeği ekle"
                className="col-span-2 min-h-[52px] rounded-2xl bg-lime text-oled flex items-center justify-center press"><Plus size={20} /></button>
            </div>
            <button onClick={() => setShowMacros(!showMacros)} className="text-xs font-bold text-sky-300 press min-h-[36px]">
              {showMacros ? "Karb/yağ/lifi gizle" : "+ Karb / yağ / lif de gir"}
            </button>
            {showMacros && (
              <div className="grid grid-cols-3 gap-2 animate-fade-up">
                {[["carb", "Karb (g)"], ["fat", "Yağ (g)"], ["fiber", "Lif (g)"]].map(([k, ph]) => (
                  <input key={k} type="number" inputMode="numeric" value={food[k]}
                    onChange={(e) => setFood({ ...food, [k]: e.target.value })} placeholder={ph} className="field text-center" />
                ))}
              </div>
            )}

            {(dailyLog.extraFoods || []).length > 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="label">Eklenenler (seçili gün)</p>
                {dailyLog.extraFoods.map((f, idx) => (
                  <div key={idx} className="flex items-center gap-2 bg-oled/60 border border-line rounded-2xl pl-3.5 pr-1.5 py-1.5">
                    <span className="flex-1 min-w-0">
                      <span className="block text-[13px] font-semibold truncate">
                        {f.slot ? <span className="text-lime font-extrabold">{SLOT_LABEL[f.slot]} • </span> : null}{f.name}
                      </span>
                      <span className="block text-[11px] text-sky-300 tabular-nums">{Math.round(f.kcal)} kcal • {Math.round(f.protein)}g P{f.carb ? ` • ${Math.round(f.carb)}g K` : ""}{f.fat ? ` • ${Math.round(f.fat)}g Y` : ""}{f.source === "pt" ? " • PT AI ekledi" : ""}</span>
                    </span>
                    <button aria-label="Sil" onClick={() => delExtra(idx)}
                      className="min-w-[48px] min-h-[48px] rounded-xl text-rose-400 flex items-center justify-center press"><Trash2 size={17} /></button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {sub === "market" && (
        <div className="space-y-3 animate-fade-up">
          <section className="card-lime p-4">
            <div className="flex justify-between items-center">
              <div>
                <p className="label">Haftalık Bütçe</p>
                <p className="text-[26px] font-extrabold text-lime tabular-nums leading-tight">{weeklyTotal.toFixed(0)} TL</p>
              </div>
              <div className="text-right">
                <p className="label">Aylık Tahmin</p>
                <p className="text-[26px] font-extrabold tabular-nums leading-tight">{(weeklyTotal * 4.05).toFixed(0)} TL</p>
              </div>
            </div>
            {cheapest && (
              <p className="text-xs text-slate-200 mt-2.5 bg-oled/50 border border-lime/25 rounded-2xl px-3.5 py-2.5">
                🏆 En ucuz protein: <b>{cheapest.name}</b> — <b className="text-lime tabular-nums">{(cheapest.price / cheapest.proteinPerPack).toFixed(2)} TL/g</b>
              </p>
            )}
            {lowStock.length > 0 && (
              <p className="text-xs text-amber-200 mt-2 bg-amber-400/10 border border-amber-400/30 rounded-2xl px-3.5 py-2.5 flex items-start gap-2">
                <Package size={15} className="shrink-0 mt-0.5" />
                <span>Stok bitti, alışveriş listesi: <b>{lowStock.map((m) => m.name).join(", ")}</b></span>
              </p>
            )}
          </section>

          {[...market]
            .sort((a, b) => (a.proteinPerPack ? a.price / a.proteinPerPack : 99) - (b.proteinPerPack ? b.price / b.proteinPerPack : 99))
            .map((m) => {
              const pct = m.prevPrice > 0 ? ((m.price - m.prevPrice) / m.prevPrice) * 100 : 0;
              const tlPerGram = m.proteinPerPack > 0 ? m.price / m.proteinPerPack : null;
              const isCheapest = cheapest && m.id === cheapest.id;
              return (
                <section key={m.id} className={`card p-4 space-y-3 ${isCheapest ? "!border-lime/45" : ""}`}>
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <h4 className="font-bold text-sm leading-snug">{m.name} {isCheapest && "🏆"}</h4>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {m.section} • haftada {m.weeklyQty} {m.unit}
                        {tlPerGram ? <> • <span className="text-lime font-bold tabular-nums">{tlPerGram.toFixed(2)} TL/g protein</span></> : null}
                      </p>
                    </div>
                    {pct !== 0 && (
                      <span className={`shrink-0 text-[11px] font-extrabold px-2 py-1 rounded-full flex items-center gap-0.5 tabular-nums ${pct > 0 ? "bg-rose-400/15 text-rose-300" : "bg-lime/15 text-lime"}`}>
                        {pct > 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}{pct > 0 ? "+" : ""}{pct.toFixed(1)}%
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <label className="flex items-center gap-2">
                      <span className="label">Fiyat</span>
                      <input type="number" inputMode="decimal" defaultValue={m.price} key={m.price}
                        onBlur={(e) => updatePrice(m.id, e.target.value)}
                        className="w-24 min-h-[48px] bg-oled/70 border border-line rounded-xl px-2 text-center text-sm font-bold tabular-nums outline-none focus:border-lime/60" />
                      <span className="text-xs font-bold text-slate-400">TL</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <span className="label mr-0.5">Stok</span>
                      <button aria-label="Stok azalt" onClick={() => updateStock(m.id, -1)}
                        className="min-w-[48px] min-h-[48px] rounded-xl bg-card2 border border-line font-extrabold press">−</button>
                      <span className={`w-7 text-center font-extrabold tabular-nums ${(m.stock || 0) <= 0 ? "text-rose-300" : ""}`}>{m.stock}</span>
                      <button aria-label="Stok artır" onClick={() => updateStock(m.id, 1)}
                        className="min-w-[48px] min-h-[48px] rounded-xl bg-lime/15 border border-lime/35 text-lime font-extrabold press">+</button>
                    </div>
                  </div>
                </section>
              );
            })}
        </div>
      )}

      {sub === "recipes" && (
        <div className="space-y-3 animate-fade-up">
          {RECIPES.map((r) => (
            <section key={r.name} className="card p-4">
              <div className="flex justify-between items-start gap-2">
                <h4 className="font-extrabold text-[15px]">{r.name}</h4>
                <span className="text-xs font-bold text-lime tabular-nums shrink-0">{r.kcal} kcal • {r.protein}g P</span>
              </div>
              <p className="text-[13px] text-slate-400 leading-relaxed mt-1">{r.desc}</p>
              <button onClick={() => addFood({ name: r.name, kcal: r.kcal, protein: r.protein, carb: 0, fat: 0, fiber: 0, slot: /gece/i.test(r.name) ? "gece" : "ara" })}
                className="btn-ghost w-full mt-3 !min-h-[48px]">
                <Plus size={16} className="text-lime" /> Bugüne Ekle
              </button>
            </section>
          ))}
          <section className="card p-4 space-y-2">
            <h4 className="font-extrabold text-[15px] text-sky-300">Dolap & KYK Kuralları</h4>
            {RULES.map((ru, i) => (
              <p key={i} className="text-[13px] text-slate-300 leading-relaxed flex gap-2">
                <span className="text-lime font-extrabold">{i + 1}.</span>{ru}
              </p>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
