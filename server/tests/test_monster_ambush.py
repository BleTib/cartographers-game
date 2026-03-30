import importlib
import json
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from server.app.services.game_logic import (
    AMBUSH_CARDS,
    BOARD_SIZE,
    ExploreCard,
    PlayerBoardState,
    TILES,
    count_monster_penalty,
    create_initial_board,
    find_solo_ambush_placement,
)
from server.app.services.game_manager import ConnectedPlayer, GameManager, GameRoom
from server.app.api.routes import websocket as websocket_routes


game_manager_module = importlib.import_module("server.app.services.game_manager")


class DummyWebSocket:
    async def send_text(self, _message: str) -> None:
        return None


class RecordingWebSocket:
    def __init__(self) -> None:
        self.messages: list[dict] = []

    async def send_text(self, message: str) -> None:
        self.messages.append(json.loads(message))


def test_count_monster_penalty_counts_unique_adjacent_empty_spaces() -> None:
    board = create_initial_board()
    board[5][5] = TILES["monster"]
    board[5][6] = TILES["monster"]
    board[4][5] = TILES["forest"]

    assert count_monster_penalty(board) == 5


def test_find_solo_ambush_placement_scans_from_official_corner() -> None:
    board = create_initial_board()
    kobold_onslaught = next(card for card in AMBUSH_CARDS if card.name == "Kobold Onslaught")

    placement = find_solo_ambush_placement(board, kobold_onslaught)

    assert placement is not None
    shape, position = placement
    assert shape == [(0, 0), (0, 1), (1, 1), (0, 2)]
    assert position == (0, 8)


def test_find_solo_ambush_placement_prefers_outer_ring_before_inner_ring() -> None:
    board = [[TILES["forest"] for _ in range(BOARD_SIZE)] for _ in range(BOARD_SIZE)]
    gnoll_raid = next(card for card in AMBUSH_CARDS if card.name == "Gnoll Raid")

    for col, row in [(0, 0), (1, 0), (0, 1), (0, 2), (1, 2), (1, 1), (2, 1), (1, 2), (1, 3), (2, 3)]:
        board[row][col] = TILES["playable"]

    placement = find_solo_ambush_placement(board, gnoll_raid)

    assert placement is not None
    shape, position = placement
    assert shape == [(0, 0), (1, 0), (0, 1), (0, 2), (1, 2)]
    assert position == (0, 0)


def test_find_solo_ambush_placement_supports_counterclockwise_traversal() -> None:
    board = [[TILES["forest"] for _ in range(BOARD_SIZE)] for _ in range(BOARD_SIZE)]
    board[0][1] = TILES["playable"]
    board[1][0] = TILES["playable"]

    counterclockwise_card = ExploreCard(
        name="Counterclockwise Ambush",
        image_path="counterclockwise.svg",
        timecost=0,
        types=["monster"],
        shapes=[[(0, 0)]],
        coins=[0],
        is_ambush=True,
        solo_start_corner="top_left",
        solo_traversal_direction="counterclockwise",
    )

    placement = find_solo_ambush_placement(board, counterclockwise_card)

    assert placement is not None
    shape, position = placement
    assert shape == [(0, 0)]
    assert position == (0, 1)


@pytest.mark.asyncio
async def test_multiplayer_ambush_places_monster_on_target_players_board() -> None:
    manager = GameManager()
    ambush = next(card for card in AMBUSH_CARDS if card.name == "Gnoll Raid")

    room = GameRoom(session_code="MON01", invite_key="key", name="Monsters", max_players=2)
    room.status = "in_progress"
    room.current_card = ambush
    room.players = {
        1: ConnectedPlayer(DummyWebSocket(), 1, "alice", True, board_state=PlayerBoardState()),
        2: ConnectedPlayer(DummyWebSocket(), 2, "bob", False, board_state=PlayerBoardState()),
    }
    manager.rooms[room.session_code] = room

    result = await manager.process_placement(
        session_code=room.session_code,
        player_id=1,
        shape=ambush.shapes[0],
        position=(0, 0),
        tile_type="monster",
        shape_index=0,
    )

    assert result["success"] is True
    assert result["board_owner_id"] == 2
    assert room.players[1].board_state.board[0][0] != TILES["monster"]
    assert room.players[2].board_state.board[0][0] == TILES["monster"]
    assert room.players[1].ready_for_next_card is True


