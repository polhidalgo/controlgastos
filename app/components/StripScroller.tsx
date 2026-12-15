"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Horizontal strip that starts scrolled so the active item (data-active="true") is in view. */
export default function StripScroller({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    const active = box?.querySelector<HTMLElement>('[data-active="true"]');
    if (!box || !active || box.scrollWidth <= box.clientWidth) return;
    box.scrollLeft = Math.max(0, active.offsetLeft - box.offsetLeft - (box.clientWidth - active.offsetWidth) / 2);
  }, []);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
