"use client";
import { Button } from "@/components/ui/button";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="card m-8" role="alert">
      <h2>Não foi possível carregar os dados.</h2>
      <Button onClick={reset}>Tentar novamente</Button>
    </section>
  );
}
