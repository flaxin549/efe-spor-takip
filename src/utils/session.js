/// İdman kaydı — odak modu ve liste modu aynı mantığı kullanır
import { calc1RM } from "./proHelpers";
import { exerciseBest } from "./machine";
import { localDateKey } from "./storage";

/// setsMap: { egzersizAdı: [{kg,r,rpe,warmup,done}] }
/// Dönüş: { ok, message, history, sessions, session } — state'i çağıran günceller
export function buildSessionSave({ setsMap, day, history, completedSessions, durationSec = 0, useAll = false }) {
  const today = localDateKey();
  let tonnage = 0, totalSets = 0;
  const prs = [];
  const nextHist = { ...history };
  const entries = Object.entries(setsMap || {})
    .map(([exName, sets]) => [exName, (sets || []).filter((s) => !s.warmup)])
    .filter(([, sets]) => sets.length);
  const doneCount = entries.reduce((n, [, sets]) => n + sets.filter((s) => s.done).length, 0);
  const allCount = entries.reduce((n, [, sets]) => n + sets.length, 0);
  if (!allCount) return { ok: false, message: "Önce en az 1 çalışma seti gir." };
  const takeAll = useAll || doneCount === 0;
  entries.forEach(([exName, sets]) => {
    const workSets = (takeAll ? sets : sets.filter((s) => s.done))
      .filter((s) => Number(s.kg) > 0 && Number(s.r) > 0);
    if (!workSets.length) return;
    const { bestKg, best1RM } = exerciseBest(history[exName] || []);
    const newBestKg = Math.max(...workSets.map((s) => Number(s.kg)));
    const newBest1RM = Math.max(...workSets.map((s) => calc1RM(s.kg, s.r)));
    if (bestKg > 0 && (newBestKg > bestKg || newBest1RM > best1RM)) prs.push(exName);
    workSets.forEach((s) => { tonnage += Number(s.kg) * Number(s.r); totalSets += 1; });
    const recorded = workSets.map((s) => ({ kg: Number(s.kg), r: Number(s.r), ...(s.rpe ? { rpe: Number(s.rpe) } : {}) }));
    const list = [...(nextHist[exName] || [])];
    const sameDay = list.findIndex((h) => h.date === today);
    if (sameDay >= 0) list[sameDay] = { ...list[sameDay], sets: [...list[sameDay].sets, ...recorded] };
    else list.push({ date: today, sets: recorded });
    nextHist[exName] = list;
  });
  if (!totalSets) return { ok: false, message: "Kaydedilecek geçerli set yok (kg/tekrar gir)." };
  const session = {
    date: today, dayId: day.id, title: `${day.code}: ${day.title}`,
    tonnage: Math.round(tonnage), sets: totalSets, prs, durationSec,
  };
  return {
    ok: true, session, history: nextHist,
    sessions: [...completedSessions, session],
    message: `İdman kaydedildi: ${session.tonnage.toLocaleString("tr-TR")} kg tonaj, ${totalSets} set${prs.length ? ` • 🏆 PR: ${prs.join(", ")}` : ""}. Makina bir sonraki hedefleri güncelledi.`,
  };
}
