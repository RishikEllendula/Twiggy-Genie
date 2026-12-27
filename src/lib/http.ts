import { NextResponse } from "next/server";
import type { ZodError } from "zod";
import type { Violation } from "@/core/guardrails";

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function fail(status: number, message: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

export function zodMessage(err: ZodError): string {
  return err.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
}

export async function readJson(req: Request): Promise<unknown | undefined> {
  try {
    return await req.json();
  } catch {
    return undefined;
  }
}

const NOT_FOUND = new Set(["DISH_NOT_FOUND", "ORDER_NOT_FOUND"]);

/** Guardrail / business-rule failure → HTTP response (404 for missing things, 422 for rule violations). */
export function violation(error: Violation, violations?: Violation[]) {
  return fail(NOT_FOUND.has(error.code) ? 404 : 422, error.message, { code: error.code, ...(violations ? { violations } : {}) });
}

/** Parse a query-string value that should be a number; "" / missing → undefined; junk → NaN (caller rejects). */
export function num(sp: URLSearchParams, key: string): number | undefined {
  const v = sp.get(key);
  if (v === null || v.trim() === "") return undefined;
  return Number(v);
}

export function bool(sp: URLSearchParams, key: string): boolean | undefined {
  const v = sp.get(key)?.toLowerCase();
  if (v === undefined || v === "") return undefined;
  return v === "true" || v === "1" || v === "yes";
}

const TRANSIENT = /fetch failed|NeonDbError|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|Error connecting to database|terminating connection/i;
/** True for errors that are the network/database being briefly unavailable (worth a retry), not a bug in the request. */
export function isTransient(e: unknown): boolean {
  const parts: string[] = [];
  for (let x: any = e, i = 0; x && i < 4; x = x.cause ?? x.sourceError, i++) parts.push(String(x.message ?? x), String(x.code ?? ""));
  return TRANSIENT.test(parts.join(" "));
}

/**
 * Wrap a route handler so an unexpected failure becomes a clean JSON response instead of a raw 500 with a stack trace:
 * 503 (try again) when the database/network was briefly unavailable, 500 otherwise. Details go to the server log only.
 */
export function guard<A extends unknown[]>(fn: (...a: A) => Promise<Response>) {
  return async (...a: A): Promise<Response> => {
    try {
      return await fn(...a);
    } catch (e) {
      const transient = isTransient(e);
      console.error(`[api] ${transient ? "transient" : "unexpected"} error:`, (e as Error)?.message?.slice(0, 200));
      return transient
        ? fail(503, "We could not reach our database just now. Please try again in a moment.", { code: "TEMPORARILY_UNAVAILABLE", retryable: true })
        : fail(500, "Something went wrong on our side. Please try again.", { code: "INTERNAL" });
    }
  };
}
