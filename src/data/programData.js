export const DEFAULT_PROFILE = {
  name: "Efe",
  weight: 84,
  height: 186,
  age: 20,
  targetWeight: 78,
  goal: "cut",
  gymName: "TRAIN HUB GYM",
  gymAddress: "Ulukavak, Çevre Yolu Blv. 57A, Çorum",
  gymLat: 40.5489,
  gymLng: 34.9533,
  gymRadiusMeters: 120,
  gymOpen: "09:00",
  gymClose: "22:30",
  gymClosedDays: [0], // 0 = Pazar
  gymTime: "20:30",
  checkinTime: "19:45",
  nightPrepTime: "22:45",
  waterGoalMl: 3250,
  cardioWeeklyGoal: 3,
  apiKey: "",
  aiModel: "gemini-3.8-flash",
  aiFallbackModel: "gemini-3.5-flash-lite",
  deloadMode: false,
  injuryNote: "",
};

export const REST_SETTINGS = { warmup: 60, compound: 150, isolation: 90 };

export const INITIAL_PROGRAM = [
  {
    id: 1, shortDay: "PZT", fullDay: "PAZARTESİ", code: "UPPER A",
    title: "Üst Göğüs & Sırt Genişliği",
    subtitle: "Smith Machine progresyonu + dikey çekiş",
    exercises: [
      { id: "d1-e1", name: "Incline Smith Machine Press", target: "Üst Göğüs", muscle: "Göğüs", repRange: "6-9", type: "compound", cue: "Smith'te 30° açı, 3 sn kontrollü iniş", alts: ["Incline Barbell Press", "Plate-Loaded Incline Press"] },
      { id: "d1-e2", name: "Lat Pulldown", target: "Sırt Genişliği", muscle: "Sırt", repRange: "8-11", type: "compound", cue: "Dirsekleri kalçaya çek, göğsü bara yaklaştır", alts: ["Neutral-Grip Lat Pulldown", "Assisted Pull-Up"] },
      { id: "d1-e3", name: "T-Bar Row", target: "Orta Sırt", muscle: "Sırt", repRange: "8-10", type: "compound", cue: "Kürek kemiklerini sıkıştır, belden savurma", alts: ["Chest-Supported Row", "Seated Cable Row"] },
      { id: "d1-e4", name: "Seated Smith Shoulder Press", target: "Ön/Yan Omuz", muscle: "Omuz", repRange: "8-10", type: "compound", cue: "30kg DB sınırına takılmadan progressive overload", alts: ["Machine Shoulder Press", "Seated DB Overhead Press"] },
      { id: "d1-e5", name: "Facepull", target: "Arka Omuz & Postür", muscle: "Omuz", repRange: "12-15", type: "isolation", cue: "Dış rotasyonla arka omzu izole et", alts: ["Reverse Pec Deck / Facepull", "Rear Delt Cable Fly"] },
      { id: "d1-e6", name: "Triceps Pushdown", target: "Triceps", muscle: "Kol", repRange: "10-12", type: "isolation", cue: "Dirsekler vücuda kilitli, tam kilitleme", alts: ["Rope Pushdown", "V-Bar Pushdown"] },
      { id: "d1-e7", name: "Preacher Curl", target: "Biceps Kısa Baş", muscle: "Kol", repRange: "10-12", type: "isolation", cue: "Alt noktada tam esneme, dirsekleri kaldırma", alts: ["Machine Preacher Curl", "EZ-Bar Curl"] },
    ],
  },
  {
    id: 2, shortDay: "SAL", fullDay: "SALI", code: "LOWER A",
    title: "Quad Baskın & Kalf",
    subtitle: "Squat yok! Omurga yorgunluğu olmadan maksimum gerilim",
    exercises: [
      { id: "d2-e1", name: "45° Leg Press", target: "Quadriceps", muscle: "Bacak", repRange: "8-12", type: "compound", cue: "Omurga yorgunluğu olmadan tam derinlik", alts: ["Pendulum Squat", "V-Squat Machine"] },
      { id: "d2-e2", name: "45° Hyperextension", target: "Hamstring & Kalça", muscle: "Bacak", repRange: "8-10", type: "compound", cue: "Kalçayı geriye it, dizler hafif bükülü", alts: ["Romanian Deadlift", "DB Romanian Deadlift"] },
      { id: "d2-e3", name: "Leg Extension", target: "Rectus Femoris", muscle: "Bacak", repRange: "10-15", type: "isolation", cue: "Tepede 1 sn kasılma, 3 sn negatif", alts: ["Single-Leg Extension"] },
      { id: "d2-e4", name: "Leg Press Calf Raise", target: "Gastrocnemius", muscle: "Kalf", repRange: "10-15", type: "isolation", cue: "En altta 2 sn tam esneme", alts: ["Standing Calf Raise", "Seated Calf Raise"] },
      { id: "d2-e5", name: "Cable Crunch", target: "Karın", muscle: "Karın", repRange: "12-15", type: "isolation", cue: "Kalçayı sabitle, omurgayı yuvarla", alts: ["Hanging Leg Raise", "Ab Crunch Machine"] },
    ],
  },
  {
    id: 3, shortDay: "PER", fullDay: "PERŞEMBE", code: "UPPER B",
    title: "Sırt Kalınlığı & Göğüs İzolasyon",
    subtitle: "Yatay çekiş yoğunluğu ve yan omuz genişliği",
    exercises: [
      { id: "d3-e1", name: "Standing Plate-Loaded Row", target: "Sırt Kalınlığı", muscle: "Sırt", repRange: "8-10", type: "compound", cue: "Göğsü pede yasla, dirsekleri geriye sür", alts: ["Chest-Supported T-Bar Row", "Single-Arm DB Row"] },
      { id: "d3-e2", name: "Machine Chest Press", target: "Orta Göğüs", muscle: "Göğüs", repRange: "8-11", type: "compound", cue: "Omuzları geride tut, göğsü tam sıkıştır", alts: ["Weighted Dips", "Flat Barbell Bench Press"] },
      { id: "d3-e3", name: "Pec Deck / Cable Fly", target: "İç/Dış Göğüs", muscle: "Göğüs", repRange: "10-14", type: "isolation", cue: "Kollar hafif bükülü, 1 sn bekle", alts: ["Seated Cable Fly", "Incline Cable Fly"] },
      { id: "d3-e4", name: "Cable Lateral Raise", target: "Yan Omuz", muscle: "Omuz", repRange: "12-15", type: "isolation", cue: "Bilek hizasından çek, trapezi kilitle", alts: ["Dumbbell Lateral Raise", "Machine Lateral Raise"] },
      { id: "d3-e5", name: "Overhead Cable Triceps Ext.", target: "Triceps Uzun Baş", muscle: "Kol", repRange: "10-13", type: "isolation", cue: "Baş üstünde tam esneme", alts: ["EZ-Bar Skullcrusher", "Single-Arm Overhead Cable Ext."] },
      { id: "d3-e6", name: "Incline DB Curl", target: "Biceps Uzun Baş", muscle: "Kol", repRange: "10-12", type: "isolation", cue: "45° sehpada omuz geride, tam gerilim", alts: ["Bayesian Cable Curl", "Hammer Curl"] },
    ],
  },
  {
    id: 4, shortDay: "CUM", fullDay: "CUMA", code: "LOWER B",
    title: "Hamstring Baskın & Unilateral",
    subtitle: "Kalça fleksiyonda hamstring ve tek bacak stabilitesi",
    exercises: [
      { id: "d4-e1", name: "Seated Leg Curl", target: "Hamstring", muscle: "Bacak", repRange: "10-12", type: "isolation", cue: "Kalça fleksiyondayken maksimum hipertrofi", alts: ["Lying Leg Curl"] },
      { id: "d4-e2", name: "Hack Squat / Smith Split Squat", target: "Quad & Kalça", muscle: "Bacak", repRange: "8-12", type: "compound", cue: "Diz öne gidecek şekilde kontrollü iniş", alts: ["Bulgarian Split Squat", "Smith Machine Split Squat"] },
      { id: "d4-e3", name: "Barbell / Machine Hip Thrust", target: "Kalça", muscle: "Bacak", repRange: "10-12", type: "compound", cue: "Tepede 1 sn kilitle, çene göğüste", alts: ["Cable Pull-Through", "45° Glute Hyperextension"] },
      { id: "d4-e4", name: "Standing / Seated Calf Raise", target: "Kalf", muscle: "Kalf", repRange: "12-15", type: "isolation", cue: "Yanmada 3 kısmi tekrar ekle", alts: ["Seated Calf Raise"] },
      { id: "d4-e5", name: "Rear Delt & Lateral Superset", target: "Yan & Arka Omuz", muscle: "Omuz", repRange: "12-15", type: "isolation", cue: "Haftalık omuz hacmini tamamla", alts: ["Facepull", "Cable Lateral Raise"] },
    ],
  },
];

export const INITIAL_BODYWEIGHTS = [
  { date: "2026-10-15", kg: 81.4, waist: 0 },
  { date: "2026-11-09", kg: 82.0, waist: 0 },
  { date: "2026-12-18", kg: 84.0, waist: 0 },
];
