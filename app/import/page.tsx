import { PageHeader } from "../components/ui";
import { getSettings } from "@/lib/data";
import { programWeek, todayISO } from "@/lib/dates";
import { getActiveProgram } from "@/lib/active-program";
import ImportForm from "./ImportForm";
import { TARGETS, type TargetKey } from "./targets";

export const dynamic = "force-dynamic";

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ target?: string }> }) {
  const { target } = await searchParams;
  const program = await getActiveProgram();
  const initial: TargetKey = TARGETS.find((t) => t.key === target)?.key ?? "mat";
  const isMat = initial === "mat";
  const week = isMat ? 1 : Math.min((await getActiveProgram()).weeks, Math.max(1, programWeek((await getSettings()).startDate, todayISO())));
  return (
    <div className="space-y-7">
      <PageHeader
        back={isMat ? { href: "/mat", label: "Mat" } : { href: `/conditioning/${week}`, label: "Conditioning" }}
        title="Import"
        badge="⌚ Zepp .fit"
        lead="In Zepp open the workout, export it as FIT and pick the file here. Duration, heart rate and zones are filled in for you."
      />
      <div className="max-w-xl">
        <ImportForm programId={program.id} initialTarget={initial} />
      </div>
    </div>
  );
}
