-- CreateTable
CREATE TABLE "HealthMeasurement" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "systolic" INTEGER,
    "diastolic" INTEGER,
    "value" DOUBLE PRECISION,
    "unit" TEXT NOT NULL,
    "context" TEXT,
    "measuredAt" TIMESTAMP(3) NOT NULL,
    "source" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "recordedByUserId" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HealthMeasurement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SymptomEntry" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "codes" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "severity" TEXT,
    "redFlag" BOOLEAN NOT NULL DEFAULT false,
    "notedAt" TIMESTAMP(3) NOT NULL,
    "source" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "recordedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SymptomEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HealthMeasurement_patientId_kind_measuredAt_idx" ON "HealthMeasurement"("patientId", "kind", "measuredAt");

-- CreateIndex
CREATE INDEX "SymptomEntry_patientId_notedAt_idx" ON "SymptomEntry"("patientId", "notedAt");

-- AddForeignKey
ALTER TABLE "HealthMeasurement" ADD CONSTRAINT "HealthMeasurement_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "PatientProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SymptomEntry" ADD CONSTRAINT "SymptomEntry_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "PatientProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
