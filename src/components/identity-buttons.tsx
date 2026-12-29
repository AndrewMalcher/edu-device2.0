"use client";

import { LoaderCircle, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useFormStatus } from "react-dom";
import { Button } from "./ui/button";
import "./identity.css";

export function ThemeButton() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="icon"
      type="button"
      aria-label="Alternar tema"
      title="Alternar tema"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Moon className="dark:hidden" size={20} />
      <Sun className="hidden dark:block" size={20} />
    </Button>
  );
}

export function GoogleButton({ ready }: { ready: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant="outline"
      className="w-full disabled:cursor-not-allowed disabled:bg-soft"
      disabled={!ready || pending}
      aria-busy={pending}
      aria-live="polite"
      aria-describedby={!ready ? "oauth-disabled" : undefined}
    >
      {pending ? (
        <LoaderCircle aria-hidden size={20} className="animate-spin" />
      ) : (
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
          <path
            fill="#4285F4"
            d="M23.5 12.3c0-.85-.08-1.65-.21-2.4H12v4.6h6.45a5.55 5.55 0 0 1-2.4 3.63v3h3.88C22.21 19.04 23.5 16 23.5 12.3Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.96-1.08 7.94-2.88l-3.88-3A7.24 7.24 0 0 1 5.2 14.28H1.17v3.11A12 12 0 0 0 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.2 14.28a7.27 7.27 0 0 1 0-4.56V6.61H1.17a12 12 0 0 0 0 10.78Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.36.61 4.61 1.8l3.44-3.44A11.6 11.6 0 0 0 12 0 12 12 0 0 0 1.17 6.61L5.2 9.72A7.2 7.2 0 0 1 12 4.75Z"
          />
        </svg>
      )}
      {pending ? "Conectando ao Google…" : "Entrar com Google"}
    </Button>
  );
}
