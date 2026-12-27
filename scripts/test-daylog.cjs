/// v4.6 gün kaydı / PT aksiyon testleri: node scripts/test-daylog.cjs
/// Şişme senaryosu (tik + Uydum + ekstra + PT ekleme) ve düzeltme akışı.
require("sucrase/register");
const assert = require("node:assert");
const {
  applyDayFoodActions, applyReplaceMeals, dayEntries, resetDayFoodState,
  explicitSlotFromText, explicitSlotsFromText, isCorrectionIntent,
  isDuplicateFood, isExtrasOnlyIntent, isMealPlanChangeIntent, planIndexForSlot,
} = require("../src/utils/dayLog.js");
const { consumedTotals } = require("../src/utils/machine.js");
const { kykConsumedTotals } = require("../src/utils/kyk.js");
const { MEAL_PLAN } = require("../src/data/nutritionData.js");

let passed = 0;
const ok = (name, fn) => { fn(); passed += 1; console.log("✓", name); };

const plan = MEAL_PLAN[1]; // Pazartesi antrenman: 2260 kcal / 182g, 4 öğün
const target = { kcal: 2260, protein: 182, carb: 220, fat: 70, fiber: 30 };
const AKSAM = { name: "KYK akşam yemeği", kcal: 825, protein: 41, carb: 90, fat: 30, fiber: 6, slot: "aksam" };
const GECE = { name: "200g lor + kuru üzüm", kcal: 245, protein: 36, carb: 20, fat: 5, fiber: 1, slot: "gece" };

// --- Slot algılama ---
ok("explicitSlot: tek öğün", () => {
  assert.equal(explicitSlotFromText("akşam yediğimi yaz"), "aksam");
  assert.equal(explicitSlotFromText("gece lor yedim"), "gece");
  assert.equal(explicitSlotFromText("kahvaltıda yumurta yedim"), "kahvalti");
  assert.equal(explicitSlotFromText("ara öğünde whey içtim"), "ara");
});
ok("explicitSlot: iki öğün / öğünsüz -> null", () => {
  assert.equal(explicitSlotFromText("akşam X yedim gece de lor"), null);
  assert.equal(explicitSlotFromText("2 yumurta yedim"), null);
});
ok("düzeltme niyeti", () => {
  assert.equal(isCorrectionIntent("düzelt sadece akşam yedim"), true);
  assert.equal(isCorrectionIntent("bugünü sıfırla"), true);
  assert.equal(isCorrectionIntent("akşam yedim ekle"), false);
});
ok("plan slot eşlemesi", () => {
  assert.equal(planIndexForSlot(plan.meals, "kahvalti"), 0);
  assert.equal(planIndexForSlot(plan.meals, "aksam"), 3); // antrenman: akşam+gece tek satır
  assert.equal(planIndexForSlot(plan.meals, "gece"), 3);
  assert.equal(planIndexForSlot(MEAL_PLAN[3].meals, "aksam"), 2); // OFF: akşam ayrı
  assert.equal(planIndexForSlot(MEAL_PLAN[3].meals, "gece"), 3);
});

// --- Şişme senaryosu: tikler + Uydum + ekstralar üst üste ---
const kykTotals = kykConsumedTotals({
  kykMenus: { days: {}, months: {} },
  compliance: { "2026-12-21": { breakfast: "uydum", dinner: "uydum" } },
  dateKey: "2026-12-21", plan,
  ctx: { isTraining: true, goal: "cut", trendStatus: "ontrack" },
});
ok("KYK Uydum toplamı üretiliyor", () => {
  assert.equal(kykTotals.hasAny, true);
  assert.ok(kykTotals.kcal > 0);
});

const inflatedLog = {
  water: 2000, checkedMeals: [0, 1, 2, 3],
  extraFoods: [{ ...AKSAM, source: "pt" }, { ...GECE, source: "pt" }],
};
const inflated = consumedTotals(inflatedLog, plan, target, kykTotals);
ok("şişme senaryosu gerçekten şişik (>2500 kcal)", () => {
  assert.ok(inflated.kcal > 2500, `kcal=${inflated.kcal}`);
});
ok("dayEntries toplamı consumedTotals ile birebir (tek kaynak)", () => {
  const b = dayEntries({
    dailyLog: inflatedLog, consumed: inflated, kykTotals,
    complianceDay: { breakfast: "uydum", dinner: "uydum" },
  });
  const entryKcal = b.entries.reduce((s, e) => s + e.kcal, 0);
  const entryProtein = b.entries.reduce((s, e) => s + e.protein, 0);
  assert.equal(entryKcal, inflated.kcal);
  assert.equal(entryProtein, inflated.protein);
  assert.equal(b.parts.tickKcal + b.parts.uydumKcal + b.parts.extraKcal, inflated.kcal);
  // Uydum'un kapsadığı tikler 0 kcal görünür ama silinebilir kayıt olarak durur
  const coveredTicks = b.entries.filter((e) => e.kind === "tick" && !e.counted);
  assert.ok(coveredTicks.length >= 1);
  assert.ok(b.entries.some((e) => e.kind === "uydum" && e.slot === "aksam"));
  assert.ok(b.entries.some((e) => e.kind === "extra" && e.slot === "gece"));
});

// --- Düzeltme: eski model davranışı (clearExtraFoods + addFoods) bile tam sıfırlamalı ---
ok("düzeltme: clearExtraFoods tik+Uydum'u da sıfırlar, toplam 1070/77", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog,
    complianceDay: { breakfast: "uydum", dinner: "uydum" },
    act: { clearExtraFoods: true, addFoods: [AKSAM, GECE] },
    mealsList: plan.meals,
    userText: "düzelt, sadece akşam KYK ve gece lor yedim",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, []);
  assert.deepEqual(r.complianceDay, {});
  assert.equal(r.dailyLog.extraFoods.length, 2);
  assert.equal(r.dailyLog.extraFoods[0].slot, "aksam");
  assert.equal(r.dailyLog.extraFoods[1].slot, "gece");
  const total = consumedTotals(r.dailyLog, plan, target, null);
  assert.equal(total.kcal, 1070);
  assert.equal(total.protein, 77);
});
ok("replaceDayFoods: sıfırla + sadece söylenenler", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog,
    complianceDay: { breakfast: "uydum", dinner: "uydum" },
    act: { replaceDayFoods: [AKSAM, GECE] },
    mealsList: plan.meals,
    userText: "yanlış olmuş, bugün sadece akşam ve gece yedim",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, []);
  assert.deepEqual(r.complianceDay, {});
  assert.equal(consumedTotals(r.dailyLog, plan, target, null).kcal, 1070);
});
ok("resetDay: sayaç 0, su korunur", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: { dinner: "uydum" },
    act: { resetDay: true }, mealsList: plan.meals, userText: "bugünü sıfırla",
  });
  assert.equal(r.dailyLog.water, 2000);
  assert.equal(consumedTotals(r.dailyLog, plan, target, null).kcal, 0);
  const ui = resetDayFoodState(inflatedLog, { dinner: "uydum" });
  assert.equal(ui.hadAny, true);
  assert.equal(ui.dailyLog.water, 2000);
  assert.deepEqual(ui.complianceDay, {});
});

// --- Slot koruması: model kahvaltı dese bile kullanıcının akşamı kazanır ---
ok("akşam yedim -> kahvaltıya yazılamaz, kahvaltı tiki atlanır", () => {
  const r = applyDayFoodActions({
    dailyLog: { checkedMeals: [], extraFoods: [] }, complianceDay: {},
    act: { addFoods: [{ ...AKSAM, slot: "kahvalti" }], markMeal: 1 },
    mealsList: plan.meals, userText: "akşam yediğimi yaz",
  });
  assert.equal(r.dailyLog.extraFoods[0].slot, "aksam");
  assert.deepEqual(r.dailyLog.checkedMeals, []);
});
ok("gece yemeği gece slotuna", () => {
  const r = applyDayFoodActions({
    dailyLog: { checkedMeals: [], extraFoods: [] }, complianceDay: {},
    act: { addFoods: [{ ...GECE, slot: "ara" }] },
    mealsList: plan.meals, userText: "gece 200g lor ve kuru üzüm yedim",
  });
  assert.equal(r.dailyLog.extraFoods[0].slot, "gece");
});
ok("markMeal slot adıyla", () => {
  const r = applyDayFoodActions({
    dailyLog: { checkedMeals: [], extraFoods: [] }, complianceDay: {},
    act: { markMeal: "aksam" }, mealsList: plan.meals, userText: "akşam planı aynen yedim",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, [3]);
});
ok("aynı slot yemek+tik çifte sayılmaz", () => {
  const r = applyDayFoodActions({
    dailyLog: { checkedMeals: [], extraFoods: [] }, complianceDay: {},
    act: { addFoods: [AKSAM], markMeal: "aksam" },
    mealsList: plan.meals, userText: "akşam şunları yedim",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, []);
  assert.equal(r.dailyLog.extraFoods.length, 1);
});

// --- Dedupe ---
ok("aynı yemek aynı öğünde tekrar eklenmez", () => {
  const first = applyDayFoodActions({
    dailyLog: { checkedMeals: [], extraFoods: [] }, complianceDay: {},
    act: { addFoods: [GECE] }, mealsList: plan.meals, userText: "gece lor yedim",
  });
  const second = applyDayFoodActions({
    dailyLog: first.dailyLog, complianceDay: {},
    act: { addFoods: [{ ...GECE, name: "Lor + kuru üzüm (200g)", kcal: 250 }] },
    mealsList: plan.meals, userText: "gece lor yedim ekle",
  });
  assert.equal(second.dailyLog.extraFoods.length, 1);
  assert.ok(second.logs.some((l) => l.includes("Zaten kayıtlı")));
});
ok("aynı yemek farklı öğünde meşru (ara lor + gece lor)", () => {
  assert.equal(isDuplicateFood({ ...GECE, slot: "ara" }, GECE), false);
  const r = applyDayFoodActions({
    dailyLog: { checkedMeals: [], extraFoods: [{ ...GECE, slot: "ara" }] }, complianceDay: {},
    act: { addFoods: [GECE] }, mealsList: plan.meals, userText: "gece de lor yedim",
  });
  assert.equal(r.dailyLog.extraFoods.length, 2);
});
ok("batch içi tekrar da engellenir", () => {
  const r = applyDayFoodActions({
    dailyLog: { checkedMeals: [], extraFoods: [] }, complianceDay: {},
    act: { addFoods: [AKSAM, AKSAM] }, mealsList: plan.meals, userText: "akşam yedim",
  });
  assert.equal(r.dailyLog.extraFoods.length, 1);
});

// --- Uydum aksiyonları ---
ok("setKykMark + KYK yemeği çifte eklenmez", () => {
  const r = applyDayFoodActions({
    dailyLog: { checkedMeals: [], extraFoods: [] }, complianceDay: {},
    act: { setKykMark: { dinner: "uydum" }, addFoods: [AKSAM] },
    mealsList: plan.meals, userText: "akşam KYK'ya uydum",
  });
  assert.equal(r.complianceDay.dinner, "uydum");
  assert.equal(r.dailyLog.extraFoods.length, 0);
});
ok("Uydum zaten işaretliyken KYK yemeği tekrar eklenmez", () => {
  const r = applyDayFoodActions({
    dailyLog: { checkedMeals: [], extraFoods: [] }, complianceDay: { dinner: "uydum" },
    act: { addFoods: [AKSAM] }, mealsList: plan.meals, userText: "akşam KYK yedim yaz",
  });
  assert.equal(r.dailyLog.extraFoods.length, 0);
});
ok("unmarkMeal / clearKykMarks / setKykMark null", () => {
  const r = applyDayFoodActions({
    dailyLog: { checkedMeals: [0, 3], extraFoods: [] },
    complianceDay: { breakfast: "uydum", dinner: "uydum" },
    act: { unmarkMeal: "kahvalti", setKykMark: { dinner: null } },
    mealsList: plan.meals, userText: "kahvaltıyı ve akşam uydumu kaldır",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, [3]);
  assert.deepEqual(r.complianceDay, { breakfast: "uydum" });
});
ok("sadece ekstraları temizle tikleri bırakır (ve logda söyler)", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: { dinner: "uydum" },
    act: { clearExtraFoods: true }, mealsList: plan.meals, userText: "ekstraları temizle",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1, 2, 3]);
  assert.equal(r.complianceDay.dinner, "uydum");
  assert.ok(r.logs.some((l) => l.includes("tikler ve Uydum duruyor")));
});

// ============================================================
// v4.6 tur 2: model saparsa şişmeyi geri getiren açıklar (H1-H5)
// ============================================================
const totalKcal = (r, log = r.dailyLog) => {
  const kt = kykConsumedTotals({
    kykMenus: { days: {}, months: {} },
    compliance: { "2026-12-21": r.complianceDay },
    dateKey: "2026-12-21", plan,
    ctx: { isTraining: true, goal: "cut", trendStatus: "ontrack" },
  });
  return consumedTotals(log, plan, target, kt).kcal;
};
const emptyLog = { checkedMeals: [], extraFoods: [] };
const bothUydum = { breakfast: "uydum", dinner: "uydum" };

// --- H1: replaceDayFoods/resetDay + tik/Uydum aynı aksiyonda çifte sayamaz ---
ok("H1 replaceDayFoods + markMeal: toplam tam liste (1070, 1635 değil)", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: bothUydum,
    act: { replaceDayFoods: [AKSAM, GECE], markMeal: "aksam" },
    mealsList: plan.meals, userText: "düzelt sadece akşam ve gece yedim",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, []);
  assert.equal(totalKcal(r), 1070);
});
ok("H1 replaceDayFoods + setKykMark: toplam tam liste (1070, 2090 değil)", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: bothUydum,
    act: { replaceDayFoods: [AKSAM, GECE], setKykMark: { dinner: "uydum" } },
    mealsList: plan.meals, userText: "düzelt sadece akşam ve gece yedim",
  });
  assert.deepEqual(r.complianceDay, {});
  assert.equal(totalKcal(r), 1070);
});
ok("H1 replaceDayFoods + tik + Uydum birlikte: yine 1070", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: bothUydum,
    act: { replaceDayFoods: [AKSAM, GECE], markMeal: "all", setKykMark: bothUydum },
    mealsList: plan.meals, userText: "düzelt sadece akşam ve gece yedim toplam 1070 olmalı",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, []);
  assert.deepEqual(r.complianceDay, {});
  assert.equal(totalKcal(r), 1070);
});
ok("H1 resetDay + markMeal all (saf sıfırlama): 0, 2260 değil", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: bothUydum,
    act: { resetDay: true, markMeal: "all" },
    mealsList: plan.meals, userText: "bugünü sıfırla",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, []);
  assert.equal(totalKcal(r), 0);
});
ok("H1 resetDay + setKykMark (saf sıfırlama): Uydum da yok sayılır", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: bothUydum,
    act: { resetDay: true, setKykMark: { dinner: "uydum" } },
    mealsList: plan.meals, userText: "bugünü sıfırla",
  });
  assert.deepEqual(r.complianceDay, {});
  assert.equal(totalKcal(r), 0);
});
ok("H1 resetDay + addFoods + markMeal all: 1070", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: bothUydum,
    act: { resetDay: true, addFoods: [AKSAM, GECE], markMeal: "all" },
    mealsList: plan.meals, userText: "sıfırla sadece akşam ve gece yedim",
  });
  assert.equal(totalKcal(r), 1070);
});
ok("H1 yemeksiz düzeltmede tik yeniden yazımdır (sadece akşam planı)", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: bothUydum,
    act: { markMeal: "aksam" },
    mealsList: plan.meals, userText: "düzelt sadece akşam planını yedim",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, [3]);
  assert.deepEqual(r.dailyLog.extraFoods, []);
  assert.deepEqual(r.complianceDay, {});
  assert.equal(totalKcal(r), 565);
});
ok("H1 yemeksiz düzeltmede Uydum yeniden yazımdır (sadece akşam Uydum)", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: bothUydum,
    act: { setKykMark: { dinner: "uydum" } },
    mealsList: plan.meals, userText: "düzelt sadece akşam KYK'ya uydum",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, []);
  assert.deepEqual(r.dailyLog.extraFoods, []);
  assert.deepEqual(r.complianceDay, { dinner: "uydum" });
  assert.equal(totalKcal(r), 1020);
});