@pytest.mark.asyncio
async def test_multiplayer_ambush_rejects_1x1_fallback_when_depicted_shape_fits() -> None:
    manager = GameManager()
    ambush = next(card for card in AMBUSH_CARDS if card.name == "Gnoll Raid")

    room = GameRoom(session_code="MON03", invite_key="key", name="Monsters", max_players=2)
    room.status = "in_progress"
    room.current_card = ambush
    room.players = {
        1: ConnectedPlayer(DummyWebSocket(), 1, "alice", True, board_state=PlayerBoardState()),
        2: ConnectedPlayer(DummyWebSocket(), 2, "bob", False, board_state=PlayerBoardState()),
    }
    manager.rooms[room.session_code] = room

    result = await manager.process_placement(
        session_code=room.session_code,
        player_id=1,
        shape=[(0, 0)],
        position=(0, 0),
        tile_type="monster",
        shape_index=0,
    )

    assert result["success"] is False
    assert "1x1 fallback" in result["error"]


@pytest.mark.asyncio
async def test_multiplayer_ambush_allows_1x1_fallback_when_depicted_shape_cannot_fit() -> None:
    manager = GameManager()
    ambush = next(card for card in AMBUSH_CARDS if card.name == "Gnoll Raid")

    blocked_board = [[TILES["forest"] for _ in range(BOARD_SIZE)] for _ in range(BOARD_SIZE)]
    blocked_board[10][10] = TILES["playable"]

    room = GameRoom(session_code="MON04", invite_key="key", name="Monsters", max_players=2)
    room.status = "in_progress"
    room.current_card = ambush
    room.players = {
        1: ConnectedPlayer(DummyWebSocket(), 1, "alice", True, board_state=PlayerBoardState()),
        2: ConnectedPlayer(
            DummyWebSocket(),
            2,
            "bob",
            False,
            board_state=PlayerBoardState(board=blocked_board),
        ),
    }
    manager.rooms[room.session_code] = room

    result = await manager.process_placement(
        session_code=room.session_code,
        player_id=1,
        shape=[(0, 0)],
        position=(10, 10),
        tile_type="monster",
        shape_index=0,
    )

    assert result["success"] is True
    assert result["board_owner_id"] == 2
    assert room.players[2].board_state.board[10][10] == TILES["monster"]


@pytest.mark.asyncio
async def test_multiplayer_ambush_allows_rotated_shape_when_it_fits() -> None:
    manager = GameManager()
    ambush = next(card for card in AMBUSH_CARDS if card.name == "Gnoll Raid")

    room = GameRoom(session_code="MON05", invite_key="key", name="Monsters", max_players=2)
    room.status = "in_progress"
    room.current_card = ambush
    room.players = {
        1: ConnectedPlayer(DummyWebSocket(), 1, "alice", True, board_state=PlayerBoardState()),
        2: ConnectedPlayer(DummyWebSocket(), 2, "bob", False, board_state=PlayerBoardState()),
    }
    manager.rooms[room.session_code] = room

    result = await manager.process_placement(
        session_code=room.session_code,
        player_id=1,
        shape=[(0, 0), (0, 1), (1, 0), (2, 0), (2, 1)],
        position=(0, 0),
        tile_type="monster",
        shape_index=0,
    )

    assert result["success"] is True
    assert room.players[2].board_state.board[0][0] == TILES["monster"]
    assert room.players[2].board_state.board[1][0] == TILES["monster"]
    assert room.players[2].board_state.board[0][1] == TILES["monster"]
    assert room.players[2].board_state.board[0][2] == TILES["monster"]
    assert room.players[2].board_state.board[1][2] == TILES["monster"]


@pytest.mark.asyncio
async def test_multiplayer_ambush_rejects_unrelated_shape_when_depicted_shape_fits() -> None:
    manager = GameManager()
    ambush = next(card for card in AMBUSH_CARDS if card.name == "Gnoll Raid")

    room = GameRoom(session_code="MON06", invite_key="key", name="Monsters", max_players=2)
    room.status = "in_progress"
    room.current_card = ambush
    room.players = {
        1: ConnectedPlayer(DummyWebSocket(), 1, "alice", True, board_state=PlayerBoardState()),
        2: ConnectedPlayer(DummyWebSocket(), 2, "bob", False, board_state=PlayerBoardState()),
    }
    manager.rooms[room.session_code] = room

    result = await manager.process_placement(
        session_code=room.session_code,
        player_id=1,
        shape=[(0, 0), (1, 0), (1, 1), (2, 1)],
        position=(0, 0),
        tile_type="monster",
        shape_index=0,
    )

    assert result["success"] is False
    assert "rotated/flipped variant" in result["error"]


