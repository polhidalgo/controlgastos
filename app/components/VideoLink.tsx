/** Opens Charles Allan Price's YouTube video (the YouTube app on iPhone). */
export default function VideoLink({ url, compact = false }: { url: string | null; compact?: boolean }) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Watch video"
      className={`inline-flex items-center gap-1 rounded-lg font-semibold shrink-0 ${compact ? "px-1.5 py-1 text-[11px]" : "px-2 py-1 text-xs"}`}
      style={{ background: "rgba(239,68,68,0.12)", color: "#f87171" }}
    >
      <svg width={compact ? 10 : 12} height={compact ? 10 : 12} viewBox="0 0 24 24" fill="currentColor">
        <path d="M8 5v14l11-7z" />
      </svg>
      {!compact && "Video"}
    </a>
  );
}
