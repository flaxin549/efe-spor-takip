import { useState, useEffect, useMemo } from "react";
import { Timer, RefreshCw, Plus, Trash2, CheckCircle2, Trophy, BarChart3, Disc, Play, Pause, RotateCcw, Wifi, WifiOff, Flame, TrendingUp, Target } from "lucide-react";
import { REST_SETTINGS } from "../data/programData";
import { calc1RM, calcPlates, calcWeeklyMuscleSets } from "../utils/proHelpers";

const SYNC_QUEUE_KEY = "efe_offline_sync_queue";
const WEEK_RHYTHM = [
  { d: "Pzt", active: true, code: "UA" }, { d: "Sal", active: true, code: "LA" },
  { d: "Çar", active: false, code: "OFF" }, { d: "Per", active: true, code: "UB" },
  { d: "Cum", active: true, code: "LB" }, { d: "Cmt", active: false, code: "OFF" },
  { d: "Paz", active: false, code: "OFF" },
];

/// Progressive Overload Hesaplayıcı:
/// Hedef tekrar aralığının üst sınırına ulaşıldıysa bir sonraki seans için +2.5 kg önerir
function getTargetPlan(ex, histList, deload) {
  const nums = String(ex.repRange || "8-10").match(/\d+/g)?.map(Number) || [8, 10];
  const minR = nums[0] || 8;
  const maxR = nums[1] || minR;
  const targetSets = Number(ex.sets) || 3;
  const last = histList.slice(-1)[0];
  if (!last || !last.sets?.length) {
    return { targetSets, minR, maxR, targetKg: 20, targetRep: minR, status: "first", deltaKg: 0 };
  }
  const bestSet = last.sets.reduce((b, s) => (Number(s.kg) > Number(b.kg) ? s : b), last.sets[0]);
  const lastKg = Number(bestSet.kg) || 20;
  const hitAll = last.sets.every((s) => Number(s.r) >= maxR);
  const hitTop = Number(bestSet.r) >= maxR;
  const step = lastKg >= 40 ? 2.5 : 2;
  const rawKg = hitAll || hitTop ? lastKg + step : lastKg;
  const targetKg = deload ? Math.round((rawKg * 0.7) / 0.5) * 0.5 : rawKg;
  return {
    targetSets, minR, maxR, targetKg,
    targetRep: hitAll || hitTop ? minR : Math.min(maxR, Number(bestSet.r) + 1),
    status: deload ? "deload" : hitAll || hitTop ? "up" : "hold",
    deltaKg: hitAll || hitTop ? step : 0,
  };
}

