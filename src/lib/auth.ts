import { randomBytes, scrypt as _scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { cookies } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { users } from '@/db/schema';
import { env, isProd } from '@/lib/env';

const scrypt = promisify(_scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

const COOKIE = 'wg_session';
const SESSION_HOURS = 12;

export type Role = 'researcher' | 'writer' | 'editor' | 'admin';

export interface Session {
  userId: number;
  email: string;
  name: string;
  role: Role;
}

/* ── passwords ───────────────────────────────────────────────────────────── */

/**
 * scrypt from the standard library rather than a bcrypt dependency: one fewer
 * native module to compile in the Docker image, and the parameters below are
 * the Node defaults at N=16384, which is the current OWASP floor.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltHex, keyHex] = stored.split('$');
  if (scheme !== 'scrypt' || !saltHex || !keyHex) return false;

  const key = await scrypt(password, Buffer.from(saltHex, 'hex'), 64);
  const expected = Buffer.from(keyHex, 'hex');
  // Length check first: timingSafeEqual throws on a mismatch rather than
  // returning false, which would leak through an exception path.
  if (key.length !== expected.length) return false;
  return timingSafeEqual(key, expected);
}

/* ── sessions ────────────────────────────────────────────────────────────── */

const secret = new TextEncoder().encode(env.SESSION_SECRET);

export async function createSession(session: Session): Promise<void> {
  const token = await new SignJWT({ ...session })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(secret);

  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_HOURS * 60 * 60,
  });
}

export async function getSession(): Promise<Session | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, secret);
    return {
      userId: payload.userId as number,
      email: payload.email as string,
      name: payload.name as string,
      role: payload.role as Role,
    };
  } catch {
    // Expired or tampered. Treat identically: no session.
    return null;
  }
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  jar.delete(COOKIE);
}

export async function login(email: string, password: string): Promise<Session | null> {
  const [user] = await db.select().from(users).where(eq(users.email, email.toLowerCase())).limit(1);

  // Always run a hash comparison, even with no user, so a missing account and
  // a wrong password take the same time to answer.
  const stored = user?.passwordHash ?? 'scrypt$00$00';
  const ok = await verifyPassword(password, stored);
  if (!user || !ok || !user.active) return null;

  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));

  return { userId: user.id, email: user.email, name: user.name, role: user.role };
}

/* ── authorisation ───────────────────────────────────────────────────────── */

/** Ordered by privilege: each role includes everything below it. */
const RANK: Record<Role, number> = { researcher: 0, writer: 1, editor: 2, admin: 3 };

export function can(session: Session | null, minimum: Role): boolean {
  if (!session) return false;
  return RANK[session.role] >= RANK[minimum];
}

/**
 * Publishing is the one action that is not simply rank-ordered in the plan —
 * it is named explicitly as an editor capability, so it is named explicitly
 * here rather than inferred from a number.
 */
export function canPublish(session: Session | null): boolean {
  return can(session, 'editor');
}

export function canClearImages(session: Session | null): boolean {
  return can(session, 'editor');
}
