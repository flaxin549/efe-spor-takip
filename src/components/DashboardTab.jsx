import { useMemo, useState } from "react";
import {
  Flame, Droplets, CheckCircle2, Clock, Sparkles, Pill, Moon, Footprints,
  Dumbbell, TrendingDown, TrendingUp, Zap, ChevronRight,
} from "lucide-react";
import { calcMacros } from "../utils/storage";
import {
  readiness, consumedTotals, streakCalc, programDayForDate, nextWorkout,
  machineRecommendations, weightTrend, missedCompensation,
} from "../utils/machine";
import { Ring, Bar, SectionTitle, Sparkline } from "./ui";

import Logo from "./Logo";
import { menuForDate, dayVerdicts, complianceStats, kykConsumedTotals } from "../utils/kyk";
import { dayEntries, slotForPlanMeal } from "../utils/dayLog";
import { calorieAdvice } from "../utils/machine";
import { ShieldAlert } from "lucide-react";

const TONE = {
  lime: "border-lime/30 bg-lime/[0.07] text-lime",
  amber: "border-amber-400/30 bg-amber-400/[0.07] text-amber-300",
  rose: "border-rose-400/30 bg-rose-400/[0.07] text-rose-300",
  sky: "border-sky-400/30 bg-sky-400/[0.07] text-sky-300",
  violet: "border-violet-400/30 bg-violet-400/[0.07] text-violet-300",
};

const MOODS = ["😖", "😕", "😐", "🙂", "🔥"];
const SLEEPS = [5, 6, 6.5, 7, 7.5, 8, 9];

