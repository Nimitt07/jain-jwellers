import crypto from "crypto";
import { promisify } from "util";

const pbkdf2 = promisify(crypto.pbkdf2);

export async function hashPassword(password: string, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = await pbkdf2(password, salt, 100_000, 64, "sha512");
  return `${salt}:${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, storedHash: string | null) {
  const [salt, originalHash] = (storedHash || "").split(":");
  if (!salt || !originalHash) return false;
  const original = Buffer.from(originalHash, "hex");
  const check = Buffer.from((await hashPassword(password, salt)).split(":")[1], "hex");
  return original.length === check.length && crypto.timingSafeEqual(original, check);
}
