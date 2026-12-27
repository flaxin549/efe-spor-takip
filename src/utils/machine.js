/// MAKİNA MOTORU — progressive overload, deload, kilo trendi, hazır oluş,
/// kaçırılan gün telafisi ve streak hesapları. Saf fonksiyonlar, yan etki yok.
import { calc1RM } from "./proHelpers";
import { localDateKey } from "./storage";
import { slotForPlanMeal } from "./dayLog";

export const WEEKDAY_TO_DAYID = { 1: 1, 2: 2, 4: 3, 5: 4 }; // Pzt UA, Sal LA, Per UB, Cum LB
export const DAYID_TO_WEEKDAY = { 1: 1, 2: 2, 3: 4, 4: 5 };
export const WEEKDAY_NAMES = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];

export function parseRepRange(repRange) {
  const nums = String(repRange || "8-10").match(/\d+/g)?.map(Number) || [8, 10];
  const minR = nums[0] || 8;
  return { minR, maxR: nums[1] || minR };
}

/// Isınma setlerini ayıklar: en ağır setin %75'inden hafif setler çalışma seti sayılmaz
export function workSetsOf(entry) {
  const sets = (entry?.sets || []).filter((s) => Number(s.kg) > 0 && Number(s.r) > 0);
  if (!sets.length) return [];
  const maxKg = Math.max(...sets.map((s) => Number(s.kg)));
  const work = sets.filter((s) => Number(s.kg) >= maxKg * 0.75);
  return work.length ? work : sets;
}

export function exerciseBest(histList) {
  let bestKg = 0, best1RM = 0, bestDate = null;
  (histList || []).forEach((h) => (h.sets || []).forEach((s) => {
    if (Number(s.kg) > bestKg) { bestKg = Number(s.kg); bestDate = h.date; }
    best1RM = Math.max(best1RM, calc1RM(s.kg, s.r));
  }));
  return { bestKg, best1RM, bestDate };
}

/// Progressive overload önerisi
export function overloadSuggestion(ex, histList, { deload = false, factor = 1 } = {}) {
  const { minR, maxR } = parseRepRange(ex.repRange);
  const targetSets = Number(ex.sets) || 3;
  const sorted = [...(histList || [])].sort((a, b) => a.date.localeCompare(b.date));
  const last = sorted[sorted.length - 1];
  const work = last ? workSetsOf(last) : [];
  if (!last || !work.length) {
    const firstKg = ex.homeKg ? Math.round(ex.homeKg * factor * 2) / 2 : 20;
    return {
      status: "first", targetSets, minR, maxR, targetKg: firstKg, targetRep: minR, deltaKg: 0,
      lastDate: null, lastSets: [],
      message: "İlk kayıt: rahat bir ağırlıkla başla, formu kilitle. Sonraki idmanda makina buradan hesaplayacak.",
    };
  }
  const topKg = Math.max(...work.map((s) => Number(s.kg)));
  const hitAll = work.every((s) => Number(s.r) >= maxR);
  const totalReps = work.reduce((s, x) => s + Number(x.r), 0);
  const step = ex.type === "compound" ? 2.5 : topKg >= 20 ? 2.5 : 1.25;
  let targetKg = hitAll ? topKg + step : topKg;
  let targetRep = hitAll ? minR : Math.min(maxR, Math.min(...work.map((s) => Number(s.r))) + 1);
  let status = hitAll ? "up" : "hold";
  let message = hitAll
    ? `Geçen sefer tüm setler ${maxR} tekrarı vurdu → +${step} kg. ${targetKg} kg ile ${minR} tekrardan başla.`
    : `Aynı ağırlık: ${topKg} kg. Toplam tekrarı ${totalReps} → ${totalReps + 1}-${totalReps + 2} yap, üst aralığı (${maxR}) kovala.`;
  const f = deload ? 0.7 : factor;
  if (f < 1) {
    targetKg = Math.round((targetKg * f) / 0.5) * 0.5;
    status = "deload";
    message = `Kademeli yük: %${Math.round(f * 100)} ağırlık (${targetKg} kg), tekrarlar rahat, RPE 7'yi geçme.`;
  }
  return { status, targetSets, minR, maxR, targetKg, targetRep, deltaKg: hitAll ? step : 0, lastDate: last.date, lastSets: last.sets, message };
}