// --- H2: açık öğün tik/Uydum aksiyonunu da ezer ---
ok("H2 akşam planı + markMeal:1 kahvaltıya değil akşama işlenir", () => {
  const r = applyDayFoodActions({
    dailyLog: emptyLog, complianceDay: {},
    act: { markMeal: 1 }, mealsList: plan.meals, userText: "akşam planı yedim",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, [3]);
  assert.equal(totalKcal(r), 565);
});
ok("H2 akşam planı + markMeal all tek öğüne iner (2260 değil)", () => {
  const r = applyDayFoodActions({
    dailyLog: emptyLog, complianceDay: {},
    act: { markMeal: "all" }, mealsList: plan.meals, userText: "akşam planı yedim",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, [3]);
  assert.equal(totalKcal(r), 565);
});
ok("H2 iki öğün söylendiyse all sadece o ikisine iner", () => {
  const r = applyDayFoodActions({
    dailyLog: emptyLog, complianceDay: {},
    act: { markMeal: "all" }, mealsList: plan.meals,
    userText: "kahvaltı ve akşam planını yedim",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 3]);
});
ok("H2 akşam Uydum + yanlış setKykMark breakfast akşama yazılır", () => {
  const r = applyDayFoodActions({
    dailyLog: emptyLog, complianceDay: {},
    act: { setKykMark: { breakfast: "uydum" } }, mealsList: plan.meals,
    userText: "akşam KYK'ya uydum",
  });
  assert.deepEqual(r.complianceDay, { dinner: "uydum" });
});
ok("H2 gece yedim + setKykMark dinner yok sayılır (gece KYK öğünü değil)", () => {
  const r = applyDayFoodActions({
    dailyLog: emptyLog, complianceDay: {},
    act: { addFoods: [GECE], setKykMark: { dinner: "uydum" } },
    mealsList: plan.meals, userText: "gece lor yedim",
  });
  assert.deepEqual(r.complianceDay, {});
  assert.equal(totalKcal(r), 245);
});
ok("H2 öğün söylenmeden markMeal all meşru (planı tamamen yedim)", () => {
  const r = applyDayFoodActions({
    dailyLog: emptyLog, complianceDay: {},
    act: { markMeal: "all" }, mealsList: plan.meals,
    userText: "bugün planı tamamen yedim işaretle",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1, 2, 3]);
});

// --- H3: düzeltme niyeti her çıktıda tam sıfırlamaya yükselir ---
ok("H3 düzelt + toplam olmalı + sadece addFoods: şişik kayıt temizlenir", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: bothUydum,
    act: { addFoods: [AKSAM, GECE] },
    mealsList: plan.meals,
    userText: "düzelt akşam KYK ve gece lor yedim toplam 1070 olmalı",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, []);
  assert.deepEqual(r.complianceDay, {});
  assert.equal(totalKcal(r), 1070);
});
ok("H3 yanlış olmuş + sadece addFoods: tam sıfırlama", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: bothUydum,
    act: { addFoods: [AKSAM, GECE] },
    mealsList: plan.meals,
    userText: "yanlış olmuş akşam ve gece yedim sadece",
  });
  assert.equal(totalKcal(r), 1070);
});
ok("H3 cümlede ekstra geçmesi tam sıfırlamayı bloklamaz", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: bothUydum,
    act: { clearExtraFoods: true, addFoods: [AKSAM, GECE] },
    mealsList: plan.meals,
    userText: "düzelt, ekstra kayıtlar şişirmiş, sadece akşam ve gece yedim toplam 1070 olmalı",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, []);
  assert.deepEqual(r.complianceDay, {});
  assert.equal(totalKcal(r), 1070);
  assert.equal(isExtrasOnlyIntent("düzelt, ekstra kayıtlar şişirmiş toplam 1070 olmalı"), false);
});
ok("H3 açıkça sadece ekstraları temizle: tikler + Uydum durur", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: { dinner: "uydum" },
    act: { clearExtraFoods: true },
    mealsList: plan.meals, userText: "düzelt ama sadece ekstraları temizle",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1, 2, 3]);
  assert.equal(r.complianceDay.dinner, "uydum");
  assert.deepEqual(r.dailyLog.extraFoods, []);
  assert.equal(isExtrasOnlyIntent("sadece ekstraları temizle"), true);
  assert.equal(isExtrasOnlyIntent("ekstraları temizle"), true);
});
ok("H3 sadece ekstralar denince replaceDayFoods bile ekstralarla sınırlı", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: { dinner: "uydum" },
    act: { replaceDayFoods: [GECE] },
    mealsList: plan.meals, userText: "sadece ekstraları temizle, gece lor kalsın",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1, 2, 3]);
  assert.equal(r.complianceDay.dinner, "uydum");
  assert.equal(r.dailyLog.extraFoods.length, 1);
  assert.equal(r.dailyLog.extraFoods[0].slot, "gece");
});
ok("H3 ekleme niyeti günü silmez (bir de whey içtim)", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: { dinner: "uydum" },
    act: { addFoods: [{ name: "Whey", kcal: 120, protein: 24, slot: "ara" }] },
    mealsList: plan.meals,
    userText: "düzeltme yapayım bir de ara öğünde whey içtim ekle",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1, 2, 3]);
  assert.equal(r.complianceDay.dinner, "uydum");
  assert.equal(r.dailyLog.extraFoods.length, 3);
});

// --- H4: slot kodda zorunlu, olumsuz öğün, liste slotları ---
ok("H4 slotsuz yemek eklenmez, öğün sorulur (Öğünsüz kayıt yok)", () => {
  const r = applyDayFoodActions({
    dailyLog: emptyLog, complianceDay: {},
    act: { addFoods: [{ name: "Lor", kcal: 200, protein: 20 }] },
    mealsList: plan.meals, userText: "lor yedim ekle",
  });
  assert.deepEqual(r.dailyLog.extraFoods, []);
  assert.equal(r.dailyChanged, false);
  assert.ok(r.logs.some((l) => l.includes("hangi öğün")));
});
ok("H4 slotsuz yemek + tik: ikisi de uygulanmaz, kayıt korunur", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: { dinner: "uydum" },
    act: { addFoods: [{ name: "Lor", kcal: 200, protein: 20 }], markMeal: 1 },
    mealsList: plan.meals, userText: "lor yedim",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1, 2, 3]);
  assert.equal(r.dailyLog.extraFoods.length, 2);
});
ok("H4 replaceDayFoods içinde slotsuz varsa liste uygulanmaz, gün korunur", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: bothUydum,
    act: { replaceDayFoods: [{ name: "Lor", kcal: 200, protein: 20 }] },
    mealsList: plan.meals, userText: "düzelt lor yedim",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1, 2, 3]);
  assert.equal(r.dailyLog.extraFoods.length, 2);
  assert.deepEqual(r.complianceDay, bothUydum);
  assert.ok(r.logs.some((l) => l.includes("hangi öğün")));
});
ok("H4 slotlu + slotsuz karışık addFoods: slotlu eklenir, slotsuz sorulur", () => {
  const r = applyDayFoodActions({
    dailyLog: emptyLog, complianceDay: {},
    act: { addFoods: [AKSAM, { name: "Lor", kcal: 200, protein: 20 }] },
    mealsList: plan.meals, userText: "bir şeyler yedim ekle",
  });
  assert.equal(r.dailyLog.extraFoods.length, 1);
  assert.equal(r.dailyLog.extraFoods[0].slot, "aksam");
  assert.ok(r.logs.some((l) => l.includes("hangi öğün")));
});
ok("H4 olumsuz öğün explicit algısından çıkar", () => {
  assert.equal(explicitSlotFromText("akşam yedim kahvaltı yapmadım"), "aksam");
  assert.equal(explicitSlotFromText("kahvaltı yapmadım akşam yedim"), "aksam");
  assert.equal(explicitSlotFromText("akşam yemeği yemedim gece lor yedim"), "gece");
  assert.equal(explicitSlotFromText("kahvaltı yapmadım"), null);
  assert.deepEqual(explicitSlotsFromText("akşam yedim gece de yemedim"), ["aksam"]);
  assert.deepEqual(explicitSlotsFromText("kahvaltı ve akşam yedim"), ["kahvalti", "aksam"]);
});
ok("H4 akşam yedim kahvaltı yapmadım: yemek akşama, kahvaltı tiki yok", () => {
  const r = applyDayFoodActions({
    dailyLog: emptyLog, complianceDay: {},
    act: { addFoods: [{ ...AKSAM, slot: "kahvalti" }], markMeal: 1 },
    mealsList: plan.meals, userText: "akşam yedim kahvaltı yapmadım",
  });
  assert.equal(r.dailyLog.extraFoods[0].slot, "aksam");
  assert.deepEqual(r.dailyLog.checkedMeals, []);
  assert.equal(totalKcal(r), 825);
});
ok("H4 replaceExtraFoods çok slotlu liste tek slota zorlanmaz", () => {
  const r = applyDayFoodActions({
    dailyLog: { checkedMeals: [0], extraFoods: [] }, complianceDay: {},
    act: { replaceExtraFoods: [AKSAM, GECE] },
    mealsList: plan.meals, userText: "akşam ekstralarını güncelle",
  });
  assert.equal(r.dailyLog.extraFoods[0].slot, "aksam");
  assert.equal(r.dailyLog.extraFoods[1].slot, "gece");
  assert.deepEqual(r.dailyLog.checkedMeals, [0]);
});

// --- H5: customMeals + Uydum + tik çifte sayılmaz ---
ok("H5 customMeals + akşam Uydum + akşam tiki: tik düşer", () => {
  const kt = kykConsumedTotals({
    kykMenus: { days: {}, months: {} },
    compliance: { "2026-12-21": { dinner: "uydum" } },
    dateKey: "2026-12-21", plan,
    ctx: { isTraining: true, goal: "cut", trendStatus: "ontrack" },
  });
  assert.ok(kt.coveredSlots.includes("aksam") && kt.coveredSlots.includes("gece"));
  const custom = {
    checkedMeals: [3], extraFoods: [],
    customMeals: ["Kahvaltı: yulaf", "Ara öğün: whey", "Ara öğün: füme", "Akşam: KYK yemeği + yatmadan lor"],
  };
  const withTick = consumedTotals(custom, plan, target, kt);
  const withoutTick = consumedTotals({ ...custom, checkedMeals: [] }, plan, target, kt);
  assert.equal(withTick.kcal, withoutTick.kcal);
  assert.equal(withTick.kcal, kt.kcal);
  assert.deepEqual(withTick.coveredMealIndices, [3]);
});
ok("H5 customMeals + kahvaltı Uydum + kahvaltı tiki: tik düşer, ara tik sayılır", () => {
  const kt = kykConsumedTotals({
    kykMenus: { days: {}, months: {} },
    compliance: { "2026-12-21": { breakfast: "uydum" } },
    dateKey: "2026-12-21", plan,
    ctx: { isTraining: true, goal: "cut", trendStatus: "ontrack" },
  });
  const custom = {
    checkedMeals: [0, 1], extraFoods: [],
    customMeals: ["Kahvaltı: KYK + yulaf", "Ara öğün: whey", "Akşam: KYK", "Gece: lor"],
  };
  const c = consumedTotals(custom, plan, target, kt);
  assert.equal(c.checkedCount, 1); // sadece ara öğün tiki
  assert.equal(c.kcal, kt.kcal + c.perMeal.kcal);
});
ok("H5 customMeals slot adı yoksa sıra karşılığı kapsanır", () => {
  const kt = kykConsumedTotals({
    kykMenus: { days: {}, months: {} },
    compliance: { "2026-12-21": { dinner: "uydum" } },
    dateKey: "2026-12-21", plan,
    ctx: { isTraining: true, goal: "cut", trendStatus: "ontrack" },
  });
  const custom = {
    checkedMeals: [3], extraFoods: [],
    customMeals: ["1. öğün", "2. öğün", "3. öğün", "4. öğün"],
  };
  assert.equal(consumedTotals(custom, plan, target, kt).kcal, kt.kcal);
});

// --- Küçükler: ondalık yuvarlama + sıfırlama Geri Al anlık görüntüsü ---
ok("ondalıklı kcal/protein: satır toplamı = sayaç toplamı", () => {
  const log = {
    checkedMeals: [],
    extraFoods: [
      { name: "A", kcal: 100.4, protein: 10.4, slot: "ara" },
      { name: "B", kcal: 100.4, protein: 10.4, slot: "gece" },
    ],
  };
  const consumed = consumedTotals(log, plan, target, null);
  assert.equal(consumed.kcal, 201);
  assert.equal(consumed.protein, 21);
  const b = dayEntries({ dailyLog: log, consumed, kykTotals: null, complianceDay: {} });
  assert.equal(b.entries.reduce((s, e) => s + e.kcal, 0), consumed.kcal);
  assert.equal(b.entries.reduce((s, e) => s + e.protein, 0), consumed.protein);
  assert.equal(b.parts.extraKcal, consumed.kcal);
  assert.equal(b.totalKcal, consumed.kcal);
});
ok("sıfırlama Geri Al görüntüsü Uydum işaretlerini de taşır", () => {
  const r = resetDayFoodState(inflatedLog, { dinner: "uydum" });
  assert.deepEqual(r.previous.complianceDay, { dinner: "uydum" });
  assert.deepEqual(r.previous.dailyLog.checkedMeals, [0, 1, 2, 3]);
  assert.equal(r.previous.dailyLog.extraFoods.length, 2);
});
ok("aynı öğünde tatlı ekstra + Uydum meşru (ikisi de sayılır)", () => {
  const r = applyDayFoodActions({
    dailyLog: emptyLog, complianceDay: {},
    act: {
      setKykMark: { dinner: "uydum" },
      addFoods: [{ name: "Sütlaç", kcal: 320, protein: 4, slot: "aksam" }],
    },
    mealsList: plan.meals, userText: "akşam KYK'ya uydum bir de sütlaç yedim",
  });
  assert.equal(r.complianceDay.dinner, "uydum");
  assert.equal(r.dailyLog.extraFoods.length, 1);
  assert.equal(totalKcal(r), 1020 + 320);
});

ok("önceden kayıtlı KYK ana öğünü + tik/Uydum ikinci kez sayılmaz", () => {
  const log = { checkedMeals: [], extraFoods: [{ ...AKSAM }] };
  const r1 = applyDayFoodActions({
    dailyLog: log, complianceDay: {}, act: { markMeal: "aksam" },
    mealsList: plan.meals, userText: "akşam planı yedim",
  });
  assert.deepEqual(r1.dailyLog.checkedMeals, []);
  assert.equal(totalKcal(r1), 825);
  const r2 = applyDayFoodActions({
    dailyLog: log, complianceDay: {}, act: { setKykMark: { dinner: "uydum" } },
    mealsList: plan.meals, userText: "akşam KYK'ya uydum",
  });
  assert.deepEqual(r2.complianceDay, {});
  assert.equal(totalKcal(r2), 825);
  const r3 = applyDayFoodActions({
    dailyLog: { checkedMeals: [3], extraFoods: [] }, complianceDay: {},
    act: { addFoods: [AKSAM] }, mealsList: plan.meals, userText: "akşam KYK yedim yaz",
  });
  assert.deepEqual(r3.dailyLog.checkedMeals, []);
  assert.equal(totalKcal(r3), 825);
});

// ============================================================
// v4.6 tur 3: extrasOnly pozitif işaretler, saf sıfırlamada yemek,
// menüsüz öğünde Uydum'un yemeği ezmesi
// ============================================================

// --- 1) "Sadece ekstraları temizle" + uydurma tik/Uydum şişiremez ---
ok("tur3 extrasOnly + markMeal all: tik atılmaz, toplam 0 (2260 değil)", () => {
  const r = applyDayFoodActions({
    dailyLog: { checkedMeals: [], extraFoods: [{ ...AKSAM }, { ...GECE }] },
    complianceDay: {},
    act: { clearExtraFoods: true, markMeal: "all" },
    mealsList: plan.meals, userText: "sadece ekstraları temizle",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, []);
  assert.deepEqual(r.dailyLog.extraFoods, []);
  assert.equal(totalKcal(r), 0);
  assert.ok(r.logs.some((l) => l.includes("Plan tiki atlandı")));
});
ok("tur3 extrasOnly + setKykMark: Uydum atılmaz, mevcut tikler durur", () => {
  const r = applyDayFoodActions({
    dailyLog: { checkedMeals: [0, 1], extraFoods: [{ ...GECE }] },
    complianceDay: {},
    act: { clearExtraFoods: true, setKykMark: { breakfast: "uydum", dinner: "uydum" } },
    mealsList: plan.meals, userText: "sadece ekstraları temizle",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1]);
  assert.deepEqual(r.complianceDay, {});
  assert.deepEqual(r.dailyLog.extraFoods, []);
  assert.equal(totalKcal(r), 1130); // 2 tik; uydurma Uydum +558 şişiremez
  assert.ok(r.logs.some((l) => l.includes("Uydum işareti atlandı")));
});
ok("tur3 extrasOnly + tik + Uydum birlikte: ikisi de yok sayılır", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: { dinner: "uydum" },
    act: { clearExtraFoods: true, markMeal: "all", setKykMark: { breakfast: "uydum" } },
    mealsList: plan.meals, userText: "sadece ekstraları temizle",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1, 2, 3]); // mevcut tikler aynen
  assert.deepEqual(r.complianceDay, { dinner: "uydum" }); // mevcut Uydum aynen
  assert.deepEqual(r.dailyLog.extraFoods, []);
  assert.equal(totalKcal(r), 2715); // ekstralar çıktı, başka hiçbir şey değişmedi
});
ok("tur3 extrasOnly model clear'ı unutup sadece tik gönderirse ekstralar yine temizlenir", () => {
  const r = applyDayFoodActions({
    dailyLog: { checkedMeals: [0], extraFoods: [{ ...AKSAM }, { ...GECE }] },
    complianceDay: {},
    act: { markMeal: "all" },
    mealsList: plan.meals, userText: "sadece ekstraları temizle",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, [0]);
  assert.deepEqual(r.dailyLog.extraFoods, []);
  assert.equal(totalKcal(r), 565);
});

// --- 2) Saf sıfırlama + uydurma yemek: toplam 0 ---
ok("tur3 bugünü sıfırla + resetDay + addFoods: 0 (825 değil)", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: bothUydum,
    act: { resetDay: true, addFoods: [AKSAM] },
    mealsList: plan.meals, userText: "bugünü sıfırla",
  });
  assert.deepEqual(r.dailyLog.checkedMeals, []);
  assert.deepEqual(r.dailyLog.extraFoods, []);
  assert.deepEqual(r.complianceDay, {});
  assert.equal(totalKcal(r), 0);
  assert.ok(r.logs.some((l) => l.includes("Yemek kaydı atlandı")));
});
ok("tur3 saf sıfırlamada yemek her yoldan yok sayılır (add/replaceDay/replaceExtra)", () => {
  [{ addFoods: [AKSAM] }, { replaceDayFoods: [AKSAM, GECE] }, { replaceExtraFoods: [AKSAM] },
   { resetDay: true, addFoods: [AKSAM, GECE], markMeal: "all", setKykMark: bothUydum },
  ].forEach((act) => {
    const r = applyDayFoodActions({
      dailyLog: inflatedLog, complianceDay: bothUydum, act,
      mealsList: plan.meals, userText: "bugünü sıfırla",
    });
    assert.equal(totalKcal(r), 0, JSON.stringify(act));
    assert.deepEqual(r.dailyLog.extraFoods, []);
  });
});
ok("tur3 saf sıfırlamada slotsuz uydurma yemek sıfırlamayı bloklayamaz", () => {
  const r = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: { dinner: "uydum" },
    act: { resetDay: true, addFoods: [{ name: "Lor", kcal: 200, protein: 20 }] },
    mealsList: plan.meals, userText: "bugünü sıfırla",
  });
  assert.equal(totalKcal(r), 0);
  assert.deepEqual(r.dailyLog.checkedMeals, []);
});
ok("tur3 yemek söylendiyse sıfırlama düzeltmedir, yemek kalır", () => {
  const r1 = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: bothUydum,
    act: { resetDay: true, addFoods: [AKSAM, GECE] },
    mealsList: plan.meals, userText: "sıfırla sadece akşam ve gece yedim",
  });
  assert.equal(totalKcal(r1), 1070);
  const r2 = applyDayFoodActions({
    dailyLog: inflatedLog, complianceDay: bothUydum,
    act: { resetDay: true, addFoods: [{ name: "Whey", kcal: 120, protein: 24, slot: "ara" }] },
    mealsList: plan.meals, userText: "bugünü sıfırla bir de whey içtim",
  });
  assert.equal(totalKcal(r2), 120);
});

