import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function key() {
  const encoded = process.env.DATA_ENCRYPTION_KEY ?? "";
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.length !== 32 || bytes.toString("base64") !== encoded)
    throw new Error("DATA_ENCRYPTION_KEY must be 32 bytes encoded as base64");
  return bytes;
}

export function seal(data: string | Uint8Array, field: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(field));
  const bytes = Buffer.concat([cipher.update(Buffer.from(data)), cipher.final()]);
  return "v1:" + [iv, cipher.getAuthTag(), bytes].map((b) => b.toString("base64")).join(":");
}

export function unseal(data: string, field: string) {
  const [version, i, t, c, extra] = data.split(":");
  if (version !== "v1" || extra !== undefined || c === undefined)
    throw new Error("Malformed encrypted field");
  const [iv, tag, body] = [i, t, c].map((s) => {
    const b = Buffer.from(s, "base64");
    if (b.toString("base64") !== s) throw new Error("Invalid ciphertext encoding");
    return b;
  });
  if (iv.length !== 12 || tag.length !== 16) throw new Error("Invalid envelope");
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAAD(Buffer.from(field));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]);
}