/// Deload tespiti: 3+ haftadır plato/gerileme gösteren egzersizler + düşük hazır oluş
export function deloadCheck(history, program, readinessScore = null) {
  const plateau = [];
  (program || []).forEach((day) => (day.exercises || []).forEach((ex) => {
    const list = [...(history?.[ex.name] || [])].sort((a, b) => a.date.localeCompare(b.date));
    if (list.length < 4) return;
    const spanDays = (new Date(list[list.length - 1].date) - new Date(list[0].date)) / 86400000;
    if (spanDays < 21) return;
    const e1rms = list.map((h) => Math.max(0, ...workSetsOf(h).map((s) => calc1RM(s.kg, s.r))));
    const recentBest = Math.max(...e1rms.slice(-3));
    const oldBest = Math.max(...e1rms.slice(0, -3));
    if (oldBest > 0 && recentBest <= oldBest) plateau.push(ex.name);
  }));
  const reasons = [];
  if (plateau.length >= 3) reasons.push(`${plateau.length} egzersizde 3+ haftadır ilerleme yok (${plateau.slice(0, 3).join(", ")}…)`);
  if (readinessScore !== null && readinessScore < 45) reasons.push(`Hazır oluş düşük (%${readinessScore})`);
  return { suggested: plateau.length >= 3 || (plateau.length >= 2 && readinessScore !== null && readinessScore < 50), plateau, reasons };
}

