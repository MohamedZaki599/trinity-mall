import "server-only";
import { verify } from "@node-rs/argon2";

// Same work factors as account verifiers. This value is never used for an account.
const dummyVerifier = "$argon2id$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

export async function verifyPassword(password: string, verifier?: string): Promise<boolean> {
  try {
    return await verify(verifier ?? dummyVerifier, password);
  } catch {
    console.error("crm_password_verify_failed");
    return false;
  }
}
