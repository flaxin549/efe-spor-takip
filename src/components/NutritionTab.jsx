import { useState } from "react";
import { CheckCircle2, Plus, ShoppingCart, TrendingUp, Utensils, Trash2, Copy, Barcode, Loader2 } from "lucide-react";
import { RECIPES, RULES } from "../data/nutritionData";
import { lookupBarcode } from "../utils/proHelpers";

export default function NutritionTab({ todayPlan, dailyLog, setDailyLog, market, setMarket, onCopyYesterday }) {
  const [sub, setSub] = useState("meals");
  const [foodName, setFoodName] = useState("");
  const [foodKcal, setFoodKcal] = useState("");
  const [foodProt, setFoodProt] = useState("");
  const [barcode, setBarcode] = useState("");
  const [bcLoading, setBcLoading] = useState(false);

  const mealsList = dailyLog.customMeals?.length ? dailyLog.customMeals : todayPlan.meals;

  const toggleMeal = (i) => {
    const arr = dailyLog.checkedMeals || [];
    setDailyLog({ ...dailyLog, checkedMeals: arr.includes(i) ? arr.filter((x) => x !== i) : [...arr, i] });
  };

  const addExtra = () => {
    if (!foodName.trim()) return;
    const item = { name: foodName, kcal: Number(foodKcal) || 0, protein: Number(foodProt) || 0, carb: 0, fat: 0, fiber: 0 };
    setDailyLog({ ...dailyLog, extraFoods: [...(dailyLog.extraFoods || []), item] });
    setFoodName(""); setFoodKcal(""); setFoodProt("");
  };

  const delExtra = (idx) => {
    setDailyLog({ ...dailyLog, extraFoods: (dailyLog.extraFoods || []).filter((_, i) => i !== idx) });
  };

  const searchBarcode = async () => {
    if (!barcode.trim()) return;
    setBcLoading(true);
    try {
      const p = await lookupBarcode(barcode);
      if (p) {
        setFoodName(p.name + " (100g)");
        setFoodKcal(String(p.kcal));
        setFoodProt(String(p.protein));
      } else {
        alert("Barkod bulunamadı.");
      }
    } catch {
      alert("Bağlantı hatası.");
    } finally {
      setBcLoading(false);
    }
  };

  const updatePrice = (id, val) => {
    const p = parseFloat(val);
    if (isNaN(p) || p <= 0) return;
    setMarket(market.map((m) => (m.id === id ? { ...m, prevPrice: m.price, price: p, history: [...(m.history || []), { date: new Date().toISOString().slice(0, 10), price: p }] } : m)));
  };

  const updateStock = (id, delta) => {
    setMarket(market.map((m) => (m.id === id ? { ...m, stock: Math.max(0, (m.stock || 0) + delta) } : m)));
  };

  const weeklyTotal = market.reduce((s, m) => s + m.price * m.weeklyQty, 0);
  const monthlyTotal = weeklyTotal * 4.05;

  return (
    <div className="space-y-4 pb-24">
      <div className="grid grid-cols-3 gap-2">
        {[["meals", "Öğünler", Utensils], ["market", "BİM Fiyat", ShoppingCart], ["recipes", "Tarif/Kural", TrendingUp]].map(([id, label, Icon]) => (
          <button key={id} onClick={() => setSub(id)} className={`py-2.5 rounded-2xl text-xs font-bold flex items-center justify-center gap-1 border ${sub === id ? "bg-lime text-oled border-lime" : "bg-card border-white/10 text-slate-300"}`}>
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {sub === "meals" && (
        <div className="space-y-3">
          <div className="glass rounded-3xl p-4 space-y-2.5">
            <div className="flex justify-between items-center gap-2">
              <h3 className="font-bold text-sm">{todayPlan.name} Planı {dailyLog.customMeals?.length ? <span className="text-[10px] text-lime">(PT AI)</span> : null}</h3>
              <button onClick={onCopyYesterday} className="text-[10px] font-bold bg-card2 border border-white/10 text-sky-300 px-2.5 py-1 rounded-xl flex items-center gap-1">
                <Copy className="w-3 h-3" /> Dünü Kopyala
              </button>
            </div>
            {mealsList.map((meal, i) => {
              const done = (dailyLog.checkedMeals || []).includes(i);
              return (
                <button key={i} onClick={() => toggleMeal(i)} className={`w-full text-left p-3 rounded-2xl text-xs flex items-start gap-2.5 border ${done ? "bg-lime/10 border-lime/30 text-lime" : "bg-card2 border-white/5 text-slate-200"}`}>
                  <CheckCircle2 className={`w-4 h-4 shrink-0 mt-0.5 ${done ? "text-lime" : "text-slate-600"}`} />
                  <span><b>{i + 1}. Öğün:</b> {meal}</span>
                </button>
              );
            })}
          </div>

          <div className="glass rounded-3xl p-4 space-y-2.5">
            <h3 className="font-bold text-sm">Ekstra / KYK Yemek & Barkod</h3>
            <div className="flex gap-2">
              <input value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="Barkod no (100g değerleri)" className="flex-1 bg-oled border border-white/10 rounded-xl px-3 py-2 text-xs" />
              <button onClick={searchBarcode} disabled={bcLoading} className="px-3 bg-sky-500/20 text-sky-300 border border-sky-400/30 rounded-xl text-xs font-bold flex items-center gap-1">
                {bcLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Barcode className="w-4 h-4" />} Ara
              </button>
            </div>
            <div className="grid grid-cols-12 gap-2">
              <input value={foodName} onChange={(e) => setFoodName(e.target.value)} placeholder="Yemek adı" className="col-span-6 bg-oled border border-white/10 rounded-xl px-3 py-2 text-xs" />
              <input type="number" value={foodKcal} onChange={(e) => setFoodKcal(e.target.value)} placeholder="kcal" className="col-span-2 bg-oled border border-white/10 rounded-xl py-2 text-center text-xs" />
              <input type="number" value={foodProt} onChange={(e) => setFoodProt(e.target.value)} placeholder="P(g)" className="col-span-2 bg-oled border border-white/10 rounded-xl py-2 text-center text-xs" />
              <button onClick={addExtra} className="col-span-2 bg-lime text-oled rounded-xl flex items-center justify-center"><Plus className="w-4 h-4" /></button>
            </div>
            {(dailyLog.extraFoods || []).map((f, idx) => (
              <div key={idx} className="flex items-center justify-between text-xs bg-oled/60 px-3 py-2 rounded-xl gap-2">
                <span className="flex-1 truncate">{f.name}</span>
                <span className="text-sky-400 shrink-0">{f.kcal} kcal • {f.protein}g P</span>
                <button onClick={() => delExtra(idx)} className="text-rose-400 p-1"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            ))}
          </div>
        </div>
      )}

      {sub === "market" && (
        <div className="space-y-3">
          <div className="glass-lime rounded-3xl p-4 flex justify-between items-center">
            <div><p className="text-xs text-slate-300">Haftalık Bütçe</p><p className="text-xl font-bold text-lime">{weeklyTotal.toFixed(0)} TL</p></div>
            <div className="text-right"><p className="text-xs text-slate-300">Aylık Tahmin</p><p className="text-xl font-bold">{monthlyTotal.toFixed(0)} TL</p></div>
          </div>
          {market.map((m) => {
            const pct = m.prevPrice > 0 ? ((m.price - m.prevPrice) / m.prevPrice) * 100 : 0;
            const tlPer100gP = m.proteinPerPack > 0 ? (m.price / m.proteinPerPack) * 100 : null;
            return (
              <div key={m.id} className="glass rounded-2xl p-3.5 space-y-2">
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <h4 className="font-bold text-xs">{m.name}</h4>
                    <p className="text-[11px] text-slate-400">{m.section} {tlPer100gP ? `• 100g P: ${tlPer100gP.toFixed(0)} TL` : ""}</p>
                  </div>
                  {pct !== 0 && <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${pct > 0 ? "bg-rose-500/20 text-rose-300" : "bg-emerald-500/20 text-emerald-300"}`}>{pct > 0 ? "+" : ""}{pct.toFixed(1)}%</span>}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-400">Fiyat:</span>
                    <input type="number" defaultValue={m.price} onBlur={(e) => updatePrice(m.id, e.target.value)} className="w-20 bg-oled border border-white/10 rounded-lg px-2 py-1 text-xs text-center" />
                    <span className="text-[11px]">TL</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-400">Stok:</span>
                    <button onClick={() => updateStock(m.id, -1)} className="w-6 h-6 rounded-lg bg-card2 text-xs">-</button>
                    <span className="text-xs font-bold w-4 text-center">{m.stock}</span>
                    <button onClick={() => updateStock(m.id, 1)} className="w-6 h-6 rounded-lg bg-lime/20 text-lime text-xs">+</button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {sub === "recipes" && (
        <div className="space-y-3">
          {RECIPES.map((r) => (
            <div key={r.name} className="glass rounded-2xl p-3.5">
              <div className="flex justify-between"><h4 className="font-bold text-sm">{r.name}</h4><span className="text-xs text-lime">{r.kcal} kcal • {r.protein}g P</span></div>
              <p className="text-xs text-slate-400 mt-1">{r.desc}</p>
            </div>
          ))}
          <div className="glass rounded-2xl p-4 space-y-2">
            <h4 className="font-bold text-sm text-sky-400">Dolap & KYK Kuralları</h4>
            {RULES.map((ru, i) => <p key={i} className="text-xs text-slate-300">• {ru}</p>)}
          </div>
        </div>
      )}
    </div>
  );
}
