// Maintenance window only. Reads through the same extension so reruns never double-encrypt.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "../src/generated/prisma/client";
import { encryptedClient } from "../src/server/encrypted-client";
import { seal } from "../src/server/record-cipher";

async function run() {
  const url = process.env.DATABASE_URL;
  if (!url || !process.argv.includes("--apply")) throw Error("Set DATABASE_URL and pass --apply");
  const target = new URL(url);
  if (
    target.hostname !== "127.0.0.1" ||
    target.port !== "55432" ||
    target.pathname !== "/sushra_regression" ||
    target.search
  )
    throw Error("This demo script only targets local sushra_regression");
  seal("key check", "check");
  const db = encryptedClient(new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }));
  try {
    await db
      .$transaction(
        async (tx) => {
          const records = await tx.healthRecord.findMany({
            select: { id: true, summary: true, detailsJson: true, keywords: true },
          });
          for (const { id, ...data } of records)
            await tx.healthRecord.update({ where: { id }, data, select: { id: true } });
          const labs = await tx.labResult.findMany({
            select: { id: true, value: true, valueText: true, sourceText: true },
          });
          for (const { id, ...data } of labs)
            await tx.labResult.update({ where: { id }, data, select: { id: true } });
          const files = await tx.reportUpload.findMany({ select: { id: true } });
          for (const { id } of files) {
            const { fileName, draft, content } = await tx.reportUpload.findUniqueOrThrow({ where: { id } });
            await tx.reportUpload.update({
              where: { id },
              data: {
                fileName,
                content,
                ...(draft == null ? {} : { draft: draft as Prisma.InputJsonValue }),
              },
              select: { id: true },
            });
          }
          return [records.length, labs.length, files.length];
        },
        { timeout: 180000, isolationLevel: "Serializable" },
      )
      .then((counts) => console.log("Encrypted records, labs and uploads:", counts));
  } finally {
    await db.$disconnect();
  }
}
run().catch(() => {
  console.error("Encryption failed. Check database isolation, schema and original key.");
  process.exitCode = 1;
});