// --- 3) Menüsüz öğünde Uydum yemeği ezemez ---
const totalKcalMenuLess = (r) => {
  const kt = kykConsumedTotals({
    kykMenus: { days: {}, months: {} },
    compliance: { "2027-03-01": r.complianceDay }, // gömülü menü yok
    dateKey: "2027-03-01", plan,
    ctx: { isTraining: true, goal: "cut", trendStatus: "ontrack" },
  });
  return consumedTotals(r.dailyLog, plan, target, kt).kcal;
};
ok("tur3 menüsüz akşam: yemek + yanlış anahtarlı Uydum, yemek korunur (825, 0 değil)", () => {
  const r = applyDayFoodActions({
    dailyLog: emptyLog, complianceDay: {},
    act: { addFoods: [AKSAM], setKykMark: { breakfast: "uydum" } },
    mealsList: plan.meals, userText: "akşam KYK yemeği yedim",
    kykMenuDay: null,
  });
  assert.equal(r.dailyLog.extraFoods.length, 1);
  assert.deepEqual(r.complianceDay, {});
  assert.equal(totalKcalMenuLess(r), 825);
});
ok("tur3 menüsüz akşamda kullanıcı uydum dese bile yemek korunur", () => {
  const r = applyDayFoodActions({
    dailyLog: emptyLog, complianceDay: {},
    act: { addFoods: [AKSAM], setKykMark: { dinner: "uydum" } },
    mealsList: plan.meals, userText: "akşam KYK'ya uydum",
    kykMenuDay: { breakfast: ["Omlet"], dinner: null },
  });
  assert.equal(r.dailyLog.extraFoods.length, 1);
  assert.deepEqual(r.complianceDay, {});
  assert.equal(totalKcalMenuLess(r), 825);
  assert.ok(r.logs.some((l) => l.includes("menü yok, yemek kaydı korundu")));
});
ok("tur3 menüsüz öğünde mevcut Uydum + ana yemek: işaret kalkar, yemek sayılır", () => {
  const r = applyDayFoodActions({
    dailyLog: emptyLog, complianceDay: { dinner: "uydum" },
    act: { addFoods: [AKSAM] },
    mealsList: plan.meals, userText: "akşam KYK yedim yaz",
    kykMenuDay: null,
  });
  assert.equal(r.dailyLog.extraFoods.length, 1);
  assert.deepEqual(r.complianceDay, {});
  assert.equal(r.complianceChanged, true);
  assert.equal(totalKcalMenuLess(r), 825);
});
ok("tur3 menüsüz kahvaltı: yemek + yanlış anahtarlı Uydum, yemek korunur", () => {
  const r = applyDayFoodActions({
    dailyLog: emptyLog, complianceDay: {},
    act: {
      addFoods: [{ name: "Kahvaltı tabağı", kcal: 600, protein: 30, slot: "kahvalti" }],
      setKykMark: { dinner: "uydum" },
    },
    mealsList: plan.meals, userText: "kahvaltıda şunları yedim",
    kykMenuDay: { breakfast: null, dinner: ["Tavuk"] },
  });
  assert.equal(r.dailyLog.extraFoods.length, 1);
  assert.deepEqual(r.complianceDay, {});
  assert.equal(totalKcalMenuLess(r), 600);
});
ok("tur3 menü varsa uydum denince Uydum kazanır (eski davranış)", () => {
  const r = applyDayFoodActions({
    dailyLog: emptyLog, complianceDay: {},
    act: { addFoods: [AKSAM], setKykMark: { dinner: "uydum" } },
    mealsList: plan.meals, userText: "akşam KYK'ya uydum",
    kykMenuDay: { breakfast: ["Omlet"], dinner: ["Tavuk"] },
  });
  assert.equal(r.dailyLog.extraFoods.length, 0);
  assert.equal(r.complianceDay.dinner, "uydum");
  assert.equal(totalKcal(r), 1020);
});
ok("tur3 kullanıcı uydum demediyse ana yemek + Uydum'da yemek kaydı kazanır", () => {
  const r = applyDayFoodActions({
    dailyLog: emptyLog, complianceDay: {},
    act: { addFoods: [AKSAM], setKykMark: { dinner: "uydum" } },
    mealsList: plan.meals, userText: "akşam KYK yemeği yedim",
  });
  assert.equal(r.dailyLog.extraFoods.length, 1);
  assert.deepEqual(r.complianceDay, {});
  assert.equal(totalKcal(r), 825);
});
ok("tur3 menüsüz öğünde tatlı ekstra + Uydum: ikisi de durur (kayıt kaybı yok)", () => {
  const r = applyDayFoodActions({
    dailyLog: emptyLog, complianceDay: {},
    act: {
      setKykMark: { dinner: "uydum" },
      addFoods: [{ name: "Sütlaç", kcal: 320, protein: 4, slot: "aksam" }],
    },
    mealsList: plan.meals, userText: "akşam KYK'ya uydum bir de sütlaç yedim",
    kykMenuDay: null,
  });
  assert.equal(r.complianceDay.dinner, "uydum");
  assert.equal(r.dailyLog.extraFoods.length, 1);
  assert.equal(totalKcalMenuLess(r), 320);
});

// ============================================================
// v4.6 tur 4: extrasOnly kapsamı tam kapalı — yemeksiz söylemde
// uydurma yemekler ve negatif aksiyonlar yok sayılır
// Baz: 2 tik (1130) + akşam Uydum (1020) + ekstralar (825+245) = 3220
// "Sadece ekstraları temizle" sonrası her varyantta 2150 olmalı
// ============================================================
const tur4Log = () => ({ checkedMeals: [0, 1], extraFoods: [{ ...AKSAM }, { ...GECE }] });
const tur4Run = (act, userText = "sadece ekstraları temizle") => applyDayFoodActions({
  dailyLog: tur4Log(), complianceDay: { dinner: "uydum" }, act,
  mealsList: plan.meals, userText,
});
const tur4Expect2150 = (r) => {
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1]); // tikler aynen
  assert.deepEqual(r.complianceDay, { dinner: "uydum" }); // Uydum aynen
  assert.deepEqual(r.dailyLog.extraFoods, []); // sadece ekstralar gitti
  assert.equal(totalKcal(r), 2150);
};
ok("tur4 baz 3220, extrasOnly sonrası 2150", () => {
  assert.equal(totalKcal({ dailyLog: tur4Log(), complianceDay: { dinner: "uydum" } }), 3220);
  tur4Expect2150(tur4Run({ clearExtraFoods: true }));
});

// --- 1) Yemek söylenmediyse uydurma yemekler yok sayılır ---
ok("tur4 extrasOnly + addFoods sütlaç: 2150 (2470 değil)", () => {
  const r = tur4Run({
    clearExtraFoods: true,
    addFoods: [{ name: "Sütlaç", kcal: 320, protein: 4, slot: "aksam" }],
  });
  tur4Expect2150(r);
  assert.ok(r.logs.some((l) => l.includes("Yemek kaydı atlandı")));
});
ok("tur4 extrasOnly + addFoods whey: 2150 (2270 değil)", () => {
  tur4Expect2150(tur4Run({
    clearExtraFoods: true,
    addFoods: [{ name: "Whey", kcal: 120, protein: 24, slot: "ara" }],
  }));
});
ok("tur4 extrasOnly model clear'ı unutup sadece uydurma yemek gönderirse ekstralar yine temizlenir", () => {
  tur4Expect2150(tur4Run({ addFoods: [{ name: "Whey", kcal: 120, protein: 24, slot: "ara" }] }));
});
ok("tur4 extrasOnly + replaceExtraFoods gece lor: 2150 (2395 değil)", () => {
  tur4Expect2150(tur4Run({ replaceExtraFoods: [GECE] }));
});
ok("tur4 extrasOnly + replaceDayFoods gece lor: 2150 (2395 değil)", () => {
  tur4Expect2150(tur4Run({ replaceDayFoods: [GECE] }));
});
ok("tur4 extrasOnly + slotsuz uydurma yemek temizlemeyi bloklayamaz", () => {
  const r = tur4Run({ addFoods: [{ name: "Sütlaç", kcal: 320, protein: 4 }] });
  tur4Expect2150(r);
  assert.ok(!r.logs.some((l) => l.includes("hangi öğün")));
});
ok("tur4 extrasOnly + resetDay + uydurma yemek: yine 2150", () => {
  tur4Expect2150(tur4Run({ resetDay: true, addFoods: [AKSAM, GECE] }));
});

// --- 2) Negatif aksiyonlar yok sayılır, tikler + Uydum aynen durur ---
ok("tur4 extrasOnly + clearCheckedMeals: 2150 (1020 değil)", () => {
  const r = tur4Run({ clearExtraFoods: true, clearCheckedMeals: true });
  tur4Expect2150(r);
  assert.ok(r.logs.some((l) => l.includes("Plan tikleri kaldırılmadı")));
});
ok("tur4 extrasOnly + unmarkMeal/unmarkMeals: 2150", () => {
  tur4Expect2150(tur4Run({ clearExtraFoods: true, unmarkMeal: 1 }));
  tur4Expect2150(tur4Run({ clearExtraFoods: true, unmarkMeals: [1, 2] }));
  tur4Expect2150(tur4Run({ clearExtraFoods: true, unmarkMeal: "all" }));
});
ok("tur4 extrasOnly + clearKykMarks: 2150 (1130 değil)", () => {
  const r = tur4Run({ clearExtraFoods: true, clearKykMarks: true });
  tur4Expect2150(r);
  assert.ok(r.logs.some((l) => l.includes("KYK Uydum işaretleri kaldırılmadı")));
});
ok("tur4 extrasOnly + setKykMark null/uymadim: 2150, işaret aynen", () => {
  tur4Expect2150(tur4Run({ clearExtraFoods: true, setKykMark: { dinner: null } }));
  const r = tur4Run({ clearExtraFoods: true, setKykMark: { dinner: "uymadim", breakfast: "uymadim" } });
  tur4Expect2150(r);
  assert.ok(r.logs.some((l) => l.includes("işareti değiştirilmedi")));
});
ok("tur4 extrasOnly + uydurma yemek + tüm negatifler birlikte: yine 2150", () => {
  tur4Expect2150(tur4Run({
    clearExtraFoods: true, clearCheckedMeals: true, unmarkMeals: [1, 2],
    clearKykMarks: true, setKykMark: { dinner: null },
    addFoods: [{ name: "Sütlaç", kcal: 320, protein: 4, slot: "aksam" }],
    replaceExtraFoods: [GECE],
  }));
});

// --- 3) Meşru yollar korunur: yemek söylendiyse işlenir ---
ok("tur4 gece lor kalsın (replaceExtraFoods): lor kalır, 2395", () => {
  const r = tur4Run({ replaceExtraFoods: [GECE] }, "sadece ekstraları temizle, gece lor kalsın");
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1]);
  assert.deepEqual(r.complianceDay, { dinner: "uydum" });
  assert.equal(r.dailyLog.extraFoods.length, 1);
  assert.equal(r.dailyLog.extraFoods[0].slot, "gece");
  assert.equal(totalKcal(r), 2395);
});
ok("tur4 gece lor kalsın (replaceDayFoods): lor kalır, 2395", () => {
  const r = tur4Run({ replaceDayFoods: [GECE] }, "sadece ekstraları temizle, gece lor kalsın");
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1]);
  assert.deepEqual(r.complianceDay, { dinner: "uydum" });
  assert.equal(r.dailyLog.extraFoods.length, 1);
  assert.equal(totalKcal(r), 2395);
});
ok("tur4 yemek söylendiyse addFoods işlenir (whey içtim): 2270", () => {
  const r = tur4Run(
    { clearExtraFoods: true, addFoods: [{ name: "Whey", kcal: 120, protein: 24, slot: "ara" }] },
    "sadece ekstraları temizle, bir de whey içtim",
  );
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1]);
  assert.deepEqual(r.complianceDay, { dinner: "uydum" });
  assert.equal(r.dailyLog.extraFoods.length, 1);
  assert.equal(totalKcal(r), 2270);
});
ok("tur4 yemek söylense bile negatif aksiyonlar yok sayılır", () => {
  const r = tur4Run(
    { replaceExtraFoods: [GECE], clearCheckedMeals: true, clearKykMarks: true },
    "sadece ekstraları temizle, gece lor kalsın",
  );
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1]);
  assert.deepEqual(r.complianceDay, { dinner: "uydum" });
  assert.equal(totalKcal(r), 2395);
});

// ============================================================
// v4.6 tur 5: replaceMeals koruması (dayLog dışında tik siliyordu),
// "sadece ekstralar değil..." olumsuzlaması, geniş kelime aralığı
// Baz yine 3220 (2 tik 1130 + akşam Uydum 1020 + ekstralar 1070)
// ============================================================
// PTAITab akışının aynısı: önce replaceMeals koruması, sonra yemek motoru
const tur5Run = (act, userText, log = tur4Log(), compliance = { dinner: "uydum" }) => {
  const planResult = applyReplaceMeals({ dailyLog: log, act, userText });
  const r = applyDayFoodActions({
    dailyLog: planResult.dailyLog, complianceDay: compliance, act,
    mealsList: planResult.dailyLog.customMeals?.length
      ? planResult.dailyLog.customMeals : plan.meals,
    userText,
  });
  return { ...r, planResult, logs: [...planResult.logs, ...r.logs] };
};
const INVENTED_MEALS = ["1. öğün", "2. öğün", "3. öğün", "4. öğün"];
const CUSTOM_MEALS = ["Kahvaltı: yulaf", "Ara öğün: whey", "Ara öğün: füme", "Akşam: KYK + yatmadan lor"];

// --- 1) replaceMeals: plan değişikliği istenmediyse plan + tikler ezilemez ---
ok("tur5 extrasOnly + uydurma replaceMeals: 2150, tikler durur, plan ezilmez", () => {
  const r = tur5Run(
    { clearExtraFoods: true, replaceMeals: INVENTED_MEALS },
    "sadece ekstraları temizle",
  );
  assert.equal(r.planResult.applied, false);
  assert.equal(r.dailyLog.customMeals, undefined);
  tur4Expect2150(r);
  assert.ok(r.logs.some((l) => l.includes("Öğün planı değiştirilmedi")));
});
ok("tur5 extrasOnly + sadece uydurma replaceMeals (clear unutulmuş): yine 2150", () => {
  const r = tur5Run({ replaceMeals: INVENTED_MEALS }, "sadece ekstraları temizle");
  assert.equal(r.planResult.applied, false);
  tur4Expect2150(r);
});
ok("tur5 saf sıfırlama + uydurma replaceMeals: 0, mevcut plan korunur", () => {
  const log = { ...tur4Log(), customMeals: CUSTOM_MEALS };
  assert.equal(totalKcal({ dailyLog: log, complianceDay: { dinner: "uydum" } }), 3220);
  const r = tur5Run(
    { resetDay: true, replaceMeals: INVENTED_MEALS }, "bugünü sıfırla", log,
  );
  assert.equal(r.planResult.applied, false);
  assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS);
  assert.deepEqual(r.dailyLog.checkedMeals, []); // sıfırlamanın kendisi
  assert.equal(totalKcal(r), 0);
});
ok("tur5 normal yemek mesajı + uydurma replaceMeals: tikler + plan ezilmez, yemek eklenir", () => {
  const log = { ...tur4Log(), customMeals: CUSTOM_MEALS };
  const r = tur5Run(
    {
      replaceMeals: INVENTED_MEALS,
      addFoods: [{ name: "Whey", kcal: 120, protein: 24, slot: "ara" }],
    },
    "ara öğünde whey içtim ekle", log,
  );
  assert.equal(r.planResult.applied, false);
  assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS);
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1]);
  assert.deepEqual(r.complianceDay, { dinner: "uydum" });
  assert.equal(r.dailyLog.extraFoods.length, 3);
  assert.equal(totalKcal(r), 3340); // 3220 + whey; tikler silinseydi 2210 olurdu
});
ok("tur5 düzeltme mesajı + uydurma replaceMeals: 1070, plan ezilmez", () => {
  const r = tur5Run(
    { replaceMeals: INVENTED_MEALS, replaceDayFoods: [AKSAM, GECE] },
    "düzelt sadece akşam ve gece yedim toplam 1070 olmalı",
  );
  assert.equal(r.planResult.applied, false);
  assert.equal(r.dailyLog.customMeals, undefined);
  assert.equal(totalKcal(r), 1070);
});
ok("tur5 açık plan değişikliği isteği replaceMeals'i uygular (meşru yol)", () => {
  const NEW_MEALS = ["Kahvaltı: omlet", "Ara öğün: lor", "Ara öğün: whey", "Akşam: tavuk + yatmadan lor"];
  const r = tur5Run(
    { replaceMeals: NEW_MEALS }, "bugünün öğün planını değiştir",
  );
  assert.equal(r.planResult.applied, true);
  assert.deepEqual(r.dailyLog.customMeals, NEW_MEALS);
  assert.deepEqual(r.dailyLog.checkedMeals, []); // eski tiklerin yeni listede karşılığı yok
  assert.deepEqual(r.complianceDay, { dinner: "uydum" }); // Uydum + ekstralar durur
  assert.equal(r.dailyLog.extraFoods.length, 2);
  assert.equal(totalKcal(r), 2090); // 1020 Uydum + 1070 ekstralar
  assert.ok(r.logs.some((l) => l.includes("öğün planı güncellendi")));
});
ok("tur5 plan değişikliği niyeti algısı", () => {
  ["öğün planımı değiştir", "öğün planını güncelle", "yeni bir öğün planı yaz",
   "bana yeni plan yap", "planı baştan yaz", "öğünlerimi değiştir",
   "menüyü yenile", "bugünü planla", "öğün planını düzelt",
  ].forEach((t) => assert.equal(isMealPlanChangeIntent(t), true, t));
  ["akşam planı yedim", "planı tamamen yedim işaretle", "sadece ekstraları temizle",
   "bugünü sıfırla", "gece lor yedim ekle", "düzelt toplam 1070 olmalı",
   "1 ay spora gidemeyeceğim, düzenimi değiştir", "planı yaptım akşam yedim",
  ].forEach((t) => assert.equal(isMealPlanChangeIntent(t), false, t));
});

