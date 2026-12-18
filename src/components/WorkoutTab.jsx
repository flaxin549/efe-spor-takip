import { useState, useEffect } from "react";
import { Timer, RefreshCw, Plus, Trash2, CheckCircle2, Trophy, ShieldAlert, BarChart3, History, Disc } from "lucide-react";
import { REST_SETTINGS } from "../data/programData";
import { calc1RM, calcPlates, calcWeeklyMuscleSets } from "../utils/proHelpers";

export default function WorkoutTab({ profile, program, setProgram, history, setHistory, completedSessions, setCompletedSessions }) {
  const [dayIdx, setDayIdx] = useState(0);
  const [setsMap, setSetsMap] = useState({});
  const [restLeft, setRestLeft] = useState(0);
  const [msg, setMsg] = useState("");
  const [showStats, setShowStats] = useState(false);
  const [plateKg, setPlateKg] = useState(null);
  const day = program[dayIdx];

  useEffect(() => {
    if (restLeft <= 0) return;
    const t = setInterval(() => {
      setRestLeft((v) => {
        if (v <= 1) {
          try { navigator.vibrate?.([200, 100, 200]); } catch {}
          return 0;
        }
        return v - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [restLeft]);

  const addSet = (ex) => {
    const prev = setsMap[ex.name] || [];
    const lastHist = (history[ex.name] || []).slice(-1)[0]?.sets?.slice(-1)[0];
    const lastCur = prev.slice(-1)[0];
    const kg = lastCur ? lastCur.kg : lastHist ? (profile.deloadMode ? Math.round(lastHist.kg * 0.7) : lastHist.kg) : 20;
    const r = lastCur ? lastCur.r : lastHist ? lastHist.r : 10;
    setSetsMap({ ...setsMap, [ex.name]: [...prev, { kg, r, warmup: prev.length === 0 && !lastCur }] });
  };

  const updSet = (exName, i, field, val) => {
    const next = [...(setsMap[exName] || [])];
    next[i] = { ...next[i], [field]: val };
    setSetsMap({ ...setsMap, [exName]: next });
    if (field === "done" && val) {
      const ex = day.exercises.find((e) => e.name === exName);
      const sec = next[i].warmup ? REST_SETTINGS.warmup : REST_SETTINGS[ex?.type || "isolation"];
      setRestLeft(sec);
    }
  };

  const delSet = (exName, i) => {
    setSetsMap({ ...setsMap, [exName]: (setsMap[exName] || []).filter((_, idx) => idx !== i) });
  };

  const swapAlt = (exIdx, newName) => {
    const copy = JSON.parse(JSON.stringify(program));
    const ex = copy[dayIdx].exercises[exIdx];
    const old = ex.name;
    ex.alts = ex.alts.map((a) => (a === newName ? old : a));
    ex.name = newName;
    setProgram(copy);
  };

  const finishWorkout = () => {
    const today = new Date().toISOString().slice(0, 10);
    let tonnage = 0, totalSets = 0;
    const prs = [];
    const nextHist = { ...history };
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
    setHistory(nextHist);
    setCompletedSessions([...completedSessions, { date: today, dayId: day.id, title: `${day.code}: ${day.title}`, tonnage, sets: totalSets, prs }]);
    setSetsMap({});
    setMsg(`Kaydedildi! Tonaj: ${tonnage} kg ${prs.length ? `• 🏆 Yeni PR: ${prs.join(", ")}` : ""}`);
  };

  const muscleSets = calcWeeklyMuscleSets(completedSessions, program, history);

  return (
    <div className="space-y-4 pb-24">
      <div className="grid grid-cols-4 gap-2">
        {program.map((d, i) => (
          <button key={d.id} onClick={() => setDayIdx(i)} className={`py-2.5 rounded-2xl text-xs font-bold border transition ${dayIdx === i ? "bg-lime text-oled border-lime shadow-lg shadow-lime/10" : "bg-card border-white/10 text-slate-300"}`}>
            <div>{d.shortDay}</div>
            <div className="text-[10px] opacity-75">{d.code}</div>
          </button>
        ))}
      </div>

      <div className="glass-lime rounded-3xl p-4 flex justify-between items-center">
        <div>
          <p className="text-[10px] text-lime font-bold tracking-widest uppercase">{day.fullDay} • {day.code}</p>
          <h2 className="font-extrabold text-base">{day.title}</h2>
          <p className="text-[11px] text-slate-400 mt-0.5">{day.subtitle}</p>
        </div>
        <button onClick={() => setShowStats(!showStats)} className={`p-2.5 rounded-2xl border ${showStats ? "bg-lime text-oled border-lime" : "bg-card2 text-lime border-white/10"}`}>
          <BarChart3 className="w-5 h-5" />
        </button>
      </div>

      {showStats && (
        <div className="glass rounded-3xl p-4 space-y-2.5">
          <p className="text-xs font-bold text-lime flex items-center gap-1.5"><BarChart3 className="w-4 h-4" /> Haftalık Kas Grubu Setleri (Son 7 Gün)</p>
          <div className="grid grid-cols-3 gap-2">
            {Object.entries(muscleSets).length ? Object.entries(muscleSets).map(([m, c]) => (
              <div key={m} className="bg-oled/60 border border-white/5 rounded-2xl p-2.5 text-center">
                <p className="text-[10px] text-slate-400">{m}</p>
                <p className="text-base font-extrabold text-sky-400">{c} <span className="text-[10px] font-normal text-slate-400">set</span></p>
              </div>
            )) : <p className="col-span-3 text-[11px] text-slate-400">Son 7 günde kayıtlı set yok.</p>}
          </div>
        </div>
      )}

      {plateKg !== null && (
        <div className="glass rounded-2xl p-3 flex items-center justify-between text-xs border border-sky-400/30">
          <div className="flex items-center gap-2">
            <Disc className="w-4 h-4 text-sky-400" />
            <span><b>{plateKg} kg</b> (20kg bar) → Tek taraf: <b className="text-lime">{calcPlates(plateKg).join(" + ") || "Sadece bar"}</b></span>
          </div>
          <button onClick={() => setPlateKg(null)} className="text-rose-400 font-bold px-2">Kapat</button>
        </div>
      )}

      {restLeft > 0 && (
        <div className="glass-lime rounded-2xl p-3 flex items-center justify-between sticky top-2 z-20">
          <div className="flex items-center gap-2 font-bold text-lime">
            <Timer className="w-5 h-5" /> Dinlenme: {Math.floor(restLeft / 60)}:{String(restLeft % 60).padStart(2, "0")}
          </div>
          <div className="flex gap-2">
            <button onClick={() => setRestLeft(restLeft + 30)} className="text-xs px-2.5 py-1 rounded-lg bg-card2">+30s</button>
            <button onClick={() => setRestLeft(0)} className="text-xs px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-300">Kapat</button>
          </div>
        </div>
      )}

      {(profile.deloadMode || profile.injuryNote) && (
        <div className="rounded-2xl p-3 bg-amber-500/15 border border-amber-400/30 text-amber-200 text-xs flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{profile.deloadMode ? "Deload Haftası (%70 öneri). " : ""}{profile.injuryNote}</span>
        </div>
      )}

      {msg && <div className="rounded-2xl p-3 bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs flex items-center gap-2"><Trophy className="w-4 h-4" />{msg}</div>}

      <div className="space-y-3">
        {day.exercises.map((ex, exIdx) => {
          const histList = history[ex.name] || [];
          const last = histList.slice(-1)[0];
          const bestKg = Math.max(0, ...histList.flatMap((h) => h.sets.map((s) => s.kg)));
          const best1RM = Math.max(0, ...histList.flatMap((h) => h.sets.map((s) => calc1RM(s.kg, s.r))));
          const cur = setsMap[ex.name] || [];
          return (
            <div key={ex.id} className="glass rounded-3xl p-4 space-y-3">
              <div className="flex justify-between items-start gap-2">
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-bold bg-lime/15 text-lime px-2 py-0.5 rounded-full">{ex.muscle}</span>
                    <span className="text-[10px] bg-card2 text-slate-300 px-2 py-0.5 rounded-full">{ex.repRange} tekrar</span>
                    {bestKg > 0 && <span className="text-[10px] bg-sky-500/15 text-sky-300 px-2 py-0.5 rounded-full">PR: {bestKg}kg • 1RM: {best1RM}kg</span>}
                  </div>
                  <h3 className="font-bold text-sm mt-1.5">{ex.name}</h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">{ex.cue}</p>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  {bestKg > 20 && (
                    <button onClick={() => setPlateKg(bestKg)} title="Plaka Hesapla" className="p-2 rounded-xl bg-card2 text-amber-300">
                      <Disc className="w-4 h-4" />
                    </button>
                  )}
                  <button onClick={() => ex.alts[0] && swapAlt(exIdx, ex.alts[0])} title="Alternatif" className="p-2 rounded-xl bg-card2 text-sky-400">
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {last && (
                <div className="flex items-center gap-1.5 text-[11px] text-slate-300 bg-oled/70 border border-white/5 px-3 py-2 rounded-xl">
                  <History className="w-3.5 h-3.5 text-lime shrink-0" />
                  <span><b>Son ({last.date}):</b> {last.sets.map((s) => `${s.kg}×${s.r}`).join("  •  ")}</span>
                </div>
              )}

              {cur.length > 0 && (
                <div className="grid grid-cols-12 gap-1.5 px-1 text-[10px] text-slate-400 font-semibold text-center">
                  <span className="col-span-2">TÜR</span>
                  <span className="col-span-4">KG</span>
                  <span className="col-span-3">TEKRAR</span>
                  <span className="col-span-2">OK</span>
                  <span className="col-span-1"></span>
                </div>
              )}

              {cur.map((s, si) => (
                <div key={si} className="grid grid-cols-12 gap-1.5 items-center text-xs">
                  <button onClick={() => updSet(ex.name, si, "warmup", !s.warmup)} className={`col-span-2 py-2 rounded-xl font-bold text-[10px] ${s.warmup ? "bg-amber-500/20 text-amber-300 border border-amber-400/30" : "bg-sky-500/20 text-sky-300 border border-sky-400/30"}`}>
                    {s.warmup ? "ISIN" : "ÇAL"}
                  </button>
                  <input type="number" step="0.5" value={s.kg} onChange={(e) => updSet(ex.name, si, "kg", e.target.value)} className="col-span-4 bg-oled border border-white/10 rounded-xl py-2 text-center font-bold focus:border-lime/60 outline-none" placeholder="kg" />
                  <input type="number" value={s.r} onChange={(e) => updSet(ex.name, si, "r", e.target.value)} className="col-span-3 bg-oled border border-white/10 rounded-xl py-2 text-center font-bold focus:border-lime/60 outline-none" placeholder="tek" />
                  <button onClick={() => updSet(ex.name, si, "done", !s.done)} className={`col-span-2 py-2 rounded-xl flex justify-center transition ${s.done ? "bg-lime text-oled" : "bg-card2 text-slate-400"}`}><CheckCircle2 className="w-4 h-4" /></button>
                  <button onClick={() => delSet(ex.name, si)} className="col-span-1 text-rose-400 flex justify-center"><Trash2 className="w-4 h-4" /></button>
                </div>
              ))}

              <button onClick={() => addSet(ex)} className="w-full py-2.5 rounded-xl bg-card2 border border-white/10 text-xs font-bold text-lime flex items-center justify-center gap-1.5 active:scale-95 transition">
                <Plus className="w-4 h-4" /> Set Ekle
              </button>
            </div>
          );
        })}
      </div>

      <button onClick={finishWorkout} className="w-full bg-lime text-oled font-extrabold py-3.5 rounded-2xl active:scale-95 transition shadow-lg shadow-lime/15">
        Antrenmanı Bitir & Kaydet
      </button>
    </div>
  );
}
