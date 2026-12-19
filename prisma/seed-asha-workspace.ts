// ASHA workspace demo data for Padma (demo-asha-padma): 25 fictional patients who gave her care
// access in person (same consent shape as assisted registration in
// src/app/api/care/register-patient/route.ts), 8 historical home visits, 2 reminders, and one
// fictional patient whose consent was REVOKED (must stay inaccessible).
//
// IDEMPOTENT and NON-DESTRUCTIVE: fixed IDs + upsert with `update: {}`. Running it again changes
// nothing; it never deletes or overwrites existing rows. All people and IDs are fictional.
//
//   npx tsx prisma/seed-asha-workspace.ts --apply      (uses DATABASE_URL)
import { encryptedClient } from "../src/server/encrypted-client";
import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../src/server/crypto";
import { homeVisitExplain } from "../src/lib/care-notes";

const PADMA = "demo-asha-padma";
const PADMA_NAME = "Padma Kumari";
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

// [fullName, gender, yearOfBirth, village] — "Sunita" ×2 and a second "Lakshmi" exist on purpose, to
// exercise name disambiguation (the assistant must ask, never guess).
const PEOPLE: [string, string, number, string][] = [
  ["Anjali Devi Kota", "Female", 1994, "Gollapudi"],
  ["Ramesh Babu Gunda", "Male", 1969, "Gollapudi"],
  ["Sunita Rao Pilla", "Female", 1988, "Jupudi"],
  ["Venkata Ramana Muppa", "Male", 1955, "Gollapudi"],
  ["Kavya Reddy Avula", "Female", 1999, "Ibrahimpatnam"],
  ["Sunita Reddy Bandi", "Female", 1979, "Gollapudi"],
  ["Srinivasa Rao Chitturi", "Male", 1962, "Jupudi"],
  ["Durga Bhavani Nalla", "Female", 1985, "Gollapudi"],
  ["Prasad Kumar Yerra", "Male", 1973, "Ibrahimpatnam"],
  ["Lakshmi Prasanna Gade", "Female", 1991, "Gollapudi"],
  ["Narasimha Murthy Tadi", "Male", 1950, "Jupudi"],
  ["Padmavathi Seela", "Female", 1966, "Gollapudi"],
  ["Ravi Teja Mandava", "Male", 1996, "Ibrahimpatnam"],
  ["Swathi Kiran Pothula", "Female", 1993, "Gollapudi"],
  ["Chinna Rao Kolli", "Male", 1958, "Jupudi"],
  ["Mounika Sai Vanka", "Female", 2001, "Gollapudi"],
  ["Bhaskar Rao Inturi", "Male", 1971, "Ibrahimpatnam"],
  ["Rajeswari Dommeti", "Female", 1960, "Gollapudi"],
  ["Hanumantha Rao Peddi", "Male", 1964, "Jupudi"],
  ["Geetha Rani Bommu", "Female", 1982, "Gollapudi"],
  ["Suresh Naidu Karri", "Male", 1977, "Ibrahimpatnam"],
  ["Vijaya Lakshmi Ponnada", "Female", 1970, "Gollapudi"],
  ["Mahesh Babu Uppala", "Male", 1987, "Jupudi"],
  ["Saraswathi Golla", "Female", 1957, "Gollapudi"],
  ["Kiran Kumar Dasari", "Male", 1990, "Ibrahimpatnam"],
];
// Revoked consent: Padma must NOT see this patient anywhere.
const UNAUTHORIZED: [string, string, number, string] = ["Meena Kumari Bora", "Female", 1983, "Gollapudi"];

// [patient index (0-based), days ago, bp, weightKg, sugar mg/dL, note] — fictional readings.
const VISITS: [number, number, [number, number] | null, number | null, number | null, string][] = [
  [0, 40, [118, 76], 54, null, "Antenatal check reminder given. Iron tablets as prescribed by PHC."],
  [1, 35, [146, 92], 71, 168, "Advised to visit PHC for BP review."],
  [2, 28, [124, 80], 60, null, "Child immunisation card checked."],
  [3, 21, [138, 86], 66, 152, "Reminded about diabetes clinic follow-up."],
  [6, 14, [132, 84], 69, null, "No complaints reported."],
  [9, 10, [116, 74], 57, null, "Discussed nutrition."],
  [18, 6, [142, 90], 74, 181, "Advised to get sugar test at PHC."],
  [19, 3, [120, 78], 61, null, "Follow-up visit, no new complaints."],
];

const pad = (n: number) => String(n).padStart(2, "0");
const userId = (i: number) => `ws-padma-user-${pad(i)}`;
const profileId = (i: number) => `ws-padma-pat-${pad(i)}`;

