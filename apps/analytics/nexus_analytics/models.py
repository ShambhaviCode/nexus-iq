"""Pydantic models for the analytics contract (docs/architecture/ANALYTICS_CONTRACT.md).

All JSON is camelCase on the wire; Python attributes are snake_case.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

SCHEMA_VERSION = "nexus.match-dataset/v1"

Side = Literal["BLUE", "RED"]
Role = Literal["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"]
ROLES: tuple[Role, ...] = ("TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT")
SeriesFormat = Literal["BO1", "BO3", "BO5"]
DraftActionType = Literal["BAN", "PICK"]
EventType = Literal["KILL", "TOWER", "INHIBITOR", "DRAGON", "ELDER", "HERALD", "VOID_GRUBS", "BARON"]
EVENT_TYPES: tuple[EventType, ...] = (
    "KILL",
    "TOWER",
    "INHIBITOR",
    "DRAGON",
    "ELDER",
    "HERALD",
    "VOID_GRUBS",
    "BARON",
)
Severity = Literal["error", "warning", "info"]
Confidence = Literal["high", "medium", "low"]
# "number" = a plain unitless quantity that is not a proportion (e.g. KDA).
Unit = Literal["ratio", "count", "gold", "seconds", "per_minute", "ratio_delta", "number"]
Reliability = Literal["stable", "experimental"]


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="ignore")


# ---------------------------------------------------------------- canonical dataset


class Tournament(CamelModel):
    name: str = Field(min_length=1, max_length=200)
    season: str | None = Field(default=None, max_length=50)
    region: str | None = Field(default=None, max_length=50)


class Series(CamelModel):
    external_id: str = Field(min_length=1, max_length=200)
    format: SeriesFormat
    game_number: int = Field(ge=1, le=5)


class TeamStats(CamelModel):
    kills: int | None = Field(default=None, ge=0)
    deaths: int | None = Field(default=None, ge=0)
    towers: int | None = Field(default=None, ge=0, le=11)
    inhibitors: int | None = Field(default=None, ge=0)
    dragons: int | None = Field(default=None, ge=0)
    heralds: int | None = Field(default=None, ge=0)
    void_grubs: int | None = Field(default=None, ge=0)
    barons: int | None = Field(default=None, ge=0)
    elders: int | None = Field(default=None, ge=0)
    first_blood: bool | None = None
    first_tower: bool | None = None
    first_dragon: bool | None = None
    first_herald: bool | None = None
    first_baron: bool | None = None
    gold_at10: int | None = Field(default=None, ge=0)
    gold_at15: int | None = Field(default=None, ge=0)
    gold_at20: int | None = Field(default=None, ge=0)
    total_gold: int | None = Field(default=None, ge=0)


class Player(CamelModel):
    player_id: str | None = None
    handle: str = Field(min_length=1, max_length=100)
    role: Role
    champion: str = Field(min_length=1, max_length=50)
    kills: int = Field(ge=0)
    deaths: int = Field(ge=0)
    assists: int = Field(ge=0)
    cs: int | None = Field(default=None, ge=0)
    gold: int | None = Field(default=None, ge=0)
    damage_to_champions: int | None = Field(default=None, ge=0)
    vision_score: int | None = Field(default=None, ge=0)
    cs_at10: int | None = Field(default=None, ge=0)
    gold_at10: int | None = Field(default=None, ge=0)


class Team(CamelModel):
    side: Side
    team_id: str | None = None
    name: str = Field(min_length=1, max_length=200)
    short_name: str | None = Field(default=None, max_length=20)
    won: bool
    stats: TeamStats = Field(default_factory=TeamStats)
    players: list[Player]
    bans: list[str] | None = None

    @property
    def key(self) -> str:
        """Identity used to match a team against a requested teamId (DB id if present, else name)."""
        return self.team_id or self.name


class DraftAction(CamelModel):
    sequence: int = Field(ge=1, le=20)
    side: Side
    action: DraftActionType
    champion: str = Field(min_length=1, max_length=50)


class GoldFrame(CamelModel):
    minute: int = Field(ge=0, le=120)
    blue: int = Field(ge=0)
    red: int = Field(ge=0)


class Event(CamelModel):
    timestamp_seconds: int = Field(ge=0)
    type: EventType
    side: Side
    subtype: str | None = Field(default=None, max_length=50)
    count: int | None = Field(default=None, ge=1)


class Match(CamelModel):
    id: str | None = None
    external_id: str = Field(min_length=1, max_length=200)
    tournament: Tournament
    series: Series | None = None
    patch: str = Field(pattern=r"^\d+\.\d+$")
    # Timezone required: ordering games across regions with naive timestamps would be ambiguous.
    played_at: AwareDatetime
    duration_seconds: int = Field(gt=0, le=6 * 3600)
    teams: list[Team]
    draft: list[DraftAction] | None = None
    gold_timeline: list[GoldFrame] | None = None
    events: list[Event] | None = None

    @property
    def match_id(self) -> str:
        return self.id or self.external_id

    def team(self, side: Side) -> Team:
        return next(t for t in self.teams if t.side == side)


class Dataset(CamelModel):
    name: str = Field(min_length=1, max_length=300)
    demo: bool = False
    source: str | None = Field(default=None, max_length=300)
    generated_at: datetime | None = None


class MatchDataset(CamelModel):
    schema_version: Literal["nexus.match-dataset/v1"]
    dataset: Dataset
    matches: list[Match]


# ---------------------------------------------------------------- normalisation


class QualityIssue(CamelModel):
    severity: Severity
    code: str
    message: str
    path: str
    match_external_id: str | None = None


class NormalizeRequest(CamelModel):
    format: Literal["json", "csv"]
    # 20 MB of text is ~5x the size of a 500-game JSON dataset with full timelines.
    content: str = Field(max_length=20_000_000)


class NormalizeSummary(CamelModel):
    received: int
    accepted: int
    rejected: int
    errors: int
    warnings: int
    infos: int
    demo: bool


class NormalizeResponse(CamelModel):
    dataset: Dataset
    matches: list[Match]
    issues: list[QualityIssue]
    summary: NormalizeSummary


# ---------------------------------------------------------------- metrics


class MetricDefinition(CamelModel):
    metric_id: str
    version: int
    label: str
    definition: str
    inputs: list[str]
    method: str
    unit: Unit
    missing_data: str
    reliability: Reliability = "stable"


class MetricResult(CamelModel):
    metric_id: str
    version: int
    label: str
    value: float | None
    unit: Unit
    sample_size: int
    coverage: float
    confidence: Confidence
    source_match_ids: list[str]
    missing_reason: str | None = None
    detail: dict[str, Any] | None = None


MAX_MATCHES = 2000


class TeamRequest(CamelModel):
    team_id: str = Field(min_length=1)
    matches: list[Match] = Field(max_length=MAX_MATCHES)


class CompareRequest(CamelModel):
    team_ids: list[str] = Field(min_length=2, max_length=2)
    matches: list[Match] = Field(max_length=MAX_MATCHES)


class Window(CamelModel):
    games: int
    from_: datetime | None = Field(default=None, alias="from")
    to: datetime | None = None
    patches: list[str]


class Record(CamelModel):
    wins: int
    losses: int


class ChampionPoolEntry(CamelModel):
    champion: str
    games: int
    wins: int


class PlayerSummary(CamelModel):
    player_id: str | None
    handle: str
    role: Role
    games: int
    metrics: list[MetricResult]
    champion_pool: list[ChampionPoolEntry]


class ChampionUsage(CamelModel):
    champion: str
    picks: int
    wins: int
    bans_by: int
    bans_against: int
    roles: list[str]


class ChampionCount(CamelModel):
    champion: str
    count: int


class DraftTendencies(CamelModel):
    first_pick_priority: list[ChampionCount]
    blue_side_picks: list[ChampionCount]
    red_side_picks: list[ChampionCount]
    bans_by: list[ChampionCount]
    bans_against: list[ChampionCount]


class MatchBrief(CamelModel):
    match_id: str
    opponent: str
    side: Side
    won: bool
    duration_seconds: int
    played_at: datetime
    gold_diff_at15: int | None


class TeamScoutingReport(CamelModel):
    team_id: str
    team_name: str
    window: Window
    record: Record
    metrics: list[MetricResult]
    players: list[PlayerSummary]
    champions: list[ChampionUsage]
    draft: DraftTendencies
    recent_matches: list[MatchBrief]


class GoldDiffPoint(CamelModel):
    minute: int
    mean: float
    lower: float | None
    upper: float | None
    n: int


class ObjectiveTiming(CamelModel):
    type: EventType
    median_seconds: float | None
    p25: float | None
    p75: float | None
    n: int
    control_rate: float | None


class Phase(CamelModel):
    phase: Literal["early", "mid", "late"]
    definition: str
    metrics: list[MetricResult]


class TeamMacroReport(CamelModel):
    team_id: str
    gold_diff_curve: list[GoldDiffPoint]
    objective_timings: list[ObjectiveTiming]
    phases: list[Phase]
    metrics: list[MetricResult]


class ComparedTeam(CamelModel):
    team_id: str
    team_name: str
    metrics: list[MetricResult]


class HeadToHead(CamelModel):
    games: int
    wins_a: int
    wins_b: int
    match_ids: list[str]


class TeamComparison(CamelModel):
    teams: list[ComparedTeam]
    head_to_head: HeadToHead