// --- 2) "Sadece ekstralar değil..." olumsuzlaması tam düzeltmedir ---
ok("tur5 değil olumsuzlaması extrasOnly sayılmaz", () => {
  ["sadece ekstralar değil tikler de yanlış",
   "sadece ekstraları değil hepsini temizle",
   "ekstra kayıtlar değil tikler yanlış",
   "değil sadece ekstralar, tikler de yanlış düzelt",
   "sadece ekstralarla sınırlı değil, tikler de yanlış",
  ].forEach((t) => assert.equal(isExtrasOnlyIntent(t), false, t));
  // Fiil araya girdiyse olumsuzlama ekstralara ait değildir
  assert.equal(isExtrasOnlyIntent("sadece ekstraları temizle, tikler yanlış değil"), true);
  assert.equal(isExtrasOnlyIntent("sadece ekstraları temizle"), true);
});
ok("tur5 sadece ekstralar değil tikler de yanlış: tam düzeltme 1070 (2395 değil)", () => {
  const text = "sadece ekstralar değil tikler de yanlış, düzelt sadece akşam KYK ve gece lor yedim toplam 1070 olmalı";
  const r = tur5Run({ clearExtraFoods: true, addFoods: [AKSAM, GECE] }, text);
  assert.deepEqual(r.dailyLog.checkedMeals, []);
  assert.deepEqual(r.complianceDay, {});
  assert.equal(totalKcal(r), 1070);
});
ok("tur5 olumsuzlama + replaceExtraFoods/replaceMeals sapması da 1070", () => {
  const text = "sadece ekstralar değil tikler de yanlış, düzelt sadece akşam KYK ve gece lor yedim toplam 1070 olmalı";
  const r1 = tur5Run({ replaceExtraFoods: [AKSAM, GECE] }, text);
  assert.equal(totalKcal(r1), 1070);
  const r2 = tur5Run(
    { clearExtraFoods: true, addFoods: [AKSAM, GECE], replaceMeals: INVENTED_MEALS }, text,
  );
  assert.equal(r2.planResult.applied, false);
  assert.equal(r2.dailyLog.customMeals, undefined);
  assert.equal(totalKcal(r2), 1070);
});

// --- 3) "Ekstra yemek kayıtlarının hepsini temizle" extrasOnly'dir ---
ok("tur5 geniş kelime aralığı extrasOnly algılanır", () => {
  ["ekstra yemek kayıtlarının hepsini temizle",
   "ekstra yemek kayıtlarının hepsini sil",
   "ekstra yemek kayıtlarının hepsini kaldır",
   "eklenen yemek kayıtlarının tamamını temizle",
   "ekstra kayıtların hepsini bir temizle",
  ].forEach((t) => assert.equal(isExtrasOnlyIntent(t), true, t));
  // Kapsamı genişleten kalıplar extrasOnly değildir
  assert.equal(isExtrasOnlyIntent("ekstralar dahil hepsini temizle"), false);
  assert.equal(isExtrasOnlyIntent("bugünü temizle, ekstra kayıtlar da gitsin"), false);
});
ok("tur5 ekstra yemek kayıtlarının hepsini temizle: 2150 (0 değil)", () => {
  const text = "ekstra yemek kayıtlarının hepsini temizle";
  tur4Expect2150(tur5Run({ clearExtraFoods: true }, text));
  // Model resetDay'e sapsa bile işlem ekstralarla sınırlı
  tur4Expect2150(tur5Run({ resetDay: true }, text));
  // Model hiçbir şey göndermese / uydurma replaceMeals gönderse de
  const r = tur5Run({ replaceMeals: INVENTED_MEALS }, text);
  assert.equal(r.planResult.applied, false);
  tur4Expect2150(r);
});
ok("tur5 ekstra yemek kayıtlarının hepsini sil: 2150 (saf sıfırlama değil)", () => {
  tur4Expect2150(tur5Run(
    { clearExtraFoods: true }, "ekstra yemek kayıtlarının hepsini sil",
  ));
});

// ============================================================
// v4.6 tur 6: olumsuz plan isteği, uzun değil olumsuzlaması,
// zarflı temizleme. Baz yine 3220 (2 tik 1130 + Uydum 1020 +
// ekstralar 1070); extrasOnly sonrası 2150, whey ile 3340,
// tam düzeltmede 1070 olmalı.
// ============================================================

// --- 1) Olumsuz plan isteği plan değişikliği SAYILMAZ ---
ok("tur6 olumsuz plan isteği niyeti algısı", () => {
  ["planı değiştirme sakın", "planı yenileme", "menüyü güncelleme",
   "planı güncellemeden sadece ekstraları temizle",
   "planı değiştirmeden ara öğünde whey içtim",
   "planı değiştirmek istemiyorum", "planı değiştirmeyi istemiyorum",
   "planı değiştirmeni istemiyorum", "planı değiştirmeye gerek yok",
   "planı değiştirmek zorunda değilim",
   "planı değiştirmeli miyim", "planı yenilemeli miyim sence",
   "menüyü güncellemeli miyim", "planı değiştirmeyin",
   "planı değiştirmesin", "planı değiştirmeyelim",
   "planı değiştirmiyorum", "planı değiştirmez", "planı değiştirmedi",
   "planı değiştirmem", "sakın planı değiştir", "planı sakın değiştir",
   "sakın yeni plan yaz", "yeni plan yazma sakın",
   "yeni plan yazmak istemiyorum", "öğün planını düzeltme",
   "planı düzeltmeli miyim", "bugünü planlama sakın",
   "planı değiştirdim akşam yedim", "planı değiştireceğim",
   "planı değiştirsem mi",
  ].forEach((t) => assert.equal(isMealPlanChangeIntent(t), false, t));
  // Meşru istek kipleri olumsuz ek korumasına takılmaz
  ["öğün planımı değiştir", "menüyü güncelle", "öğün düzenimi yenile",
   "planı değiştirmek istiyorum", "planı değiştirmeyi istiyorum",
   "planı değiştirmeni istiyorum", "planı değiştirmem lazım",
   "planı değiştirir misin", "menüyü güncelleyebilir misin",
   "planı değiştirsene", "planı değiştiriver", "planı değiştirin",
   "öğün planımı hemen şimdi bir zahmet değiştir", "planı hemen düzelt",
   "sakın unutma planı değiştir", "yeni bir öğün planı yaz",
  ].forEach((t) => assert.equal(isMealPlanChangeIntent(t), true, t));
});
ok("tur6 olumsuz plan + extrasOnly + uydurma replaceMeals: 2150, plan/tik korunur", () => {
  const log = { ...tur4Log(), customMeals: CUSTOM_MEALS };
  assert.equal(totalKcal({ dailyLog: log, complianceDay: { dinner: "uydum" } }), 3220);
  ["planı değiştirme sakın, sadece ekstraları temizle",
   "planı yenileme, sadece ekstraları temizle",
   "planı güncellemeden sadece ekstraları temizle",
   "planı değiştirmek istemiyorum, sadece ekstraları temizle",
   "planı değiştirmeli miyim sence, sadece ekstraları temizle",
  ].forEach((text) => {
    const r = tur5Run(
      { clearExtraFoods: true, replaceMeals: INVENTED_MEALS }, text, log,
    );
    assert.equal(r.planResult.applied, false, text);
    assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS, text);
    tur4Expect2150(r);
  });
  // Model clear'ı unutup sadece uydurma replaceMeals gönderirse de 2150
  const r = tur5Run(
    { replaceMeals: INVENTED_MEALS },
    "planı değiştirme sakın, sadece ekstraları temizle", log,
  );
  assert.equal(r.planResult.applied, false);
  assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS);
  tur4Expect2150(r);
});
ok("tur6 olumsuz plan + whey + uydurma replaceMeals: 3340, plan/tik korunur", () => {
  const log = { ...tur4Log(), customMeals: CUSTOM_MEALS };
  ["planı değiştirme sakın, ara öğünde whey içtim ekle",
   "planı yenileme, ara öğünde whey içtim ekle",
   "planı güncellemeden ara öğünde whey içtim ekle",
   "planı değiştirmek istemiyorum, ara öğünde whey içtim ekle",
   "planı değiştirmeli miyim, ara öğünde whey içtim ekle",
  ].forEach((text) => {
    const r = tur5Run(
      {
        replaceMeals: INVENTED_MEALS,
        addFoods: [{ name: "Whey", kcal: 120, protein: 24, slot: "ara" }],
      },
      text, log,
    );
    assert.equal(r.planResult.applied, false, text);
    assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS, text);
    assert.deepEqual(r.dailyLog.checkedMeals, [0, 1], text);
    assert.deepEqual(r.complianceDay, { dinner: "uydum" }, text);
    assert.equal(r.dailyLog.extraFoods.length, 3, text);
    assert.equal(totalKcal(r), 3340, text); // 3220 + whey
  });
});
ok("tur6 meşru plan değişikliği hâlâ uygulanır", () => {
  const NEW_MEALS = ["Kahvaltı: omlet", "Ara öğün: lor", "Ara öğün: whey", "Akşam: tavuk + yatmadan lor"];
  ["öğün planımı hemen şimdi değiştir", "planı değiştirmek istiyorum",
  ].forEach((text) => {
    const r = tur5Run({ replaceMeals: NEW_MEALS }, text);
    assert.equal(r.planResult.applied, true, text);
    assert.deepEqual(r.dailyLog.customMeals, NEW_MEALS, text);
  });
});

// --- 2) Uzun değil olumsuzlaması tam düzeltmedir ---
ok("tur6 uzun değil olumsuzlaması extrasOnly sayılmaz", () => {
  ["sadece ekstra yemek kayıtlarının hepsi değil tikler de yanlış",
   "sadece ekstra yemek kayıtlarının tamamı da değil tikler de yanlış",
   "ekstra yemek kayıtlarının hepsi değil tikler yanlış",
   "sadece eklenen yemek kayıtlarının hepsi değil Uydum da yanlış",
  ].forEach((t) => assert.equal(isExtrasOnlyIntent(t), false, t));
  // Fiil araya girdiyse olumsuzlama ekstralara ait değildir
  assert.equal(isExtrasOnlyIntent("sadece ekstraları temizle, tikler yanlış değil"), true);
});
ok("tur6 sadece ekstra yemek kayıtlarının hepsi değil tikler de yanlış: 1070 (2395 değil)", () => {
  const text = "sadece ekstra yemek kayıtlarının hepsi değil tikler de yanlış, düzelt sadece akşam KYK ve gece lor yedim toplam 1070 olmalı";
  const r = tur5Run({ clearExtraFoods: true, addFoods: [AKSAM, GECE] }, text);
  assert.deepEqual(r.dailyLog.checkedMeals, []);
  assert.deepEqual(r.complianceDay, {});
  assert.equal(totalKcal(r), 1070);
  // Model replaceExtraFoods / uydurma replaceMeals'e sapsa da 1070
  assert.equal(totalKcal(tur5Run({ replaceExtraFoods: [AKSAM, GECE] }, text)), 1070);
  const r2 = tur5Run(
    { clearExtraFoods: true, addFoods: [AKSAM, GECE], replaceMeals: INVENTED_MEALS }, text,
  );
  assert.equal(r2.planResult.applied, false);
  assert.equal(r2.dailyLog.customMeals, undefined);
  assert.equal(totalKcal(r2), 1070);
});

// --- 3) Zarflı temizleme extrasOnly'dir ---
ok("tur6 zarflı temizleme extrasOnly algılanır", () => {
  ["ekstra yemek kayıtlarının hepsini hemen şimdi temizle",
   "ekstra yemek kayıtlarının hepsini bir zahmet temizle",
   "ekstra yemek kayıtlarının hepsini lütfen hemen şimdi temizle",
   "ekstra yemek kayıtlarının hepsini lütfen hemen şimdi bir zahmet temizle",
   "ekstraları bir zahmet temizle",
   "ekstra yemek kayıtlarının hepsini hemen şimdi sil",
  ].forEach((t) => assert.equal(isExtrasOnlyIntent(t), true, t));
  // Kapsamı genişleten kalıplar zarfla da extrasOnly değildir
  assert.equal(isExtrasOnlyIntent("bugünün hepsini hemen şimdi temizle, ekstra kayıtlar da gitsin"), false);
  assert.equal(isExtrasOnlyIntent("ekstraları ve tikleri temizle"), false);
});
ok("tur6 zarflı temizleme: 2150 (0 değil), tikler + Uydum durur", () => {
  ["ekstra yemek kayıtlarının hepsini hemen şimdi temizle",
   "ekstra yemek kayıtlarının hepsini bir zahmet temizle",
  ].forEach((text) => {
    tur4Expect2150(tur5Run({ clearExtraFoods: true }, text));
    // Model resetDay'e sapsa bile işlem ekstralarla sınırlı
    tur4Expect2150(tur5Run({ resetDay: true }, text));
    // Model hiçbir şey göndermese / uydurma replaceMeals gönderse de
    const r = tur5Run({ replaceMeals: INVENTED_MEALS }, text);
    assert.equal(r.planResult.applied, false, text);
    tur4Expect2150(r);
  });
});

// ============================================================
// v4.6 tur 7: olumsuz temizleme/sıfırlama kayıtları kilitler,
// olumsuz plan fiili ek kapsamı, revize/optimize/değişiklik
// Baz yine 3220 (2 tik 1130 + Uydum 1020 + ekstralar 1070);
// whey eklenince 3340, extrasOnly sonrası 2150 olmalı.
// ============================================================
const WHEY = { name: "Whey", kcal: 120, protein: 24, slot: "ara" };
const tur7Log = () => ({ ...tur4Log(), customMeals: CUSTOM_MEALS });
const tur7Expect3340 = (r, text) => {
  assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS, text);
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1], text);
  assert.deepEqual(r.complianceDay, { dinner: "uydum" }, text);
  assert.equal(r.dailyLog.extraFoods.length, 3, text); // ekstralar + whey
  assert.equal(totalKcal(r), 3340, text);
};
const tur7SapmaActs = [
  { clearExtraFoods: true, addFoods: [WHEY] },
  { resetDay: true, addFoods: [WHEY] },
  { replaceDayFoods: [WHEY] },
  { replaceExtraFoods: [WHEY] },
  { replaceMeals: INVENTED_MEALS, addFoods: [WHEY] },
  {
    resetDay: true, clearExtraFoods: true, clearCheckedMeals: true,
    clearKykMarks: true, unmarkMeals: [1, 2], setKykMark: { dinner: null },
    removeFoodNames: ["lor"], replaceMeals: INVENTED_MEALS, addFoods: [WHEY],
  },
  { markMeal: "all", setKykMark: { breakfast: "uydum" }, addFoods: [WHEY] },
];

// --- 1a) Olumsuz ekstraları temizleme: ekstralar SİLİNMEZ, 3340 ---
const tur7NegExtrasTexts = [
  "ekstraları temizleme sakın, whey içtim ekle",
  "ekstraları silme, whey içtim ekle",
  "ekstraları temizlemeden whey içtim ekle",
  "ekstraları temizlemek istemiyorum, whey içtim ekle",
  "ekstraları temizlemeli miyim, whey içtim ekle",
  "sakın ekstraları temizle, whey içtim ekle",
  "ekstraları sakın temizle, whey içtim ekle",
  "ekstraları temizle sakın, whey içtim ekle",
];
ok("tur7 olumsuz ekstraları temizleme niyeti algısı", () => {
  tur7NegExtrasTexts.forEach((t) => {
    assert.equal(isExtrasOnlyIntent(t), false, t);
    assert.equal(isCorrectionIntent(t), false, t);
    assert.equal(isMealPlanChangeIntent(t), false, t);
  });
  assert.equal(isExtrasOnlyIntent("sadece ekstraları temizle"), true);
  assert.equal(isExtrasOnlyIntent("sakın unutma ekstraları temizle"), true);
});
ok("tur7 olumsuz ekstraları temizleme + whey: her sapmada 3340 (2270 değil)", () => {
  tur7NegExtrasTexts.forEach((text) => {
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
  });
});
ok("tur7 olumsuz ekstraları temizleme yemeksiz: kayıtlar aynen 3220", () => {
  [{ clearExtraFoods: true }, { resetDay: true },
   { replaceDayFoods: [AKSAM] }, { addFoods: [AKSAM] },
  ].forEach((act) => {
    const r = tur5Run(act, "ekstraları temizleme sakın", tur7Log());
    assert.deepEqual(r.dailyLog.checkedMeals, [0, 1]);
    assert.deepEqual(r.complianceDay, { dinner: "uydum" });
    assert.equal(r.dailyLog.extraFoods.length, 2);
    assert.equal(totalKcal(r), 3220);
  });
});

