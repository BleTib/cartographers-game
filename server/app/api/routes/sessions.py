"""Session management API routes."""
import re

from fastapi import APIRouter, HTTPException, Query

from ...core import create_player_token
from ...models import (
    ParticipantResponse,
    SessionDetailResponse,
    SessionJoin,
)
from ...services import game_manager

router = APIRouter(prefix="/sessions", tags=["sessions"])

USERNAME_PATTERN = re.compile(r"^[A-Za-z0-9]+$")


def build_participant_response(participant) -> ParticipantResponse:
    return ParticipantResponse(
        id=participant.player_id,
        username=participant.username,
        is_host=participant.is_host,
        is_connected=participant.is_connected,
        coins=participant.coins,
        final_score=participant.final_score,
    )


@router.get("/{session_code}")
async def get_session(
    session_code: str,
    key: str = Query(None, description="Invite key for secure sessions"),
):
    """Get session details by code. Requires invite key."""
    room = await game_manager.get_room(session_code)
    if not room:
        raise HTTPException(status_code=404, detail="Session not found")

    if room.invite_key:
        if not key or key != room.invite_key:
            raise HTTPException(status_code=403, detail="Invalid or missing invite key")

    participants = [
        build_participant_response(participant)
        for participant in room.participants.values()
    ]
    participants.sort(key=lambda participant: participant.username.lower())

    return SessionDetailResponse(
        id=room.id,
        session_code=room.session_code,
        name=room.name,
        created_at=room.created_at,
        started_at=room.started_at,
        ended_at=room.ended_at,
        status=room.status,
        max_players=room.max_players,
        current_season=room.current_season_index,
        player_count=len(room.participants),
        participants=participants,
        scoring_cards={k: v.name for k, v in room.scoring_cards.items()} if room.scoring_cards else None,
        replay_available_players=room.replay_available_players or None,
        replay_claims=room.replay_claims or None,
        final_scores=room.final_scores,
        replay=room.replay_data,
    )


@router.post("/{session_code}/join")
async def join_session(
    session_code: str,
    join_data: SessionJoin,
    key: str = Query(None, description="Invite key for secure sessions"),
):
    """Pre-join a session and reserve a player id before websocket connection."""
    if not USERNAME_PATTERN.match(join_data.username):
        raise HTTPException(status_code=400, detail="Username must contain only letters and digits")

    room = await game_manager.get_room(session_code)
    if not room:
        raise HTTPException(status_code=404, detail="Session not found")

    is_in_progress = room.status == "in_progress"

    if room.status not in ("waiting", "in_progress"):
        raise HTTPException(status_code=400, detail="Game already in progress")

    # For in-progress games, only allow reconnection by an existing participant
    if is_in_progress:
        existing = game_manager.find_participant_by_username(room, join_data.username)
        if existing is None:
            raise HTTPException(status_code=400, detail="Game already in progress")

    if not is_in_progress and room.player_count >= room.max_players:
        raise HTTPException(status_code=400, detail="Session is full")

    if room.invite_key:
        if not key:
            raise HTTPException(status_code=403, detail="Invite key required to join this session")
        if key != room.invite_key:
            raise HTTPException(status_code=403, detail="Invalid invite key")

    if room.replay_available_players:
        replay_as = (join_data.replay_as or "").strip()
        if not replay_as:
            raise HTTPException(status_code=400, detail="Please choose a replay player")
        if replay_as not in room.replay_available_players:
            raise HTTPException(status_code=400, detail="Invalid replay player selection")

    participant = game_manager.reserve_participant(room, join_data.username)
    if not any(p.is_host for p in room.participants.values()):
        participant.is_host = True
    username = participant.username

    if room.replay_available_players:
        replay_as = (join_data.replay_as or "").strip()
        claimed_by = next((pid for pid, name in room.replay_claims.items() if name == replay_as), None)
        if claimed_by is not None and claimed_by != participant.player_id:
            raise HTTPException(status_code=409, detail=f"Replay player '{replay_as}' is already taken")
        room.replay_claims[participant.player_id] = replay_as
        username = replay_as
        participant.username = replay_as

    room.allowed_player_ids.add(participant.player_id)
    participant.is_connected = False
    participant.coins = participant.coins or 0

    token = create_player_token(participant.player_id, username, session_code)

    return {
        "player_id": participant.player_id,
        "username": username,
        "session_code": session_code,
        "token": token,
        "websocket_url": f"/ws/game/{session_code}?token={token}",
    }


