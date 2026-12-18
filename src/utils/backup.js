import { Capacitor, registerPlugin } from "@capacitor/core";

/// Native Android Download klasoru eklentisi (ek npm paketi gerektirmez)
const BackupPlugin = registerPlugin("BackupPlugin");

export async function exportBackupFile(data) {
  const json = JSON.stringify(data, null, 2);
  const filename = `efe-spor-yedek-${new Date().toISOString().slice(0, 10)}.json`;

  if (Capacitor.isNativePlatform()) {
    try {
      const res = await BackupPlugin.saveJson({ filename, content: json });
      alert(`Yedek kaydedildi!\nDosyalar > ${res?.path || "Download/" + filename}`);
      return;
    } catch (err) {
      try {
        await navigator.clipboard?.writeText(json);
        alert(`Dosya hatası: ${err?.message || err}\nYedek panoya kopyalandı.`);
      } catch {
        alert(`Yedek alınamadı: ${err?.message || err}`);
      }
      return;
    }
  }

  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