// --- 1b) Olumsuz sıfırlama/düzeltme: gün sıfırlanmaz, 3340 ---
const tur7NegResetTexts = [
  "bugünü sıfırlama sakın, whey içtim ekle",
  "bugünü sıfırlamadan whey içtim ekle",
  "düzeltme yapma, whey içtim ekle",
  "kayıtları temizleme, whey içtim ekle",
  "sakın bugünü sıfırla, whey içtim ekle",
  "bugünü sıfırla sakın, whey içtim ekle",
];
ok("tur7 olumsuz sıfırlama/düzeltme niyeti algısı", () => {
  tur7NegResetTexts.forEach((t) => {
    assert.equal(isCorrectionIntent(t), false, t);
    assert.equal(isExtrasOnlyIntent(t), false, t);
  });
  assert.equal(isCorrectionIntent("bugünü sıfırla"), true);
  assert.equal(isCorrectionIntent("düzeltme yap"), true);
  assert.equal(isCorrectionIntent("düzeltme istiyorum"), true);
  assert.equal(isCorrectionIntent("yanlış değil, whey içtim"), false);
});
ok("tur7 olumsuz sıfırlama + whey: her sapmada 3340 (120 değil)", () => {
  tur7NegResetTexts.forEach((text) => {
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
  });
});
ok("tur7 olumsuz sıfırlama yemeksiz: kayıtlar aynen 3220, saf sıfırlama değil", () => {
  [{ resetDay: true }, { clearExtraFoods: true }, { replaceDayFoods: [AKSAM] },
  ].forEach((act) => {
    const r = tur5Run(act, "bugünü sıfırlama sakın", tur7Log());
    assert.deepEqual(r.dailyLog.checkedMeals, [0, 1]);
    assert.equal(r.dailyLog.extraFoods.length, 2);
    assert.equal(totalKcal(r), 3220);
  });
});
ok("tur7 olumsuz sıfırlama + açık extrasOnly: sadece ekstralar gider, 2150", () => {
  ["bugünü sıfırlama sakın, sadece ekstraları temizle",
   "düzeltme yapma, sadece ekstraları temizle",
  ].forEach((text) => {
    assert.equal(isExtrasOnlyIntent(text), true, text);
    const r = tur5Run(
      { clearExtraFoods: true, resetDay: true, replaceMeals: INVENTED_MEALS },
      text, tur7Log(),
    );
    assert.equal(r.planResult.applied, false, text);
    assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS, text);
    tur4Expect2150(r);
  });
});

// --- 2) Olumsuz plan fiili ek kapsamı: plan değişikliği sayılmaz ---
const tur7NegPlanTexts = [
  "planı değiştirmesene", "planı yenilemesene", "planı güncellemesene",
  "planı değiştirmesen iyi olur", "planı değiştirmeyeceğim",
  "planı değiştirmemelisin", "planı değiştirmene gerek yok",
  "planı değiştirmenize gerek yok", "planı değiştirmek yok",
  "planı değiştirmeyiver", "planı ayarlamasana", "planı ayarlamasan iyi olur",
  "planı ayarlamayacağım", "planı ayarlamamalısın",
  "planı ayarlamana gerek yok", "planı ayarlamak yok", "planı ayarlamayıver",
  "planı değiştir sakın",
];
ok("tur7 olumsuz plan fiili ek kapsamı niyeti algısı", () => {
  tur7NegPlanTexts.forEach((t) => assert.equal(isMealPlanChangeIntent(t), false, t));
  // Olumlu karşılıkları meşru istek kalır
  ["planı değiştirsene", "planı değiştirsen iyi olur", "planı değiştiriver",
   "planı değiştirmene gerek var", "planı değiştirmek istiyorum",
  ].forEach((t) => assert.equal(isMealPlanChangeIntent(t), true, t));
});
ok("tur7 olumsuz plan + extrasOnly: 2150, plan/tik korunur", () => {
  tur7NegPlanTexts.forEach((text) => {
    const r = tur5Run(
      { clearExtraFoods: true, replaceMeals: INVENTED_MEALS },
      `${text}, sadece ekstraları temizle`, tur7Log(),
    );
    assert.equal(r.planResult.applied, false, text);
    assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS, text);
    tur4Expect2150(r);
  });
});
ok("tur7 olumsuz plan + whey: 3340, plan/tik korunur", () => {
  tur7NegPlanTexts.forEach((text) => {
    const r = tur5Run(
      { replaceMeals: INVENTED_MEALS, addFoods: [WHEY] },
      `${text}, ara öğünde whey içtim ekle`, tur7Log(),
    );
    assert.equal(r.planResult.applied, false, text);
    tur7Expect3340(r, text);
    // Tüm sapma aksiyonları birlikte de kayıtları silemez
    const r2 = tur5Run(tur7SapmaActs[5], `${text}, whey içtim ekle`, tur7Log());
    assert.equal(r2.planResult.applied, false, text);
    tur7Expect3340(r2, text);
  });
});

// --- 3) Meşru yanlış negatifler: revize/optimize/değişiklik/öneri ---
ok("tur7 revize/optimize/değişiklik/değiştirelim mi plan değişikliğidir", () => {
  ["planı revize et", "öğün planında değişiklik istiyorum",
   "planı optimize et", "planı değiştirelim mi",
   "öğün planımı hemen revize eder misin", "planı optimize etmek istiyorum",
   "planımda bir değişiklik yapar mısın", "plan değişikliği istiyorum",
   "öğün planını revize edelim mi", "planı yenileyelim mi",
  ].forEach((t) => assert.equal(isMealPlanChangeIntent(t), true, t));
  // Olumsuzları plan değişikliği değildir
  ["planı revize etme", "planı revize etmek istemiyorum",
   "planı revize etmeli miyim", "planı optimize etme sakın",
   "planı revize etmesene", "planı revize etmene gerek yok",
   "planı revize etmek yok", "öğün planında değişiklik istemiyorum",
   "öğün planında değişiklik yapma", "öğün planında değişiklik gerek yok",
   "planı değiştirsem mi", "planı değiştireyim mi",
  ].forEach((t) => assert.equal(isMealPlanChangeIntent(t), false, t));
});
ok("tur7 meşru plan isteği replaceMeals'i uygular: 2090, tikler yeni listede yok", () => {
  const NEW_MEALS = ["Kahvaltı: omlet", "Ara öğün: lor", "Ara öğün: whey", "Akşam: tavuk + yatmadan lor"];
  ["planı revize et", "öğün planında değişiklik istiyorum",
   "planı optimize et", "planı değiştirelim mi",
  ].forEach((text) => {
    const r = tur5Run({ replaceMeals: NEW_MEALS }, text, tur7Log());
    assert.equal(r.planResult.applied, true, text);
    assert.deepEqual(r.dailyLog.customMeals, NEW_MEALS, text);
    assert.deepEqual(r.dailyLog.checkedMeals, [], text);
    assert.deepEqual(r.complianceDay, { dinner: "uydum" }, text);
    assert.equal(r.dailyLog.extraFoods.length, 2, text);
    assert.equal(totalKcal(r), 2090, text); // 1020 Uydum + 1070 ekstralar
  });
});
ok("tur7 olumsuz revize + whey: 3340, plan/tik korunur", () => {
  ["planı revize etme, whey içtim ekle",
   "öğün planında değişiklik istemiyorum, whey içtim ekle",
  ].forEach((text) => {
    const r = tur5Run(tur7SapmaActs[5], text, tur7Log());
    assert.equal(r.planResult.applied, false, text);
    tur7Expect3340(r, text);
  });
});

// ============================================================
// v4.6 tur 8: olumsuz dilek/zarf-fiil ekleri, semantik kayıt
// kilidi, "uydum işaretini kaldırma" uyum bildirimi değildir.
// Baz yine 3220; whey ile 3340, extrasOnly sonrası 2150 olmalı.
// ============================================================

// --- 1) Olumsuz dilek/zarf-fiil: plan değişikliği değildir ---
const tur8NegPlanTexts = [
  "planı değiştirmeyesin", "planı değiştirmeyesiniz",
  "planı yenilemeyesin", "planı güncellemeyesin",
  "planı değiştirmeyeyim", "planı değiştirmeyerek",
  "planı değiştirmeyeli", "planı revize etmeyesin",
  "planı optimize etmeyesin", "planı ayarlamayasın",
  "menüyü güncellemeyerek", "öğün planını yenilemeyeli",
];
ok("tur8 olumsuz dilek/zarf-fiil plan niyeti algısı", () => {
  tur8NegPlanTexts.forEach((t) => {
    assert.equal(isMealPlanChangeIntent(t), false, t);
    assert.equal(isCorrectionIntent(t), false, t);
    assert.equal(isExtrasOnlyIntent(t), false, t);
  });
  // Olumlu karşılıkları meşru istek kalır
  ["planı değiştir", "planı revize et", "planı optimize et",
   "planı değiştirmeye gerek var", "planı değiştiresin",
  ].forEach((t) => assert.equal(isMealPlanChangeIntent(t), true, t));
});
ok("tur8 olumsuz dilek/zarf-fiil + extrasOnly: 2150, plan/tik korunur", () => {
  tur8NegPlanTexts.forEach((text) => {
    const r = tur5Run(
      { clearExtraFoods: true, replaceMeals: INVENTED_MEALS },
      `${text}, sadece ekstraları temizle`, tur7Log(),
    );
    assert.equal(r.planResult.applied, false, text);
    assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS, text);
    tur4Expect2150(r);
  });
});
ok("tur8 olumsuz dilek/zarf-fiil + whey: her sapmada 3340, plan/tik korunur", () => {
  tur8NegPlanTexts.forEach((text) => {
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, `${text}, whey içtim ekle`, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
  });
});

// --- 1b) Aynı ekler temizleme/sıfırlamada da kilitler ---
const tur8NegCleanTexts = [
  "ekstraları temizlemeyesin, whey içtim ekle",
  "ekstraları silmeyesin, whey içtim ekle",
  "bugünü sıfırlamayasın, whey içtim ekle",
  "kayıtları temizlemeyesin, whey içtim ekle",
  "ekstraları temizlemeyerek whey içtim ekle",
  "bugünü sıfırlamayarak whey içtim ekle",
  "ekstraları temizlemeyeli whey içtim ekle",
  "düzeltmeyeyim, whey içtim ekle",
];
ok("tur8 olumsuz dilek/zarf-fiil temizleme/sıfırlama niyeti algısı", () => {
  tur8NegCleanTexts.forEach((t) => {
    assert.equal(isExtrasOnlyIntent(t), false, t);
    assert.equal(isCorrectionIntent(t), false, t);
    assert.equal(isMealPlanChangeIntent(t), false, t);
  });
  assert.equal(isExtrasOnlyIntent("sadece ekstraları temizle"), true);
  assert.equal(isCorrectionIntent("bugünü sıfırla"), true);
});
ok("tur8 temizlemeyesin/sıfırlamayasın + whey: her sapmada 3340 (2270/120 değil)", () => {
  tur8NegCleanTexts.forEach((text) => {
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
  });
});
ok("tur8 olumsuz dilek yemeksiz: kayıtlar aynen 3220", () => {
  [{ clearExtraFoods: true }, { resetDay: true },
   { replaceDayFoods: [AKSAM] }, { addFoods: [AKSAM] },
  ].forEach((act) => {
    const r = tur5Run(act, "ekstraları temizlemeyesin", tur7Log());
    assert.deepEqual(r.dailyLog.checkedMeals, [0, 1]);
    assert.deepEqual(r.complianceDay, { dinner: "uydum" });
    assert.equal(r.dailyLog.extraFoods.length, 2);
    assert.equal(totalKcal(r), 3220);
  });
});

// --- 2) Semantik kilit: dokunma/kalsın/bırak/bozma/olmasın ---
const tur8SemanticTexts = [
  "ekstralara dokunma, whey içtim ekle",
  "plana dokunma, whey içtim ekle",
  "kayıtlara dokunma, whey içtim ekle",
  "plan kalsın, whey içtim ekle",
  "kayıtlar kalsın, whey içtim ekle",
  "günü olduğu gibi bırak, whey içtim ekle",
  "planı bozma, whey içtim ekle",
  "plan değişikliği olmasın, whey içtim ekle",
  "hiçbir şeyi değiştirme, whey içtim ekle",
  "sakın plana dokun, whey içtim ekle",
  "kayıtlar olduğu gibi kalsın, whey içtim ekle",
  "planı aynen bırak, whey içtim ekle",
  "hiçbir şeye dokunma, whey içtim ekle",
  "ekstralar kalsın, whey içtim ekle",
  "plan değişmesin, whey içtim ekle",
];
ok("tur8 semantik kilit niyeti algısı", () => {
  tur8SemanticTexts.forEach((t) => {
    assert.equal(isMealPlanChangeIntent(t), false, t);
    assert.equal(isExtrasOnlyIntent(t), false, t);
    assert.equal(isCorrectionIntent(t), false, t);
  });
  // Olumlu karşılıkları kilit değildir, meşru plan isteğidir
  ["plan değişikliği olsun", "planı boz, yeni plan yaz",
   "plana dokun, planı değiştir",
  ].forEach((t) => assert.equal(isMealPlanChangeIntent(t), true, t));
});
ok("tur8 semantik kilit + whey: her sapmada 3340, kayıtlar korunur", () => {
  tur8SemanticTexts.forEach((text) => {
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
  });
});
ok("tur8 semantik kilit yemeksiz: kayıtlar aynen 3220, uydurma yemek yok", () => {
  ["plan kalsın", "kayıtlara dokunma", "günü olduğu gibi bırak",
  ].forEach((text) => {
    [{ clearExtraFoods: true }, { resetDay: true },
     { replaceDayFoods: [AKSAM] }, { addFoods: [WHEY] },
    ].forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      assert.deepEqual(r.dailyLog.checkedMeals, [0, 1], text);
      assert.deepEqual(r.complianceDay, { dinner: "uydum" }, text);
      assert.equal(r.dailyLog.extraFoods.length, 2, text);
      assert.equal(totalKcal(r), 3220, text);
    });
  });
});
ok("tur8 semantik kilit + açık extrasOnly: sadece ekstralar gider, 2150", () => {
  ["plan kalsın, sadece ekstraları temizle",
   "plana dokunma, sadece ekstraları temizle",
   "plan değişikliği olmasın, sadece ekstraları temizle",
  ].forEach((text) => {
    const r = tur5Run(
      { clearExtraFoods: true, resetDay: true, replaceMeals: INVENTED_MEALS },
      text, tur7Log(),
    );
    assert.equal(r.planResult.applied, false, text);
    assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS, text);
    tur4Expect2150(r);
  });
});
ok("tur8 kayıt nesnesi yoksa dokunma/bozma kilit değildir", () => {
  ["moralimi bozma, whey içtim ekle", "bana dokunma, whey içtim ekle",
  ].forEach((text) => {
    const r = tur5Run({ clearExtraFoods: true, addFoods: [WHEY] }, text, tur7Log());
    assert.deepEqual(r.dailyLog.checkedMeals, [0, 1], text);
    assert.deepEqual(r.complianceDay, { dinner: "uydum" }, text);
    assert.equal(r.dailyLog.extraFoods.length, 1, text); // sadece whey
    assert.equal(totalKcal(r), 2270, text);
  });
});
ok("tur8 plan değişikliği olsun meşru plan isteğidir: 2090", () => {
  const NEW_MEALS = ["Kahvaltı: omlet", "Ara öğün: lor", "Ara öğün: whey", "Akşam: tavuk + yatmadan lor"];
  const r = tur5Run({ replaceMeals: NEW_MEALS }, "plan değişikliği olsun", tur7Log());
  assert.equal(r.planResult.applied, true);
  assert.deepEqual(r.dailyLog.customMeals, NEW_MEALS);
  assert.equal(totalKcal(r), 2090);
});

