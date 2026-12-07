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
 * GRID — official LoL esports data. For the Sky's The Limit 2026 hackathon, Cloud9 distributes GRID's series
 * event feeds as files (cloud9esports/stl-hackathon-2026-grid-starter), licensed for the hackathon only.
 * The analytics service reads a local clone (STL_DATA_DIR) and converts series to nexus.match-dataset/v1;
 * no GRID data is bundled with this project. Status comes from the analytics service at request time.
 */
export class GridProvider implements MatchDataProvider {
  readonly id = GRID_PROVIDER_ID;
  readonly name = "GRID official esports data (LCK, LEC, LTA, LCS)";
  readonly description =
    "Official League of Legends match feeds from GRID, provided for the Cloud9 x JetBrains Sky's The Limit 2026 hackathon. Import by team or event; licensed for hackathon use only.";
  constructor(private readonly live: ProviderStatus | null = null) {}
  status(): ProviderStatus {
    return (
      this.live ?? {
        status: "NOT_CONFIGURED",
        reason: "The analytics service has no local copy of the GRID hackathon data (STL_DATA_DIR). Use JSON/CSV import or the demo dataset.",
      }
    );
  }
}

export function buildProviders(config: AppConfig, grid: ProviderStatus | null = null): MatchDataProvider[] {
  return [new FileImportProvider(), new DemoDatasetProvider(config.DEMO_DATASET_PATH), new GridProvider(grid)];
}