export async function seedAshaWorkspace(prisma: PrismaClient) {
  const padma = await prisma.user.findUnique({ where: { id: PADMA }, include: { ashaProfile: true } });
  if (!padma?.ashaProfile) throw new Error(`ASHA account ${PADMA} not found — run the main seed first.`);
  const passwordHash = hashPassword("Sushra@123");
  const now = Date.now();

  const person = async (i: number, [fullName, gender, yearOfBirth, village]: [string, string, number, string]) => {
    await prisma.user.upsert({
      where: { id: userId(i) },
      update: {},
      create: {
        id: userId(i),
        role: "PATIENT",
        email: `ws-padma-${pad(i)}@patients.sushra.local`,
        displayName: fullName.split(" ")[0],
        passwordHash,
        isDemo: true,
        preferences: { create: { preferredLanguage: "te", city: "Vijayawada" } },
        profile: {
          create: {
            id: profileId(i), fullName, gender, yearOfBirth, city: "Vijayawada", state: "Andhra Pradesh",
            healthId: `SU-PDMA${ALPHABET[i % 32]}${ALPHABET[Math.floor(i / 32) + 3]}`, phoneMasked: "+91 ••••• ••—",
            registeredByUserId: PADMA,
          },
        },
      },
    });
  };

  // Sequential on purpose: consent createdAt order = stable list numbers (after existing patients).
  for (let i = 1; i <= PEOPLE.length; i++) {
    await person(i, PEOPLE[i - 1]);
    await prisma.consentRecord.upsert({
      where: { id: `ws-padma-consent-${pad(i)}` },
      update: {},
      create: {
        id: `ws-padma-consent-${pad(i)}`, patientId: profileId(i), purpose: "CARE_ACCESS", grantedToUserId: PADMA, grantedTo: `${PADMA_NAME} (ASHA)`,
        recordedByUserId: PADMA, status: "GRANTED", isDemo: true,
        scope: "All health records (view) and recording home visits · consent given in person during assisted registration",
        expiresAt: new Date(now + 365 * 864e5),
      },
    });
  }

  const u = PEOPLE.length + 1;
  await person(u, UNAUTHORIZED);
  await prisma.consentRecord.upsert({
    where: { id: "ws-padma-consent-revoked" },
    update: {},
    create: {
      id: "ws-padma-consent-revoked", patientId: profileId(u), purpose: "CARE_ACCESS", grantedToUserId: PADMA, grantedTo: `${PADMA_NAME} (ASHA)`,
      recordedByUserId: userId(u), status: "REVOKED", isDemo: true, scope: "Revoked by the patient", expiresAt: new Date(now + 365 * 864e5),
    },
  });

  for (const [k, [idx, daysAgo, bp, weight, sugar, note]] of VISITS.entries()) {
    const date = new Date(now - daysAgo * 864e5);
    const vitals = { bp: bp ? `${bp[0]}/${bp[1]} mmHg` : undefined, weight: weight ? `${weight} kg` : undefined, sugar: sugar ? `${sugar} mg/dL (home glucometer)` : undefined };
    const readings = Object.values(vitals).filter(Boolean).join(", ");
    await prisma.healthRecord.upsert({
      where: { id: `ws-padma-visit-${k + 1}` },
      update: {},
      create: {
        id: `ws-padma-visit-${k + 1}`, patientId: profileId(idx + 1), recordType: "HOME_VISIT", category: "home_visit", title: "ASHA Home Visit",
        recordDate: date, facilityName: `Home visit · ${PEOPLE[idx][3]}`, authorType: "ASHA", authorName: `${PADMA_NAME} (ASHA)`,
        source: "ASHA_ENTERED", verificationStatus: "ASHA_RECORDED", authorUserId: PADMA,
        summary: [readings, note].join(". "), keywords: "asha home visit vitals ఆశా ఇంటి సందర్శన आशा घर",
        detailsJson: JSON.stringify({ vitals, notes: note, explain: homeVisitExplain(PADMA_NAME, date, vitals) }),
      },
    });
  }

  for (const r of [
    { id: "ws-padma-reminder-1", title: "BP recheck", patientId: profileId(2), dueAt: new Date(now - 2 * 864e5) }, // overdue
    { id: "ws-padma-reminder-2", title: "Sugar test follow-up", patientId: profileId(19), dueAt: new Date(now + 2 * 864e5) },
  ])
    await prisma.reminder.upsert({ where: { id: r.id }, update: {}, create: { ...r, ownerUserId: PADMA, channel: "UI" } });

  return { patients: PEOPLE.length, unauthorizedPatientId: profileId(u), visits: VISITS.length };
}

// Run directly: npx tsx prisma/seed-asha-workspace.ts --apply
if (process.argv[1] && /seed-asha-workspace\.ts$/.test(process.argv[1])) {
  const url = process.env.DATABASE_URL;
  const host = url?.replace(/^[^@]*@/, "").replace(/[/?].*$/, "") ?? "(unset)";
  if (!url || !process.argv.includes("--apply")) {
    console.log(`Adds fictional ASHA workspace data (upsert only, nothing deleted) to: ${host}\nRe-run with --apply to proceed.`);
    process.exit(url ? 0 : 1);
  }
  const prisma = encryptedClient(new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }));
  seedAshaWorkspace(prisma)
    .then((r) => console.log(`✔ ASHA workspace on ${host}: ${r.patients} patients, ${r.visits} visits (idempotent).`))
    .catch((e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
