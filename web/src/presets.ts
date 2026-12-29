export interface RaiseInputs {
  cap: string;
  minimum: string;
  others: string;
}

export interface Inputs {
  deposit: string;
  raises: [RaiseInputs, RaiseInputs];
}

export type PresetId = "demo" | "real";

const QUIET_B: RaiseInputs = { cap: "50,000", minimum: "50,000", others: "40,000" };

export const PRESETS: Record<PresetId, { label: string; inputs: Inputs }> = {
  // Same numbers as scripts/demo-setup.ts.
  demo: {
    label: "Demo",
    inputs: {
      deposit: "20,000",
      raises: [{ cap: "100,000", minimum: "50,000", others: "1,000,000" }, QUIET_B],
    },
  },
  // Raise A from a real November raise on MetaDAO. Raise B is made up.
  real: {
    label: "$7.9M raise",
    inputs: {
      deposit: "20,000",
      raises: [{ cap: "100,000", minimum: "50,000", others: "7,900,000" }, QUIET_B],
    },
  },
};

export const SOURCE_7_9M = "https://x.com/MetaDAOProject/status/2119867936429191262";