export default function DashboardTab({
  profile, todayPlan, dailyLog, setDailyLog, completedSessions, bodyweights,
  program, history, dailyLogs, dateKey, isToday, onGoTab, kykMenus, kykCompliance,
}) {
  const isTrainDay = todayPlan?.type === "Antrenman";
  const target = calcMacros(profile, isTrainDay);
  const kykCtx = { isTraining: isTrainDay, goal: profile.goal, trendStatus: calorieAdvice(profile, bodyweights).status };
  // KYK "Uydum" toplamı türetilir; işaret kalkınca sayaç kendiliğinden düşer.
  const kykTotals = kykConsumedTotals({ kykMenus, compliance: kykCompliance, dateKey, plan: todayPlan, ctx: kykCtx });
  const consumed = consumedTotals(dailyLog, todayPlan, target, kykTotals);
  const ready = readiness({
    dailyLog, sessions: completedSessions,
    proteinPct: target.protein ? consumed.protein / target.protein : 0,
    waterGoalMl: profile.waterGoalMl, dateKey,
  });
  const streak = useMemo(() => streakCalc(completedSessions, dailyLogs), [completedSessions, dailyLogs]);
  const viewDate = new Date(dateKey + "T12:00:00");
  const todayWorkout = programDayForDate(program, viewDate);
  const next = nextWorkout(program, viewDate);
  const missed = missedCompensation(program, completedSessions);
  const trend = weightTrend(bodyweights, 21);
  const recs = machineRecommendations({
    profile, program, history, sessions: completedSessions, bodyweights,
    dailyLog, readinessScore: ready.score, target, consumed,
  });
  const kykDay = menuForDate(kykMenus, dateKey).day;
  const kykVerdicts = dayVerdicts(kykDay, kykCtx);
  const kykStats = complianceStats(kykCompliance, dateKey);
  const remainingKcal = target.kcal + consumed.burned - consumed.kcal;
  const checked = dailyLog.checkedMeals || [];
  const supps = profile.supplements?.length ? profile.supplements : ["Kreatin (5g)"];
  const suppDone = dailyLog.suppDone || [];
  const toggleMeal = (i) => setDailyLog({ ...dailyLog, checkedMeals: checked.includes(i) ? checked.filter((x) => x !== i) : [...checked, i] });
  const toggleSupp = (name) => setDailyLog({
    ...dailyLog,
    suppDone: suppDone.includes(name) ? suppDone.filter((x) => x !== name) : [...suppDone, name],
    creatine: /kreatin/i.test(name) ? !suppDone.includes(name) : dailyLog.creatine,
  });
  const [hour] = useState(() => new Date().getHours());
  const greeting = hour < 6 ? "Gece vardiyası" : hour < 12 ? "Günaydın" : hour < 18 ? "İyi günler" : "İyi akşamlar";
  const toTarget = Math.max(0, (Number(profile.weight) || 0) - (Number(profile.targetWeight) || 0));
  const barStartKg = Math.max(84, Number(profile.weight) || 0);
  // KYK kapsanan ogunler tikli sayilir (sayac zaten KYK toplamindan geliyor)
  const coveredSet = new Set(consumed.coveredMealIndices || []);
  const doneMealCount = new Set([...checked, ...coveredSet].filter((i) => i >= 0 && i < consumed.mealsList.length)).size;
  // Custom planda da slot eşlemesiyle: "Akşam: …" satırı Uydum'u gösterir
  const kykMealForIndex = (i) => {
    const slot = slotForPlanMeal(consumed.mealsList, i);
    if (slot === "kahvalti") return kykTotals.meals.breakfast;
    if ((slot === "aksam" || slot === "gece") && coveredSet.has(i)) return kykTotals.meals.dinner;
    return null;
  };

  return (
    <div className="space-y-3.5 pb-32">
      {/* Başlık */}
      <div className="flex items-center justify-between pt-1">
        <Logo size={52} className="shrink-0 mr-3 shadow-glow rounded-2xl" />
        <div className="flex-1 min-w-0">
          <p className="label !text-lime">{todayPlan.name} • {todayPlan.type}{profile.deloadMode ? " • Deload" : ""}</p>
          <h1 className="text-[22px] font-extrabold leading-tight">{greeting}, {profile.name}</h1>
          <p className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
            <Clock size={13} className="text-lime" /> {profile.gymName} • {profile.gymTime} • Pazar kapalı
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="card !rounded-2xl px-3 py-2 flex items-center gap-1.5" title="Streak">
            <Flame size={18} className={streak > 0 ? "text-orange-400" : "text-slate-600"} />
            <span className="font-extrabold tabular-nums">{streak}</span>
            <span className="text-[10px] text-slate-400 font-bold">gün</span>
          </div>
          <button onClick={() => onGoTab("ai")} aria-label="PT AI"
            className="min-w-[48px] min-h-[48px] rounded-2xl bg-lime text-oled flex items-center justify-center shadow-glow press">
            <Sparkles size={21} />
          </button>
        </div>
      </div>

      {/* KYK emirleri mini kart */}
      <button onClick={() => onGoTab("nutrition")}
        className="w-full card-lime p-4 flex items-center gap-3 text-left press">
        <ShieldAlert size={22} className="text-lime shrink-0" />
        <span className="flex-1 min-w-0">
          <span className="block font-extrabold text-[14px]">KYK Emirleri</span>
          <span className="block text-[12px] text-slate-300 leading-snug">
            {kykVerdicts.hasMenu
              ? `${isToday ? "Bugün" : "O gün"} emirlerle ~${kykVerdicts.plannedKcal} kcal / ~${kykVerdicts.plannedProtein}g protein.${kykTotals.hasAny ? ` "Uydum" sayaca işlendi: +${kykTotals.kcal} kcal / +${kykTotals.protein}g P (ekler dahil, tahmini).` : " Tatlı yok, kızartma yok."}`
              : `${isToday ? "Bugünün" : "O günün"} menüsü yok. Aylık tabloyu yükle, emirleri çıkarayım.`}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-[11px] font-bold text-slate-400">streak</span>
          <span className="block font-extrabold text-lime tabular-nums">{kykStats.streak} gün</span>
        </span>
        <ChevronRight size={18} className="text-slate-400 shrink-0" />
      </button>

      {/* Hazır oluş */}
      <section className="card p-4">
        <div className="flex items-center gap-4">
          <Ring value={ready.score} max={100} color={ready.color} size={92} stroke={9}>
            <span className="text-[26px] font-extrabold leading-none tabular-nums" style={{ color: ready.color }}>{ready.score}</span>
            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wide mt-0.5">hazır oluş</span>
          </Ring>
          <div className="flex-1 min-w-0">
            <p className="font-extrabold text-[15px]" style={{ color: ready.color }}>{ready.label}</p>
            <p className="text-xs text-slate-300 leading-relaxed mt-1">{ready.advice}</p>
          </div>
        </div>
        <div className="grid grid-cols-5 gap-1.5 mt-3.5">
          {ready.parts.map((p) => (
            <div key={p.key} className="bg-oled/60 border border-line rounded-xl px-1.5 py-2 text-center">
              <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">{p.label}</p>
              <p className="text-xs font-extrabold tabular-nums mt-0.5">{p.pts}<span className="text-slate-500">/{p.max}</span></p>
              <p className="text-[9px] text-slate-500 truncate">{p.value}</p>
            </div>
          ))}
        </div>
        <div className="mt-3.5 space-y-2.5">
          <div className="flex items-center gap-2">
            <Moon size={16} className="text-violet-300 shrink-0" />
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
              {SLEEPS.map((h) => (
                <button key={h} onClick={() => setDailyLog({ ...dailyLog, sleepHours: dailyLog.sleepHours === h ? null : h })}
                  className={`chip !min-h-[40px] tabular-nums ${dailyLog.sleepHours === h ? "!bg-violet-400 !text-oled !border-violet-400 font-extrabold" : ""}`}>
                  {h} sa
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Zap size={16} className="text-amber-300 shrink-0" />
            <div className="flex gap-1.5 flex-1">
              {MOODS.map((m, i) => (
                <button key={i} aria-label={`Mod ${i + 1}`} onClick={() => setDailyLog({ ...dailyLog, mood: i + 1 })}
                  className={`flex-1 min-h-[44px] rounded-2xl border text-lg press ${dailyLog.mood === i + 1 ? "bg-amber-400/20 border-amber-400/60 scale-[1.03]" : "bg-oled/60 border-line opacity-60"}`}>
                  {m}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Makro halkaları */}
      <section className="card-lime p-4">
        <div className="flex items-center justify-around">
          <div className="text-center w-[74px]">
            <p className="text-lg font-extrabold tabular-nums">{consumed.kcal}</p>
            <p className="text-[10px] text-slate-400 font-semibold">tüketilen</p>
          </div>
          <Ring value={consumed.kcal} max={target.kcal + consumed.burned} size={116} stroke={10}>
            <span className={`text-[28px] font-extrabold leading-none tabular-nums ${remainingKcal < 0 ? "text-rose-300" : "text-lime"}`}>
              {Math.abs(remainingKcal)}
            </span>
            <span className="text-[10px] text-slate-300 font-semibold mt-1">{remainingKcal < 0 ? "kcal aştın" : "kcal kaldı"}</span>
          </Ring>
          <div className="text-center w-[74px]">
            <p className="text-lg font-extrabold tabular-nums text-amber-300">+{consumed.burned}</p>
            <p className="text-[10px] text-slate-400 font-semibold">yürüyüş</p>
          </div>
        </div>
        <p className="text-center text-[11px] text-slate-400 mt-2">
          Hedef <b className="text-slate-100 tabular-nums">{target.kcal} kcal</b> • {profile.goal === "cut" ? "Cut" : profile.goal} • {isTrainDay ? "idman günü" : "off gün"}
        </p>
        {(() => {
          const b = dayEntries({ dailyLog, consumed, kykTotals, complianceDay: kykCompliance?.[dateKey] || {} });
          return (
            <button onClick={() => onGoTab("nutrition")}
              className="w-full text-center text-[11px] font-semibold text-slate-400 mt-1.5 tabular-nums press min-h-[32px]">
              Döküm: tikler {b.parts.tickKcal} + Uydum {b.parts.uydumKcal} + ekstralar {b.parts.extraKcal} = {b.totalKcal} kcal
              <span className="text-sky-300"> • kayıtları gör/düzelt</span>
            </button>
          );
        })()}
        <div className="grid grid-cols-4 gap-2 mt-4 pt-4 border-t border-white/[0.07]">
          {[
            ["Protein", consumed.protein, target.protein, "#38BDF8"],
            ["Karb", consumed.carb, target.carb, "#A3E635"],
            ["Yağ", consumed.fat, target.fat, "#FBBF24"],
            ["Su", Math.round((dailyLog.water || 0) / 100) / 10, Math.round(profile.waterGoalMl / 100) / 10, "#22D3EE"],
          ].map(([label, val, max, color]) => (
            <div key={label} className="flex flex-col items-center">
              <Ring value={val} max={max} color={color} size={62} stroke={6}>
                <span className="text-xs font-extrabold leading-none tabular-nums">{val}</span>
                <span className="text-[9px] text-slate-400 tabular-nums">/{max}{label === "Su" ? "L" : "g"}</span>
              </Ring>
              <span className="text-[10px] font-semibold text-slate-300 mt-1.5">{label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Bugünün idmanı */}
      <section className="card p-4">
        <SectionTitle icon={Dumbbell} right={
          <span className="text-[11px] font-bold text-slate-400 tabular-nums">bu hafta {missed.doneThisWeek}/4</span>
        }>
          {todayWorkout ? (isToday ? "Bugünün İdmanı" : "O Günün İdmanı") : (isToday ? "Bugün Off" : "O Gün Off")}
        </SectionTitle>
        {todayWorkout ? (
          <>
            <div className="flex items-center justify-between mt-2.5">
              <div>
                <p className="font-extrabold">{todayWorkout.code} — {todayWorkout.title}</p>
                <p className="text-xs text-slate-400 mt-0.5">{todayWorkout.exercises.length} egzersiz • {profile.gymTime} • {profile.gymName}</p>
              </div>
              <span className="text-[11px] font-extrabold px-2.5 py-1.5 rounded-full bg-lime/15 text-lime border border-lime/30">
                {completedSessions.some((s) => s.date === dateKey && s.dayId === todayWorkout.id) ? "✓ Yapıldı" : "Planlı"}
              </span>
            </div>
            <button onClick={() => onGoTab("workout")} className="btn-primary mt-3.5">
              <Dumbbell size={19} /> İdmana Başla
            </button>
          </>
        ) : (
          <>
            <p className="text-sm text-slate-300 mt-2 leading-relaxed">
              Toparlanma günü. {next ? <>Sıradaki: <b className="text-lime">{next.weekdayName} {next.day.code}</b> — {next.day.title}.</> : null}
              {" "}20-25 dk yürüyüş + protein + uyku = makina bakımı.
            </p>
            <button onClick={() => onGoTab("workout")} className="btn-ghost mt-3.5 w-full">
              Programı Gör <ChevronRight size={17} />
            </button>
          </>
        )}
      </section>

      {/* Makina önerileri */}
      {recs.length > 0 && (
        <section className="space-y-2">
          <SectionTitle icon={Zap}>Makina Önerileri</SectionTitle>
          {recs.map((r, i) => (
            <button key={i} onClick={() => onGoTab(r.tab)}
              className={`w-full text-left rounded-3xl border p-4 press ${TONE[r.tone] || TONE.lime}`}>
              <p className="font-extrabold text-sm">{r.title}</p>
              <p className="text-xs text-slate-200 leading-relaxed mt-1">{r.text}</p>
            </button>
          ))}
        </section>
      )}

      {/* Kilo trendi */}
      <section className="card p-4">
        <SectionTitle icon={trend.slopePerWeek !== null && trend.slopePerWeek < 0 ? TrendingDown : TrendingUp}
          right={<span className="text-[11px] font-bold text-slate-400">hedef {profile.targetWeight} kg</span>}>
          Kilo Trendi
        </SectionTitle>
        <div className="flex items-end justify-between mt-2">
          <p className="text-[26px] font-extrabold leading-none tabular-nums">
            {profile.weight}<span className="text-sm text-slate-400"> kg</span>
          </p>
          <p className="text-xs text-slate-300 text-right">
            {trend.slopePerWeek !== null
              ? <><b className={trend.slopePerWeek < 0 ? "text-lime" : "text-amber-300"}>{trend.slopePerWeek > 0 ? "+" : ""}{trend.slopePerWeek.toFixed(2)} kg/hafta</b><br /><span className="text-slate-500">son {trend.spanDays} gün eğimi</span></>
              : <span className="text-slate-500">eğim için tartılmaya devam</span>}
          </p>
        </div>
        <div className="mt-2">
          <Sparkline points={[...bodyweights].sort((a, b) => a.date.localeCompare(b.date)).slice(-14)} targetKg={Number(profile.targetWeight)} />
        </div>
        <div className="mt-2">
          <div className="flex justify-between text-[11px] font-semibold text-slate-400 mb-1.5">
            <span>{profile.weight} kg</span>
            <span className="text-lime">{toTarget > 0 ? `${toTarget.toFixed(1)} kg kaldı` : "Hedefe ulaştın 🎯"}</span>
            <span>{profile.targetWeight} kg</span>
          </div>
          <Bar value={Math.max(0, barStartKg - Number(profile.weight))} max={Math.max(1, barStartKg - Number(profile.targetWeight))} />
        </div>
      </section>

      {/* Öğünler */}
      <section className="card p-4 space-y-2">
        <SectionTitle icon={CheckCircle2} right={
          <span className="text-[11px] font-bold text-lime tabular-nums">{doneMealCount}/{consumed.mealsList.length}</span>
        }>
          Öğünler{dailyLog.customMeals?.length ? <span className="text-[10px] text-lime font-bold ml-1.5">PT AI planı</span> : null}
        </SectionTitle>
        {consumed.mealsList.map((m, i) => {
          const kykMeal = kykMealForIndex(i);
          const done = checked.includes(i) || !!kykMeal;
          return (
            <button key={i} onClick={() => toggleMeal(i)}
              className={`w-full min-h-[56px] text-left p-3 rounded-2xl text-[13px] flex items-start gap-2.5 border press ${done ? "bg-lime/10 border-lime/35 text-lime" : "bg-oled/60 border-line text-slate-200"}`}>
              <CheckCircle2 size={20} className={`shrink-0 mt-0.5 ${done ? "text-lime" : "text-slate-600"}`} />
              <span className="flex-1 leading-snug">
                <b>{i + 1}. Öğün:</b> {m}
                {kykMeal
                  ? <span className="ml-1.5 text-[10px] font-extrabold bg-lime text-oled px-1.5 py-0.5 rounded-md align-middle">KYK UYDUM ✓</span>
                  : null}
                <span className="block text-[11px] text-slate-400 mt-1 tabular-nums">
                  {kykMeal
                    ? `KYK emirlerinden sayıldı: ~${kykMeal.kcal} kcal • ${kykMeal.protein}g P • ${kykMeal.carb}g K • ${kykMeal.fat}g Y (tahmini)`
                    : `~${consumed.perMeal.kcal} kcal • ${consumed.perMeal.protein}g P • ${consumed.perMeal.carb}g K • ${consumed.perMeal.fat}g Y`}
                </span>
              </span>
            </button>
          );
        })}
        <button onClick={() => onGoTab("nutrition")} className="btn-ghost w-full !min-h-[48px]">
          Yemek Ekle / Barkod Tara <ChevronRight size={17} />
        </button>
      </section>

      {/* Su + takviye + yürüyüş */}
      <section className="grid grid-cols-2 gap-3">
        <div className="card p-4">
          <p className="label flex items-center gap-1.5"><Droplets size={14} className="text-sky-400" /> Su</p>
          <p className="text-xl font-extrabold tabular-nums mt-1.5">
            {((dailyLog.water || 0) / 1000).toFixed(2)}<span className="text-xs text-slate-400"> / {(profile.waterGoalMl / 1000).toFixed(2)}L</span>
          </p>
          <div className="mt-2"><Bar value={dailyLog.water || 0} max={profile.waterGoalMl} color="#38BDF8" /></div>
          <div className="grid grid-cols-3 gap-1.5 mt-3">
            {[250, 500, 750].map((ml) => (
              <button key={ml} onClick={() => setDailyLog({ ...dailyLog, water: Math.min(8000, (dailyLog.water || 0) + ml) })}
                className="min-h-[48px] rounded-xl bg-sky-500/15 border border-sky-400/25 text-sky-300 text-xs font-extrabold press tabular-nums">
                +{ml}
              </button>
            ))}
          </div>
          {(dailyLog.water || 0) > 0 && (
            <button onClick={() => setDailyLog({ ...dailyLog, water: Math.max(0, (dailyLog.water || 0) - 250) })}
              className="w-full min-h-[40px] mt-1.5 text-[11px] font-bold text-slate-500 press">−250 geri al</button>
          )}
        </div>
        <div className="card p-4 space-y-2">
          <p className="label flex items-center gap-1.5"><Pill size={14} className="text-violet-300" /> Takviye & Kardiyo</p>
          {supps.map((s) => (
            <button key={s} onClick={() => toggleSupp(s)}
              className={`w-full min-h-[48px] px-3 rounded-xl text-xs font-bold flex items-center justify-between gap-2 border press ${suppDone.includes(s) ? "bg-lime/15 border-lime/40 text-lime" : "bg-oled/60 border-line text-slate-300"}`}>
              <span className="truncate text-left">{s}</span>
              <CheckCircle2 size={17} className="shrink-0" />
            </button>
          ))}
          <button onClick={() => setDailyLog({ ...dailyLog, cardio: !dailyLog.cardio })}
            className={`w-full min-h-[48px] px-3 rounded-xl text-xs font-bold flex items-center justify-between gap-2 border press ${dailyLog.cardio ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-300" : "bg-oled/60 border-line text-slate-300"}`}>
            <span className="flex items-center gap-1.5"><Footprints size={16} /> 25 dk yürüyüş</span>
            <span className="tabular-nums">+180</span>
          </button>
        </div>
      </section>

      {!isToday && <p className="text-center text-[11px] text-slate-500">Geçmiş/gelecek günü görüntülüyorsun; değişiklikler bu güne işlenir.</p>}
    </div>
  );
}
