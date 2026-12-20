# R1 voice workflow

**Team code:** `HWA26-RKBB`

Every example on this page appears in the frozen benchmark (`tests/benchmark/eval-commands.ts`), the tuning tests (`tests/unit/voice-tuning.test.ts`) or the executor tests (`tests/unit/r1-executor.test.ts`). These examples are **text inputs**. Typed commands enter the same pipeline as a speech transcript. How well real speech is recognised was not measured; see [LIMITATIONS.md](LIMITATIONS.md).

Choose the assistant language (EN / हिं / తె) in the panel. Replies follow the panel language. Commands in any of the three languages are understood whichever language is selected.

## Command reference

| Task | English | Telugu | Hindi |
|---|---|---|---|
| Open patient list | `Open my patient list` · `show my patients` | `నా రోగులను చూపించు` | `मेरे मरीज़ दिखाओ` |
| Open records (care roles go to the patient list) | `Show health records` | `హెల్త్ రికార్డ్స్ చూపించు` | `हेल्थ रिकॉर्ड दिखाओ` |
| Select patient by number | `Select patient 20` · `Open patient number 7` · `open the first patient` | `రోగి నంబర్ 20 ఎంచుకో` · `రోగి ౫ తెరువు` | `मरीज़ नंबर 12 चुनो` · `मरीज़ २० खोलो` |
| Select patient by name | `Choose patient Anjali` · `switch to patient Ramesh` | `సునీత అనే రోగిని ఎంచుకో` | `सुनीता नाम की मरीज़ चुनो` |
| Add a home visit | `Add visit BP 130 over 85 weight 62 kg sugar 140` · `Record a home visit, blood pressure 124/80, note mild cough since two days` | `విజిట్ జోడించు బీపీ 130 బై 85 బరువు 60 కిలోలు` · `ఇంటి సందర్శన నమోదు చేయి షుగర్ ౧౫౦` | `विज़िट जोड़ो बीपी 120 बटा 80 वज़न 65 किलो` · `घर की विज़िट दर्ज करो शुगर १६०` |
| Visit with notes | `Log a visit for this patient, sugar 180, notes advised to rest` | `విజిట్ బీపీ 140 పై 90 నోట్స్ తలనొప్పి ఉంది` | `विज़िट बीपी 150 पर 95 नोट चक्कर आ रहे हैं` |
| Set a reminder | `Remind me tomorrow at 10 am to check her BP` · `Set a reminder for day after tomorrow at 4:30 pm for follow up visit` | `రేపు ఉదయం 9 గంటలకు బీపీ చెక్ గురించి గుర్తు చేయి` · `ఎల్లుండి సాయంత్రం 5 గంటలకు ఫాలో అప్ రిమైండర్ పెట్టు` | `कल सुबह 10 बजे बीपी जांच की याद दिलाना` · `परसों शाम 6 बजे फॉलो अप का रिमाइंडर लगाओ` |
| Confirm / decline | `yes` · `no` | `అవును` · `వద్దు` / `కాదు` | `हाँ` · `नहीं` |
| Cancel | `cancel` | `రద్దు` | `रद्द करो` |

Digits may be spoken or written as ASCII, Telugu (`౦–౯`) or Devanagari (`०–९`) numerals.

## 1. Open records

1. **"Show health records"** or **"open my patient list"** opens `/patients`. This is the numbered list of patients who currently share records with the worker.
2. **"Select patient 20"** finds number 20 in that list, makes that patient the **active patient** and opens their page (`/patients/[id]`). The page lists that patient's records. The reply names the patient and number, and an "Active patient" indicator appears.
3. **By name:** the spoken name is matched across scripts.
   - Exactly one match → selected.
   - 2 to 5 matches → a numbered choice ("2 patients match that name. Which one?").
   - More than 5 → the assistant asks for the list number.
   - No match → nobody is selected.
