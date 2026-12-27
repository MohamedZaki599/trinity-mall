import { redirect } from "next/navigation";
import { mfaChallenge } from "@/db/mfa";
import { sessionTokenHash, safeAdminPath } from "@/lib/auth/session";
import { decryptMfa } from "@/lib/auth/mfa-crypto.mjs";
import { MfaForm } from "@/components/admin/mfa-form";

export const instant = false;
export const metadata = { title: "Multi-factor authentication", robots: { index: false, follow: false } };
export default async function MfaPage({ searchParams }: {
  searchParams: Promise<{ next?: string }>;
}) {
  const hash = await sessionTokenHash();
  const challenge = hash ? await mfaChallenge(hash) : null;
  // Keep the client form mounted after confirmation so the one-time codes remain visible.
  if (!challenge) {
    const { assertAdmin } = await import("@/lib/auth/session");
    if (!(await assertAdmin()).ok) redirect("/admin/login");
  }
  return <main className="inner-page" id="main"><MfaForm
    secret={challenge && !challenge.enrolled ? decryptMfa(challenge.secret, challenge.id) : undefined}
    next={safeAdminPath((await searchParams).next)} /></main>;
}
