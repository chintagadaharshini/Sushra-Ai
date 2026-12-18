import { describe, expect, it } from "vitest";
import { requiresManualDiaryConfirmation, diaryConfirmationNotice } from "../../src/lib/voice/studio-confirmation";
import type { PendingConfirm } from "../../src/lib/voice/store";

describe("Studio diary confirmation", () => {
  const diary: PendingConfirm = {
    kind: "confirm",
    diary: { type: "symptom", codes: [], description: "synthetic symptom" },
    displayField: "Symptoms", displayValue: "Synthetic symptom",
  };
  const form: PendingConfirm = {
    kind: "confirm", formId: "preferences", field: "city", value: "Hyderabad",
    displayField: "City", displayValue: "Hyderabad",
  };

  it("blocks voice-only affirmative confirmation of a diary draft", () => {
    expect(requiresManualDiaryConfirmation(diary, "yes")).toBe(true);
  });
  it("allows rejection, unrelated preferences, and no pending draft", () => {
    expect(requiresManualDiaryConfirmation(diary, "no")).toBe(false);
    expect(requiresManualDiaryConfirmation(form, "yes")).toBe(false);
    expect(requiresManualDiaryConfirmation(undefined, "yes")).toBe(false);
  });
  it("provides explicit typed confirmation guidance in all supported languages", () => {
    for (const lang of ["en", "te", "hi"] as const) {
      expect(diaryConfirmationNotice(lang)).toContain("yes");
    }
  });
});
