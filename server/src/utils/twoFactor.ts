import { authenticator } from "otplib";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { verifyTypedToken } from "./authTokens";
import { decryptSecret } from "./secretEncryption";

const ISSUER = "Shohoje Pai";
const BACKUP_CODE_COUNT = 10;
// Short-lived on purpose — this token only proves "password/OAuth already
// checked out, waiting on the second factor," not a real session. Re-signing
// in with Google or re-submitting the password gets a fresh one.
const TWO_FACTOR_CHALLENGE_TTL = "5m";
// Opt-in, set only when the admin checks "Remember this device" while
// completing a 2FA challenge — skips future challenges on that browser
// until this expires. Embeds `sessionVersion`, so disabling/re-enabling 2FA,
// a password reset or "sign out everywhere" all invalidate it immediately,
// the same way an access token is invalidated — see verifyDeviceRememberToken.
const DEVICE_REMEMBER_TTL = "30d";

export function generateTwoFactorSecret(email: string): { secret: string; otpauthUrl: string } {
  const secret = authenticator.generateSecret();
  const otpauthUrl = authenticator.keyuri(email, ISSUER, secret);
  return { secret, otpauthUrl };
}

export class TwoFactorUnavailableError extends Error {
  readonly status = 503;
  constructor() {
    // Do not attach the original crypto/JSON error: it may contain key material.
    super("TOTP secret could not be read. Check encryption keys and the legacy-secret migration configuration.");
  }
}

export function verifyTwoFactorToken(secret: string, token: string): boolean {
  return twoFactorTimeStep(secret, token) !== null;
}

// The 30-second time step a valid code belongs to, or null when the code is
// wrong. Sign-in stores the last step used so the same code can't be
// replayed inside its window.
export function twoFactorTimeStep(secret: string, token: string): number | null {
  // Backup codes have their own verifier and must remain usable during a
  // key/configuration outage. They never need to decrypt the TOTP secret.
  if (!/^\d{6}$/.test(token)) return null;
  let plaintext: string;
  try {
    plaintext = decryptSecret(secret);
  } catch {
    throw new TwoFactorUnavailableError();
  }
  try {
    const delta = authenticator.checkDelta(token, plaintext);
    if (delta === null) return null;
    return Math.floor(Date.now() / 1000 / authenticator.allOptions().step) + delta;
  } catch {
    return null;
  }
}

// Human-typeable (uppercase hex, dash in the middle) rather than base64/UUID
// — these get written down or printed, not copy-pasted from a password
// manager. Returns both the plain codes (shown to the admin exactly once)
// and their bcrypt hashes (the only form ever saved to the database).
export function generateBackupCodes(): { codes: string[]; hashes: string[] } {
  const codes = Array.from({ length: BACKUP_CODE_COUNT }, () => {
    const raw = crypto.randomBytes(5).toString("hex").toUpperCase();
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
  const hashes = codes.map((code) => bcrypt.hashSync(code, 10));
  return { codes, hashes };
}

// Checks `input` against every remaining hash and, on a match, returns the
// remaining hashes with that one removed (so it can't be used a second
// time) — or null if nothing matched. Doesn't mutate `hashes` itself; the
// caller is responsible for saving the returned array back.
export async function consumeBackupCode(hashes: string[], input: string): Promise<string[] | null> {
  const normalized = input.trim().toUpperCase();
  for (let i = 0; i < hashes.length; i++) {
    if (await bcrypt.compare(normalized, hashes[i])) {
      return [...hashes.slice(0, i), ...hashes.slice(i + 1)];
    }
  }
  return null;
}

export function signTwoFactorChallenge(userId: string, authenticatedAt?: number, version = 0): string {
  return jwt.sign({ id: userId, purpose: "2fa", version, ...(authenticatedAt === undefined ? {} : { authenticatedAt }) }, process.env.JWT_SECRET as string, {
    expiresIn: TWO_FACTOR_CHALLENGE_TTL,
  });
}

// Returns the user id the challenge was issued for, or null if the token is
// invalid/expired/not actually a 2FA challenge (e.g. someone hands a normal
// access token to this endpoint instead).
export function verifyTwoFactorChallenge(token: string): string | null {
  try {
    return verifyTypedToken(token, "2fa").id;
  } catch {
    return null;
  }
}

export function signDeviceRememberToken(userId: string, version = 0): string {
  return jwt.sign({ id: userId, purpose: "2fa_remember", version }, process.env.JWT_SECRET as string, {
    expiresIn: DEVICE_REMEMBER_TTL,
  });
}

// Returns the claims only if the token is well-formed and still belongs to
// the given user at their current `sessionVersion` — stale tokens (old
// version) are treated exactly like an invalid one, never silently ignored.
export function verifyDeviceRememberToken(token: string, userId: string, sessionVersion: number): boolean {
  try {
    const decoded = verifyTypedToken(token, "2fa_remember");
    return decoded.id === userId && decoded.version === sessionVersion;
  } catch {
    return false;
  }
}
