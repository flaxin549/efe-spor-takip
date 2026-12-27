import { useMemo, useRef, useState } from "react";
import {
  Flame, ChevronLeft, ChevronRight, ChevronDown, Upload, Camera, Loader2, Trash2,
  CheckCircle2, XCircle,
} from "lucide-react";
import { MEAL_PLAN } from "../data/nutritionData";
import { KYK_FIXED_RULES } from "../data/kykMenu";
import { calcMacros, localDateKey } from "../utils/storage";
import { calorieAdvice } from "../utils/machine";
import { askPTAI } from "../utils/gemini";
import {
  menuForDate, mergeMenus, dayVerdicts, splitPlanMeals, planOtherProtein, bimGapPlan,
  parseMenuText, parseMenuJson, complianceStats, compensationPlan, shiftDate,
} from "../utils/kyk";

const BADGE = {
  YE: "bg-lime text-oled border-lime",
  YARIM: "bg-amber-400/15 text-amber-300 border-amber-400/50",
  YEME: "bg-rose-400/15 text-rose-300 border-rose-400/50",
  EK: "bg-sky-400/15 text-sky-300 border-sky-400/50",
};

/// Tek satır: rozet + isim + kcal/P. Gerekçe dokununca açılır.
function Row({ badge, name, kcal, protein, reason, dim }) {
  const [open, setOpen] = useState(false);
  return (
    <button onClick={() => reason && setOpen(!open)}
      className="w-full flex items-center gap-2.5 px-3 py-2 text-left border-b border-line/50 last:border-0 press">
      <span className={`shrink-0 w-[52px] text-center text-[10px] font-extrabold px-1 py-1 rounded-md border ${BADGE[badge]}`}>{badge}</span>
      <span className="flex-1 min-w-0">
        <span className={`block text-[13px] font-bold leading-snug truncate ${dim ? "text-slate-400 line-through decoration-rose-400/60" : ""}`}>{name}</span>
        {open && reason && <span className="block text-[11px] text-slate-400 leading-snug mt-0.5">{reason}</span>}
      </span>
      <span className="shrink-0 text-[11px] font-bold text-slate-400 tabular-nums">~{kcal} kcal • {protein}g P</span>
    </button>
  );
}

