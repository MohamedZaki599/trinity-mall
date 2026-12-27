import { Algorithm, hash } from "@node-rs/argon2";

export function normalizeLogin(login) {
  return login.trim().toLowerCase();
}

export function validLogin(login) {
  return login.length <= 254 && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(login);
}

export function validPassword(password) {
  return [...password].length >= 15 && Buffer.byteLength(password, "utf8") <= 1024;
}

export function hashPassword(password) {
  return hash(password, {
    algorithm: Algorithm.Argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}
