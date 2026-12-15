// Strength standards from a program definition (Standards + Lifts sheets), measured against the 1RMs in force.
import type { LiftDef, StandardDef } from "./definition";

const floorHalf = (n: number) => Math.floor(n * 2) / 2;

export type StandardResult = { label: string; target: string; goalText: string | null; mine: number | null; mineText: string | null; pct: number | null };

export function standardResults(
  standards: StandardDef[],
  lifts: LiftDef[],
  oneRms: Partial<Record<string, number | null>>,
  bodyweight: number | null,
): StandardResult[] {
  const bw = bodyweight && bodyweight > 0 ? bodyweight : null;
  const byKey = new Map(lifts.map((l) => [l.key, l]));
  return standards.map((st) => {
    const unit = byKey.get(st.lifts[0])?.unit ?? "kg";
    const kg = (v: number) => `${unit === "+kg" ? "+" : ""}${v} kg${unit === "kg/hand" ? "/hand" : ""}`;
    const reps = st.reps > 1 ? ` × ${st.reps}` : "";
    const vals = st.lifts
      .map((k) => {
        const rm = oneRms[k];
        const l = byKey.get(k);
        if (rm == null || !l) return null;
        if (st.reps <= 1) return rm;
        if (l.kind === "bodyweight") return bw ? floorHalf((bw + rm) / (1 + st.reps / 30) - bw) : null;
        return floorHalf(rm / (1 + st.reps / 30));
      })
      .filter((v): v is number => v != null);
    const mine = vals.length ? Math.max(...vals) : null;
    const goal = bw ? bw * st.goal : null;
    const goalText = !bw
      ? null
      : st.rangeFrom != null && st.rangeTo != null
        ? `${floorHalf(bw * st.rangeFrom)}–${kg(floorHalf(bw * st.rangeTo))}${reps}`
        : `${kg(floorHalf(bw * st.goal))}${reps}`;
    const mineText = mine == null ? null : st.reps <= 1 ? `1RM ${mine} kg` : `≈ ${kg(mine)}${reps}`;
    return { label: st.label, target: st.target, goalText, mine, mineText, pct: mine != null && goal ? Math.round((mine / goal) * 100) : null };
  });
}
