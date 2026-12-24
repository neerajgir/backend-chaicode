import { promisify } from "node:util";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const scryptAsync = promisify(scrypt);
const KEY_LENGTH = 32;

export async function hashPassword(password: string) {
  const salt = randomBytes(32).toString("hex");
  const hash = (await scryptAsync(password, salt, KEY_LENGTH)) as Buffer;
  return { hash: hash.toString("hex"), salt };
}

export async function verifyPassword(password: string, storedHash: string, salt: string) {
  const hash = (await scryptAsync(password, salt, KEY_LENGTH)) as Buffer;
  const expected = Buffer.from(storedHash, "hex");
  return expected.length === hash.length && timingSafeEqual(expected, hash);
}
