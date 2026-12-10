import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { Request, Response, NextFunction } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { store, type User } from "./store";

const IS_PROD = process.env.NODE_ENV === "production";

/**
 * JWT secret: taken from env. In development, if missing, a random secret is
 * generated once and saved to .jwt-secret so tokens survive server restarts.
 * In production a missing secret is a hard error.
 */
function loadJwtSecret(): string {
  if (process.env.JWT_SECRET_KEY && process.env.JWT_SECRET_KEY.trim().length >= 16) {
    return process.env.JWT_SECRET_KEY.trim();
  }
  if (IS_PROD) {
    throw new Error("JWT_SECRET_KEY must be set (min 16 chars) in production.");
  }
  const file = path.resolve(process.cwd(), ".jwt-secret");
  try {
    if (fs.existsSync(file)) {
      const s = fs.readFileSync(file, "utf-8").trim();
      if (s.length >= 32) return s;
    }
    const s = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(file, s, { mode: 0o600 });
    return s;
  } catch {
    return crypto.randomBytes(32).toString("hex");
  }
}

const JWT_SECRET_KEY = loadJwtSecret();
const ACCESS_TOKEN_EXPIRE_MINUTES = Number(process.env.ACCESS_TOKEN_EXPIRE_MINUTES || "1440");

export interface AuthenticatedRequest extends Request {
  user?: User;
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password.slice(0, 72), 10);
}

export function verifyPassword(plainPassword: string, hashedPassword: string): boolean {
  return bcrypt.compareSync(plainPassword.slice(0, 72), hashedPassword);
}

export function createAccessToken(payload: { sub: string; role: string }): string {
  return jwt.sign({ ...payload, purpose: "access" }, JWT_SECRET_KEY, {
    algorithm: "HS256",
    expiresIn: `${ACCESS_TOKEN_EXPIRE_MINUTES}m`,
  });
}

// ---------------- MFA (one-time code, 2-step login) ----------------
interface MfaChallenge {
  userId: number;
  codeHash: string;
  expiresAt: number;
  attempts: number;
}
const mfaChallenges = new Map<string, MfaChallenge>();
const MFA_TTL_MS = 5 * 60 * 1000;
const MFA_MAX_ATTEMPTS = 5;

function hashCode(code: string): string {
  return crypto.createHash("sha256").update(`${JWT_SECRET_KEY}:${code}`).digest("hex");
}

/** Creates a 6-digit challenge. The code must be delivered out-of-band (email/SMS). */
export function createMfaChallenge(userId: number): { mfa_token: string; code: string } {
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  const mfa_token = crypto.randomBytes(24).toString("hex");
  mfaChallenges.set(mfa_token, {
    userId,
    codeHash: hashCode(code),
    expiresAt: Date.now() + MFA_TTL_MS,
    attempts: 0,
  });
  // prune expired
  for (const [k, v] of mfaChallenges) if (v.expiresAt < Date.now()) mfaChallenges.delete(k);
  return { mfa_token, code };
}

export function verifyMfaChallenge(
  mfa_token: string,
  code: string
): { ok: true; userId: number } | { ok: false; reason: string } {
  const ch = mfaChallenges.get(mfa_token);
  if (!ch) return { ok: false, reason: "Verification session expired. Please sign in again." };
  if (ch.expiresAt < Date.now()) {
    mfaChallenges.delete(mfa_token);
    return { ok: false, reason: "Verification code expired. Please sign in again." };
  }
  ch.attempts += 1;
  if (ch.attempts > MFA_MAX_ATTEMPTS) {
    mfaChallenges.delete(mfa_token);
    return { ok: false, reason: "Too many attempts. Please sign in again." };
  }
  const a = Buffer.from(hashCode(String(code).trim()));
  const b = Buffer.from(ch.codeHash);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: "Incorrect verification code." };
  }
  mfaChallenges.delete(mfa_token);
  return { ok: true, userId: ch.userId };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ detail: "Could not validate credentials" });
    return;
  }

  const token = authHeader.slice(7).trim();
  try {
    const decoded = jwt.verify(token, JWT_SECRET_KEY, { algorithms: ["HS256"] }) as {
      sub?: string;
    };
    const userId = decoded?.sub ? Number(decoded.sub) : NaN;
    if (!userId || Number.isNaN(userId)) {
      res.status(401).json({ detail: "Could not validate credentials" });
      return;
    }
    const user = store.users.find((u) => u.id === userId);
    if (!user) {
      res.status(401).json({ detail: "Could not validate credentials" });
      return;
    }
    req.user = user;
    next();
  } catch {
    res.status(401).json({ detail: "Could not validate credentials" });
  }
}

export function requireRole(...roles: Array<User["role"]>) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ detail: "Could not validate credentials" });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ detail: "Not authorized for this action" });
      return;
    }
    next();
  };
}
