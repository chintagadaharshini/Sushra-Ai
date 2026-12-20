# R5 · Where the code lives

**Team code:** `HWA26-RKBB` · **On `main` since:** `4c32aa8` and `2eb36ca` (2026-12-20)

Telugu and Hindi on every screen, read-aloud, small-phone layout and a short introduction. The feature description, demo and limits are in [R5.md](R5.md) (moved here from `docs/R5.md`). The source files stay in their original locations. All paths are relative to the repository root.

| Area | Files |
|---|---|
| Translations (English text is the key) | `src/lib/i18n/messages.ts` |
| Language resolution and helpers | `src/lib/i18n/client.tsx`, `src/lib/i18n/server.ts`, `src/lib/i18n/translate.ts` |
| Language switch (EN / हिं / తె) | `src/components/app/language-switch.tsx`, `src/components/app/app-shell.tsx`, `src/app/layout.tsx` |
| Separate assistant language | `src/lib/voice/store.ts`, `src/components/assistant/voice-assistant.tsx`, `src/app/(app)/profile/page.tsx` |
| Read aloud | `src/components/app/read-aloud.tsx`, `src/components/app/key-alert.tsx`, `src/app/api/tts/route.ts`, `src/lib/voice/tts.ts` |
| Introduction (at most 5 steps, replayable) | `src/components/app/onboarding.tsx`, `src/app/(app)/help/page.tsx` |
| Phone layout (360 px, tables become stacked cards) | Screens under `src/app/` and `src/components/`, for example `src/components/records/lab-table.tsx` and `src/components/health/timeline-view.tsx` |
| Unit tests | `tests/unit/r5-i18n.test.ts` |
| Browser tests (every screen, 3 languages, 360 px, axe WCAG 2.1 A/AA) | `e2e/r5-languages.spec.ts`, using `@axe-core/playwright` |
