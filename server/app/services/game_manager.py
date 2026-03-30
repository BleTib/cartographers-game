"""
WebSocket game manager - handles real-time multiplayer game sessions.

This service manages active game sessions, player connections, and game state
synchronization between all connected players.
"""
import asyncio
import json
import random
import secrets
import string
from datetime import datetime, timezone
from dataclasses import dataclass, field
from typing import Optional
from fastapi import WebSocket

from ..core import get_settings
from .session_logger import build_replay_data, session_logger
from .game_logic import (
    SEASONS, Season, ExploreCard, ScoringCard,
    create_initial_board, create_ruins_map, create_explore_deck, create_ambush_deck,
    select_scoring_cards, can_place_shape, place_shape, check_mountain_coins,
    calculate_season_score, count_monster_penalty, find_solo_ambush_placement,
    get_shape_variants, normalize_shape, PlayerBoardState, BOARD_SIZE, MOUNTAINS
)


def generate_session_code(length: int = 6) -> str:
    """Generate a random session code."""
    chars = string.ascii_uppercase + string.digits
    return ''.join(secrets.choice(chars) for _ in range(length))


def generate_invite_key(length: int = 24) -> str:
    """Generate a random invite key for secure session access."""
    return secrets.token_urlsafe(length)


def default_unclaimed_mountains() -> list[tuple[int, int]]:
    """Return a typed copy of the default mountain coordinates."""
    return [(int(mountain[0]), int(mountain[1])) for mountain in MOUNTAINS]


@dataclass
class ConnectedPlayer:
    """Represents a connected player in a game session."""
    websocket: WebSocket
    player_id: int
    username: str
    is_host: bool
    board_state: PlayerBoardState = field(default_factory=PlayerBoardState)
    ready_for_next_card: bool = False
    current_placement: Optional[dict] = None  # Pending placement


@dataclass
class ParticipantSnapshot:
    """Session participant state kept outside active websocket connections."""
    player_id: int
    username: str
    joined_at: datetime = field(default_factory=datetime.utcnow)
    is_host: bool = False
    is_connected: bool = False
    board_state: Optional[list[list[int]]] = None
    coins: int = 0
    season_scores: dict[str, int] = field(default_factory=dict)
    season_edict_scores: dict[str, dict] = field(default_factory=dict)
    season_monster_penalties: dict[str, int] = field(default_factory=dict)
    season_coin_scores: dict[str, int] = field(default_factory=dict)
    unclaimed_mountains: list[tuple[int, int]] = field(default_factory=default_unclaimed_mountains)
    ready_for_next_card: bool = False
    current_placement: Optional[dict] = None
    final_score: Optional[int] = None


@dataclass
class GameRoom:
    """Represents an active game room/session."""
    session_code: str
    invite_key: str
    name: Optional[str]
    max_players: int
    id: int = 0
    created_at: datetime = field(default_factory=datetime.utcnow)
    started_at: Optional[datetime] = None
    ended_at: Optional[datetime] = None
    
    # Connected players
    players: dict[int, ConnectedPlayer] = field(default_factory=dict)
    participants: dict[int, ParticipantSnapshot] = field(default_factory=dict)
    allowed_player_ids: set[int] = field(default_factory=set)
    
    # Game state
    status: str = "waiting"  # waiting, in_progress, completed
    scoring_cards: Optional[dict[str, ScoringCard]] = None
    explore_deck: list[ExploreCard] = field(default_factory=list)
    ambush_deck: list[ExploreCard] = field(default_factory=list)
    current_card: Optional[ExploreCard] = None
    require_ruins_placement: bool = False
    turn_deadline: Optional[datetime] = None
    turn_timer_task: Optional[asyncio.Task] = None
    cleanup_task: Optional[asyncio.Task] = None
    final_scores: Optional[list[dict]] = None
    preloaded_state: Optional[dict] = None
    replay_available_players: list[str] = field(default_factory=list)
    replay_claims: dict[int, str] = field(default_factory=dict)
    
    current_season_index: int = 0
    season_time_spent: int = 0

    log_file_path: Optional[str] = None
    turn_number: int = 0
    replay_data: Optional[dict] = None
    
    @property
    def current_season(self) -> Season:
        return SEASONS[self.current_season_index]
    
    @property
    def player_count(self) -> int:
        return len(self.players)
    
    def get_host(self) -> Optional[ConnectedPlayer]:
        for player in self.players.values():
            if player.is_host:
                return player
        return None


