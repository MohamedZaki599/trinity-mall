"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { completeMfa, mfaChallenge } from "@/db/mfa";
import { sessionTokenHash, safeAdminPath } from "@/lib/auth/session";
import { SESSION_COOKIE, ADMIN_SESSION_MAX_AGE } from "@/lib/auth/types";
import { decryptMfa, encryptMfa, newMfaSecret, newRecoveryCodes, recoveryHash, verifiedStep } from "@/lib/auth/mfa-crypto.mjs";
import { isRateLimited } from "@/lib/rate-limit";
import { requestIpHash } from "@/lib/ip";

export type MfaState = { error?: string; codes?: string[]; done?: boolean };
export async function verifyMfa(_state: MfaState, form: FormData): Promise<MfaState> {
  const hash = await sessionTokenHash();
  if (!hash) return { error: "expired" };
  const challenge = await mfaChallenge(hash);
  if (!challenge) return { error: "expired" };
  const limited = await isRateLimited([
    { key: `mfa:account:${challenge.id}`, limit: 5, windowMs: 900000 },
    { key: `mfa:ip:${await requestIpHash()}`, limit: 20, windowMs: 900000 },
  ]);
  if (limited) return { error: "limited" };
  const input = String(form.get("code") ?? "").trim();
  const recovering = form.get("recovery") === "yes";
  const step = recovering ? null : verifiedStep(decryptMfa(challenge.secret, challenge.id), input);
  const valid = recovering ? challenge.enrolled && /^[a-f0-9]{32}$/.test(input) : step !== null;
  const codes = !challenge.enrolled && !recovering ? newRecoveryCodes() : [];
  const token = randomBytes(32).toString("base64url");
  const replacement = createHash("sha256").update(token).digest("hex");
  const ok = valid && await completeMfa(hash, challenge.secret, step, replacement,
    codes.map(recoveryHash), recovering ? recoveryHash(input) : null,
    recovering ? encryptMfa(newMfaSecret(), challenge.id) : null);
  if (!ok) {
    await getDb().execute(sql`insert into audit_events (actor, target_user_id, action)
      values ('staff', ${challenge.id}, 'mfa.verification_failed')`);
    return { error: "invalid" };
  }
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/",
    maxAge: recovering ? 600 : ADMIN_SESSION_MAX_AGE,
  });
  if (recovering) redirect("/admin/login/mfa");
  if (codes.length) return { codes, done: true };
  redirect(safeAdminPath(String(form.get("next") ?? "")));
}
