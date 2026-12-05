# Data sources

| Source | Status in Nexus IQ | Notes |
|---|---|---|
| Nexus JSON (`nexus.match-dataset/v1`) | **Working** | Full fidelity: ordered draft, events, per-minute gold. Spec: `docs/architecture/ANALYTICS_CONTRACT.md` |
| Nexus CSV (`nexus.match-rows/v1`) | **Working** | Player + team rows; no draft order, timelines or events (dependent metrics report reduced coverage) |
| Synthetic demo dataset | **Working** | 142 games, 8 fictional teams, every row flagged `isDemo`; generated deterministically by `apps/analytics/nexus_analytics/demo/generator.py` |
| GRID | **Not configured** | Interface + status only. No API key, no authorised documentation available to this project; no endpoints are assumed |

## GRID — what is publicly verifiable (checked 6 Dec 2026)

- GRID is Riot Games' official worldwide esports data partner for League of Legends Esports and VCT.
- **Riot Games Open Access, powered by GRID** opened 14 Nov 2026 for students, researchers, hobbyists and early-stage developers: self-serve account → API key → documentation. It includes the **Central Data Feed** and the **Series State API** (with Loopfeed) for LoL and VALORANT esports. Live series data is delayed by five minutes; Worlds 2026 is the first event available. Sign-up: https://grid.gg/riot-open-access/
- Professional teams get data through GRID's **League of Legends Data Portal**; commercial real-time API access is by agreement with GRID.
- Not publicly stated in the announcement: historical-data coverage, commercial-use terms, rate limits. These must be confirmed from GRID's documentation/terms before building on them.

Sources: lolesports.com "Build with official League of Legends esports data" (12 Nov 2026); grid.gg product pages.

## Integration plan once access is granted

1. Obtain an Open Access key (or team/commercial access) and the official API documentation; review the data licence for the intended use (internal team analytics vs. redistribution).
2. Implement `GridClient` against the documented endpoints only, with the key from `GRID_API_KEY` (Secrets Manager) — never hardcoded.
3. Map GRID series/game state into `nexus.match-dataset/v1` and submit it through the existing ingestion pipeline (normalisation, data-quality issues, idempotency with `sourceProvider = "grid"` + GRID's series/game ids, provenance).
4. Schedule pulls with a BullMQ repeatable job; respect documented rate limits; record every pull as an `ImportBatch`.
5. Flip `GridProvider.status()` to `AVAILABLE` only when a key is configured and a health call succeeds.
