import LoginForm from "./LoginForm";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="min-h-[70vh] flex flex-col justify-center gap-6 max-w-sm mx-auto">
      <div className="text-center space-y-2">
        <div className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center font-bold text-white" style={{ background: "var(--accent)" }}>
          S&C
        </div>
        <h1 className="text-2xl font-bold">Strength & Conditioning</h1>
        <p className="text-sm" style={{ color: "var(--muted)" }}>Enter your passcode</p>
      </div>
      <LoginForm next={next ?? "/"} />
    </div>
  );
}
