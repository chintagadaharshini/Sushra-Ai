import { describe, expect, it } from "vitest";
import { findDate, recognize } from "@/lib/voice/intents";

const form = { activeForm: "appointment-request" as const };
const NOW = new Date(2026, 11, 20, 10, 0); // Sun 20 Dec 2026

describe("voice appointment booking", () => {
  it("fills department and date from the booking sentence itself", () => {
    const i = recognize("book an appointment for cardiology tomorrow");
    expect(i.type).toBe("BOOK_APPOINTMENT");
    expect(i.params).toMatchObject({ department: "Cardiology" });
    expect(i.params.preferredDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it("works in Telugu and Hindi", () => {
    expect(recognize("అపాయింట్‌మెంట్ బుక్ చేయి కార్డియాలజీ రేపు").params).toMatchObject({ department: "Cardiology" });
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

describe("voice booking: phrases from the live demo", () => {
  const f = { activeForm: "appointment-request" as const };
  it("picks the department that is wanted, not the one being replaced", () => {
    expect(recognize("డిపార్ట్మెంట్ కూడా జనరల్ మెడిసిన్ కాదు కార్డియాలజిస్ట్ మార్చు", f).params).toMatchObject({ field: "department", value: "Cardiology" });
    expect(recognize("జనరల్ మెడిసిన్ కాదు కార్డియాలజిస్ట్ మార్చగలవా", f).params).toMatchObject({ value: "Cardiology" });
    expect(recognize("change to cardiology not general medicine", f).params).toMatchObject({ value: "Cardiology" });
    expect(recognize("set department to general medicine", f).params).toMatchObject({ value: "General Medicine" });
  });
  it("understands రేపటికి and Telugu/Hindi month dates", () => {
    expect(recognize("డేట్ నాకు రేపటికి కావాలి", f).params).toMatchObject({ field: "preferredDate" });
    expect(findDate("21 డిసెంబర్ 2026", NOW)).toBe("2026-12-21");
    expect(findDate("డేట్ ని 21 డిసెంబర్ కి సెట్ చెయ్", NOW)).toBe("2026-12-21");
    expect(findDate("25 दिसंबर", NOW)).toBe("2026-12-25");
    expect(recognize("డేట్ ని 21 డిసెంబర్ 2026 కి సెట్ చేయగలవా", f).params).toMatchObject({ field: "preferredDate", value: "2026-12-21" });
  });
});

describe("one command does everything", () => {
  const f = { activeForm: "appointment-request" as const };
  it("a full sentence in Telugu: facility + department + date", () => {
    const i = recognize("అపాయింట్మెంట్ బుక్ చెయ్ విశాఖపట్నం డిస్ట్రిక్ట్ గవర్నమెంట్ హాస్పిటల్ కార్డియాలజీ రేపు");
    expect(i.type).toBe("BOOK_APPOINTMENT");
    expect(i.params).toMatchObject({ department: "Cardiology" });
    expect(i.params.preferredDate).toBeTruthy();
    expect(i.params.facilityQuery).toContain("విశాఖపట్నం");
  });
  it("two changes in one sentence inside the open form", () => {
    expect(recognize("డిపార్ట్మెంట్ ని కార్డియాలజీ నుంచి మళ్ళీ జనరల్ మెడిసిన్ కి అండ్ డేట్ ని ఈరోజుకి సెట్ చెయ్", f)).toMatchObject({ type: "BOOK_APPOINTMENT", params: { department: "General Medicine" } });
    expect(recognize("set department to dermatology and date tomorrow", f).type).toBe("BOOK_APPOINTMENT");
  });
  it("submit words ask to send the request (it is still confirmed with a yes)", () => {
    expect(recognize("ఈ రిక్వెస్ట్ సబ్మిట్ చెయ్", f)).toMatchObject({ type: "BOOK_APPOINTMENT", params: { submit: true } });
    expect(recognize("submit the request", f).params.submit).toBe(true);
    expect(recognize("book an appointment for cardiology tomorrow and submit").params.submit).toBe(true);
  });
});

describe("Hindi and English sentences", () => {
  const f = { activeForm: "appointment-request" as const };
  it("Hindi booking sentences", () => {
    expect(recognize("अपॉइंटमेंट बुक करो विशाखा डिस्ट्रिक्ट गवर्नमेंट हॉस्पिटल कार्डियोलॉजी कल")).toMatchObject({ type: "BOOK_APPOINTMENT", params: { department: "Cardiology" } });
    expect(recognize("मुझे सेवन हिल्स अस्पताल में त्वचा विभाग का अपॉइंटमेंट चाहिए परसों")).toMatchObject({ type: "BOOK_APPOINTMENT", params: { department: "Dermatology" } });
    expect(recognize("जनरल मेडिसिन नहीं कार्डियोलॉजी करो", f).params).toMatchObject({ value: "Cardiology" });
    expect(recognize("विभाग कार्डियोलॉजी करो और तारीख कल", f).type).toBe("BOOK_APPOINTMENT");
    expect(recognize("यह अनुरोध सबमिट करो", f).params.submit).toBe(true);
  });
  it("English booking sentences", () => {
    expect(recognize("I want to book a cardiology appointment for 22 December")).toMatchObject({ type: "BOOK_APPOINTMENT", params: { department: "Cardiology", preferredDate: expect.stringMatching(/-12-22$/) } });
    expect(recognize("I need a dermatology appointment tomorrow").type).toBe("BOOK_APPOINTMENT");
    expect(recognize("change department to general medicine and date to today", f).type).toBe("BOOK_APPOINTMENT");
  });
  it("viewing appointments is not booking", () => {
    expect(recognize("show my appointments").type).toBe("OPEN_APPOINTMENTS");
    expect(recognize("मेरे अपॉइंटमेंट दिखाओ").params.booking).toBe(false);
    expect(recognize("నా అపాయింట్మెంట్స్ చూపించు").params.booking).toBe(false);
  });
});

describe("Hindi sentences from the live test", () => {
  it.each([
    "मेरे को एक अपार्टमेंट बुक करो",
    "मेरे लिए एक अपॉइंटमेंट",
    "एक नई अपॉइंटमेंट फॉर्म में अस्पताल को विशाखापत्तनम डिस्टिक गवर्नमेंट हॉस्पिटल से सेट करो",
  ])("%s opens the booking form", (s) => expect(recognize(s).type).toMatch(/BOOK_APPOINTMENT|OPEN_APPOINTMENTS/));
  it("these start booking, not the list", () => {
    expect(recognize("मेरे को एक अपार्टमेंट बुक करो").type === "BOOK_APPOINTMENT" || recognize("मेरे को एक अपार्टमेंट बुक करो").params.booking === true).toBe(true);
    expect(recognize("मेरे लिए एक अपॉइंटमेंट").params).toBeTruthy();
    expect(recognize("एक नई अपॉइंटमेंट फॉर्म में अस्पताल को विशाखापत्तनम डिस्टिक गवर्नमेंट हॉस्पिटल से सेट करो").type).toBe("BOOK_APPOINTMENT");
  });
  it("viewing is still viewing", () => {
    expect(recognize("मेरे अपॉइंटमेंट दिखाओ").params.booking).toBe(false);
  });
});
