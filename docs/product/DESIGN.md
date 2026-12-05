# Nexus IQ — Design

## 1. Principles
1. **Numbers carry their provenance.** Every statistic renders with its sample size (`n=14`) and, when coverage < 100 %, a coverage indicator. Low-confidence values are visually de-emphasised and labelled, never hidden.
2. **No decoration without function.** No button, tab or chart without a working action or real data. Unimplemented areas are absent from navigation, not greyed-out teasers.
3. **Dense but calm.** Analysts compare many numbers; layouts favour tables and small multiples over hero cards.
4. **Demo data is loud.** Any view containing `isDemo` rows shows a persistent amber `DEMO DATA` badge.

## 2. Information architecture
```
/login, /register
/workspaces                          workspace picker / create
/w/[workspaceId]/overview            executive overview
/w/[workspaceId]/scouting            team list with filters
/w/[workspaceId]/scouting/[teamId]   opponent report (tabs: Overview · Objectives · Gold · Players · Draft)
/w/[workspaceId]/intelligence        AI analyst (question, answer, evidence panel, history)
/w/[workspaceId]/data                imports: upload, batch list, batch detail with quality issues
/w/[workspaceId]/admin               members & roles, integrations status, audit log
(Phase 4+) /macro, /draft, /reports
```

## 3. Visual system
- **Base**: shadcn/ui-style components (new-york conventions, hand-written on Radix because the shadcn registry was unreachable from the build environment) on Tailwind 4 CSS variables. Dark-only by design (analysts work in dim rooms); print styles switch to light for reports.
- **Side colours** are semantic tokens, not raw hex: `--side-blue` (#3B82F6 family) and `--side-red` (#EF4444 family). They are always paired with a text label ("Blue"/"Red") so colour is never the only signal.
- **Typography**: Geist Sans / Geist Mono (bundled via the `geist` package), tabular numerals on every stat.
- **Palette**: graphite/charcoal surfaces (oklch 0.15–0.23), restrained electric-lime accent (`--primary`), semantic side colours.
- **Confidence styling**: `high` normal weight; `medium` normal with dotted underline + tooltip; `low` muted colour + "Low sample" chip.

## 4. Component inventory (reusable)
`StatValue` (value + n + coverage + confidence), `MetricCard`, `SideBadge`, `DemoBadge`, `DataTable` (sortable, accessible), `GoldCurveChart` / `MatchGoldChart` / `ObjectiveTimingChart` / `ChampionUsageChart` (Apache ECharts, SVG renderer, values from API only), `EventTimeline` (D3 scales + SVG), `ObjectiveBar`, `EmptyState`, `ErrorState` (shows `requestId`), `LoadingSkeleton`, `FileDropzone`, `RoleGate` (hides actions the user's role cannot perform).

## 5. States (required for every data view)
| State | Treatment |
|---|---|
| Loading | Skeleton matching final layout; no spinners over blank pages |
| Empty | Explains why (no imports / filters exclude everything) + the action that fixes it |
| Error | Human message, problem `code`, `requestId`, Retry button wired to `refetch()` |
| Success | Data + provenance footer (games used, date range, import batches) |
| Unavailable | For unconfigured providers (AI, GRID): what is missing and who can configure it |

## 6. Motion
Framer Motion (published as the `motion` package) for tab/panel transitions and evidence panel reveal only; durations ≤ 200 ms; respects `prefers-reduced-motion`.

## 7. Accessibility
Radix primitives via shadcn; visible focus rings; charts have a data-table alternative and `aria-label` summaries; colour contrast ≥ 4.5:1; all interactive targets ≥ 40 px on touch layouts.
