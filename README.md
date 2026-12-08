<div align="center">

<img src="assets/readme/logo.svg" alt="NEXUS IQ logo" width="88" />

# NEXUS IQ

**Scout the opponent. Draft the series.**

League of Legends scouting and Fearless draft intelligence, built on official GRID match data.

Every number comes from deterministic analytics with its sample size on show, and the AI coach can only cite that evidence.

[![CI](https://github.com/ShambhaviCode/nexus-iq/actions/workflows/ci.yml/badge.svg)](https://github.com/ShambhaviCode/nexus-iq/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178c6?logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-API-e0234e?logo=nestjs&logoColor=white)
![Python](https://img.shields.io/badge/Python-FastAPI-3776ab?logo=python&logoColor=white)
![Data](https://img.shields.io/badge/data-official%20GRID-c8f24a)
![Junie](https://img.shields.io/badge/built%20with-JetBrains%20Junie-000000?logo=jetbrains&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-3fd9a0)

[**Live demo**](https://nexus-iq-web.onrender.com) &nbsp;·&nbsp; [Try it in 60 seconds](#-try-it-in-60-seconds) &nbsp;·&nbsp; [Run it on GRID data](#-official-grid-data) &nbsp;·&nbsp; [How Junie helped](AI_SHOWCASE.md)

<br />

<img src="assets/readme/hero.jpg" alt="NEXUS IQ: the Cloud9 Kia scouting report and the Fearless draft studio, on official GRID data" width="900" />

</div>

> [!NOTE]
> Built for the **Cloud9 × JetBrains Sky's The Limit 2026** hackathon (Category 2: LoL macro scouting & draft management).
> The hosted demo runs on a clearly labelled **synthetic** dataset, because the GRID hackathon licence keeps official data off public servers. Every screenshot in this README is from NEXUS IQ running locally on the **official GRID data**. Free hosting sleeps when idle, so the first load can take about a minute.

<br />

## 😵‍💫 The problem

A pro team plays a best-of-five on Saturday. The analyst has VODs, a spreadsheet of last split's drafts, and a feeling that the opponent "loves blue side". Under **Fearless Draft**, every champion a team picks is locked for the rest of the series, so preparation isn't one draft any more, it's a plan for five.

The numbers that matter (side win rates, gold at 15, who takes first dragon, what they pick when they're on red) exist in the match data, but they're scattered, and a number without its sample size is a guess dressed up as a fact. AI assistants make that worse: ask one about a team and it will happily invent a win rate.

**NEXUS IQ turns official match data into a scouting report and a Fearless series plan, and shows the evidence behind every number.**

<br />

## ✨ What NEXUS IQ does

#### 📡 Official GRID data, one click
Import any team or event from the GRID hackathon feeds. Every game is rebuilt from raw events (box score, Fearless draft, objectives with timestamps, per-minute gold) and checked against the final box score. 142 Cloud9 Kia games import with **0 validation errors**.

#### 🎯 Opponent intelligence
42 deterministic metrics per team: side win rates, gold at 10/15/20, first blood/tower/dragon/herald, objective control, comebacks, durations, champion pools. Each shows its **sample size and a confidence level**, and the window can be filtered by patch.

#### ♟️ Fearless draft studio
A rules engine for BO1/BO3/BO5 with HARD and SOFT Fearless locks that follow each team across games. Live opponent intel, **suggested bans**, saved scenarios and side-by-side draft comparison.

#### 📈 Macro analytics
Gold-difference curves with confidence bands, objective timing distributions and an event timeline for every game. Compare any two teams.

#### 🤖 An AI coach that can't bluff
Claude answers questions by calling the same deterministic analytics tools. Every claim cites evidence IDs, and the server rejects any number that doesn't appear in a tool result.

#### 🔒 Built like a real product
Workspaces with roles, Argon2id passwords, rotating refresh tokens with reuse detection, tenant isolation enforced down to the database's foreign keys, rate limiting, audit logs and CSV/JSON import with per-batch provenance.

<br />

## 🖼️ Product showcase

<sub>All captured from NEXUS IQ running on the official GRID hackathon data.</sub>

<table>
<tr>
<td width="50%"><img src="assets/readme/scouting.jpg" alt="Cloud9 Kia opponent profile: 63.4% win rate over 142 games, 72.5% on blue side, 54.8% on red, plus 472 gold at 15 minutes" /></td>
<td width="50%"><img src="assets/readme/grid-import.jpg" alt="Data page: Official GRID esports data panel connected with 745 series, and an import of 142 Cloud9 Kia games with 0 failures" /></td>
</tr>
<tr>
<td><b>Opponent profile.</b> Cloud9 Kia: 63.4% win rate (n=142), 72.5% on blue vs 54.8% on red, +472 gold at 15:00. Every tile shows n and a confidence level.</td>
<td><b>GRID import.</b> Pick a team or event and import. 142 real games created, 0 failed, each with provenance.</td>
</tr>
<tr>
<td><img src="assets/readme/draft-studio.jpg" alt="Fearless draft studio: Cloud9 Kia versus Team Liquid Alienware, Ryze and Rakan banned, suggested bans updating" /></td>
<td><img src="assets/readme/macro.jpg" alt="Macro analytics comparing Cloud9 Kia and Team Liquid Alienware gold curves with confidence bands and objective timings" /></td>
</tr>
<tr>
<td><b>Fearless draft studio.</b> Ban Team Liquid's top picks and the suggestions update: usage × smoothed win rate, skipping anything taken or Fearless-locked.</td>
<td><b>Macro.</b> Cloud9 Kia vs Team Liquid: gold curves with confidence bands and when each objective usually falls.</td>
</tr>
<tr>
<td><img src="assets/readme/draft-tendencies.jpg" alt="Draft tab: champion usage, first-pick priority and bans against Cloud9 Kia" /></td>
<td><img src="assets/readme/gold-tempo.jpg" alt="Gold and tempo tab: average gold difference by minute with a confidence band" /></td>
</tr>
<tr>
<td><b>Draft tendencies.</b> Comfort picks, first-pick priorities and what opponents ban against them.</td>
<td><b>Gold & tempo.</b> Average gold difference by minute; minutes with fewer than 5 games are left out rather than guessed.</td>
</tr>
</table>

<details>
<summary><b>More screens</b>: overview, objectives, sign-in</summary>
<br />
<img src="assets/readme/overview.jpg" alt="Workspace overview: matches, teams, players, patches and data coverage" />
<img src="assets/readme/objectives.jpg" alt="Objectives tab: first objectives and control rates" />
<img src="assets/readme/sign-in.jpg" alt="Sign-in page with the product pitch" />
</details>

<br />

## ⚡ Try it in 60 seconds

1. Open **[nexus-iq-web.onrender.com](https://nexus-iq-web.onrender.com)** (give it a minute if it was asleep).
2. **Create an account**: any email, a password of 12+ characters.
3. **Data → Load demo dataset**: 142 synthetic games, flagged as demo data everywhere.
4. **Opponents** → pick a team. **Macro analytics** → compare two teams. **Draft studio** → choose two teams → **New series**, then ban and pick to watch Fearless locks and suggested bans.

<br />

## 📡 Official GRID data

For the hackathon, Cloud9 distributes GRID's League of Legends series feeds as files ([cloud9esports/stl-hackathon-2026-grid-starter](https://github.com/cloud9esports/stl-hackathon-2026-grid-starter)). They are licensed for the hackathon only, so **NEXUS IQ never bundles them**: the analytics service reads your local clone, and `.gitignore` blocks data files from this repo.

```bash
git clone https://github.com/cloud9esports/stl-hackathon-2026-grid-starter ../stl-hackathon-2026-grid-starter
export STL_DATA_DIR=$PWD/../stl-hackathon-2026-grid-starter
bash infrastructure/scripts/dev-stack.sh start      # see Run locally
```

Then **Data → Official GRID esports data → Import from GRID** (for example `Cloud9 Kia`, or an event like `LCS - Split 3 2026`).

<details>
<summary><b>How the converter works</b></summary>
<br />

`apps/analytics/nexus_analytics/grid/` streams each zstd-compressed JSONL feed once:

- **Final state** (`includesFullState` snapshots): teams, players, champions, kills/deaths/assists, objectives with *completedFirst*, the full draft and the winner.
- **Timeline**: kills, towers, inhibitors, every drake type, heralds, void grubs, barons and elders, stamped with the game clock carried on each event.
- **Gold curve**: team gold at each minute is the sum of each player's latest `totalMoneyEarned` seen up to that minute.
- **Roles**: GRID doesn't label them, so they're inferred. The jungler has the most neutral-monster kills, and laners are assigned by where they stood between 1:30 and 14:00, with the lower-CS bot laner as support. Every inferred role is flagged as such.
- **Guards**: sessions GRID marked invalid are skipped, substitutes without a champion are dropped, and post-game noise is ignored. Corrupt clock readings (one feed reported **498,297 seconds** mid-game) are rejected.
- **Validation**: every converted game passes the same validator as any import. On all 142 Cloud9 Kia games, the event counts for towers, dragons and barons match the box score exactly.

Tests use a synthetic feed in GRID's envelope format (`apps/analytics/tests/test_grid.py`), so no licensed data is stored here.
</details>

<br />

## 🧭 Architecture

```
 Next.js web ──/api/*──▶ NestJS API ──▶ PostgreSQL (Prisma)
                            │  ├─▶ Redis (BullMQ ingestion queue, rate limits, session revocation, cache)
                            │  └─▶ Claude API (tool calling over deterministic analytics)
                            └────▶ Python analytics (FastAPI · Polars · pandas · SciPy)
                                       └─▶ local GRID feeds (STL_DATA_DIR, never bundled)
```

| Module | Role |
| --- | --- |
| `apps/web` | Next.js 16 + React 19 app: scouting, draft studio, macro, coach, reports, data. Tailwind 4, Radix, ECharts, D3, TanStack Query. |
| `apps/api` | NestJS API: auth, workspaces and roles, ingestion queue, competitive data, draft scenarios, AI coach, reports. RFC 9457 errors, OpenAPI at `/docs`. |
| `apps/analytics` | FastAPI service: normalisation and validation, 42 metrics with confidence rules, and the GRID converter. Stateless. |
| `packages/draft-engine` | Pure, immutable draft state machine: formats, Fearless HARD/SOFT locks, replay validation, scenario comparison, **ban suggestions (built by Junie)**. |
| `packages/database` | Prisma 7 schema and SQL migrations, including hand-written composite tenant foreign keys. |
| `packages/shared` | Zod contracts shared by web, API and the analytics contract. |

More: [`docs/architecture/ARCHITECTURE.md`](docs/architecture/ARCHITECTURE.md) · [`ANALYTICS_CONTRACT.md`](docs/architecture/ANALYTICS_CONTRACT.md) · [`DATABASE_SCHEMA.md`](docs/architecture/DATABASE_SCHEMA.md)

<br />

## 🔐 Data, privacy and security

| Question | Answer |
| --- | --- |
| Where does GRID data live? | Only on your machine, read from `STL_DATA_DIR`. Never committed, never on the hosted demo. |
| Can the AI make up stats? | No. It can only call deterministic tools; answers cite evidence IDs and ungrounded numbers are rejected. Confidence is computed by the server, not the model. |
| Can one team see another's data? | No. Workspace scope is required by every repository call, non-members get 404, and composite foreign keys stop cross-workspace references in the database itself. |
| Passwords and sessions? | Argon2id; 15-minute access tokens; opaque refresh tokens stored hashed, rotated on use, with reuse detection that revokes the whole session family. |
| Abuse protection? | Redis-backed rate limits (stricter on auth), CSRF header on cookie requests, Helmet CSP, CORS allow-list. |
| Secrets? | Environment only, validated at startup. Logs and audit entries are scrubbed. |

<br />

## 🤖 How AI was used, honestly

- **JetBrains Junie** built the ban-suggestion feature end to end from issue [#1](https://github.com/ShambhaviCode/nexus-iq/issues/1): engine, tests and UI, running through the official Junie GitHub Action on a JetBrains AI Ultimate licence. We reviewed and merged PR [#2](https://github.com/ShambhaviCode/nexus-iq/pull/2). Full write-up: [**AI_SHOWCASE.md**](AI_SHOWCASE.md).
- **Claude Code** pair-built the rest of the platform with us.
- **In the product**, Claude powers the coach, but only as a narrator of deterministic evidence.

<br />

## 🛠️ Run locally

Requirements: Node ≥ 22.18, pnpm 10, Python 3.13 + [uv](https://docs.astral.sh/uv/), PostgreSQL 16, Redis 7.

```bash
pnpm install
pnpm --filter @nexus/database generate
pnpm build
(cd apps/analytics && uv sync)
bash infrastructure/scripts/dev-stack.sh start   # services → migrate → analytics :8000 → API :4000 → web :3000
```

Open http://127.0.0.1:3000, create an account, then **Data → Load demo dataset** or **Import from GRID**. API docs: http://127.0.0.1:4000/docs. Set `ANTHROPIC_API_KEY` to enable the AI coach. All variables: [`docs/engineering/ENVIRONMENT.md`](docs/engineering/ENVIRONMENT.md).

| Command | What it does |
| --- | --- |
| `pnpm build` · `pnpm typecheck` · `pnpm lint` | Turborepo gates across all TypeScript packages |
| `pnpm test` | Unit tests, plus API tests on in-memory persistence |
| `pnpm --filter @nexus/api test:integration` | API against real PostgreSQL, Redis and the analytics service |
| `cd apps/analytics && uv run pytest -q` | Analytics, metrics and GRID converter tests |
| `pnpm --filter @nexus/web test:e2e` | Playwright: the full user journey against the running stack |
| `bash infrastructure/scripts/smoke-test.sh` | HTTP smoke test: register, refresh, workspace isolation |

**Deploy:** free demo via the [Render Blueprint](https://render.com/deploy?repo=https://github.com/ShambhaviCode/nexus-iq) (`render.yaml`, Postgres from `DATABASE_URL`); production target AWS Amplify + ECS Fargate + RDS + ElastiCache. See [`docs/engineering/DEPLOYMENT.md`](docs/engineering/DEPLOYMENT.md).

<br />

## 📁 Project structure

```
nexus-iq/
├── apps/
│   ├── web/              Next.js app (src/app routes, components, charts, e2e/)
│   ├── api/              NestJS API (auth, workspaces, ingestion, competitive, draft, intelligence, reports)
│   └── analytics/        FastAPI service (normalize/, metrics/, grid/, tests/)
├── packages/
│   ├── draft-engine/     Fearless draft rules engine and ban suggestions
│   ├── database/         Prisma schema, migrations, offline tooling
│   ├── shared/           Zod contracts
│   └── config/           TS and ESLint configs
├── infrastructure/       docker/, render/, scripts/ (dev stack, smoke test)
├── docs/                 product, architecture, engineering
├── assets/readme/        images used in this README
├── .github/workflows/    CI and the Junie agent workflow
├── render.yaml           free-tier demo deployment
└── AI_SHOWCASE.md        how JetBrains Junie and Claude were used
```

<br />

## ✅ Quality and testing

| Suite | Tests |
| --- | --- |
| Draft engine (Vitest) | 59 |
| Shared contracts (Vitest) | 11 |
| Web (Vitest) | 34 |
| API on in-memory persistence (Vitest) | 42 |
| API integration on PostgreSQL + Redis + analytics | 64 |
| Analytics, metrics and GRID converter (pytest) | 78 |
| End-to-end user journeys (Playwright) | 2 |

**290 tests.** CI also applies every migration to an empty database, checks schema drift, runs the smoke test and builds all Docker images.

**Known limitations**
- Roles in GRID data are inferred from positions, not labelled by GRID; they're flagged in the import report.
- The hosted demo can't show GRID data (licence); run locally to see it.
- The AI coach needs an Anthropic API key; without one it shows a clear "not configured" state.
- Free hosting sleeps after 15 idle minutes.

<br />

## 🗺️ Roadmap

- [ ] Live champ-select assistant: pick and ban recommendations as the draft happens
- [ ] Player-level matchup scouting (lane opponents, champion mastery over time)
- [ ] VALORANT support on the same GRID pipeline
- [ ] Scheduled imports for a team's upcoming opponents
- [ ] Shareable scouting reports for staff

<br />

## 🤝 Contributing

Issues and ideas are welcome. For code changes: branch from `main`; `pnpm typecheck && pnpm lint && pnpm test` and the analytics tests must pass; keep analytics deterministic (no statistics computed by an LLM); never commit GRID data.

<br />

<div align="center">

<img src="assets/readme/logo.svg" alt="" width="36" />

**NEXUS IQ** · Scout the opponent. Draft the series.

<sub>MIT licensed. Match data provided by GRID for the Sky's The Limit 2026 hackathon. Not endorsed by Riot Games.</sub>

</div>
