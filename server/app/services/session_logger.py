"""Session log writer and replay helpers for per-turn game state snapshots."""

import asyncio
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import TYPE_CHECKING

from ..core import get_settings
from .game_logic import create_initial_board

if TYPE_CHECKING:
    from .game_manager import GameRoom


def resolve_session_log_path(log_file_path: str | Path) -> Path:
    """Normalize a stored session log path."""
    return log_file_path if isinstance(log_file_path, Path) else Path(log_file_path)


def load_session_log_events(log_file_path: str | Path) -> list[dict]:
    """Load all valid JSON events from a session log."""
    path = resolve_session_log_path(log_file_path)
    if not path.exists():
        return []

    events: list[dict] = []
    with path.open("r", encoding="utf-8") as log_file:
        for line in log_file:
            payload = line.strip()
            if not payload:
                continue
            try:
                events.append(json.loads(payload))
            except json.JSONDecodeError:
                continue
    return events


def load_turn_entries(log_file_path: str | Path) -> list[dict]:
    """Return every turn_end entry from a session log."""
    return [event for event in load_session_log_events(log_file_path) if event.get("event") == "turn_end"]


def build_replay_data(log_file_path: str | Path) -> dict | None:
    """Build replay steps and season-end board snapshots from a session log."""
    events = load_session_log_events(log_file_path)
    if not events:
        return None

    game_started_event = next((event for event in events if event.get("event") == "game_started"), None)
    session_ended_event = next((event for event in reversed(events) if event.get("event") == "session_ended"), None)
    turn_entries = [event for event in events if event.get("event") == "turn_end"]
    scoring_cards = next((event.get("scoring_cards") for event in events if event.get("scoring_cards")), None)

    if not game_started_event and not turn_entries:
        return None

    steps: list[dict] = []
    season_end_boards: dict[str, dict[int, list[list[int]]]] = {}

    if game_started_event:
        initial_players = []
        for player in game_started_event.get("players") or []:
            initial_players.append({
                "player_id": int(player.get("player_id") or 0),
                "username": str(player.get("username") or ""),
                "board": player.get("board") or create_initial_board(),
                "coins": int(player.get("coins") or 0),
                "season_scores": dict(player.get("season_scores") or {}),
                "total_points": int(player.get("total_points") or 0),
            })

        steps.append({
            "step": 0,
            "turn": 0,
            "label": "Game start",
            "season": game_started_event.get("season"),
            "season_time_spent": int(game_started_event.get("season_time_spent") or 0),
            "season_time_total": int(game_started_event.get("season_time_total") or 0),
            "season_time_after": int(game_started_event.get("season_time_spent") or 0),
            "is_season_end": False,
            "card": None,
            "players": initial_players,
        })

    for index, entry in enumerate(turn_entries, start=len(steps)):
        card = entry.get("card") or None
        season_time_spent = int(entry.get("season_time_spent") or 0)
        season_time_total = int(entry.get("season_time_total") or 0)
        time_cost = int((card or {}).get("timecost") or 0)
        season_time_after = season_time_spent + time_cost
        is_season_end = season_time_total > 0 and season_time_after >= season_time_total

        players = []
        for player in entry.get("players") or []:
            player_id = int(player.get("player_id") or 0)
            board = player.get("board") or create_initial_board()
            players.append({
                "player_id": player_id,
                "username": str(player.get("username") or ""),
                "board": board,
                "coins": int(player.get("coins") or 0),
                "season_scores": dict(player.get("season_scores") or {}),
                "total_points": int(player.get("total_points") or 0),
            })
            if is_season_end and entry.get("season"):
                season_end_boards.setdefault(str(entry.get("season")), {})[player_id] = board

        steps.append({
            "step": index,
            "turn": int(entry.get("turn") or 0),
            "label": f"Turn {int(entry.get('turn') or 0)}",
            "season": entry.get("season"),
            "season_time_spent": season_time_spent,
            "season_time_total": season_time_total,
            "season_time_after": season_time_after,
            "is_season_end": is_season_end,
            "card": card,
            "players": players,
        })

    final_scores = session_ended_event.get("final_scores") if session_ended_event else None
    if final_scores:
        latest_players_by_id = {
            int(player.get("player_id") or 0): player
            for player in ((steps[-1].get("players") or []) if steps else [])
        }
        enriched_scores = []
        for score in final_scores:
            player_id = int(score.get("player_id") or 0)
            latest_player = latest_players_by_id.get(player_id) or {}
            enriched_score = dict(score)
            if latest_player.get("board") is not None:
                enriched_score["board"] = latest_player.get("board")
            enriched_scores.append(enriched_score)
        final_scores = enriched_scores
        if not scoring_cards:
            derived_scoring_cards = {}
            for score in final_scores:
                for season_scores in (score.get("season_edict_scores") or {}).values():
                    for edict, entry in (season_scores or {}).items():
                        card_name = (entry or {}).get("card_name")
                        if edict and card_name and edict not in derived_scoring_cards:
                            derived_scoring_cards[edict] = {
                                "name": card_name,
                                "image_path": "",
                            }
            scoring_cards = derived_scoring_cards or scoring_cards
    if not final_scores and steps:
        final_players = steps[-1].get("players") or []
        fallback_scores = []
        for player in final_players:
            fallback_scores.append({
                "player_id": player.get("player_id"),
                "username": player.get("username"),
                "season_scores": dict(player.get("season_scores") or {}),
                "coins": int(player.get("coins") or 0),
                "total_score": int(player.get("total_points") or 0),
                "board": player.get("board") or create_initial_board(),
            })
        fallback_scores.sort(key=lambda score: score["total_score"], reverse=True)
        for rank, score in enumerate(fallback_scores, start=1):
            score["rank"] = rank
        final_scores = fallback_scores

    return {
        "steps": steps,
        "season_end_boards": season_end_boards,
        "scoring_cards": scoring_cards,
        "final_scores": final_scores,
    }


