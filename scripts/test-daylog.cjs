/// v4.6 gün kaydı / PT aksiyon testleri: node scripts/test-daylog.cjs
/// Şişme senaryosu (tik + Uydum + ekstra + PT ekleme) ve düzeltme akışı.
require("sucrase/register");
const assert = require("node:assert");
const {
  applyDayFoodActions, dayEntries, resetDayFoodState,
  explicitSlotFromText, isCorrectionIntent, isDuplicateFood, planIndexForSlot,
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

console.log(`\n${passed} test geçti`);