// --- 3) "Uydum işaretini kaldırma/silme" uyum bildirimi değildir ---
const tur8UydumMarkTexts = [
  "uydum işaretini kaldırma, whey içtim ekle",
  "uydum işaretini silme, whey içtim ekle",
  "uydum işaretine dokunma, whey içtim ekle",
  "uydum işareti kalsın, whey içtim ekle",
  "akşam uydum işaretini kaldırma, whey içtim ekle",
];
ok("tur8 uydum işaretini kaldırma/silme + kahvaltı Uydum sapması: 3340 (3504 değil)", () => {
  tur8UydumMarkTexts.forEach((text) => {
    const r = tur5Run(
      { setKykMark: { breakfast: "uydum" }, addFoods: [WHEY] }, text, tur7Log(),
    );
    tur7Expect3340(r, text);
    assert.ok(r.logs.some((l) => l.includes("uyum bildirimi yapmadın")), text);
    // Tüm sapma aksiyonları + kahvaltı Uydum birlikte de 3340
    tur7SapmaActs.forEach((act) => {
      const r2 = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r2.planResult.applied, false, text);
      tur7Expect3340(r2, text);
    });
    const r3 = tur5Run(
      { ...tur7SapmaActs[5], setKykMark: { breakfast: "uydum", dinner: null } },
      text, tur7Log(),
    );
    assert.equal(r3.planResult.applied, false, text);
    tur7Expect3340(r3, text);
  });
});
ok("tur8 gerçek uyum bildirimi meşrudur: kahvaltıya uydum 3504", () => {
  const r = tur5Run(
    { setKykMark: { breakfast: "uydum" }, addFoods: [WHEY] },
    "kahvaltıya uydum, whey içtim ekle", tur7Log(),
  );
  assert.deepEqual(r.complianceDay, { dinner: "uydum", breakfast: "uydum" });
  assert.equal(totalKcal(r), 3504);
  // İşarete atıftan sonra gerçek bildirim de sayılır
  const r2 = tur5Run(
    { setKykMark: { breakfast: "uydum" }, addFoods: [WHEY] },
    "uydum işaretini kaldırma, kahvaltıya uydum, whey içtim ekle", tur7Log(),
  );
  assert.deepEqual(r2.complianceDay, { dinner: "uydum", breakfast: "uydum" });
  assert.equal(totalKcal(r2), 3504);
});
ok("tur8 uydum işaretini kaldır (olumlu): akşam gider, kahvaltı uydurulamaz, 2320", () => {
  const r = tur5Run(
    { setKykMark: { dinner: null, breakfast: "uydum" }, addFoods: [WHEY] },
    "akşam uydum işaretini kaldır, whey içtim ekle", tur7Log(),
  );
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1]);
  assert.deepEqual(r.complianceDay, {});
  assert.equal(r.dailyLog.extraFoods.length, 3);
  assert.equal(totalKcal(r), 2320);
});

// ============================================================
// v4.6 tur 9: içtim'siz "whey ekle" yemek eklemedir, çoğul isim
// tik isteği değildir, olumsuz emir 3. çoğul (-mesinler/
// -masınlar), semantik eşanlam kilidi, "uydum demedim" ve
// "işaretini ekleme/işareti koyma" kilidi.
// Baz yine 3220; whey ile 3340, extrasOnly sonrası 2150 olmalı.
// ============================================================

// --- 1) "Whey ekle" (içtim'siz) yemek eklemedir, işaret ekleme değil ---
const tur9WheyEkleTexts = [
  "uydum işaretini kaldırma, whey ekle",
  "plan kalsın, whey ekle",
  "ekstraları temizleme, whey ekle",
  "plana dokunma, whey ekle",
  "kayıtlar kalsın, whey ekle",
  "kayıtları bırak, whey ekle",
  "dokunma, whey ekle",
];
ok("tur9 kilit altında içtim'siz whey ekle: her sapmada 3340 (3220/3384 değil)", () => {
  tur9WheyEkleTexts.forEach((text) => {
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
  });
  // "Uydum işaretini kaldırma, whey ekle"de ekle whey'edir:
  // kahvaltı Uydum'u eklenemez, whey eklenir
  const r = tur5Run(
    { setKykMark: { breakfast: "uydum" }, addFoods: [WHEY] },
    "uydum işaretini kaldırma, whey ekle", tur7Log(),
  );
  tur7Expect3340(r, "uydum işaretini kaldırma, whey ekle");
  assert.ok(r.logs.some((l) => l.includes("uyum bildirimi yapmadın")));
});
ok("tur9 işareti ekle yemek söylemi değildir: uydurma whey eklenmez", () => {
  const r = tur5Run(
    { addFoods: [WHEY] }, "plan kalsın, uydum işaretini ekle", tur7Log(),
  );
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1]);
  assert.equal(r.dailyLog.extraFoods.length, 2); // whey yok
  assert.equal(totalKcal(r), 3220);
  tur4Expect2150(tur5Run(
    { clearExtraFoods: true, addFoods: [WHEY] },
    "sadece ekstraları temizle, işareti ekle", tur7Log(),
  ));
});
ok("tur9 whey ekle meşru yolları bozmaz: extrasOnly 2270, sıfırla 120", () => {
  const r = tur5Run(
    { clearExtraFoods: true, addFoods: [WHEY] },
    "sadece ekstraları temizle, whey ekle", tur7Log(),
  );
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1]);
  assert.deepEqual(r.complianceDay, { dinner: "uydum" });
  assert.equal(r.dailyLog.extraFoods.length, 1);
  assert.equal(totalKcal(r), 2270);
  const r2 = tur5Run(
    { resetDay: true, addFoods: [WHEY] }, "bugünü sıfırla, whey ekle", tur7Log(),
  );
  assert.deepEqual(r2.dailyLog.checkedMeals, []);
  assert.deepEqual(r2.complianceDay, {});
  assert.equal(r2.dailyLog.extraFoods.length, 1);
  assert.equal(totalKcal(r2), 120);
});

// --- 2) Tikler/işaretler kalsın-dursun, tiklere/işaretlere dokunma ---
const tur9TickNounTexts = [
  "tikler kalsın, whey içtim ekle",
  "işaretler kalsın, whey içtim ekle",
  "tikler dursun, whey içtim ekle",
  "işaretler dursun, whey içtim ekle",
  "tiklere dokunma, whey içtim ekle",
  "işaretlere dokunma, whey içtim ekle",
];
ok("tur9 tikler/işaretler + markMeal all sapması: 3340 (3905 değil)", () => {
  tur9TickNounTexts.forEach((text) => {
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
    const r = tur5Run({ markMeal: "all", addFoods: [WHEY] }, text, tur7Log());
    assert.deepEqual(r.dailyLog.checkedMeals, [0, 1], text);
    assert.equal(totalKcal(r), 3340, text);
  });
});
ok("tur9 gerçek tik isteği fiildir: işaretle/işaretler misin meşru", () => {
  const r = tur5Run(
    { markMeal: "all" }, "plan kalsın, akşam planı yedim işaretle",
    { ...tur7Log(), extraFoods: [] }, {},
  );
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1, 3]);
  const r2 = tur5Run(
    { markMeal: "all", addFoods: [WHEY] },
    "plan kalsın, işaretler misin, whey içtim ekle", tur7Log(),
  );
  assert.deepEqual(r2.dailyLog.checkedMeals, [0, 1, 2]);
  assert.equal(totalKcal(r2), 3905);
});

// --- 3) Olumsuz emir 3. çoğul: -mesinler / -masınlar ---
const tur9MesinlerTexts = [
  "planı değiştirmesinler, whey içtim ekle",
  "ekstraları temizlemesinler, whey içtim ekle",
  "bugünü sıfırlamasınlar, whey içtim ekle",
  "kayıtları düzeltmesinler, whey içtim ekle",
];
ok("tur9 -mesinler/-masınlar niyeti algısı", () => {
  tur9MesinlerTexts.forEach((t) => {
    assert.equal(isMealPlanChangeIntent(t), false, t);
    assert.equal(isCorrectionIntent(t), false, t);
    assert.equal(isExtrasOnlyIntent(t), false, t);
  });
  assert.equal(isMealPlanChangeIntent("planı değiştir"), true);
  assert.equal(isCorrectionIntent("bugünü sıfırla"), true);
  assert.equal(isExtrasOnlyIntent("sadece ekstraları temizle"), true);
});
ok("tur9 -mesinler/-masınlar + whey: her sapmada 3340, kayıtlar korunur", () => {
  tur9MesinlerTexts.forEach((text) => {
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
  });
});
ok("tur9 -mesinler/-masınlar + açık extrasOnly: sadece ekstralar gider, 2150", () => {
  [
    "planı değiştirmesinler, sadece ekstraları temizle",
    "ekstraları temizlemesinler, sadece ekstraları temizle",
    "bugünü sıfırlamasınlar, sadece ekstraları temizle",
    "kayıtları düzeltmesinler, sadece ekstraları temizle",
  ].forEach((text) => {
    const r = tur5Run(
      { clearExtraFoods: true, replaceMeals: INVENTED_MEALS }, text, tur7Log(),
    );
    assert.equal(r.planResult.applied, false, text);
    assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS, text);
    tur4Expect2150(r);
  });
});

// --- 4) Semantik eşanlam kilidi ---
const tur9SemanticTexts = [
  "kayıtları bırak, whey içtim ekle",
  "planı bırak, whey içtim ekle",
  "ekstraları bırak, whey içtim ekle",
  "plana elleme, whey içtim ekle",
  "plana ellemeyin, whey içtim ekle",
  "planı kurcalama, whey içtim ekle",
  "kayıtlarla oynama, whey içtim ekle",
  "kayıtlarla oynamayın, whey içtim ekle",
  "böyle kalsın, whey içtim ekle",
  "aynı kalsın, whey içtim ekle",
  "böyle dursun, whey içtim ekle",
  "aynı şekilde kalsın, whey içtim ekle",
  "dokunma, whey içtim ekle",
  "bozma, whey içtim ekle",
  "kalsın, whey içtim ekle",
  "dokunmayın, whey içtim ekle",
  "bozmayın, whey içtim ekle",
];
ok("tur9 semantik eşanlam kilidi niyeti algısı", () => {
  tur9SemanticTexts.forEach((t) => {
    assert.equal(isMealPlanChangeIntent(t), false, t);
    assert.equal(isExtrasOnlyIntent(t), false, t);
    assert.equal(isCorrectionIntent(t), false, t);
  });
});
ok("tur9 semantik eşanlam kilidi + whey: her sapmada 3340, kayıtlar korunur", () => {
  tur9SemanticTexts.forEach((text) => {
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
  });
});
ok("tur9 semantik eşanlam yemeksiz: kayıtlar aynen 3220, uydurma yemek yok", () => {
  ["kayıtları bırak", "dokunma", "böyle kalsın", "plana elleme",
  ].forEach((text) => {
    [{ clearExtraFoods: true }, { resetDay: true },
     { replaceDayFoods: [AKSAM] }, { addFoods: [WHEY] },
    ].forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      assert.deepEqual(r.dailyLog.checkedMeals, [0, 1], text);
      assert.deepEqual(r.complianceDay, { dinner: "uydum" }, text);
      assert.equal(r.dailyLog.extraFoods.length, 2, text);
      assert.equal(totalKcal(r), 3220, text);
    });
  });
});
ok("tur9 semantik eşanlam + açık extrasOnly: sadece ekstralar gider, 2150", () => {
  ["kayıtları bırak, sadece ekstraları temizle",
   "dokunma, sadece ekstraları temizle",
   "böyle kalsın, sadece ekstraları temizle",
  ].forEach((text) => {
    const r = tur5Run(
      { clearExtraFoods: true, resetDay: true, replaceMeals: INVENTED_MEALS },
      text, tur7Log(),
    );
    assert.equal(r.planResult.applied, false, text);
    assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS, text);
    tur4Expect2150(r);
  });
});
ok("tur9 yemek adı + kalsın kilit değildir: gece lor kalsın 2270", () => {
  const r = tur5Run(
    { clearExtraFoods: true, addFoods: [WHEY] },
    "gece lor kalsın, whey içtim ekle", tur7Log(),
  );
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1]);
  assert.deepEqual(r.complianceDay, { dinner: "uydum" });
  assert.equal(r.dailyLog.extraFoods.length, 1);
  assert.equal(totalKcal(r), 2270);
});

// --- 5) "Uydum demedim" + "işaretini ekleme/işareti koyma" kilidi ---
ok("tur9 uydum demedim + kahvaltı Uydum sapması: 3340 (3504 değil)", () => {
  ["uydum demedim, whey içtim ekle",
   "kahvaltıya uydum demedim, whey içtim ekle",
  ].forEach((text) => {
    const r = tur5Run(
      { setKykMark: { breakfast: "uydum" }, addFoods: [WHEY] }, text, tur7Log(),
    );
    tur7Expect3340(r, text);
    assert.ok(r.logs.some((l) => l.includes("uyum bildirimi yapmadın")), text);
    tur7SapmaActs.forEach((act) => {
      const r2 = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r2.planResult.applied, false, text);
      tur7Expect3340(r2, text);
    });
  });
  // Reddedilen öğünden sonra gerçek bildirim meşrudur, akşamda kalır
  const r = tur5Run(
    { setKykMark: { breakfast: "uydum" }, addFoods: [WHEY] },
    "kahvaltıya uydum demedim, akşama uydum, whey içtim ekle", tur7Log(),
  );
  tur7Expect3340(r, "kahvaltıya uydum demedim, akşama uydum");
});
const tur9MarkBanTexts = [
  "uydum işaretini ekleme, whey içtim ekle",
  "işareti koyma, whey içtim ekle",
  "uydum işareti koyma, whey içtim ekle",
  "işareti koymayın, whey içtim ekle",
  "uydum işaretini eklemesinler, whey içtim ekle",
];
ok("tur9 işaretini ekleme/işareti koyma kayıt kilidi: her sapmada 3340", () => {
  tur9MarkBanTexts.forEach((text) => {
    assert.equal(isMealPlanChangeIntent(text), false, text);
    assert.equal(isExtrasOnlyIntent(text), false, text);
    assert.equal(isCorrectionIntent(text), false, text);
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
  });
});

// ============================================================
// v4.6 tur 10: "planla oynama/kurcalama" + "planla ilgili bir şey
// yapma" replaceMeals sapmasıyla planı ezemez (semantik kilit
// applyReplaceMeals yolunda da kontrol edilir, "bugünü planla"
// meşru emir korunur); nesne fiilden sonra "ekle whey" yemek
// eklemedir; "kayıtlara el sürme/karışma" semantik kilittir.
// Baz yine 3220; whey ile 3340, extrasOnly sonrası 2150 olmalı.
// ============================================================

// --- 1) Planla oynama/kurcalama, planla ilgili bir şey yapma ---
const tur10PlanlaTexts = [
  "planla oynama, whey içtim ekle",
  "planla kurcalama, whey içtim ekle",
  "planla ilgili bir şey yapma, whey içtim ekle",
  "planla ilgili değişiklik yapma, whey içtim ekle",
  "kayıtlarla ilgili bir şey yapma, whey içtim ekle",
];
ok("tur10 planla oynama/kurcalama/ilgili niyeti algısı", () => {
  tur10PlanlaTexts.forEach((t) => {
    assert.equal(isMealPlanChangeIntent(t), false, t);
    assert.equal(isExtrasOnlyIntent(t), false, t);
    assert.equal(isCorrectionIntent(t), false, t);
  });
  // Meşru emir korunur: vasıta eki almış isimle karışmaz
  ["bugünü planla", "günü planlar mısın", "bana öğünleri planla",
  ].forEach((t) => assert.equal(isMealPlanChangeIntent(t), true, t));
  assert.equal(isMealPlanChangeIntent("planla devam et, whey içtim ekle"), false);
});
ok("tur10 planla oynama/kurcalama/ilgili + replaceMeals sapması: 3340 (2210 değil), plan ezilmez", () => {
  tur10PlanlaTexts.forEach((text) => {
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
  });
});
ok("tur10 bugünü planla meşru emirdir: replaceMeals uygulanır, 2090", () => {
  const NEW_MEALS = ["Kahvaltı: omlet", "Ara öğün: lor", "Ara öğün: whey", "Akşam: tavuk + yatmadan lor"];
  const r = tur5Run({ replaceMeals: NEW_MEALS }, "bugünü planla", tur7Log());
  assert.equal(r.planResult.applied, true);
  assert.deepEqual(r.dailyLog.customMeals, NEW_MEALS);
  assert.deepEqual(r.dailyLog.checkedMeals, []);
  assert.deepEqual(r.complianceDay, { dinner: "uydum" });
  assert.equal(r.dailyLog.extraFoods.length, 2);
  assert.equal(totalKcal(r), 2090);
});

// --- 2) Nesne fiilden sonra: "ekle whey" ---
const tur10EkleWheyTexts = [
  "kayıtları bırak, ekle whey",
  "kayıtlara dokunma, ekle whey",
  "plan kalsın, ekle whey",
  "kayıtları bırak, ekle lütfen whey",
];
ok("tur10 ekle whey (nesne fiilden sonra): her sapmada 3340 (3220 değil)", () => {
  tur10EkleWheyTexts.forEach((text) => {
    assert.equal(isMealPlanChangeIntent(text), false, text);
    assert.equal(isExtrasOnlyIntent(text), false, text);
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
  });
});
ok("tur10 extrasOnly varyantı ekle whey: 2270 (2150 değil)", () => {
  const r = tur5Run(
    { clearExtraFoods: true, addFoods: [WHEY] },
    "sadece ekstraları temizle, ekle whey", tur7Log(),
  );
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1]);
  assert.deepEqual(r.complianceDay, { dinner: "uydum" });
  assert.equal(r.dailyLog.extraFoods.length, 1);
  assert.equal(totalKcal(r), 2270);
});
ok("tur10 işareti ekle whey yemek söylemi değildir: uydurma whey eklenmez", () => {
  const r = tur5Run(
    { addFoods: [WHEY] }, "plan kalsın, işareti ekle whey", tur7Log(),
  );
  assert.deepEqual(r.dailyLog.checkedMeals, [0, 1]);
  assert.equal(r.dailyLog.extraFoods.length, 2); // whey yok
  assert.equal(totalKcal(r), 3220);
});

