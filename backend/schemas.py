from typing import Literal

from pydantic import BaseModel, Field, model_validator


class Filters(BaseModel):
    q: str = Field("", max_length=200)
    oracle: str = Field("", max_length=500)
    set: str = ""
    number: str = ""
    colors: str = Field("", pattern="^[WUBRGC]*$")
    color_field: Literal["colors", "color_identity"] = "color_identity"
    color_mode: Literal["exact", "any", "all", "subset"] = "exact"
    favorites_only: bool = False
    mana_min: float | None = Field(None, ge=0)
    mana_max: float | None = Field(None, ge=0)
    power_min: float | None = None
    power_max: float | None = None
    toughness_min: float | None = None
    toughness_max: float | None = None
    treatment: Literal[
        "", "borderless", "extendedart", "showcase", "full_art", "retro", "serialized"
    ] = ""
    type: str = ""
    subtype: str = ""
    rarity: str = ""
    format: str = ""
    legality: Literal["legal", "not_legal", "banned", "restricted"] = "legal"
    folder: str = ""
    language: str = ""
    finish: str = ""
    condition: str = ""
    copies_min: int | None = Field(None, ge=0)
    copies_max: int | None = Field(None, ge=0)
    price_min: float | None = Field(None, ge=0)
    price_max: float | None = Field(None, ge=0)
    value_min: float | None = Field(None, ge=0)
    value_max: float | None = Field(None, ge=0)
    unknown: Literal["include", "exclude", "only"] = "include"
    sort: Literal[
        "name",
        "name_desc",
        "mana",
        "mana_desc",
        "rarity",
        "copies",
        "copies_asc",
        "price",
        "price_asc",
        "value",
    ] = "name"
    page: int = Field(1, ge=1)
    page_size: int = Field(36, ge=1, le=100)

    @model_validator(mode="after")
    def ranges(self):
        for key in ("mana", "copies", "price", "value", "power", "toughness"):
            low, high = getattr(self, key + "_min"), getattr(self, key + "_max")
            if low is not None and high is not None and low > high:
                raise ValueError(f"{key}: mínimo mayor que máximo")
        return self


class Confirm(BaseModel):
    id: str
    allow_empty_scope: bool = False
    manual_reconciliation: dict[int, int] = Field(default_factory=dict)


class CollectionCardResponse(BaseModel):
    id: str
    name: str
    cmc: float
    copies: int
    printings: int
    value: float | None
    unpriced: int
    price: float | None
    matched: int
    image: str | None
    favorite: bool = False


class FavoriteChange(BaseModel):
    favorite: bool


class PreferredPrintingChange(BaseModel):
    printing_id: str | None = None


class CollectionResult(BaseModel):
    items: list[CollectionCardResponse]
    total: int
    page: int
    page_size: int


class Health(BaseModel):
    status: str
    version: str
    data_directory: str
    last_import: str | None


class ImportIssue(BaseModel):
    line: int
    error: str
    name: str | None = None


class ImportSummary(BaseModel):
    manual_overlaps: list[dict] = Field(default_factory=list)
    preserved_manual_copies: int = 0
    preserved_manual_records: int = 0
    recognized_rows: int
    recognized_copies: int
    new_copies: int
    removed_copies: int
    modified_quantities: int
    errors: list[ImportIssue]
    unresolved: list[ImportIssue]
    excluded: list[dict]
    columns: list[str]
    mapping: dict[str, str | None]
    folders: list[str]
    resolution: dict = Field(default_factory=dict)


class ImportPreview(ImportSummary):
    id: str
    can_confirm: bool


class ImportConfirmation(BaseModel):
    id: str
    status: str


class Stats(BaseModel):
    copies: int
    cards: int
    printings: int
    value: float | None
    unpriced: int
    top: list[CollectionCardResponse]
    last_import: str | None


class SyncStatus(BaseModel):
    printings_cached: int
    last_update: str | None
    busy: bool
    running: bool = False
    total: int = 0
    processed: int = 0
    updated: int = 0
    started_at: str | None = None
    finished_at: str | None = None
    last_successful_refresh: str | None = None
    last_refresh_error: str | None = None
    automatic_refresh: bool = True


class RefreshResult(BaseModel):
    updated: int
    errors: list[dict[str, str]]
