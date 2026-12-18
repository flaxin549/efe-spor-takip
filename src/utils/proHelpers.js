export function calc1RM(kg, reps) {
  const w = Number(kg) || 0, r = Number(reps) || 0;
  if (!w || !r) return 0;
  return r === 1 ? w : Math.round(w * (1 + r / 30));
}

export function calcPlates(targetKg, barKg = 20) {
  let side = (Number(targetKg) - barKg) / 2;
  if (side <= 0) return [];
  const plates = [25, 20, 15, 10, 5, 2.5, 1.25];
  const out = [];
  for (const p of plates) {
    while (side >= p - 0.01) { out.push(p); side -= p; }
  }
  return out;
}

export function calcReadiness(dailyLog, completedSessions) {
  const mood = dailyLog?.mood || 3;
  const waterBonus = (dailyLog?.water || 0) >= 2500 ? 10 : 0;
  const last = completedSessions?.slice(-1)[0];
  const workedYesterday = last && (Date.now() - new Date(last.date).getTime()) < 30 * 3600 * 1000;
  const score = Math.min(100, Math.max(25, mood * 18 + waterBonus - (workedYesterday ? 8 : 0)));
  const label = score >= 75 ? "Yüksek" : score >= 50 ? "Orta" : "Düşük";
  const color = score >= 75 ? "#A3E635" : score >= 50 ? "#FBBF24" : "#FB7185";
  return { score, label, color };
}

export function calcWeeklyMuscleSets(completedSessions, program, history) {
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const muscleByEx = {};
  program.forEach((d) => d.exercises.forEach((e) => { muscleByEx[e.name] = e.muscle || "Genel"; }));
  const counts = {};
  Object.entries(history || {}).forEach(([exName, entries]) => {
    const m = muscleByEx[exName] || "Genel";
    entries.forEach((en) => {
      if (en.date >= weekAgo) counts[m] = (counts[m] || 0) + (en.sets?.length || 0);
    });
  });
  return counts;
}

export async function lookupBarcode(code) {
  const res = await fetch(`https://world.openfoodfacts.org/api/v0/product/${code.trim()}.json`);
  const d = await res.json();
  if (d.status !== 1 || !d.product) return null;
  const p = d.product;
  const n = p.nutriments || {};
  return {
    name: p.product_name || "Ürün",
    kcal: Math.round(n["energy-kcal_100g"] || 0),
    protein: Math.round(n.proteins_100g || 0),
    carb: Math.round(n.carbohydrates_100g || 0),
    fat: Math.round(n.fat_100g || 0),
    fiber: Math.round(n.fiber_100g || 0),
  };
}
