import { describe, expect, it } from "vitest";
import { findDate, recognize } from "@/lib/voice/intents";

const form = { activeForm: "appointment-request" as const };
const NOW = new Date(2026, 11, 20, 10, 0); // Sun 20 Dec 2026

describe("voice appointment booking", () => {
  it("fills department and date from the booking sentence itself", () => {
    const i = recognize("book an appointment for cardiology tomorrow");
    expect(i.type).toBe("OPEN_APPOINTMENTS");
    expect(i.params).toMatchObject({ booking: true, department: "Cardiology" });
    expect(i.params.preferredDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it("works in Telugu and Hindi", () => {
    expect(recognize("అపాయింట్‌మెంట్ బుక్ చేయి కార్డియాలజీ రేపు").params).toMatchObject({ booking: true, department: "Cardiology" });
    expect(recognize("अपॉइंटमेंट बुक करो कल").params.preferredDate).toBeTruthy();
  });
  it("a bare department or date is enough once the form is open", () => {
    expect(recognize("cardiology", form)).toMatchObject({ type: "UPDATE_FORM_FIELD", params: { field: "department", value: "Cardiology" } });
    expect(recognize("tomorrow", form).params).toMatchObject({ field: "preferredDate" });
    expect(recognize("dermatology please", form).params).toMatchObject({ field: "department", value: "Dermatology" });
  });
  it("facility and notes can be spoken", () => {
    expect(recognize("select facility City Hospital", form)).toMatchObject({ type: "UPDATE_FORM_FIELD", params: { field: "facility" } });
    expect(recognize("add note follow up visit", form)).toMatchObject({ type: "UPDATE_FORM_FIELD", params: { field: "notes", value: "follow up visit" } });
  });
  it("searching for hospitals while the form is open still searches", () => {
    expect(recognize("find hospital near me", form).type).toBe("SEARCH_FACILITIES");
  });
  it("never puts ID numbers in notes", () => {
    expect(recognize("add note my aadhaar is 1234 5678 9012", form).type).toBe("BLOCKED_SENSITIVE");
  });
  it("understands dates like 22 December and next Monday", () => {
    expect(findDate("22 december", NOW)).toBe("2026-12-22");
    expect(findDate("december 5", NOW)).toBe("2027-01-05".replace("2027-01-05", "2027-12-05"));
    expect(findDate("monday", NOW)).toBe("2026-12-21");
    expect(findDate("today", NOW)).toBe("2026-12-20");
  });
});
