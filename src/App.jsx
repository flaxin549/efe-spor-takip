import { useState, useEffect } from "react";
import { Home, Dumbbell, Sparkles, Utensils, Settings } from "lucide-react";
import { DEFAULT_PROFILE, INITIAL_PROGRAM, INITIAL_BODYWEIGHTS } from "./data/programData";
import { INITIAL_MARKET, MEAL_PLAN } from "./data/nutritionData";
import { loadData, saveData } from "./utils/storage";
import DashboardTab from "./components/DashboardTab";
import WorkoutTab from "./components/WorkoutTab";
import PTAITab from "./components/PTAITab";
import NutritionTab from "./components/NutritionTab";
import SettingsTab from "./components/SettingsTab";

export default function App() {
  const [tab, setTab] = useState("home");
  const [loaded, setLoaded] = useState(false);
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const [program, setProgram] = useState(INITIAL_PROGRAM);
  const [history, setHistory] = useState({});
  const [completedSessions, setCompletedSessions] = useState([]);
  const [bodyweights, setBodyweights] = useState(INITIAL_BODYWEIGHTS);
  const [market, setMarket] = useState(INITIAL_MARKET);
  const [dailyLog, setDailyLog] = useState({ water: 0, creatine: false, cardio: false, mood: 4, checkedMeals: [], extraFoods: [], prepDone: [] });
  const [messages, setMessages] = useState([{ role: "ai", text: "Selam Efe! Ben PT AI. 84 kg → 78 kg cut hedefin, BİM bütçen ve TRAIN HUB GYM (Pazar kapalı) saatlerin bende kayıtlı. Bugün nasıl hissediyorsun?" }]);

  const todayPlan = MEAL_PLAN[new Date().getDay()] || MEAL_PLAN[1];

  useEffect(() => {
    (async () => {
      setProfile(await loadData("efe_profile", DEFAULT_PROFILE));
      setProgram(await loadData("efe_program", INITIAL_PROGRAM));
      setHistory(await loadData("efe_history", {}));
      setCompletedSessions(await loadData("efe_sessions", []));
      setBodyweights(await loadData("efe_bw", INITIAL_BODYWEIGHTS));
      setMarket(await loadData("efe_market", INITIAL_MARKET));
      const todayKey = "efe_daily_" + new Date().toISOString().slice(0, 10);
      setDailyLog(await loadData(todayKey, { water: 0, creatine: false, cardio: false, mood: 4, checkedMeals: [], extraFoods: [], prepDone: [] }));
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    saveData("efe_profile", profile);
    saveData("efe_program", program);
    saveData("efe_history", history);
    saveData("efe_sessions", completedSessions);
    saveData("efe_bw", bodyweights);
    saveData("efe_market", market);
    saveData("efe_daily_" + new Date().toISOString().slice(0, 10), dailyLog);
  }, [loaded, profile, program, history, completedSessions, bodyweights, market, dailyLog]);

  const exportBackup = () => {
    const data = { version: "efe-v1", exportedAt: new Date().toISOString(), profile, program, history, completedSessions, bodyweights, market };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `efe-spor-yedek-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  const importBackup = (d) => {
    if (d.program) setProgram(d.program);
    if (d.history) setHistory(d.history);
    if (d.completedSessions) setCompletedSessions(d.completedSessions);
    if (d.bodyweights) setBodyweights(d.bodyweights);
    if (d.market) setMarket(d.market);
    if (d.profile) setProfile({ ...profile, ...d.profile });
  };

  const nav = [
    ["home", "Ana", Home],
    ["workout", "İdman", Dumbbell],
    ["ai", "PT AI", Sparkles],
    ["nutrition", "Besin", Utensils],
    ["settings", "Ayar", Settings],
  ];

  return (
    <div className="min-h-screen bg-oled text-slate-100 max-w-md mx-auto px-4 pt-4">
      {tab === "home" && <DashboardTab profile={profile} todayPlan={todayPlan} dailyLog={dailyLog} setDailyLog={setDailyLog} completedSessions={completedSessions} onGoWorkout={() => setTab("workout")} onGoPTAI={() => setTab("ai")} />}
      {tab === "workout" && <WorkoutTab profile={profile} program={program} setProgram={setProgram} history={history} setHistory={setHistory} completedSessions={completedSessions} setCompletedSessions={setCompletedSessions} />}
      {tab === "ai" && <PTAITab profile={profile} todayPlan={todayPlan} dailyLog={dailyLog} setDailyLog={setDailyLog} market={market} messages={messages} setMessages={setMessages} />}
      {tab === "nutrition" && <NutritionTab todayPlan={todayPlan} dailyLog={dailyLog} setDailyLog={setDailyLog} market={market} setMarket={setMarket} />}
      {tab === "settings" && <SettingsTab profile={profile} setProfile={setProfile} bodyweights={bodyweights} setBodyweights={setBodyweights} exportBackup={exportBackup} importBackup={importBackup} />}

      <nav className="fixed bottom-0 left-0 right-0 max-w-md mx-auto glass border-t border-white/10 px-2 py-2 flex justify-around z-30">
        {nav.map(([id, label, Icon]) => (
          <button key={id} onClick={() => setTab(id)} className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-2xl transition ${tab === id ? "text-lime" : "text-slate-400"}`}>
            <Icon className="w-5 h-5" />
            <span className="text-[10px] font-semibold">{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
