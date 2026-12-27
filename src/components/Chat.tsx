"use client";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useEffect, useMemo, useRef, useState } from "react";
import { Mic, Send, Sparkles, Square } from "lucide-react";
import { Markdown } from "./Markdown";
import { OrderTracker } from "./OrderTracker";
import { ToolTrace } from "./ToolTrace";
import { useVoice, VOICE_LANGS, type VoiceLang } from "./useVoice";
import type { Cart, UserProfile } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
const CART_TOOLS = new Set(["add_to_cart", "remove_from_cart", "clear_cart", "view_cart"]);

const SUGGESTIONS = [
  "Something spicy under ₹300 that arrives in 30 minutes",
  "A light lunch, nothing heavy",
  "Kuch meetha chahiye, 150 ke andar",
  "Order my usual",
];

export function Chat({ user, onCart, onTurnEnd, onOrderChange, prompt }: {
  user: UserProfile; onCart: (c: Cart) => void; onTurnEnd: () => void; onOrderChange: () => void;
  /** A message another part of the app wants Genie to receive (e.g. "Checkout" from the cart); `n` makes repeats distinct. */
  prompt?: { text: string; n: number } | null;
}) {
  const transport = useMemo(() => new DefaultChatTransport({ api: "/api/chat" }), []);
  const { messages, sendMessage, status, stop, error, regenerate } = useChat({ transport });
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const seen = useRef(new Set<string>());
  const prevStatus = useRef(status);
  const busy = status === "submitted" || status === "streaming";
  const baseInput = useRef("");
  const taRef = useRef<HTMLTextAreaElement>(null);
  // grow the box with its content (typed or dictated) up to ~6 lines, then scroll inside it
  useEffect(() => {
    const el = taRef.current; if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight + (el.offsetHeight - el.clientHeight), 168) + "px";
  }, [input]);
  const [autoSend, setAutoSend] = useState(false);
  const voice = useVoice((text, final) => {
    const joined = (baseInput.current ? baseInput.current + " " : "") + text;
    if (final && autoSend) { setInput(""); void sendMessage({ text: joined }); } else setInput(joined);
  });
  const lastPrompt = useRef(0);
  useEffect(() => {
    if (prompt && prompt.n !== lastPrompt.current && !busy) { lastPrompt.current = prompt.n; void sendMessage({ text: prompt.text }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prompt]);

  // Live cart: any cart tool result updates the cart panel the moment it arrives (mid-stream).
  useEffect(() => {
    for (const m of messages) {
      if (m.role !== "assistant") continue;
      for (const p of m.parts as any[]) {
        const name = String(p.type).replace(/^tool-/, "");
        if (p.state === "output-available" && CART_TOOLS.has(name) && p.output?.ok === true && !seen.current.has(p.toolCallId)) {
          seen.current.add(p.toolCallId);
          onCart(p.output as Cart);
        }
      }
    }
  }, [messages, onCart]);

  useEffect(() => {
    if (prevStatus.current !== status && (status === "ready" || status === "error")) onTurnEnd();
    prevStatus.current = status;
  }, [status, onTurnEnd]);

  // Read the finished reply aloud when the user turned that on (voice only changes how text goes in/out).
  useEffect(() => {
    if (prevStatus.current === "streaming" && status === "ready") {
      const last = [...messages].reverse().find((m) => m.role === "assistant");
      const text = (last?.parts as any[] | undefined)?.filter((p) => p.type === "text").map((p) => p.text).join(" ");
      if (text) voice.speak(text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, status]);

  function send(text: string) {
    const t = text.trim();
    if (!t || busy) return;
    setInput("");
    void sendMessage({ text: t });
  }

  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
  const lastHasText = !!lastAssistant && (lastAssistant.parts as any[]).some((p) => p.type === "text" && p.text) && messages[messages.length - 1]?.role === "assistant";
  const meta = (lastAssistant as any)?.metadata as { model?: string; usage?: { inputTokens?: number; outputTokens?: number } } | undefined;

  return (
    <section aria-label="Chat with Genie" className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-stone-200 bg-white">
      <div className="flex items-center gap-3 border-b border-stone-100 px-4 py-3">
        <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand text-white"><Sparkles className="h-[18px] w-[18px]" /></span>
        <div><p className="text-sm font-semibold leading-tight">Genie</p><p className="flex items-center gap-1.5 text-xs text-stone-500"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />AI ordering assistant · every action is shown</p></div>
      </div>
      <div className="scroll-thin min-h-0 flex-1 space-y-4 overflow-y-auto p-4" role="log" aria-live="polite">
        {messages.length === 0 && (
          <div className="mx-auto max-w-md py-8 text-center">
            <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-brand-soft text-brand"><Sparkles className="h-7 w-7" /></span>
            <h2 className="text-xl font-bold tracking-tight">Hi {user.name.split(" ")[0]}, what are you craving?</h2>
            <p className="mt-1 text-sm text-stone-500">I know you're {user.diet === "nonveg" ? "non-veg" : user.diet}{user.allergens.length ? ` and allergic to ${user.allergens.join(", ").replace("_", " ")}` : ""}. I'll keep every dish safe for you.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)} className="press rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-sm text-stone-700 transition hover:border-stone-900 hover:bg-stone-50">{s}</button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className={`anim-fade-up ${m.role === "user" ? "flex justify-end" : "flex justify-start"}`}>
            <div className={m.role === "user" ? "max-w-[85%] rounded-2xl rounded-br-md bg-stone-900 px-4 py-2.5 text-sm text-white" : "w-full max-w-[95%] space-y-1"}>
              {(m.parts as any[]).map((p, i) => {
                if (p.type === "text") {
                  if (!p.text) return null;
                  return m.role === "user"
                    ? <span key={i} className="whitespace-pre-wrap">{p.text}</span>
                    : <div key={i} className="inline-block max-w-full rounded-2xl rounded-bl-md bg-stone-100 px-4 py-2.5 text-sm"><Markdown text={p.text} /></div>;
                }
                if (String(p.type).startsWith("tool-") || p.type === "dynamic-tool") {
                  const name = String(p.type).replace(/^tool-/, "");
                  return (
                    <div key={p.toolCallId ?? i}>
                      <ToolTrace part={p} />
                      {name === "place_order" && p.state === "output-available" && p.output?.ok === true && (
                        <div className="my-2"><OrderTracker orderId={p.output.order_id} initial={p.output} onChange={onOrderChange} /></div>
                      )}
                    </div>
                  );
                }
                return null;
              })}
            </div>
          </div>
        ))}

        {busy && !lastHasText && (
          <div className="flex justify-start"><div className="typing rounded-2xl rounded-bl-md bg-stone-100 px-4 py-3 text-stone-500" aria-label="Genie is thinking"><span /><span /><span /></div></div>
        )}
        {error && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
            <span>{error.message?.includes("429") || /slow down/i.test(error.message) ? "You're going a bit fast. Wait a few seconds and try again." : /503|database|fetch failed|network/i.test(error.message) ? "Genie could not reach the server for a moment. Please try again." : "Something went wrong reaching Genie."}</span>
            <button onClick={() => regenerate()} className="rounded-lg border border-red-300 px-3 py-1 font-medium hover:bg-red-100">Retry</button>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="border-t border-stone-200 p-3">
        <div className="flex items-end gap-2">
          <textarea
            ref={taRef} value={input} onChange={(e) => setInput(e.target.value)} rows={1} maxLength={2000} aria-label="Message Genie"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
            placeholder={busy ? "Genie is working…" : "Tell Genie what you feel like…"}
            className="scroll-thin min-w-0 max-h-[168px] min-h-[44px] flex-1 resize-none overflow-y-auto rounded-xl border border-stone-300 bg-white px-3.5 py-[11px] text-[15px] leading-6 text-stone-900 outline-none transition-colors placeholder:text-stone-400 focus:border-brand"
          />
          {voice.supported && (
            <button type="button" onClick={() => { if (voice.listening) voice.stop(); else { baseInput.current = input.trim(); voice.start(); } }}
              aria-pressed={voice.listening} aria-label={voice.listening ? "Stop listening" : "Speak your order"} title={voice.listening ? "Stop" : "Speak"}
              className={`press grid h-11 w-11 shrink-0 place-items-center rounded-lg border transition ${voice.listening ? "mic-live border-red-400 bg-red-50 text-red-600" : "border-stone-300 text-stone-700 hover:border-stone-900"}`}>{voice.listening ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-[18px] w-[18px]" />}</button>
          )}
          {busy
            ? <button type="button" onClick={() => stop()} className="press h-11 rounded-lg border border-stone-300 px-4 text-sm font-medium transition hover:bg-stone-100">Stop</button>
            : <button disabled={!input.trim()} className="press inline-flex h-11 items-center gap-2 rounded-lg bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50">Send<Send className="h-4 w-4" /></button>}
        </div>
        {voice.supported && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone-500">
            <label className="flex items-center gap-1"><Mic className="h-3 w-3" />Voice language
              <select value={voice.lang} onChange={(e) => voice.setLang(e.target.value as VoiceLang)} className="rounded border border-stone-300 bg-white px-1 py-0.5">
                {VOICE_LANGS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={autoSend} onChange={(e) => setAutoSend(e.target.checked)} /> Send when I stop talking</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={voice.speakReplies} onChange={(e) => voice.setSpeakReplies(e.target.checked)} /> Read replies aloud</label>
            {voice.listening && <span className="font-medium text-red-600">● Listening… speak now, I stop after a short pause</span>}
          </div>
        )}
        {voice.error && <p role="alert" className="mt-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{voice.error}</p>}
        {meta?.model && <p className="mt-1.5 text-right text-[11px] text-stone-400">{meta.model} · {((meta.usage?.inputTokens ?? 0) + (meta.usage?.outputTokens ?? 0)).toLocaleString()} tokens last turn</p>}
      </form>
    </section>
  );
}