class GameManager:
    """Manages all active game rooms and WebSocket connections."""
    
    def __init__(self):
        self.rooms: dict[str, GameRoom] = {}
        self._lock = asyncio.Lock()
        self._settings = get_settings()
        self._next_player_id = 1
        self._next_room_id = 1

    @staticmethod
    def _json_default(value):
        """Convert non-standard numeric/date values to JSON-safe types."""
        if hasattr(value, "item"):
            try:
                return value.item()
            except Exception:
                pass

        if isinstance(value, datetime):
            return value.isoformat()

        if isinstance(value, set):
            return list(value)

        raise TypeError(f"Object of type {type(value).__name__} is not JSON serializable")

    def create_player_id(self) -> int:
        """Allocate a new ephemeral player id."""
        player_id = self._next_player_id
        self._next_player_id += 1
        return player_id

    @staticmethod
    def find_participant_by_username(room: GameRoom, username: str) -> Optional[ParticipantSnapshot]:
        """Find a room participant by username."""
        normalized_username = username.strip()
        for participant in room.participants.values():
            if participant.username == normalized_username:
                return participant
        return None

    def reserve_participant(self, room: GameRoom, username: str) -> ParticipantSnapshot:
        """Create or reuse a participant snapshot for the room."""
        normalized_username = username.strip()
        participant = self.find_participant_by_username(room, normalized_username)
        if participant is not None:
            return participant

        participant = ParticipantSnapshot(
            player_id=self.create_player_id(),
            username=normalized_username,
        )
        room.participants[participant.player_id] = participant
        return participant

    @staticmethod
    def _get_or_create_participant(room: GameRoom, player_id: int, username: str) -> ParticipantSnapshot:
        """Ensure a session has a participant snapshot for the player."""
        participant = room.participants.get(player_id)
        if participant is None:
            participant = ParticipantSnapshot(player_id=player_id, username=username)
            room.participants[player_id] = participant
        else:
            participant.username = username
        return participant

    @staticmethod
    def _player_board_state_from_snapshot(snapshot: ParticipantSnapshot) -> PlayerBoardState:
        """Rebuild a runtime board state from a stored participant snapshot."""
        return PlayerBoardState(
            board=[row[:] for row in snapshot.board_state] if snapshot.board_state else create_initial_board(),
            coins=snapshot.coins,
            unclaimed_mountains=list(snapshot.unclaimed_mountains),
            season_scores=dict(snapshot.season_scores),
            season_edict_scores=dict(snapshot.season_edict_scores),
            season_monster_penalties=dict(snapshot.season_monster_penalties),
            season_coin_scores=dict(snapshot.season_coin_scores),
        )

    def _sync_connected_player_snapshot(self, room: GameRoom, player: ConnectedPlayer) -> None:
        """Copy live player state into the session snapshot store."""
        participant = self._get_or_create_participant(room, player.player_id, player.username)
        participant.username = player.username
        participant.is_host = player.is_host
        participant.is_connected = True
        participant.board_state = [row[:] for row in player.board_state.board]
        participant.coins = player.board_state.coins
        participant.season_scores = dict(player.board_state.season_scores)
        participant.season_edict_scores = dict(player.board_state.season_edict_scores)
        participant.season_monster_penalties = dict(player.board_state.season_monster_penalties)
        participant.season_coin_scores = dict(player.board_state.season_coin_scores)
        participant.unclaimed_mountains = list(player.board_state.unclaimed_mountains)
        participant.ready_for_next_card = player.ready_for_next_card
        participant.current_placement = player.current_placement
        participant.final_score = sum(player.board_state.season_scores.values()) if player.board_state.season_scores else None

    def _mark_player_connection(
        self,
        room: GameRoom,
        player_id: int,
        username: str,
        *,
        is_connected: bool,
        is_host: Optional[bool] = None,
    ) -> None:
        """Update a participant snapshot with connection and host state."""
        participant = self._get_or_create_participant(room, player_id, username)
        participant.is_connected = is_connected
        if is_host is not None:
            participant.is_host = is_host

    async def _sync_connection_record(
        self,
        room: GameRoom,
        player_id: int,
        *,
        is_connected: bool,
        is_host: Optional[bool] = None,
    ) -> None:
        """Compatibility wrapper for older tests and call sites."""
        username = ""
        participant = room.participants.get(player_id)
        if participant is not None and participant.username:
            username = participant.username
        self._mark_player_connection(
            room,
            player_id,
            username,
            is_connected=is_connected,
            is_host=is_host,
        )

    def _mark_game_started(self, room: GameRoom) -> None:
        """Store in-memory metadata for a started game."""
        room.status = "in_progress"
        if room.started_at is None:
            room.started_at = datetime.now(timezone.utc)
        room.ended_at = None

        for connected_player in room.players.values():
            self._sync_connected_player_snapshot(room, connected_player)

    def _mark_game_completed(self, room: GameRoom) -> None:
        """Finalize in-memory session state after a completed game."""
        room.status = "completed"
        if room.started_at is None:
            room.started_at = datetime.now(timezone.utc)
        room.ended_at = datetime.now(timezone.utc)

        for connected_player in room.players.values():
            self._sync_connected_player_snapshot(room, connected_player)
    
    async def create_room(self, name: Optional[str] = None, max_players: int = 100) -> GameRoom:
        """Create a new game room."""
        async with self._lock:
            # Generate unique code
            while True:
                code = generate_session_code()
                if code not in self.rooms:
                    break
            
            invite_key = generate_invite_key()
            
            room = GameRoom(
                id=self._next_room_id,
                session_code=code,
                invite_key=invite_key,
                name=name,
                max_players=max_players,
            )
            self._next_room_id += 1
            self.rooms[code] = room
            await session_logger.start_session(room)
            return room
    
    async def get_room(self, session_code: str) -> Optional[GameRoom]:
        """Get a room by session code."""
        return self.rooms.get(session_code)
    
    async def join_room(
        self,
        session_code: str,
        websocket: WebSocket,
        player_id: int,
        username: str,
    ) -> Optional[ConnectedPlayer]:
        """Add a player to a room."""
        room = await self.get_room(session_code)
        if not room:
            return None
        
        if room.status not in ("waiting", "in_progress", "completed"):
            return None

        if player_id not in room.allowed_player_ids:
            return None
        
        if room.status == "waiting" and room.player_count >= room.max_players and player_id not in room.players:
            return None
        
        async with self._lock:
            existing_player = room.players.get(player_id)
            participant_snapshot = room.participants.get(player_id)

            if existing_player:
                is_host = existing_player.is_host
                board_state = existing_player.board_state
                ready_for_next_card = existing_player.ready_for_next_card
                current_placement = existing_player.current_placement
            elif participant_snapshot is not None:
                is_host = participant_snapshot.is_host
                board_state = self._player_board_state_from_snapshot(participant_snapshot)
                ready_for_next_card = participant_snapshot.ready_for_next_card
                current_placement = participant_snapshot.current_placement
            else:
                has_host = any(p.is_host for p in room.players.values())
                is_host = (room.player_count == 0) or (not has_host)
                board_state = PlayerBoardState()
                ready_for_next_card = False
                current_placement = None

            if room.status == "waiting" and not is_host:
                other_connected_host_exists = any(
                    connected.is_host for connected_id, connected in room.players.items() if connected_id != player_id
                )
                other_reserved_host_exists = any(
                    participant.is_host for participant_id, participant in room.participants.items() if participant_id != player_id
                )
                if not other_connected_host_exists and not other_reserved_host_exists:
                    is_host = True
            
            player = ConnectedPlayer(
                websocket=websocket,
                player_id=player_id,
                username=username,
                is_host=is_host,
                board_state=board_state,
                ready_for_next_card=ready_for_next_card,
                current_placement=current_placement,
            )
            room.players[player_id] = player
            self._mark_player_connection(
                room,
                player_id,
                username,
                is_connected=True,
                is_host=is_host,
            )
            self._sync_connected_player_snapshot(room, player)
            return player
    
    async def leave_room(self, session_code: str, player_id: int, websocket: Optional[WebSocket] = None) -> bool:
        """Remove a player from a room."""
        room = await self.get_room(session_code)
        if not room or player_id not in room.players:
            return False
        
        async with self._lock:
            current_player = room.players.get(player_id)
            if current_player is None:
                return False

            if websocket is not None and current_player.websocket is not websocket:
                return False

            was_host = current_player.is_host
            next_player: Optional[ConnectedPlayer] = None
            # Flush board state to snapshot before removing the live player so
            # it is available for restoration on reconnect.
            self._sync_connected_player_snapshot(room, current_player)
            del room.players[player_id]
            room.replay_claims.pop(player_id, None)
            
            # If host left and game hasn't started, assign new host
            if was_host and room.status == "waiting" and room.players:
                next_player = next(iter(room.players.values()))
                next_player.is_host = True

            self._mark_player_connection(
                room,
                player_id,
                current_player.username,
                is_connected=False,
                is_host=False,
            )
            if next_player is not None:
                self._mark_player_connection(
                    room,
                    next_player.player_id,
                    next_player.username,
                    is_connected=True,
                    is_host=True,
                )
            
            # Keep completed rooms in memory so reconnects can still fetch
            # final_scores (including board snapshots) after transient
            # frontend disconnects/reloads.

            return True

    @staticmethod
    def _serialize_card(card: ExploreCard) -> dict:
        """Serialize a card for websocket payloads."""
        return {
            "name": card.name,
            "image_path": card.image_path,
            "timecost": card.timecost,
            "types": card.types,
            "shapes": card.shapes,
            "coins": card.coins,
            "is_ambush": getattr(card, "is_ambush", False),
        }

    @staticmethod
    def _player_order(room: GameRoom) -> list[int]:
        """Return player ids in stable seating order."""
        return list(room.players.keys())

    def _get_ambush_target_player_id(self, room: GameRoom, actor_player_id: int) -> int:
        """Resolve which board a player places an ambush on."""
        if not room.current_card or not room.current_card.is_ambush or room.player_count <= 1:
            return actor_player_id

        order = self._player_order(room)
        actor_index = order.index(actor_player_id)
        offset = room.current_card.target_offset or 1
        target_index = (actor_index + offset) % len(order)
        if target_index == actor_index:
            target_index = (actor_index + 1) % len(order)
        return order[target_index]

    def _get_active_board_owner_id(self, room: GameRoom, player_id: int) -> int:
        """Get the board owner for the current player's placement view."""
        if room.current_card and room.current_card.is_ambush and room.player_count > 1:
            return self._get_ambush_target_player_id(room, player_id)
        return player_id

    def _build_room_state_message(self, room: GameRoom, player_id: int) -> dict:
        """Build a personalized room_state payload."""
        message = {
            "type": "room_state",
            "data": self.get_room_state(room),
        }

        player = room.players.get(player_id)
        if not player or room.status != "in_progress":
            return message

        board_owner_id = self._get_active_board_owner_id(room, player_id)
        board_owner = room.players.get(board_owner_id)
        if board_owner:
            message["board_state"] = {
                "grid": board_owner.board_state.board,
                "coins": player.board_state.coins,
            }
            message["placement_target"] = {
                "player_id": board_owner.player_id,
                "username": board_owner.username,
                "is_self": board_owner.player_id == player_id,
                "is_ambush": bool(room.current_card and room.current_card.is_ambush),
            }

        message["has_placed"] = player.ready_for_next_card
        return message

    async def broadcast_room_state(self, room: GameRoom) -> None:
        """Broadcast personalized room state to every connected player."""
        for player_id in list(room.players.keys()):
            await self.send_to_player(room.session_code, player_id, self._build_room_state_message(room, player_id))

    def _prepare_season_deck(self, room: GameRoom, carryover_ambushes: Optional[list[ExploreCard]] = None) -> None:
        """Prepare the seasonal explore deck with the next ambush card added."""
        carryover = [card for card in (carryover_ambushes or []) if card.is_ambush]
        room.explore_deck = create_explore_deck()
        room.explore_deck.extend(carryover)
        if room.ambush_deck:
            room.explore_deck.append(room.ambush_deck.pop())
        random.shuffle(room.explore_deck)

    async def resolve_solo_ambush(self, room: GameRoom) -> dict:
        """Resolve an ambush automatically using the official solo rules."""
        if room.player_count != 1 or not room.current_card or not room.current_card.is_ambush:
            return {"action": "error", "error": "Solo ambush not available"}

        player = next(iter(room.players.values()))
        placement = find_solo_ambush_placement(player.board_state.board, room.current_card)
        if placement is not None:
            shape, position = placement
            player.board_state.board = place_shape(
                player.board_state.board,
                shape,
                position,
                "monster",
            )
            coins, remaining = check_mountain_coins(
                player.board_state.board,
                player.board_state.unclaimed_mountains,
            )
            player.board_state.coins = min(14, player.board_state.coins + coins)
            player.board_state.unclaimed_mountains = remaining

        player.ready_for_next_card = True
        player.current_placement = {
            "shape": placement[0] if placement else [],
            "position": placement[1] if placement else None,
            "tile_type": "monster",
            "auto_resolved": True,
        }

        return await self.advance_game(room)
    
    async def start_game(self, session_code: str, player_id: int) -> bool:
        """Start the game (host only)."""
        room = await self.get_room(session_code)
        if not room or room.status != "waiting":
            return False
        
        player = room.players.get(player_id)
        if not player or not player.is_host:
            return False
        
        if room.player_count < 1:
            return False
        
        async with self._lock:
            room.status = "in_progress"
            room.scoring_cards = select_scoring_cards()
            room.ambush_deck = create_ambush_deck()
            room.explore_deck = []
            room.current_season_index = 0
            room.season_time_spent = 0
            room.turn_number = 0
            room.turn_deadline = None
            room.final_scores = None
            if room.turn_timer_task and not room.turn_timer_task.done():
                room.turn_timer_task.cancel()
            room.turn_timer_task = None
            
            if room.preloaded_state:
                preload = room.preloaded_state
                room.current_season_index = preload.get("current_season_index", 0)
                room.season_time_spent = preload.get("season_time_spent", 0)
                room.current_card = preload.get("current_card")
                room.require_ruins_placement = preload.get("require_ruins_placement", False)
                room.scoring_cards = preload.get("scoring_cards") or select_scoring_cards()
                self._prepare_season_deck(room)

                snapshots_by_name = preload.get("player_states_by_name") or {}
                snapshots = preload.get("player_states") or []
                sorted_players = sorted(room.players.values(), key=lambda p: p.player_id)

                for index, connected_player in enumerate(sorted_players):
                    snapshot = snapshots_by_name.get(connected_player.username)
                    if snapshot is None:
                        snapshot = snapshots[index % len(snapshots)] if snapshots else {}
                    connected_player.board_state = PlayerBoardState(
                        board=[row[:] for row in snapshot.get("board", create_initial_board())],
                        coins=int(snapshot.get("coins", 0)),
                        unclaimed_mountains=[tuple(m) for m in snapshot.get("unclaimed_mountains", MOUNTAINS)],
                        season_scores=dict(snapshot.get("season_scores", {})),
                        season_edict_scores=dict(snapshot.get("season_edict_scores", {})),
                        season_monster_penalties=dict(snapshot.get("season_monster_penalties", {})),
                        season_coin_scores=dict(snapshot.get("season_coin_scores", {})),
                    )
                    connected_player.ready_for_next_card = False
                    connected_player.current_placement = None
            else:
                # Initialize all player boards
                for p in room.players.values():
                    p.board_state = PlayerBoardState()
                    p.ready_for_next_card = False
                    p.current_placement = None

            if not room.preloaded_state:
                self._prepare_season_deck(room)

            self._mark_game_started(room)
            await session_logger.log_game_started(room)

            return True
    
    async def draw_next_card(self, room: GameRoom) -> Optional[ExploreCard]:
        """Draw the next explore card."""
        if not room.explore_deck:
            room.explore_deck = create_explore_deck()
        
        card = room.explore_deck.pop()
        
        # Handle ruins cards
        while card.ruins_trigger:
            room.require_ruins_placement = True
            if not room.explore_deck:
                room.explore_deck = create_explore_deck()
            card = room.explore_deck.pop()

        room.current_card = card
        return card
    
    async def process_placement(
        self,
        session_code: str,
        player_id: int,
        shape: list[tuple[int, int]],
        position: tuple[int, int],
        tile_type: str,
        shape_index: int = 0
    ) -> dict:
        """Process a player's tile placement."""
        room = await self.get_room(session_code)
        if not room or room.status != "in_progress":
            return {"success": False, "error": "Game not in progress"}
        
        player = room.players.get(player_id)
        if not player:
            return {"success": False, "error": "Player not found"}

        if player.ready_for_next_card:
            return {"success": False, "error": "You already placed a shape this turn"}

        if not room.current_card:
            return {"success": False, "error": "No card drawn"}
        
        # Validate tile type is allowed
        if tile_type not in room.current_card.types:
            return {"success": False, "error": "Invalid tile type for current card"}

        target_player_id = self._get_active_board_owner_id(room, player_id)
        target_player = room.players.get(target_player_id)
        if not target_player:
            return {"success": False, "error": "Target player not found"}
        
        # Validate shape
        effective_require_ruins = self._effective_require_ruins(room, target_player.board_state.board)
        ruins_map = create_ruins_map() if effective_require_ruins else None
        validated_shape: list[tuple[int, int]] | None = shape

        if room.current_card.is_ambush:
            resolved_shape, ambush_error = self._resolve_ambush_submission_shape(
                room.current_card,
                target_player.board_state.board,
                shape,
            )
            if ambush_error:
                return {"success": False, "error": ambush_error}
            if resolved_shape is None:
                return {"success": False, "error": "Invalid ambush shape"}
            validated_shape = resolved_shape
        
        # Check if the shape can be placed
        if not can_place_shape(
            target_player.board_state.board,
            validated_shape,
            position,
            require_ruins=effective_require_ruins,
            ruins_map=ruins_map
        ):
            return {"success": False, "error": "Cannot place shape at this position"}
        
        # Place the shape
        target_player.board_state.board = place_shape(
            target_player.board_state.board,
            validated_shape,
            position,
            tile_type
        )
        
        # Award coins from card
        if not room.current_card.is_ambush and shape_index < len(room.current_card.coins):
            player.board_state.coins += room.current_card.coins[shape_index]
        
        # Check for mountain coins
        coins, remaining = check_mountain_coins(
            target_player.board_state.board,
            target_player.board_state.unclaimed_mountains
        )
        target_player.board_state.coins += coins
        target_player.board_state.unclaimed_mountains = remaining
        
        # Cap coins at 14
        if player.board_state.coins > 14:
            player.board_state.coins = 14
        if target_player.board_state.coins > 14:
            target_player.board_state.coins = 14
        
        # Mark player as ready
        player.ready_for_next_card = True
        player.current_placement = {
            "shape": validated_shape,
            "position": position,
            "tile_type": tile_type,
            "target_player_id": target_player_id,
        }
        
        return {
            "success": True,
            "coins": player.board_state.coins,
            "board": target_player.board_state.board,
            "board_owner_id": target_player_id,
            "total_points": sum(player.board_state.season_scores.values()),
        }

    async def auto_place_random(self, room: GameRoom, player_id: int) -> dict:
        """Auto-place a random valid shape for a player."""
        player = room.players.get(player_id)
        if not player:
            return {"success": False, "error": "Player not found"}

        target_player_id = self._get_active_board_owner_id(room, player_id)
        target_player = room.players.get(target_player_id)
        if not target_player:
            return {"success": False, "error": "Target player not found"}

        if player.ready_for_next_card:
            return {
                "success": True,
                "coins": player.board_state.coins,
                "board": target_player.board_state.board,
                "board_owner_id": target_player_id,
                "total_points": sum(player.board_state.season_scores.values()),
            }

        if not room.current_card:
            return {"success": False, "error": "No card drawn"}

        candidate = self._random_placement_candidate(room, target_player.board_state.board)
        if not candidate:
            return {"success": False, "error": "No valid random placement found"}

        return await self.process_placement(
            session_code=room.session_code,
            player_id=player_id,
            shape=candidate["shape"],
            position=candidate["position"],
            tile_type=candidate["tile_type"],
            shape_index=candidate["shape_index"],
        )
    
    async def check_all_players_ready(self, room: GameRoom) -> bool:
        """Check if all players have made their placement."""
        return all(p.ready_for_next_card for p in room.players.values())
    
    async def advance_game(self, room: GameRoom) -> dict:
        """Advance the game state after all players have placed."""
        if not room.current_card:
            return {"action": "error", "error": "No current card"}

        await session_logger.log_turn_end(room)
        carry_ruins_forward = room.current_card.is_ambush and room.require_ruins_placement
        
        # Add time cost
        room.season_time_spent += room.current_card.timecost
        room.require_ruins_placement = carry_ruins_forward
        room.turn_deadline = None
        if room.turn_timer_task and not room.turn_timer_task.done():
            room.turn_timer_task.cancel()
        room.turn_timer_task = None
        
        # Reset player ready states
        for player in room.players.values():
            player.ready_for_next_card = False
            player.current_placement = None
        
        # Check if season is over
        if room.season_time_spent >= room.current_season.time:
            return await self._end_season(room)
        
        # Draw next card
        card = await self.draw_next_card(room)
        if not card:
            return {"action": "error", "error": "Failed to draw next card"}
        return {
            "action": "new_card",
            "card": self._serialize_card(card),
            "require_ruins": room.require_ruins_placement,
            "season_time_spent": room.season_time_spent,
            "season_time_total": room.current_season.time,
        }
    
    async def _end_season(self, room: GameRoom) -> dict:
        """End the current season and calculate scores."""
        season = room.current_season
        if not room.scoring_cards:
            return {"action": "error", "error": "Scoring cards not initialized"}
        
        # Calculate scores for each player
        player_scores = {}
        for player_id, player in room.players.items():
            score_result = calculate_season_score(
                player.board_state.board,
                room.scoring_cards,
                season
            )
            monster_penalty = count_monster_penalty(player.board_state.board)
            coin_score = player.board_state.coins
            season_total = score_result["total"] + coin_score - monster_penalty

            player.board_state.season_scores[season.name] = season_total
            player.board_state.season_edict_scores[season.name] = score_result["edict_scores"]
            player.board_state.season_monster_penalties[season.name] = monster_penalty
            player.board_state.season_coin_scores[season.name] = coin_score
            player_scores[player_id] = {
                "username": player.username,
                "season_score": season_total,
                "edict_scores": score_result["edict_scores"],
                "coins": coin_score,
                "monster_penalty": monster_penalty,
                "total_so_far": sum(player.board_state.season_scores.values()),
            }
        
        # Advance to next season
        room.current_season_index += 1
        room.season_time_spent = 0
        
        # Check if game is over
        if room.current_season_index >= len(SEASONS):
            return await self._end_game(room, player_scores)
        
        # Prepare next season
        carryover_ambushes = [card for card in room.explore_deck if card.is_ambush]
        self._prepare_season_deck(room, carryover_ambushes=carryover_ambushes)
        next_card = await self.draw_next_card(room)
        if not next_card:
            return {"action": "error", "error": "Failed to draw next season card"}
        
        return {
            "action": "season_end",
            "completed_season": season.name,
            "player_scores": player_scores,
            "next_season": room.current_season.name,
            "next_season_edicts": room.current_season.edicts,
            "next_card": self._serialize_card(next_card),
            "require_ruins": room.require_ruins_placement,
            "scoring_cards": {
                edict: {
                    "name": card.name,
                    "image_path": card.image_path,
                }
                for edict, card in room.scoring_cards.items()
            } if room.scoring_cards else None,
        }
    
    async def _end_game(self, room: GameRoom, final_season_scores: dict) -> dict:
        """End the game and calculate final scores."""
        room.status = "completed"
        room.current_card = None
        room.require_ruins_placement = False
        room.turn_deadline = None
        if room.turn_timer_task and not room.turn_timer_task.done():
            room.turn_timer_task.cancel()
        room.turn_timer_task = None
        
        # Calculate final scores including coins
        final_scores = []
        for player_id, player in room.players.items():
            monster_penalty_total = sum(player.board_state.season_monster_penalties.values())
            total_score = sum(player.board_state.season_scores.values())
            final_scores.append({
                "player_id": player_id,
                "username": player.username,
                "season_scores": player.board_state.season_scores,
                "season_edict_scores": player.board_state.season_edict_scores,
                "season_monster_penalties": player.board_state.season_monster_penalties,
                "season_coin_scores": player.board_state.season_coin_scores,
                "coins": player.board_state.coins,
                "monster_penalty_total": monster_penalty_total,
                "total_score": total_score,
                "board": player.board_state.board,
            })
        
        # Sort by score descending, then by least monster loss
        final_scores.sort(key=lambda x: (-x["total_score"], x["monster_penalty_total"], x["username"].lower()))
        
        # Assign ranks
        for i, score in enumerate(final_scores):
            score["rank"] = i + 1

        room.final_scores = final_scores
        if room.log_file_path:
            room.replay_data = build_replay_data(room.log_file_path)
        self._mark_game_completed(room)
        await session_logger.end_session(room)

        # Schedule automatic cleanup after the configured TTL
        ttl = self._settings.completed_session_ttl_seconds
        room.cleanup_task = asyncio.create_task(
            self._cleanup_completed_room(room.session_code, ttl)
        )

        return {
            "action": "game_end",
            "final_scores": final_scores,
            "replay": room.replay_data,
            "winner": final_scores[0] if final_scores else None,
        }

    async def _cleanup_completed_room(self, session_code: str, delay_seconds: int) -> None:
        """Remove a completed room after a delay, notifying any still-connected players."""
        await asyncio.sleep(delay_seconds)
        room = self.rooms.get(session_code)
        if not room or room.status != "completed":
            return
        await self.broadcast_to_room(session_code, {
            "type": "session_ended",
            "reason": "Session expired.",
        })
        self.rooms.pop(session_code, None)

    async def broadcast_to_room(self, session_code: str, message: dict, exclude_player: Optional[int] = None):
        """Broadcast a message to all players in a room."""
        room = await self.get_room(session_code)
        if not room:
            return
        
        message_json = json.dumps(message, default=self._json_default)
        
        for player_id, player in room.players.items():
            if exclude_player and player_id == exclude_player:
                continue
            try:
                await player.websocket.send_text(message_json)
            except Exception:
                # Player disconnected
                pass
    
    async def send_to_player(self, session_code: str, player_id: int, message: dict):
        """Send a message to a specific player."""
        room = await self.get_room(session_code)
        if not room or player_id not in room.players:
            return
        
        try:
            await room.players[player_id].websocket.send_text(
                json.dumps(message, default=self._json_default)
            )
        except Exception:
            pass
    
    def get_room_state(self, room: GameRoom) -> dict:
        """Get the current state of a room for sending to clients."""
        players = [
            {
                "player_id": p.player_id,
                "username": p.username,
                "is_host": p.is_host,
                "ready": p.ready_for_next_card,
                "season_scores": dict(p.board_state.season_scores),
                "points": sum(p.board_state.season_scores.values()),
            }
            for p in room.players.values()
        ]
        players.sort(key=lambda p: (-p["points"], p["username"].lower()))

        return {
            "session_code": room.session_code,
            "name": room.name,
            "status": room.status,
            "player_count": room.player_count,
            "max_players": room.max_players,
            "players": players,
            "current_season": room.current_season.name if room.status == "in_progress" else None,
            "season_time_spent": room.season_time_spent,
            "season_time_total": room.current_season.time if room.status == "in_progress" else None,
            "scoring_cards": {
                edict: {
                    "name": card.name,
                    "image_path": card.image_path,
                }
                for edict, card in room.scoring_cards.items()
            } if room.scoring_cards else None,
            "active_edicts": room.current_season.edicts if room.status == "in_progress" else None,
            "current_card": self._serialize_card(room.current_card) if room.current_card else None,
            "require_ruins_placement": room.require_ruins_placement,
            "turn_deadline": room.turn_deadline.isoformat() if room.turn_deadline else None,
            "turn_time_limit_seconds": self._settings.turn_time_limit_seconds,
            "final_scores": room.final_scores,
            "replay": room.replay_data,
        }

    def _effective_require_ruins(self, room: GameRoom, board: list[list[int]]) -> bool:
        """Ruins are only required when at least one ruins-valid placement exists."""
        if not room.require_ruins_placement or not room.current_card or room.current_card.is_ambush:
            return False

        ruins_map = create_ruins_map()
        for shape in room.current_card.shapes:
            variants = get_shape_variants(shape)
            for variant in variants:
                for row in range(BOARD_SIZE):
                    for col in range(BOARD_SIZE):
                        if can_place_shape(board, variant, (col, row), True, ruins_map):
                            return True
        return False

    @staticmethod
    def _canonical_shape(shape: list[tuple[int, int]]) -> tuple[tuple[int, int], ...]:
        """Normalize and sort shape coordinates for reliable equality checks."""
        return tuple(sorted(normalize_shape(shape)))

    def _ambush_shape_fits_anywhere(self, card: ExploreCard, board: list[list[int]]) -> bool:
        """Check whether the ambush shape or any rotated/flipped variant fits anywhere."""
        if not card.shapes:
            return False

        for variant in get_shape_variants(card.shapes[0]):
            for row in range(BOARD_SIZE):
                for col in range(BOARD_SIZE):
                    if can_place_shape(board, variant, (col, row)):
                        return True
        return False

    def _resolve_ambush_submission_shape(
        self,
        card: ExploreCard,
        board: list[list[int]],
        submitted_shape: list[tuple[int, int]],
    ) -> tuple[Optional[list[tuple[int, int]]], Optional[str]]:
        """Validate ambush submissions against the depicted shape plus its legal variants."""
        if not card.shapes:
            return None, "Ambush card has no depicted shape"

        submitted_canonical = self._canonical_shape(submitted_shape)
        allowed_canonicals = {
            self._canonical_shape(variant)
            for variant in get_shape_variants(card.shapes[0])
        }
        fallback_canonical = self._canonical_shape([(0, 0)])
        depicted_shape_fits = self._ambush_shape_fits_anywhere(card, board)

        if submitted_canonical in allowed_canonicals:
            if not depicted_shape_fits:
                return None, "Depicted ambush shape does not fit; use the 1x1 fallback"
            return submitted_shape, None

        if submitted_canonical == fallback_canonical:
            if depicted_shape_fits:
                return None, "1x1 fallback is only allowed when the depicted ambush shape cannot fit"
            return [(0, 0)], None

        if depicted_shape_fits:
            return None, "Ambush placement must use the depicted shape or a rotated/flipped variant"
        return None, "Only the 1x1 fallback is allowed when the depicted ambush shape cannot fit"

    def _random_placement_candidate(self, room: GameRoom, board: list[list[int]]) -> Optional[dict]:
        """Pick a random valid placement candidate for the current card."""
        if not room.current_card:
            return None

        require_ruins = self._effective_require_ruins(room, board)
        ruins_map = create_ruins_map() if require_ruins else None
        candidates = []

        if room.current_card.is_ambush:
            search_shapes = room.current_card.shapes[:1]
        else:
            search_shapes = room.current_card.shapes

        for shape_index, shape in enumerate(search_shapes):
            variants = get_shape_variants(shape)
            for variant in variants:
                for row in range(BOARD_SIZE):
                    for col in range(BOARD_SIZE):
                        if not can_place_shape(board, variant, (col, row), require_ruins, ruins_map):
                            continue
                        for tile_type in room.current_card.types:
                            candidates.append({
                                "shape": variant,
                                "position": (col, row),
                                "tile_type": tile_type,
                                "shape_index": shape_index,
                            })

        if not candidates and room.current_card.types:
            fallback_shape = [(0, 0)]
            for row in range(BOARD_SIZE):
                for col in range(BOARD_SIZE):
                    if can_place_shape(board, fallback_shape, (col, row), require_ruins, ruins_map):
                        for tile_type in room.current_card.types:
                            candidates.append({
                                "shape": fallback_shape,
                                "position": (col, row),
                                "tile_type": tile_type,
                                "shape_index": 0,
                            })

        if not candidates:
            return None

        return random.choice(candidates)
    
    def get_all_rooms(self) -> list[dict]:
        """Get summary of all active rooms."""
        return [
            {
                "session_code": room.session_code,
                "name": room.name,
                "status": room.status,
                "player_count": room.player_count,
                "max_players": room.max_players,
                "created_at": room.created_at.isoformat(),
            }
            for room in self.rooms.values()
        ]


# Global game manager instance
game_manager = GameManager()
