import { Preferences } from "@capacitor/preferences";

export async function saveData(key, value) {
  const str = JSON.stringify(value);
  // Iki depoya da yaz: biri patlarsa oteki guncel kalsin, loadData eski
  // degeri taze sanmasin. Anahtarlar ayni, veri formati degismiyor.
  try { await Preferences.set({ key, value: str }); } catch { /* localStorage yedegi */ }
  try { localStorage.setItem(key, str); } catch { /* kota/doluluk */ }
}

export async function loadData(key, fallback) {
  try {
    const res = await Preferences.get({ key });
    if (res && res.value) return JSON.parse(res.value);
  } catch {}
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch {}
  return fallback;
}

export function calcMacros(profile, isTrainingDay = true) {
  const weight = Number(profile?.weight) > 0 ? Number(profile.weight) : 84;
  const height = Number(profile?.height) > 0 ? Number(profile.height) : 186;
  const age = Number(profile?.age) > 0 ? Number(profile.age) : 20;
  const bmr = 10 * weight + 6.25 * height - 5 * age + 5;
  // Yaşam modu aktivite çarpanı: ara/hastalıkta harcama düşer, evde orta, finalde uyku öncelikli
  const act = { ara: 1.32, hasta: 1.25, ev: 1.45, final: 1.45, donus: 1.5 }[profile.lifeMode] || 1.55;
  const tdee = bmr * act;
  let kcal = tdee;
  if (profile.goal === "cut") kcal = tdee - (isTrainingDay ? 420 : 680);
  else if (profile.goal === "bulk") kcal = tdee + (isTrainingDay ? 250 : 50);
  const protein = Math.round(weight * (profile.lifeMode === "ara" || profile.lifeMode === "hasta" ? 1.9 : isTrainingDay ? 2.15 : 1.85));
  const fat = Math.round((kcal * 0.25) / 9);
  const carb = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  const fiber = Math.round((kcal / 1000) * 14);
  return { kcal: Math.round(kcal / 10) * 10, protein, carb, fat, fiber };
}

export function distanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/// Yerel tarih anahtarı (UTC değil): gece yarısı sonrası gün kayması olmaz
export function localDateKey(d = new Date()) {
  const x = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return x.toISOString().slice(0, 10);
}
