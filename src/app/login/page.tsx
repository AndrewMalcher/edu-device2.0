import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { googleReady } from "@/auth";
import { login } from "@/app/actions";
import { currentUser } from "@/application/session";
import { Brand } from "@/components/brand";
import { GoogleButton, ThemeButton } from "@/components/identity-buttons";

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  if (error === "AccessDenied") redirect("/acesso");
  const user = await currentUser();
  if (user) redirect(user.contexts.length ? "/" : "/acesso");
  return (
    <main className="login identity-screen">
      <div className="theme-switch">
        <ThemeButton />
      </div>
      <section className="card">
        <Brand />
        <h1>Acesse sua conta</h1>
        <p>
          Consulte reservas e gerencie os recursos tecnológicos da sua
          instituição.
        </p>
        {error && (
          <p role="alert">
            Não foi possível entrar com o Google. Tente novamente ou procure o
            administrador.
          </p>
        )}
        <form action={login}>
          <GoogleButton ready={googleReady} />
        </form>
        {!googleReady && (
          <p className="auth-info" id="oauth-disabled" role="status">
            O login com Google ainda não foi configurado. Entre em contato com o
            administrador da plataforma.
          </p>
        )}
        <small className="flex justify-center items-center gap-2">
          <ShieldCheck size={16} aria-hidden />
          Use sua conta institucional
        </small>
      </section>
    </main>
  );
}
