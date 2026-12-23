import { describe, expect, it } from "vitest";
import { dropNulls } from "../src/agent/mcpTools";

describe("dropNulls", () => {
  it("removes null/undefined optional arguments but keeps falsy real values", () => {
    expect(dropNulls({ confirmation_id: "cnf_1", max_total: null, confirm_high_value: false, note: undefined, n: 0 })).toEqual({ confirmation_id: "cnf_1", confirm_high_value: false, n: 0 });
  });
});
