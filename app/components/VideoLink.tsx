/** Opens Charles Allan Price's YouTube video (the YouTube app on iPhone). */
export default function VideoLink({ url, compact = false }: { url: string | null; compact?: boolean }) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Watch video"
      className={`group inline-flex items-center gap-1 rounded-full font-bold shrink-0 transition-transform hover:scale-105 active:scale-95 ${compact ? "w-6 h-6 justify-center" : "pl-1 pr-2.5 py-1 text-xs"}`}
      style={{ background: "var(--red)", color: "#fff" }}
    >
      <span className={`flex items-center justify-center rounded-full ${compact ? "" : "w-5 h-5 bg-white/20"}`}>
        <svg width={compact ? 9 : 10} height={compact ? 9 : 10} viewBox="0 0 24 24" fill="currentColor" className="translate-x-[1px]">
          <path d="M7 4.5v15l12.5-7.5z" />
        </svg>
      </span>
      {!compact && "Video"}
    </a>
  );
}
