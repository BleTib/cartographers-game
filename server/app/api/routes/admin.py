"""Admin API routes for statistics, session management, and game history."""
import asyncio
import secrets
import time
from collections import defaultdict
from copy import deepcopy
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import HTTPBasic, HTTPBasicCredentials

from ...core import get_settings
from ...models import AdminStats, ReplaySessionCreate, SessionCreate, SessionResponse
from ...services import game_manager
from ...services.session_logger import build_replay_data, load_turn_entries
from ...services.game_logic import EXPLORE_CARDS, create_explore_deck, select_scoring_cards

SOLO_AMBUSH_REVEAL_SECONDS = 2
MAX_FAILED_ATTEMPTS = 5
LOCKOUT_SECONDS = 60

router = APIRouter(prefix="/admin", tags=["admin"])
security = HTTPBasic()

# Track failed login attempts per IP: {ip: [timestamp, ...]}
_failed_attempts: dict[str, list[float]] = defaultdict(list)


def build_invite_url(session_code: str, invite_key: str) -> str:
    settings = get_settings()
    base_url = settings.frontend_base_url.rstrip("/")
    return f"{base_url}/join/{session_code}?key={invite_key}"


def build_session_response(room) -> SessionResponse:
    return SessionResponse(
        id=room.id,
        session_code=room.session_code,
        name=room.name,
        created_at=room.created_at,
        started_at=room.started_at,
        ended_at=room.ended_at,
        status=room.status,
        max_players=room.max_players,
        current_season=room.current_season_index,
        player_count=room.player_count,
        invite_url=build_invite_url(room.session_code, room.invite_key),
    )


def _resolve_game_state_log_path(game_state_id: str) -> Path:
    settings = get_settings()
    configured_path = Path(settings.session_log_dir)
    if configured_path.is_absolute():
        base_dir = configured_path
    else:
        project_root = Path(__file__).resolve().parents[4]
        base_dir = (project_root / configured_path).resolve()

    direct_candidate = (base_dir / f"{game_state_id}.jsonl").resolve()
    try:
        direct_candidate.relative_to(base_dir)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid game state id") from exc

    if direct_candidate.exists():
        return direct_candidate

    matches = sorted(base_dir.rglob(f"{game_state_id}.jsonl"))
    if not matches:
        raise HTTPException(status_code=404, detail=f"Game state log not found: {game_state_id}")

    return matches[0]


def _card_by_name(card_name: str):
    for card in EXPLORE_CARDS:
        if card.name == card_name:
            return deepcopy(card)
    return None


def _load_turn_entries(path: Path) -> list[dict]:
    turn_entries = load_turn_entries(path)
    return turn_entries


def _build_preloaded_state_from_log_turn(game_state_id: str, round_turn: int | None) -> dict:
    path = _resolve_game_state_log_path(game_state_id)
    turn_entries = _load_turn_entries(path)

    if not turn_entries:
        raise HTTPException(status_code=400, detail="No turn_end entries found in game state log")

    selected_turn = turn_entries[-1]
    if round_turn is not None:
        selected_turn = next((entry for entry in turn_entries if int(entry.get("turn", 0)) == round_turn), None)
        if not selected_turn:
            raise HTTPException(status_code=400, detail=f"Turn {round_turn} not available in game state log")

    selected_index = turn_entries.index(selected_turn)
    previous_turn = turn_entries[selected_index - 1] if selected_index > 0 else None

    selected_players = selected_turn.get("players") or []
    if not selected_players:
        raise HTTPException(status_code=400, detail="No player board snapshots found in last turn")

    baseline_players = (previous_turn.get("players") if previous_turn else None) or selected_players

    season_name = (selected_turn.get("season") or "Winter").strip().lower()
    season_index_by_name = {"spring": 0, "summer": 1, "fall": 2, "winter": 3}
    season_index = season_index_by_name.get(season_name, 3)

    selected_card_data = selected_turn.get("card") or {}
    selected_card_name = selected_card_data.get("name")
    selected_card = _card_by_name(selected_card_name) if selected_card_name else None
    if not selected_card:
        selected_card = create_explore_deck()[-1]

    if previous_turn and (previous_turn.get("season") == selected_turn.get("season")):
        season_time_spent = int(previous_turn.get("season_time_spent") or 0)
    else:
        season_time_spent = 0

    player_states = []
    player_states_by_name = {}
    for player in baseline_players:
        player_name = str(player.get("username") or "").strip()
        snapshot = {
            "username": player_name,
            "board": player.get("board"),
            "coins": int(player.get("coins") or 0),
            "season_scores": dict(player.get("season_scores") or {}),
            "unclaimed_mountains": [],
        }
        player_states.append(snapshot)
        if player_name:
            player_states_by_name[player_name] = snapshot

    return {
        "current_season_index": season_index,
        "season_time_spent": season_time_spent,
        "require_ruins_placement": False,
        "current_card": selected_card,
        "scoring_cards": select_scoring_cards(),
        "player_states": player_states,
        "player_states_by_name": player_states_by_name,
        "replay_turn": int(selected_turn.get("turn") or 0),
        "replay_source": game_state_id,
        "replay": build_replay_data(path),
    }


