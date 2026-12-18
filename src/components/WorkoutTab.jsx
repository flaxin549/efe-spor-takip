import { useState, useEffect } from "react";
import { Timer, RefreshCw, Plus, Trash2, CheckCircle2, Trophy, ShieldAlert } from "lucide-react";
import { REST_SETTINGS } from "../data/programData";

export default function WorkoutTab({ profile, program, setProgram, history, setHistory, completedSessions, setCompletedSessions }) {
  const [dayIdx, setDayIdx] = useState(0);
  const [setsMap, setSetsMap] = useState({});
  const [restLeft, setRestLeft] = useState(0);
  const [msg, setMsg] = useState("");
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
    const kg = lastHist ? (profile.deloadMode ? Math.round(lastHist.kg * 0.7) : lastHist.kg) : 20;
    const r = lastHist ? lastHist.r : 10;
    setSetsMap({ ...setsMap, [ex.name]: [...prev, { kg, r, rir: 2, warmup: prev.length === 0 }] });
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
      nextHist[exName] = [...(nextHist[exName] || []), { date: today, sets: workSets.map((s) => ({ kg: Number(s.kg), r: Number(s.r), rir: Number(s.rir || 0) })) }];
    });
    if (!totalSets) return setMsg("Önce en az 1 çalışma seti ekle!");
    setHistory(nextHist);
    setCompletedSessions([...completedSessions, { date: today, dayId: day.id, title: `${day.code}: ${day.title}`, tonnage, sets: totalSets, prs }]);
    setSetsMap({});
    setMsg(`Kaydedildi! Tonaj: ${tonnage} kg ${prs.length ? `• 🏆 Yeni PR: ${prs.join(", ")}` : ""}`);
  };

  return (
    <div className="space-y-4 pb-24">
      <div className="grid grid-cols-4 gap-2">
        {program.map((d, i) => (
          <button key={d.id} onClick={() => setDayIdx(i)} className={`py-2.5 rounded-2xl text-xs font-bold border transition ${dayIdx === i ? "bg-lime text-oled border-lime" : "bg-card border-white/10 text-slate-300"}`}>
            <div>{d.shortDay}</div>
            <div className="text-[10px] opacity-75">{d.code}</div>
          </button>
        ))}
      </div>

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
          const last = (history[ex.name] || []).slice(-1)[0];
          const cur = setsMap[ex.name] || [];
          return (
            <div key={ex.id} className="glass rounded-3xl p-4 space-y-2.5">
              <div className="flex justify-between items-start gap-2">
                <div>
                  <p className="text-[11px] text-lime font-semibold">{ex.muscle} • {ex.repRange} tekrar • {ex.type}</p>
                  <h3 className="font-bold text-sm">{ex.name}</h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">{ex.cue}</p>
                </div>
                <button onClick={() => ex.alts[0] && swapAlt(exIdx, ex.alts[0])} title="Alternatif" className="p-2 rounded-xl bg-card2 text-sky-400 shrink-0">
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>
              {last && <p className="text-[11px] text-slate-400 bg-oled/60 px-2.5 py-1.5 rounded-xl">Son: {last.date} → {last.sets.map((s) => `${s.kg}×${s.r}`).join(", ")}</p>}

              {cur.map((s, si) => (
                <div key={si} className="grid grid-cols-12 gap-1.5 items-center text-xs">
                  <button onClick={() => updSet(ex.name, si, "warmup", !s.warmup)} className={`col-span-2 py-1.5 rounded-lg font-bold ${s.warmup ? "bg-amber-500/20 text-amber-300" : "bg-sky-500/20 text-sky-300"}`}>
                    {s.warmup ? "ISN" : "ÇAL"}
                  </button>
                  <input type="number" value={s.kg} onChange={(e) => updSet(ex.name, si, "kg", e.target.value)} className="col-span-3 bg-oled border border-white/10 rounded-lg py-1.5 text-center" placeholder="kg" />
                  <input type="number" value={s.r} onChange={(e) => updSet(ex.name, si, "r", e.target.value)} className="col-span-2 bg-oled border border-white/10 rounded-lg py-1.5 text-center" placeholder="tek" />
                  <input type="number" value={s.rir} onChange={(e) => updSet(ex.name, si, "rir", e.target.value)} className="col-span-2 bg-oled border border-white/10 rounded-lg py-1.5 text-center" placeholder="RIR" />
                  <button onClick={() => updSet(ex.name, si, "done", !s.done)} className={`col-span-2 py-1.5 rounded-lg flex justify-center ${s.done ? "bg-lime text-oled" : "bg-card2 text-slate-400"}`}><CheckCircle2 className="w-4 h-4" /></button>
                  <button onClick={() => delSet(ex.name, si)} className="col-span-1 text-rose-400 flex justify-center"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))}

              <button onClick={() => addSet(ex)} className="w-full py-2 rounded-xl bg-card2 text-xs font-semibold text-lime flex items-center justify-center gap-1">
                <Plus className="w-3.5 h-3.5" /> Set Ekle
              </button>
            </div>
          );
        })}
      </div>

      <button onClick={finishWorkout} className="w-full bg-lime text-oled font-bold py-3.5 rounded-2xl active:scale-95 transition">
        Antrenmanı Bitir & Kaydet
      </button>
    </div>
  );
}
