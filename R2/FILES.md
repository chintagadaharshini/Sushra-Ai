# R2 · Where the code lives

**Team code:** `HWA26-RKBB`

The source files stay in their original locations. All paths are relative to the repository root.

| Area | Files |
|---|---|
| Trend series (lab and home readings, unit grouping, reference bands) | `src/server/health-timeline.ts` (`buildTrends`) |
| Lab test definitions shared with the report parser | `src/lib/report-extract.ts` |
| Filter groups | `src/lib/trend-groups.ts` |
| API | `src/app/api/trends/route.ts` (`GET`, with optional `patientId`, `from`, `to`, `kinds`) |
| Consent check for care roles | `src/server/patient-access.ts` (`resolvePatientParam`) |
| Patient screen | `src/app/(app)/(patient)/trends/page.tsx` |
| Care-team screen ("Timeline & trends" link on the patient page) | `src/app/(app)/(care)/patients/[id]/page.tsx`, `src/app/(app)/(care)/patients/[id]/timeline/page.tsx` |
| Chart and filter UI | `src/components/health/trends-view.tsx`, `src/components/app/trend-chart.tsx` |
| Unit tests | `tests/unit/trends.test.ts` |
| Browser tests | `e2e/trends.spec.ts` |