@pytest.mark.asyncio
async def test_multiplayer_ambush_waits_for_other_players_before_advancing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    manager = GameManager()
    ambush = next(card for card in AMBUSH_CARDS if card.name == "Gnoll Raid")

    room = GameRoom(session_code="MON09", invite_key="key", name="Monsters", max_players=2)
    room.status = "in_progress"
    room.current_card = ambush
    room.players = {
        1: ConnectedPlayer(DummyWebSocket(), 1, "alice", True, board_state=PlayerBoardState()),
        2: ConnectedPlayer(DummyWebSocket(), 2, "bob", False, board_state=PlayerBoardState()),
    }
    manager.rooms[room.session_code] = room

    async def noop_send(*_args, **_kwargs) -> None:
        return None

    async def noop_broadcast(*_args, **_kwargs) -> None:
        return None

    async def fail_advance(_room: GameRoom) -> dict:
        raise AssertionError("Game advanced before all players were ready")

    class DummyTask:
        def done(self) -> bool:
            return False

        def cancel(self) -> None:
            return None

    def fake_create_task(coro):
        coro.close()
        return DummyTask()

    monkeypatch.setattr(websocket_routes, "game_manager", manager)
    monkeypatch.setattr(manager, "send_to_player", noop_send)
    monkeypatch.setattr(manager, "broadcast_to_room", noop_broadcast)
    monkeypatch.setattr(manager, "broadcast_room_state", noop_broadcast)
    monkeypatch.setattr(manager, "advance_game", fail_advance)
    monkeypatch.setattr(websocket_routes.asyncio, "create_task", fake_create_task)

    await websocket_routes.handle_place_shape(
        session_code=room.session_code,
        player_id=1,
        message={
            "shape": ambush.shapes[0],
            "position": (0, 0),
            "tile_type": "monster",
            "shape_index": 0,
        },
        room=room,
    )

    assert room.players[1].ready_for_next_card is True
    assert room.players[2].ready_for_next_card is False
    assert room.current_card is ambush
    assert room.turn_deadline is not None
    assert room.turn_timer_task is not None


@pytest.mark.asyncio
async def test_end_season_applies_coin_and_monster_penalty(monkeypatch: pytest.MonkeyPatch) -> None:
    manager = GameManager()

    last_spring_card = ExploreCard(
        name="Last Spring Card",
        image_path="last-spring.jpg",
        timecost=2,
        types=["forest"],
        shapes=[[(0, 0)]],
        coins=[0],
    )
    first_summer_card = ExploreCard(
        name="First Summer Card",
        image_path="first-summer.jpg",
        timecost=1,
        types=["water"],
        shapes=[[(0, 0)]],
        coins=[0],
    )

    board = create_initial_board()
    board[5][5] = TILES["monster"]

    room = GameRoom(session_code="MON02", invite_key="key", name="Season Score", max_players=1)
    room.status = "in_progress"
    room.current_season_index = 0
    room.current_card = last_spring_card
    room.scoring_cards = {
        "A": SimpleNamespace(name="A", image_path="a.jpg"),
        "B": SimpleNamespace(name="B", image_path="b.jpg"),
        "C": SimpleNamespace(name="C", image_path="c.jpg"),
        "D": SimpleNamespace(name="D", image_path="d.jpg"),
    }
    room.players = {
        1: ConnectedPlayer(
            websocket=DummyWebSocket(),
            player_id=1,
            username="alice",
            is_host=True,
            board_state=PlayerBoardState(board=board, coins=3),
        ),
    }

    monkeypatch.setattr(
        game_manager_module,
        "calculate_season_score",
        lambda *_args, **_kwargs: {"total": 5, "edict_scores": {}},
    )
    monkeypatch.setattr(game_manager_module, "create_explore_deck", lambda: [first_summer_card])
    monkeypatch.setattr(game_manager_module, "create_ambush_deck", lambda: [])

    result = await manager._end_season(room)

    assert result["player_scores"][1]["season_score"] == 4
    assert result["player_scores"][1]["coins"] == 3
    assert result["player_scores"][1]["monster_penalty"] == 4
    assert room.players[1].board_state.season_scores["Spring"] == 4
    assert room.players[1].board_state.season_coin_scores["Spring"] == 3
    assert room.players[1].board_state.season_monster_penalties["Spring"] == 4


