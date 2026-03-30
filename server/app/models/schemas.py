"""Pydantic schemas for API request/response validation."""
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field


# ==============================================================================
# Player Schemas
# ==============================================================================

class PlayerCreate(BaseModel):
    """Schema for creating a new player."""
    username: str = Field(..., min_length=2, max_length=50)


class PlayerResponse(BaseModel):
    """Schema for player response."""
    id: int
    username: str
    created_at: datetime
    last_seen: datetime
    games_played: int
    total_score: int
    wins: int
    
    class Config:
        from_attributes = True


class PlayerStats(BaseModel):
    """Schema for player statistics."""
    username: str
    games_played: int
    total_score: int
    wins: int
    average_score: float
    win_rate: float


# ==============================================================================
# Session Schemas
# ==============================================================================

class SessionCreate(BaseModel):
    """Schema for creating a new game session."""
    name: Optional[str] = Field(None, max_length=100)
    max_players: int = Field(100, ge=1, le=100)


class ReplaySessionCreate(BaseModel):
    """Schema for creating a replay/testing session from a saved game state log."""
    game_state_id: str = Field(..., min_length=3, max_length=120)
    round_turn: Optional[int] = Field(None, ge=1)
    name: Optional[str] = Field(None, max_length=100)
    max_players: int = Field(1, ge=1, le=100)


class SessionJoin(BaseModel):
    """Schema for joining a game session."""
    username: str = Field(..., min_length=2, max_length=50)
    replay_as: Optional[str] = Field(None, min_length=2, max_length=50)


class ParticipantResponse(BaseModel):
    """Schema for participant information."""
    id: int
    username: str
    is_host: bool
    is_connected: bool
    coins: int
    final_score: Optional[int]
    
    class Config:
        from_attributes = True


class SessionResponse(BaseModel):
    """Schema for session response."""
    id: int
    session_code: str
    name: Optional[str]
    created_at: datetime
    started_at: Optional[datetime]
    ended_at: Optional[datetime]
    status: str
    max_players: int
    current_season: int
    player_count: int
    invite_url: Optional[str] = None  # Full invite URL (only for admin)
    
    class Config:
        from_attributes = True


class SessionDetailResponse(SessionResponse):
    """Schema for detailed session response including participants."""
    participants: list[ParticipantResponse]
    scoring_cards: Optional[dict]
    replay_available_players: Optional[list[str]] = None
    replay_claims: Optional[dict[int, str]] = None
    final_scores: Optional[list[dict]] = None
    replay: Optional[dict] = None


# ==============================================================================
# Game Schemas
# ==============================================================================

class TilePlacement(BaseModel):
    """Schema for placing a tile on the board."""
    positions: list[tuple[int, int]]  # List of (row, col) positions
    tile_type: str  # "water", "farm", "village", "forest", "monster"


class BoardState(BaseModel):
    """Schema for board state."""
    grid: list[list[int]]  # 11x11 grid of tile values
    coins: int


class ExploreCardResponse(BaseModel):
    """Schema for explore card information sent to clients."""
    name: str
    image_path: str
    timecost: int
    types: list[str]
    shapes: list[list[tuple[int, int]]]
    coins: list[int]
    is_ambush: bool = False


class SeasonInfo(BaseModel):
    """Schema for season information."""
    name: str
    time: int
    time_spent: int
    edicts: list[str]
    scoring_cards: dict[str, str]


class GameStateResponse(BaseModel):
    """Schema for full game state sent to clients."""
    session_code: str
    status: str
    season: SeasonInfo
    current_card: Optional[ExploreCardResponse]
    board: BoardState
    participants: list[ParticipantResponse]


# ==============================================================================
# Admin Schemas
# ==============================================================================

class AdminLogin(BaseModel):
    """Schema for admin login."""
    username: str
    password: str


class AdminToken(BaseModel):
    """Schema for admin token response."""
    access_token: str
    token_type: str = "bearer"


class AdminStats(BaseModel):
    """Schema for admin statistics dashboard."""
    total_players: int
    total_sessions: int
    active_sessions: int
    completed_sessions: int
    total_games_played: int
    average_score: float


class GameHistoryItem(BaseModel):
    """Schema for game history item."""
    session_id: int
    session_code: str
    name: Optional[str]
    started_at: Optional[datetime]
    ended_at: Optional[datetime]
    player_count: int
    winner_username: Optional[str]
    winner_score: Optional[int]
    
    class Config:
        from_attributes = True
