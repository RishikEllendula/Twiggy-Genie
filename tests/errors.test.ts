import { describe, expect, it, vi } from "vitest";
import { guard, isTransient } from "../src/lib/http";

describe("route error guard", () => {
  it("recognises dropped connections, including nested causes", () => {
    expect(isTransient(new TypeError("fetch failed"))).toBe(true);
    expect(isTransient(Object.assign(new Error("Failed query"), { cause: new Error("Error connecting to database: TypeError: fetch failed") }))).toBe(true);
    expect(isTransient(new Error("ECONNRESET"))).toBe(true);
    expect(isTransient(new Error("division by zero"))).toBe(false);
  });
  it("turns a transient failure into a retryable 503 without leaking details", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await guard(async () => { throw new TypeError("fetch failed: select * from users"); })();
    const body = await res.json();
    expect(res.status).toBe(503);
    expect(body.retryable).toBe(true);
    expect(JSON.stringify(body)).not.toMatch(/select|users/i);
  });
  it("turns a bug into a plain 500 and passes good responses through", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await guard(async () => { throw new Error("boom"); })()).status).toBe(500);
    expect((await guard(async () => new Response("ok", { status: 201 }))()).status).toBe(201);
  });
});
