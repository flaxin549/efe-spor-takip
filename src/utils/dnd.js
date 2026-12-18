import { registerPlugin } from "@capacitor/core";
export const DndPlugin = registerPlugin("DndPlugin");

export async function setSilentMode(enable = true) {
  try {
    return await DndPlugin.setDnd({ enable });
  } catch {
    return { ok: false, reason: "DND izni veya Android köprüsü eksik" };
  }
}
