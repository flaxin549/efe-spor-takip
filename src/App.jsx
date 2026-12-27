import { useState, useEffect, useMemo, useRef } from "react";
import { Home, Dumbbell, Sparkles, Utensils, Settings, ChevronLeft, ChevronRight, Undo2, ShoppingCart, X } from "lucide-react";
import { DEFAULT_PROFILE, INITIAL_PROGRAM, INITIAL_BODYWEIGHTS } from "./data/programData";
import { INITIAL_MARKET, MEAL_PLAN, applyReceiptPrices20261227 } from "./data/nutritionData";
import { INITIAL_HISTORY, INITIAL_SESSIONS } from "./data/historySeed";
import { loadData, saveData, calcMacros, localDateKey } from "./utils/storage";
import { exportBackupFile } from "./utils/backup";
import DashboardTab from "./components/DashboardTab";
import WorkoutTab from "./components/WorkoutTab";
import PTAITab from "./components/PTAITab";
import NutritionTab from "./components/NutritionTab";
import SettingsTab from "./components/SettingsTab";
import MarketTab from "./components/MarketTab";
import Logo from "./components/Logo";
import { effectiveProgram, modeBanner, applyLifeModePatch, modeOf } from "./utils/modes";

export const EMPTY_DAY = {
  water: 0, creatine: false, cardio: false, mood: 4, sleepHours: null,
  checkedMeals: [], extraFoods: [], prepDone: [], suppDone: [],
};
const normalizeDay = (log) => ({ ...EMPTY_DAY, ...(log || {}) });
const GREETING = { role: "ai", text: "Selam Efe. Ben PT AI — programın, makroların, KYK + BİM düzenin ve finaller bende. Ne yedin, ne içtin, bugün nasıl hissediyorsun? Yaz, ben işleyeyim." };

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
  const [kykMenus, setKykMenus] = useState({ days: {}, months: {} });
  const [kykCompliance, setKykCompliance] = useState({});
  const [dailyLog, setDailyLog] = useState(EMPTY_DAY);
  const [dailyLogs, setDailyLogs] = useState({}); // son 21 gün: { "YYYY-MM-DD": log }
  const [undoState, setUndoState] = useState(null);
  const [messages, setMessages] = useState([GREETING]);
  const [kbOpen, setKbOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const undoTimer = useRef(null);

  const activeDate = useMemo(() => new Date(Date.now() + dayOffset * 86400000), [dayOffset]);
  const dateKey = localDateKey(activeDate);
  const todayPlan = MEAL_PLAN[activeDate.getDay()] || MEAL_PLAN[1];

  useEffect(() => {
    (async () => {
      const savedProfile = await loadData("efe_profile", null);
      setProfile({ ...DEFAULT_PROFILE, ...(savedProfile || {}) });
      setProgram(await loadData("efe_program", INITIAL_PROGRAM));
      const savedHist = await loadData("efe_history", {});
      setHistory(savedHist && Object.keys(savedHist).length ? { ...INITIAL_HISTORY, ...savedHist } : INITIAL_HISTORY);
      const savedSess = await loadData("efe_sessions", []);
      setCompletedSessions(savedSess?.length ? savedSess : INITIAL_SESSIONS);
      setBodyweights(await loadData("efe_bw", INITIAL_BODYWEIGHTS));
      const savedMarket = await loadData("efe_market", INITIAL_MARKET);
      const receiptDone = await loadData("efe_market_receipt_20261227", false);
      if (receiptDone) {
        setMarket(savedMarket);
      } else {
        setMarket(applyReceiptPrices20261227(savedMarket));
        saveData("efe_market_receipt_20261227", true);
      }
      setKykMenus(await loadData("efe_kyk_menus", { days: {}, months: {} }));
      setKykCompliance(await loadData("efe_kyk_compliance", {}));
      const savedMsgs = await loadData("efe_pt_messages", null);
      if (Array.isArray(savedMsgs) && savedMsgs.length) setMessages(savedMsgs.slice(-40));
      const logs = {};
      for (let i = 0; i < 21; i++) {
        const k = localDateKey(new Date(Date.now() - i * 86400000));
        const log = await loadData("efe_daily_" + k, null);
        if (log) logs[k] = normalizeDay(log);
      }
      setDailyLogs(logs);
      setLoaded(true);
    })();
  }, []);

  // Klavye: alt navigasyonu gizle, odaklanan alanı görünür tut
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => setKbOpen(window.innerHeight - vv.height > 150);
    vv.addEventListener("resize", onResize);
    const onFocus = (e) => {
      if (/INPUT|TEXTAREA/.test(e.target?.tagName || "")) {
        setTimeout(() => e.target.scrollIntoView({ block: "center", behavior: "smooth" }), 250);
      }
    };
    document.addEventListener("focusin", onFocus);
    return () => { vv.removeEventListener("resize", onResize); document.removeEventListener("focusin", onFocus); };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    (async () => {
      setDailyLog(normalizeDay(await loadData("efe_daily_" + dateKey, EMPTY_DAY)));
      setDailyLoadedKey(dateKey);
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
    saveData("efe_kyk_menus", kykMenus);
    saveData("efe_kyk_compliance", kykCompliance);
    saveData("efe_pt_messages", messages.slice(-40));
    if (dailyLoadedKey === dateKey) {
      saveData("efe_daily_" + dateKey, dailyLog);
      setDailyLogs((prev) => (prev[dateKey] === dailyLog ? prev : { ...prev, [dateKey]: dailyLog }));
      loadData("efe_daily_index", []).then((idx) => {
        if (Array.isArray(idx) && !idx.includes(dateKey)) saveData("efe_daily_index", [...idx, dateKey].slice(-180));
      });
    }
  }, [loaded, profile, program, history, completedSessions, bodyweights, market, kykMenus, kykCompliance, messages, dailyLog, dateKey, dailyLoadedKey]);

  const updateDaily = (next) => {
    setUndoState(dailyLog);
    setDailyLog(normalizeDay(next));
    clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndoState(null), 6000);
  };

  const copyYesterday = async () => {
    const y = localDateKey(new Date(Date.now() + (dayOffset - 1) * 86400000));
    const yl = dailyLogs[y] || (await loadData("efe_daily_" + y, null));
    if (!yl) return;
    updateDaily({ ...dailyLog, extraFoods: [...(dailyLog.extraFoods || []), ...(yl.extraFoods || [])] });
  };

  const exportBackup = async () => {
    const { apiKey: _omit, ...safeProfile } = profile; // API anahtarı yedeğe ASLA girmez
    const idx = await loadData("efe_daily_index", []);
    const logs = {};
    for (const k of Array.isArray(idx) ? idx : []) logs[k] = await loadData("efe_daily_" + k, null);
    Object.assign(logs, dailyLogs);
    exportBackupFile({
      version: "efe-v5", exportedAt: new Date().toISOString(),
      profile: safeProfile, program, history, completedSessions, bodyweights, market, dailyLogs: logs,
      kykMenus, kykCompliance,
    });
  };

  const importBackup = async (d) => {
    if (!d || typeof d !== "object" || !String(d.version || "").startsWith("efe-")) throw new Error("Geçersiz yedek");
    if (Array.isArray(d.program) && d.program.length) setProgram(d.program);
    if (d.history && typeof d.history === "object") setHistory(d.history);
    if (Array.isArray(d.completedSessions)) setCompletedSessions(d.completedSessions);
    if (Array.isArray(d.bodyweights)) setBodyweights(d.bodyweights);
    if (Array.isArray(d.market)) setMarket(d.market);
    if (d.kykMenus && typeof d.kykMenus === "object") setKykMenus({ days: d.kykMenus.days || {}, months: d.kykMenus.months || {} });
    if (d.kykCompliance && typeof d.kykCompliance === "object") setKykCompliance(d.kykCompliance);
    if (d.profile && typeof d.profile === "object") {
      const { apiKey: _omit, ...rest } = d.profile;
      setProfile((p) => ({ ...p, ...rest })); // mevcut anahtar korunur
    }
    if (d.dailyLogs && typeof d.dailyLogs === "object") {
      const keys = Object.keys(d.dailyLogs).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k));
      for (const k of keys) await saveData("efe_daily_" + k, normalizeDay(d.dailyLogs[k]));
      await saveData("efe_daily_index", keys.slice(-180));
      setDailyLogs((prev) => ({ ...prev, ...Object.fromEntries(keys.map((k) => [k, normalizeDay(d.dailyLogs[k])])) }));
      if (d.dailyLogs[dateKey]) setDailyLog(normalizeDay(d.dailyLogs[dateKey]));
    }
  };

  const effProgram = useMemo(() => effectiveProgram(profile, program), [profile, program]);
  const applyLifeMode = (patch) => {
    setProfile((prev) => applyLifeModePatch(prev, patch));
    setBannerDismissed(false);
  };
  useEffect(() => {
    if (!loaded) return;
    const m = modeOf(profile);
    if ((m === "ara" || m === "hasta") && profile.lifeModeUntil && profile.lifeModeUntil < localDateKey()) {
      applyLifeMode({ mode: "donus", note: "Ara bitti, kademeli dönüş" });
    }
    if (m === "donus" && profile.lifeModeUntil && profile.lifeModeUntil < localDateKey()) {
      applyLifeMode({ mode: "normal" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, profile.lifeMode, profile.lifeModeUntil]);

  const weekDelta = useMemo(() => {
    let delta = 0;
    for (let i = 1; i <= 6; i++) {
      const d = new Date(Date.now() - i * 86400000);
      const log = dailyLogs[localDateKey(d)];
      if (!log) continue;
      const plan = MEAL_PLAN[d.getDay()] || MEAL_PLAN[1];
      const target = calcMacros(profile, plan.type === "Antrenman").kcal;
      const used = (log.checkedMeals?.length || 0) * Math.round(plan.kcal / Math.max(1, plan.meals.length))
        + (log.extraFoods || []).reduce((s, f) => s + (Number(f.kcal) || 0), 0);
      if (used > 0) delta += used - target;
    }
    return delta;
  }, [dailyLogs, profile]);

  const nav = [
    ["home", "Ana", Home], ["workout", "İdman", Dumbbell], ["ai", "PT AI", Sparkles],
    ["nutrition", "Besin", Utensils], ["market", "Market", ShoppingCart], ["settings", "Ayar", Settings],
  ];
  const banner = modeBanner(profile);
  const dateLabel = dayOffset === 0 ? "Bugün" : dayOffset === -1 ? "Dün" : dayOffset === 1 ? "Yarın"
    : activeDate.toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "short" });

  if (!loaded) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3">
        <div className="animate-pulse"><Logo size={72} /></div>
        <p className="text-sm font-bold text-slate-300">Makina yükleniyor…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen max-w-md mx-auto px-4 pb-28">
      {(tab === "home" || tab === "nutrition") && (
        <div className="space-y-2 mb-3 animate-fade-up">
          <div className="card !rounded-2xl px-1.5 py-1 flex items-center justify-between">
            <button aria-label="Önceki gün" onClick={() => setDayOffset(dayOffset - 1)}
              className="min-w-[48px] min-h-[44px] flex items-center justify-center text-slate-300 press"><ChevronLeft size={20} /></button>
            <button onClick={() => setDayOffset(0)} className="text-sm font-extrabold press">
              <span className="text-lime">{dateLabel}</span>
              <span className="text-slate-400 font-semibold"> • {todayPlan.name} • {todayPlan.type}</span>
            </button>
            <button aria-label="Sonraki gün" onClick={() => setDayOffset(dayOffset + 1)}
              className="min-w-[48px] min-h-[44px] flex items-center justify-center text-slate-300 press"><ChevronRight size={20} /></button>
          </div>
          {weekDelta !== 0 && (
            <div className={`rounded-2xl px-3.5 py-2.5 text-xs flex justify-between border ${weekDelta > 0 ? "bg-amber-500/10 border-amber-400/30 text-amber-200" : "bg-lime/10 border-lime/30 text-lime"}`}>
              <span className="font-semibold">Haftalık kalori havuzu</span>
              <b className="tabular-nums">{weekDelta > 0 ? `+${weekDelta} kcal (günde ~${Math.round(weekDelta / 2)} kıs)` : `${weekDelta} kcal açıkta`}</b>
            </div>
          )}
        </div>
      )}

      {banner && !bannerDismissed && (
        <div className="rounded-3xl border border-violet-400/35 bg-violet-400/[0.08] p-4 mb-3 flex items-start gap-3 animate-fade-up">
          <span className="text-xl leading-none mt-0.5">{banner.emoji || "🔄"}</span>
          <div className="flex-1 min-w-0">
            <p className="font-extrabold text-sm text-violet-200">{banner.title}</p>
            <p className="text-xs text-slate-300 leading-relaxed mt-0.5">{banner.text}</p>
            <div className="flex gap-2 mt-2.5">
              {modeOf(profile) !== "donus" && (
                <button onClick={() => applyLifeMode({ mode: "donus", note: "Geri başladı" })}
                  className="min-h-[44px] px-4 rounded-xl bg-lime text-oled text-xs font-extrabold press">Geri Başlıyorum (%70)</button>
              )}
              <button onClick={() => setTab("ai")}
                className="min-h-[44px] px-4 rounded-xl bg-card2 border border-line text-xs font-extrabold press">PT AI ile Düzenle</button>
            </div>
          </div>
          <button aria-label="Kapat" onClick={() => setBannerDismissed(true)}
            className="min-w-[40px] min-h-[40px] rounded-xl text-slate-400 flex items-center justify-center press"><X size={17} /></button>
        </div>
      )}

      <main key={tab} className="animate-fade-up">
        {tab === "home" && (
          <DashboardTab profile={profile} todayPlan={todayPlan} dailyLog={dailyLog} setDailyLog={updateDaily}
            completedSessions={completedSessions} bodyweights={bodyweights} program={effProgram} history={history}
            dailyLogs={dailyLogs} dateKey={dateKey} isToday={dayOffset === 0} onGoTab={setTab}
            kykMenus={kykMenus} kykCompliance={kykCompliance} />
        )}
        {tab === "workout" && (
          <WorkoutTab profile={profile} program={effProgram} setProgram={setProgram} gymProgram={program} history={history}
            setHistory={setHistory} completedSessions={completedSessions} setCompletedSessions={setCompletedSessions} />
        )}
        <div className={tab === "ai" ? "" : "hidden"}>
          <PTAITab profile={profile} setProfile={setProfile} bodyweights={bodyweights} setBodyweights={setBodyweights}
            todayPlan={todayPlan} dailyLog={dailyLog} setDailyLog={updateDaily} market={market}
            messages={messages} setMessages={setMessages} program={effProgram} history={history} setHistory={setHistory} applyLifeMode={applyLifeMode}
            completedSessions={completedSessions} dailyLogs={dailyLogs} dateKey={dateKey}
            kykMenus={kykMenus} kykCompliance={kykCompliance} />
        </div>
        {tab === "nutrition" && (
          <NutritionTab profile={profile} todayPlan={todayPlan} dailyLog={dailyLog} setDailyLog={updateDaily}
            market={market} setMarket={setMarket} onCopyYesterday={copyYesterday} dailyLogs={dailyLogs}
            bodyweights={bodyweights} dateKey={dateKey} kykMenus={kykMenus} setKykMenus={setKykMenus}
            kykCompliance={kykCompliance} setKykCompliance={setKykCompliance} />
        )}
        {tab === "market" && (
          <MarketTab market={market} setMarket={setMarket} profile={profile} />
        )}
        {tab === "settings" && (
          <SettingsTab profile={profile} setProfile={setProfile} applyLifeMode={applyLifeMode} bodyweights={bodyweights}
            setBodyweights={setBodyweights} exportBackup={exportBackup} importBackup={importBackup} />
        )}
      </main>

      {undoState && (
        <button onClick={() => { setDailyLog(undoState); setUndoState(null); }}
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-40 min-h-[48px] bg-card2 border border-lime/50 text-lime text-sm font-bold px-5 rounded-full flex items-center gap-2 shadow-card animate-pop press">
          <Undo2 size={16} /> Geri Al
        </button>
      )}

      <nav className={`fixed bottom-0 left-0 right-0 z-30 transition-transform duration-200 ${kbOpen ? "translate-y-[120%]" : ""}`}>
        <div className="max-w-md mx-auto px-3 pb-[max(env(safe-area-inset-bottom),14px)]">
          <div className="card !rounded-[26px] px-1.5 py-1.5 flex justify-between backdrop-blur-xl bg-card/90">
            {nav.map(([id, label, Icon]) => (
              <button key={id} onClick={() => setTab(id)}
                className={`flex-1 min-w-0 min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded-[18px] transition-all press ${tab === id ? "bg-lime text-oled shadow-glow" : "text-slate-400"}`}>
                <Icon size={21} strokeWidth={tab === id ? 2.6 : 2} />
                <span className="text-[10px] font-extrabold">{label}</span>
              </button>
            ))}
          </div>
        </div>
      </nav>
    </div>
  );
}
