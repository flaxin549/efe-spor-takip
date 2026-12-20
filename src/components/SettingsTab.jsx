import { useState } from "react";
import { Bell, MapPin, Download, Upload, KeyRound, ShieldCheck, Scale, Pill, Plus, Trash2 } from "lucide-react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip } from "recharts";
import { requestAllPermissions, scheduleDailyCheckins, testAlarmIn10Sec, checkGymProximity } from "../utils/automation";
import { askPTAI } from "../utils/gemini";
import { setSilentMode } from "../utils/dnd";

export default function SettingsTab({ profile, setProfile, bodyweights, setBodyweights, exportBackup, importBackup }) {
  const [status, setStatus] = useState("");
  const [newKg, setNewKg] = useState(profile.weight);
  const [newWaist, setNewWaist] = useState("");
  const [suppInput, setSuppInput] = useState("");
  const supps = profile.supplements || ["Kreatin (5g)"];

  const addSupp = () => {
    if (!suppInput.trim()) return;
    setProfile({ ...profile, supplements: [...supps, suppInput.trim()] });
    setSuppInput("");
  };
  const delSupp = (name) => setProfile({ ...profile, supplements: supps.filter((x) => x !== name) });

  const addWeight = () => {
    const kg = parseFloat(newKg);
    if (isNaN(kg)) return;
    setBodyweights([...bodyweights, { date: new Date().toISOString().slice(0, 10), kg, waist: parseFloat(newWaist) || 0 }]);
    setProfile({ ...profile, weight: kg });
    setNewWaist(""); setStatus(`Kilo güncellendi: ${kg} kg`);
  };

  const testAI = async () => {
    setStatus("PT AI bağlantısı test ediliyor...");
    try {
      const r = await askPTAI({ apiKey: profile.apiKey, model: profile.aiModel, fallbackModel: profile.aiFallbackModel, prompt: "Sadece 'PT AI hazır!' yaz." });
      setStatus(`Başarılı: ${r.slice(0, 50)}`);
    } catch (e) { setStatus(`Hata: ${e.message}`); }
  };

  const enableAuto = async () => {
    const res = await requestAllPermissions();
    await scheduleDailyCheckins(profile.checkinTime, profile.nightPrepTime, profile.classEndTime);
    setStatus(`Bildirim: ${res.notifications ? "OK" : "Red"}, Konum: ${res.location ? "OK" : "Red"}. Alarmlar kuruldu.`);
  };

  const testGeo = async () => {
    try {
      const g = await checkGymProximity(profile);
      setStatus(`TRAIN HUB uzaklık: ${g.distance}m (${g.inside ? "İÇERİDESİN" : "Dışarıdasın"})`);
    } catch (e) { setStatus(`Konum hatası: ${e.message}`); }
  };

  const onImport = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try { await importBackup(JSON.parse(reader.result)); setStatus("Yedek yüklendi! (API anahtarı yedeğe dahil değil)"); }
      catch { setStatus("Geçersiz JSON."); }
    };
    reader.readAsText(f);
  };

  return (
    <div className="space-y-4 pb-24">
      {status && <div className="glass-lime rounded-2xl p-3 text-xs text-lime">{status}</div>}

      <div className="glass rounded-3xl p-4 space-y-2.5">
        <h3 className="font-bold text-sm flex items-center gap-2"><Pill className="w-4 h-4 text-violet-400" /> Takviyelerim (Ana Sayfada Çıkar)</h3>
        <div className="flex gap-2">
          <input value={suppInput} onChange={(e) => setSuppInput(e.target.value)} placeholder="Örn: D3+K2, Magnezyum, Omega-3" className="flex-1 bg-oled border border-white/10 rounded-xl px-3 py-2 text-xs" />
          <button onClick={addSupp} className="px-3 bg-lime text-oled rounded-xl font-bold"><Plus className="w-4 h-4" /></button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {supps.map((s) => (
            <span key={s} className="text-xs bg-card2 border border-white/10 px-2.5 py-1 rounded-xl flex items-center gap-1.5">
              {s} <button onClick={() => delSupp(s)} className="text-rose-400"><Trash2 className="w-3 h-3" /></button>
            </span>
          ))}
        </div>
      </div>

      <div className="glass rounded-3xl p-4 space-y-3">
        <h3 className="font-bold text-sm flex items-center gap-2"><KeyRound className="w-4 h-4 text-lime" /> PT AI (Gemini API)</h3>
        <input type="password" value={profile.apiKey} onChange={(e) => setProfile({ ...profile, apiKey: e.target.value })} placeholder="Google AI Studio API Anahtarı" className="w-full bg-oled border border-white/10 rounded-xl px-3 py-2 text-xs" />
        <div className="grid grid-cols-2 gap-2">
          <input value={profile.aiModel} onChange={(e) => setProfile({ ...profile, aiModel: e.target.value })} className="bg-oled border border-white/10 rounded-xl px-3 py-2 text-xs" />
          <input value={profile.aiFallbackModel} onChange={(e) => setProfile({ ...profile, aiFallbackModel: e.target.value })} className="bg-oled border border-white/10 rounded-xl px-3 py-2 text-xs" />
        </div>
        <button onClick={testAI} className="w-full bg-lime/20 border border-lime/40 text-lime font-semibold py-2 rounded-xl text-xs">API Bağlantısını Test Et</button>
      </div>

      <div className="glass rounded-3xl p-4 space-y-3">
        <h3 className="font-bold text-sm flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-sky-400" /> Otomasyon & TRAIN HUB GYM</h3>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <label className="space-y-1"><span className="text-slate-400">Check-in</span><input type="time" value={profile.checkinTime} onChange={(e) => setProfile({ ...profile, checkinTime: e.target.value })} className="w-full bg-oled border border-white/10 rounded-xl px-2 py-1.5" /></label>
          <label className="space-y-1"><span className="text-slate-400">Gece Hazırlık</span><input type="time" value={profile.nightPrepTime} onChange={(e) => setProfile({ ...profile, nightPrepTime: e.target.value })} className="w-full bg-oled border border-white/10 rounded-xl px-2 py-1.5" /></label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={enableAuto} className="bg-sky-500/20 text-sky-300 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1"><Bell className="w-3.5 h-3.5" /> İzin & Alarm Kur</button>
          <button onClick={testGeo} className="bg-card2 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1"><MapPin className="w-3.5 h-3.5 text-lime" /> Konum Test</button>
        </div>
        <label className="block text-xs space-y-1"><span className="text-slate-400">Ders bitiş hatırlatması (öğrenci modu)</span>
          <input type="time" value={profile.classEndTime || ""} onChange={(e) => setProfile({ ...profile, classEndTime: e.target.value })} className="w-full bg-oled border border-white/10 rounded-xl px-2 py-1.5" /></label>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={async () => { const r = await setSilentMode(true); setStatus(r.ok ? "Rahatsız etme açıldı (idman modu)." : "DND izni gerekli: " + (r.reason || "")); }} className="bg-card2 py-2 rounded-xl text-xs font-semibold">İdman DND Aç</button>
          <button onClick={async () => { const r = await setSilentMode(false); setStatus(r.ok ? "Rahatsız etme kapatıldı." : "DND kapatılamadı."); }} className="bg-card2 py-2 rounded-xl text-xs font-semibold">DND Kapat</button>
        </div>
        <button onClick={() => testAlarmIn10Sec().then(() => setStatus("10 sn sonra test alarmı çalacak!"))} className="w-full bg-card2 py-2 rounded-xl text-xs text-slate-300">10 Saniye Sonra Alarm Testi</button>
      </div>

      <div className="glass rounded-3xl p-4 space-y-3">
        <h3 className="font-bold text-sm flex items-center gap-2"><Scale className="w-4 h-4 text-amber-400" /> Kilo & Deload</h3>
        <div className="h-32">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={bodyweights}>
              <XAxis dataKey="date" hide /><YAxis domain={["dataMin - 1", "dataMax + 1"]} tick={{ fontSize: 10, fill: "#94a3b8" }} width={28} />
              <Tooltip contentStyle={{ background: "#121722", border: "1px solid #334155", fontSize: 12 }} />
              <Line type="monotone" dataKey="kg" stroke="#A3E635" strokeWidth={2.5} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="grid grid-cols-12 gap-2">
          <input type="number" value={newKg} onChange={(e) => setNewKg(e.target.value)} className="col-span-4 bg-oled border border-white/10 rounded-xl px-2 py-2 text-xs text-center" />
          <input type="number" value={newWaist} onChange={(e) => setNewWaist(e.target.value)} className="col-span-4 bg-oled border border-white/10 rounded-xl px-2 py-2 text-xs text-center" placeholder="bel cm" />
          <button onClick={addWeight} className="col-span-4 bg-lime text-oled font-bold rounded-xl text-xs">Kaydet</button>
        </div>
        <label className="flex items-center justify-between text-xs pt-1">
          <span>Deload Haftası (%70)</span>
          <input type="checkbox" checked={profile.deloadMode} onChange={(e) => setProfile({ ...profile, deloadMode: e.target.checked })} className="accent-lime w-4 h-4" />
        </label>
        <input value={profile.injuryNote} onChange={(e) => setProfile({ ...profile, injuryNote: e.target.value })} placeholder="Ağrı/sakatlık notu" className="w-full bg-oled border border-white/10 rounded-xl px-3 py-2 text-xs" />
      </div>

      <div className="glass rounded-3xl p-4 grid grid-cols-2 gap-2">
        <button onClick={exportBackup} className="bg-card2 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5"><Download className="w-4 h-4 text-lime" /> JSON Yedek Al</button>
        <label className="bg-card2 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
          <Upload className="w-4 h-4 text-sky-400" /> JSON Yükle<input type="file" accept=".json,application/json,text/plain,*/*" onChange={onImport} className="hidden" />
        </label>
      </div>
    </div>
  );
}