4. To open one **specific** record inside a patient's page, tap it. Then **"explain it in Telugu"** explains the open record by voice. Opening a particular record of a patient by voice is not implemented for care roles; see [LIMITATIONS.md](LIMITATIONS.md).

Patients without an active consent never appear in the list. Saying their name gives "couldn't find a patient", which is verified in the browser test.

## 2. Add a home visit

ASHA role only. A doctor who tries it is told that recording home visits by voice is for ASHA workers, and that doctors add notes on the patient's page.

1. **Patient first.** The visit belongs to the open patient page, or else to the patient chosen by voice. If there is neither, the reply is "Which patient is this visit for? … Nothing was recorded."
2. **Parse.** BP (`130 over 85`, `130/85`, `130 బై 85`, `120 बटा 80`), weight in kg, blood sugar in mg/dL and notes are read from the sentence, in any order.
   - Notes are taken only after a cue word (`notes`, `నోట్స్`, `नोट`) and copied verbatim.
   - For an ASHA worker, a reading without the word "visit" (`బీపీ 128 బై 82`, `शुगर 210 है`) is also treated as a visit.
3. **Clarify, don't guess.** A missing value ("BP" with no numbers), an implausible value or an unknown unit produces a question. The partial draft is kept, and the next answer fills it in.
4. **Confirm.** The card shows one line per value, for example: *Shall I save this home visit for <name>: Blood pressure: 130/85 mmHg, Weight: 62 kg, Blood sugar: 140 mg/dL, Notes: advised rest?*
5. **Correct.** While the card is open, saying a new value ("weight 61") updates the draft and keeps the other values. It is still unsaved and a new card is shown.
6. **Save.** On **Yes** the pending action is cleared first, then one `POST /api/care/patients/[id]/records` is sent, and the record is read back by id.
   - Success: "Saved. The home visit is now in <name>'s records as recorded by ASHA worker."
   - A failed or unverified save is reported as failed.
   - **No** saves nothing.
7. **Warning signs** in the sentence (for example chest pain) put the emergency guidance (call 108) first.

If the active patient changes before **Yes**, the pending visit is discarded. If it changed after the card was shown, saving is refused.

## 3. Set a reminder

Available to ASHA workers and doctors (and to patients without a patient name).

1. **Day:** today, tomorrow or day after tomorrow (`ఈరోజు/రేపు/ఎల్లుండి`, `आज/कल/परसों`), or an ISO date.
2. **Time:**
   - `10 am`, `4:30 pm`, `9 గంటలకు`, `6 बजे` and `साढ़े 4` (half past) are understood.
   - A part of the day (morning, afternoon, evening, night, in all three languages) sets AM or PM.
   - A bare hour from 1 to 6 with no AM/PM is read as afternoon or evening. The resolved time is always shown on the card.
3. **Date without a day word:** today if the time is still ahead, otherwise tomorrow.
4. **Missing time:** the assistant asks ("At what time should I remind you?") and keeps the draft.
5. **Past time:** refused.
6. **Title:** the remaining words, with filler words removed and the speaker's casing kept (`call ANM`).
7. **Patient:** for care roles, the active patient (if any) is attached and shown on the card.
8. **Confirm and save:** the card shows *When*, *Title* and *Patient*. **Yes** sends `POST /api/reminders`, reads the reminder back, and replies "Reminder saved for <when>. You'll see it on your dashboard; no message is sent." **No** saves nothing.

All times are resolved in **Asia/Kolkata**, whatever the device time zone.

## Studio voice (optional)

With the Python voice agent running, the Groq LLM chooses between the `select_patient`, `add_visit` and `set_reminder` tools.

- `add_visit` and `set_reminder` pass the **user's exact words** (≤300 characters). The app parses them with the same code as above.
- `select_patient` takes exactly one of `number` or `name`.
- The confirmation card is the same. The agent relays the answer with `reply_to_app_prompt`.
