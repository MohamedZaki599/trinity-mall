import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { TOTP, Secret } from "otpauth";

// Server imports only. Also used by the offline operator and isolated test harness.
function key(environment) {
  const value = environment.CRM_MFA_ENCRYPTION_KEY;
  if (!value || !/^[a-f0-9]{64}$/.test(value)) throw new Error("Invalid CRM_MFA_ENCRYPTION_KEY");
  return Buffer.from(value, "hex");
}
export function encryptMfa(secret, userId, environment = process.env) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(environment), iv);
  cipher.setAAD(Buffer.from(`trinity-mfa:v1:${userId}`));
  const data = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), data.toString("base64url"), cipher.getAuthTag().toString("base64url")].join(".");
}
export function decryptMfa(encrypted, userId, environment = process.env) {
  const [version, iv, data, tag, extra] = encrypted.split(".");
  if (version !== "v1" || !iv || !data || !tag || extra) throw new Error("Invalid MFA envelope");
  const cipher = createDecipheriv("aes-256-gcm", key(environment), Buffer.from(iv, "base64url"));
  cipher.setAAD(Buffer.from(`trinity-mfa:v1:${userId}`));
  cipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([cipher.update(Buffer.from(data, "base64url")), cipher.final()]).toString("utf8");
}
export function newMfaSecret() { return new Secret({ size: 20 }).base32; }
export function totp(secret) {
  return new TOTP({ issuer: "Trinity Mall CRM", algorithm: "SHA1", digits: 6, period: 30, secret });
}
export function verifiedStep(secret, token, timestamp = Date.now()) {
  if (!/^\d{6}$/.test(token)) return null;
  const delta = totp(secret).validate({ token, timestamp, window: 1 });
  return delta === null ? null : Math.floor(timestamp / 30000) + delta;
}
export function recoveryHash(code) { return createHash("sha256").update(code).digest("hex"); }
export function newRecoveryCodes() {
  return Array.from({ length: 10 }, () => randomBytes(16).toString("hex"));
}
