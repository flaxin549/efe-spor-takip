import { exportBackupFile } from "./utils/backup";
import { useState, useEffect } from "react";
import { Home, Dumbbell, Sparkles, Utensils, Settings, ChevronLeft, ChevronRight, Undo2 } from "lucide-react";
import { DEFAULT_PROFILE, INITIAL_PROGRAM, INITIAL_BODYWEIGHTS } from "./data/programData";
import { INITIAL_MARKET, MEAL_PLAN } from "./data/nutritionData";
import { INITIAL_HISTORY, INITIAL_SESSIONS } from "./data/historySeed";
import { loadData, saveData, calcMacros, localDateKey } from "./utils/storage";
import DashboardTab from "./components/DashboardTab";
import WorkoutTab from "./components/WorkoutTab";
import PTAITab from "./components/PTAITab";
import NutritionTab from "./components/NutritionTab";
import SettingsTab from "./components/SettingsTab";

const EMPTY_DAY = { water: 0, creatine: false, cardio: false, mood: 4, checkedMeals: [], extraFoods: [], prepDone: [], suppDone: [] };

export default function App() {
  const [tab, setTab] = useState("home");
  const [loaded, setLoaded] = useState(false);
  const [dailyLoadedKey, setDailyLoadedKey] = useState(null);
  const [dayOffset, setDayOffset] = useState(0);
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const [program, setProgram] = useState(INITIAL_PROGRAM);
  const [history, setHistory] = useState(INITIAL_HISTORY);
  const [completedSessions, setCompletedSessions] = useState(INITIAL_SESSIONS);
  const [bodyweights, setBodyweights] = useState(INITIAL_BODYWEIGHTS);
  const [market, setMarket] = useState(INITIAL_MARKET);
  const [dailyLog, setDailyLog] = useState(EMPTY_DAY);
  const [undoState, setUndoState] = useState(null);
  const [weekDelta, setWeekDelta] = useState(0);
  const [messages, setMessages] = useState([{ role: "ai", text: "Selam Efe! Ben PT AI. 84 → 78 kg cut hedefin, BİM bütçen ve TRAIN HUB (Pazar kapalı) saatlerin bende kayıtlı. Bugün nasıl hissediyorsun?" }]);

  const activeDate = new Date(Date.now() + dayOffset * 86400000);
  const dateKey = localDateKey(activeDate);
  const todayPlan = MEAL_PLAN[activeDate.getDay()] || MEAL_PLAN[1];

  useEffect(() => {
    (async () => {
      setProfile(await loadData("efe_profile", DEFAULT_PROFILE));
      setProgram(await loadData("efe_program", INITIAL_PROGRAM));
      const savedHist = await loadData("efe_history", {});
      setHistory(Object.keys(savedHist || {}).length ? { ...INITIAL_HISTORY, ...savedHist } : INITIAL_HISTORY);
      const savedSess = await loadData("efe_sessions", []);
      setCompletedSessions(savedSess?.length ? savedSess : INITIAL_SESSIONS);
      setBodyweights(await loadData("efe_bw", INITIAL_BODYWEIGHTS));
      setMarket(await loadData("efe_market", INITIAL_MARKET));
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    (async () => {
      setDailyLog(await loadData("efe_daily_" + dateKey, EMPTY_DAY));
      setDailyLoadedKey(dateKey);
      let delta = 0;
      for (let i = 1; i <= 6; i++) {
        const d = new Date(Date.now() - i * 86400000);
        const log = await loadData("efe_daily_" + localDateKey(d), null);
        if (!log) continue;
        const plan = MEAL_PLAN[d.getDay()] || MEAL_PLAN[1];
        const target = calcMacros(profile, plan.type === "Antrenman").kcal;
        const used = (log.checkedMeals?.length || 0) * Math.round(plan.kcal / 4) + (log.extraFoods || []).reduce((s, f) => s + (f.kcal || 0), 0);
        if (used > 0) delta += used - target;
      }
      setWeekDelta(delta);
    })();
  }, [loaded, dateKey]);

  useEffect(() => {
    if (!loaded) return;
    saveData("efe_profile", profile);
    saveData("efe_program", program);
    saveData("efe_history", history);
    saveData("efe_sessions", completedSessions);
    saveData("efe_bw", bodyweights);
    saveData("efe_market", market);
    if (dailyLoadedKey === dateKey) {
      saveData("efe_daily_" + dateKey, dailyLog);
      loadData("efe_daily_index", []).then((idx) => {
        if (!idx.includes(dateKey)) saveData("efe_daily_index", [...idx, dateKey].slice(-120));
      });
    }
    saveData("efe_auto_snapshot", { date: new Date().toISOString(), completedSessions, history, bodyweights, market });
  }, [loaded, profile, program, history, completedSessions, bodyweights, market, dailyLog, dateKey, dailyLoadedKey]);

  const copyYesterday = async () => {
    const y = localDateKey(new Date(Date.now() + (dayOffset - 1) * 86400000));
    const yl = await loadData("efe_daily_" + y, null);
    if (!yl) return;
    updateDaily({ ...dailyLog, extraFoods: [...(dailyLog.extraFoods || []), ...(yl.extraFoods || [])], customMeals: yl.customMeals || dailyLog.customMeals });
  };
  const updateDaily = (next) => {
    setUndoState(dailyLog);
    setDailyLog(next);
    setTimeout(() => setUndoState(null), 5000);
  };

  const exportBackup = async () => {
    const { apiKey, ...safeProfile } = profile; // API anahtarı yedeğe ASLA girmez
    const idx = await loadData("efe_daily_index", []);
    const dailyLogs = {};
    for (const k of idx) dailyLogs[k] = await loadData("efe_daily_" + k, null);
    const data = { version: "efe-v3", exportedAt: new Date().toISOString(), profile: safeProfile, program, history, completedSessions, bodyweights, market, dailyLogs };
    exportBackupFile(data);
  };

  const importBackup = async (d) => {
    if (!d || typeof d !== "object" || !String(d.version || "").startsWith("efe-")) throw new Error("Geçersiz yedek");
    if (Array.isArray(d.program)) setProgram(d.program);
    if (d.history && typeof d.history === "object") setHistory(d.history);
    if (Array.isArray(d.completedSessions)) setCompletedSessions(d.completedSessions);
    if (Array.isArray(d.bodyweights)) setBodyweights(d.bodyweights);
    if (Array.isArray(d.market)) setMarket(d.market);
    if (d.profile && typeof d.profile === "object") { const { apiKey, ...rest } = d.profile; setProfile({ ...profile, ...rest }); }
    if (d.dailyLogs && typeof d.dailyLogs === "object") {
      const keys = Object.keys(d.dailyLogs).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k));
      for (const k of keys) await saveData("efe_daily_" + k, d.dailyLogs[k]);
      await saveData("efe_daily_index", keys.slice(-120));
      if (d.dailyLogs[dateKey]) setDailyLog(d.dailyLogs[dateKey]);
    }
  };

  const nav = [["home", "Ana", Home], ["workout", "İdman", Dumbbell], ["ai", "PT AI", Sparkles], ["nutrition", "Besin", Utensils], ["settings", "Ayar", Settings]];
  const dateLabel = dayOffset === 0 ? "Bugün" : dayOffset === -1 ? "Dün" : dayOffset === 1 ? "Yarın" : dateKey;

  return (
    <div className="min-h-screen bg-oled text-slate-100 max-w-md mx-auto px-4 pt-2">
      {(tab === "home" || tab === "nutrition") && (
        <div className="space-y-2 mb-3">
          <div className="glass rounded-2xl px-3 py-1.5 flex items-center justify-between text-xs font-bold">
            <button onClick={() => setDayOffset(dayOffset - 1)} className="p-1 text-slate-300"><ChevronLeft className="w-4 h-4" /></button>
            <button onClick={() => setDayOffset(0)} className="text-lime">{dateLabel} • {dateKey}</button>
            <button onClick={() => setDayOffset(dayOffset + 1)} className="p-1 text-slate-300"><ChevronRight className="w-4 h-4" /></button>
          </div>
          {weekDelta !== 0 && (
            <div className={`rounded-xl px-3 py-1.5 text-[11px] flex justify-between border ${weekDelta > 0 ? "bg-amber-500/15 border-amber-400/30 text-amber-200" : "bg-emerald-500/15 border-emerald-400/30 text-emerald-200"}`}>
              <span>Haftalık Kalori Havuzu</span>
              <b>{weekDelta > 0 ? `+${weekDelta} kcal (kıs: ~${Math.round(weekDelta / 2)}/gün)` : `${weekDelta} kcal açıkta`}</b>
            </div>
          )}
        </div>
      )}

      {tab === "home" && <DashboardTab profile={profile} todayPlan={todayPlan} dailyLog={dailyLog} setDailyLog={updateDaily} completedSessions={completedSessions} market={market} onGoWorkout={() => setTab("workout")} onGoPTAI={() => setTab("ai")} />}
      {tab === "workout" && <WorkoutTab profile={profile} program={program} setProgram={setProgram} history={history} setHistory={setHistory} completedSessions={completedSessions} setCompletedSessions={setCompletedSessions} />}
      <div className={tab === "ai" ? "" : "hidden"}><PTAITab profile={profile} setProfile={setProfile} bodyweights={bodyweights} setBodyweights={setBodyweights} todayPlan={todayPlan} dailyLog={dailyLog} setDailyLog={updateDaily} market={market} messages={messages} setMessages={setMessages} /></div>
      {tab === "nutrition" && <NutritionTab todayPlan={todayPlan} dailyLog={dailyLog} setDailyLog={updateDaily} market={market} setMarket={setMarket} onCopyYesterday={copyYesterday} />}
      {tab === "settings" && <SettingsTab profile={profile} setProfile={setProfile} bodyweights={bodyweights} setBodyweights={setBodyweights} exportBackup={exportBackup} importBackup={importBackup} />}

      {undoState && (
        <button onClick={() => { setDailyLog(undoState); setUndoState(null); }} className="fixed bottom-20 left-1/2 -translate-x-1/2 bg-card2 border border-lime/50 text-lime text-xs font-bold px-4 py-2 rounded-full flex items-center gap-1.5 shadow-lg z-40">
          <Undo2 className="w-3.5 h-3.5" /> Geri Al (5 sn)
        </button>
      )}

      <nav className="fixed bottom-0 left-0 right-0 max-w-md mx-auto glass border-t border-white/10 px-2 py-2 flex justify-around z-30">
        {nav.map(([id, label, Icon]) => (
          <button key={id} onClick={() => setTab(id)} className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-2xl transition ${tab === id ? "text-lime" : "text-slate-400"}`}>
            <Icon className="w-5 h-5" /><span className="text-[10px] font-semibold">{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
