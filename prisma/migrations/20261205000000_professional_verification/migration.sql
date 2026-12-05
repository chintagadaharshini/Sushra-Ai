-- AlterTable
ALTER TABLE "AshaProfile" ADD COLUMN     "verificationStatus" TEXT NOT NULL DEFAULT 'PENDING';

-- Data: the fictional seeded accounts were labelled VERIFIED although nothing was checked.
-- Mark them as demo accounts. Every self-registered professional stays PENDING.
UPDATE "DoctorProfile" SET "verificationStatus" = 'DEMO_VERIFIED' WHERE "userId" = 'demo-doctor-srinivas' AND "verificationStatus" = 'VERIFIED';
UPDATE "AshaProfile" SET "verificationStatus" = 'DEMO_VERIFIED' WHERE "userId" = 'demo-asha-padma';
