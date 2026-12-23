import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { and, desc, eq, gt } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { accounts, entries, sessions } from '../../db/schema.js';
import { seedEntries } from '../../finance-demo/sample.mjs';

const derive = promisify(scrypt);
const sessionAge = 60 * 60 * 24 * 7;
const adminEmail = 'finance@mau.ac.ke';
const cookieName = 'finance_session';
const digest = (token) => createHash('sha256').update(token).digest('hex');

function cookie(request, value, maxAge) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function json(data, status = 200, sessionCookie?) {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (sessionCookie) headers.set('Set-Cookie', sessionCookie);
  return Response.json(data, { status, headers });
}

function failure(error, status) {
  return json({ error }, status);
}

async function workspace(account) {
  const rows = await db.select({
    description: entries.description, type: entries.type, cents: entries.cents,
  }).from(entries).where(eq(entries.accountId, account.id)).orderBy(desc(entries.id));
  return { name: account.name, role: account.role, entries: rows };
}

export default async function handler(request, context) {
  const { action } = context.params;
  const token = (request.headers.get('cookie') ?? '').match(/(?:^|;\s*)finance_session=([0-9a-f]{64})(?:;|$)/)?.[1];

  if (action === 'session' ? request.method !== 'GET' : request.method !== 'POST') {
    return failure('Method not allowed.', 405);
  }
  if (request.method === 'POST' && request.headers.get('origin') !== new URL(request.url).origin) {
    return failure('Request origin is invalid.', 403);
  }

  try {
    if (action === 'signout') {
      if (token) await db.delete(sessions).where(eq(sessions.digest, digest(token)));
      return json({}, 200, cookie(request, '', 0));
    }

    let body;
    if (request.method === 'POST') {
      const raw = await request.text();
      if (raw.length > 4096) return failure('Request is too large.', 413);
      try {
        body = JSON.parse(raw);
      } catch {
        return failure('Invalid request.', 400);
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return failure('Invalid request.', 400);
    }

    if (action === 'signup' || action === 'signin') {
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const password = body.password;
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          typeof password !== 'string' || !password.length || password.length > 128) {
        return failure('Enter a valid email and password of up to 128 characters.', 400);
      }

      let account;
      if (action === 'signup') {
        if (email === adminEmail) return failure('This email is reserved. Use Sign in.', 409);
        if (!name || name.length > 100 || password.length < 8) {
          return failure('Enter a name of up to 100 characters and a password of at least 8 characters.', 400);
        }
        const salt = randomBytes(16).toString('hex');
        const verifier = (await derive(password, salt, 64) as Buffer).toString('hex');
        account = await db.transaction(async (tx) => {
          const [created] = await tx.insert(accounts).values({ email, name, salt, verifier })
            .onConflictDoNothing({ target: accounts.email })
            .returning({ id: accounts.id, name: accounts.name, role: accounts.role });
          if (created) {
            await tx.insert(entries).values([...seedEntries].reverse().map((entry) => ({
              ...entry, type: entry.type as 'income' | 'expense', accountId: created.id,
            })));
          }
          return created;
        });
        if (!account) return failure('That email already has an account. Sign in instead.', 409);
      } else {
        [account] = await db.select().from(accounts).where(eq(accounts.email, email));
        const bootstrapPassword = process.env.FINANCE_ADMIN_BOOTSTRAP_PASSWORD;
        if (!account && email === adminEmail && bootstrapPassword &&
            bootstrapPassword.length >= 12 &&
            timingSafeEqual(Buffer.from(digest(password), 'hex'), Buffer.from(digest(bootstrapPassword), 'hex'))) {
          const salt = randomBytes(16).toString('hex');
          const verifier = (await derive(password, salt, 64) as Buffer).toString('hex');
          await db.insert(accounts).values({ email, name: 'Finance Admin', salt, verifier, role: 'admin' })
            .onConflictDoNothing({ target: accounts.email });
          [account] = await db.select().from(accounts).where(eq(accounts.email, email));
        }
        const candidate = await derive(password, account?.salt ?? 'finance-unknown-account', 64) as Buffer;
        if (!account || (email === adminEmail && account.role !== 'admin') || !timingSafeEqual(candidate, Buffer.from(account.verifier, 'hex'))) {
          return failure('Email or password is incorrect.', 401);
        }
      }

      const newToken = randomBytes(32).toString('hex');
      await db.insert(sessions).values({
        digest: digest(newToken), accountId: account.id, expiresAt: new Date(Date.now() + sessionAge * 1000),
      });
      return json(await workspace(account), 200, cookie(request, newToken, sessionAge));
    }

    if (action !== 'session' && action !== 'entries') return failure('Route not found.', 404);
    if (!token) return failure('Sign in to access your workspace.', 401);
    const [account] = await db.select({ id: accounts.id, name: accounts.name, role: accounts.role })
      .from(sessions).innerJoin(accounts, eq(sessions.accountId, accounts.id))
      .where(and(eq(sessions.digest, digest(token)), gt(sessions.expiresAt, new Date())));
    if (!account) return failure('Sign in to access your workspace.', 401);
    if (action === 'session') return json(await workspace(account));

    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const { type, cents } = body;
    if (!description || description.length > 200 || !['income', 'expense'].includes(type) ||
        !Number.isInteger(cents) || cents < 1 || cents > 2147483647) {
      return failure('Enter a description, transaction type, and a valid positive amount.', 400);
    }
    await db.insert(entries).values({ accountId: account.id, description, type, cents });
    return json({ description, type, cents }, 201);
  } catch {
    return failure('The finance service is temporarily unavailable. Try again shortly.', 503);
  }
}

export const config = { path: '/api/finance/:action' };