def _discover_game_state_sources() -> list[dict]:
    settings = get_settings()
    configured_path = Path(settings.session_log_dir)
    if configured_path.is_absolute():
        base_dir = configured_path
    else:
        project_root = Path(__file__).resolve().parents[4]
        base_dir = (project_root / configured_path).resolve()

    if not base_dir.exists():
        return []

    sources = []
    for file_path in sorted(base_dir.rglob("*.jsonl"), reverse=True):
        game_state_id = file_path.stem
        try:
            turn_entries = _load_turn_entries(file_path)
        except HTTPException:
            continue
        if not turn_entries:
            continue

        rounds = []
        for entry in turn_entries:
            rounds.append({
                "turn": int(entry.get("turn") or 0),
                "season": entry.get("season"),
                "season_time_spent": int(entry.get("season_time_spent") or 0),
                "season_time_total": int(entry.get("season_time_total") or 0),
                "card_name": (entry.get("card") or {}).get("name"),
            })

        latest_players = [str(p.get("username")) for p in (turn_entries[-1].get("players") or []) if p.get("username")]

        sources.append({
            "game_state_id": game_state_id,
            "relative_path": str(file_path.relative_to(base_dir)),
            "available_rounds": rounds,
            "players": latest_players,
        })

    return sources


def verify_admin(request: Request, credentials: HTTPBasicCredentials = Depends(security)):
    """Verify admin credentials with rate limiting."""
    ip = request.client.host if request.client else "unknown"
    now = time.monotonic()

    # Prune old attempts outside the lockout window
    _failed_attempts[ip] = [t for t in _failed_attempts[ip] if now - t < LOCKOUT_SECONDS]

    if len(_failed_attempts[ip]) >= MAX_FAILED_ATTEMPTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed attempts. Try again later.",
        )

    settings = get_settings()

    correct_username = secrets.compare_digest(
        credentials.username.encode("utf8"),
        settings.admin_username.encode("utf8"),
    )
    correct_password = secrets.compare_digest(
        credentials.password.encode("utf8"),
        settings.admin_password.encode("utf8"),
    )

    if not (correct_username and correct_password):
        _failed_attempts[ip].append(now)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials",
            headers={"WWW-Authenticate": "Basic"},
        )

    # Clear failures on successful login
    _failed_attempts.pop(ip, None)
    return credentials.username


@router.get("/stats", response_model=AdminStats)
async def get_admin_stats(admin: str = Depends(verify_admin)):
    """Get overall statistics for the admin dashboard."""
    sessions = list(game_manager.rooms.values())

    return AdminStats(
        total_players=0,
        total_sessions=len(sessions),
        active_sessions=len([room for room in sessions if room.status in ("waiting", "in_progress")]),
        completed_sessions=0,
        total_games_played=0,
        average_score=0.0,
    )


@router.get("/sessions/active")
async def get_active_sessions(admin: str = Depends(verify_admin)):
    """Get all currently active sessions with live data."""
    rooms = game_manager.get_all_rooms()
    for room_data in rooms:
        code = room_data["session_code"]
        room_obj = game_manager.rooms.get(code)
        if room_obj and room_obj.invite_key:
            room_data["invite_url"] = build_invite_url(code, room_obj.invite_key)
    return rooms


@router.get("/testing/game-states")
async def list_testing_game_states(admin: str = Depends(verify_admin)):
    """List available replay sources and selectable rounds from session logs."""
    return _discover_game_state_sources()


@router.get("/testing/game-states/{game_state_id}")
async def get_testing_game_state_replay(game_state_id: str, admin: str = Depends(verify_admin)):
    """Return replay data directly from a saved game-state log."""
    path = _resolve_game_state_log_path(game_state_id)
    replay = build_replay_data(path)
    if not replay:
        raise HTTPException(status_code=404, detail="Replay data not available")
    replay["game_state_id"] = game_state_id
    replay["relative_path"] = str(path.name)
    return replay


@router.get("/sessions/history", response_model=list[dict])
async def get_game_history(limit: int = 50, offset: int = 0, admin: str = Depends(verify_admin)):
    """Game history is intentionally not persisted."""
    return []


