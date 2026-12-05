import { existsSync } from "node:fs";
import { type AppConfig } from "../../config/env.schema";
import type { MatchDataProvider, ProviderStatus } from "./match-data-provider";

export const FILE_PROVIDER_ID = "nexus-file";
export const DEMO_PROVIDER_ID = "nexus-demo";
export const GRID_PROVIDER_ID = "grid";

export class FileImportProvider implements MatchDataProvider {
  readonly id = FILE_PROVIDER_ID;
  readonly name = "File import (JSON / CSV)";
  readonly description = "Upload a nexus.match-dataset/v1 JSON file or nexus.match-rows/v1 CSV. Validated, deduplicated and tracked per batch.";
  status(): ProviderStatus {
    return { status: "AVAILABLE", reason: null };
  }
}

export class DemoDatasetProvider implements MatchDataProvider {
  readonly id = DEMO_PROVIDER_ID;
  readonly name = "Synthetic demo dataset";
  readonly description = "Generated, internally consistent matches between fictional teams. Every row is flagged as demo data.";
  constructor(private readonly path: string | undefined) {}
  status(): ProviderStatus {
    if (!this.path) return { status: "NOT_CONFIGURED", reason: "DEMO_DATASET_PATH is not set on the API." };
    if (!existsSync(this.path)) return { status: "NOT_CONFIGURED", reason: "DEMO_DATASET_PATH points to a file that does not exist." };
    return { status: "AVAILABLE", reason: null };
  }
}

/**
 * GRID (official esports data platform). Access requires a commercial agreement, API credentials and
 * authorised documentation, none of which are available to this project. No endpoints are assumed or
 * called; this adapter only reports its status so the UI can show what is missing.
 */
export class GridProvider implements MatchDataProvider {
  readonly id = GRID_PROVIDER_ID;
  readonly name = "GRID";
  readonly description = "Official match data via GRID. Requires an authorised GRID account and API credentials.";
  status(): ProviderStatus {
    return {
      status: "NOT_CONFIGURED",
      reason: "No GRID credentials or authorised API documentation are available. Use JSON/CSV import until access is granted.",
    };
  }
}

export function buildProviders(config: AppConfig): MatchDataProvider[] {
  return [new FileImportProvider(), new DemoDatasetProvider(config.DEMO_DATASET_PATH), new GridProvider()];
}
