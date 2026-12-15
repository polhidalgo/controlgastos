"use client";

import { useState } from "react";

/** Two-tap delete: the first tap arms it, the second submits the server action. */
export default function ConfirmDelete({ action, label }: { action: () => Promise<void>; label: string }) {
  const [armed, setArmed] = useState(false);
  return (
    <form action={action}>
      <button
        type={armed ? "submit" : "button"}
        onClick={(e) => {
          if (!armed) {
            e.preventDefault();
            setArmed(true);
          }
        }}
        className="w-full text-xs font-bold py-2"
        style={{ color: armed ? "var(--red)" : "var(--muted)" }}
      >
        {armed ? `Tap again to ${label.toLowerCase()}` : label}
      </button>
    </form>
  );
}