@router.get("/players", response_model=list[dict])
async def get_player_stats(
    limit: int = 50,
    order_by: str = "games_played",
    admin: str = Depends(verify_admin),
):
    """Player statistics are intentionally not persisted."""
    return []


@router.get("/players/{username}")
async def get_player_detail(username: str, admin: str = Depends(verify_admin)):
    """Player detail is unavailable because player history is not persisted."""
    raise HTTPException(status_code=404, detail="Player history is not stored")


@router.post("/sessions", response_model=SessionResponse)
async def admin_create_session(
    session_data: SessionCreate,
    admin: str = Depends(verify_admin),
):
    """Create a new game session as admin and return it with a secure invite URL."""
    room = await game_manager.create_room(
        name=session_data.name,
        max_players=session_data.max_players,
    )
    return build_session_response(room)


@router.post("/sessions/replay", response_model=SessionResponse)
async def admin_create_replay_session(
    session_data: ReplaySessionCreate,
    admin: str = Depends(verify_admin),
):
    """Create a waiting test session preloaded from a saved game-state log."""
    preloaded_state = _build_preloaded_state_from_log_turn(session_data.game_state_id, session_data.round_turn)

    room = await game_manager.create_room(
        name=session_data.name or f"Replay {session_data.game_state_id}",
        max_players=session_data.max_players,
    )
    room.preloaded_state = preloaded_state
    room.replay_available_players = sorted(list((preloaded_state.get("player_states_by_name") or {}).keys()))
    room.replay_claims = {}
    room.replay_data = preloaded_state.get("replay")

    return build_session_response(room)


@router.post("/sessions/{session_code}/start")
async def admin_start_session(
    session_code: str,
    admin: str = Depends(verify_admin),
):
    """Start a waiting session from the admin dashboard."""
    room = await game_manager.get_room(session_code)

    if not room:
        raise HTTPException(status_code=404, detail="Session not found")

    if room.status != "waiting":
        raise HTTPException(status_code=400, detail="Session already started")

    if room.player_count < 1:
        raise HTTPException(status_code=400, detail="At least one connected player is required")

    host = room.get_host()
    if not host:
        first_player = next(iter(room.players.values()), None)
        if not first_player:
            raise HTTPException(status_code=400, detail="No connected players in session")
        first_player.is_host = True
        host = first_player

    success = await game_manager.start_game(session_code, host.player_id)
    if not success:
        raise HTTPException(status_code=400, detail="Failed to start session")

    room = await game_manager.get_room(session_code)
    if not room:
        raise HTTPException(status_code=404, detail="Session no longer exists")

    if not room.current_card:
        card = await game_manager.draw_next_card(room)
    else:
        card = room.current_card

    if not card:
        raise HTTPException(status_code=500, detail="Failed to initialize first card")

    await game_manager.broadcast_to_room(session_code, {
        "type": "game_started",
        "room_state": game_manager.get_room_state(room),
        "first_card": game_manager._serialize_card(card),
        "require_ruins": room.require_ruins_placement,
    })
    await game_manager.broadcast_room_state(room)

    while room.player_count == 1 and room.current_card and room.current_card.is_ambush:
        await asyncio.sleep(SOLO_AMBUSH_REVEAL_SECONDS)
        advance_result = await game_manager.resolve_solo_ambush(room)
        solo_player = next(iter(room.players.values()), None)
        if solo_player:
            await game_manager.send_to_player(session_code, solo_player.player_id, {
                "type": "placement_confirmed",
                "board": solo_player.board_state.board,
                "coins": solo_player.board_state.coins,
                "total_points": sum(solo_player.board_state.season_scores.values()),
                "auto_placed": True,
                "solo_ambush_auto_placed": True,
            })
        await game_manager.broadcast_to_room(session_code, {
            "type": advance_result["action"],
            **advance_result,
        })
        await game_manager.broadcast_room_state(room)

        if advance_result.get("action") not in {"new_card", "season_end"} or not room.current_card:
            break

    return {
        "message": f"Session {session_code} started",
        "status": room.status,
        "player_count": room.player_count,
    }


@router.delete("/sessions/{session_code}")
async def admin_delete_session(
    session_code: str,
    admin: str = Depends(verify_admin),
):
    """Force delete/end a session."""
    room = await game_manager.get_room(session_code)

    if room:
        await game_manager.broadcast_to_room(session_code, {
            "type": "session_ended",
            "reason": "Session ended by administrator",
        })
        room.status = "abandoned"
        room.ended_at = room.ended_at or room.created_at
        if room.cleanup_task and not room.cleanup_task.done():
            room.cleanup_task.cancel()
        if session_code in game_manager.rooms:
            del game_manager.rooms[session_code]

    return {"message": f"Session {session_code} deleted"}
