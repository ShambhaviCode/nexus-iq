# Nexus IQ — Database Schema

PostgreSQL 16, managed by Prisma 7 migrations (`packages/database/prisma`). The Prisma schema is the authoritative definition; this document explains intent, constraints and query patterns.

## 1. Tenancy model

```
User ─< OrganizationMember >─ Organization ─< Workspace ─< WorkspaceMember >─ User
                                                  │
           every tenant table carries workspace_id (FK, ON DELETE CASCADE)
```

Rules:
- Every tenant-owned table has a non-null `workspace_id` and its unique constraints are **composite with `workspace_id`** (e.g. a team name is unique per workspace, not globally).
- Child tables (participants, events, gold frames) also carry `workspace_id` so that tenant filters never require a join and accidental cross-tenant joins are detectable.
- Repositories accept a `WorkspaceScope` and always add `workspaceId` to `where`.

## 2. Tables

### Identity
| Table | Key columns | Constraints / indexes |
|---|---|---|
| `users` | id, email (citext-like lower-cased), password_hash, display_name | `UNIQUE(email)` |
| `refresh_tokens` | id, user_id, family_id, token_hash, expires_at, revoked_at, replaced_by_id | `UNIQUE(token_hash)`, `INDEX(user_id)`, `INDEX(family_id)` |
| `organizations` | id, name, slug | `UNIQUE(slug)` |
| `organization_members` | org_id, user_id, role (OWNER/ADMIN/MEMBER) | `PK(org_id,user_id)` |
| `workspaces` | id, organization_id, name, slug | `UNIQUE(organization_id, slug)` |
| `workspace_members` | workspace_id, user_id, role | `PK(workspace_id,user_id)`, `INDEX(user_id)` |

### Competitive data
| Table | Purpose | Notable constraints |
|---|---|---|
| `teams` | Team identity within workspace | `UNIQUE(workspace_id, normalized_name)` |
| `players` | Player identity | `UNIQUE(workspace_id, normalized_handle)`; `current_team_id` nullable FK |
| `tournaments` | League/event | `UNIQUE(workspace_id, normalized_name, season)` |
| `series` | Bo1/3/5 grouping | `UNIQUE(workspace_id, source_provider, source_external_id)` |
| `matches` | One game | `UNIQUE(workspace_id, source_provider, source_external_id)`; `CHECK(blue_team_id <> red_team_id)`; indexes below |
| `match_team_stats` | Per side aggregate (objectives, gold@N) | `UNIQUE(match_id, side)` |
| `match_participants` | Per player per game | `UNIQUE(match_id, side, role)`, `INDEX(workspace_id, player_id)`, `INDEX(workspace_id, champion)` |
| `match_draft_actions` | Ordered pick/ban | `UNIQUE(match_id, sequence)` |
| `match_events` | Timeline (objectives, kills) | `INDEX(match_id, timestamp_ms)`, `INDEX(workspace_id, type)` |
| `gold_frames` | Team gold per minute | `PK(match_id, minute)` |

### Provenance and quality
| Table | Purpose |
|---|---|
| `import_batches` | One upload/pull: provider, file name, sha256, status, counts, timings, `created_by`. `UNIQUE(workspace_id, checksum_sha256)` gives file-level idempotency |
| `data_quality_issues` | Severity, code, entity reference, JSON-pointer-like path, message |
| `matches.import_batch_id`, `source_provider`, `source_external_id`, `content_hash`, `is_demo` | Row-level provenance and dedupe |

### Product data
| Table | Purpose |
|---|---|
| `intelligence_queries` | Question, prompt id/version/hash, model, status, tool calls, evidence, validated answer, confidence, usage, latency |
| `draft_scenarios` | Draft config + state document (Phase 4) |
| `reports` | Report document + status (Phase 5) |
| `audit_logs` | Actor, action, entity, metadata, request ID, IP; `INDEX(workspace_id, created_at DESC)` |

## 3. JSONB usage (and why)
| Column | Justification |
|---|---|
| `match_events.payload` | Type-specific attributes (dragon element, killer/victim, assisting players) vary by event type; queried by `type` (a real column), payload only read per match |
| `import_batches.summary` | Opaque counters/diagnostics written once, displayed as-is |
| `intelligence_queries.tool_calls/evidence/answer` | Immutable audit record of an AI exchange; shape versioned by `prompt_version`; never filtered on inner fields |
| `draft_scenarios.config/state` | A versioned document validated by the draft engine; always loaded whole |
| `audit_logs.metadata` | Heterogeneous by action |

Everything queried relationally (teams, sides, champions, roles, results, objectives) is in typed columns.

## 4. Important query patterns and supporting indexes

| Pattern | Query shape | Index |
|---|---|---|
| Team's games in window | `WHERE workspace_id=$1 AND (blue_team_id=$2 OR red_team_id=$2) AND played_at BETWEEN …` | `INDEX(workspace_id, blue_team_id, played_at)`, `INDEX(workspace_id, red_team_id, played_at)` (BitmapOr) |
| Patch filter | `… AND patch = ANY($3)` | `INDEX(workspace_id, patch)` |
| Player history | `match_participants WHERE workspace_id=$1 AND player_id=$2` | `INDEX(workspace_id, player_id)` |
| Champion pool / bans | `match_draft_actions WHERE workspace_id=$1 AND team_id=$2` | `INDEX(workspace_id, team_id, action_type)` |
| Import history | `import_batches WHERE workspace_id=$1 ORDER BY created_at DESC` | `INDEX(workspace_id, created_at)` |
| Audit trail | `audit_logs WHERE workspace_id=$1 ORDER BY created_at DESC` | `INDEX(workspace_id, created_at)` |

## 5. Transaction boundaries
- **Match ingestion**: one transaction per match (match + team stats + participants + draft + events + gold frames + audit). A bad match does not roll back the whole batch; it is recorded as an issue.
- **Registration**: user + organization + owner membership + default workspace + membership in one transaction.
- **Refresh rotation**: revoke old + insert new token in one transaction; reuse of a revoked token revokes the whole family.
- **Workspace membership changes**: change + audit log in one transaction; the last OWNER cannot be removed/demoted.

## 6. Deletion semantics
Workspace delete cascades to all tenant data. Re-import of a changed match deletes and rebuilds its children inside the match transaction (children have `ON DELETE CASCADE` from `matches`).
