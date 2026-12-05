# Nexus IQ — Product Specification

Status: v0.1 (Phase 1). Owner: principal engineering. Game scope: League of Legends professional play (5v5, two sides, pick/ban draft). The domain model is written so that the game-specific pieces (roles, objectives, draft sequence) are isolated and could be generalised later, but no other title is in scope.

## 1. Problem

Professional esports staff (head coaches, analysts, strategic coaches) spend most of their preparation time assembling opponent data by hand from spreadsheets, VOD notes and third-party sites. The numbers they end up with are rarely reproducible: nobody can say which games a "62% first-dragon rate" was computed over, which patch, or whether the data had gaps.

Nexus IQ gives a team a single workspace where match data is ingested with provenance, every statistic is computed by a deterministic, tested function, and an AI analyst can answer questions **only** by citing those computed statistics.

## 2. Users and roles

| Role | Typical person | Capabilities |
|---|---|---|
| `OWNER` | Org owner / GM | Everything, incl. deleting the workspace and managing owners |
| `ADMIN` | Head analyst | Manage members, imports, integrations, reports |
| `ANALYST` | Analyst | Import data, run analyses, ask AI, create reports and draft scenarios |
| `COACH` | Coach | Read all analytics, ask AI, create draft scenarios and reports |
| `VIEWER` | Player / staff | Read-only access to analytics and published reports |

Roles are per **workspace**. A user can belong to several organizations and workspaces (e.g. a main roster and an academy roster).

## 3. Core concepts

- **Organization** — billing/ownership boundary (an esports club).
- **Workspace** — tenant boundary for data (a roster / competitive programme). Every match, team, player, report and AI query belongs to exactly one workspace.
- **Import batch** — one file or provider pull. Every row of match data references the batch it came from (provenance).
- **Match** — one game (map). Matches can be grouped into a **series** (Bo1/Bo3/Bo5).
- **Metric** — a named, versioned, deterministic computation with a documented definition, inputs, missing-data behaviour and output schema.
- **Evidence item** — a metric result (value, sample size, coverage, source match IDs) that the AI is allowed to cite.
- **Demo data** — synthetic fixtures. Always flagged `isDemo=true` and shown with a visible "DEMO DATA" badge. Never mixed silently with real data.

## 4. Feature areas

### 4.1 Executive overview
Workspace-level summary: data inventory (matches, teams, players, date/patch coverage), last import status and data-quality issue counts, most recently scouted opponents. All figures are live counts from the API; no placeholder figures.

### 4.2 Opponent scouting (Phase 3 vertical slice)
For a selected team and filter window (date range, patch list, tournament, last N games):
- Record, win rate overall and per side, with Wilson 95% interval.
- Objective control: first blood, first tower, first dragon, first herald/grubs, dragon share, baron share.
- Gold differential: mean GD@10/@15/@20, distribution, comeback and throw rates.
- Game length profile (wins vs losses).
- Player performance: KDA, CS/min, gold share, damage share, kill participation, vision/min, champion pool.
- Draft tendencies: most picked / banned champions, first-pick priority, side-dependent picks, bans received.
- Every number shows sample size and coverage; low-confidence numbers are visibly marked.

### 4.3 Macro analytics (Phase 4)
Objective timing distributions, gold-differential curves, early/mid/late game profiles across teams.

### 4.4 Draft studio (Phase 4)
Interactive draft board backed by a rules engine: configurable pick/ban sequence, series formats, Fearless Draft (normal and hard), champion uniqueness, role assignments, history/undo, saved scenarios, scenario comparison.

### 4.5 AI intelligence
Ask a natural-language question ("How does Team X play the first 15 minutes on red side?"). The system selects deterministic tools, computes metrics, builds an evidence package, and Claude returns a structured answer: summary, findings, recommendations, evidence, confidence, limitations. Confidence is computed by the server from sample size and coverage — never by the model. If the AI provider is not configured the feature is shown as unavailable, not faked.

### 4.6 Reports (Phase 5)
Assemble scouting sections and AI answers into a versioned report, share within the workspace, export.

### 4.7 Workspace administration
Members and roles, import history with data-quality reports, integration status (which providers are configured and why others are not), audit log.

## 5. Data sources

| Source | Status | Notes |
|---|---|---|
| Nexus canonical JSON | Implemented (Phase 3) | Full fidelity: draft order, events, gold frames |
| Nexus CSV (participant + team rows) | Implemented (Phase 3) | Aggregate objectives only; no event timeline or full draft order |
| GRID | Interface only | Requires authorised documentation and credentials. Adapter reports `NOT_CONFIGURED`; no endpoints are assumed |

## 6. Non-functional requirements

- Tenant isolation enforced at repository level; cross-tenant access returns 404 (no existence leak).
- Re-importing the same file is a no-op (idempotent); re-importing a corrected game replaces it and records the change.
- p95 scouting endpoint latency < 800 ms for a team with 200 games on a single API instance.
- All AI answers are reproducible: question, prompt version, model, tool calls and evidence are persisted.
- WCAG 2.1 AA for core flows; responsive from 375 px.

## 7. Out of scope (for now)
Live in-game data feeds, VOD analysis, payments/billing, SSO/SAML, mobile apps.

## 8. Success criteria for the Phase 3 slice
An analyst can: register → create workspace → import the demo dataset (or their own JSON/CSV) → see import status and quality issues → open a scouting report for an opponent → ask the AI a question and receive an answer whose every number links to evidence.
