# Analytics service contract (v1)

The Python service (`apps/analytics`, FastAPI) is stateless. The API is its only caller. All JSON is camelCase.
Pydantic models are the source of truth on the Python side; TypeScript mirrors live in `packages/shared/src/contracts/analytics.ts`.

## 1. Canonical match dataset (`nexus.match-dataset/v1`)

Used for file import (JSON) and as the input shape for every metric endpoint.

```jsonc
{
  "schemaVersion": "nexus.match-dataset/v1",
  "dataset": { "name": "string", "demo": true, "source": "string", "generatedAt": "ISO-8601" },
  "matches": [ CanonicalMatch ]
}
```

`CanonicalMatch`
| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | string | no | DB id; present when the API sends data for analysis, absent on import |
| `externalId` | string | yes | Provider-unique game id (idempotency key with provider) |
| `tournament` | `{name, season?, region?}` | yes | |
| `series` | `{externalId, format: "BO1"\|"BO3"\|"BO5", gameNumber}` \| null | no | |
| `patch` | string `^\d+\.\d+$` | yes | |
| `playedAt` | ISO-8601 datetime | yes | |
| `durationSeconds` | int > 0 | yes | |
| `teams` | `[CanonicalTeam, CanonicalTeam]` | yes | exactly one BLUE and one RED |
| `draft` | `CanonicalDraftAction[]` \| null | no | full ordered pick/ban sequence |
| `goldTimeline` | `{minute, blue, red}[]` \| null | no | team total gold per minute, minute 0..N |
| `events` | `CanonicalEvent[]` \| null | no | objectives and kills |

`CanonicalTeam`: `side` ("BLUE"\|"RED"), `teamId?`, `name`, `shortName?`, `won` (bool), `stats` (below), `players` (exactly 5), `bans?` (string[], used when `draft` is null).

`stats` (every field nullable = unknown): `kills, deaths, towers, inhibitors, dragons, heralds, voidGrubs, barons, elders` (int), `firstBlood, firstTower, firstDragon, firstHerald, firstBaron` (bool), `goldAt10, goldAt15, goldAt20, totalGold` (int).

`CanonicalPlayer`: `playerId?`, `handle`, `role` ("TOP"\|"JUNGLE"\|"MID"\|"BOTTOM"\|"SUPPORT"), `champion`, `kills, deaths, assists` (int), `cs?, gold?, damageToChampions?, visionScore?, csAt10?, goldAt10?` (int, nullable).

`CanonicalDraftAction`: `sequence` (1..20), `side`, `action` ("BAN"\|"PICK"), `champion`.

`CanonicalEvent`: `timestampSeconds` (int ≥ 0), `type` ("KILL"\|"TOWER"\|"INHIBITOR"\|"DRAGON"\|"ELDER"\|"HERALD"\|"VOID_GRUBS"\|"BARON"), `side` (side that achieved it), `subtype?` (e.g. dragon element, tower lane), `count?` (int, e.g. grubs).

## 2. CSV import format (`nexus.match-rows/v1`)

One row per player-game plus one row per team-game (`role` = `TEAM`). Header (order free, names exact):
`gameId, tournament, season, region, seriesId, seriesFormat, gameNumber, patch, playedAt, durationSeconds, side, team, teamShort, won, role, player, champion, kills, deaths, assists, cs, gold, damageToChampions, visionScore, csAt10, goldAt10, towers, inhibitors, dragons, heralds, voidGrubs, barons, elders, firstBlood, firstTower, firstDragon, firstHerald, firstBaron, teamGoldAt10, teamGoldAt15, teamGoldAt20, ban1, ban2, ban3, ban4, ban5`
Player rows leave team columns empty and vice versa. CSV cannot express draft order, gold timelines or events — those are `null` after normalisation and dependent metrics report `missingReason`.

## 3. Endpoints

| Method | Path | Body → Response |
|---|---|---|
| GET | `/health` | `{status:"ok", version}` |
| GET | `/v1/metrics/catalog` | `MetricDefinition[]` |
| POST | `/v1/normalize` | `{format:"json"\|"csv", content:string}` → `{dataset, matches: CanonicalMatch[], issues: QualityIssue[], summary}` |
| POST | `/v1/scouting/team` | `{teamId, matches: CanonicalMatch[]}` → `TeamScoutingReport` |
| POST | `/v1/macro/team` | `{teamId, matches}` → `TeamMacroReport` |
| POST | `/v1/compare` | `{teamIds:[a,b], matches}` → `TeamComparison` |

`QualityIssue`: `{severity:"error"|"warning"|"info", code, message, path, matchExternalId?}`. Errors make a match unusable (excluded from `matches`); warnings keep it.

`MetricResult`:
```jsonc
{ "metricId": "objectives.first_dragon_rate", "version": 1, "label": "First dragon rate",
  "value": 0.62, "unit": "ratio|count|gold|seconds|per_minute|ratio_delta|number",
  "sampleSize": 13, "coverage": 0.93, "confidence": "high|medium|low",
  "sourceMatchIds": ["…"], "missingReason": null, "detail": { } }
```
`ratio` is a proportion in [0,1] (displayed as %); `number` is a plain unitless quantity such as KDA.
`value` is `null` when no game in the window has the required inputs; `missingReason` then explains why.

Confidence (deterministic, also documented in ARCHITECTURE §5): high = n ≥ 10 and coverage ≥ 0.9; medium = n ≥ 5 and coverage ≥ 0.6; else low. `n` = games with the required inputs; coverage = n / games in window.

`MetricDefinition`: `{metricId, version, label, definition, inputs: string[], method, unit, missingData, reliability: "stable"|"experimental"}`.

`TeamScoutingReport`: `{teamId, teamName, window:{games, from, to, patches[]}, record:{wins, losses}, metrics: MetricResult[], players: PlayerSummary[], champions: ChampionUsage[], draft: DraftTendencies, recentMatches: MatchBrief[]}`
- `PlayerSummary`: `{playerId?, handle, role, games, metrics: MetricResult[], championPool: {champion, games, wins}[]}`
- `ChampionUsage`: `{champion, picks, wins, bansBy, bansAgainst, roles: string[]}`
- `DraftTendencies`: `{firstPickPriority: {champion, count}[], blueSidePicks, redSidePicks, bansBy, bansAgainst: {champion,count}[]}`
- `MatchBrief`: `{matchId, opponent, side, won, durationSeconds, playedAt, goldDiffAt15}`

`TeamMacroReport`: `{teamId, goldDiffCurve: {minute, mean, lower, upper, n}[], objectiveTimings: {type, medianSeconds, p25, p75, n, controlRate}[], phases: {phase:"early"|"mid"|"late", definition, metrics: MetricResult[]}[], metrics: MetricResult[]}` — curve CI is a 95% t-interval (SciPy) per minute.

`TeamComparison`: `{teams: [{teamId, teamName, metrics: MetricResult[]}, …], headToHead: {games, winsA, winsB, matchIds[]}}`
