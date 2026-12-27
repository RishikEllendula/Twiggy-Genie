/** Arrival alerts: a short two-note chime (Web Audio, no asset needed), a desktop notification if allowed, and a title flash. */
let ctx: AudioContext | null = null;
const alerted = new Set<string>();

export function unlockAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
  } catch { /* audio is optional */ }
}

export function askNotifyPermission() {
  try { if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission(); } catch { /* optional */ }
}

export const soundOn = () => { try { return localStorage.getItem("tg_sound") !== "off"; } catch { return true; } };
export const setSound = (on: boolean) => { try { localStorage.setItem("tg_sound", on ? "on" : "off"); } catch { /* optional */ } };

export function chime(kind: "pickup" | "arrived" = "arrived") {
  if (!soundOn()) return;
  try {
    unlockAudio();
    if (!ctx) return;
    const notes = kind === "arrived" ? [660, 880, 1175, 880, 1175] : [660, 880];
    const t0 = ctx.currentTime + 0.02;
    notes.forEach((f, i) => {
      const o = ctx!.createOscillator(); const g = ctx!.createGain();
      o.type = "sine"; o.frequency.value = f;
      const t = t0 + i * 0.18;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      o.connect(g).connect(ctx!.destination); o.start(t); o.stop(t + 0.34);
    });
  } catch { /* audio is optional */ }
}

/** Fire once per (order, event) even if two trackers are mounted for the same order. Returns false if already alerted. */
export function alertOnce(key: string, title: string, body: string, kind: "pickup" | "arrived") {
  if (alerted.has(key)) return false;
  alerted.add(key);
  chime(kind);
  try { if ("Notification" in window && Notification.permission === "granted") new Notification(title, { body, tag: key }); } catch { /* optional */ }
  if (typeof document !== "undefined" && document.hidden) {
    const orig = document.title; let on = true;
    const t = setInterval(() => { document.title = on ? `🛵 ${title}` : orig; on = !on; if (!document.hidden) { clearInterval(t); document.title = orig; } }, 900);
  }
  return true;
}
