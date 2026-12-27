import { useState, useEffect, useRef } from "react";
import {
  Timer, RefreshCw, Plus, Trash2, CheckCircle2, Trophy, BarChart3, Disc, Play, Pause,
  RotateCcw, Flame, TrendingUp, Target, Copy, X, AlertTriangle, History,
} from "lucide-react";
import { REST_SETTINGS } from "../data/programData";
import { calcPlates, calcWeeklyMuscleSets } from "../utils/proHelpers";
import { overloadSuggestion, exerciseBest, deloadCheck, prList, WEEKDAY_TO_DAYID } from "../utils/machine";
import { localDateKey } from "../utils/storage";
import { Bar, Stepper } from "./ui";
import FocusWorkout from "./FocusWorkout";
import { buildSessionSave } from "../utils/session";
import { loadFactor, modeOf, LIFE_MODES } from "../utils/modes";

const DRAFT_KEY = "efe_workout_draft";
const WEEK_RHYTHM = [
  { d: "Pzt", code: "UA" }, { d: "Sal", code: "LA" }, { d: "Çar", code: "OFF" },
  { d: "Per", code: "UB" }, { d: "Cum", code: "LB" }, { d: "Cmt", code: "OFF" }, { d: "Paz", code: "OFF" },
];
const RPE_OPTIONS = [6, 7, 8, 9, 10];

function defaultDayIdx(program) {
  const dayId = WEEKDAY_TO_DAYID[new Date().getDay()];
  const idx = program.findIndex((d) => d.id === dayId);
  if (idx >= 0) return idx;
  // Off gün: sıradaki idman günü
  for (let i = 1; i < 8; i++) {
    const id = WEEKDAY_TO_DAYID[new Date(Date.now() + i * 86400000).getDay()];
    const j = program.findIndex((d) => d.id === id);
    if (j >= 0) return j;
  }
  return 0;
}

