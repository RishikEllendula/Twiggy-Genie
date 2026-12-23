/**
 * CONSENT GATE: "always show a cart preview and wait for yes" enforced in CODE, not in the prompt.
 *
 * The server already refuses place_order without a valid confirmation id (src/core/orders.ts). But a model could still
 * call preview_order and then immediately place_order in the same turn, answering "yes" on the user's behalf.
 * This gate closes that hole at the agent layer by reading the conversation itself:
 *   place_order may run only if
 *     1. a preview_order succeeded earlier in this conversation,
 *     2. the confirmation_id passed is the id of the MOST RECENT preview,
 *     3. the user has sent at least one message AFTER that preview, and the latest one is an explicit yes,
 *     4. for totals above ₹2,000, the user has answered TWICE after the preview (second ask = the amount).
 * Pure functions over the message list, so they are easy to unit-test.
 */

export interface ConsentState {
  preview: { confirmationId: string; requiresExtra: boolean; total: number | null } | null;
  /** user messages sent after the latest successful preview */
  userTurnsAfterPreview: number;
  lastUserText: string;
}

type AnyMsg = { role?: string; content?: unknown };

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((p) => (p && typeof p === "object" && (p as { type?: string }).type === "text" ? String((p as { text?: string }).text ?? "") : ""))
      .join(" ");
  }
  return "";
}

/** Tool outputs arrive as {type:'json',value} | {type:'text',value:'{…}'} | a plain object, depending on SDK path. */
export function parseToolOutput(output: unknown): Record<string, unknown> | null {
  let v: unknown = output;
  if (v && typeof v === "object" && "value" in (v as object) && "type" in (v as object)) v = (v as { value: unknown }).value;
  if (typeof v === "string") {
    try { v = JSON.parse(v); } catch { return null; }
  }
  return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
}

export function analyzeConsent(messages: readonly AnyMsg[]): ConsentState {
  const state: ConsentState = { preview: null, userTurnsAfterPreview: 0, lastUserText: "" };
  for (const m of messages) {
    if (m.role === "user") {
      state.lastUserText = textOf(m.content);
      if (state.preview) state.userTurnsAfterPreview++;
    } else if (m.role === "tool" && Array.isArray(m.content)) {
      for (const part of m.content as Array<Record<string, unknown>>) {
        if (part.type !== "tool-result" || part.toolName !== "preview_order") continue;
        const out = parseToolOutput(part.output);
        if (out && out.ok === true && typeof out.confirmation_id === "string") {
          state.preview = {
            confirmationId: out.confirmation_id,
            requiresExtra: out.requires_extra_confirmation === true,
            total: typeof out.total === "number" ? out.total : null,
          };
          state.userTurnsAfterPreview = 0; // a new preview supersedes any earlier consent
        }
      }
    }
  }
  return state;
}

const AFFIRM =
  /(^|[^a-z])(yes|yeah|yep|yup|ya|yea|sure|ok|okay|confirm|confirmed|proceed|go ahead|go for it|do it|place it|place the order|order it|order now|looks good|sounds good|that works|perfect|haan|han|ha|haa|theek hai|thik hai|kar do|karo|kardo|bilkul|done)([^a-z]|$)|👍|✅/i;
const NEGATE =
  /(^|[^a-z])(no|nope|nah|don'?t|do not|dont|not yet|wait|hold on|stop|cancel|never ?mind|nahi|nahin|mat|ruk|ruko)([^a-z]|$)/i;
const EDIT =
  /(^|[^a-z])(but|instead|actually|change|make it|swap|replace|remove|add|also|without|less|more|different|another|except|only if|what about)([^a-z]|$)/i;

/** Conservative on purpose: when unsure it says "no", and the agent simply asks once more. */
export function isAffirmative(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 80) return false;
  return AFFIRM.test(t) && !NEGATE.test(t) && !EDIT.test(t);
}

export type PlaceDecision =
  | { allow: true; confirmHighValue: boolean }
  | { allow: false; message: string };

export function decidePlaceOrder(
  state: ConsentState,
  args: { confirmation_id?: string; confirm_high_value?: boolean },
): PlaceDecision {
  const deny = (message: string): PlaceDecision => ({ allow: false, message });
  if (!state.preview) {
    return deny("BLOCKED: no order preview exists yet. Call preview_order, show the user the summary, and wait for their explicit yes.");
  }
  if (args.confirmation_id !== state.preview.confirmationId) {
    return deny("BLOCKED: confirmation_id is not the one from the latest preview_order. Use the latest preview's confirmation_id.");
  }
  if (state.userTurnsAfterPreview < 1) {
    return deny("BLOCKED: the user has not replied since the preview. End your turn now: show the preview and ask 'Shall I place this order?'. Do not place the order yourself.");
  }
  if (!isAffirmative(state.lastUserText)) {
    return deny("BLOCKED: the user's latest message is not an explicit yes to the preview. Ask again, or handle what they asked for.");
  }
  // Above ₹2,000 the user must confirm twice (the second time naming the amount) before the high-value flag may pass.
  const secondConfirm = state.userTurnsAfterPreview >= 2;
  return { allow: true, confirmHighValue: state.preview.requiresExtra ? secondConfirm && args.confirm_high_value === true : false };
}
