/**
 * A source of match data. Providers that pull from external systems implement `status()` honestly:
 * an unconfigured provider reports NOT_CONFIGURED with the missing dependency rather than pretending.
 */
export interface ProviderStatus {
  status: "AVAILABLE" | "NOT_CONFIGURED";
  reason: string | null;
}

export interface MatchDataProvider {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  status(): ProviderStatus;
}

export const MATCH_DATA_PROVIDERS = Symbol("MATCH_DATA_PROVIDERS");
