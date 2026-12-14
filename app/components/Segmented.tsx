"use client";
import Link from "next/link";
import { useState } from "react";

/**
 * Outlined pill with a black thumb that slides to the chosen item.
 * With `href` the items navigate (the thumb moves first, then the route changes);
 * with `onChange` it works as a controlled toggle.
 */
export default function Segmented({
  items,
  active,
  onChange,
  className = "",
  size = "md",
}: {
  items: { key: string; label: React.ReactNode; href?: string }[];
  active: string;
  onChange?: (key: string) => void;
  className?: string;
  size?: "md" | "lg";
}) {
  const [local, setLocal] = useState(active);
  const current = onChange ? active : local;
  const idx = Math.max(0, items.findIndex((i) => i.key === current));
  const pad = size === "lg" ? "!px-6 !py-2 text-lg" : "";

  return (
    <div className={`seg ${className}`} role="tablist">
      <span
        className="seg-thumb"
        style={{ width: `calc((100% - 8px) / ${items.length})`, transform: `translateX(${idx * 100}%)` }}
        aria-hidden
      />
      {items.map((it) =>
        it.href ? (
          <Link
            key={it.key}
            href={it.href}
            role="tab"
            aria-selected={it.key === current}
            className={`seg-item ${pad}`}
            data-active={it.key === current}
            onClick={() => setLocal(it.key)}
          >
            {it.label}
          </Link>
        ) : (
          <button
            key={it.key}
            type="button"
            role="tab"
            aria-selected={it.key === current}
            className={`seg-item ${pad}`}
            data-active={it.key === current}
            onClick={() => (onChange ? onChange(it.key) : setLocal(it.key))}
          >
            {it.label}
          </button>
        ),
      )}
    </div>
  );
}