class SessionLogger:
    """Writes append-only JSONL logs for each game session."""

    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self._settings = get_settings()

    def _base_log_dir(self) -> Path:
        configured_path = Path(self._settings.session_log_dir)
        if configured_path.is_absolute():
            return configured_path

        project_root = Path(__file__).resolve().parents[3]
        return (project_root / configured_path).resolve()

    def _session_log_path(self, room: "GameRoom") -> Path:
        date_dir = room.created_at.strftime("%Y-%m-%d")
        file_ts = room.created_at.strftime("%Y%m%dT%H%M%SZ")
        filename = f"{file_ts}_{room.session_code}.jsonl"
        return self._base_log_dir() / date_dir / filename

    @staticmethod
    def _utc_now_iso() -> str:
        return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    @staticmethod
    def _snapshot_players(room: "GameRoom") -> list[dict]:
        players = []
        for player in sorted(room.players.values(), key=lambda p: p.player_id):
            players.append({
                "player_id": player.player_id,
                "username": player.username,
                "coins": player.board_state.coins,
                "season_scores": dict(player.board_state.season_scores),
                "total_points": sum(player.board_state.season_scores.values()) + player.board_state.coins,
                "board": player.board_state.board,
            })
        return players

    @staticmethod
    async def _append_json_line(path: Path, payload: dict) -> None:
        def _write() -> None:
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("a", encoding="utf-8") as file:
                file.write(json.dumps(payload, separators=(",", ":")))
                file.write("\n")

        await asyncio.to_thread(_write)

    async def start_session(self, room: "GameRoom") -> None:
        async with self._lock:
            if room.log_file_path:
                return

            path = self._session_log_path(room)
            room.log_file_path = str(path)

            payload = {
                "event": "session_started",
                "ts": self._utc_now_iso(),
                "session_id": room.session_code,
                "name": room.name,
                "max_players": room.max_players,
                "created_at": room.created_at.isoformat() + "Z",
            }
            await self._append_json_line(path, payload)

    async def log_game_started(self, room: "GameRoom") -> None:
        """Log the initial board state when gameplay begins."""
        if not room.log_file_path:
            await self.start_session(room)

        async with self._lock:
            log_file_path = room.log_file_path
            if not log_file_path:
                return
            path = Path(log_file_path)
            payload = {
                "event": "game_started",
                "ts": self._utc_now_iso(),
                "session_id": room.session_code,
                "season": room.current_season.name,
                "season_time_spent": room.season_time_spent,
                "season_time_total": room.current_season.time,
                "require_ruins_placement": room.require_ruins_placement,
                "scoring_cards": {
                    edict: {
                        "name": card.name,
                        "image_path": card.image_path,
                    }
                    for edict, card in (room.scoring_cards or {}).items()
                } or None,
                "players": self._snapshot_players(room),
            }
            await self._append_json_line(path, payload)

    async def log_turn_end(self, room: "GameRoom") -> None:
        if not room.log_file_path:
            await self.start_session(room)

        async with self._lock:
            room.turn_number += 1
            log_file_path = room.log_file_path
            if not log_file_path:
                return
            path = Path(log_file_path)
            payload = {
                "event": "turn_end",
                "ts": self._utc_now_iso(),
                "session_id": room.session_code,
                "turn": room.turn_number,
                "season": room.current_season.name,
                "season_time_spent": room.season_time_spent,
                "season_time_total": room.current_season.time,
                "require_ruins_placement": room.require_ruins_placement,
                "card": {
                    "name": room.current_card.name,
                    "image_path": room.current_card.image_path,
                    "timecost": room.current_card.timecost,
                    "types": room.current_card.types,
                    "coins": room.current_card.coins,
                    "shapes": room.current_card.shapes,
                    "is_ambush": getattr(room.current_card, "is_ambush", False),
                }
                if room.current_card
                else None,
                "scoring_cards": {
                    edict: {
                        "name": card.name,
                        "image_path": card.image_path,
                    }
                    for edict, card in (room.scoring_cards or {}).items()
                } or None,
                "players": self._snapshot_players(room),
            }
            await self._append_json_line(path, payload)

    async def end_session(self, room: "GameRoom", reason: str = "game_completed") -> None:
        if not room.log_file_path:
            await self.start_session(room)

        async with self._lock:
            log_file_path = room.log_file_path
            if not log_file_path:
                return
            path = Path(log_file_path)
            payload = {
                "event": "session_ended",
                "ts": self._utc_now_iso(),
                "session_id": room.session_code,
                "reason": reason,
                "total_turns": room.turn_number,
                "players": self._snapshot_players(room),
                "final_scores": room.final_scores,
            }
            await self._append_json_line(path, payload)


session_logger = SessionLogger()