/// Kilo trendi: doğrusal regresyon, kg/hafta
export function weightTrend(bodyweights, days = 21) {
  const cutoff = localDateKey(new Date(Date.now() - days * 86400000));
  const pts = [...(bodyweights || [])]
    .filter((b) => b.date >= cutoff && Number(b.kg) > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const all = [...(bodyweights || [])].filter((b) => Number(b.kg) > 0).sort((a, b) => a.date.localeCompare(b.date));
  const latest = all[all.length - 1] || null;
  if (pts.length < 2) return { points: pts, latest, slopePerWeek: null, pctPerWeek: null, spanDays: 0, change: 0 };
  const t0 = new Date(pts[0].date).getTime();
  const xs = pts.map((p) => (new Date(p.date).getTime() - t0) / 86400000);
  const ys = pts.map((p) => Number(p.kg));
  const n = xs.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  const denom = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  const slopePerDay = denom ? xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / denom : 0;
  const slopePerWeek = slopePerDay * 7;
  return {
    points: pts, latest, slopePerWeek,
    pctPerWeek: latest ? (slopePerWeek / Number(latest.kg)) * 100 : null,
    spanDays: xs[xs.length - 1], change: ys[ys.length - 1] - ys[0],
  };
}

/// Kalori ayarı önerisi (otomatik uygulama YOK, sadece öneri)
export function calorieAdvice(profile, bodyweights) {
  const trend = weightTrend(bodyweights, 21);
  if (trend.slopePerWeek === null || trend.points.length < 4 || trend.spanDays < 10) {
    return { status: "insufficient", trend, deltaKcal: 0, message: "Kalori ayarı için en az 10 güne yayılmış 4 kilo kaydı lazım. Her sabah tartıl, makina eğimi hesaplasın." };
  }
  const pct = trend.pctPerWeek;
  const rate = `${trend.slopePerWeek > 0 ? "+" : ""}${trend.slopePerWeek.toFixed(2)} kg/hafta (%${Math.abs(pct).toFixed(2)})`;
  if (profile.goal === "cut") {
    if (pct > -0.5) return { status: "slow", trend, deltaKcal: -150, message: `Cut yavaş: ${rate}. Hedef haftada %0.5-1 kayıp. Öneri: günlük -150 kcal (örn. karbdan kıs), 1 hafta izle.` };
    if (pct < -1) return { status: "fast", trend, deltaKcal: 150, message: `Cut hızlı: ${rate}. Kas kaybı riski var. Öneri: günlük +150 kcal ekle, protein ve idman performansı korunsun.` };
    return { status: "ontrack", trend, deltaKcal: 0, message: `Cut tam hedefte: ${rate} (hedef %0.5-1/hafta). Kaloriyi değiştirme, aynen devam.` };
  }
  if (profile.goal === "bulk") {
    if (pct < 0.25) return { status: "slow", trend, deltaKcal: 150, message: `Bulk yavaş: ${rate}. Öneri: günlük +150 kcal.` };
    if (pct > 0.5) return { status: "fast", trend, deltaKcal: -150, message: `Bulk hızlı: ${rate}, yağlanma riski. Öneri: günlük -150 kcal.` };
    return { status: "ontrack", trend, deltaKcal: 0, message: `Bulk hedefte: ${rate}. Aynen devam.` };
  }
  if (Math.abs(pct) > 0.3) return { status: "drift", trend, deltaKcal: pct > 0 ? -150 : 150, message: `Kilo kayıyor: ${rate}. Öneri: günlük ${pct > 0 ? "-150" : "+150"} kcal.` };
  return { status: "ontrack", trend, deltaKcal: 0, message: `Kilo sabit: ${rate}. Aynen devam.` };
}

/// Günlük hazır oluş skoru (0-100): uyku 30 + mood 20 + su 15 + protein 15 + toparlanma 20
export function readiness({ dailyLog, sessions = [], proteinPct = 0, waterGoalMl = 3250, dateKey = localDateKey() }) {
  const sleep = Number(dailyLog?.sleepHours);
  const sleepPts = !sleep ? 18 : sleep >= 8 ? 30 : sleep >= 7.5 ? 27 : sleep >= 7 ? 24 : sleep >= 6 ? 17 : sleep >= 5 ? 10 : 5;
  const moodPts = ((Number(dailyLog?.mood) || 3) / 5) * 20;
  const waterPts = Math.min(1, (Number(dailyLog?.water) || 0) / Math.max(1, waterGoalMl)) * 15;
  const proteinPts = Math.min(1, Math.max(0, proteinPct)) * 15;
  const sessionDates = new Set((sessions || []).map((s) => s.date));
  const yesterday = localDateKey(new Date(new Date(dateKey + "T12:00:00").getTime() - 86400000));
  const dayBefore = localDateKey(new Date(new Date(dateKey + "T12:00:00").getTime() - 2 * 86400000));
  let recoveryPts = 20;
  if (sessionDates.has(dateKey)) recoveryPts = 10;
  else if (sessionDates.has(yesterday) && sessionDates.has(dayBefore)) recoveryPts = 8;
  else if (sessionDates.has(yesterday)) recoveryPts = 13;
  const score = Math.round(Math.min(100, Math.max(5, sleepPts + moodPts + waterPts + proteinPts + recoveryPts)));
  const label = score >= 80 ? "Makina Modu" : score >= 65 ? "Hazır" : score >= 50 ? "Orta" : score >= 35 ? "Yorgun" : "Toparlan";
  const color = score >= 65 ? "#A3E635" : score >= 50 ? "#FBBF24" : "#FB7185";
  const advice = score >= 80 ? "Bugün PR günü olabilir. Isınmada hisset, uygunsa hedef ağırlığı zorla."
    : score >= 65 ? "Normal planı uygula, overload önerilerine uy."
    : score >= 50 ? "Planı uygula ama RPE 9'u geçme; su ve proteini tamamla."
    : score >= 35 ? "Hafif gün: ağırlıkları %10 kıs veya set sayısını azalt. Uyku bu gece öncelik."
    : "Vücut sinyal veriyor: bugün off veya çok hafif teknik çalış. Uyku + protein + su üçlüsünü düzelt.";
  return {
    score, label, color, advice,
    parts: [
      { key: "sleep", label: "Uyku", pts: Math.round(sleepPts), max: 30, value: sleep ? `${sleep} sa` : "girmedi" },
      { key: "mood", label: "Mod", pts: Math.round(moodPts), max: 20, value: `${dailyLog?.mood || 3}/5` },
      { key: "water", label: "Su", pts: Math.round(waterPts), max: 15, value: `${((dailyLog?.water || 0) / 1000).toFixed(1)}L` },
      { key: "protein", label: "Protein", pts: Math.round(proteinPts), max: 15, value: `%${Math.round(proteinPct * 100)}` },
      { key: "recovery", label: "Toparlanma", pts: recoveryPts, max: 20, value: sessionDates.has(yesterday) ? "dün idman" : "dinlenik" },
    ],
  };
}

/// Bugünün program günü / sıradaki idman
export function programDayForDate(program, date = new Date()) {
  const dayId = WEEKDAY_TO_DAYID[date.getDay()];
  return dayId ? (program || []).find((d) => d.id === dayId) || null : null;
}
export function nextWorkout(program, from = new Date()) {
  for (let i = 0; i < 8; i++) {
    const d = new Date(from.getTime() + i * 86400000);
    const day = programDayForDate(program, d);
    if (day) return { day, date: d, inDays: i, weekdayName: WEEKDAY_NAMES[d.getDay()] };
  }
  return null;
}

/// Bu hafta (Pzt-Paz) kaçırılan idman + telafi önerisi (Pazar salon kapalı)
export function missedCompensation(program, sessions, now = new Date()) {
  const dow = now.getDay(); // 0 Paz
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + mondayOffset);
  const weekKeys = Array.from({ length: 7 }, (_, i) => localDateKey(new Date(monday.getTime() + i * 86400000)));
  const doneDayIds = new Set((sessions || []).filter((s) => weekKeys.includes(s.date)).map((s) => s.dayId));
  const todayKey = localDateKey(now);
  const missed = [];
  Object.entries(DAYID_TO_WEEKDAY).forEach(([dayIdStr, weekday]) => {
    const dayId = Number(dayIdStr);
    const dateKey = weekKeys[weekday === 0 ? 6 : weekday - 1];
    if (dateKey < todayKey && !doneDayIds.has(dayId)) {
      const day = (program || []).find((d) => d.id === dayId);
      if (day) missed.push({ day, dateKey, weekdayName: WEEKDAY_NAMES[weekday] });
    }
  });
  let suggestion = null;
  if (missed.length) {
    const m = missed[0];
    if (!WEEKDAY_TO_DAYID[dow] && dow !== 0) suggestion = `Bugün off günün: ${m.day.code} telafisini bugün 20:30'a al, haftayı kurtar.`;
    else if (dow === 0) suggestion = `Pazar salon kapalı. ${m.day.code} telafisini Pazartesi Upper A ile birleştirme; bu haftayı 3 idmanla kapat, gelecek hafta tam kadro dön.`;
    else {
      // Haftanın kalan off günü (Çar/Cmt)
      const remainingOff = [3, 6].filter((wd) => weekKeys[wd - 1] > todayKey);
      suggestion = remainingOff.length
        ? `${m.day.code} kaçtı. Telafi: ${WEEKDAY_NAMES[remainingOff[0]]} 20:30 (off günün).`
        : `${m.day.code} kaçtı ve bu hafta telafi günü kalmadı. Gelecek hafta aynı günden devam et, çift idman yapma.`;
    }
  }
  return { missed, suggestion, doneThisWeek: doneDayIds.size };
}