/// Bir öğün bloğu: KYK emirleri + plan ekleri TEK listede.
/// YEME kalemleri tek satırda toplanır, dokununca açılır.
function MealBlock({ title, verdicts, extras, mark, onMark, canMark, noMenuText }) {
  const [showYeme, setShowYeme] = useState(false);
  const eat = (verdicts || []).filter((v) => v.verdict !== "YEME");
  const yeme = (verdicts || []).filter((v) => v.verdict === "YEME");
  const kcal = eat.reduce((s, v) => s + v.plannedKcal, 0) + extras.reduce((s, x) => s + x.kcal, 0);
  const protein = Math.round((eat.reduce((s, v) => s + v.plannedProtein, 0)
    + extras.reduce((s, x) => s + x.protein, 0)) * 10) / 10;
  return (
    <div>
      <div className="flex items-center justify-between px-3 py-2 bg-lime/10 border-y border-lime/25">
        <span className="text-[13px] font-extrabold text-lime">{title}</span>
        <span className="text-[11px] font-bold text-slate-300 tabular-nums">~{kcal} kcal • ~{protein}g P</span>
      </div>
      {!verdicts && (
        <p className="text-[12px] text-amber-200 bg-amber-400/10 px-3 py-2.5 leading-snug">{noMenuText}</p>
      )}
      {eat.map((v, i) => (
        <Row key={i} badge={v.verdict} name={v.name} kcal={v.plannedKcal} protein={v.plannedProtein}
          reason={`${v.reason} (tam porsiyon ~${v.kcal} kcal / ${v.protein}g P${v.estimated ? ", tahmini" : ""})`} />
      ))}
      {extras.map((x, i) => (
        <Row key={`ek${i}`} badge="EK" name={x.name} kcal={x.kcal} protein={x.protein}
          reason="Planın eki — KYK tabağıyla birlikte ye, ayrı öğün değil." />
      ))}
      {yeme.length > 0 && (
        <>
          <button onClick={() => setShowYeme(!showYeme)}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-left press">
            <span className={`shrink-0 w-[52px] text-center text-[10px] font-extrabold px-1 py-1 rounded-md border ${BADGE.YEME}`}>YEME</span>
            <span className="flex-1 min-w-0 text-[12px] font-semibold text-slate-400 truncate">
              {yeme.map((v) => v.name).join(", ")}
            </span>
            <ChevronDown size={15} className={`shrink-0 text-slate-500 transition-transform ${showYeme ? "rotate-180" : ""}`} />
          </button>
          {showYeme && yeme.map((v, i) => (
            <Row key={`y${i}`} badge="YEME" name={v.name} kcal={v.kcal} protein={v.protein} reason={v.reason} dim />
          ))}
        </>
      )}
      {canMark && verdicts && (
        <div className="grid grid-cols-2 gap-2 px-3 py-2.5">
          <button onClick={() => onMark(mark === "uydum" ? null : "uydum")}
            className={`min-h-[44px] rounded-xl text-[13px] font-extrabold flex items-center justify-center gap-1.5 border press ${mark === "uydum" ? "bg-lime text-oled border-lime" : "bg-card2 border-line text-slate-200"}`}>
            <CheckCircle2 size={16} /> Uydum
          </button>
          <button onClick={() => onMark(mark === "uymadim" ? null : "uymadim")}
            className={`min-h-[44px] rounded-xl text-[13px] font-extrabold flex items-center justify-center gap-1.5 border press ${mark === "uymadim" ? "bg-rose-400 text-oled border-rose-400" : "bg-card2 border-line text-slate-200"}`}>
            <XCircle size={16} /> Uymadım
          </button>
        </div>
      )}
      {canMark && verdicts && (
        <p className="px-3 pb-2.5 -mt-1 text-[11px] font-semibold text-slate-400 tabular-nums">
          {mark === "uydum"
            ? `✓ Sayaçta: +~${kcal} kcal / +~${protein}g P (ekler dahil, tahmini). İşareti kaldırırsan düşer.`
            : `"Uydum" işaretlersen ~${kcal} kcal / ~${protein}g P ana ekran sayacına işlenir.`}
        </p>
      )}
    </div>
  );
}

