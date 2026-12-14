import { PageHeader } from "../components/ui";
import ImportForm from "./ImportForm";

export const dynamic = "force-dynamic";

export default function ImportPage() {
  return (
    <div className="space-y-7">
      <PageHeader
        back={{ href: "/mat", label: "Mat" }}
        title="Import"
        badge="⌚ Zepp .fit"
        lead="In Zepp open the workout, export it as FIT and pick the file here. Duration, heart rate and zones are filled in for you."
      />
      <div className="max-w-xl">
        <ImportForm />
      </div>
    </div>
  );
}