/// Streak: bugün veya dünle biten, aktivite olan ardışık günler
export function streakCalc(sessions, dailyLogs = {}, today = new Date()) {
  const active = new Set((sessions || []).map((s) => s.date));
  Object.entries(dailyLogs || {}).forEach(([k, log]) => {
    if (log && ((log.checkedMeals?.length || 0) > 0 || (log.extraFoods?.length || 0) > 0 || (log.water || 0) >= 1000 || log.cardio)) active.add(k);
  });
  let streak = 0;
  let cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!active.has(localDateKey(cursor))) cursor = new Date(cursor.getTime() - 86400000); // bugün henüz boşsa dünle say
  while (active.has(localDateKey(cursor))) {
    streak += 1;
    cursor = new Date(cursor.getTime() - 86400000);
    if (streak > 365) break;
  }
  return streak;
}

/// Günlük tüketim toplamları (öğün işaretleri planı eşit böler + ekstralar
/// + opsiyonel türetilen ek toplam, örn. KYK "uydum" toplamı).
/// extraTotals.coveredMealIndices / coveredSlots: ek toplamın zaten
/// kapsadığı öğünler (kahvaltı, akşam/gece). Kullanıcı aynı öğünü hem
/// plan listesinden tikleyip hem KYK'da "Uydum" derse plan payı ikinci
/// kez sayılmaz; ara öğün tikleri aynen çalışır. customMeals (PT AI
/// planı) varken kapsama slot eşlemesiyle bulunur ("Akşam: …" satırı),
/// slot eşleşmezse aynı sıradaki öğün kapsanmış sayılır — custom planda
/// da tik + Uydum çifte sayılmaz.
export function consumedTotals(dailyLog, plan, target, extraTotals = null) {
  const hasCustom = !!dailyLog?.customMeals?.length;
  const mealsList = hasCustom ? dailyLog.customMeals : plan?.meals || [];
  const n = Math.max(1, mealsList.length);
  const per = {
    kcal: Math.round((plan?.kcal || 0) / n), protein: Math.round((plan?.protein || 0) / n),
    carb: Math.round((target?.carb || 0) / n), fat: Math.round((target?.fat || 0) / n), fiber: Math.round((target?.fiber || 0) / n),
  };
  // Bozuk/eski kayıttaki tekrarlı veya aralık dışı indeksler sayacı şişirmesin
  const rawChecked = [...new Set((dailyLog?.checkedMeals || [])
    .map(Number)
    .filter((i) => Number.isInteger(i) && i >= 0 && i < mealsList.length))];
  const coveredSet = new Set();
  const coveredSlots = new Set(
    Array.isArray(extraTotals?.coveredSlots) ? extraTotals.coveredSlots : []);
  const coveredIndices = (Array.isArray(extraTotals?.coveredMealIndices)
    ? extraTotals.coveredMealIndices : [])
    .filter((i) => Number.isInteger(i) && i >= 0);
  if (!hasCustom) {
    coveredIndices.forEach((i) => { if (i < mealsList.length) coveredSet.add(i); });
    mealsList.forEach((_, i) => {
      if (coveredSlots.has(slotForPlanMeal(mealsList, i))) coveredSet.add(i);
    });
  } else {
    const planMeals = plan?.meals || [];
    const matchSlot = (slot) => mealsList
      .map((_, i) => i)
      .filter((i) => slotForPlanMeal(mealsList, i) === slot);
    coveredIndices.forEach((i) => {
      const slots = [slotForPlanMeal(planMeals, i)];
      // Akşam satırı yatmadan ekini de içeriyorsa gece öğünü de kapsanır
      if (String(planMeals[i] || "").toLocaleLowerCase("tr-TR").includes("yatmadan")) slots.push("gece");
      const matched = slots.flatMap(matchSlot);
      if (matched.length) matched.forEach((j) => coveredSet.add(j));
      else if (i < mealsList.length) coveredSet.add(i); // sıra karşılığı
    });
    coveredSlots.forEach((slot) => matchSlot(slot).forEach((j) => coveredSet.add(j)));
  }
  const covered = [...coveredSet].sort((a, b) => a - b);
  const checked = rawChecked.filter((i) => !covered.includes(i)).length;
  const extra = dailyLog?.extraFoods || [];
  // Toplamlar tam sayı: ondalıklı kayıtlar satır toplamıyla tutarlı yuvarlanır
  const sum = (k) => Math.round(checked * per[k]
    + extra.reduce((s, f) => s + Math.max(0, Number(f[k]) || 0), 0)
    + Math.max(0, Number(extraTotals?.[k]) || 0));
  return {
    mealsList, perMeal: per, checkedCount: checked, rawCheckedCount: rawChecked.length,
    coveredMealIndices: covered, kyk: extraTotals?.hasAny ? extraTotals : null,
    kcal: sum("kcal"), protein: sum("protein"), carb: sum("carb"), fat: sum("fat"), fiber: sum("fiber"),
    burned: dailyLog?.cardio ? 180 : 0,
  };
}

