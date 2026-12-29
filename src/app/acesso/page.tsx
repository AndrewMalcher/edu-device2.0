import { logout } from "@/app/actions";
import { Brand } from "@/components/brand";
import { ThemeButton } from "@/components/identity-buttons";
import { Button } from "@/components/ui/button";

export default function AccessDenied() {
  return (
    <main className="login identity-screen">
      <div className="theme-switch">
        <ThemeButton />
      </div>
      <section className="card">
        <Brand />
        <h1>Acesso não liberado</h1>
        <p>
          Seu acesso ainda não foi liberado. Entre em contato com o
          administrador da instituição para verificar seu cadastro.
        </p>
        <form action={logout}>
          <Button className="w-full">Voltar ao login</Button>
        </form>
      </section>
    </main>
  );
}
