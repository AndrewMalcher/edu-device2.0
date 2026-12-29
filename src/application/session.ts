import { scoped } from "../infrastructure/scope";
import { cookies } from "next/headers";
import { getToken } from "next-auth/jwt";

import { contextsFor, activeSession } from "./access";
import { secureCookie } from "./session-config";
export async function sessionId() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) return null;
  const token = await getToken({
    req: { headers: { cookie: (await cookies()).toString() } },
    secret,
    secureCookie,
  });
  return typeof token?.sid === "string" ? token.sid : null;
}
export async function currentUser() {
  const id = await sessionId();
  if (!id) return null;
  return scoped("global", async (tx) => {
    const session = await activeSession(tx, id);
    if (!session) return null;
    return {
      userId: session.userId,
      contexts: await contextsFor(tx, session.userId),
    };
  });
}