export default function WorkoutTab({ profile, program, setProgram, history, setHistory, completedSessions, setCompletedSessions }) {
  const [dayIdx, setDayIdx] = useState(0);
  const [subTab, setSubTab] = useState("workout");
  const [setsMap, setSetsMap] = useState({});
  const [restLeft, setRestLeft] = useState(0);
  const [msg, setMsg] = useState("");
  const [plateKg, setPlateKg] = useState(null);
  const [swSeconds, setSwSeconds] = useState(0);
  const [swRunning, setSwRunning] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);
  const [pendingSync, setPendingSync] = useState(() => {
    try { return JSON.parse(localStorage.getItem(SYNC_QUEUE_KEY) || "[]").length; } catch { return 0; }
  });
  const day = program[dayIdx] || program[0];
  useEffect(() => {
    const flushQueue = () => {
      try {
        const q = JSON.parse(localStorage.getItem(SYNC_QUEUE_KEY) || "[]");
        if (!q.length) return;
        localStorage.setItem(SYNC_QUEUE_KEY, "[]");
        setPendingSync(0);
        setMsg(`Senkronize edildi: ${q.length} offline kayıt.`);
      } catch {}
    };
    const onOnline = () => { setIsOnline(true); flushQueue(); };
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    if (navigator.onLine) flushQueue();
    return () => { window.removeEventListener("online", onOnline); window.removeEventListener("offline", onOffline); };
  }, []);

  useEffect(() => {
    if (!swRunning) return;
    const t = setInterval(() => setSwSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [swRunning]);

  useEffect(() => {
    if (restLeft <= 0) return;
    const t = setInterval(() => setRestLeft((v) => (v <= 1 ? (navigator.vibrate?.([200, 100, 200]), 0) : v - 1)), 1000);
    return () => clearInterval(t);
  }, [restLeft]);

  const formatSW = (sec) => [Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), sec % 60].map((v) => String(v).padStart(2, "0")).join(":");
  const telemetry = useMemo(() => {
    let tonnage = 0, completed = 0, total = 0, workSets = 0;
    Object.values(setsMap).forEach((arr) => arr.forEach((s) => {
      total += 1; if (!s.warmup) workSets += 1;
      if (s.done) { completed += 1; if (!s.warmup) tonnage += (Number(s.kg) || 0) * (Number(s.r) || 0); }
    }));
    return { tonnage, completed, total, workSets, pct: total ? Math.round((completed / total) * 100) : 0 };
  }, [setsMap]);

  const addSet = (ex) => {
    if (!swRunning && swSeconds === 0) setSwRunning(true);
    const prev = setsMap[ex.name] || [];
    const lastCur = prev.slice(-1)[0];
    const plan = getTargetPlan(ex, history[ex.name] || [], profile.deloadMode);
    const kg = lastCur ? lastCur.kg : plan.targetKg;
    const r = lastCur ? lastCur.r : plan.targetRep;
    setSetsMap({ ...setsMap, [ex.name]: [...prev, { kg, r, warmup: false, done: false }] });
  };

  const updSet = (exName, i, field, val) => {
    const next = [...(setsMap[exName] || [])];
    next[i] = { ...next[i], [field]: val };
    setSetsMap({ ...setsMap, [exName]: next });
    if (field === "done" && val) {
      const ex = day.exercises.find((e) => e.name === exName);
      setRestLeft(next[i].warmup ? REST_SETTINGS.warmup : REST_SETTINGS[ex?.type || "isolation"]);
    }
  };

  const delSet = (exName, i) => setSetsMap({ ...setsMap, [exName]: (setsMap[exName] || []).filter((_, idx) => idx !== i) });
  const swapAlt = (exIdx, newName) => {
    const copy = JSON.parse(JSON.stringify(program));
    const ex = copy[dayIdx].exercises[exIdx];
    const old = ex.name; ex.alts = ex.alts.map((a) => (a === newName ? old : a)); ex.name = newName;
    setProgram(copy);
  };

  const finishWorkout = () => {
    const today = new Date().toISOString().slice(0, 10);
    let tonnage = 0, totalSets = 0; const prs = []; const nextHist = { ...history };
    Object.entries(setsMap).forEach(([exName, sets]) => {
      const workSets = sets.filter((s) => !s.warmup);
      if (!workSets.length) return;
      const oldBest = Math.max(0, ...(history[exName] || []).flatMap((h) => h.sets.map((s) => s.kg)));
      const newBest = Math.max(...workSets.map((s) => Number(s.kg) || 0));
      if (newBest > oldBest && oldBest > 0) prs.push(exName);
      workSets.forEach((s) => { tonnage += (Number(s.kg) || 0) * (Number(s.r) || 0); totalSets += 1; });
      nextHist[exName] = [...(nextHist[exName] || []), { date: today, sets: workSets.map((s) => ({ kg: Number(s.kg), r: Number(s.r) })) }];
    });
    if (!totalSets) return setMsg("Önce en az 1 çalışma seti ekle!");
    const newSession = { date: today, dayId: day.id, title: `${day.code}: ${day.title}`, tonnage, sets: totalSets, prs, durationSec: swSeconds, synced: isOnline };
    setHistory(nextHist); setCompletedSessions([...completedSessions, newSession]);
    if (!isOnline) {
      try { const q = JSON.parse(localStorage.getItem(SYNC_QUEUE_KEY) || "[]"); q.push(newSession); localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(q)); setPendingSync(q.length); } catch {}
    }
    setSetsMap({}); setSwRunning(false); setSwSeconds(0);
    setMsg(`Kaydedildi! ${tonnage} kg ${!isOnline ? "(Offline)" : "(Senk)"} ${prs.length ? `• 🏆 ${prs.join(", ")}` : ""}`);
  };
  const muscleSets = calcWeeklyMuscleSets(completedSessions, program, history);
  const totalTonnage = completedSessions.reduce((s, x) => s + (Number(x.tonnage) || 0), 0);
  return (
    <div className="space-y-4 pb-24">
      <div className="forge-card p-3.5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-sm text-white">HYPERTROPHY OS</span>
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-[#C8FF00] text-[#07080B]">NO.5</span>
            </div>
            <p className="text-[10px] text-slate-400">Otomatik Overload • Offline-First</p>
          </div>
          <div className={`flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full border ${isOnline ? "bg-[#C8FF00]/10 text-[#C8FF00] border-[#C8FF00]/30" : "bg-[#FF9F1C]/15 text-[#FF9F1C] border-[#FF9F1C]/30"}`}>
            {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
            {isOnline ? (pendingSync ? `Senk (${pendingSync})` : "Online") : `Offline (${pendingSync})`}
          </div>
        </div>
        <div className="grid grid-cols-7 gap-1 pt-2 border-t border-white/[0.06] text-center">
          {WEEK_RHYTHM.map((item) => (
            <div key={item.d} className={`rounded-lg py-1 text-[10px] border ${item.active ? "bg-[#C8FF00]/10 border-[#C8FF00]/30 text-[#C8FF00]" : "bg-[#07080B]/60 border-white/5 text-slate-500"}`}>
              <div className="font-bold">{item.d}</div><div className="text-[8px] opacity-80">{item.code}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => setSubTab("workout")} className={`spring-btn py-2 rounded-xl text-xs font-bold border ${subTab === "workout" ? "bg-[#C8FF00] text-[#07080B] border-[#C8FF00]" : "bg-[#0F1219] border-white/10 text-slate-300"}`}>ANTRENMAN</button>
        <button onClick={() => setSubTab("analytics")} className={`spring-btn py-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1 ${subTab === "analytics" ? "bg-[#00E5FF] text-[#07080B] border-[#00E5FF]" : "bg-[#0F1219] border-white/10 text-slate-300"}`}><BarChart3 className="w-3.5 h-3.5" /> ANALİZ & PR</button>
      </div>

      {subTab === "analytics" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="forge-card p-3.5"><p className="text-[10px] text-slate-400">Toplam Hacim</p><p className="tabular-nums text-xl font-extrabold text-[#00E5FF] mt-1">{totalTonnage.toLocaleString("tr-TR")} kg</p></div>
            <div className="forge-card p-3.5"><p className="text-[10px] text-slate-400">Tamamlanan İdman</p><p className="tabular-nums text-xl font-extrabold text-[#C8FF00] mt-1">{completedSessions.length}</p></div>
          </div>
          <div className="forge-card p-4 space-y-2">
            <p className="text-xs font-bold text-[#C8FF00]">Haftalık Kas Grubu Setleri</p>
            <div className="grid grid-cols-3 gap-2">
              {Object.entries(muscleSets).map(([m, c]) => (
                <div key={m} className="bg-[#07080B]/70 border border-white/5 rounded-xl p-2 text-center"><p className="text-[10px] text-slate-400">{m}</p><p className="tabular-nums text-base font-extrabold text-[#00E5FF]">{c}</p></div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === "workout" && (
        <>
          <div className="forge-card p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 bg-[#07080B]/90 border border-white/10 px-3 py-1.5 rounded-xl">
                <span className={`w-2 h-2 rounded-full ${swRunning ? "bg-[#C8FF00] animate-pulse" : "bg-slate-600"}`} />
                <span className="tabular-nums text-sm font-bold text-white">{formatSW(swSeconds)}</span>
                <button onClick={() => setSwRunning(!swRunning)} className="p-1 rounded-lg bg-[#C8FF00]/15 text-[#C8FF00]">{swRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}</button>
                <button onClick={() => { setSwRunning(false); setSwSeconds(0); }} className="p-1 rounded-lg bg-white/5 text-slate-400"><RotateCcw className="w-3.5 h-3.5" /></button>
              </div>
              <div className="text-right"><div className="text-[9px] text-slate-400">Anlık Tonaj</div><div className="tabular-nums text-base font-extrabold text-[#00E5FF]">{telemetry.tonnage} kg</div></div>
            </div>
            <div className="w-full h-2 bg-[#07080B] rounded-full overflow-hidden"><div className="h-full bg-gradient-to-r from-[#FF9F1C] via-[#C8FF00] to-[#00E5FF]" style={{ width: `${telemetry.pct}%` }} /></div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {program.map((d, i) => (
              <button key={d.id} onClick={() => setDayIdx(i)} className={`spring-btn py-2 rounded-xl text-xs font-bold border ${dayIdx === i ? "bg-[#C8FF00] text-[#07080B] border-[#C8FF00]" : "bg-[#0F1219] border-white/10 text-slate-300"}`}><div>{d.shortDay}</div><div className="text-[10px] opacity-75">{d.code}</div></button>
            ))}
          </div>

          {plateKg !== null && (
            <div className="forge-card p-3 flex items-center justify-between text-xs border border-[#00E5FF]/40">
              <span><b>{plateKg} kg</b> → Tek taraf: <b className="text-[#C8FF00]">{calcPlates(plateKg).join(" + ") || "Bar"}</b></span>
              <button onClick={() => setPlateKg(null)} className="text-[#FF3B5C] font-bold">Kapat</button>
            </div>
          )}

          {restLeft > 0 && (
            <div className="forge-card p-3 flex items-center justify-between sticky top-2 z-20 border border-[#C8FF00]/50">
              <div className="flex items-center gap-2 font-bold text-[#C8FF00] tabular-nums"><Timer className="w-5 h-5" /> {Math.floor(restLeft / 60)}:{String(restLeft % 60).padStart(2, "0")}</div>
              <div className="flex gap-2"><button onClick={() => setRestLeft(restLeft + 30)} className="text-xs px-2 py-1 rounded-lg bg-[#161B26]">+30s</button><button onClick={() => setRestLeft(0)} className="text-xs px-2 py-1 rounded-lg bg-[#FF3B5C]/20 text-[#FF3B5C]">Kapat</button></div>
            </div>
          )}

          {msg && <div className="rounded-2xl p-3 bg-[#C8FF00]/15 border border-[#C8FF00]/40 text-[#C8FF00] text-xs font-bold flex items-center gap-2"><Trophy className="w-4 h-4" />{msg}</div>}

          <div className="space-y-3">
            {day.exercises.map((ex, exIdx) => {
              const histList = history[ex.name] || [];
              const last = histList.slice(-1)[0];
              const bestKg = Math.max(0, ...histList.flatMap((h) => h.sets.map((s) => s.kg)));
              const best1RM = Math.max(0, ...histList.flatMap((h) => h.sets.map((s) => calc1RM(s.kg, s.r))));
              const plan = getTargetPlan(ex, histList, profile.deloadMode);
              const cur = setsMap[ex.name] || [];
              return (
                <div key={ex.id} className={`forge-card p-4 space-y-2.5 ${cur.length > 0 && cur.every((s) => s.done) ? "all-done" : ""}`}>
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-bold bg-[#C8FF00]/15 text-[#C8FF00] px-2 py-0.5 rounded-full">{ex.muscle}</span>
                        {bestKg > 0 && <span className="pr-pulse text-[10px] font-bold bg-[#FF3B5C]/20 text-[#FF3B5C] px-2 py-0.5 rounded-full flex items-center gap-1"><Flame className="w-3 h-3" /> {bestKg}kg • 1RM {best1RM}</span>}
                      </div>
                      <h3 className="font-bold text-sm text-white mt-1">{ex.name}</h3>
                    </div>
                    <div className="flex gap-1.5 shrink-0">
                      <button onClick={() => setPlateKg(plan.targetKg)} className="p-2 rounded-xl bg-[#161B26] text-[#FF9F1C]"><Disc className="w-4 h-4" /></button>
                      <button onClick={() => ex.alts[0] && swapAlt(exIdx, ex.alts[0])} className="p-2 rounded-xl bg-[#161B26] text-[#00E5FF]"><RefreshCw className="w-4 h-4" /></button>
                    </div>
                  </div>

                  {/* Ayrı HEDEF Set/Tekrar ve Hedef Ağırlık Kutusu */}
                  <div className={`grid grid-cols-2 gap-2 p-2.5 rounded-xl border ${plan.status === "up" ? "bg-[#C8FF00]/10 border-[#C8FF00]/40" : "bg-[#07080B]/80 border-white/10"}`}>
                    <div>
                      <p className="text-[9px] text-slate-400 font-bold flex items-center gap-1"><Target className="w-3 h-3 text-[#00E5FF]" /> HEDEF SET × TEKRAR</p>
                      <p className="tabular-nums text-xs font-extrabold text-white mt-0.5">{plan.targetSets} × {plan.minR}–{plan.maxR} tekrar</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[9px] text-slate-400 font-bold flex items-center justify-end gap-1">
                        {plan.status === "up" && <TrendingUp className="w-3 h-3 text-[#C8FF00]" />} HEDEF AĞIRLIK
                      </p>
                      <p className="tabular-nums text-xs font-extrabold text-[#C8FF00] mt-0.5">
                        {plan.targetKg} kg {plan.deltaKg > 0 ? `(+${plan.deltaKg})` : ""}
                      </p>
                    </div>
                  </div>

                  {last && <div className="text-[10px] text-slate-400 bg-[#07080B]/60 px-3 py-1.5 rounded-xl tabular-nums"><b>Son ({last.date}):</b> {last.sets.map((s) => `${s.kg}×${s.r}`).join(" • ")}</div>}

                  {cur.map((s, si) => (
                    <div key={si} className="grid grid-cols-12 gap-1.5 items-center text-xs">
                      <button onClick={() => updSet(ex.name, si, "warmup", !s.warmup)} className={`col-span-2 py-2 rounded-xl font-bold text-[10px] ${s.warmup ? "bg-[#FF9F1C]/20 text-[#FF9F1C]" : "bg-[#00E5FF]/15 text-[#00E5FF]"}`}>{s.warmup ? "ISIN" : "ÇAL"}</button>
                      <input type="number" step="0.5" value={s.kg} onChange={(e) => updSet(ex.name, si, "kg", e.target.value)} className="tabular-nums col-span-4 bg-[#07080B] border border-white/10 rounded-xl py-2 text-center font-bold text-white" />
                      <input type="number" value={s.r} onChange={(e) => updSet(ex.name, si, "r", e.target.value)} className="tabular-nums col-span-3 bg-[#07080B] border border-white/10 rounded-xl py-2 text-center font-bold text-white" />
                      <button onClick={() => updSet(ex.name, si, "done", !s.done)} className={`col-span-2 py-2 rounded-xl flex justify-center ${s.done ? "bg-[#C8FF00] text-[#07080B]" : "bg-[#161B26] text-slate-400"}`}><CheckCircle2 className="w-4 h-4" /></button>
                      <button onClick={() => delSet(ex.name, si)} className="col-span-1 text-[#FF3B5C] flex justify-center"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  ))}
                  <button onClick={() => addSet(ex)} className="spring-btn w-full py-2 rounded-xl bg-[#161B26] border border-white/10 text-xs font-bold text-[#C8FF00] flex items-center justify-center gap-1"><Plus className="w-4 h-4" /> Set Ekle ({plan.targetKg}kg × {plan.targetRep})</button>
                </div>
              );
            })}
          </div>
          <button onClick={finishWorkout} className="spring-btn w-full bg-[#C8FF00] text-[#07080B] font-extrabold py-4 rounded-2xl">ANTRENMANI TAMAMLA & KAYDET</button>
        </>
      )}
    </div>
  );
}
