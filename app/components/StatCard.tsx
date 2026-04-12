interface StatCardProps {
  label: string;
  value: string;
  sub?: string;
}

export default function StatCard({ label, value, sub }: StatCardProps) {
  return (
    <div
      className="rounded-2xl p-4 flex flex-col gap-1 border"
      style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}
    >
      <p className="text-[10px] font-bold text-zinc-600 uppercase tracking-wider">{label}</p>
      <p className="text-xl font-bold text-white leading-none">{value}</p>
      {sub && <p className="text-[11px] text-zinc-600">{sub}</p>}
    </div>
  );
}
