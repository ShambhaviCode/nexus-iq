# AI Showcase: how JetBrains Junie and Claude built NEXUS IQ

This file records which AI tools worked on this repository and what each one actually did. Everything below can be checked in the git history, issue #1 and pull request #2.

## JetBrains Junie: deterministic ban suggestions (Draft Studio)

**How it ran.** Junie runs from GitHub through the official `JetBrains/junie-github-action` (`.github/workflows/junie.yml`). It is triggered by `@junie-agent` in an issue or comment, only by the repository owner, and is authenticated with a Junie key backed by the team's JetBrains AI Ultimate licence (hackathon code).

**The task.** Issue #1 specified the feature: the function signature, the scoring rule `games × (wins + 1) / (games + 2)`, the tie-break order, the minimum-games threshold, the test cases and where it appears in the UI.

**What Junie delivered (PR #2, merged as `7a3fdfb`):**

| Area | Change |
| --- | --- |
| `packages/draft-engine/src/bans.ts` | `suggestBans()`: pure and deterministic. It filters by sample size and by unavailable/Fearless-locked champions, uses a Laplace-smoothed win-rate score, has a stable three-key sort and builds its explanation only from the input numbers. |
| `packages/draft-engine/src/bans.test.ts` | 7 Vitest tests: formula, threshold, exclusion, sort order, a tie on rounded score, empty input, limits (including 0 and negative). |
| `apps/web/.../draft-helpers.ts` | `scoutingBanPool()` maps scouting names to champion ids; `draftUnavailable()` combines the current game's picks/bans with the scouted team's Fearless locks (HARD vs SOFT vs OFF). |
| `apps/web/.../draft-helpers.test.ts` | 2 tests that replay a real BO3 Fearless series through the draft engine to check the lock rules. |
| `opponent-intel.tsx`, `draft/page.tsx` | A "Suggested bans" list in Draft Studio, labelled as deterministic. |
| Tooling | Excluded `*.test.ts` from the package build and enabled `src/**/*.test.ts` in Vitest. |

Junie went beyond the brief: it worked out which team is being scouted and applied Fearless locks per team. That makes the suggestions follow the HARD/SOFT Fearless rules rather than just the current game.

**Human review before merge:** build, typecheck and lint across the monorepo; draft-engine tests 52 → 59 and web tests 30 → 32, all passing. Main-branch CI re-runs the full suite after the merge.

**Honest notes.** The first two runs failed for setup reasons, both visible on issue #1: there was no JetBrains AI subscription yet, and then a bring-your-own Google key ran out of its free daily quota. The successful run used the JetBrains AI Ultimate-backed key.

## Claude (Anthropic)

Claude (Claude Code) built the rest of the platform with the team: the NestJS API (auth, tenancy, ingestion), the FastAPI analytics service, the draft engine, the web app, CI, Docker and the deployment configs. Claude also wrote the Junie task and the workflow, and reviewed Junie's PR.

## AI inside the product

The in-app AI coach uses the Claude API with tool calling over deterministic analytics. The model never computes statistics: every number it cites must come from a tool result, and the server checks for numbers that don't. See `docs/architecture/ARCHITECTURE.md`.