export default function WorkoutTab({ profile, program, setProgram, gymProgram, history, setHistory, completedSessions, setCompletedSessions }) {
  const [dayIdx, setDayIdx] = useState(() => defaultDayIdx(program));
  const [subTab, setSubTab] = useState("workout");
  const [setsMap, setSetsMap] = useState(() => {
    try {
      const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      if (draft && draft.date === localDateKey() && draft.setsMap) return draft.setsMap;
    } catch { /* taslak yok */ }
    return {};
  });
  const [rest, setRest] = useState(null); // {left, total, label}
  const [msg, setMsg] = useState("");
  const [plateKg, setPlateKg] = useState(null);
  const [altMenu, setAltMenu] = useState(null); // exIdx
  const [focusOpen, setFocusOpen] = useState(false);
  const factor = loadFactor(profile);
  const lifeMode = modeOf(profile);
  const [swSeconds, setSwSeconds] = useState(0);
  const [swRunning, setSwRunning] = useState(false);
  const restRef = useRef(null);
  const day = program[dayIdx] || program[0] || { id: 0, code: "-", title: "Program yok", subtitle: "", exercises: [] };
  const [todayDow] = useState(() => (new Date().getDay() + 6) % 7); // Pzt=0
  const [weekAgoKey] = useState(() => localDateKey(new Date(Date.now() - 6 * 86400000)));

  // Taslağı sakla: uygulama kapanırsa setler kaybolmaz
  useEffect(() => {
    try {
      if (Object.keys(setsMap).length) localStorage.setItem(DRAFT_KEY, JSON.stringify({ date: localDateKey(), setsMap }));
      else localStorage.removeItem(DRAFT_KEY);
    } catch { /* depolama yok */ }
  }, [setsMap]);

  useEffect(() => {
    if (!swRunning) return;
    const t = setInterval(() => setSwSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [swRunning]);

  const startRest = (seconds, label) => {
    clearInterval(restRef.current);
    setRest({ left: seconds, total: seconds, label });
    restRef.current = setInterval(() => {
      setRest((r) => {
        if (!r) return null;
        if (r.left <= 1) {
          clearInterval(restRef.current);
          navigator.vibrate?.([250, 120, 250, 120, 400]);
          return null;
        }
        return { ...r, left: r.left - 1 };
      });
    }, 1000);
  };
  useEffect(() => () => clearInterval(restRef.current), []);

  const telemetry = (() => {
    let tonnage = 0, done = 0, total = 0;
    // Taslak baska gunun setlerini de tutabilir; canli sayac secili gune ait
    (day.exercises || []).map((ex) => setsMap[ex.name] || []).forEach((arr) => arr.forEach((s) => {
      if (s.warmup) return;
      total += 1;
      if (s.done) { done += 1; tonnage += (Number(s.kg) || 0) * (Number(s.r) || 0); }
    }));
    return { tonnage: Math.round(tonnage), done, total, pct: total ? Math.round((done / total) * 100) : 0 };
  })();

  const ensureTimer = () => { if (!swRunning && swSeconds === 0) setSwRunning(true); };

  const addSet = (ex, copyPrev = false) => {
    ensureTimer();
    const prev = setsMap[ex.name] || [];
    const plan = overloadSuggestion(ex, history[ex.name] || [], { factor });
    const lastCur = prev[prev.length - 1];
    const base = copyPrev && lastCur
      ? { kg: lastCur.kg, r: lastCur.r, warmup: lastCur.warmup }
      : lastCur
        ? { kg: lastCur.kg, r: lastCur.r, warmup: false }
        : { kg: plan.targetKg, r: plan.targetRep, warmup: false };
    setSetsMap({ ...setsMap, [ex.name]: [...prev, { ...base, rpe: null, done: false }] });
  };

  const updSet = (ex, i, patch) => {
    const next = [...(setsMap[ex.name] || [])];
    next[i] = { ...next[i], ...patch };
    setSetsMap({ ...setsMap, [ex.name]: next });
    if (patch.done === true) {
      ensureTimer();
      const sec = next[i].warmup ? REST_SETTINGS.warmup : ex.type === "compound" ? REST_SETTINGS.compound : REST_SETTINGS.isolation;
      startRest(sec, ex.name);
      navigator.vibrate?.(60);
    }
  };

  const delSet = (exName, i) => setSetsMap({ ...setsMap, [exName]: (setsMap[exName] || []).filter((_, idx) => idx !== i) });

  const swapAlt = (exIdx, newName) => {
    if (day.id > 4) { setMsg("Ev/hafif programda alternatif odak modundan seçilir."); setAltMenu(null); return; }
    const copy = JSON.parse(JSON.stringify(gymProgram || program));
    const targetDay = copy.find((d) => d.id === day.id);
    if (!targetDay?.exercises?.[exIdx]) { setAltMenu(null); return; }
    const ex = targetDay.exercises[exIdx];
    const old = ex.name;
    ex.alts = (ex.alts || []).map((a) => (a === newName ? old : a));
    ex.name = newName;
    setProgram(copy);
    // Girilmis setler eski isimde kalip kaybolmasin/yamuk kaydolmasin
    if (setsMap[old]?.length) {
      const map = { ...setsMap };
      map[newName] = [...(map[newName] || []), ...map[old]];
      delete map[old];
      setSetsMap(map);
    }
    setAltMenu(null);
  };

  const daySetsMap = () => Object.fromEntries(
    (day.exercises || []).filter((ex) => setsMap[ex.name]?.length).map((ex) => [ex.name, setsMap[ex.name]]),
  );
  const clearDayDraft = () => {
    const names = new Set((day.exercises || []).map((ex) => ex.name));
    setSetsMap(Object.fromEntries(Object.entries(setsMap).filter(([name]) => !names.has(name))));
  };

  const finishWorkout = () => {
    const entries = Object.values(daySetsMap()).map((sets) => sets.filter((s) => !s.warmup)).filter((s) => s.length);
    const doneCount = entries.reduce((n, sets) => n + sets.filter((s) => s.done).length, 0);
    const allCount = entries.reduce((n, sets) => n + sets.length, 0);
    if (!allCount) return setMsg("Önce en az 1 çalışma seti ekle.");
    let useAll = false;
    if (doneCount === 0) {
      if (!window.confirm("Hiç set tamamlandı işaretlenmemiş. Eklediğin tüm setler yapılmış sayılsın mı?")) return;
      useAll = true;
    } else if (doneCount < allCount) {
      if (!window.confirm(`${allCount - doneCount} set işaretlenmedi; sadece tamamlanan ${doneCount} set kaydedilecek. Onaylıyor musun?`)) return;
    }
    const res = buildSessionSave({ setsMap: daySetsMap(), day, history, completedSessions, durationSec: swSeconds, useAll });
    if (!res.ok) return setMsg(res.message);
    setHistory(res.history);
    setCompletedSessions(res.sessions);
    clearDayDraft();
    setSwRunning(false);
    setSwSeconds(0);
    setRest(null);
    navigator.vibrate?.([120, 80, 200]);
    setMsg(res.message);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const finishFocus = (focusSets, durationSec) => {
    setFocusOpen(false);
    if (!focusSets) return setMsg("Odak modu kaydedilmeden kapatıldı; tamamlanan set yoktu.");
    // useAll yok: sadece "tamamlandi" isaretli setler kaydedilir
    const res = buildSessionSave({ setsMap: focusSets, day, history, completedSessions, durationSec, useAll: false });
    if (!res.ok) return setMsg(res.message);
    setHistory(res.history);
    setCompletedSessions(res.sessions);
    clearDayDraft();
    navigator.vibrate?.([120, 80, 200]);
    setMsg(res.message);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const muscleSets = calcWeeklyMuscleSets(completedSessions, program, history);
  const prs = prList(history).slice(0, 12);
  const totalTonnage = completedSessions.reduce((s, x) => s + (Number(x.tonnage) || 0), 0);
  const deload = deloadCheck(history, program);
  const fmtSW = (sec) => [Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), sec % 60].map((v) => String(v).padStart(2, "0")).join(":");

  return (
    <div className="space-y-3.5 pb-36">
      {/* Hafta ritmi */}
      <section className="card p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-extrabold text-[15px]">Upper / Lower <span className="text-lime">• Makina</span></p>
            <p className="text-[11px] text-slate-400 mt-0.5">Otomatik overload • dinlenme sayacı • PR takibi</p>
          </div>
          {profile.deloadMode && (
            <span className="text-[11px] font-extrabold px-2.5 py-1.5 rounded-full bg-violet-400/15 text-violet-300 border border-violet-400/35">DELOAD %70</span>
          )}
        </div>
        <div className="grid grid-cols-7 gap-1.5 mt-3.5">
          {WEEK_RHYTHM.map((item, i) => {
            const active = item.code !== "OFF";
            const isToday = i === todayDow;
            return (
              <div key={item.d} className={`rounded-xl py-2 text-center border ${active ? "bg-lime/10 border-lime/30 text-lime" : "bg-oled/60 border-line text-slate-500"} ${isToday ? "ring-2 ring-lime/70" : ""}`}>
                <div className="text-[11px] font-extrabold">{item.d}</div>
                <div className="text-[9px] font-bold opacity-80">{item.code}</div>
              </div>
            );
          })}
        </div>
      </section>

      {deload.suggested && !profile.deloadMode && (
        <div className="rounded-3xl border border-rose-400/30 bg-rose-400/[0.07] p-4 flex gap-3">
          <AlertTriangle size={20} className="text-rose-300 shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed">
            <p className="font-extrabold text-rose-300 text-sm">Deload zamanı olabilir</p>
            <p className="text-slate-200 mt-1">{deload.reasons.join(" • ")}. 1 hafta %70 ağırlık önerilir; Ayarlar'dan Deload'u açarsan hedefler otomatik düşer.</p>
          </div>
        </div>
      )}

      {/* Alt sekme */}
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => setSubTab("workout")}
          className={`min-h-[52px] rounded-2xl text-sm font-extrabold border press ${subTab === "workout" ? "bg-lime text-oled border-lime shadow-glow" : "bg-card border-line text-slate-300"}`}>
          İDMAN
        </button>
        <button onClick={() => setSubTab("analytics")}
          className={`min-h-[52px] rounded-2xl text-sm font-extrabold border flex items-center justify-center gap-1.5 press ${subTab === "analytics" ? "bg-sky-400 text-oled border-sky-400" : "bg-card border-line text-slate-300"}`}>
          <BarChart3 size={17} /> ANALİZ & PR
        </button>
      </div>

      {subTab === "analytics" && (
        <div className="space-y-3.5 animate-fade-up">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="card p-3.5 text-center">
              <p className="label">Toplam Tonaj</p>
              <p className="text-lg font-extrabold text-sky-300 tabular-nums mt-1">{(totalTonnage / 1000).toFixed(1)}t</p>
            </div>
            <div className="card p-3.5 text-center">
              <p className="label">İdman</p>
              <p className="text-lg font-extrabold text-lime tabular-nums mt-1">{completedSessions.length}</p>
            </div>
            <div className="card p-3.5 text-center">
              <p className="label">Bu Hafta</p>
              <p className="text-lg font-extrabold tabular-nums mt-1">
                {completedSessions.filter((s) => s.date >= weekAgoKey).length}/4
              </p>
            </div>
          </div>

          <section className="card p-4 space-y-3">
            <h3 className="font-extrabold text-[15px]">Haftalık Kas Setleri <span className="text-[11px] text-slate-400 font-semibold">(son 7 gün, hedef 10-20)</span></h3>
            {Object.keys(muscleSets).length === 0 && <p className="text-xs text-slate-400">Son 7 günde kayıtlı set yok.</p>}
            {Object.entries(muscleSets).sort((a, b) => b[1] - a[1]).map(([m, c]) => (
              <div key={m}>
                <div className="flex justify-between text-xs font-bold mb-1">
                  <span>{m}</span>
                  <span className={`tabular-nums ${c >= 10 ? "text-lime" : "text-amber-300"}`}>{c} set</span>
                </div>
                <Bar value={c} max={20} color={c >= 10 ? "#A3E635" : "#FBBF24"} />
              </div>
            ))}
          </section>

          <section className="card p-4 space-y-2">
            <h3 className="font-extrabold text-[15px] flex items-center gap-2"><Trophy size={17} className="text-amber-300" /> PR & Tahmini 1RM</h3>
            {prs.map((p) => (
              <div key={p.name} className="flex items-center justify-between gap-2 bg-oled/60 border border-line rounded-2xl px-3.5 py-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-bold truncate">{p.name}</p>
                  <p className="text-[11px] text-slate-500">{p.sessions} kayıt{p.bestDate ? ` • en ağır: ${p.bestDate}` : ""}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-extrabold text-lime tabular-nums">{p.bestKg} kg</p>
                  <p className="text-[11px] text-slate-400 tabular-nums">1RM ~{p.best1RM} kg</p>
                </div>
              </div>
            ))}
          </section>

          <section className="card p-4 space-y-2">
            <h3 className="font-extrabold text-[15px] flex items-center gap-2"><History size={17} className="text-sky-300" /> Son İdmanlar</h3>
            {[...completedSessions].slice(-6).reverse().map((s, i) => (
              <div key={i} className="flex items-center justify-between gap-2 bg-oled/60 border border-line rounded-2xl px-3.5 py-3 text-xs">
                <div className="min-w-0">
                  <p className="font-bold truncate">{s.title}</p>
                  <p className="text-slate-500 mt-0.5">{s.date}{s.durationSec ? ` • ${Math.round(s.durationSec / 60)} dk` : ""}{s.prs?.length ? ` • 🏆 ${s.prs.join(", ")}` : ""}</p>
                </div>
                <p className="font-extrabold tabular-nums shrink-0">{Number(s.tonnage).toLocaleString("tr-TR")} kg</p>
              </div>
            ))}
          </section>
        </div>
      )}

      {subTab === "workout" && (
        <>
          {/* Odak modu başlat */}
          <button onClick={() => setFocusOpen(true)} className="btn-primary !min-h-[64px] !text-base !rounded-3xl">
            <Play size={22} /> Antrenmana Başla — {day.code}
          </button>
          <p className="text-center text-[11px] text-slate-500 -mt-1.5">
            Tek hareket, tek set: gir → mola → sıradaki. Scroll yok.
            {lifeMode !== "normal" ? ` Aktif mod: ${LIFE_MODES[lifeMode]?.label || lifeMode}.` : ""}
          </p>
          {focusOpen && (
            <FocusWorkout day={day} profile={profile} history={history}
              onFinish={finishFocus} onExit={() => setFocusOpen(false)} />
          )}

          {/* Kronometre + tonaj */}
          <section className="card p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-full ${swRunning ? "bg-lime animate-pulse" : "bg-slate-600"}`} />
                <span className="text-xl font-extrabold tabular-nums">{fmtSW(swSeconds)}</span>
                <button aria-label={swRunning ? "Duraklat" : "Başlat"} onClick={() => setSwRunning(!swRunning)}
                  className="min-w-[48px] min-h-[48px] rounded-2xl bg-lime/15 border border-lime/30 text-lime flex items-center justify-center press">
                  {swRunning ? <Pause size={19} /> : <Play size={19} />}
                </button>
                <button aria-label="Sıfırla" onClick={() => { setSwRunning(false); setSwSeconds(0); }}
                  className="min-w-[48px] min-h-[48px] rounded-2xl bg-card2 border border-line text-slate-400 flex items-center justify-center press">
                  <RotateCcw size={17} />
                </button>
              </div>
              <div className="text-right">
                <p className="label">Canlı Tonaj</p>
                <p className="text-xl font-extrabold text-sky-300 tabular-nums">{telemetry.tonnage.toLocaleString("tr-TR")} kg</p>
                <p className="text-[11px] text-slate-400 tabular-nums">{telemetry.done}/{telemetry.total} set</p>
              </div>
            </div>
            <div className="mt-3"><Bar value={telemetry.pct} max={100} height={10} /></div>
          </section>

          {/* Gün seçimi */}
          <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${program.length}, minmax(0,1fr))` }}>
            {program.map((d, i) => (
              <button key={d.id} onClick={() => setDayIdx(i)}
                className={`min-h-[56px] rounded-2xl border font-extrabold press ${dayIdx === i ? "bg-lime text-oled border-lime shadow-glow" : "bg-card border-line text-slate-300"}`}>
                <span className="block text-sm">{d.shortDay}</span>
                <span className="block text-[10px] opacity-75">{d.code}</span>
              </button>
            ))}
          </div>
          <div className="px-1">
            <p className="font-extrabold">{day.code} — {day.title}</p>
            <p className="text-xs text-slate-400 mt-0.5">{day.subtitle}</p>
          </div>

          {plateKg !== null && (
            <div className="card !border-sky-400/40 p-4 flex items-center justify-between gap-3 animate-pop">
              <p className="text-sm"><b className="tabular-nums">{plateKg} kg</b> → tek taraf: <b className="text-lime tabular-nums">{calcPlates(plateKg).join(" + ") || "sadece bar"}</b>
                <span className="block text-[11px] text-slate-400 mt-0.5">20 kg bar varsayımı</span></p>
              <button aria-label="Kapat" onClick={() => setPlateKg(null)} className="min-w-[48px] min-h-[48px] rounded-2xl bg-card2 flex items-center justify-center text-rose-300 press"><X size={19} /></button>
            </div>
          )}

          {msg && (
            <div className="rounded-3xl p-4 bg-lime/10 border border-lime/40 text-lime text-[13px] font-bold flex items-start gap-2.5 animate-pop">
              <Trophy size={19} className="shrink-0 mt-0.5" /><span className="leading-relaxed">{msg}</span>
            </div>
          )}

          {/* Egzersiz kartları */}
          <div className="space-y-3.5">
            {day.exercises.map((ex, exIdx) => {
              const histList = history[ex.name] || [];
              const last = [...histList].sort((a, b) => a.date.localeCompare(b.date)).slice(-1)[0];
              const { bestKg, best1RM } = exerciseBest(histList);
              const plan = overloadSuggestion(ex, histList, { factor });
              const cur = setsMap[ex.name] || [];
              const allDone = cur.length > 0 && cur.every((s) => s.done);
              const kgStep = ex.type === "compound" ? 2.5 : 1.25;
              return (
                <section key={ex.id} className={`card p-4 space-y-3 ${allDone ? "!border-lime/50" : ""}`}>
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-extrabold bg-lime/15 text-lime px-2 py-1 rounded-full">{ex.muscle}</span>
                        <span className="text-[10px] font-bold bg-card2 text-slate-400 px-2 py-1 rounded-full">{ex.type === "compound" ? "Compound • 150sn" : "İzolasyon • 90sn"}</span>
                        {bestKg > 0 && (
                          <span className="text-[10px] font-extrabold bg-rose-400/15 text-rose-300 px-2 py-1 rounded-full flex items-center gap-1">
                            <Flame size={11} /> PR {bestKg}kg • 1RM {best1RM}
                          </span>
                        )}
                      </div>
                      <h3 className="font-extrabold text-[15px] mt-1.5 leading-snug">{ex.name}</h3>
                      <p className="text-[11px] text-slate-400 mt-0.5">{ex.target} • {ex.cue}</p>
                    </div>
                    <div className="flex gap-1.5 shrink-0">
                      <button aria-label="Plaka hesabı" onClick={() => setPlateKg(plan.targetKg)}
                        className="min-w-[48px] min-h-[48px] rounded-2xl bg-card2 border border-line text-amber-300 flex items-center justify-center press"><Disc size={19} /></button>
                      <button aria-label="Alternatif egzersiz" onClick={() => setAltMenu(altMenu === exIdx ? null : exIdx)}
                        className="min-w-[48px] min-h-[48px] rounded-2xl bg-card2 border border-line text-sky-300 flex items-center justify-center press"><RefreshCw size={18} /></button>
                    </div>
                  </div>

                  {altMenu === exIdx && (
                    <div className="bg-oled/70 border border-line rounded-2xl p-2 space-y-1 animate-pop">
                      <p className="label px-2 pt-1">Alternatifle değiştir</p>
                      {(ex.alts || []).map((alt) => (
                        <button key={alt} onClick={() => swapAlt(exIdx, alt)}
                          className="w-full min-h-[48px] text-left px-3 rounded-xl text-sm font-semibold hover:bg-card2 press">{alt}</button>
                      ))}
                      {!(ex.alts || []).length && <p className="text-xs text-slate-400 px-2 py-2">Alternatif tanımlı değil.</p>}
                    </div>
                  )}

                  {/* Makina hedefi */}
                  <div className={`rounded-2xl border p-3 ${plan.status === "up" ? "bg-lime/[0.08] border-lime/40" : "bg-oled/60 border-line"}`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-extrabold flex items-center gap-1.5 text-slate-300">
                        <Target size={14} className="text-sky-300" /> HEDEF {plan.targetSets} × {plan.minR}-{plan.maxR}
                      </p>
                      <p className="text-sm font-extrabold text-lime tabular-nums flex items-center gap-1">
                        {plan.status === "up" && <TrendingUp size={15} />}
                        {plan.targetKg} kg × {plan.targetRep}{plan.deltaKg > 0 ? ` (+${plan.deltaKg})` : ""}
                      </p>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed mt-1.5">{plan.message}</p>
                    {last && (
                      <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                        Son ({last.date}): {last.sets.map((s) => `${s.kg}×${s.r}`).join(" • ")}
                      </p>
                    )}
                  </div>

                  {/* Setler */}
                  {cur.map((s, si) => {
                    const isPR = !s.warmup && bestKg > 0 && Number(s.kg) > bestKg;
                    return (
                      <div key={si} className={`rounded-2xl border p-2.5 space-y-2 ${s.done ? "bg-lime/[0.06] border-lime/35" : "bg-oled/50 border-line"}`}>
                        <div className="flex items-center gap-2">
                          <button onClick={() => updSet(ex, si, { warmup: !s.warmup })}
                            className={`min-w-[52px] min-h-[48px] rounded-xl text-[10px] font-extrabold press ${s.warmup ? "bg-amber-400/20 text-amber-300" : "bg-sky-400/15 text-sky-300"}`}>
                            {s.warmup ? "ISINMA" : `SET ${si + 1}`}
                          </button>
                          <div className="flex-1">
                            <Stepper value={s.kg} step={kgStep} decimals={2} suffix="kg" accent={isPR}
                              onChange={(v) => updSet(ex, si, { kg: v })} />
                          </div>
                          <span className="text-slate-500 font-bold">×</span>
                          <div className="w-[118px] shrink-0">
                            <Stepper value={s.r} step={1} max={100} suffix="tekrar"
                              onChange={(v) => updSet(ex, si, { r: v })} />
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-extrabold text-slate-500 mr-0.5">RPE</span>
                          {RPE_OPTIONS.map((rpe) => (
                            <button key={rpe} onClick={() => updSet(ex, si, { rpe: s.rpe === rpe ? null : rpe })}
                              className={`min-w-[40px] min-h-[40px] rounded-xl text-xs font-extrabold border press tabular-nums ${s.rpe === rpe ? "bg-violet-400 text-oled border-violet-400" : "bg-card2 border-line text-slate-400"}`}>
                              {rpe}
                            </button>
                          ))}
                          {isPR && <span className="pr-pulse ml-1 text-[10px] font-extrabold bg-rose-400/20 text-rose-300 px-2 py-1.5 rounded-full">🏆 PR</span>}
                          <div className="flex-1" />
                          <button aria-label="Seti sil" onClick={() => delSet(ex.name, si)}
                            className="min-w-[44px] min-h-[44px] rounded-xl text-rose-400 flex items-center justify-center press"><Trash2 size={17} /></button>
                          <button aria-label={s.done ? "Tamamlandı işaretini kaldır" : "Seti tamamla"}
                            onClick={() => updSet(ex, si, { done: !s.done })}
                            className={`min-w-[56px] min-h-[48px] rounded-xl flex items-center justify-center press ${s.done ? "bg-lime text-oled shadow-glow" : "bg-card2 border border-line text-slate-400"}`}>
                            <CheckCircle2 size={22} />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  <div className="grid grid-cols-[1fr_auto] gap-2">
                    <button onClick={() => addSet(ex)}
                      className="min-h-[52px] rounded-2xl bg-card2 border border-line text-sm font-extrabold text-lime flex items-center justify-center gap-1.5 press">
                      <Plus size={18} /> Set Ekle
                      <span className="text-slate-400 font-semibold tabular-nums">
                        ({cur.length ? `${cur[cur.length - 1].kg}×${cur[cur.length - 1].r}` : `${plan.targetKg}×${plan.targetRep}`})
                      </span>
                    </button>
                    {cur.length > 0 && (
                      <button onClick={() => addSet(ex, true)} aria-label="Önceki seti kopyala"
                        className="min-w-[56px] min-h-[52px] rounded-2xl bg-card2 border border-line text-sky-300 flex items-center justify-center press">
                        <Copy size={18} />
                      </button>
                    )}
                  </div>
                </section>
              );
            })}
          </div>

          <button onClick={finishWorkout} className="btn-primary !min-h-[60px] !text-base">
            <Trophy size={20} /> İdmanı Bitir & Kaydet
          </button>
          <p className="text-center text-[11px] text-slate-500">Setler taslak olarak saklanır; uygulama kapansa bile kaybolmaz.</p>
        </>
      )}

      {/* Dinlenme sayacı (sabit alt bar) */}
      {rest && (
        <div className="fixed bottom-24 left-0 right-0 z-40 px-4">
          <div className="max-w-md mx-auto card !border-lime/50 p-3.5 shadow-glow animate-pop">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Timer size={22} className="text-lime shrink-0" />
                <div className="min-w-0">
                  <p className="text-[22px] font-extrabold leading-none tabular-nums text-lime">
                    {Math.floor(rest.left / 60)}:{String(rest.left % 60).padStart(2, "0")}
                  </p>
                  <p className="text-[10px] text-slate-400 truncate mt-0.5">Dinlenme • {rest.label}</p>
                </div>
              </div>
              <div className="flex gap-1.5 shrink-0">
                <button onClick={() => setRest((r) => r && { ...r, left: r.left + 30, total: r.total + 30 })}
                  className="min-h-[48px] px-3.5 rounded-xl bg-card2 border border-line text-xs font-extrabold press">+30sn</button>
                <button onClick={() => { clearInterval(restRef.current); setRest(null); }}
                  className="min-h-[48px] px-3.5 rounded-xl bg-rose-400/15 border border-rose-400/35 text-rose-300 text-xs font-extrabold press">Atla</button>
              </div>
            </div>
            <div className="mt-2.5"><Bar value={rest.total - rest.left} max={rest.total} /></div>
          </div>
        </div>
      )}
    </div>
  );
}
