import { useMemo, useRef, useState } from "react";
import {
  Flame, ChevronLeft, ChevronRight, Upload, Camera, Loader2, Trash2,
  ShieldAlert, ShoppingCart, CheckCircle2, XCircle, CalendarDays, Info,
} from "lucide-react";
import { MEAL_PLAN } from "../data/nutritionData";
import { KYK_FIXED_RULES } from "../data/kykMenu";
import { calcMacros, localDateKey } from "../utils/storage";
import { calorieAdvice } from "../utils/machine";
import { askPTAI } from "../utils/gemini";
import {
  menuForDate, mergeMenus, dayVerdicts, planOtherProtein, bimGapPlan,
  parseMenuText, parseMenuJson, complianceStats, compensationPlan, shiftDate,
} from "../utils/kyk";
import { SectionTitle } from "./ui";

const VERDICT_STYLE = {
  YE: "bg-lime text-oled border-lime",
  YARIM: "bg-amber-400/15 text-amber-300 border-amber-400/50",
  YEME: "bg-rose-400/15 text-rose-300 border-rose-400/50",
};

function MealBlock({ title, icon, verdicts, mark, onMark, canMark }) {
  const plannedKcal = verdicts ? verdicts.reduce((s, v) => s + v.plannedKcal, 0) : 0;
  const plannedProtein = verdicts ? Math.round(verdicts.reduce((s, v) => s + v.plannedProtein, 0) * 10) / 10 : 0;
  return (
    <div>
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-lime/10 border-y border-lime/25">
        <span className="text-[13px] font-extrabold tracking-wide text-lime">{icon} {title}</span>
        {verdicts && (
          <span className="text-[11px] font-bold text-slate-300 tabular-nums">
            Emirlerle ~{plannedKcal} kcal • ~{plannedProtein}g P
          </span>
        )}
      </div>
      {!verdicts ? (
        <p className="text-[13px] text-amber-200 bg-amber-400/10 px-3.5 py-3">
          Bu öğünün menüsü yok. Uydurma menü yazmıyorum: aylık tabloyu aşağıdan yükle,
          o güne kadar sabit kurallar geçerli (protein bitir, tatlı/kızartma yok, pilav yarım).
        </p>
      ) : (
        <table className="w-full border-collapse">
          <tbody>
            {verdicts.map((v, i) => (
              <tr key={i} className={`border-b border-line/60 last:border-0 ${v.verdict === "YEME" ? "bg-rose-400/[0.04]" : ""}`}>
                <td className="align-top py-2 pl-3 pr-1 w-[64px]">
                  <span className={`block text-center text-[11px] font-extrabold px-1.5 py-1.5 rounded-lg border ${VERDICT_STYLE[v.verdict]}`}>
                    {v.verdict}
                  </span>
                </td>
                <td className="align-top py-2 pr-3">
                  <span className={`block text-[13px] font-bold leading-snug ${v.verdict === "YEME" ? "text-slate-400 line-through decoration-rose-400/60" : ""}`}>
                    {v.name}
                    <span className="text-slate-400 font-semibold tabular-nums"> • ~{v.kcal} kcal • {v.protein}g P{v.estimated ? " (tahmini)" : ""}</span>
                  </span>
                  <span className="block text-[11px] text-slate-400 leading-snug mt-0.5">{v.reason}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {canMark && verdicts && (
        <div className="grid grid-cols-2 gap-2 p-3">
          <button onClick={() => onMark(mark === "uydum" ? null : "uydum")}
            className={`min-h-[52px] rounded-2xl text-sm font-extrabold flex items-center justify-center gap-1.5 border press ${mark === "uydum" ? "bg-lime text-oled border-lime shadow-glow" : "bg-card2 border-line text-slate-200"}`}>
            <CheckCircle2 size={17} /> Uydum
          </button>
          <button onClick={() => onMark(mark === "uymadim" ? null : "uymadim")}
            className={`min-h-[52px] rounded-2xl text-sm font-extrabold flex items-center justify-center gap-1.5 border press ${mark === "uymadim" ? "bg-rose-400 text-oled border-rose-400" : "bg-card2 border-line text-slate-200"}`}>
            <XCircle size={17} /> Uymadım
          </button>
        </div>
      )}
    </div>
  );
}

export default function KykTab({ profile, market, bodyweights, dateKey, kykMenus, setKykMenus, compliance, setCompliance }) {
  const todayKey = localDateKey();
  const [viewDate, setViewDate] = useState(dateKey || todayKey);
  const [seenDateKey, setSeenDateKey] = useState(dateKey);
  if (dateKey !== seenDateKey) { // üst gün seçici değişince KYK günü de değişir
    setSeenDateKey(dateKey);
    if (dateKey) setViewDate(dateKey);
  }

  const [showImport, setShowImport] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [impMonth, setImpMonth] = useState(() => new Date().getMonth() + 1);
  const [impYear, setImpYear] = useState(() => new Date().getFullYear());
  const [preview, setPreview] = useState(null); // {days, count, source}
  const [impError, setImpError] = useState("");
  const [photoLoading, setPhotoLoading] = useState(false);
  const fileRef = useRef(null);

  const view = new Date(`${viewDate}T12:00:00`);
  const plan = MEAL_PLAN[view.getDay()] || MEAL_PLAN[1];
  const isTraining = plan.type === "Antrenman";
  const target = calcMacros(profile, isTraining);
  const trend = calorieAdvice(profile, bodyweights);
  const ctx = { isTraining, goal: profile.goal, trendStatus: trend.status };

  const { day, source } = menuForDate(kykMenus, viewDate);
  const verdicts = useMemo(() => dayVerdicts(day, ctx), [day, isTraining, profile.goal, trend.status]); // eslint-disable-line
  const other = useMemo(() => planOtherProtein(plan.meals), [plan]);
  const gap = Math.round(target.protein - verdicts.plannedProtein - other.protein);
  const gapPlan = useMemo(() => bimGapPlan(gap, market), [gap, market]);
  const stats = complianceStats(compliance, todayKey);
  const marks = compliance?.[viewDate] || {};
  const canMark = viewDate <= todayKey;
  const dateLabel = view.toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" });

  const merged = useMemo(() => mergeMenus(kykMenus), [kykMenus]);
  const monthDays = Object.keys(merged)
    .filter((d) => d.startsWith(viewDate.slice(0, 7)))
    .sort();
  const uploadedMonths = Object.entries(kykMenus?.months || {});

  const setMark = (meal, value) => {
    const next = { ...(compliance || {}) };
    const dayMarks = { ...(next[viewDate] || {}) };
    if (value) dayMarks[meal] = value; else delete dayMarks[meal];
    if (Object.keys(dayMarks).length) next[viewDate] = dayMarks; else delete next[viewDate];
    setCompliance(next);
  };

  const savePreview = () => {
    if (!preview?.count) return;
    const months = { ...(kykMenus?.months || {}) };
    for (const d of Object.keys(preview.days)) {
      const mk = d.slice(0, 7);
      months[mk] = { source: preview.source, importedAt: todayKey };
    }
    setKykMenus({ days: { ...(kykMenus?.days || {}), ...preview.days }, months });
    setPreview(null);
    setPasteText("");
    setImpError("");
    const first = Object.keys(preview.days).sort()[0];
    if (first) setViewDate(first);
  };

  const deleteUploadedMonth = (mk) => {
    const days = Object.fromEntries(
      Object.entries(kykMenus?.days || {}).filter(([d]) => !d.startsWith(mk)));
    const months = { ...(kykMenus?.months || {}) };
    delete months[mk];
    setKykMenus({ days, months });
  };

  const previewPaste = () => {
    const parsed = parseMenuText(pasteText, { month: Number(impMonth), year: Number(impYear) });
    if (!parsed.count) {
      setImpError("Metinden tarihli menü çıkaramadım. Her satırda tarih + \"Kahvaltı:\" / \"Akşam:\" etiketi olsun (örn. 21.12.2026 Kahvaltı: Omlet, Peynir Akşam: Köfte, Pilav).");
      setPreview(null);
      return;
    }
    setImpError("");
    setPreview({ ...parsed, source: "yapıştırılan metin" });
  };

  const onPhoto = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!profile.apiKey?.trim()) {
      setImpError("Fotoğraftan okuma PT AI (Gemini) kullanır; önce Ayarlar'dan API anahtarını gir. Metin yapıştırma anahtarsız çalışır.");
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      setPhotoLoading(true);
      setImpError("");
      try {
        const base64 = String(reader.result).split(",")[1];
        const reply = await askPTAI({
          apiKey: profile.apiKey, model: profile.aiModel, fallbackModel: profile.aiFallbackModel,
          systemPrompt: "Sen bir menü tablosu okuyucususun. Sadece istenen JSON'u ver, açıklama yazma. Okuyamadığın günü uydurma, atla.",
          prompt: `Bu fotoğraf KYK yurt yemekhanesinin aylık menü tablosu (${impMonth}/${impYear} civarı). Tablodaki her günü oku ve SADECE şu JSON formatında ver:\n{"days":{"YYYY-MM-DD":{"breakfast":["kalem","kalem"],"dinner":["kalem","kalem"]}}}\nKurallar: tarihleri ${impYear} yılı ve tablodaki ay/gün ile yaz; kahvaltı ve akşam kalemlerini ayrı listele; okunamayan kalemi/günü yazma, uydurma; JSON dışında tek kelime yazma.`,
          imageBase64: base64, mimeType: file.type || "image/jpeg",
        });
        const parsed = parseMenuJson(reply);
        if (!parsed.count) {
          setImpError("Fotoğraftan tarihli menü çıkaramadım. Tabloyu düz ve yakın çekip tekrar dene, ya da metni yapıştır.");
        } else {
          setPreview({ ...parsed, source: "fotoğraf (PT AI)" });
        }
      } catch (err) {
        setImpError(err.message || "Fotoğraf okunamadı.");
      } finally {
        setPhotoLoading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-3.5 animate-fade-up">
      {/* Başlık + uyum */}
      <section className="card-lime p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-extrabold text-[16px] flex items-center gap-2">
            <ShieldAlert size={19} className="text-lime" /> KYK Emirleri
          </h3>
          <div className="flex items-center gap-1.5 text-xs font-extrabold">
            <span className="flex items-center gap-1 bg-oled/60 border border-line rounded-full px-2.5 py-1.5">
              <Flame size={14} className={stats.streak > 0 ? "text-orange-400" : "text-slate-500"} />
              {stats.streak} gün streak
            </span>
            <span className="bg-oled/60 border border-line rounded-full px-2.5 py-1.5 tabular-nums">
              Uyum {stats.score7 === null ? "—" : `%${stats.score7}`}
            </span>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <button aria-label="Önceki gün" onClick={() => setViewDate(shiftDate(viewDate, -1))}
            className="min-w-[48px] min-h-[48px] rounded-2xl bg-card2 border border-line flex items-center justify-center press"><ChevronLeft size={19} /></button>
          <button onClick={() => setViewDate(todayKey)} className="flex-1 text-center press min-h-[48px]">
            <span className="block text-sm font-extrabold">{viewDate === todayKey ? "Bugün • " : ""}{dateLabel}</span>
            <span className="block text-[11px] font-bold text-slate-400">
              {plan.name} • {plan.type} • Hedef {target.kcal} kcal / {target.protein}g protein
              {profile.lifeMode && profile.lifeMode !== "normal" ? ` • mod: ${profile.lifeMode}` : ""}
            </span>
          </button>
          <button aria-label="Sonraki gün" onClick={() => setViewDate(shiftDate(viewDate, 1))}
            className="min-w-[48px] min-h-[48px] rounded-2xl bg-card2 border border-line flex items-center justify-center press"><ChevronRight size={19} /></button>
        </div>
        <p className="text-[11px] text-slate-400 flex items-start gap-1.5 leading-snug">
          <Info size={13} className="shrink-0 mt-0.5 text-lime" />
          <span>
            {day ? <>Menü kaynağı: {source} — yurt panosuyla doğrula. </> : <>Bu günün menüsü yok. </>}
            Kalori/proteinler standart porsiyon tahminidir.
            {trend.status === "slow" && profile.goal === "cut" ? " Kilo yavaş iniyor: karbonhidrat bir kademe kısıldı." : ""}
            {trend.status === "fast" && profile.goal === "cut" ? " Kilo hızlı iniyor: antrenman günü karbonhidrat tam." : ""}
          </span>
        </p>
      </section>

      {!verdicts.hasMenu ? (
        <section className="card p-4 space-y-2.5">
          <p className="font-extrabold text-[15px]">Menü yok, yükle.</p>
          <p className="text-[13px] text-slate-300 leading-relaxed">
            {dateLabel} için doğrulanmış menü yok; uydurma menü yazmıyorum. Aylık tabloyu
            metin olarak yapıştır ya da fotoğrafını çek, emirleri ben çıkarayım.
            O güne kadar sabit kurallar geçerli.
          </p>
          <button onClick={() => setShowImport(true)} className="btn-primary w-full !min-h-[52px]">
            <Upload size={17} /> Aylık Tablo Yükle
          </button>
        </section>
      ) : (
        <>
          <section className="card overflow-hidden">
            <div className="px-3.5 pt-3.5 pb-1 flex items-center justify-between gap-2">
              <SectionTitle>Günün Tablosu — Sabah + Akşam</SectionTitle>
              <span className="text-[11px] font-bold text-slate-300 tabular-nums shrink-0">
                Toplam ~{verdicts.plannedKcal} kcal • ~{verdicts.plannedProtein}g P
              </span>
            </div>
            <MealBlock title="SABAH — KAHVALTI" icon="🌅" verdicts={verdicts.breakfast}
              mark={marks.breakfast} onMark={(v) => setMark("breakfast", v)} canMark={canMark} />
            <MealBlock title="AKŞAM YEMEĞİ" icon="🌙" verdicts={verdicts.dinner}
              mark={marks.dinner} onMark={(v) => setMark("dinner", v)} canMark={canMark} />
          </section>

          {/* Protein hesabı + BİM kapatma */}
          <section className="card p-4 space-y-2.5">
            <SectionTitle icon={ShoppingCart}>Protein Hesabı</SectionTitle>
            <div className="text-[13px] space-y-1 tabular-nums">
              <p className="flex justify-between"><span className="text-slate-300">Hedef</span><b>{target.protein}g</b></p>
              <p className="flex justify-between"><span className="text-slate-300">KYK emirleriyle gelecek</span><b className="text-lime">~{verdicts.plannedProtein}g</b></p>
              <p className="flex justify-between"><span className="text-slate-300">Planın KYK dışı kısmı ({other.found.join(", ") || "yok"})</span><b>~{other.protein}g</b></p>
              <p className="flex justify-between border-t border-line pt-1.5">
                <span className="font-bold">Açık</span>
                <b className={gap > 0 ? "text-amber-300" : "text-lime"}>{gap > 0 ? `${gap}g` : "yok, tamam"}</b>
              </p>
            </div>
            {!verdicts.dinner && (
              <p className="text-[11px] text-amber-200">Akşam menüsü bilinmediği için açık şimdilik böyle; akşam proteini gelince azalır.</p>
            )}
            {gap > 0 && gapPlan.lines.length > 0 && (
              <div className="bg-oled/60 border border-lime/30 rounded-2xl p-3.5 space-y-1.5">
                <p className="text-xs font-extrabold text-lime">BİM ile gram gram kapat (en ucuz protein önce):</p>
                {gapPlan.lines.map((l) => (
                  <p key={l.id} className="text-[13px] flex justify-between gap-2 tabular-nums">
                    <span><b>{l.grams}g</b> {l.name.replace(/\s*\(.*\)$/, "")}
                      {l.stock <= 0 && <span className="text-amber-300 font-bold"> • stok yok, al</span>}</span>
                    <span className="shrink-0">+{l.protein}g • ~{l.cost} TL</span>
                  </p>
                ))}
                <p className="text-[11px] text-slate-400 pt-1 border-t border-line tabular-nums">
                  Toplam +{gapPlan.covered}g protein, ~{gapPlan.totalCost} TL (paket fiyatından gram hesabı).
                  {gapPlan.remaining > 2 ? ` Kalan ${gapPlan.remaining}g için KYK'da proteini ikile.` : ""}
                </p>
              </div>
            )}
            {gap <= 0 && (
              <p className="text-[13px] text-lime font-bold">Protein tamam. Ekstra alma, parayı cebinde tut.</p>
            )}
          </section>
        </>
      )}

      {/* Telafi */}
      {(marks.breakfast === "uymadim" || marks.dinner === "uymadim") && (
        <section className="rounded-3xl border border-rose-400/40 bg-rose-400/[0.07] p-4 space-y-2">
          <h4 className="font-extrabold text-[15px] text-rose-300">Telafi Planı — aynen uygula</h4>
          {compensationPlan(marks.dinner === "uymadim" ? "dinner" : "breakfast").map((line, i) => (
            <p key={i} className="text-[13px] text-slate-200 leading-relaxed flex gap-2">
              <span className="text-rose-300 font-extrabold">{i + 1}.</span>{line}
            </p>
          ))}
        </section>
      )}

      {/* Sabit kurallar */}
      <section className="card p-4 space-y-2.5">
        <SectionTitle icon={ShieldAlert}>Sabit Kurallar</SectionTitle>
        {KYK_FIXED_RULES.map((r) => (
          <div key={r.title} className="bg-oled/60 border border-line rounded-2xl px-3.5 py-2.5">
            <p className="text-[13px] font-extrabold text-lime">{r.title}</p>
            <p className="text-[12px] text-slate-300 leading-snug mt-0.5">{r.text}</p>
          </div>
        ))}
      </section>

      {/* Aylık tablo + yükleme */}
      <section className="card p-4 space-y-3">
        <SectionTitle icon={CalendarDays} right={
          <button onClick={() => setShowImport(!showImport)} className="chip !min-h-[40px] !text-lime">
            <Upload size={14} /> Tablo Yükle
          </button>
        }>Aylık Menü Tablosu</SectionTitle>
        {monthDays.length ? (
          <div className="rounded-2xl border border-line overflow-hidden">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-lime/10 text-left">
                  <th className="text-[11px] font-extrabold text-lime px-2.5 py-2 w-[54px]">TARİH</th>
                  <th className="text-[11px] font-extrabold text-lime px-2 py-2">🌅 KAHVALTI</th>
                  <th className="text-[11px] font-extrabold text-lime px-2 py-2">🌙 AKŞAM</th>
                </tr>
              </thead>
              <tbody>
                {monthDays.map((d) => {
                  const md = merged[d];
                  const isUploaded = !!kykMenus?.days?.[d];
                  const sel = d === viewDate;
                  return (
                    <tr key={d} onClick={() => setViewDate(d)}
                      className={`border-t border-line/60 cursor-pointer align-top ${sel ? "bg-lime/[0.13]" : ""}`}>
                      <td className={`px-2.5 py-2.5 text-xs font-extrabold tabular-nums ${sel ? "text-lime" : "text-slate-200"}`}>
                        {Number(d.slice(8))}
                        <span className="block text-[9px] font-bold text-slate-400">
                          {new Date(`${d}T12:00:00`).toLocaleDateString("tr-TR", { weekday: "short" })}
                          {isUploaded ? " • yüklü" : ""}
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
            <p className="text-[10px] text-slate-400 px-2.5 py-2 border-t border-line/60">
              Satıra dokun: o günün sabah + akşam emirleri yukarıdaki tek tabloda açılır.
            </p>
          </div>
        ) : (
          <p className="text-[13px] text-slate-400">Bu ay için menü yok. Tabloyu yükle.</p>
        )}
        {uploadedMonths.map(([mk, info]) => (
          <p key={mk} className="text-[11px] text-slate-400 flex items-center justify-between gap-2">
            <span>Yüklü ay: <b className="text-slate-200">{mk}</b> ({info.source}, {info.importedAt}) — gömülü verinin üstüne yazar.</span>
            <button onClick={() => deleteUploadedMonth(mk)} aria-label={`${mk} yüklemesini sil`}
              className="min-w-[44px] min-h-[44px] rounded-xl text-rose-400 flex items-center justify-center press"><Trash2 size={16} /></button>
          </p>
        ))}

        {showImport && (
          <div className="space-y-2.5 animate-fade-up">
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="label">Ay</span>
                <input type="number" inputMode="numeric" min="1" max="12" value={impMonth}
                  onChange={(e) => setImpMonth(e.target.value)} className="field w-full mt-1 text-center" />
              </label>
              <label className="block">
                <span className="label">Yıl</span>
                <input type="number" inputMode="numeric" value={impYear}
                  onChange={(e) => setImpYear(e.target.value)} className="field w-full mt-1 text-center" />
              </label>
            </div>
            <textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={6}
              placeholder={"Aylık tabloyu buraya yapıştır. Örnek:\n21.12.2026 Kahvaltı: Kaşarlı Omlet, Beyaz Peynir Akşam: Kasap Köfte, Bulgur Pilavı, Tarhana Çorba\n22 Aralık 2026\nKahvaltı: Menemen, Simit\nAkşam: Mercimek Çorba, Tavuk Döner"}
              className="field w-full !text-[13px] leading-relaxed" />
            <div className="grid grid-cols-2 gap-2">
              <button onClick={previewPaste} className="btn-primary !min-h-[52px]">
                <Upload size={16} /> Metni Önizle
              </button>
              <button onClick={() => fileRef.current?.click()} disabled={photoLoading}
                className="min-h-[52px] rounded-2xl bg-sky-500/15 border border-sky-400/35 text-sky-300 text-sm font-extrabold flex items-center justify-center gap-1.5 press disabled:opacity-50">
                {photoLoading ? <Loader2 size={16} className="animate-spin" /> : <Camera size={16} />}
                Fotoğraftan Oku
              </button>
              <input ref={fileRef} type="file" accept="image/*" onChange={onPhoto} className="hidden" />
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              Fotoğraf yolu PT AI (Gemini) ile tabloyu okur; okuyamadığı günü uydurmaz.
              Kaydetmeden önce önizlemede günleri kontrol et, yurt panosuyla doğrula.
            </p>
            {impError && (
              <p className="text-xs text-rose-300 bg-rose-400/10 border border-rose-400/30 rounded-2xl px-3.5 py-3">{impError}</p>
            )}
            {preview && (
              <div className="bg-oled/60 border border-lime/35 rounded-2xl p-3.5 space-y-2">
                <p className="text-sm font-extrabold text-lime">
                  Önizleme: {preview.count} gün bulundu ({preview.source})
                </p>
                <div className="max-h-56 overflow-y-auto rounded-xl border border-line">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-lime/10 text-left">
                        <th className="text-[10px] font-extrabold text-lime px-2 py-1.5 w-[74px]">TARİH</th>
                        <th className="text-[10px] font-extrabold text-lime px-2 py-1.5">🌅 KAHVALTI</th>
                        <th className="text-[10px] font-extrabold text-lime px-2 py-1.5">🌙 AKŞAM</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(preview.days).sort(([a], [b]) => a.localeCompare(b)).map(([d, day]) => (
                        <tr key={d} className="border-t border-line/60 align-top">
                          <td className="px-2 py-1.5 text-[11px] font-extrabold text-slate-100 tabular-nums">{d.slice(8)}.{d.slice(5, 7)}</td>
                          <td className="px-2 py-1.5 text-[11px] leading-snug text-slate-300">{day.breakfast?.length ? day.breakfast.join(", ") : "—"}</td>
                          <td className="px-2 py-1.5 text-[11px] leading-snug text-slate-300">{day.dinner?.length ? day.dinner.join(", ") : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={savePreview} className="btn-primary !min-h-[52px]">Kaydet, Emirleri Çıkar</button>
                  <button onClick={() => setPreview(null)} className="btn-ghost">Vazgeç</button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
