import { describe, expect, it } from "vitest";
import { speakable } from "../src/components/useVoice";

describe("speakable", () => {
  it("removes markdown symbols so TTS does not read them", () => {
    expect(speakable("**Paneer Tikka** × 2\n- ₹240\n- `Total`")).toBe("Paneer Tikka × 2 ₹240 Total");
  });
});