/// PR / 1RM listesi
export function prList(history) {
  return Object.entries(history || {})
    .map(([name, list]) => ({ name, ...exerciseBest(list), sessions: list.length }))
    .filter((x) => x.bestKg > 0)
    .sort((a, b) => b.best1RM - a.best1RM);
}

/// Ana ekran makina öneri kartları
export function machineRecommendations({ profile, program, history, sessions, bodyweights, dailyLog, readinessScore, target, consumed }) {
  const recs = [];
  const missed = missedCompensation(program, sessions);
  if (missed.suggestion) recs.push({ tone: "amber", title: "Kaçırılan İdman Telafisi", text: missed.suggestion, tab: "workout" });
  const deload = deloadCheck(history, program, readinessScore);
  if (deload.suggested && !profile.deloadMode) {
    recs.push({ tone: "rose", title: "Deload Önerisi", text: `${deload.reasons.join(" • ")}. 1 hafta %70 ağırlık + RPE 6, sonra plato kırılır. Ayarlar'dan Deload'u açabilirsin.`, tab: "settings" });
  }
  const cal = calorieAdvice(profile, bodyweights);
  if (cal.status !== "insufficient") recs.push({ tone: cal.deltaKcal ? "amber" : "lime", title: "Kilo Trendi & Kalori", text: cal.message, tab: "settings" });
  else recs.push({ tone: "sky", title: "Kilo Trendi", text: cal.message, tab: "settings" });
  const proteinLeft = Math.max(0, (target?.protein || 0) - (consumed?.protein || 0));
  if (proteinLeft > 40) {
    recs.push({ tone: "sky", title: "Protein Açığı", text: `Bugün ${proteinLeft}g protein eksik. En ucuz kapatma: 200g lor (~26g) + 1 ölçek whey (~24g) veya KYK'da et/yoğurt ikile.`, tab: "nutrition" });
  }
  const waterLeft = Math.max(0, (profile.waterGoalMl || 3250) - (dailyLog?.water || 0));
  if (waterLeft > 1000) recs.push({ tone: "sky", title: "Su Geride", text: `${(waterLeft / 1000).toFixed(1)}L su eksik. İdmana kadar her saat 500ml iç, pump ve performans fark eder.`, tab: "home" });
  if (!dailyLog?.sleepHours) recs.push({ tone: "violet", title: "Uykuyu Gir", text: "Hazır oluş skoru uykusuz eksik hesaplanıyor. Dün kaç saat uyudun? Ana ekrandan işaretle.", tab: "home" });
  return recs.slice(0, 4);
}
