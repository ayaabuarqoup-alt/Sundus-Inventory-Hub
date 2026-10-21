import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);
export const secretToken = () => randomBytes(32).toString("base64url");
export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
export function normalizeIdentifier(value: string) {
  const input = value.trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input)) return input;
  const phone = input.replace(/[\s()-]/g, "");
  if (/^\+?[0-9]{7,15}$/.test(phone)) return phone;
  throw new Error("Enter a valid phone number or email.");
}
function pepper(pin: string) {
  const key = process.env.SESSION_SECRET;
  if (!key || key.length < 32) throw new Error("Authentication secret is not configured.");
  return createHmac("sha256", key).update(pin).digest("hex");
}
export async function hashPin(pin: string) {
  if (!/^[0-9]{6}$/.test(pin)) throw new Error("A six-digit PIN is required.");
  const salt = randomBytes(16).toString("hex");
  const hash = await derive(pepper(pin), salt, 64) as Buffer;
  return `${salt}:${hash.toString("hex")}`;
}
export async function verifyPin(pin: string, stored: string) {
  if (!/^[0-9]{6}$/.test(pin)) return false;
  const [salt, expected] = stored.split(":");
  const hash = await derive(pepper(pin), salt || "sundus-dummy-salt", 64) as Buffer;
  const target = Buffer.from(expected || "00".repeat(64), "hex");
  return target.length === hash.length && timingSafeEqual(hash, target);
}
