import type { PrismaClient } from "../generated/prisma/client";
import { seal, unseal } from "./record-cipher";

type Row = Record<string, unknown>;
const fields: Record<string, string[]> = {
  HealthRecord: ["summary", "detailsJson", "keywords"],
  LabResult: ["sourceText", "valueText"],
  ReportUpload: ["fileName"],
};
function each(value: unknown, fn: (row: Row) => void) {
  if (Array.isArray(value)) value.forEach((item) => each(item, fn));
  else if (value && typeof value === "object") fn(value as Row);
}

function write(model: string, row: Row) {
  for (const name of fields[model]) {
    const value = row[name];
    if (value == null) continue;
    if (typeof value !== "string") throw new Error("Use direct field assignment for encrypted text");
    row[name] = seal(value, model + "." + name);
  }
  if (model === "HealthRecord" && row.labResults) {
    const nested = row.labResults as Row;
    for (const k of Object.keys(nested)) {
      if (!["create", "createMany"].includes(k)) throw new Error("Use direct lab updates");
      each(k === "create" ? nested.create : (nested.createMany as Row).data, (l) => write("LabResult", l));
    }
  }
  if (model === "LabResult" && row.value !== undefined) {
    if (row.value !== null && typeof row.value !== "number")
      throw new Error("Use direct lab value assignment");
    row.encryptedValue = row.value === null ? null : seal(String(row.value), "LabResult.value");
    row.value = null;
  }
  if (model === "ReportUpload") {
    if (row.draft != null) row.draft = seal(JSON.stringify(row.draft), "ReportUpload.draft");
    if (row.content != null) {
      if (!(row.content instanceof Uint8Array)) throw new Error("Expected file bytes");
      row.content = Buffer.from(seal(row.content, "ReportUpload.content"));
    }
  }
}

function read(model: string, row: Row) {
  for (const name of fields[model]) {
    const value = row[name];
    if (typeof value === "string" && value.startsWith("v1:"))
      row[name] = unseal(value, model + "." + name).toString();
  }
  if (model === "HealthRecord") each(row.labResults, (l) => read("LabResult", l));
  if (model === "LabResult") {
    if (typeof row.encryptedValue === "string")
      row.value = Number(unseal(row.encryptedValue, "LabResult.value").toString());
    delete row.encryptedValue;
    each(row.record, (r) => read("HealthRecord", r));
  }
  if (model === "ReportUpload") {
    if (typeof row.draft === "string")
      row.draft = JSON.parse(unseal(row.draft, "ReportUpload.draft").toString());
    if (row.content instanceof Uint8Array && Buffer.from(row.content.subarray(0, 3)).toString() === "v1:")
      row.content = unseal(Buffer.from(row.content).toString(), "ReportUpload.content");
  }
}

// Central boundary for record, upload and lab operations, including transaction clients.
export function encryptedClient(raw: PrismaClient) {
  return raw.$extends({
    name: "record-encryption",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!Object.hasOwn(fields, model)) return query(args);
          const input = args as Row;
          if (model === "LabResult" && (input.select as Row | undefined)?.value)
            input.select = { ...(input.select as Row), encryptedValue: true };
          for (const k of ["data", "create", "update"])
            if (input[k]) {
              input[k] = structuredClone(input[k]);
              each(input[k], (row) => write(model, row));
            }
          const result = await query(args);
          if (!["count", "aggregate", "groupBy"].includes(operation)) each(result, (row) => read(model, row));
          return result;
        },
      },
    },
  }) as unknown as PrismaClient;
}
