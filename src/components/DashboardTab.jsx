import { Droplets, CheckCircle2, Clock, Sparkles, Pill, Activity } from "lucide-react";
import { calcMacros } from "../utils/storage";
import { calcReadiness } from "../utils/proHelpers";

function Ring({ value, max, color, size = 64, stroke = 6, children }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(148,163,184,0.16)" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct)} strokeLinecap="round" className="transition-all duration-500" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

export default function DashboardTab({ profile, todayPlan, dailyLog, setDailyLog, completedSessions, market = [], onGoWorkout, onGoPTAI }) {
  const isTrainDay = todayPlan?.type === "Antrenman";
  const target = calcMacros(profile, isTrainDay);
  const readiness = calcReadiness(dailyLog, completedSessions);
  const mealsList = dailyLog.customMeals?.length ? dailyLog.customMeals : todayPlan.meals;
  const checked = dailyLog.checkedMeals || [];
  const mealKcal = Math.round(todayPlan.kcal / Math.max(1, mealsList.length));
  const mealProt = Math.round(todayPlan.protein / Math.max(1, mealsList.length));
  const mealCarb = Math.round(target.carb / Math.max(1, mealsList.length));
  const mealFat = Math.round(target.fat / Math.max(1, mealsList.length));
  const mealFiber = Math.round(target.fiber / Math.max(1, mealsList.length));

  const extra = dailyLog.extraFoods || [];
  const consumedKcal = checked.length * mealKcal + extra.reduce((s, f) => s + (f.kcal || 0), 0);
  const consumedProt = checked.length * mealProt + extra.reduce((s, f) => s + (f.protein || 0), 0);
  const consumedCarb = checked.length * mealCarb + extra.reduce((s, f) => s + (f.carb || 0), 0);
  const consumedFat = checked.length * mealFat + extra.reduce((s, f) => s + (f.fat || 0), 0);
  const consumedFiber = checked.length * mealFiber + extra.reduce((s, f) => s + (f.fiber || 0), 0);
  const burned = dailyLog.cardio ? 180 : 0;
  const remaining = Math.max(0, target.kcal + burned - consumedKcal);

  const supps = profile.supplements || ["Kreatin (5g)"];
  const suppDone = dailyLog.suppDone || [];
  const toggleSupp = (name) => setDailyLog({ ...dailyLog, suppDone: suppDone.includes(name) ? suppDone.filter((x) => x !== name) : [...suppDone, name] });
  const toggleMeal = (i) => setDailyLog({ ...dailyLog, checkedMeals: checked.includes(i) ? checked.filter((x) => x !== i) : [...checked, i] });
  const waterPct = Math.min(100, Math.round(((dailyLog.water || 0) / profile.waterGoalMl) * 100));

  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const weekSessions = completedSessions.filter((s) => s.date >= weekAgo);
  const weekTonnage = weekSessions.reduce((s, x) => s + (x.tonnage || 0), 0);

  return (
    <div className="space-y-4 pb-24">
      <div className="flex items-center justify-between pt-1">
        <div>
          <p className="text-[11px] uppercase tracking-widest text-lime font-semibold">{todayPlan.name} • {todayPlan.type}</p>
          <h1 className="text-xl font-bold">Selam {profile.name}</h1>
          <p className="text-[11px] text-slate-400 flex items-center gap-1"><Clock className="w-3 h-3 text-lime" /> {profile.gymName} • {profile.gymTime}</p>
        </div>
        <button onClick={onGoPTAI} className="p-2.5 rounded-2xl bg-lime/15 text-lime border border-lime/30"><Sparkles className="w-5 h-5" /></button>
      </div>

      {/* Readiness Skoru */}
      <div className="glass rounded-2xl px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Activity className="w-5 h-5" style={{ color: readiness.color }} />
          <div>
            <p className="text-xs font-bold">Hazırlık (Readiness)</p>
            <p className="text-[11px] text-slate-400">Durum: <b style={{ color: readiness.color }}>{readiness.label}</b></p>
          </div>
        </div>
        <span className="text-2xl font-extrabold" style={{ color: readiness.color }}>%{readiness.score}</span>
      </div>

      {/* Büyük Kalori Halkası */}
      <div className="glass-lime rounded-3xl p-4">
        <div className="flex items-center justify-around">
          <div className="text-center"><p className="text-lg font-bold">{consumedKcal}</p><p className="text-[11px] text-slate-400">Tüketilen</p></div>
          <Ring value={consumedKcal} max={target.kcal + burned} color="#A3E635" size={108} stroke={8}>
            <span className="text-2xl font-extrabold text-lime leading-none">{remaining}</span>
            <span className="text-[10px] text-slate-300 mt-0.5">kcal kaldı</span>
          </Ring>
          <div className="text-center"><p className="text-lg font-bold text-amber-400">{burned}</p><p className="text-[11px] text-slate-400">Harcanan</p></div>
        </div>
        <p className="text-center text-[11px] text-slate-400 mt-2">Günlük limit: <b className="text-slate-200">{target.kcal} kcal</b> ({profile.goal.toUpperCase()})</p>

        <div className="grid grid-cols-4 gap-2 mt-4 pt-3 border-t border-white/10">
          {[["Protein", consumedProt, target.protein, "#38BDF8"], ["Karb", consumedCarb, target.carb, "#A3E635"], ["Yağ", consumedFat, target.fat, "#FBBF24"], ["Lif", consumedFiber, target.fiber, "#FB923C"]].map(([label, val, max, color]) => (
            <div key={label} className="flex flex-col items-center">
              <Ring value={val} max={max} color={color} size={58} stroke={5}>
                <span className="text-[11px] font-bold leading-none">{val}</span>
                <span className="text-[9px] text-slate-400">/{max}g</span>
              </Ring>
              <span className="text-[10px] text-slate-300 mt-1">{label}</span>
            </div>
          ))}
        </div>

        <button onClick={onGoWorkout} className="w-full mt-4 bg-lime text-oled font-bold py-2.5 rounded-2xl text-sm active:scale-95 transition">
          {isTrainDay ? "Bugünkü Antrenmanı Başlat" : "Antrenman Programını Gör"}
        </button>
      </div>

      {/* Öğünler */}
      <div className="glass rounded-3xl p-4 space-y-2">
        <div className="flex justify-between items-center">
          <h3 className="text-sm font-bold">Bugünkü Öğünler {dailyLog.customMeals?.length ? <span className="text-[10px] text-lime">(PT AI)</span> : null}</h3>
          <span className="text-[11px] text-lime">{checked.length}/{mealsList.length}</span>
        </div>
        {mealsList.map((m, i) => {
          const done = checked.includes(i);
          return (
            <button key={i} onClick={() => toggleMeal(i)} className={`w-full text-left p-2.5 rounded-2xl text-xs flex items-start gap-2 border ${done ? "bg-lime/10 border-lime/30 text-lime" : "bg-card2 border-white/5 text-slate-200"}`}>
              <CheckCircle2 className={`w-4 h-4 shrink-0 mt-0.5 ${done ? "text-lime" : "text-slate-600"}`} />
              <div className="flex-1"><span className="font-semibold">{i + 1}. Öğün: </span>{m}<p className="text-[10px] text-slate-400 mt-0.5">~{mealKcal} kcal • {mealProt}g P • {mealCarb}g K • {mealFat}g Y</p></div>
            </button>
          );
        })}
      </div>

      {/* Su + Takviyeler */}
      <div className="grid grid-cols-2 gap-3">
        <div className="glass rounded-3xl p-3.5">
          <div className="flex justify-between text-xs"><span className="text-slate-400 flex items-center gap-1"><Droplets className="w-3.5 h-3.5 text-sky-400" /> Su</span><span className="text-sky-400 font-bold">{waterPct}%</span></div>
          <p className="text-lg font-bold mt-1">{((dailyLog.water || 0) / 1000).toFixed(2)}L</p>
          <div className="flex gap-1.5 mt-2">
            <button onClick={() => setDailyLog({ ...dailyLog, water: (dailyLog.water || 0) + 250 })} className="flex-1 bg-sky-500/20 text-sky-300 text-[11px] font-semibold py-1.5 rounded-xl">+250</button>
            <button onClick={() => setDailyLog({ ...dailyLog, water: (dailyLog.water || 0) + 500 })} className="flex-1 bg-sky-500/20 text-sky-300 text-[11px] font-semibold py-1.5 rounded-xl">+500</button>
          </div>
          <button onClick={() => setDailyLog({ ...dailyLog, cardio: !dailyLog.cardio })} className={`w-full mt-2 py-1.5 rounded-xl text-[11px] font-semibold border ${dailyLog.cardio ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-300" : "bg-card2 border-white/5 text-slate-300"}`}>
            {dailyLog.cardio ? "✓ Yürüyüş Yapıldı" : "25dk Yürüyüş (+180)"}
          </button>
        </div>

        <div className="glass rounded-3xl p-3.5 space-y-1.5">
          <p className="text-xs text-slate-400 flex items-center gap-1 mb-1"><Pill className="w-3.5 h-3.5 text-violet-400" /> Takviyeler</p>
          {supps.map((s) => (
            <button key={s} onClick={() => toggleSupp(s)} className={`w-full py-1.5 px-2 rounded-xl text-[11px] font-semibold flex items-center justify-between border ${suppDone.includes(s) ? "bg-lime/20 border-lime/40 text-lime" : "bg-card2 border-white/5 text-slate-300"}`}>
              <span className="truncate">{s}</span><CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            </button>
          ))}
        </div>
      </div>

      {/* Öğrenci bütçesi: en ucuz protein kaynağı */}
      {market.length > 0 && (() => {
        const best = [...market].filter((m) => m.proteinPerPack > 0 && m.price > 0)
          .sort((a, b) => (a.price / a.proteinPerPack) - (b.price / b.proteinPerPack))[0];
        return best ? (
          <div className="glass rounded-3xl p-4 text-xs flex items-center justify-between">
            <div><p className="font-bold">Öğrenci Bütçesi</p><p className="text-slate-400 mt-0.5">En ucuz protein: {best.name}</p></div>
            <span className="text-lime font-extrabold">{(best.price / best.proteinPerPack).toFixed(2)} TL/g</span>
          </div>
        ) : null;
      })()}

      {/* Haftalık Özet Karne */}
      <div className="glass rounded-3xl p-4 grid grid-cols-3 gap-2 text-center text-xs">
        <div><p className="text-slate-400 text-[10px]">Bu Hafta</p><p className="text-base font-bold text-lime">{weekSessions.length}/4</p><p className="text-[10px] text-slate-400">idman</p></div>
        <div><p className="text-slate-400 text-[10px]">Tonaj</p><p className="text-base font-bold">{weekTonnage}</p><p className="text-[10px] text-slate-400">kg</p></div>
        <div><p className="text-slate-400 text-[10px]">Kilo</p><p className="text-base font-bold">{profile.weight}→{profile.targetWeight}</p><p className="text-[10px] text-slate-400">kg</p></div>
      </div>
    </div>
  );
}
