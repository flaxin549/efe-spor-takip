/// ODAK MODU — tek elle, set set ilerleyen tam ekran idman akışı.
/// Akış: exercise (set gir) → rest (kilitli mola sayacı) → sıradaki set/hareket → summary.
/// Taslak localStorage "efe_focus_draft" içinde saklanır; aynı gün aynı gün
/// programı tekrar açılırsa kaldığı yerden devam eder.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check, ChevronRight, Flag, Plus, Repeat, SkipForward, Timer, Trash2, X,
} from "lucide-react";
import { Bar, Stepper } from "./ui";
import { overloadSuggestion } from "../utils/machine";
import { loadFactor } from "../utils/modes";
import { localDateKey } from "../utils/storage";

const DRAFT_KEY = "efe_focus_draft";
const RPE_OPTIONS = [6, 7, 8, 9, 10];

const fmtClock = (sec) => {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const p = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${p(m)}:${p(r)}` : `${p(m)}:${p(r)}`;
};
const round05 = (v) => Math.round(v / 0.5) * 0.5;

export default function FocusWorkout({ day, profile, history, onFinish, onExit }) {
  const factor = loadFactor(profile);
  const planFor = (ex) => overloadSuggestion(ex, history?.[ex.name] || [], { factor });
  const defaultSets = (ex) => {
    const plan = planFor(ex);
    const hasHist = (history?.[ex.name] || []).length > 0;
    const kg = ex.homeKg && !hasHist ? round05(ex.homeKg * factor) : plan.targetKg;
    return Array.from({ length: plan.targetSets || 3 }, () => ({
      kg, r: plan.targetRep, rpe: null, done: false, warmup: false,
    }));
  };

  // --- başlangıç durumu: taslak varsa devam, yoksa hedef setlerle hazırla ---
  const [initial] = useState(() => {
    const baseExercises = (day.exercises || []).map((ex) => ({ ...ex, alts: [...(ex.alts || [])] }));
    let draft = null;
    try { draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null"); } catch { /* taslak yok */ }
    if (draft && draft.date === localDateKey() && draft.dayId === day.id && draft.setsMap) {
      const exercises = Array.isArray(draft.exercises) && draft.exercises.length ? draft.exercises : baseExercises;
      const setsMap = { ...draft.setsMap };
      exercises.forEach((ex) => { if (!Array.isArray(setsMap[ex.name])) setsMap[ex.name] = defaultSets(ex); });
      const exIdx = Math.min(Math.max(0, draft.exIdx || 0), exercises.length - 1);
      const curLen = (setsMap[exercises[exIdx]?.name] || []).length;
      return {
        exercises, setsMap, exIdx,
        setIdx: Math.min(Math.max(0, draft.setIdx || 0), Math.max(0, curLen - 1)),
        skipped: Array.isArray(draft.skipped) ? draft.skipped : [],
        phase: draft.phase === "summary" ? "summary" : "exercise",
        // Sabah yarim kalan taslak aksam acilirsa sure sisirmesin
        startedAt: draft.startedAt && Date.now() - draft.startedAt < 3 * 3600000 ? draft.startedAt : Date.now(),
      };
    }
    const setsMap = {};
    baseExercises.forEach((ex) => { setsMap[ex.name] = defaultSets(ex); });
    return { exercises: baseExercises, setsMap, exIdx: 0, setIdx: 0, skipped: [], phase: "exercise", startedAt: Date.now() };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });

  const [exercises, setExercises] = useState(initial.exercises);
  const [setsMap, setSetsMap] = useState(initial.setsMap);
  const [exIdx, setExIdx] = useState(initial.exIdx);
  const [setIdx, setSetIdx] = useState(initial.setIdx);
  const [skipped, setSkipped] = useState(initial.skipped);
  const [phase, setPhase] = useState(initial.phase); // "exercise" | "rest" | "summary"
  const [rest, setRest] = useState(null); // {left, total, next:{exIdx,setIdx}|null, doneLabel}
  const [showAlts, setShowAlts] = useState(false);
  const [elapsed, setElapsed] = useState(() => Math.floor((Date.now() - initial.startedAt) / 1000));
  const startedAtRef = useRef(initial.startedAt);
  const finishedRef = useRef(false);

  // --- süre sayacı ---
  useEffect(() => {
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000)), 1000);
    return () => clearInterval(t);
  }, []);

  // --- taslağı her değişiklikte sakla ---
  useEffect(() => {
    if (finishedRef.current) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        date: localDateKey(), dayId: day.id, setsMap, exIdx, setIdx,
        startedAt: startedAtRef.current, exercises, skipped, phase,
      }));
    } catch { /* depolama yok */ }
  }, [setsMap, exIdx, setIdx, exercises, skipped, phase, day.id]);

  const goNext = (target) => {
    setRest(null);
    setShowAlts(false);
    if (!target) { setPhase("summary"); return; }
    setExIdx(target.exIdx);
    setSetIdx(target.setIdx);
    setPhase("exercise");
  };

  // --- mola sayacı: bitince titre + sıradaki sete/harekete geç ---
  useEffect(() => {
    if (phase !== "rest" || !rest) return;
    const t = setTimeout(() => {
      if (rest.left <= 1) {
        navigator.vibrate?.([250, 120, 250, 120, 400]);
        goNext(rest.next);
      } else {
        setRest((r) => (r ? { ...r, left: r.left - 1 } : r));
      }
    }, 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, rest]);

  const ex = exercises[exIdx];
  const curSets = ex ? setsMap[ex.name] || [] : [];
  const curSet = curSets[setIdx];
  const plan = useMemo(() => (ex ? planFor(ex) : null), [ex?.name]); // eslint-disable-line react-hooks/exhaustive-deps

  const totals = useMemo(() => {
    let done = 0, total = 0, tonnage = 0;
    exercises.forEach((e, i) => {
      (setsMap[e.name] || []).forEach((s) => {
        // Atlanan hareketin yapilmis seti gercek is; totala da done'a da girer.
        // Yapilmamis atlanan setler totala girmez (ozet/confirm tutarli olsun).
        if (s.done) { done += 1; total += 1; tonnage += (Number(s.kg) || 0) * (Number(s.r) || 0); }
        else if (!skipped.includes(i)) total += 1;
      });
    });
    return { done, total, tonnage: Math.round(tonnage) };
  }, [exercises, setsMap, skipped]);

  // --- yardımcılar ---
  const updSet = (exName, i, patch) => {
    const next = [...(setsMap[exName] || [])];
    if (!next[i]) return;
    next[i] = { ...next[i], ...patch };
    setSetsMap({ ...setsMap, [exName]: next });
  };

  /// fromExIdx sonrasındaki ilk yapılmamış setin konumu; yoksa null (özet)
  const nextPosition = (fromEx, fromSet, map, skipArr) => {
    const sets = map[exercises[fromEx]?.name] || [];
    if (fromSet + 1 < sets.length) return { exIdx: fromEx, setIdx: fromSet + 1 };
    for (let i = fromEx + 1; i < exercises.length; i++) {
      if (skipArr.includes(i)) continue;
      const arr = map[exercises[i].name] || [];
      const idx = arr.findIndex((s) => !s.done);
      if (idx >= 0) return { exIdx: i, setIdx: idx };
    }
    return null;
  };

  const finishSet = () => {
    if (!ex || !curSet) return;
    const next = [...curSets];
    next[setIdx] = { ...next[setIdx], done: true };
    const map = { ...setsMap, [ex.name]: next };
    setSetsMap(map);
    navigator.vibrate?.(60);
    const sec = ex.restSec || (ex.type === "compound" ? 150 : 90);
    setRest({
      left: sec, total: sec,
      next: nextPosition(exIdx, setIdx, map, skipped),
      doneLabel: `${ex.name} • ${next[setIdx].kg} kg × ${next[setIdx].r}${next[setIdx].rpe ? ` • RPE ${next[setIdx].rpe}` : ""}`,
    });
    setPhase("rest");
  };

  const skipExercise = () => {
    const skipArr = skipped.includes(exIdx) ? skipped : [...skipped, exIdx];
    setSkipped(skipArr);
    // sıradaki harekete geç (bu hareketin kalan setlerini atla)
    let target = null;
    for (let i = exIdx + 1; i < exercises.length; i++) {
      if (skipArr.includes(i)) continue;
      const idx = (setsMap[exercises[i].name] || []).findIndex((s) => !s.done);
      if (idx >= 0) { target = { exIdx: i, setIdx: idx }; break; }
    }
    goNext(target);
  };

  const swapAlt = (newName) => {
    if (!ex || newName === ex.name) return;
    const oldName = ex.name;
    setExercises(exercises.map((e, i) => (i === exIdx
      ? { ...e, name: newName, alts: (e.alts || []).map((a) => (a === newName ? oldName : a)) }
      : e)));
    const moved = setsMap[oldName] || [];
    const map = { ...setsMap };
    delete map[oldName];
    map[newName] = map[newName] ? [...map[newName], ...moved] : moved;
    setSetsMap(map);
    setShowAlts(false);
  };

  const addExtraSet = () => {
    if (!ex) return;
    const base = curSet || curSets[curSets.length - 1] || { kg: ex.homeKg || 20, r: 10 };
    setSetsMap({ ...setsMap, [ex.name]: [...curSets, { kg: base.kg, r: base.r, rpe: null, done: false, warmup: false }] });
  };

  const exit = () => {
    const msg = phase === "summary"
      ? "Kaydetmeden çıkmak istediğine emin misin? Setler taslakta kalır, bugün tekrar açarsan devam edebilirsin."
      : "İdmanı yarıda bırakmak istediğine emin misin? Setler taslakta kalır, bugün tekrar açarsan devam edebilirsin.";
    if (window.confirm(msg)) onExit?.();
  };

  const saveAndFinish = () => {
    const undone = totals.total - totals.done;
    if (totals.done === 0) {
      if (!window.confirm("Hiç set tamamlanmamış. Kaydetmeden bitirilsin mi? Taslak silinir.")) return;
      finishedRef.current = true;
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* yoksay */ }
      onFinish?.(null, 0);
      return;
    } else if (undone > 0) {
      if (!window.confirm(`${undone} set tamamlanmadı; sadece tamamlanan ${totals.done} set kaydedilecek. Onaylıyor musun?`)) return;
    }
    finishedRef.current = true;
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* yoksay */ }
    onFinish?.(setsMap, Math.floor((Date.now() - startedAtRef.current) / 1000));
  };

  const backToWorkout = () => {
    for (let i = 0; i < exercises.length; i++) {
      if (skipped.includes(i)) continue;
      const idx = (setsMap[exercises[i].name] || []).findIndex((s) => !s.done);
      if (idx >= 0) { setExIdx(i); setSetIdx(idx); setPhase("exercise"); return; }
    }
  };

  // --- özet ekranı yardımcıları ---
  const summaryAddSet = (e, i) => {
    const arr = setsMap[e.name] || [];
    const base = arr[arr.length - 1] || defaultSets(e)[0];
    setSetsMap({ ...setsMap, [e.name]: [...arr, { kg: base.kg, r: base.r, rpe: null, done: false, warmup: false }] });
    if (skipped.includes(i)) setSkipped(skipped.filter((x) => x !== i));
  };
  const summaryDelSet = (e, si) =>
    setSetsMap({ ...setsMap, [e.name]: (setsMap[e.name] || []).filter((_, idx) => idx !== si) });

  const nextEx = rest?.next ? exercises[rest.next.exIdx] : null;
  const nextSet = rest?.next && nextEx ? (setsMap[nextEx.name] || [])[rest.next.setIdx] : null;

  return (
    <div className="fixed inset-0 z-50 bg-oled flex flex-col pt-[calc(max(env(safe-area-inset-top),36px)+10px)]">
      {/* Üst bar */}
      <div className="shrink-0 px-4 pb-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="label">{day.code} • Odak Modu{factor < 1 ? ` • %${Math.round(factor * 100)} yük` : ""}</p>
            <h2 className="font-extrabold text-lg truncate">{day.title}</h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="chip tabular-nums"><Timer size={14} className="text-lime" />{fmtClock(elapsed)}</span>
            <button type="button" onClick={exit} aria-label="Yarıda bırak"
              className="min-w-[44px] min-h-[44px] rounded-full bg-card2 border border-line flex items-center justify-center text-slate-300 press">
              <X size={20} />
            </button>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <Bar value={totals.done} max={Math.max(1, totals.total)} />
          <span className="text-xs font-bold text-slate-400 tabular-nums shrink-0">{totals.done}/{totals.total} set</span>
        </div>
      </div>

      {/* İçerik */}
      <div className="flex-1 overflow-y-auto px-4 pb-4">
        {phase === "exercise" && ex && curSet && (
          <div className="space-y-4">
            <div>
              <p className="text-sm font-bold text-lime">
                Hareket {exIdx + 1}/{exercises.length} • Set {setIdx + 1}/{curSets.length}
              </p>
              <h3 className="text-[28px] leading-tight font-extrabold mt-1">{ex.name}</h3>
              <p className="text-sm text-slate-400 mt-1">
                {ex.muscle}{ex.target ? ` • ${ex.target}` : ""} • {ex.repRange} tekrar
              </p>
              {ex.cue && <p className="text-sm text-slate-300 mt-2">💡 {ex.cue}</p>}
            </div>

            {/* Hedef + son performans */}
            <div className="card-lime p-4 space-y-1.5">
              <p className="label text-lime">Hedef</p>
              <p className="font-extrabold text-xl tabular-nums">
                {curSet.kg} kg × {plan?.targetRep} tekrar
                <span className="text-sm font-bold text-slate-400"> ({ex.repRange} aralığı)</span>
              </p>
              {plan?.message && <p className="text-[13px] text-slate-300">{plan.message}</p>}
              {plan?.lastSets?.length > 0 && (
                <p className="text-[13px] text-slate-400 tabular-nums">
                  Son performans ({plan.lastDate}): {plan.lastSets.map((s) => `${s.kg}×${s.r}`).join(" • ")}
                </p>
              )}
            </div>

            {/* Önceki setler (bu hareket) */}
            {curSets.some((s) => s.done) && (
              <div className="flex flex-wrap gap-1.5">
                {curSets.map((s, i) => s.done && (
                  <span key={i} className="chip tabular-nums !text-lime border-lime/30">
                    <Check size={13} /> {i + 1}. set: {s.kg}×{s.r}{s.rpe ? ` RPE${s.rpe}` : ""}
                  </span>
                ))}
              </div>
            )}

            {/* Aktif set girişi */}
            <div className="card p-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="label mb-1.5">Ağırlık (kg)</p>
                  <Stepper value={curSet.kg} accent decimals={2}
                    step={ex.type === "compound" ? 2.5 : 1.25} min={0} max={500} suffix="kg"
                    onChange={(v) => updSet(ex.name, setIdx, { kg: v })} />
                </div>
                <div>
                  <p className="label mb-1.5">Tekrar</p>
                  <Stepper value={curSet.r} accent step={1} min={0} max={100} suffix="tekrar"
                    onChange={(v) => updSet(ex.name, setIdx, { r: v })} />
                </div>
              </div>
              <div>
                <p className="label mb-1.5">RPE (zorluk)</p>
                <div className="grid grid-cols-5 gap-2">
                  {RPE_OPTIONS.map((v) => (
                    <button key={v} type="button"
                      onClick={() => updSet(ex.name, setIdx, { rpe: curSet.rpe === v ? null : v })}
                      className={`min-h-[52px] rounded-2xl border font-extrabold text-base press ${
                        curSet.rpe === v
                          ? "bg-lime text-oled border-lime"
                          : "bg-card2 border-line text-slate-300"}`}>
                      {v}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Alternatifler */}
            {showAlts && (ex.alts || []).length > 0 && (
              <div className="card p-3 space-y-2">
                <p className="label px-1">Alternatifle değiştir (setler taşınır)</p>
                {ex.alts.map((alt) => (
                  <button key={alt} type="button" onClick={() => swapAlt(alt)}
                    className="btn-ghost w-full !justify-between px-4">
                    <span className="text-left">{alt}</span><Repeat size={16} className="text-lime shrink-0" />
                  </button>
                ))}
              </div>
            )}

            {/* İkincil aksiyonlar */}
            <div className="grid grid-cols-3 gap-2">
              <button type="button" onClick={addExtraSet} className="btn-ghost min-h-[56px] flex-col !gap-0.5 text-xs">
                <Plus size={18} className="text-lime" /> Ekstra Set
              </button>
              <button type="button" onClick={() => setShowAlts(!showAlts)} disabled={!(ex.alts || []).length}
                className="btn-ghost min-h-[56px] flex-col !gap-0.5 text-xs disabled:opacity-40">
                <Repeat size={18} className="text-lime" /> Alternatif
              </button>
              <button type="button" onClick={skipExercise} className="btn-ghost min-h-[56px] flex-col !gap-0.5 text-xs">
                <SkipForward size={18} className="text-amber-300" /> Hareketi Atla
              </button>
            </div>
          </div>
        )}

        {phase === "rest" && rest && (
          <div className="space-y-5 pt-2">
            <div className="text-center space-y-1">
              <p className="label">Mola — set kilitli, sadece dinlen</p>
              <p className="text-[84px] leading-none font-extrabold tabular-nums text-lime">{fmtClock(rest.left)}</p>
              <p className="text-sm text-slate-400 tabular-nums">✅ {rest.doneLabel}</p>
            </div>
            <Bar value={rest.total - rest.left} max={rest.total} height={12} />
            <div className="card p-4">
              {rest.next && nextEx ? (
                <>
                  <p className="label">Sıradaki</p>
                  <p className="font-extrabold text-lg mt-1">
                    {nextEx.name}
                    <span className="text-slate-400 text-sm font-bold"> • Set {rest.next.setIdx + 1}/{(setsMap[nextEx.name] || []).length}</span>
                  </p>
                  {nextSet && (
                    <p className="text-slate-300 tabular-nums mt-0.5">Hedef: {nextSet.kg} kg × {nextSet.r} tekrar</p>
                  )}
                  {nextEx.cue && <p className="text-sm text-slate-400 mt-1.5">💡 {nextEx.cue}</p>}
                </>
              ) : (
                <>
                  <p className="label">Son set tamamlandı</p>
                  <p className="font-extrabold text-lg mt-1">🏁 Mola bitince özet ekranı gelecek</p>
                  <p className="text-slate-400 text-sm mt-0.5 tabular-nums">
                    Şu ana kadar: {totals.done} set • {totals.tonnage.toLocaleString("tr-TR")} kg tonaj
                  </p>
                </>
              )}
            </div>
          </div>
        )}

        {phase === "summary" && (
          <div className="space-y-4">
            <div className="card-lime p-4">
              <p className="label text-lime">İdman Özeti</p>
              <div className="grid grid-cols-3 gap-2 mt-2 text-center">
                <div>
                  <p className="font-extrabold text-xl tabular-nums">{fmtClock(elapsed)}</p>
                  <p className="text-[11px] text-slate-400 font-bold">SÜRE</p>
                </div>
                <div>
                  <p className="font-extrabold text-xl tabular-nums">{totals.done}/{totals.total}</p>
                  <p className="text-[11px] text-slate-400 font-bold">SET</p>
                </div>
                <div>
                  <p className="font-extrabold text-xl tabular-nums">{totals.tonnage.toLocaleString("tr-TR")}</p>
                  <p className="text-[11px] text-slate-400 font-bold">TONAJ (KG)</p>
                </div>
              </div>
              <p className="text-[13px] text-slate-400 mt-2">Kaydetmeden önce setleri buradan düzeltebilirsin.</p>
            </div>

            {exercises.map((e, i) => {
              const arr = setsMap[e.name] || [];
              const isSkipped = skipped.includes(i);
              return (
                <div key={`${e.id || i}-${e.name}`} className={`card p-4 space-y-3 ${isSkipped ? "opacity-60" : ""}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-extrabold truncate">{e.name}</p>
                      <p className="text-xs text-slate-400">{e.muscle} • {e.repRange} tekrar</p>
                    </div>
                    {isSkipped
                      ? <span className="chip shrink-0 !text-amber-300 border-amber-400/30">Atlandı</span>
                      : <span className="chip shrink-0 tabular-nums">{arr.filter((s) => s.done).length}/{arr.length} set</span>}
                  </div>
                  {arr.map((s, si) => (
                    <div key={si} className="flex items-center gap-2">
                      <button type="button" aria-label={s.done ? "Tamamlandı işaretini kaldır" : "Tamamlandı işaretle"}
                        onClick={() => updSet(e.name, si, { done: !s.done })}
                        className={`min-w-[44px] min-h-[48px] rounded-2xl border flex items-center justify-center press shrink-0 ${
                          s.done ? "bg-lime text-oled border-lime" : "bg-card2 border-line text-slate-500"}`}>
                        <Check size={18} />
                      </button>
                      <div className="flex-1 min-w-0">
                        <Stepper value={s.kg} decimals={2} step={e.type === "compound" ? 2.5 : 1.25}
                          min={0} max={500} suffix="kg" onChange={(v) => updSet(e.name, si, { kg: v })} />
                      </div>
                      <div className="w-[118px] shrink-0">
                        <Stepper value={s.r} step={1} min={0} max={100} suffix="tekrar"
                          onChange={(v) => updSet(e.name, si, { r: v })} />
                      </div>
                      <button type="button" aria-label="Seti sil" onClick={() => summaryDelSet(e, si)}
                        className="min-w-[44px] min-h-[48px] rounded-2xl bg-card2 border border-line flex items-center justify-center text-rose-300 press shrink-0">
                        <Trash2 size={17} />
                      </button>
                    </div>
                  ))}
                  {arr.length === 0 && <p className="text-sm text-slate-500">Set yok.</p>}
                  <button type="button" onClick={() => summaryAddSet(e, i)} className="btn-ghost w-full">
                    <Plus size={16} className="text-lime" /> Set Ekle{isSkipped ? " (atlamayı kaldırır)" : ""}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Alt sabit ana butonlar (tek el) */}
      <div className="shrink-0 px-4 pt-2 pb-[calc(max(env(safe-area-inset-bottom),10px)+6px)] bg-oled/95 border-t border-line">
        {phase === "exercise" && (
          <button type="button" onClick={finishSet} disabled={!curSet}
            className="btn-primary min-h-[64px] text-lg disabled:opacity-40">
            <Check size={22} /> Seti Bitir
          </button>
        )}
        {phase === "rest" && rest && (
          <div className="grid grid-cols-2 gap-2">
            <button type="button"
              onClick={() => setRest((r) => (r ? { ...r, left: r.left + 30, total: r.total + 30 } : r))}
              className="btn-ghost min-h-[64px] text-base">
              <Plus size={20} className="text-lime" /> +30 sn
            </button>
            <button type="button" onClick={() => goNext(rest.next)} className="btn-primary min-h-[64px] text-base">
              {rest.next ? "Molayı Atla" : "Özete Geç"} <ChevronRight size={20} />
            </button>
          </div>
        )}
        {phase === "summary" && (
          <div className="space-y-2">
            <button type="button" onClick={saveAndFinish} className="btn-primary min-h-[64px] text-lg">
              <Flag size={20} /> Kaydet ve Bitir
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={backToWorkout} disabled={totals.done >= totals.total}
                className="btn-ghost min-h-[52px] disabled:opacity-40">İdmana Dön</button>
              <button type="button" onClick={exit} className="btn-ghost min-h-[52px] !text-rose-300">
                Kaydetmeden Çık
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
