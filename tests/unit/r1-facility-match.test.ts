import { describe, expect, it } from "vitest";
import { matchFacility, skeleton } from "@/lib/voice/phonetic";
import { recognize } from "@/lib/voice/intents";

const F = [
  { id: "1", name: "Visakhapatnam District Hospital", city: "Visakhapatnam" },
  { id: "2", name: "Seven Hills Hospital", city: "Tirupati" },
  { id: "3", name: "Government General Hospital", city: "Guntur" },
  { id: "4", name: "Apollo Clinic", city: "Hyderabad" },
];
describe("spoken facility names in Telugu/Hindi script", () => {
  it("skeletons agree across scripts", () => {
    expect(skeleton("డిస్ట్రిక్ట్")).toBe(skeleton("District"));
    expect(skeleton("సెవెన్")).toBe(skeleton("seven"));
    expect(skeleton("హిల్స్")).toBe(skeleton("hills"));
    expect(skeleton("हॉस्पिटल")).toBe(skeleton("hospital"));
  });
  it.each([
    ["విశాఖపట్నం డిస్ట్రిక్ట్ మెడికల్ హాస్పిటల్", "1"],
    ["విశాఖ డిస్ట్రిక్ట్ గవర్నమెంట్ హాస్పిటల్", "1"],
    ["హాస్పిటల్ ని సెవెన్ హిల్స్ కి మార్చు", "2"],
    ["ఫెసిలిటీ సెవెన్ హిల్స్ తిరుపతి పెట్టు", "2"],
    ["सेवन हिल्स हॉस्पिटल", "2"],
    ["facility apollo", "4"],
  ])("%s", (spoken, id) => expect(matchFacility(spoken, F)?.id).toBe(id));
  it("does not guess on generic words alone", () => expect(matchFacility("హాస్పిటల్", F)).toBeUndefined());
  it("Telugu facility sentences are routed to the facility field", () => {
    for (const s of ["ఫెసిలిటీ సెవెన్ హిల్స్ తిరుపతి పెట్టు", "హాస్పిటల్ ని సెవెన్ హిల్స్ కి మార్చు"])
      expect(recognize(s, { activeForm: "appointment-request" }).params).toMatchObject({ field: "facility" });
  });
});
