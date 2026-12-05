# Four-minute demo (HackWithAditya 2026)

**Before you start:**
- Open the site 2 minutes early: Render's free plan needs to wake up.
- Sign in once as each account to warm them up. Password for all: `Sushra@123`.
- Have `samples/reports/synthetic-cbc-report.pdf` ready.
- All data is fictional.

| Time | Who | Do / say | What judges see |
|---|---|---|---|
| 0:00–0:20 | — | "Lab reports are hard to read, records are scattered and referrals get lost. Sushra lets a patient, her doctor and her ASHA worker coordinate care by voice — in Telugu, Hindi or English." | Landing page |
| 0:20–1:05 | Patient `lakshmi@sushra.in` | Mic (or type): **“నా తాజా రక్త పరీక్ష రిపోర్ట్ చూపించు”**, then **“దీన్ని తెలుగులో వివరించు”** | The record opens, then a Telugu explanation where every value shows its **source**. Haemoglobin is flagged against the lab's *printed* range. "Educational, not a diagnosis." |
| 1:05–1:40 | Patient | **“నా బీపీ 130 బై 85”** → confirm card → **“అవును”**. Then **“I have chest pain”** | Saved as *patient-reported*, visible on Timeline and Trends. Home BP is shown separately from lab values. Chest pain → **call 108** guidance first, never a diagnosis. |
| 1:40–2:20 | Patient | Records → **Upload a report** → the synthetic PDF | The preview flags "Vitamin D: no reference range printed — none will be shown". Save requires ticking "I compared these values". The record links to the original file. Re-uploading → "already uploaded". |
| 2:20–3:00 | Patient → Doctor `dr.srinivas@sushra.in` | Patient: **My Care Plan** → "Something is stopping me: no transport". Switch to the doctor dashboard. | Doctor sees **Overdue follow-ups & barriers** ("No transport") and **Awaiting your confirmation**. A referral is confirmed only by a doctor, with evidence, never by the patient's word. |
| 3:00–3:30 | ASHA `padma.asha@sushra.in` | Dashboard → **My assigned follow-ups** → open Lakshmi → confirm the BP visit with a note | ASHA can close a visit, but the **Confirm** button isn't offered on a referral. The dashboard counts all visits, not just the last six. |
| 3:30–4:00 | Patient | Privacy → **Stop sharing** with the doctor. The doctor refreshes. | The patient disappears from the doctor's dashboard and lists, with no names left behind. "Consent expiry and revocation are enforced on the server, with tests." |

**If voice fails:** type the same sentence in the assistant box. It runs the identical pipeline. Studio voice (Sarvam + Groq) is optional for the demo.

**What not to claim:**
- Not ABDM-integrated, not clinically validated, and doctors are not verified ("Demo account · fictional registration").
- The 108 and out-of-range rules are prototype rules pending clinical review.
