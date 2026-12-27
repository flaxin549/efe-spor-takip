/// Sesli PT AI: Web Speech API (Türkçe). Destek yoksa zarif düşüş.
export function sttSupported() {
  return typeof window !== "undefined" && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}
export function ttsSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}
export function listenOnce({ onResult, onError, onEnd }) {
  if (!sttSupported()) { onError?.("Bu cihazda ses tanıma desteklenmiyor."); return null; }
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const rec = new Rec();
  rec.lang = "tr-TR";
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  rec.onresult = (e) => onResult?.(e.results?.[0]?.[0]?.transcript || "");
  rec.onerror = (e) => onError?.(e.error === "not-allowed" ? "Mikrofon izni verilmedi." : "Ses anlaşılamadı, tekrar dene.");
  rec.onend = () => onEnd?.();
  try { rec.start(); } catch { onError?.("Mikrofon başlatılamadı."); onEnd?.(); return null; }
  return rec;
}
export function speak(text) {
  if (!ttsSupported() || !text) return;
  window.speechSynthesis.cancel();
  const clean = text.replace(/[*#`_>]/g, "").slice(0, 600);
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = "tr-TR";
  u.rate = 1.02;
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang?.startsWith("tr"));
  if (voice) u.voice = voice;
  window.speechSynthesis.speak(u);
}
export function stopSpeaking() {
  if (ttsSupported()) window.speechSynthesis.cancel();
}