function Fold({ title, right, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="card overflow-hidden">
      <button onClick={() => setOpen(!open)} className="w-full flex items-center justify-between gap-2 px-4 py-3.5 press">
        <span className="text-[14px] font-extrabold text-left">{title}</span>
        <span className="flex items-center gap-2 shrink-0">
          {right}
          <ChevronDown size={17} className={`text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
        </span>
      </button>
      {open && <div className="px-4 pb-4 animate-fade-up">{children}</div>}
    </section>
  );
}

export default function KykTab({ profile, market, bodyweights, dateKey, kykMenus, setKykMenus, compliance, setCompliance, dailyLog, setDailyLog }) {
  const todayKey = localDateKey();
  const [viewDate, setViewDate] = useState(dateKey || todayKey);
  const [seenDateKey, setSeenDateKey] = useState(dateKey);
  if (dateKey !== seenDateKey) {
    setSeenDateKey(dateKey);
    if (dateKey) setViewDate(dateKey);
  }

  const [showImport, setShowImport] = useState(false);
  const [impTab, setImpTab] = useState("breakfast"); // breakfast | dinner
  const [pasteText, setPasteText] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const [impMonth, setImpMonth] = useState(() => new Date().getMonth() + 1);
  const [impYear, setImpYear] = useState(() => new Date().getFullYear());
  const [preview, setPreview] = useState(null);
  const [impError, setImpError] = useState("");
  const [photo, setPhoto] = useState(null); // {dataUrl, base64, mime}
  const [photoLoading, setPhotoLoading] = useState(false);
  const [savedNote, setSavedNote] = useState("");
  const fileRef = useRef(null);

  const switchImpTab = (meal) => {
    setImpTab(meal);
    setPreview(null); setPhoto(null); setImpError(""); setPasteText(""); setShowPaste(false); setSavedNote("");
  };

  const view = new Date(`${viewDate}T12:00:00`);
  const plan = MEAL_PLAN[view.getDay()] || MEAL_PLAN[1];
  const isTraining = plan.type === "Antrenman";
  const target = calcMacros(profile, isTraining);
  const trend = calorieAdvice(profile, bodyweights);
  const ctx = { isTraining, goal: profile.goal, trendStatus: trend.status };

  const { day, source } = menuForDate(kykMenus, viewDate);
  const verdicts = useMemo(() => dayVerdicts(day, ctx), [day, isTraining, profile.goal, trend.status]); // eslint-disable-line
  const split = useMemo(() => splitPlanMeals(plan.meals), [plan]);
  const araProtein = useMemo(() => planOtherProtein(split.ara.map((a) => a.text)).protein, [split]);
  const dayProtein = Math.round((verdicts.plannedProtein + split.extrasProtein + araProtein) * 10) / 10;
  const dayKcal = verdicts.plannedKcal + split.extrasKcal;
  const gap = Math.round(target.protein - dayProtein);
  const gapPlan = useMemo(() => bimGapPlan(gap, market), [gap, market]);
  const stats = complianceStats(compliance, todayKey);
  const marks = compliance?.[viewDate] || {};
  const canMark = viewDate <= todayKey;
  const isActiveDay = viewDate === dateKey && dailyLog && setDailyLog;
  const checked = dailyLog?.checkedMeals || [];
  const dateLabel = view.toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" });

  const merged = useMemo(() => mergeMenus(kykMenus), [kykMenus]);
  const monthDays = Object.keys(merged).filter((d) => d.startsWith(viewDate.slice(0, 7))).sort();
  const uploadedMonths = Object.entries(kykMenus?.months || {});

  const setMark = (meal, value) => {
    const next = { ...(compliance || {}) };
    const dayMarks = { ...(next[viewDate] || {}) };
    if (value) dayMarks[meal] = value; else delete dayMarks[meal];
    if (Object.keys(dayMarks).length) next[viewDate] = dayMarks; else delete next[viewDate];
    setCompliance(next);
  };

  const toggleAra = (i) => setDailyLog({
    ...dailyLog,
    checkedMeals: checked.includes(i) ? checked.filter((x) => x !== i) : [...checked, i],
  });

  /// Sadece aktif sekmenin öğününü yazar; öbür öğün (kayıtlı/gömülü) ezilmez.
  const savePreview = () => {
    if (!preview?.count) return;
    const meal = preview.meal || impTab;
    const days = { ...(kykMenus?.days || {}) };
    for (const [d, day] of Object.entries(preview.days)) {
      if (!day[meal]?.length) continue;
      days[d] = { breakfast: null, dinner: null, ...(days[d] || {}), [meal]: day[meal] };
    }
    const months = { ...(kykMenus?.months || {}) };
    for (const d of Object.keys(preview.days)) {
      const mk = d.slice(0, 7);
      const old = months[mk] || {};
      months[mk] = {
        ...old, source: preview.source, importedAt: todayKey,
        meals: { ...(old.meals || {}), [meal]: { source: preview.source, importedAt: todayKey } },
      };
    }
    setKykMenus({ days, months });
    setPreview(null); setPasteText(""); setImpError(""); setPhoto(null);
    setSavedNote(meal === "breakfast" ? "🌅 Kahvaltı tablosu kaydedildi." : "🌙 Akşam tablosu kaydedildi.");
    const first = Object.keys(preview.days).sort()[0];
    if (first) setViewDate(first);
  };

  const deleteUploadedMonth = (mk) => {
    if (!window.confirm(`${mk} için yüklediğin kahvaltı+akşam tablosu silinsin mi? Gömülü menü varsa o geçerli olur.`)) return;
    const days = Object.fromEntries(
      Object.entries(kykMenus?.days || {}).filter(([d]) => !d.startsWith(mk)));
    const months = { ...(kykMenus?.months || {}) };
    delete months[mk];
    setKykMenus({ days, months });
  };

  const validMonthYear = () => {
    const m = Number(impMonth), y = Number(impYear);
    return Number.isInteger(m) && m >= 1 && m <= 12 && Number.isInteger(y) && y >= 2020 && y <= 2100;
  };

  const previewPaste = () => {
    if (!validMonthYear()) {
      setImpError("Tablo ayı 1-12, yılı geçerli bir yıl olmalı (örn. 12 / 2026).");
      setPreview(null);
      return;
    }
    const parsed = parseMenuText(pasteText, { month: Number(impMonth), year: Number(impYear), onlyMeal: impTab });
    if (!parsed.count) {
      setImpError(`Metinden tarihli ${impTab === "breakfast" ? "kahvaltı" : "akşam"} menüsü çıkaramadım. Her satırda tarih olsun (örn. 21.12.2026 Omlet, Peynir).`);
      setPreview(null);
      return;
    }
    setImpError(""); setSavedNote("");
    setPreview({ ...parsed, meal: impTab, source: "yapıştırılan metin" });
  };

  const onPhoto = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      setImpError("Fotoğraf çok büyük (12 MB üstü). Daha küçük/yakın bir çekim dene.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPhoto({
        dataUrl: String(reader.result),
        base64: String(reader.result).split(",")[1],
        mime: file.type || "image/jpeg",
      });
      setPreview(null); setImpError(""); setSavedNote("");
    };
    reader.readAsDataURL(file);
  };

  const readPhoto = async () => {
    if (!photo) return;
    if (!profile.apiKey?.trim()) {
      setImpError("Fotoğraftan okuma PT AI (Gemini) kullanır; önce Ayarlar'dan API anahtarını gir. Metin yapıştırma anahtarsız çalışır.");
      return;
    }
    if (!validMonthYear()) {
      setImpError("Tablo ayı 1-12, yılı geçerli bir yıl olmalı (örn. 12 / 2026).");
      return;
    }
    const meal = impTab;
    const mealTr = meal === "breakfast" ? "kahvaltı" : "akşam yemeği";
    setPhotoLoading(true); setImpError("");
    try {
      const reply = await askPTAI({
        apiKey: profile.apiKey, model: profile.aiModel, fallbackModel: profile.aiFallbackModel,
        systemPrompt: "Sen bir menü tablosu okuyucususun. Sadece istenen JSON'u ver, açıklama yazma. Okuyamadığın günü uydurma, atla.",
        prompt: `Bu fotoğraf KYK yurt yemekhanesinin aylık ${mealTr} tablosu (${impMonth}/${impYear} civarı). Tablodaki her günün SADECE ${mealTr} kalemlerini oku ve SADECE şu JSON formatında ver:\n{"days":{"YYYY-MM-DD":{"${meal}":["kalem","kalem"]}}}\nKurallar: tarihleri ${impYear} yılı ve tablodaki ay/gün ile yaz; sadece ${mealTr} kalemlerini listele, öbür öğünü yazma; okunamayan kalemi/günü yazma, uydurma; JSON dışında tek kelime yazma.`,
        imageBase64: photo.base64, mimeType: photo.mime,
      });
      const parsed = parseMenuJson(reply, meal);
      if (!parsed.count) setImpError(`Fotoğraftan tarihli ${mealTr} menüsü çıkaramadım. Tabloyu düz ve yakın çekip tekrar dene, ya da metni yapıştır.`);
      else setPreview({ ...parsed, meal, source: "fotoğraf (PT AI)" });
    } catch (err) {
      setImpError(err.message || "Fotoğraf okunamadı.");
    } finally {
      setPhotoLoading(false);
    }
  };

  return (
    <div className="space-y-3 animate-fade-up">
      {/* Tarih + özet */}
      <section className="card-lime p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <button aria-label="Önceki gün" onClick={() => setViewDate(shiftDate(viewDate, -1))}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-card2 border border-line flex items-center justify-center press"><ChevronLeft size={18} /></button>
          <button onClick={() => setViewDate(todayKey)} className="flex-1 text-center press">
            <span className="block text-sm font-extrabold">{viewDate === todayKey ? "Bugün • " : ""}{dateLabel}</span>
            <span className="block text-[11px] font-bold text-slate-400">
              {plan.type} günü • Hedef {target.kcal} kcal / {target.protein}g P
              {profile.lifeMode && profile.lifeMode !== "normal" ? ` • ${profile.lifeMode}` : ""}
            </span>
          </button>
          <button aria-label="Sonraki gün" onClick={() => setViewDate(shiftDate(viewDate, 1))}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-card2 border border-line flex items-center justify-center press"><ChevronRight size={18} /></button>
        </div>
        <div className="flex items-center justify-between text-[11px] font-extrabold">
          <span className="flex items-center gap-1 text-slate-300">
            <Flame size={13} className={stats.streak > 0 ? "text-orange-400" : "text-slate-500"} />
            {stats.streak} gün streak • Uyum {stats.score7 === null ? "—" : `%${stats.score7}`}
          </span>
          <span className="tabular-nums text-slate-300">
            KYK+ek: <b className="text-lime">~{dayKcal} kcal</b> • gün protein <b className="text-lime">~{dayProtein}g P</b>
            {gap > 0
              ? <span className="text-amber-300"> • {gap}g açık</span>
              : <span className="text-lime"> • protein tamam</span>}
          </span>
        </div>
      </section>

      {/* Günün öğünleri: KYK + plan tek liste */}
      <section className="card overflow-hidden">
        <MealBlock title="🌅 KAHVALTI" verdicts={verdicts.breakfast} extras={split.breakfastExtras}
          mark={marks.breakfast} onMark={(v) => setMark("breakfast", v)} canMark={canMark}
          noMenuText="KYK kahvaltı menüsü yok — plan ekleri geçerli, yemekte protein bitir, hamur işi yok. Tabloyu aşağıdan yükle." />

        {split.ara.length > 0 && (
          <div>
            <div className="flex items-center justify-between px-3 py-2 bg-sky-400/10 border-y border-sky-400/25">
              <span className="text-[13px] font-extrabold text-sky-300">🥤 ARA ÖĞÜNLER</span>
              <span className="text-[11px] font-bold text-slate-300 tabular-nums">~{araProtein}g P</span>
            </div>
            {split.ara.map(({ index, text }) => {
              // dailyLog aktif gunun kaydi; baska gune bakarken tik durumu gosterme
              const done = isActiveDay && checked.includes(index);
              return (
                <button key={index} disabled={!isActiveDay} onClick={() => isActiveDay && toggleAra(index)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-left border-b border-line/50 last:border-0 ${isActiveDay ? "press" : ""}`}>
                  <CheckCircle2 size={18} className={`shrink-0 ${done ? "text-lime" : "text-slate-600"}`} />
                  <span className={`flex-1 text-[13px] font-semibold leading-snug ${done ? "text-lime" : "text-slate-200"}`}>{text}</span>
                </button>
              );
            })}
          </div>
        )}

        <MealBlock title="🌙 AKŞAM + GECE" verdicts={verdicts.dinner} extras={split.dinnerExtras}
          mark={marks.dinner} onMark={(v) => setMark("dinner", v)} canMark={canMark}
          noMenuText="KYK akşam menüsü yok — gece eki geçerli, yemekte protein + çorba + salata, tatlı/kızartma yok. Tabloyu aşağıdan yükle." />
      </section>

      {/* Protein açığı: sadece varsa */}
      {gap > 0 && gapPlan.lines.length > 0 && (
        <section className="card p-3.5 space-y-1.5">
          <p className="text-[13px] font-extrabold">Protein açığı {gap}g — BİM ile kapat:</p>
          {gapPlan.lines.map((l) => (
            <p key={l.id} className="text-[13px] flex justify-between gap-2 tabular-nums">
              <span><b>{l.grams}g</b> {l.name.replace(/\s*\(.*\)$/, "")}
                {l.stock <= 0 && <span className="text-amber-300 font-bold"> • stok yok, al</span>}</span>
              <span className="shrink-0">+{l.protein}g • ~{l.cost} TL</span>
            </p>
          ))}
          {!verdicts.dinner && <p className="text-[11px] text-amber-200">Akşam menüsü bilinmiyor; akşam proteini gelince açık azalır.</p>}
        </section>
      )}

      {(marks.breakfast === "uymadim" || marks.dinner === "uymadim") && (
        <section className="rounded-3xl border border-rose-400/40 bg-rose-400/[0.07] p-4 space-y-1.5">
          <h4 className="font-extrabold text-[14px] text-rose-300">Telafi Planı — aynen uygula</h4>
          {compensationPlan(marks.dinner === "uymadim" ? "dinner" : "breakfast").map((line, i) => (
            <p key={i} className="text-[13px] text-slate-200 leading-relaxed flex gap-2">
              <span className="text-rose-300 font-extrabold">{i + 1}.</span>{line}
            </p>
          ))}
        </section>
      )}

      <Fold title="Sabit Kurallar" right={<span className="text-[11px] font-bold text-slate-400">tatlı/kızartma yok • protein önce</span>}>
        <div className="space-y-2">
          {KYK_FIXED_RULES.map((r) => (
            <p key={r.title} className="text-[12px] leading-snug">
              <b className="text-lime">{r.title}.</b> <span className="text-slate-300">{r.text}</span>
            </p>
          ))}
        </div>
      </Fold>

      <Fold title="Aylık Menü Tablosu"
        right={<span className="text-[11px] font-bold text-slate-400">{monthDays.length} gün</span>}>
        <div className="space-y-3">
          {monthDays.length ? (
            <div className="rounded-2xl border border-line overflow-hidden">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-lime/10 text-left">
                    <th className="text-[11px] font-extrabold text-lime px-2.5 py-2 w-[48px]">TARİH</th>
                    <th className="text-[11px] font-extrabold text-lime px-2 py-2">🌅 KAHVALTI</th>
                    <th className="text-[11px] font-extrabold text-lime px-2 py-2">🌙 AKŞAM</th>
                  </tr>
                </thead>
                <tbody>
                  {monthDays.map((d) => {
                    const md = merged[d];
                    const sel = d === viewDate;
                    return (
                      <tr key={d} onClick={() => setViewDate(d)}
                        className={`border-t border-line/60 cursor-pointer align-top ${sel ? "bg-lime/[0.13]" : ""}`}>
                        <td className={`px-2.5 py-2.5 text-xs font-extrabold tabular-nums ${sel ? "text-lime" : "text-slate-200"}`}>
                          {Number(d.slice(8))}
                          <span className="block text-[9px] font-bold text-slate-400">
                            {new Date(`${d}T12:00:00`).toLocaleDateString("tr-TR", { weekday: "short" })}
                            {kykMenus?.days?.[d] ? " • yüklü" : ""}
                          </span>
                        </td>
                        <td className="px-2 py-2.5 text-[11px] leading-snug text-slate-300">
                          {md.breakfast?.length ? md.breakfast.join(", ") : <span className="text-slate-500">— yok</span>}
                        </td>
                        <td className="px-2 py-2.5 text-[11px] leading-snug text-slate-300">
                          {md.dinner?.length ? md.dinner.join(", ") : <span className="text-slate-500">— yok</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[13px] text-slate-400">Bu ay için menü yok. Tabloyu yükle.</p>
          )}

          {uploadedMonths.map(([mk, info]) => (
            <p key={mk} className="text-[11px] text-slate-400 flex items-center justify-between gap-2">
              <span>Yüklü ay: <b className="text-slate-200">{mk}</b>
                {info.meals
                  ? <> — {info.meals.breakfast ? "🌅 kahvaltı ✓" : "🌅 kahvaltı yok"} • {info.meals.dinner ? "🌙 akşam ✓" : "🌙 akşam yok"}</>
                  : <> ({info.source}, {info.importedAt})</>}
              </span>
              <button onClick={() => deleteUploadedMonth(mk)} aria-label={`${mk} yüklemesini sil`}
                className="min-w-[40px] min-h-[40px] rounded-xl text-rose-400 flex items-center justify-center press"><Trash2 size={15} /></button>
            </p>
          ))}

          <button onClick={() => setShowImport(!showImport)} className="btn-ghost w-full !min-h-[48px]">
            <Upload size={16} className="text-lime" /> Tablo Yükle
          </button>

          {showImport && (
            <div className="space-y-3 animate-fade-up">
              {/* İki ayrı sekme: kahvaltı / akşam */}
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => switchImpTab("breakfast")}
                  className={`min-h-[52px] rounded-2xl text-[13px] font-extrabold border press ${impTab === "breakfast" ? "bg-lime text-oled border-lime" : "bg-card2 border-line text-slate-200"}`}>
                  🌅 Kahvaltı Tablosu
                </button>
                <button onClick={() => switchImpTab("dinner")}
                  className={`min-h-[52px] rounded-2xl text-[13px] font-extrabold border press ${impTab === "dinner" ? "bg-lime text-oled border-lime" : "bg-card2 border-line text-slate-200"}`}>
                  🌙 Akşam Tablosu
                </button>
              </div>

              <div className="flex items-center gap-2">
                <span className="label shrink-0">Tablo ayı</span>
                <input type="number" inputMode="numeric" min="1" max="12" value={impMonth} aria-label="Ay"
                  onChange={(e) => setImpMonth(e.target.value)} className="field w-[64px] text-center" />
                <input type="number" inputMode="numeric" value={impYear} aria-label="Yıl"
                  onChange={(e) => setImpYear(e.target.value)} className="field w-[84px] text-center" />
              </div>

              {/* Tek akış: fotoğraf seç → oku → önizle → kaydet */}
              {!photo && !preview && (
                <button onClick={() => fileRef.current?.click()}
                  className="w-full min-h-[64px] rounded-2xl bg-sky-500/15 border border-sky-400/35 text-sky-300 text-[15px] font-extrabold flex items-center justify-center gap-2 press">
                  <Camera size={20} /> {impTab === "breakfast" ? "Kahvaltı" : "Akşam"} Tablosunun Fotoğrafını Seç / Çek
                </button>
              )}
              <input ref={fileRef} type="file" accept="image/*" onChange={onPhoto} className="hidden" />

              {photo && (
                <div className="space-y-2">
                  <img src={photo.dataUrl} alt="Yüklenen tablo fotoğrafı"
                    className="w-full max-h-56 object-contain rounded-2xl border border-line bg-oled/60" />
                  {!preview && (
                    <div className="grid grid-cols-[1fr_auto] gap-2">
                      <button onClick={readPhoto} disabled={photoLoading} className="btn-primary !min-h-[52px] disabled:opacity-50">
                        {photoLoading
                          ? <><Loader2 size={16} className="animate-spin" /> Okunuyor…</>
                          : <>Tabloyu Oku</>}
                      </button>
                      <button onClick={() => fileRef.current?.click()} disabled={photoLoading}
                        className="btn-ghost !min-h-[52px] px-4 disabled:opacity-50">Başka Fotoğraf</button>
                    </div>
                  )}
                </div>
              )}

              {impError && (
                <p className="text-xs text-rose-300 bg-rose-400/10 border border-rose-400/30 rounded-2xl px-3.5 py-3">{impError}</p>
              )}
              {savedNote && (
                <p className="text-xs font-bold text-lime bg-lime/10 border border-lime/30 rounded-2xl px-3.5 py-3">{savedNote}</p>
              )}

              {preview && (
                <div className="bg-oled/60 border border-lime/35 rounded-2xl p-3.5 space-y-2">
                  <p className="text-sm font-extrabold text-lime">
                    {preview.meal === "breakfast" ? "🌅 Kahvaltı" : "🌙 Akşam"} önizleme: {preview.count} gün ({preview.source})
                  </p>
                  <div className="max-h-56 overflow-y-auto rounded-xl border border-line">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="bg-lime/10 text-left">
                          <th className="text-[11px] font-extrabold text-lime px-2 py-1.5 w-[56px]">TARİH</th>
                          <th className="text-[11px] font-extrabold text-lime px-2 py-1.5">
                            {preview.meal === "breakfast" ? "🌅 KAHVALTI" : "🌙 AKŞAM"}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(preview.days).sort(([a], [b]) => a.localeCompare(b)).map(([d, day]) => (
                          <tr key={d} className="border-t border-line/60 align-top">
                            <td className="px-2 py-1.5 text-[11px] font-extrabold text-slate-100 tabular-nums">{d.slice(8)}.{d.slice(5, 7)}</td>
                            <td className="px-2 py-1.5 text-[11px] leading-snug text-slate-300">
                              {day[preview.meal]?.length ? day[preview.meal].join(", ") : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Kaydedince sadece {preview.meal === "breakfast" ? "kahvaltı" : "akşam"} güncellenir, öbür öğün aynen kalır.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={savePreview} className="btn-primary !min-h-[52px]">Kaydet</button>
                    <button onClick={() => setPreview(null)} className="btn-ghost">Vazgeç</button>
                  </div>
                </div>
              )}

              {/* İkincil seçenek: metin yapıştır */}
              {!preview && (
                showPaste ? (
                  <div className="space-y-2">
                    <textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={4}
                      placeholder={impTab === "breakfast"
                        ? "Kahvaltı tablosunu yapıştır. Örnek:\n21.12.2026 Kaşarlı Omlet, Beyaz Peynir"
                        : "Akşam tablosunu yapıştır. Örnek:\n21.12.2026 Kasap Köfte, Bulgur Pilavı"}
                      className="field w-full !text-[13px] leading-relaxed" />
                    <button onClick={previewPaste} className="btn-primary w-full !min-h-[48px]">
                      <Upload size={16} /> Metni Önizle
                    </button>
                  </div>
                ) : (
                  <button onClick={() => setShowPaste(true)}
                    className="w-full text-center text-[12px] font-bold text-slate-400 underline underline-offset-4 py-1 press">
                    Fotoğraf yerine metin yapıştırarak yükle
                  </button>
                )
              )}
            </div>
          )}
        </div>
      </Fold>

      <p className="text-[10px] text-slate-500 text-center leading-snug px-2">
        {day ? `Menü: ${source} — yurt panosuyla doğrula. ` : "Bu günün menüsü yok, uydurmuyorum. "}
        Kalori/proteinler standart porsiyon tahminidir.
        {trend.status === "slow" && profile.goal === "cut" ? " Kilo yavaş iniyor: karbonhidrat kısıldı." : ""}
        {trend.status === "fast" && profile.goal === "cut" ? " Kilo hızlı iniyor: antrenman günü karbonhidrat tam." : ""}
      </p>
    </div>
  );
}
