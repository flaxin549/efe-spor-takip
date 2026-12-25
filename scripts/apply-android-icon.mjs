// Capacitor hook'u (capacitor:sync:after / capacitor:copy:after):
// workflow dosyası değişmeden adaptive icon'u APK'ya sokar.
// assets/android-res/** -> android/app/src/main/res/** kopyalar
// (foreground PNG'ler + siyah adaptive arka plan rengi).
import { cpSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "assets", "android-res");
const dst = join(root, "android", "app", "src", "main", "res");
if (!existsSync(dst)) {
  console.log("[ikon] android/ yok, atlandı");
  process.exit(0);
}
cpSync(src, dst, { recursive: true, force: true });
console.log("[ikon] adaptive icon res/ altına kopyalandı");
