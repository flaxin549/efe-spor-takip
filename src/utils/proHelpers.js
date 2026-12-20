/// Yardımcı hesaplar: 1RM, plaka, haftalık kas setleri, barkod sorgusu.
/// (Hazır oluş / overload / trend hesapları src/utils/machine.js içinde.)

export function calc1RM(kg, reps) {
  const w = Number(kg) || 0, r = Number(reps) || 0;
  if (!w || !r) return 0;
  return r === 1 ? w : Math.round(w * (1 + r / 30)); // Epley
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

export function calcWeeklyMuscleSets(completedSessions, program, history) {
  const weekAgo = new Date(Date.now() - 6 * 86400000);
  const cutoff = `${weekAgo.getFullYear()}-${String(weekAgo.getMonth() + 1).padStart(2, "0")}-${String(weekAgo.getDate()).padStart(2, "0")}`;
  const muscleByEx = {};
  (program || []).forEach((d) => (d.exercises || []).forEach((e) => { muscleByEx[e.name] = e.muscle || "Genel"; }));
  const counts = {};
  Object.entries(history || {}).forEach(([exName, entries]) => {
    const m = muscleByEx[exName] || "Genel";
    (entries || []).forEach((en) => {
      if (en.date >= cutoff) counts[m] = (counts[m] || 0) + (en.sets?.length || 0);
    });
  });
  return counts;
}

export async function lookupBarcode(code) {
  const clean = String(code).replace(/\D/g, "");
  if (!clean) return null;
  const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${clean}.json?fields=product_name,product_name_tr,nutriments`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const d = await res.json();
  if (d.status !== 1 || !d.product) return null;
  const p = d.product;
  const n = p.nutriments || {};
  return {
    name: p.product_name_tr || p.product_name || "Ürün",
    kcal: Math.round(n["energy-kcal_100g"] || 0),
    protein: Math.round(n.proteins_100g || 0),
    carb: Math.round(n.carbohydrates_100g || 0),
    fat: Math.round(n.fat_100g || 0),
    fiber: Math.round(n.fiber_100g || 0),
  };
}
