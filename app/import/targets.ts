// Shared by the import page (server) and the form (client).
export const TARGETS = [
  { key: "mat", label: "Mat" },
  { key: "conditioning-main", label: "Conditioning" },
  { key: "conditioning-optional", label: "Optional cond." },
] as const;
export type TargetKey = (typeof TARGETS)[number]["key"];
