# R1 limitations and pending improvements

**Team code:** `HWA26-RKBB`

## Known limitations

### Speech and language
- **Live-speech accuracy is unmeasured.** The 100% figures are for text commands ([INTENT_BENCHMARK.md](INTENT_BENCHMARK.md)). Real accuracy depends on the speech-to-text engine. Browser voice relies on the browser's own service, so results differ between Chrome and Edge, and Firefox has none.
- **Small, author-written test set.** There are 40 frozen commands, 13 or 14 per language, written by the same team that wrote the rules. New phrasings will fail more often. The development log records a first-run tuning score of 31/34.
- **Number words are not parsed.** "one thirty over eighty-five" is not understood; digits are. The assistant asks again instead of guessing.
- **A bare hour from 1 to 6 is read as PM** when no AM/PM or part of the day is said ("at 5" → 17:00). The card shows the resolved time, so the worker can say No.
- **The language is chosen explicitly** in the panel. There is no automatic language detection.
- **Translations not reviewed.** The Telugu and Hindi reply text has not been reviewed by a native speaker.

### Workflow
- **No voice command for a specific record inside a patient.** For care roles, voice opens the list and the patient's page; a particular record is opened by tapping. "Explain it" then works by voice.
- **Visits hold four fields only:** BP, weight, blood sugar (mg/dL, whole numbers) and notes. Other vitals (temperature, SpO₂, pregnancy-specific checks) are not supported by voice or by the visit schema.
- **Reminders only on the dashboard.** They appear in the app. No SMS, push or alarm is sent, and they cannot be edited by voice or snoozed (on screen they can be marked done).
- **Reminder days:** today, tomorrow, the day after tomorrow or an ISO date. Weekdays ("on Friday") and relative phrases ("in 3 days") are not parsed.
- **Studio voice accepts a spoken "yes" for visits.** In Studio mode the agent relays the worker's spoken "yes" to the same confirmation card. A misheard "yes" could confirm a visit. The values are still shown on screen first. An unmerged branch adds a manual-confirmation guard for diary entries only, not for visits.
- **List numbers can shift.** If an earlier patient's consent ends, later patients move up by one number.

### Data and scale
- **The 20+ patient workspace is seed data.** 25 fictional patients were tested; no load testing beyond 26 patients was done, and the patient list has no paging.
- **No queued writes.** Saving a visit or reminder needs the app server and database to be reachable at that moment. The offline launcher runs both locally, but there is no client-side queue for poor connectivity.

### Verification gaps
- Not run: live Sarvam/Groq calls, the opt-in Studio voice loopback browser tests, a physical phone and a screen reader (see [TESTING.md](TESTING.md#not-executed)).

## Pending improvements

| Priority | Improvement | Why |
|---|---|---|
| High | **Live-speech evaluation.** Record the 40 frozen commands spoken by several speakers per language. Run them through Browser voice and Studio voice (Saaras), and report word error rate plus end-to-end intent and slot accuracy separately from the text benchmark | It is the only way to make a claim about voice accuracy |
| High | **Held-out commands.** Add 20+ commands per language written by someone who has not seen the rules | Reduces author bias in the 100% figure |
| High | **On-screen confirmation for Studio visits.** Require a tap or typed "yes" for visits in Studio mode, or extend the unmerged diary guard (`d6c9fc0`) to visits | Reduces the risk from a misheard "yes" |
| Medium | Resolve conflicts and merge the unmerged Saaras STT hardening branch (`d6c9fc0`) | Its tests pass (3 + 47), but it conflicts with `main` in 4 files |
| Medium | Merge the `test:r1` script and empty-name test (`aaed255`, `c7eadf8`) | Merges cleanly; gives a one-word benchmark command |
| Medium | Voice command to open a patient's record by type or position ("open her latest visit") | Completes "open records" by voice for care roles |
| Medium | Weekday and relative-day reminder phrases; reminder notifications | Common in real scheduling |
| Low | Paging and search-by-voice for long patient lists; stable patient numbers that survive revocations | Scale beyond the seeded workspace |
| Low | Native-speaker review of Telugu and Hindi replies | Quality and trust |
