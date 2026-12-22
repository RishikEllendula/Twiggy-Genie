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
