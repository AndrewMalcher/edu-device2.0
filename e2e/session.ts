import type {Page} from '@playwright/test'
import {encode} from 'next-auth/jwt'
import {randomUUID} from 'node:crypto'
import {setScope} from '../src/infrastructure/scope'
import {registerGoogleAccess} from '../src/application/google'
import {PrismaClient} from '@prisma/client'
import {db} from '../src/infrastructure/db'
if (
  !/^\/edudevice_e2e_[a-f0-9]{16}$/.test(
    new URL(process.env.DATABASE_URL!).pathname,
  )
)
  throw Error("Use npm run e2e");
export const runtime = new PrismaClient({
  datasourceUrl: process.env.TEST_RUNTIME_URL,
});

// Test-only fixtures in a disposable database, outside the app. No OAuth exchange.
export async function session(page: Page, email: string) {
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  const sid = await runtime.$transaction(async (tx) => {
    await setScope(tx, "global");
    return registerGoogleAccess(tx, {
      email,
      email_verified: true,
      sub: user.googleId ?? randomUUID(),
      name: user.name,
    });
  });
  if (!sid) throw Error("Sessão não autorizada");
  const name = "authjs.session-token";
  const value = await encode({
    secret: process.env.AUTH_SECRET!,
    salt: name,
    token: { sid },
    maxAge: 3600,
  });
  await page
    .context()
    .addCookies([
      {
        name,
        value,
        url: "http://127.0.0.1:3176",
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
  return sid;
}
