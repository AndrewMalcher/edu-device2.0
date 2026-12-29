import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { googleAccess, revokeSession, maxAge } from "./application/google";
import { secureCookie } from "./application/session-config";
import { activeSession } from "./application/access";
import { scoped } from "./infrastructure/scope";
export const googleReady = !!(
  process.env.AUTH_GOOGLE_ID &&
  process.env.AUTH_GOOGLE_SECRET &&
  process.env.AUTH_SECRET &&
  process.env.AUTH_SECRET.length >= 32
);
export const { handlers, signIn, signOut } = NextAuth({
  pages: { signIn: "/login", error: "/login" },
  providers: googleReady
    ? [Google({ checks: ["pkce", "state", "nonce"] })]
    : [],
  useSecureCookies: secureCookie,
  session: { strategy: "jwt", maxAge },
  callbacks: {
    async signIn({ account, profile, user }) {
      if (
        !googleReady ||
        account?.provider !== "google" ||
        profile?.sub !== account.providerAccountId
      )
        return false;
      const sid = await googleAccess(profile);
      if (!sid) return false;
      user.id = sid;
      return true;
    },
    async jwt({ token, user }) {
      if (user) return { sid: user.id };
      if (
        typeof token.sid !== "string" ||
        !(await scoped("global", (tx) =>
          activeSession(tx, token.sid as string),
        ))
      )
        return null;
      return token;
    },
    async session({ session }) {
      return { expires: session.expires };
    },
  },
  events: {
    async signOut(event) {
      if ("token" in event && typeof event.token?.sid === "string")
        await revokeSession(event.token.sid);
    },
  },
  logger: {
    error(error) {
      console.error("Erro de autenticação", error.name);
    },
  },
});