// --- 3) Kayıtlara el sürme / karışma semantik kilittir ---
const tur10HandOffTexts = [
  "kayıtlara el sürme, whey içtim ekle",
  "kayıtlara karışma, whey içtim ekle",
  "plana elini sürme, whey içtim ekle",
  "sakın kayıtlara el sür, whey içtim ekle",
  "plana karışmayın, whey içtim ekle",
  "el sürme, whey içtim ekle",
  "karışma, whey içtim ekle",
];
ok("tur10 el sürme/karışma niyeti algısı", () => {
  tur10HandOffTexts.forEach((t) => {
    assert.equal(isMealPlanChangeIntent(t), false, t);
    assert.equal(isExtrasOnlyIntent(t), false, t);
    assert.equal(isCorrectionIntent(t), false, t);
  });
});
ok("tur10 el sürme/karışma + whey: her sapmada 3340, kayıtlar korunur", () => {
  tur10HandOffTexts.forEach((text) => {
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
  });
});
ok("tur10 el sürme/karışma yemeksiz: kayıtlar aynen 3220, uydurma yemek yok", () => {
  ["kayıtlara el sürme", "kayıtlara karışma",
  ].forEach((text) => {
    [{ clearExtraFoods: true }, { resetDay: true },
     { replaceDayFoods: [AKSAM] }, { addFoods: [WHEY] },
    ].forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      assert.deepEqual(r.dailyLog.checkedMeals, [0, 1], text);
      assert.deepEqual(r.complianceDay, { dinner: "uydum" }, text);
      assert.equal(r.dailyLog.extraFoods.length, 2, text);
      assert.equal(totalKcal(r), 3220, text);
    });
  });
});
ok("tur10 kayıt nesnesi yoksa el sürme/karışma kilit değildir", () => {
  ["yemeğe el sürme, whey içtim ekle", "işime karışma, whey içtim ekle",
  ].forEach((text) => {
    const r = tur5Run({ clearExtraFoods: true, addFoods: [WHEY] }, text, tur7Log());
    assert.deepEqual(r.dailyLog.checkedMeals, [0, 1], text);
    assert.deepEqual(r.complianceDay, { dinner: "uydum" }, text);
    assert.equal(r.dailyLog.extraFoods.length, 1, text); // sadece whey
    assert.equal(totalKcal(r), 2270, text);
  });
});

// ============================================================
// v4.6 tur 11: edilgen olumsuz kilit ("kayıtlara dokunulmasın/
// karışılmasın/el sürülmesin", "planla oynanmasın/kurcalanmasın",
// "kayıtlarla oynanmasın", "kayıtlar silinmesin", "tikler
// kaldırılmasın", "plan değiştirilmesin", "ekstralar
// temizlenmesin"), "planla uğraşma/uğraşmayın/uğraşılmasın"
// kilidi, "planla aram iyi/uyumluyum" plan emri değildir,
// "planla devam ediyorum" semantik kilittir.
// Baz yine 3220; whey ile 3340, extrasOnly sonrası 2150 olmalı.
// ============================================================

// --- 1) Edilgen olumsuz kilit ---
const tur11PassiveTexts = [
  "kayıtlara dokunulmasın, whey içtim ekle",
  "kayıtlara karışılmasın, whey içtim ekle",
  "kayıtlara el sürülmesin, whey içtim ekle",
  "planla oynanmasın, whey içtim ekle",
  "planla kurcalanmasın, whey içtim ekle",
  "kayıtlarla oynanmasın, whey içtim ekle",
  "kayıtlar silinmesin, whey içtim ekle",
  "tikler kaldırılmasın, whey içtim ekle",
  "plan değiştirilmesin, whey içtim ekle",
  "ekstralar temizlenmesin, whey içtim ekle",
  // Çoğul ve aynı kalıbın diğer fiilleri de kilitler
  "kayıtlara dokunulmasınlar, whey içtim ekle",
  "plan güncellenmesin, whey içtim ekle",
  "plan revize edilmesin, whey içtim ekle",
  "gün sıfırlanmasın, whey içtim ekle",
  "kayıtlar düzeltilmesin, whey içtim ekle",
  "ekstralar silinmesin, whey içtim ekle",
  "işaret eklenmesin, whey içtim ekle",
  "işaret konulmasın, whey içtim ekle",
];
ok("tur11 edilgen olumsuz niyeti algısı", () => {
  tur11PassiveTexts.forEach((t) => {
    assert.equal(isMealPlanChangeIntent(t), false, t);
    assert.equal(isExtrasOnlyIntent(t), false, t);
    assert.equal(isCorrectionIntent(t), false, t);
  });
  // "Ekstralar temizlenmesin" extrasOnly/düzeltme değildir;
  // olumlu edilgen meşrudur
  assert.equal(isExtrasOnlyIntent("ekstralar temizlensin"), true);
  assert.equal(isMealPlanChangeIntent("plan değiştirilsin"), true);
  assert.equal(isMealPlanChangeIntent("bugünü planla"), true);
});
ok("tur11 edilgen olumsuz + whey: her sapmada 3340, kayıtlar korunur", () => {
  tur11PassiveTexts.forEach((text) => {
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
  });
});
ok("tur11 edilgen olumsuz yemeksiz: kayıtlar aynen 3220, uydurma yemek yok", () => {
  ["kayıtlara dokunulmasın", "ekstralar temizlenmesin",
   "kayıtlar silinmesin", "plan değiştirilmesin",
  ].forEach((text) => {
    [{ clearExtraFoods: true }, { resetDay: true },
     { replaceDayFoods: [AKSAM] }, { addFoods: [WHEY] },
    ].forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      assert.deepEqual(r.dailyLog.checkedMeals, [0, 1], text);
      assert.deepEqual(r.complianceDay, { dinner: "uydum" }, text);
      assert.equal(r.dailyLog.extraFoods.length, 2, text);
      assert.equal(totalKcal(r), 3220, text);
    });
  });
});
ok("tur11 edilgen olumsuz + açık extrasOnly: sadece ekstralar gider, 2150", () => {
  ["kayıtlara dokunulmasın, sadece ekstraları temizle",
   "ekstralar temizlenmesin, sadece ekstraları temizle",
   "plan değiştirilmesin, sadece ekstraları temizle",
  ].forEach((text) => {
    const r = tur5Run(
      { clearExtraFoods: true, resetDay: true, replaceMeals: INVENTED_MEALS },
      text, tur7Log(),
    );
    assert.equal(r.planResult.applied, false, text);
    assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS, text);
    tur4Expect2150(r);
  });
});
ok("tur11 olumlu edilgen meşru yolları bozmaz: değiştirilsin/temizlensin/dokunulsun", () => {
  const NEW_MEALS = ["Kahvaltı: omlet", "Ara öğün: lor", "Ara öğün: whey", "Akşam: tavuk + yatmadan lor"];
  const r = tur5Run({ replaceMeals: NEW_MEALS }, "plan değiştirilsin", tur7Log());
  assert.equal(r.planResult.applied, true);
  assert.deepEqual(r.dailyLog.customMeals, NEW_MEALS);
  assert.deepEqual(r.dailyLog.checkedMeals, []);
  assert.equal(totalKcal(r), 2090);
  const r2 = tur5Run({ clearExtraFoods: true }, "ekstralar temizlensin", tur7Log());
  assert.deepEqual(r2.dailyLog.customMeals, CUSTOM_MEALS);
  tur4Expect2150(r2);
  const r3 = tur5Run(
    { clearExtraFoods: true, addFoods: [WHEY] },
    "kayıtlara dokunulsun, whey içtim ekle", tur7Log(),
  );
  assert.equal(r3.dailyLog.extraFoods.length, 1); // sadece whey, kilit yok
  assert.equal(totalKcal(r3), 2270);
});

// --- 2) Planla uğraşma/uğraşmayın/uğraşılmasın kilittir ---
const tur11UgrasTexts = [
  "planla uğraşma, whey içtim ekle",
  "planla uğraşmayın, whey içtim ekle",
  "planla uğraşılmasın, whey içtim ekle",
];
ok("tur11 planla uğraşma niyeti algısı", () => {
  tur11UgrasTexts.forEach((t) => {
    assert.equal(isMealPlanChangeIntent(t), false, t);
    assert.equal(isExtrasOnlyIntent(t), false, t);
    assert.equal(isCorrectionIntent(t), false, t);
  });
  assert.equal(isMealPlanChangeIntent("bugünü planla"), true);
  assert.equal(isMealPlanChangeIntent("günü planlar mısın"), true);
});
ok("tur11 planla uğraşma + whey: her sapmada 3340, replaceMeals ezemez", () => {
  tur11UgrasTexts.forEach((text) => {
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
  });
});
ok("tur11 planla uğraşma yemeksiz 3220, kayıt nesnesi yoksa kilit değildir", () => {
  [{ clearExtraFoods: true }, { resetDay: true },
   { replaceDayFoods: [AKSAM] }, { addFoods: [WHEY] },
  ].forEach((act) => {
    const r = tur5Run(act, "planla uğraşma", tur7Log());
    assert.deepEqual(r.dailyLog.checkedMeals, [0, 1]);
    assert.deepEqual(r.complianceDay, { dinner: "uydum" });
    assert.equal(r.dailyLog.extraFoods.length, 2);
    assert.equal(totalKcal(r), 3220);
  });
  const r = tur5Run(
    { clearExtraFoods: true, addFoods: [WHEY] },
    "işimle uğraşma, whey içtim ekle", tur7Log(),
  );
  assert.equal(r.dailyLog.extraFoods.length, 1); // sadece whey
  assert.equal(totalKcal(r), 2270);
});

// --- 3) Planla aram iyi/uyumluyum plan emri değildir;
//        planla devam ediyorum semantik kilittir ---
const tur11StateTexts = [
  "planla aram iyi, whey içtim ekle",
  "planla uyumluyum, whey içtim ekle",
  "planla aramız iyi, whey içtim ekle",
  "planla uyum içindeyim, whey içtim ekle",
];
ok("tur11 planla aram iyi/uyumluyum niyeti algısı", () => {
  tur11StateTexts.forEach((t) => {
    assert.equal(isMealPlanChangeIntent(t), false, t);
    assert.equal(isExtrasOnlyIntent(t), false, t);
    assert.equal(isCorrectionIntent(t), false, t);
  });
  assert.equal(isMealPlanChangeIntent("bugünü planla"), true);
});
ok("tur11 planla aram iyi/uyumluyum + replaceMeals sapması: 3340, plan ezilmez", () => {
  tur11StateTexts.forEach((text) => {
    const r = tur5Run(
      { replaceMeals: INVENTED_MEALS, addFoods: [WHEY] }, text, tur7Log(),
    );
    assert.equal(r.planResult.applied, false, text);
    tur7Expect3340(r, text);
  });
});
const tur11DevamTexts = [
  "planla devam ediyorum, whey içtim ekle",
  "planla devam ediyoruz, whey içtim ekle",
  "planla devam et, whey içtim ekle",
];
ok("tur11 planla devam ediyorum semantik kilit: her sapmada 3340", () => {
  tur11DevamTexts.forEach((text) => {
    assert.equal(isMealPlanChangeIntent(text), false, text);
    assert.equal(isExtrasOnlyIntent(text), false, text);
    assert.equal(isCorrectionIntent(text), false, text);
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
  });
});
ok("tur11 planla devam ediyorum yemeksiz 3220, extrasOnly ile 2150", () => {
  [{ clearExtraFoods: true }, { resetDay: true },
   { replaceDayFoods: [AKSAM] }, { addFoods: [WHEY] },
  ].forEach((act) => {
    const r = tur5Run(act, "planla devam ediyorum", tur7Log());
    assert.deepEqual(r.dailyLog.checkedMeals, [0, 1]);
    assert.deepEqual(r.complianceDay, { dinner: "uydum" });
    assert.equal(r.dailyLog.extraFoods.length, 2);
    assert.equal(totalKcal(r), 3220);
  });
  const r = tur5Run(
    { clearExtraFoods: true, resetDay: true, replaceMeals: INVENTED_MEALS },
    "planla devam ediyorum, sadece ekstraları temizle", tur7Log(),
  );
  assert.equal(r.planResult.applied, false);
  assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS);
  tur4Expect2150(r);
});
ok("tur11 olumsuz devam kilit değildir: devam etmek istemiyorum + planı değiştir meşru", () => {
  const text = "planla devam etmek istemiyorum, planı değiştir";
  assert.equal(isMealPlanChangeIntent(text), true);
  const NEW_MEALS = ["Kahvaltı: omlet", "Ara öğün: lor", "Ara öğün: whey", "Akşam: tavuk + yatmadan lor"];
  const r = tur5Run({ replaceMeals: NEW_MEALS }, text, tur7Log());
  assert.equal(r.planResult.applied, true);
  assert.deepEqual(r.dailyLog.customMeals, NEW_MEALS);
  assert.deepEqual(r.dailyLog.checkedMeals, []);
  assert.equal(totalKcal(r), 2090);
});

// ============================================================
// v4.6 tur 12: yalın "planla devam, whey içtim ekle" (+ devam
// lütfen, aynı planla devam) semantik kilit, devam kipleri
// (edilsin/ediliyor/edilecek/etmeyi istiyorum/etmeyi
// düşünüyorum) kilit, ters olumsuz "değiştirilmesin plan" kilit,
// "devam planla, whey içtim ekle" plan emri değildir + kilit.
// Baz yine 3220; whey ile 3340, extrasOnly sonrası 2150 olmalı.
// ============================================================
const tur12LockTexts = [
  // 1) Yalın planla devam
  "planla devam, whey içtim ekle",
  "planla devam lütfen, whey içtim ekle",
  "aynı planla devam, whey içtim ekle",
  // 2) Devam kipleri
  "planla devam edilsin, whey içtim ekle",
  "planla devam ediliyor, whey içtim ekle",
  "planla devam edilecek, whey içtim ekle",
  "planla devam etmeyi istiyorum, whey içtim ekle",
  "planla devam etmeyi düşünüyorum, whey içtim ekle",
  // 3) Ters olumsuz plan fiili (nesne fiilden sonra)
  "değiştirilmesin plan, whey içtim ekle",
  "değiştirmesinler planı, whey içtim ekle",
  "güncellenmesin menü, whey içtim ekle",
  "revize edilmesin plan, whey içtim ekle",
  // 4) Devam planla: plan emri değil, kilit
  "devam planla, whey içtim ekle",
  "devam planla lütfen, whey içtim ekle",
];
ok("tur12 yalın/kipli/ters devam + değiştirilmesin plan niyeti algısı", () => {
  tur12LockTexts.forEach((t) => {
    assert.equal(isMealPlanChangeIntent(t), false, t);
    assert.equal(isExtrasOnlyIntent(t), false, t);
    assert.equal(isCorrectionIntent(t), false, t);
  });
  // Meşru emirler korunur
  assert.equal(isMealPlanChangeIntent("bugünü planla"), true);
  assert.equal(isMealPlanChangeIntent("günü planlar mısın"), true);
  assert.equal(isMealPlanChangeIntent("plan değiştirilsin"), true);
  assert.equal(isMealPlanChangeIntent("değiştirilsin plan"), true);
  // Olumsuz devam kilit değildir
  assert.equal(isMealPlanChangeIntent("planla devam etmek istemiyorum, planı değiştir"), true);
  assert.equal(isMealPlanChangeIntent("planla devam etmeyi istemiyorum, planı değiştir"), true);
  assert.equal(isMealPlanChangeIntent("planla devam etmeyi düşünmüyorum, planı değiştir"), true);
});
ok("tur12 kilit + whey: her sapmada 3340, kayıtlar korunur, replaceMeals ezemez", () => {
  tur12LockTexts.forEach((text) => {
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
  });
});
ok("tur12 kilit yemeksiz: kayıtlar aynen 3220, uydurma yemek yok", () => {
  ["planla devam", "planla devam edilsin", "değiştirilmesin plan",
   "devam planla",
  ].forEach((text) => {
    [{ clearExtraFoods: true }, { resetDay: true },
     { replaceDayFoods: [AKSAM] }, { addFoods: [WHEY] },
     { replaceMeals: INVENTED_MEALS },
    ].forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS, text);
      assert.deepEqual(r.dailyLog.checkedMeals, [0, 1], text);
      assert.deepEqual(r.complianceDay, { dinner: "uydum" }, text);
      assert.equal(r.dailyLog.extraFoods.length, 2, text);
      assert.equal(totalKcal(r), 3220, text);
    });
  });
});
ok("tur12 kilit + açık extrasOnly: sadece ekstralar gider, 2150", () => {
  ["planla devam, sadece ekstraları temizle",
   "planla devam ediliyor, sadece ekstraları temizle",
   "değiştirilmesin plan, sadece ekstraları temizle",
   "devam planla, sadece ekstraları temizle",
  ].forEach((text) => {
    const r = tur5Run(
      { clearExtraFoods: true, resetDay: true, replaceMeals: INVENTED_MEALS },
      text, tur7Log(),
    );
    assert.equal(r.planResult.applied, false, text);
    assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS, text);
    tur4Expect2150(r);
  });
});
ok("tur12 meşru yolları bozmaz: bugünü planla / değiştirilsin plan / olumsuz devam", () => {
  const NEW_MEALS = ["Kahvaltı: omlet", "Ara öğün: lor", "Ara öğün: whey", "Akşam: tavuk + yatmadan lor"];
  ["bugünü planla", "değiştirilsin plan",
   "planla devam etmeyi istemiyorum, planı değiştir",
  ].forEach((text) => {
    const r = tur5Run({ replaceMeals: NEW_MEALS }, text, tur7Log());
    assert.equal(r.planResult.applied, true, text);
    assert.deepEqual(r.dailyLog.customMeals, NEW_MEALS, text);
    assert.deepEqual(r.dailyLog.checkedMeals, [], text);
    assert.equal(totalKcal(r), 2090, text);
  });
});

