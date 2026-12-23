"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type VoiceLang = "en-IN" | "hi-IN" | "en-US";
export const VOICE_LANGS: { value: VoiceLang; label: string }[] = [
  { value: "en-IN", label: "English (India)" },
  { value: "hi-IN", label: "हिन्दी / Hinglish" },
  { value: "en-US", label: "English (US)" },
];

/** Strip markdown so the speech engine does not read asterisks and bullets aloud. */
export function speakable(md: string): string {
  return md.replace(/[*_`#>|]/g, "").replace(/^\s*[-•]\s+/gm, "").replace(/\s+/g, " ").trim();
}

const ERRORS: Record<string, string> = {
  "not-allowed": "Microphone is blocked. Click the 🔒 icon in the address bar and allow the microphone, then try again.",
  "service-not-allowed": "This browser does not allow speech recognition here. Try Chrome or Edge.",
  "no-speech": "I didn't hear anything. Speak right after tapping the mic.",
  "audio-capture": "No microphone found. Plug one in or pick another input in your system settings.",
  network: "The browser's speech service could not be reached. Chrome and Edge need internet for voice.",
  "language-not-supported": "That language is not supported by this browser.",
};

const SILENCE_MS = 2200;

/**
 * Browser-native voice (Web Speech API): no key, no cost. Voice only produces TEXT for the message box, so it goes
 * through the same consent gate as typing, and the user can read and fix the words before sending (recognition of
 * Indian accents and Hinglish is imperfect, so we never auto-send unless the user opts in).
 * Hides itself where unsupported (Firefox).
 */
export function useVoice(onText: (text: string, final: boolean) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const [lang, setLangState] = useState<VoiceLang>("en-IN");
  const [speakReplies, setSpeakReplies] = useState(false);
  const rec = useRef<any>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cb = useRef(onText);
  cb.current = onText;

  useEffect(() => {
    setSupported(!!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition));
    const saved = localStorage.getItem("tg_voice_lang") as VoiceLang | null;
    if (saved && VOICE_LANGS.some((l) => l.value === saved)) setLangState(saved);
    return () => { try { rec.current?.abort(); } catch { /* */ } window.speechSynthesis?.cancel(); if (timer.current) clearTimeout(timer.current); };
  }, []);

  const setLang = (l: VoiceLang) => { setLangState(l); localStorage.setItem("tg_voice_lang", l); };

  const stop = useCallback(() => { try { rec.current?.stop(); } catch { /* */ } }, []);

  const start = useCallback(() => {
    const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Ctor) return;
    setError("");
    window.speechSynthesis?.cancel(); // never listen to ourselves
    const r = new Ctor();
    r.lang = lang; r.interimResults = true; r.continuous = true; r.maxAlternatives = 3;
    let finals = "";
    const rearm = () => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => { try { r.stop(); } catch { /* */ } }, SILENCE_MS); };

    r.onstart = () => { setListening(true); rearm(); };
    r.onresult = (e: any) => {
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        // pick the alternative the engine is most confident about
        let best = e.results[i][0];
        for (let a = 1; a < e.results[i].length; a++) if (e.results[i][a].confidence > best.confidence) best = e.results[i][a];
        if (e.results[i].isFinal) finals += (finals ? " " : "") + best.transcript.trim(); else live += best.transcript;
      }
      cb.current((finals + " " + live).trim(), false);
      rearm();
    };
    r.onerror = (e: any) => {
      if (e.error !== "aborted") setError(ERRORS[e.error] ?? `Voice error: ${e.error}`);
    };
    r.onend = () => {
      if (timer.current) clearTimeout(timer.current);
      setListening(false);
      if (finals.trim()) cb.current(finals.trim(), true);
    };
    rec.current = r;
    try { r.start(); } catch { setListening(false); setError("Could not start the microphone. Try again."); }
  }, [lang]);

  const speak = useCallback((text: string) => {
    if (!speakReplies || !window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(speakable(text).slice(0, 600));
    u.lang = lang === "hi-IN" ? "hi-IN" : lang; u.rate = 1.02;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  }, [speakReplies, lang]);

  return { supported, listening, error, lang, setLang, speakReplies, setSpeakReplies, start, stop, speak };
}
