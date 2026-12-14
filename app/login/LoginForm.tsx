"use client";

import { useActionState } from "react";
import { login } from "@/lib/actions";

export default function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <form action={action} className="card p-4 space-y-3">
      <input type="hidden" name="next" value={next} />
      <input name="passcode" type="password" className="input text-center" autoComplete="current-password" autoFocus required />
      {state?.error && <p className="text-sm text-center" style={{ color: "var(--red)" }}>{state.error}</p>}
      <button className="btn btn-primary w-full" disabled={pending}>
        {pending ? "Checking…" : "Unlock"}
      </button>
    </form>
  );
}
