/**
 * LLM selection with automatic failover.
 * Free tiers rate-limit, and the live link must keep working while nobody is watching, so every model call
 * (each STEP of the agent loop) tries the primary model and, if the call fails, transparently retries on the fallback.
 * Failing over per step is safe: no tool has executed yet for that step, so nothing is repeated.
 * A short circuit-breaker skips a primary that just failed, instead of paying for a failing call every step.
 */
import { createGoogle } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { wrapLanguageModel } from "ai";
import type { LanguageModelV4, LanguageModelV4Middleware } from "@ai-sdk/provider";

export const GEMINI_MODEL = () => process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
export const GROQ_MODEL = () => process.env.GROQ_MODEL || "openai/gpt-oss-120b";

let primaryDownUntil = 0;
const BREAKER_MS = 60_000;
/** Max wait for the primary model to START responding; a slow free-tier call fails over instead of stalling the chat. */
const FIRST_RESPONSE_MS = Number(process.env.GENIE_TIMEOUT_MS ?? 15_000);

function withTimeout<T>(p: PromiseLike<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`no response within ${ms}ms`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

export interface ModelChoice {
  model: LanguageModelV4;
  names: string[];
}

function build(): { primary: LanguageModelV4 | null; fallback: LanguageModelV4 | null; pn: string; fn: string } {
  const gKey = process.env.GEMINI_API_KEY;
  const qKey = process.env.GROQ_API_KEY;
  const gemini = gKey ? createGoogle({ apiKey: gKey })(GEMINI_MODEL()) : null;
  const groq = qKey ? createGroq({ apiKey: qKey })(GROQ_MODEL()) : null;
  const groqFirst = (process.env.GENIE_PRIMARY ?? "gemini").toLowerCase() === "groq";
  const [primary, fallback] = groqFirst ? [groq, gemini] : [gemini, groq];
  const [pn, fn] = groqFirst ? [`groq:${GROQ_MODEL()}`, `gemini:${GEMINI_MODEL()}`] : [`gemini:${GEMINI_MODEL()}`, `groq:${GROQ_MODEL()}`];
  return { primary, fallback, pn, fn };
}

function isAbort(e: unknown) {
  return e instanceof Error && (e.name === "AbortError" || /aborted/i.test(e.message));
}

export const lastUsed: { model: string } = { model: "" };

export function getGenieModel(): ModelChoice {
  const { primary, fallback, pn, fn } = build();
  if (!primary && !fallback) throw new Error("No LLM configured: set GEMINI_API_KEY and/or GROQ_API_KEY");
  if (!primary || !fallback) {
    const only = (primary ?? fallback)!;
    return { model: only, names: [primary ? pn : fn] };
  }

  const middleware: LanguageModelV4Middleware = {
    specificationVersion: "v4",
    wrapGenerate: async ({ doGenerate, params }) => {
      if (Date.now() < primaryDownUntil) return fallback.doGenerate(params);
      try {
        lastUsed.model = pn;
        return await withTimeout(doGenerate(), FIRST_RESPONSE_MS);
      } catch (e) {
        if (isAbort(e)) throw e;
        primaryDownUntil = Date.now() + BREAKER_MS;
        console.warn(`[genie] ${pn} failed (${(e as Error).message?.slice(0, 120)}); failing over to ${fn}`);
        lastUsed.model = fn;
        try { return await fallback.doGenerate(params); } catch { lastUsed.model = pn; return await doGenerate(); }
      }
    },
    wrapStream: async ({ doStream, params }) => {
      if (Date.now() < primaryDownUntil) { lastUsed.model = fn; return fallback.doStream(params); }
      try {
        lastUsed.model = pn;
        return await withTimeout(doStream(), FIRST_RESPONSE_MS);
      } catch (e) {
        if (isAbort(e)) throw e;
        primaryDownUntil = Date.now() + BREAKER_MS;
        console.warn(`[genie] ${pn} failed (${(e as Error).message?.slice(0, 120)}); failing over to ${fn}`);
        lastUsed.model = fn;
        try { return await fallback.doStream(params); } catch { lastUsed.model = pn; return await doStream(); }
      }
    },
  };
  return { model: wrapLanguageModel({ model: primary, middleware }), names: [pn, fn] };
}
