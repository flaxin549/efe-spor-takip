import { LocalNotifications } from "@capacitor/local-notifications";
import { Geolocation } from "@capacitor/geolocation";
import { distanceMeters } from "./storage";

export async function requestAllPermissions() {
  const results = { notifications: false, location: false };
  try {
    const n = await LocalNotifications.requestPermissions();
    results.notifications = n.display === "granted";
  } catch {}
  try {
    const g = await Geolocation.requestPermissions();
    results.location = g.location === "granted" || g.coarseLocation === "granted";
  } catch {}
  return results;
}

const validTime = (t, fallback) => (/^\d{2}:\d{2}$/.test(t || "") ? t : fallback);

export async function scheduleDailyCheckins(checkinTime = "19:45", nightPrepTime = "22:45", classEndTime = "", lifeMode = "normal") {
  const [ch, cm] = validTime(checkinTime, "19:45").split(":").map(Number);
  const [nh, nm] = validTime(nightPrepTime, "22:45").split(":").map(Number);
  await LocalNotifications.cancel({ notifications: [{ id: 101 }, { id: 102 }, { id: 103 }] }).catch(() => {});
  const list = [
      {
        id: 101,
        title: "PT AI • Akşam Check-in",
        body: lifeMode === "ara" || lifeMode === "hasta"
          ? "Bugün hafif düzen: yürüyüş + protein + su. PT AI'ya gününü anlat."
          : lifeMode === "ev"
            ? "Ev antrenmanı zamanı: odak modunu aç, tek hareket tek set."
            : lifeMode === "final"
              ? "Final dönemi: 45 dk kısa idman veya yürüyüş. Uyku öncelikli."
              : "20:30 TRAIN HUB GYM idmanına gidiyor musun? Yorgunsan alternatif plan yapalım.",
        schedule: { on: { hour: ch, minute: cm }, repeats: true, allowWhileIdle: true },
      },
      {
        id: 102,
        title: "Gece 2 Dk Hazırlık",
        body: "Yulafı ıslatmayı, shaker'ı ve yarının öğününü hazırlamayı unutma!",
        schedule: { on: { hour: nh, minute: nm }, repeats: true, allowWhileIdle: true },
      },
  ];
  if (/^\d{2}:\d{2}$/.test(classEndTime || "")) {
    const [hh, mm] = classEndTime.split(":").map(Number);
    list.push({
      id: 103,
      title: "Ders Bitti • PT AI",
      body: "Öğününü işaretle, akşam idmanı öncesi su ve kreatini unutma.",
      schedule: { on: { hour: hh, minute: mm }, repeats: true, allowWhileIdle: true },
    });
  }
  await LocalNotifications.schedule({ notifications: list });
}

export async function testAlarmIn10Sec() {
  await LocalNotifications.schedule({
    notifications: [
      {
        id: 999,
        title: "PT AI • Test Alarmı",
        body: "Bildirim sistemi sorunsuz çalışıyor!",
        schedule: { at: new Date(Date.now() + 10000), allowWhileIdle: true },
      },
    ],
  });
}

export async function checkGymProximity(profile) {
  const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 8000 });
  const d = Math.round(distanceMeters(pos.coords.latitude, pos.coords.longitude, profile.gymLat, profile.gymLng));
  return { distance: d, inside: d <= profile.gymRadiusMeters, lat: pos.coords.latitude, lng: pos.coords.longitude };
}
