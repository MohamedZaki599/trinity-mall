import { test } from "node:test";
import assert from "node:assert/strict";
import { encryptMfa, decryptMfa, verifiedStep, newMfaSecret, newRecoveryCodes, recoveryHash } from "../src/lib/auth/mfa-crypto.mjs";
import { TOTP, Secret } from "otpauth";
const environment = { CRM_MFA_ENCRYPTION_KEY: "ab".repeat(32) };

test("TOTP library matches the published RFC 6238 SHA1 test vector", () => {
  const otp = new TOTP({ algorithm:"SHA1", digits:8, period:30, secret:Secret.fromUTF8("12345678901234567890") });
  assert.equal(otp.generate({ timestamp:59000 }),"94287082");
});
test("application validates six digits and a bounded time window", () => {
  const secret=newMfaSecret(); const otp=new TOTP({ secret, digits:6,period:30 });
  const time=1800000000000;
  assert.equal(verifiedStep(secret,otp.generate({timestamp:time}),time),time/30000);
  assert.equal(verifiedStep(secret,otp.generate({timestamp:time-300000}),time),null);
  assert.equal(verifiedStep(secret,"12345678",time),null);
});
test("AES-GCM round trip binds a randomized envelope to its account", () => {
  const secret=newMfaSecret(); const encrypted=encryptMfa(secret,"user-a",environment);
  assert.equal(decryptMfa(encrypted,"user-a",environment),secret);
  assert.notEqual(encrypted,encryptMfa(secret,"user-a",environment));
  assert.throws(()=>decryptMfa(encrypted,"user-b",environment));
  assert.throws(()=>decryptMfa(encrypted,"user-a",{CRM_MFA_ENCRYPTION_KEY:"cd".repeat(32)}));
});
test("missing or malformed encryption configuration fails closed", () => {
  for (const key of [undefined,"short","AB".repeat(32)]) {
    assert.throws(()=>encryptMfa(newMfaSecret(),"user",{CRM_MFA_ENCRYPTION_KEY:key}));
  }
});
test("recovery codes have independent random values and deterministic non-plaintext digests", () => {
  const codes=newRecoveryCodes(); assert.equal(codes.length,10); assert.equal(new Set(codes).size,10);
  for (const code of codes) { assert.match(code,/^[a-f0-9]{32}$/); assert.match(recoveryHash(code),/^[a-f0-9]{64}$/); assert.notEqual(recoveryHash(code),code); }
});
