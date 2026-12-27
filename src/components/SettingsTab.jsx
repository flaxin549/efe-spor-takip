import { useState } from "react";
import {
  Bell, MapPin, Download, Upload, KeyRound, ShieldCheck, Scale, Pill,
  Plus, Trash2, User, MoonStar, CheckCircle2, AlertTriangle,
} from "lucide-react";
import { requestAllPermissions, scheduleDailyCheckins, testAlarmIn10Sec, checkGymProximity } from "../utils/automation";
import { askPTAI } from "../utils/gemini";
import { setSilentMode } from "../utils/dnd";
import { calcMacros, localDateKey } from "../utils/storage";
import { calorieAdvice } from "../utils/machine";
import { SectionTitle, Sparkline } from "./ui";
import { LIFE_MODES, modeOf } from "../utils/modes";

/// Sayi alani: yazarken bos birakilabilir, odak gidince gecerli deger islenir.
function NumField({ label, value, onCommit, step }) {
  const [draft, setDraft] = useState(null);
  return (
    <label className="space-y-1.5">
      <span className="label">{label}</span>
      <input type="number" inputMode="decimal" step={step}
        value={draft ?? value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          const v = Number(String(draft ?? "").replace(",", "."));
          if (draft !== null && draft !== "" && v > 0) onCommit(v);
          setDraft(null);
        }}
        className="field text-center" />
    </label>
  );
}

