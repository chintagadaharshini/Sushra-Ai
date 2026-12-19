-- AlterTable
ALTER TABLE "LabResult" ADD COLUMN     "encryptedValue" TEXT;

-- CreateTable
CREATE TABLE "ShareLink" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "recordIds" TEXT[],
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShareLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConsentLog" (
    "id" TEXT NOT NULL,
    "shareLinkId" TEXT,
    "patientId" TEXT,
    "event" TEXT NOT NULL,
    "viewerId" TEXT,
    "viewerRole" TEXT,
    "viewerName" TEXT,
    "recordIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConsentLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShareLink_tokenHash_key" ON "ShareLink"("tokenHash");

-- CreateIndex
CREATE INDEX "ShareLink_patientId_createdAt_idx" ON "ShareLink"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "ConsentLog_patientId_at_idx" ON "ConsentLog"("patientId", "at");

-- CreateIndex
CREATE INDEX "ConsentLog_shareLinkId_idx" ON "ConsentLog"("shareLinkId");

-- AddForeignKey
ALTER TABLE "ConsentLog" ADD CONSTRAINT "ConsentLog_shareLinkId_fkey" FOREIGN KEY ("shareLinkId") REFERENCES "ShareLink"("id") ON DELETE SET NULL ON UPDATE CASCADE;
