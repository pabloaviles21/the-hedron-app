from typing import Literal

from pydantic import BaseModel, Field

Zone = Literal["commander", "main", "side", "maybe"]


class EntryInput(BaseModel):
    card_id: str
    zone: Zone = "main"
    quantity: int = Field(1, ge=1, le=1000)
    printing_id: str | None = None
    category: str = Field("", max_length=80)
    replacement_card_id: str | None = Field(None, max_length=150)


class DeckCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    format: str = "commander"
    description: str = Field("", max_length=5000)


class DeckSave(DeckCreate):
    revision: int = Field(ge=1)
    status: Literal["draft", "building", "assembled"] = "draft"
    cover_id: str | None = None
    entries: list[EntryInput] = Field(default_factory=list, max_length=1500)
    settings: dict = Field(default_factory=dict)


class DeckAction(BaseModel):
    action: Literal["duplicate", "archive", "unarchive"]


class AllocationInput(BaseModel):
    entry_id: str
    item_id: int
    quantity: int = Field(ge=1, le=1000)


class AllocationSave(BaseModel):
    revision: int = Field(ge=1)
    allocations: list[AllocationInput] = Field(default_factory=list, max_length=3000)
    assemble: bool = False


class ListPreview(BaseModel):
    text: str = Field(min_length=1, max_length=200000)
    resolutions: dict[str, str] = Field(default_factory=dict)


class ListConfirm(DeckCreate):
    token: str


class SnapshotInput(BaseModel):
    name: str = Field("Versión manual", min_length=1, max_length=120)
    revision: int = Field(ge=1)