export default function SettingsTab({ profile, setProfile, applyLifeMode, bodyweights, setBodyweights, exportBackup, importBackup }) {
  const [status, setStatus] = useState(null); // {ok, text}
  const [newKg, setNewKg] = useState(profile.weight);
  const [newWaist, setNewWaist] = useState("");
  const [suppInput, setSuppInput] = useState("");
  const [testing, setTesting] = useState(false);
  const supps = profile.supplements?.length ? profile.supplements : ["Kreatin (5g)"];
  const sortedBw = [...bodyweights].sort((a, b) => a.date.localeCompare(b.date));
  const calAdvice = calorieAdvice(profile, bodyweights);
  const macrosTrain = calcMacros(profile, true);
  const macrosOff = calcMacros(profile, false);

  const say = (text, ok = true) => setStatus({ text, ok });
  const addSupp = () => {
    const name = suppInput.trim();
    if (!name) return;
    if (supps.some((s) => s.toLocaleLowerCase("tr-TR") === name.toLocaleLowerCase("tr-TR"))) {
      say(`"${name}" zaten listede.`, false);
      return;
    }
    set({ supplements: [...supps, name] });
    setSuppInput("");
  };
  const set = (patch) => setProfile({ ...profile, ...patch });

  const addWeight = () => {
    const kg = parseFloat(String(newKg).replace(",", "."));
    if (isNaN(kg) || kg < 30 || kg > 250) return say("Geçerli bir kilo gir (örn. 81.5).", false);
    const today = localDateKey();
    const waist = parseFloat(String(newWaist).replace(",", ".")) || 0;
    const list = [...bodyweights];
    const idx = list.findIndex((b) => b.date === today);
    if (idx >= 0) list[idx] = { ...list[idx], kg, waist: waist || list[idx].waist || 0 };
    else list.push({ date: today, kg, waist });
    setBodyweights(list.sort((a, b) => a.date.localeCompare(b.date)));
    set({ weight: kg });
    setNewWaist("");
    say(`Kilo kaydedildi: ${kg} kg. Makrolar güncellendi: idman ${calcMacros({ ...profile, weight: kg }, true).kcal} kcal.`);
  };

  const testAI = async () => {
    setTesting(true);
    say("PT AI bağlantısı test ediliyor…");
    try {
      const r = await askPTAI({
        apiKey: profile.apiKey, model: profile.aiModel, fallbackModel: profile.aiFallbackModel,
        prompt: "Sadece 'PT AI hazır!' yaz.",
      });
      say(`Bağlantı çalışıyor: ${r.slice(0, 60)}`);
    } catch (e) {
      say(e.message, false);
    } finally {
      setTesting(false);
    }
  };

  const enableAuto = async () => {
    try {
      const res = await requestAllPermissions();
      await scheduleDailyCheckins(profile.checkinTime, profile.nightPrepTime, profile.classEndTime, profile.lifeMode);
      say(`Bildirim izni: ${res.notifications ? "var" : "yok"}, konum: ${res.location ? "var" : "yok"}. Alarmlar kuruldu (${profile.checkinTime} check-in, ${profile.nightPrepTime} gece hazırlığı).`, res.notifications);
    } catch (e) {
      say(`Alarm kurulamadı: ${e.message || e}`, false);
    }
  };

  const testGeo = async () => {
    try {
      const g = await checkGymProximity(profile);
      say(`${profile.gymName} uzaklığı: ${g.distance}m (${g.inside ? "İÇERİDESİN 💪" : "dışarıdasın"})`);
    } catch (e) {
      say(`Konum alınamadı: ${e.message || "izin gerekli"}`, false);
    }
  };

  const onImport = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await importBackup(JSON.parse(reader.result));
        say("Yedek yüklendi. API anahtarın korundu (yedeğe dahil değil).");
      } catch {
        say("Geçersiz yedek dosyası. efe-spor-yedek JSON'u seçtiğinden emin ol.", false);
      }
    };
    reader.onerror = () => say("Dosya okunamadı, tekrar dene.", false);
    reader.readAsText(f);
    e.target.value = "";
  };

  return (
    <div className="space-y-3.5 pb-32">
      <div className="pt-1">
        <h2 className="text-[22px] font-extrabold">Ayarlar</h2>
        <p className="text-xs text-slate-400 mt-0.5">Profil, kilo, PT AI, bildirimler ve yedek</p>
      </div>

      {status && (
        <div className={`rounded-3xl border p-4 text-[13px] font-semibold flex items-start gap-2.5 animate-pop ${status.ok ? "bg-lime/10 border-lime/40 text-lime" : "bg-rose-400/10 border-rose-400/40 text-rose-200"}`}>
          {status.ok ? <CheckCircle2 size={18} className="shrink-0 mt-0.5" /> : <AlertTriangle size={18} className="shrink-0 mt-0.5" />}
          <span className="leading-relaxed">{status.text}</span>
        </div>
      )}

      {/* Yaşam modu */}
      <section className="card p-4 space-y-3">
        <SectionTitle icon={MoonStar}>Yaşam Modu</SectionTitle>
        <p className="text-[11px] text-slate-400 leading-relaxed">
          Düzenin değişince buradan veya PT AI'ya söyleyerek değiştir: program, makrolar ve ana ekran moda uyar. Verilerin silinmez.
          {profile.lifeModeUntil ? ` Aktif mod bitişi: ${profile.lifeModeUntil}.` : ""}
        </p>
        <div className="grid grid-cols-2 gap-2">
          {Object.values(LIFE_MODES).map((m) => (
            <button key={m.id}
              onClick={() => { applyLifeMode?.({ mode: m.id, days: m.id === "ara" ? 30 : m.id === "hasta" ? 3 : null }); say(`Yaşam modu: ${m.label}`); }}
              className={`min-h-[56px] rounded-2xl border font-extrabold text-[13px] px-2 press ${modeOf(profile) === m.id ? "bg-violet-400 text-oled border-violet-400" : "bg-oled/60 border-line text-slate-300"}`}>
              {m.emoji} {m.label}
            </button>
          ))}
        </div>
      </section>

      {/* Profil */}
      <section className="card p-4 space-y-3.5">
        <SectionTitle icon={User}>Profil & Hedef</SectionTitle>
        <div className="grid grid-cols-2 gap-2.5">
          <label className="space-y-1.5">
            <span className="label">İsim</span>
            <input value={profile.name} onChange={(e) => set({ name: e.target.value })} className="field" />
          </label>
          <NumField label="Yaş" value={profile.age} onCommit={(v) => set({ age: Math.round(v) })} />
          <NumField label="Boy (cm)" value={profile.height} onCommit={(v) => set({ height: Math.round(v) })} />
          <NumField label="Hedef Kilo (kg)" value={profile.targetWeight} step="0.5" onCommit={(v) => set({ targetWeight: v })} />
          <NumField label="Su Hedefi (ml)" value={profile.waterGoalMl} step="250" onCommit={(v) => set({ waterGoalMl: Math.round(v) })} />
          <label className="space-y-1.5">
            <span className="label">İdman Saati</span>
            <input type="time" value={profile.gymTime} onChange={(e) => set({ gymTime: e.target.value })} className="field text-center" />
          </label>
        </div>
        <div>
          <p className="label mb-2">Mod</p>
          <div className="grid grid-cols-3 gap-2">
            {[["cut", "Cut"], ["maintain", "Koruma"], ["bulk", "Bulk"]].map(([id, label]) => (
              <button key={id} onClick={() => set({ goal: id })}
                className={`min-h-[52px] rounded-2xl border font-extrabold text-sm press ${profile.goal === id ? "bg-lime text-oled border-lime shadow-glow" : "bg-oled/60 border-line text-slate-300"}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5 text-center">
          <div className="bg-lime/[0.07] border border-lime/25 rounded-2xl p-3">
            <p className="label !text-lime">İdman Günü</p>
            <p className="font-extrabold tabular-nums mt-1">{macrosTrain.kcal} kcal</p>
            <p className="text-[11px] text-slate-400 tabular-nums">{macrosTrain.protein}g P • {macrosTrain.carb}g K • {macrosTrain.fat}g Y</p>
          </div>
          <div className="bg-oled/60 border border-line rounded-2xl p-3">
            <p className="label">Off Gün</p>
            <p className="font-extrabold tabular-nums mt-1">{macrosOff.kcal} kcal</p>
            <p className="text-[11px] text-slate-400 tabular-nums">{macrosOff.protein}g P • {macrosOff.carb}g K • {macrosOff.fat}g Y</p>
          </div>
        </div>
        <p className="text-[11px] text-slate-500 leading-relaxed">
          Makrolar kilona göre otomatik hesaplanır (Mifflin-St Jeor × aktivite). Kilo değiştikçe hedefler kendiliğinden güncellenir.
        </p>
      </section>

      {/* Kilo */}
      <section className="card p-4 space-y-3">
        <SectionTitle icon={Scale} right={<span className="text-xs font-bold text-slate-400 tabular-nums">{sortedBw.length} kayıt</span>}>
          Kilo Takibi
        </SectionTitle>
        <Sparkline points={sortedBw.slice(-20)} height={84} targetKg={Number(profile.targetWeight)} />
        <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
          <span>{sortedBw[0]?.date || "-"}</span>
          <span className="text-sky-300 font-semibold">- - hedef {profile.targetWeight} kg</span>
          <span>{sortedBw[sortedBw.length - 1]?.date || "-"}</span>
        </div>
        <div className="grid grid-cols-12 gap-2">
          <input type="number" inputMode="decimal" step="0.1" value={newKg} onChange={(e) => setNewKg(e.target.value)}
            placeholder="kg" className="field col-span-4 text-center" />
          <input type="number" inputMode="decimal" value={newWaist} onChange={(e) => setNewWaist(e.target.value)}
            placeholder="bel (cm)" className="field col-span-4 text-center" />
          <button onClick={addWeight} className="btn-primary col-span-4 !min-h-[52px]">Kaydet</button>
        </div>
        <div className={`rounded-2xl border p-3.5 text-xs leading-relaxed ${calAdvice.deltaKcal ? "bg-amber-400/[0.07] border-amber-400/30 text-amber-100" : "bg-lime/[0.06] border-lime/25 text-slate-200"}`}>
          <b className="block text-[13px] mb-0.5">Makina kalori önerisi</b>
          {calAdvice.message}
        </div>
        <div className="space-y-1.5 max-h-44 overflow-y-auto">
          {[...sortedBw].reverse().slice(0, 10).map((b) => (
            <div key={b.date} className="flex items-center justify-between bg-oled/60 border border-line rounded-xl px-3.5 py-2.5 text-xs">
              <span className="text-slate-400 font-semibold">{b.date}</span>
              <span className="font-extrabold tabular-nums">{b.kg} kg{b.waist ? ` • bel ${b.waist} cm` : ""}</span>
              <button aria-label="Kaydı sil" onClick={() => setBodyweights(bodyweights.filter((x) => x.date !== b.date))}
                className="min-w-[40px] min-h-[40px] -my-1 rounded-lg text-rose-400 flex items-center justify-center press">
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>
        <label className="flex items-center justify-between gap-3 bg-oled/60 border border-line rounded-2xl px-4 py-3 cursor-pointer">
          <span>
            <span className="block text-sm font-extrabold">Deload Haftası (%70)</span>
            <span className="block text-[11px] text-slate-400 mt-0.5">Hedef ağırlıklar otomatik %70'e düşer</span>
          </span>
          <input type="checkbox" checked={!!profile.deloadMode} onChange={(e) => set({ deloadMode: e.target.checked })}
            className="accent-lime w-6 h-6 shrink-0" />
        </label>
        <input value={profile.injuryNote || ""} onChange={(e) => set({ injuryNote: e.target.value })}
          placeholder="Ağrı / sakatlık notu (PT AI görür)" className="field" />
      </section>

      {/* Takviyeler */}
      <section className="card p-4 space-y-3">
        <SectionTitle icon={Pill}>Takviyelerim</SectionTitle>
        <div className="flex gap-2">
          <input value={suppInput} onChange={(e) => setSuppInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") addSupp(); }}
            placeholder="Örn: D3+K2, Magnezyum, Omega-3" className="field flex-1" />
          <button aria-label="Takviye ekle"
            onClick={addSupp}
            className="min-w-[52px] min-h-[52px] rounded-2xl bg-lime text-oled flex items-center justify-center press">
            <Plus size={20} />
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {supps.map((s) => (
            <span key={s} className="chip !cursor-default">
              {s}
              <button aria-label={`${s} sil`} onClick={() => set({ supplements: supps.filter((x) => x !== s) })}
                className="text-rose-400 min-w-[28px] min-h-[28px] flex items-center justify-center press">
                <Trash2 size={14} />
              </button>
            </span>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">Ana ekranda günlük işaretleme olarak çıkar.</p>
      </section>

      {/* PT AI */}
      <section className="card p-4 space-y-3">
        <SectionTitle icon={KeyRound}>PT AI (Gemini)</SectionTitle>
        <label className="block space-y-1.5">
          <span className="label">API Anahtarı</span>
          <input type="password" autoComplete="off" value={profile.apiKey || ""}
            onChange={(e) => set({ apiKey: e.target.value })}
            placeholder="Google AI Studio anahtarı" className="field" />
        </label>
        <div className="grid grid-cols-2 gap-2.5">
          <label className="space-y-1.5">
            <span className="label">Model</span>
            <input value={profile.aiModel || ""} onChange={(e) => set({ aiModel: e.target.value })} className="field !text-xs" />
          </label>
          <label className="space-y-1.5">
            <span className="label">Fallback Model</span>
            <input value={profile.aiFallbackModel || ""} onChange={(e) => set({ aiFallbackModel: e.target.value })} className="field !text-xs" />
          </label>
        </div>
        <button onClick={testAI} disabled={testing} className="btn-ghost w-full disabled:opacity-50">
          {testing ? "Test ediliyor…" : "Bağlantıyı Test Et"}
        </button>
        <p className="text-[11px] text-slate-500 leading-relaxed">
          Anahtar sadece bu cihazda saklanır; yedek dosyasına girmez. Model hata verirse (kota/yok/yoğun)
          uygulama otomatik olarak fallback zincirindeki diğer modellere geçer.
        </p>
      </section>

      {/* Bildirim / DND / konum */}
      <section className="card p-4 space-y-3">
        <SectionTitle icon={ShieldCheck}>Bildirimler & {profile.gymName}</SectionTitle>
        <div className="grid grid-cols-2 gap-2.5">
          <label className="space-y-1.5">
            <span className="label">Akşam Check-in</span>
            <input type="time" value={profile.checkinTime} onChange={(e) => set({ checkinTime: e.target.value })} className="field text-center" />
          </label>
          <label className="space-y-1.5">
            <span className="label">Gece Hazırlık</span>
            <input type="time" value={profile.nightPrepTime} onChange={(e) => set({ nightPrepTime: e.target.value })} className="field text-center" />
          </label>
        </div>
        <label className="block space-y-1.5">
          <span className="label">Ders Bitiş Hatırlatması (öğrenci modu)</span>
          <input type="time" value={profile.classEndTime || ""} onChange={(e) => set({ classEndTime: e.target.value })} className="field text-center" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={enableAuto} className="btn-ghost">
            <Bell size={16} className="text-sky-300" /> İzin & Alarm Kur
          </button>
          <button onClick={testGeo} className="btn-ghost">
            <MapPin size={16} className="text-lime" /> Konum Testi
          </button>
          <button onClick={async () => {
            const r = await setSilentMode(true);
            say(r.ok ? "Rahatsız etme açıldı (idman modu)." : "DND izni gerekli: telefon ayarlarından uygulamaya 'Rahatsız etme erişimi' ver.", !!r.ok);
          }} className="btn-ghost">
            <MoonStar size={16} className="text-violet-300" /> İdman DND Aç
          </button>
          <button onClick={async () => {
            const r = await setSilentMode(false);
            say(r.ok ? "Rahatsız etme kapatıldı." : "DND kapatılamadı.", !!r.ok);
          }} className="btn-ghost">
            DND Kapat
          </button>
        </div>
        <button onClick={() => testAlarmIn10Sec().then(() => say("10 saniye sonra test bildirimi gelecek.")).catch(() => say("Bildirim izni yok; önce 'İzin & Alarm Kur'a bas.", false))}
          className="btn-ghost w-full">
          10 Saniye Sonra Alarm Testi
        </button>
      </section>

      {/* Yedek */}
      <section className="card p-4 space-y-3">
        <SectionTitle icon={Download}>Yedek</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => Promise.resolve(exportBackup()).catch((e) => say(`Yedek alınamadı: ${e.message || e}`, false))} className="btn-ghost">
            <Download size={17} className="text-lime" /> JSON Yedek Al
          </button>
          <label className="btn-ghost cursor-pointer">
            <Upload size={17} className="text-sky-300" /> JSON Yükle
            <input type="file" accept=".json,application/json,text/plain,*/*" onChange={onImport} className="hidden" />
          </label>
        </div>
        <p className="text-[11px] text-slate-500 leading-relaxed">
          Yedek: profil (API anahtarı hariç), program, idman geçmişi, kilolar, BİM listesi, günlük kayıtlar ve KYK menü/uyum.
          Telefon değişiminde veya uygulama silinmeden önce yedek al.
        </p>
      </section>

      <p className="text-center text-[11px] text-slate-600">Efe Spor Takip v4.5 • Makina Modu • {profile.gymName} {profile.gymOpen}-{profile.gymClose} • Pazar kapalı</p>
    </div>
  );
}