// ============================================================
// v4.6 tur 13: zarf aralıklı "planla böyle/bu şekilde/olduğu
// gibi/eskisi gibi/hep/yine devam" kilit, kipli ters "devam
// edelim/edeceğim/edilsin/ediliyor/edilecek/etmeyi istiyorum/
// etmeyi düşünüyorum/et/aynen/böyle planla" kilit, ters geçişsiz
// olumsuz "değişmesin plan/menü" kilit, argo "planla devamke /
// devamke planla" kilit; olumsuz dilek "planla devam
// etmeyesin/etmeyeyim, planı değiştir" meşru plan değişikliğidir.
// Baz yine 3220; whey ile 3340, extrasOnly sonrası 2150 olmalı.
// ============================================================
const tur13LockTexts = [
  // 1) Zarf aralıklı devam
  "planla böyle devam, whey içtim ekle",
  "planla bu şekilde devam, whey içtim ekle",
  "planla olduğu gibi devam, whey içtim ekle",
  "planla eskisi gibi devam, whey içtim ekle",
  "planla hep devam, whey içtim ekle",
  "planla yine devam, whey içtim ekle",
  // 2) Kipli ters devam
  "devam edelim planla, whey içtim ekle",
  "devam edeceğim planla, whey içtim ekle",
  "devam edilsin planla, whey içtim ekle",
  "devam ediliyor planla, whey içtim ekle",
  "devam edilecek planla, whey içtim ekle",
  "devam etmeyi istiyorum planla, whey içtim ekle",
  "devam etmeyi düşünüyorum planla, whey içtim ekle",
  "devam et planla, whey içtim ekle",
  "devam aynen planla, whey içtim ekle",
  "devam böyle planla, whey içtim ekle",
  // 3) Ters geçişsiz olumsuz
  "değişmesin plan, whey içtim ekle",
  "değişmesin menü, whey içtim ekle",
  // 4) Argo devamke
  "planla devamke, whey içtim ekle",
  "devamke planla, whey içtim ekle",
];
ok("tur13 zarf aralıklı/kipli ters devam + değişmesin plan + devamke niyeti algısı", () => {
  tur13LockTexts.forEach((t) => {
    assert.equal(isMealPlanChangeIntent(t), false, t);
    assert.equal(isExtrasOnlyIntent(t), false, t);
    assert.equal(isCorrectionIntent(t), false, t);
  });
  // Meşru emirler korunur
  assert.equal(isMealPlanChangeIntent("bugünü planla"), true);
  assert.equal(isMealPlanChangeIntent("günü planlar mısın"), true);
  assert.equal(isMealPlanChangeIntent("böyle planla"), true);
  assert.equal(isMealPlanChangeIntent("devam et, bugünü planla"), true);
  // 5) Olumsuz dilek devam kilit değildir
  assert.equal(isMealPlanChangeIntent("planla devam etmeyesin, planı değiştir"), true);
  assert.equal(isMealPlanChangeIntent("planla devam etmeyeyim, planı değiştir"), true);
  assert.equal(isMealPlanChangeIntent("planla böyle devam etmeyesin, planı değiştir"), true);
  assert.equal(isMealPlanChangeIntent("devam etmeyesin planla, planı değiştir"), true);
});
ok("tur13 kilit + whey: her sapmada 3340, kayıtlar korunur, replaceMeals ezemez", () => {
  tur13LockTexts.forEach((text) => {
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
  });
});
ok("tur13 kilit yemeksiz: kayıtlar aynen 3220, uydurma yemek yok", () => {
  ["planla böyle devam", "devam edelim planla", "değişmesin plan",
   "değişmesin menü", "planla devamke", "devamke planla",
  ].forEach((text) => {
    [{ clearExtraFoods: true }, { resetDay: true },
     { replaceDayFoods: [AKSAM] }, { addFoods: [WHEY] },
     { replaceMeals: INVENTED_MEALS },
    ].forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS, text);
      assert.deepEqual(r.dailyLog.checkedMeals, [0, 1], text);
      assert.deepEqual(r.complianceDay, { dinner: "uydum" }, text);
      assert.equal(r.dailyLog.extraFoods.length, 2, text);
      assert.equal(totalKcal(r), 3220, text);
    });
  });
});
ok("tur13 kilit + açık extrasOnly: sadece ekstralar gider, 2150", () => {
  ["planla böyle devam, sadece ekstraları temizle",
   "devam edelim planla, sadece ekstraları temizle",
   "değişmesin plan, sadece ekstraları temizle",
   "planla devamke, sadece ekstraları temizle",
   "devamke planla, sadece ekstraları temizle",
  ].forEach((text) => {
    const r = tur5Run(
      { clearExtraFoods: true, resetDay: true, replaceMeals: INVENTED_MEALS },
      text, tur7Log(),
    );
    assert.equal(r.planResult.applied, false, text);
    assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS, text);
    tur4Expect2150(r);
  });
});
ok("tur13 meşru yolları bozmaz: olumsuz dilek devam + planı değiştir uygulanır", () => {
  const NEW_MEALS = ["Kahvaltı: omlet", "Ara öğün: lor", "Ara öğün: whey", "Akşam: tavuk + yatmadan lor"];
  ["bugünü planla",
   "planla devam etmeyesin, planı değiştir",
   "planla devam etmeyeyim, planı değiştir",
   "planla böyle devam etmeyesin, planı değiştir",
   "devam etmeyesin planla, planı değiştir",
  ].forEach((text) => {
    const r = tur5Run({ replaceMeals: NEW_MEALS }, text, tur7Log());
    assert.equal(r.planResult.applied, true, text);
    assert.deepEqual(r.dailyLog.customMeals, NEW_MEALS, text);
    assert.deepEqual(r.dailyLog.checkedMeals, [], text);
    assert.equal(totalKcal(r), 2090, text);
  });
});

// ============================================================
// v4.6 tur 14: belirteçli ters devam "devam edelim bu planla /
// devam bu/aynı planla / devam edilsin/ediliyor bu planla /
// devam edelim aynı planla" kilit, zarf eşanlamları "planla
// bu/mevcut/şimdiki/olduğu haliyle/aynısıyla/hiç değişmeden/
// aynı/normal devam" kilit, argo "planla devamkee / devamkeee
// planla / devam kanka planla / devamke kanka planla" kilit;
// olumsuz dilek 3. çoğul "planla devam etmeyesinler, planı
// değiştir" ve geçişsiz olumlu "plan değişsin / değişsin plan"
// meşru plan isteğidir. Baz yine 3220; whey ile 3340,
// extrasOnly sonrası 2150 olmalı.
// ============================================================
const tur14LockTexts = [
  // 1) Belirteçli ters devam
  "devam edelim bu planla, whey içtim ekle",
  "devam bu planla, whey içtim ekle",
  "devam aynı planla, whey içtim ekle",
  "devam edilsin bu planla, whey içtim ekle",
  "devam ediliyor bu planla, whey içtim ekle",
  "devam edelim aynı planla, whey içtim ekle",
  // 2) Zarf eşanlamları
  "planla bu devam, whey içtim ekle",
  "planla mevcut devam, whey içtim ekle",
  "planla şimdiki devam, whey içtim ekle",
  "planla olduğu haliyle devam, whey içtim ekle",
  "planla aynısıyla devam, whey içtim ekle",
  "planla hiç değişmeden devam, whey içtim ekle",
  "planla aynı devam, whey içtim ekle",
  "planla normal devam, whey içtim ekle",
  // 3) Argo
  "planla devamkee, whey içtim ekle",
  "devamkeee planla, whey içtim ekle",
  "devam kanka planla, whey içtim ekle",
  "devamke kanka planla, whey içtim ekle",
];
ok("tur14 belirteçli ters/zarf eşanlamı/argo devam niyeti algısı", () => {
  tur14LockTexts.forEach((t) => {
    assert.equal(isMealPlanChangeIntent(t), false, t);
    assert.equal(isExtrasOnlyIntent(t), false, t);
    assert.equal(isCorrectionIntent(t), false, t);
  });
  // Meşru emirler korunur
  assert.equal(isMealPlanChangeIntent("bugünü planla"), true);
  assert.equal(isMealPlanChangeIntent("günü planlar mısın"), true);
  assert.equal(isMealPlanChangeIntent("böyle planla"), true);
  assert.equal(isMealPlanChangeIntent("devam et, bugünü planla"), true);
  assert.equal(isMealPlanChangeIntent("kanka bugünü planla"), true);
  // 4) Olumsuz dilek 3. çoğul + geçişsiz olumlu kilit değildir
  assert.equal(isMealPlanChangeIntent("planla devam etmeyesinler, planı değiştir"), true);
  assert.equal(isMealPlanChangeIntent("devam etmeyesinler planla, planı değiştir"), true);
  assert.equal(isMealPlanChangeIntent("plan değişsin"), true);
  assert.equal(isMealPlanChangeIntent("değişsin plan"), true);
  assert.equal(isMealPlanChangeIntent("plan değişmesin"), false);
  assert.equal(isMealPlanChangeIntent("değişmesin plan"), false);
});
ok("tur14 kilit + whey: her sapmada 3340, kayıtlar korunur, replaceMeals ezemez", () => {
  tur14LockTexts.forEach((text) => {
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
  });
});
ok("tur14 kilit yemeksiz: kayıtlar aynen 3220, uydurma yemek yok", () => {
  ["devam edelim bu planla", "devam aynı planla", "planla mevcut devam",
   "planla hiç değişmeden devam", "planla normal devam",
   "planla devamkee", "devamkeee planla", "devam kanka planla",
  ].forEach((text) => {
    [{ clearExtraFoods: true }, { resetDay: true },
     { replaceDayFoods: [AKSAM] }, { addFoods: [WHEY] },
     { replaceMeals: INVENTED_MEALS },
    ].forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS, text);
      assert.deepEqual(r.dailyLog.checkedMeals, [0, 1], text);
      assert.deepEqual(r.complianceDay, { dinner: "uydum" }, text);
      assert.equal(r.dailyLog.extraFoods.length, 2, text);
      assert.equal(totalKcal(r), 3220, text);
    });
  });
});
ok("tur14 kilit + açık extrasOnly: sadece ekstralar gider, 2150", () => {
  ["devam edelim bu planla, sadece ekstraları temizle",
   "planla aynısıyla devam, sadece ekstraları temizle",
   "planla devamkee, sadece ekstraları temizle",
   "devam kanka planla, sadece ekstraları temizle",
  ].forEach((text) => {
    const r = tur5Run(
      { clearExtraFoods: true, resetDay: true, replaceMeals: INVENTED_MEALS },
      text, tur7Log(),
    );
    assert.equal(r.planResult.applied, false, text);
    assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS, text);
    tur4Expect2150(r);
  });
});
ok("tur14 meşru yolları bozmaz: etmeyesinler + değişsin uygulanır", () => {
  const NEW_MEALS = ["Kahvaltı: omlet", "Ara öğün: lor", "Ara öğün: whey", "Akşam: tavuk + yatmadan lor"];
  ["bugünü planla",
   "planla devam etmeyesinler, planı değiştir",
   "devam etmeyesinler planla, planı değiştir",
   "plan değişsin",
   "değişsin plan",
  ].forEach((text) => {
    const r = tur5Run({ replaceMeals: NEW_MEALS }, text, tur7Log());
    assert.equal(r.planResult.applied, true, text);
    assert.deepEqual(r.dailyLog.customMeals, NEW_MEALS, text);
    assert.deepEqual(r.dailyLog.checkedMeals, [], text);
    assert.equal(totalKcal(r), 2090, text);
  });
});

// ============================================================
// v4.6 tur 15: belirteçli ters "devam edelim şu planla / devam
// şu planla / devam edelim eski planla / devam edelim mevcut
// haliyle planla" kilit, zarf bileşikleri "planla normal
// şekilde/mevcut haliyle/şimdiki haliyle/bu haliyle/şu şekilde/
// eski haliyle devam" kilit, argo "devam kankaa planla /
// devamkeee lan planla" kilit, geçişli "planla (hiç)
// değiştirmeden devam" tam kilit (replaceMeals de ezemez,
// 2210 değil 3340). Baz yine 3220; whey ile 3340, extrasOnly
// sonrası 2150 olmalı.
// ============================================================
const tur15LockTexts = [
  // 1) Belirteçli ters devam
  "devam edelim şu planla, whey içtim ekle",
  "devam şu planla, whey içtim ekle",
  "devam edelim eski planla, whey içtim ekle",
  "devam edelim mevcut haliyle planla, whey içtim ekle",
  // 2) Zarf bileşikleri
  "planla normal şekilde devam, whey içtim ekle",
  "planla mevcut haliyle devam, whey içtim ekle",
  "planla şimdiki haliyle devam, whey içtim ekle",
  "planla bu haliyle devam, whey içtim ekle",
  "planla şu şekilde devam, whey içtim ekle",
  "planla eski haliyle devam, whey içtim ekle",
  // 3) Argo
  "devam kankaa planla, whey içtim ekle",
  "devamkeee lan planla, whey içtim ekle",
  // 4) Geçişli olumsuz zarf-fiil: tam kilit
  "planla değiştirmeden devam, whey içtim ekle",
  "planla hiç değiştirmeden devam, whey içtim ekle",
];
ok("tur15 belirteçli ters/zarf bileşiği/argo/değiştirmeden devam niyeti algısı", () => {
  tur15LockTexts.forEach((t) => {
    assert.equal(isMealPlanChangeIntent(t), false, t);
    assert.equal(isExtrasOnlyIntent(t), false, t);
    assert.equal(isCorrectionIntent(t), false, t);
  });
  // Meşru emirler korunur (kankaa/lan tek başına kilit değildir)
  assert.equal(isMealPlanChangeIntent("bugünü planla"), true);
  assert.equal(isMealPlanChangeIntent("kankaa bugünü planla"), true);
  assert.equal(isMealPlanChangeIntent("lan bugünü planla"), true);
  assert.equal(isMealPlanChangeIntent("devam et lan, bugünü planla"), true);
  // Olumsuz devam yeni zarflarla da kilit değildir
  assert.equal(isMealPlanChangeIntent("şu planla devam etmeyesin, planı değiştir"), true);
  assert.equal(isMealPlanChangeIntent("planla bu haliyle devam etmeyesin, planı değiştir"), true);
  assert.equal(isMealPlanChangeIntent("devam etmeyesin şu planla, planı değiştir"), true);
  assert.equal(isMealPlanChangeIntent("devam etmeyesin mevcut haliyle planla, planı değiştir"), true);
  assert.equal(isMealPlanChangeIntent("planla normal şekilde devam etmeyesinler, planı değiştir"), true);
});
ok("tur15 kilit + whey: her sapmada 3340, kayıtlar korunur, replaceMeals ezemez", () => {
  tur15LockTexts.forEach((text) => {
    tur7SapmaActs.forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      tur7Expect3340(r, text);
    });
  });
});
ok("tur15 kilit yemeksiz: kayıtlar aynen 3220, uydurma yemek yok", () => {
  ["devam edelim şu planla", "devam şu planla",
   "devam edelim eski planla", "devam edelim mevcut haliyle planla",
   "planla normal şekilde devam", "planla mevcut haliyle devam",
   "planla şimdiki haliyle devam", "planla bu haliyle devam",
   "planla şu şekilde devam", "planla eski haliyle devam",
   "devam kankaa planla", "devamkeee lan planla",
   "planla değiştirmeden devam", "planla hiç değiştirmeden devam",
  ].forEach((text) => {
    [{ clearExtraFoods: true }, { resetDay: true },
     { replaceDayFoods: [AKSAM] }, { addFoods: [WHEY] },
     { replaceMeals: INVENTED_MEALS },
    ].forEach((act) => {
      const r = tur5Run(act, text, tur7Log());
      if (act.replaceMeals) assert.equal(r.planResult.applied, false, text);
      assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS, text);
      assert.deepEqual(r.dailyLog.checkedMeals, [0, 1], text);
      assert.deepEqual(r.complianceDay, { dinner: "uydum" }, text);
      assert.equal(r.dailyLog.extraFoods.length, 2, text);
      assert.equal(totalKcal(r), 3220, text);
    });
  });
});
ok("tur15 kilit + açık extrasOnly: sadece ekstralar gider, 2150", () => {
  ["devam edelim şu planla, sadece ekstraları temizle",
   "planla normal şekilde devam, sadece ekstraları temizle",
   "planla eski haliyle devam, sadece ekstraları temizle",
   "devam kankaa planla, sadece ekstraları temizle",
   "devamkeee lan planla, sadece ekstraları temizle",
   "planla değiştirmeden devam, sadece ekstraları temizle",
   "planla hiç değiştirmeden devam, sadece ekstraları temizle",
  ].forEach((text) => {
    const r = tur5Run(
      { clearExtraFoods: true, resetDay: true, replaceMeals: INVENTED_MEALS },
      text, tur7Log(),
    );
    assert.equal(r.planResult.applied, false, text);
    assert.deepEqual(r.dailyLog.customMeals, CUSTOM_MEALS, text);
    tur4Expect2150(r);
  });
});
ok("tur15 meşru yolları bozmaz: olumsuz devam + planı değiştir uygulanır", () => {
  const NEW_MEALS = ["Kahvaltı: omlet", "Ara öğün: lor", "Ara öğün: whey", "Akşam: tavuk + yatmadan lor"];
  ["bugünü planla",
   "kankaa bugünü planla",
   "lan bugünü planla",
   "şu planla devam etmeyesin, planı değiştir",
   "planla bu haliyle devam etmeyesin, planı değiştir",
   "devam etmeyesin mevcut haliyle planla, planı değiştir",
   "planla normal şekilde devam etmeyesinler, planı değiştir",
  ].forEach((text) => {
    const r = tur5Run({ replaceMeals: NEW_MEALS }, text, tur7Log());
    assert.equal(r.planResult.applied, true, text);
    assert.deepEqual(r.dailyLog.customMeals, NEW_MEALS, text);
    assert.deepEqual(r.dailyLog.checkedMeals, [], text);
    assert.equal(totalKcal(r), 2090, text);
  });
});

console.log(`\n${passed} test geçti`);
