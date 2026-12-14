"use client";

import { useActionState } from "react";
import { login } from "@/lib/actions";

export default function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="next" value={next} />
      <div className="flex items-center gap-2 rounded-full border-2 bg-white p-1.5 pl-5 focus-within:shadow-[0_0_0_4px_rgba(242,229,46,0.6)] transition-shadow" style={{ borderColor: "var(--ink)" }}>
        <input
          name="passcode"
          type="password"
          placeholder="Passcode"
          aria-label="Passcode"
          className="flex-1 min-w-0 bg-transparent outline-none font-semibold"
          autoComplete="current-password"
          autoFocus
          required
        />
        <button className="btn btn-primary !py-2.5" disabled={pending}>
          {pending ? "Checking…" : "Unlock"}
        </button>
      </div>
      {state?.error && <p className="text-sm font-bold animate-pop" style={{ color: "var(--red)" }}>{state.error}</p>}
    </form>
  );
}
