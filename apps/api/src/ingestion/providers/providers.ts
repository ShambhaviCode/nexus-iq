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
 * GRID — official League of Legends esports data partner. Access routes (verified Dec 2026, see
 * docs/engineering/DATA_SOURCES.md): Riot Games Open Access powered by GRID (free, self-serve API key for
 * students/researchers/hobbyists/early-stage developers; Central Data Feed + Series State API; live data
 * delayed 5 minutes) and the LoL Data Portal / commercial API for professional teams.
 *
 * This project has no GRID API key and no access to GRID's API documentation, so no endpoints are assumed or
 * called. The adapter only reports its status; the client is implemented against the official docs once a
 * key is issued (it will map GRID series/game state into nexus.match-dataset/v1 and reuse the ingestion pipeline).
 */
export class GridProvider implements MatchDataProvider {
  readonly id = GRID_PROVIDER_ID;
  readonly name = "GRID (official LoL esports data)";
  readonly description =
    "Official match data from GRID, Riot Games' esports data partner. Available via Riot Games Open Access (self-serve API key) or GRID's commercial/team access.";
  status(): ProviderStatus {
    return {
      status: "NOT_CONFIGURED",
      reason:
        "No GRID API key is configured and the adapter has not been built against GRID's authorised documentation yet. Register at https://grid.gg/riot-open-access/ (Open Access) or contact GRID for team access; until then use JSON/CSV import.",
    };
  }
}

export function buildProviders(config: AppConfig): MatchDataProvider[] {
  return [new FileImportProvider(), new DemoDatasetProvider(config.DEMO_DATASET_PATH), new GridProvider()];
}
