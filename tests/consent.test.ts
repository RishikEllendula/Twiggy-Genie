import { describe, it, expect } from "vitest";
import { analyzeConsent, decidePlaceOrder, isAffirmative, parseToolOutput } from "@/agent/consent";

const user = (text: string) => ({ role: "user", content: [{ type: "text", text }] });
const assistant = (text: string) => ({ role: "assistant", content: [{ type: "text", text }] });
const preview = (id: string, extra = false, total = 300) => ({
  role: "tool",
  content: [{ type: "tool-result", toolCallId: "c" + id, toolName: "preview_order", output: { type: "json", value: { ok: true, confirmation_id: id, requires_extra_confirmation: extra, total } } }],
});

describe("isAffirmative", () => {
  it.each(["yes", "Yes!", "yeah", "yep go ahead", "ok", "okay", "sure", "confirm", "place it", "haan", "haan kar do", "theek hai", "👍", "Yes please", "looks good"])(
    "accepts %s", (t) => expect(isAffirmative(t)).toBe(true));
  it.each(["no", "not yet", "wait", "hold on", "yes but make it two", "no thanks", "don't order", "yes, actually change the dish", "cancel", "nahi", "what about something cheaper?", "", "I want paneer"])(
    "rejects %s", (t) => expect(isAffirmative(t)).toBe(false));
  it("rejects long messages (could hide a condition)", () => expect(isAffirmative("yes " + "blah ".repeat(30))).toBe(false));
});

describe("consent analysis", () => {
  it("no preview → place_order blocked", () => {
    const d = decidePlaceOrder(analyzeConsent([user("order paneer")]), { confirmation_id: "cnf_1" });
    expect(d.allow).toBe(false);
  });
  it("preview in the SAME turn (no user reply yet) → blocked: the model may not say yes for the user", () => {
    const s = analyzeConsent([user("order a dosa"), preview("cnf_1")]);
    expect(s.userTurnsAfterPreview).toBe(0);
    expect(decidePlaceOrder(s, { confirmation_id: "cnf_1" }).allow).toBe(false);
  });
  it("user said yes after the preview → allowed", () => {
    const s = analyzeConsent([user("order a dosa"), preview("cnf_1"), assistant("Shall I place it?"), user("yes")]);
    expect(decidePlaceOrder(s, { confirmation_id: "cnf_1" })).toEqual({ allow: true, confirmHighValue: false });
  });
  it("user replied but not with a yes → blocked", () => {
    const s = analyzeConsent([user("order a dosa"), preview("cnf_1"), assistant("Shall I?"), user("hmm what else do you have")]);
    expect(decidePlaceOrder(s, { confirmation_id: "cnf_1" }).allow).toBe(false);
  });
  it("wrong / hallucinated confirmation id → blocked", () => {
    const s = analyzeConsent([user("x"), preview("cnf_1"), assistant("?"), user("yes")]);
    expect(decidePlaceOrder(s, { confirmation_id: "cnf_other" }).allow).toBe(false);
  });
  it("a NEW preview resets consent (user's earlier yes does not carry over)", () => {
    const s = analyzeConsent([user("x"), preview("cnf_1"), assistant("?"), user("yes"), preview("cnf_2")]);
    expect(s.userTurnsAfterPreview).toBe(0);
    expect(decidePlaceOrder(s, { confirmation_id: "cnf_2" }).allow).toBe(false);
    expect(decidePlaceOrder(s, { confirmation_id: "cnf_1" }).allow).toBe(false);
  });
  it("failed previews are ignored", () => {
    const failed = { role: "tool", content: [{ type: "tool-result", toolName: "preview_order", output: { type: "text", value: JSON.stringify({ ok: false, error: { code: "ALLERGEN" } }) } }] };
    expect(analyzeConsent([user("x"), failed, user("yes")]).preview).toBeNull();
  });
  it("text-typed outputs are parsed too", () => {
    expect(parseToolOutput({ type: "text", value: '{"ok":true,"confirmation_id":"cnf_9"}' })).toMatchObject({ confirmation_id: "cnf_9" });
  });
});

describe("₹2,000 double confirmation", () => {
  const big = (n: number) => {
    const m: unknown[] = [user("order 10 biryanis"), preview("cnf_big", true, 2500)];
    for (let i = 0; i < n; i++) m.push(assistant("ask"), user("yes"));
    return analyzeConsent(m as never);
  };
  it("one yes is not enough: the high-value flag is stripped", () => {
    expect(decidePlaceOrder(big(1), { confirmation_id: "cnf_big", confirm_high_value: true })).toEqual({ allow: true, confirmHighValue: false });
  });
  it("two yeses + flag → passes", () => {
    expect(decidePlaceOrder(big(2), { confirmation_id: "cnf_big", confirm_high_value: true })).toEqual({ allow: true, confirmHighValue: true });
  });
  it("two yeses but the model did not set the flag → not forced on", () => {
    expect(decidePlaceOrder(big(2), { confirmation_id: "cnf_big" })).toEqual({ allow: true, confirmHighValue: false });
  });
});
