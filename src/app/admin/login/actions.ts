"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { crmUsers } from "@/db/schema";
import { normalizeLogin, validLogin } from "@/lib/auth/credentials.mjs";
import { verifyPassword } from "@/lib/auth/password";
import { endSession, issueSession, safeAdminPath } from "@/lib/auth/session";
import { hashIp, requestIpHash } from "@/lib/ip";
import { isRateLimited } from "@/lib/rate-limit";

export type LoginState = { error?: string };

const FIFTEEN_MINUTES = 15 * 60 * 1000;

export async function login(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const email = normalizeLogin(String(formData.get("email") ?? ""));
  const password = String(formData.get("password") ?? "");
  const loginValid = validLogin(email);
  const passwordValid = Buffer.byteLength(password, "utf8") <= 1024;
  const ipHash = await requestIpHash();
  const limited = await isRateLimited([
    { key: `login:ip:${ipHash}`, limit: 5, windowMs: FIFTEEN_MINUTES },
    { key: `login:account:${hashIp(loginValid ? email : "")}`, limit: 5, windowMs: FIFTEEN_MINUTES },
  ]);
  if (limited) return { error: "RATE_LIMITED" };

  const [account] = await getDb().select({
    id: crmUsers.id, active: crmUsers.active, passwordHash: crmUsers.passwordHash, role: crmUsers.role,
    mfaRequired: crmUsers.mfaRequired, mfaSecret: crmUsers.mfaSecret,
  }).from(crmUsers).where(eq(crmUsers.login, loginValid ? email : "")).limit(1);
  const matches = await verifyPassword(passwordValid ? password : "", account?.passwordHash);
  const requiresMfa = account?.role === "owner" ||
    (account?.role === "manager" && (account.mfaRequired || account.mfaSecret !== null));
  if (!matches || !passwordValid || !account?.active || !await issueSession(account.id, account.passwordHash, requiresMfa)) {
    return { error: "INVALID_CREDENTIALS" };
  }

  const next = safeAdminPath(String(formData.get("next") ?? ""));
  redirect(requiresMfa ? `/admin/login/mfa?next=${encodeURIComponent(next)}` : next);
}

export async function logout(): Promise<void> {
  await endSession();
  redirect("/admin/login");
}