def test_prepare_season_deck_moves_new_ambush_into_explore_deck(monkeypatch: pytest.MonkeyPatch) -> None:
    manager = GameManager()
    regular_card = ExploreCard(
        name="Regular",
        image_path="regular.jpg",
        timecost=1,
        types=["forest"],
        shapes=[[(0, 0)]],
        coins=[0],
    )
    ambush = next(card for card in AMBUSH_CARDS if card.name == "Gnoll Raid")
    room = GameRoom(session_code="MON07", invite_key="key", name="Season", max_players=1)
    room.ambush_deck = [ambush]

    monkeypatch.setattr(game_manager_module, "create_explore_deck", lambda: [regular_card])
    monkeypatch.setattr(game_manager_module.random, "shuffle", lambda deck: None)

    manager._prepare_season_deck(room)

    assert room.explore_deck == [regular_card, ambush]
    assert room.ambush_deck == []


def test_prepare_season_deck_carries_over_undrawn_ambushes(monkeypatch: pytest.MonkeyPatch) -> None:
    manager = GameManager()
    regular_card = ExploreCard(
        name="Regular",
        image_path="regular.jpg",
        timecost=1,
        types=["forest"],
        shapes=[[(0, 0)]],
        coins=[0],
    )
    carryover_ambush = next(card for card in AMBUSH_CARDS if card.name == "Gnoll Raid")
    new_ambush = next(card for card in AMBUSH_CARDS if card.name == "Goblin Attack")
    room = GameRoom(session_code="MON08", invite_key="key", name="Season", max_players=1)
    room.ambush_deck = [new_ambush]

    monkeypatch.setattr(game_manager_module, "create_explore_deck", lambda: [regular_card])
    monkeypatch.setattr(game_manager_module.random, "shuffle", lambda deck: None)

    manager._prepare_season_deck(room, carryover_ambushes=[carryover_ambush])

    assert room.explore_deck == [regular_card, carryover_ambush, new_ambush]
    assert room.ambush_deck == []


@pytest.mark.asyncio
async def test_solo_ambush_at_season_end_broadcasts_season_transition_then_resolves_next_card(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    manager = GameManager()
    spring_ambush = next(card for card in AMBUSH_CARDS if card.name == "Gnoll Raid")
    summer_ambush = next(card for card in AMBUSH_CARDS if card.name == "Kobold Onslaught")
    regular_card = ExploreCard(
        name="Summer Follow-up",
        image_path="summer-follow-up.jpg",
        timecost=1,
        types=["forest"],
        shapes=[[(0, 0)]],
        coins=[0],
    )

    room = GameRoom(session_code="MON10", invite_key="key", name="Solo", max_players=1)
    room.status = "in_progress"
    room.current_season_index = 0
    room.current_card = spring_ambush
    room.season_time_spent = 8
    room.scoring_cards = {
        "A": SimpleNamespace(name="A", image_path="a.jpg"),
        "B": SimpleNamespace(name="B", image_path="b.jpg"),
        "C": SimpleNamespace(name="C", image_path="c.jpg"),
        "D": SimpleNamespace(name="D", image_path="d.jpg"),
    }
    player_socket = RecordingWebSocket()
    room.players = {
        1: ConnectedPlayer(
            websocket=player_socket,
            player_id=1,
            username="alice",
            is_host=True,
            board_state=PlayerBoardState(),
        ),
    }
    manager.rooms[room.session_code] = room

    async def fake_sleep(_seconds: float) -> None:
        return None

    monkeypatch.setattr(websocket_routes, "game_manager", manager)
    monkeypatch.setattr(websocket_routes.asyncio, "sleep", fake_sleep)
    monkeypatch.setattr(
        game_manager_module,
        "calculate_season_score",
        lambda *_args, **_kwargs: {"total": 0, "edict_scores": {}},
    )
    monkeypatch.setattr(manager, "_prepare_season_deck", lambda _room, carryover_ambushes=None: setattr(_room, "explore_deck", [summer_ambush]))
    monkeypatch.setattr(game_manager_module, "create_explore_deck", lambda: [regular_card])

    await websocket_routes.broadcast_action_with_solo_ambush_reveal(room.session_code, room, "new_card")

    message_types = [message["type"] for message in player_socket.messages]
    assert "season_end" in message_types
    assert "new_card" in message_types
    assert any(
        message["type"] == "season_end" and message["next_card"]["name"] == "Kobold Onslaught"
        for message in player_socket.messages
    )
    assert any(
        message["type"] == "new_card" and message["card"]["name"] == "Summer Follow-up"
        for message in player_socket.messages
    )
    assert room.current_card.name == "Summer Follow-up"
