import { fail, ok } from "./http";
import type { GroupResult } from "@/core/group";

export function groupResponse<T>(r: GroupResult<T>) {
  return r.ok ? ok(r.data) : fail(r.status, r.error.message, { code: r.error.code });
}
