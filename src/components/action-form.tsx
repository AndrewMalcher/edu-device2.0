"use client";
import { useHydrated } from "./use-hydrated";
import { useActionState, startTransition } from "react";
import type { ActionResult } from "../application/secure";
import { Button } from "./ui/button";
import { toast } from "sonner";
import { LoaderCircle } from "lucide-react";
export function ActionForm({
  action,
  children,
  className,
  confirm,
  submit,
}: {
  action: (form: FormData) => Promise<ActionResult>;
  children: React.ReactNode;
  className?: string;
  confirm?: string;
  submit: string;
}) {
  const ready = useHydrated();
  const [result, dispatch, pending] = useActionState(
    async (_: ActionResult | null, data: FormData) => {
      const res = await action(data);
      if (res.ok) toast.success(res.message);
      return res;
    },
    null,
  );
  return (
    <form
      method="post"
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending || (confirm && !window.confirm(confirm))) return;
        const data = new FormData(e.currentTarget);
        startTransition(() => dispatch(data));
      }}
    >
      {children}
      {result && !result.ok && (
        <p
          role="alert"
          className="col-span-full text-sm !text-red-600 dark:!text-red-300"
        >
          {result.message}
        </p>
      )}
      <Button
        disabled={!ready || pending}
        type="submit"
        className="disabled:opacity-60"
      >
        {pending && <LoaderCircle className="animate-spin" size={16} />}
        {pending ? "Salvando…" : submit}
      </Button>
    </form>
  );
}
