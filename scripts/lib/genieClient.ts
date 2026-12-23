/**
 * Minimal client for POST /api/chat: sends UIMessages, parses the UI message stream, and rebuilds the assistant
 * UIMessage (text + tool parts) so the next turn can replay full history, exactly as the browser's useChat does.
 */
export interface ToolCallRecord { name: string; input: unknown; output: unknown; ms: number }
export interface TurnResult {
  message: { id: string; role: "assistant"; parts: any[] };
  text: string;
  toolCalls: ToolCallRecord[];
  steps: number;
  latencyMs: number;
  usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
  model?: string;
  error?: string;
  httpStatus: number;
}

export class GenieChat {
  messages: any[] = [];
  constructor(public base: string, public token: string) {}

  async say(text: string): Promise<TurnResult> {
    this.messages.push({ id: "u" + this.messages.length, role: "user", parts: [{ type: "text", text }] });
    const t0 = Date.now();
    const res = await fetch(this.base + "/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.token}` },
      body: JSON.stringify({ messages: this.messages }),
    });
    const out: TurnResult = { message: { id: "a" + this.messages.length, role: "assistant", parts: [] }, text: "", toolCalls: [], steps: 0, latencyMs: 0, httpStatus: res.status };
    if (!res.ok || !res.body) {
      out.error = `HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`;
      out.latencyMs = Date.now() - t0;
      this.messages.pop();
      return out;
    }
    const parts = out.message.parts;
    const tools = new Map<string, { part: any; started: number }>();
    let cur: { type: "text"; text: string } | null = null;
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    const handle = (c: any) => {
      switch (c.type) {
        case "start-step": out.steps++; break;
        case "text-start": cur = { type: "text", text: "" }; parts.push(cur); break;
        case "text-delta": if (!cur) { cur = { type: "text", text: "" }; parts.push(cur); } cur.text += c.delta ?? ""; break;
        case "text-end": cur = null; break;
        case "tool-input-available": {
          const part = { type: `tool-${c.toolName}`, toolCallId: c.toolCallId, state: "input-available", input: c.input };
          parts.push(part); tools.set(c.toolCallId, { part, started: Date.now() }); cur = null; break;
        }
        case "tool-output-available": {
          const t = tools.get(c.toolCallId);
          if (t) { t.part.state = "output-available"; t.part.output = c.output; out.toolCalls.push({ name: t.part.type.slice(5), input: t.part.input, output: c.output, ms: Date.now() - t.started }); }
          break;
        }
        case "tool-output-error": {
          const t = tools.get(c.toolCallId);
          if (t) { t.part.state = "output-error"; t.part.errorText = c.errorText; out.toolCalls.push({ name: t.part.type.slice(5), input: t.part.input, output: { ok: false, error: { code: "TOOL_EXCEPTION", message: c.errorText } }, ms: Date.now() - t.started }); }
          break;
        }
        case "error": out.error = c.errorText ?? "stream error"; break;
        case "finish": if (c.messageMetadata?.usage) out.usage = c.messageMetadata.usage; if (c.messageMetadata?.model) out.model = c.messageMetadata.model; break;
      }
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const block = buf.slice(0, i); buf = buf.slice(i + 2);
        for (const line of block.split("\n")) {
          if (!line.startsWith("data:")) continue;
          const d = line.slice(5).trim();
          if (!d || d === "[DONE]") continue;
          try { handle(JSON.parse(d)); } catch { /* ignore malformed */ }
        }
      }
    }
    out.text = parts.filter((p) => p.type === "text").map((p) => p.text).join("").trim();
    out.latencyMs = Date.now() - t0;
    // Drop unfinished tool parts so replayed history stays valid
    out.message.parts = parts.filter((p) => !String(p.type).startsWith("tool-") || p.state === "output-available" || p.state === "output-error");
    this.messages.push(out.message);
    return out;
  }
}

export async function evalToken(base: string, profile: Record<string, unknown>): Promise<string> {
  const r = await fetch(base + "/api/eval/token", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(profile) });
  const j = await r.json();
  if (!j.token) throw new Error("token failed: " + JSON.stringify(j));
  return j.token;
}
