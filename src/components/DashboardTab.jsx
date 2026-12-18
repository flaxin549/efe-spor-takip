import { Droplets, Flame, Moon, Dumbbell, Plus, CheckCircle2, Clock, Sparkles } from "lucide-react";
import { calcMacros } from "../utils/storage";

export default function DashboardTab({ profile, todayPlan, dailyLog, setDailyLog, completedSessions, onGoWorkout, onGoPTAI }) {
  const isTrainDay = todayPlan?.type === "Antrenman";
  const target = calcMacros(profile, isTrainDay);
  const waterPct = Math.min(100, Math.round(((dailyLog.water || 0) / profile.waterGoalMl) * 100));
  const consumedKcal = (dailyLog.extraFoods || []).reduce((s, f) => s + (f.kcal || 0), 0) + (dailyLog.checkedMeals?.length || 0) * Math.round(todayPlan.kcal / 4);
  const consumedProt = (dailyLog.extraFoods || []).reduce((s, f) => s + (f.protein || 0), 0) + (dailyLog.checkedMeals?.length || 0) * Math.round(todayPlan.protein / 4);

  const togglePrep = (i) => {
    const arr = dailyLog.prepDone || [];
    const next = arr.includes(i) ? arr.filter((x) => x !== i) : [...arr, i];
    setDailyLog({ ...dailyLog, prepDone: next });
  };

  return (
    <div className="space-y-4 pb-24">
      <div className="glass-lime rounded-3xl p-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs uppercase tracking-widest text-lime font-semibold">{todayPlan.name} • {todayPlan.type}</p>
            <h1 className="text-2xl font-bold mt-1">Selam {profile.name}</h1>
            <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-lime" /> {profile.gymName} • {profile.gymTime} (Kapanış {profile.gymClose})
            </p>
          </div>
          <button onClick={onGoPTAI} className="p-3 rounded-2xl bg-lime/15 text-lime border border-lime/30">
            <Sparkles className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 mt-4">
          <div className="bg-oled/70 rounded-2xl p-3 border border-white/5">
            <p className="text-[11px] text-slate-400 flex items-center gap-1"><Flame className="w-3.5 h-3.5 text-amber-400" /> Kalori ({profile.goal.toUpperCase()})</p>
            <p className="text-lg font-bold mt-1">{consumedKcal} <span className="text-xs text-slate-400">/ {target.kcal}</span></p>
            <div className="h-1.5 bg-slate-800 rounded-full mt-2 overflow-hidden">
              <div className="h-full bg-amber-400 rounded-full transition-all" style={{ width: `${Math.min(100, (consumedKcal / target.kcal) * 100)}%` }} />
            </div>
          </div>
          <div className="bg-oled/70 rounded-2xl p-3 border border-white/5">
            <p className="text-[11px] text-slate-400 flex items-center gap-1"><Dumbbell className="w-3.5 h-3.5 text-sky-400" /> Protein</p>
            <p className="text-lg font-bold mt-1">{consumedProt}g <span className="text-xs text-slate-400">/ {target.protein}g</span></p>
            <div className="h-1.5 bg-slate-800 rounded-full mt-2 overflow-hidden">
              <div className="h-full bg-sky-400 rounded-full transition-all" style={{ width: `${Math.min(100, (consumedProt / target.protein) * 100)}%` }} />
            </div>
          </div>
        </div>

        <button onClick={onGoWorkout} className="w-full mt-4 bg-lime text-oled font-bold py-3 rounded-2xl active:scale-95 transition">
          {isTrainDay ? "Bugünkü Antrenmanı Başlat" : "Antrenman Programını Gör"}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="glass rounded-3xl p-4">
          <div className="flex justify-between items-center">
            <p className="text-xs text-slate-400 flex items-center gap-1"><Droplets className="w-4 h-4 text-sky-400" /> Su Takibi</p>
            <span className="text-xs font-bold text-sky-400">{waterPct}%</span>
          </div>
          <p className="text-xl font-bold mt-1">{((dailyLog.water || 0) / 1000).toFixed(2)}L</p>
          <div className="flex gap-1.5 mt-3">
            <button onClick={() => setDailyLog({ ...dailyLog, water: (dailyLog.water || 0) + 250 })} className="flex-1 bg-sky-500/20 text-sky-300 text-xs font-semibold py-2 rounded-xl flex items-center justify-center gap-1"><Plus className="w-3 h-3" />250ml</button>
            <button onClick={() => setDailyLog({ ...dailyLog, water: (dailyLog.water || 0) + 500 })} className="flex-1 bg-sky-500/20 text-sky-300 text-xs font-semibold py-2 rounded-xl">+500</button>
          </div>
        </div>

        <div className="glass rounded-3xl p-4 space-y-2.5">
          <p className="text-xs text-slate-400 flex items-center gap-1"><Moon className="w-4 h-4 text-violet-400" /> Günlük Rutin</p>
          <button onClick={() => setDailyLog({ ...dailyLog, creatine: !dailyLog.creatine })} className={`w-full py-1.5 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-between border ${dailyLog.creatine ? "bg-lime/20 border-lime/40 text-lime" : "bg-card2 border-white/5 text-slate-300"}`}>
            <span>Kreatin (5g)</span><CheckCircle2 className="w-4 h-4" />
          </button>
          <button onClick={() => setDailyLog({ ...dailyLog, cardio: !dailyLog.cardio })} className={`w-full py-1.5 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-between border ${dailyLog.cardio ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-300" : "bg-card2 border-white/5 text-slate-300"}`}>
            <span>25dk Yürüyüş</span><CheckCircle2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="glass rounded-3xl p-4">
        <p className="text-xs font-semibold text-slate-300 mb-3">Ruh Hali / Uyku Skoru (PT AI kullanır)</p>
        <div className="grid grid-cols-5 gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} onClick={() => setDailyLog({ ...dailyLog, mood: n })} className={`py-2 rounded-xl text-sm font-bold border transition ${dailyLog.mood === n ? "bg-lime text-oled border-lime" : "bg-card2 border-white/5 text-slate-400"}`}>
              {n}
            </button>
          ))}
        </div>
      </div>

      <div className="glass rounded-3xl p-4">
        <div className="flex justify-between items-center mb-2">
          <p className="text-sm font-bold">Gece 2 Dakikalık Hazırlık</p>
          <span className="text-[11px] text-lime">{(dailyLog.prepDone || []).length}/{(todayPlan.nightPrep || []).length}</span>
        </div>
        <div className="space-y-2">
          {(todayPlan.nightPrep || []).map((step, i) => {
            const done = (dailyLog.prepDone || []).includes(i);
            return (
              <button key={i} onClick={() => togglePrep(i)} className={`w-full text-left p-2.5 rounded-xl text-xs flex items-center gap-2.5 border ${done ? "bg-lime/10 border-lime/30 text-lime line-through" : "bg-card2 border-white/5 text-slate-200"}`}>
                <CheckCircle2 className={`w-4 h-4 shrink-0 ${done ? "text-lime" : "text-slate-600"}`} />
                <span>{step}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="glass rounded-3xl p-4 flex justify-between items-center">
        <div>
          <p className="text-xs text-slate-400">Tamamlanan Antrenman</p>
          <p className="text-xl font-bold">{completedSessions.length} <span className="text-xs text-lime">seans</span></p>
        </div>
        <div className="text-right">
          <p className="text-xs text-slate-400">Güncel / Hedef Kilo</p>
          <p className="text-xl font-bold">{profile.weight} <span className="text-xs text-slate-400">→ {profile.targetWeight} kg</span></p>
        </div>
      </div>
    </div>
  );
}
