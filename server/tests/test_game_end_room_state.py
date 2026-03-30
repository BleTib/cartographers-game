import pytest
import sys
import importlib
import json
from pathlib import Path
from types import SimpleNamespace

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from server.app.services.game_logic import PlayerBoardState
from server.app.services.game_manager import ConnectedPlayer, GameManager, GameRoom
from server.app.services.session_logger import build_replay_data

game_manager_module = importlib.import_module("server.app.services.game_manager")


class DummyWebSocket:
    async def send_text(self, _message: str) -> None:
        return None


@pytest.mark.asyncio
async def test_stale_disconnect_does_not_remove_reconnected_player(monkeypatch: pytest.MonkeyPatch) -> None:
    manager = GameManager()

    async def noop_sync(*_args, **_kwargs) -> None:
        return None

    monkeypatch.setattr(manager, "_sync_connection_record", noop_sync)

    room = GameRoom(session_code="TEST03", invite_key="key", name="Reconnect", max_players=2)
    room.allowed_player_ids.add(1)
    manager.rooms[room.session_code] = room

    first_socket = DummyWebSocket()
    reconnected_socket = DummyWebSocket()

    joined = await manager.join_room(room.session_code, first_socket, 1, "alice")
    assert joined is not None
    assert room.player_count == 1
    assert room.players[1].websocket is first_socket

    rejoined = await manager.join_room(room.session_code, reconnected_socket, 1, "alice")
    assert rejoined is not None
    assert room.player_count == 1
    assert room.players[1].websocket is reconnected_socket

    removed = await manager.leave_room(room.session_code, 1, websocket=first_socket)
    assert removed is False
    assert room.player_count == 1
    assert room.players[1].websocket is reconnected_socket

    removed = await manager.leave_room(room.session_code, 1, websocket=reconnected_socket)
    assert removed is True
    assert room.player_count == 0


@pytest.mark.asyncio
async def test_first_joining_player_becomes_host() -> None:
    manager = GameManager()

    room = GameRoom(session_code="TEST00", invite_key="key", name="Host", max_players=2)
    participant = manager.reserve_participant(room, "alice")
    room.allowed_player_ids.add(participant.player_id)
    manager.rooms[room.session_code] = room

    joined = await manager.join_room(room.session_code, DummyWebSocket(), participant.player_id, "alice")

    assert joined is not None
    assert joined.is_host is True
    assert room.players[participant.player_id].is_host is True
    assert room.participants[participant.player_id].is_host is True


@pytest.mark.asyncio
async def test_room_state_includes_final_scores_after_game_end(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    manager = GameManager()

    async def noop_end_session(_room: GameRoom, reason: str = "game_completed") -> None:
        return None

    monkeypatch.setattr(game_manager_module.session_logger, "end_session", noop_end_session)

    room = GameRoom(session_code="TEST01", invite_key="key", name="Regression", max_players=2)
    log_path = tmp_path / "TEST01.jsonl"
    log_entries = [
        {
            "event": "game_started",
            "session_id": "TEST01",
            "season": "Spring",
            "season_time_spent": 0,
            "season_time_total": 8,
            "players": [
                {"player_id": 1, "username": "alice", "coins": 0, "season_scores": {}, "total_points": 0, "board": [[1]]},
                {"player_id": 2, "username": "bob", "coins": 0, "season_scores": {}, "total_points": 0, "board": [[2]]},
            ],
        },
        {
            "event": "turn_end",
            "session_id": "TEST01",
            "turn": 1,
            "season": "Spring",
            "season_time_spent": 6,
            "season_time_total": 8,
            "card": {"name": "Canal Lake", "timecost": 2, "types": ["water"]},
            "players": [
                {"player_id": 1, "username": "alice", "coins": 1, "season_scores": {}, "total_points": 1, "board": [[3]]},
                {"player_id": 2, "username": "bob", "coins": 0, "season_scores": {}, "total_points": 0, "board": [[4]]},
            ],
        },
    ]
    log_path.write_text("\n".join(json.dumps(entry) for entry in log_entries) + "\n", encoding="utf-8")
    room.log_file_path = str(log_path)
    room.players = {
        1: ConnectedPlayer(
            websocket=DummyWebSocket(),
            player_id=1,
            username="alice",
            is_host=True,
            board_state=PlayerBoardState(season_scores={"Spring": 5, "Summer": 7, "Fall": 4, "Winter": 2}, coins=3),
        ),
        2: ConnectedPlayer(
            websocket=DummyWebSocket(),
            player_id=2,
            username="bob",
            is_host=False,
            board_state=PlayerBoardState(season_scores={"Spring": 4, "Summer": 4, "Fall": 4, "Winter": 4}, coins=1),
        ),
    }

    game_end = await manager._end_game(room, final_season_scores={})

    assert room.status == "completed"
    assert game_end["action"] == "game_end"
    assert game_end["final_scores"]
    assert game_end["replay"] is not None
    assert room.final_scores == game_end["final_scores"]
    assert room.replay_data == game_end["replay"]

    room_state = manager.get_room_state(room)
    assert room_state["status"] == "completed"
    assert room_state["final_scores"] == game_end["final_scores"]
    assert room_state["replay"] == game_end["replay"]


def test_build_replay_data_includes_steps_and_season_end_boards(tmp_path: Path) -> None:
    log_path = tmp_path / "sample.jsonl"
    entries = [
        {
            "event": "session_started",
            "session_id": "TEST",
        },
        {
            "event": "game_started",
            "session_id": "TEST",
            "season": "Spring",
            "season_time_spent": 0,
            "season_time_total": 8,
            "players": [
                {"player_id": 1, "username": "alice", "coins": 0, "season_scores": {}, "total_points": 0, "board": [[1]]},
                {"player_id": 2, "username": "bob", "coins": 0, "season_scores": {}, "total_points": 0, "board": [[2]]},
            ],
        },
        {
            "event": "turn_end",
            "session_id": "TEST",
            "turn": 1,
            "season": "Spring",
            "season_time_spent": 6,
            "season_time_total": 8,
            "card": {"name": "Great River", "timecost": 2, "types": ["water"]},
            "scoring_cards": {
                "A": {"name": "Sentinel Wood", "image_path": "sentinel-wood.jpg"},
                "B": {"name": "Greenbough", "image_path": "greenbough.jpg"},
            },
            "players": [
                {"player_id": 1, "username": "alice", "coins": 1, "season_scores": {}, "total_points": 1, "board": [[3]]},
                {"player_id": 2, "username": "bob", "coins": 0, "season_scores": {}, "total_points": 0, "board": [[4]]},
            ],
        },
    ]
    log_path.write_text("\n".join(json.dumps(entry) for entry in entries) + "\n", encoding="utf-8")

    replay = build_replay_data(log_path)

    assert replay is not None
    assert len(replay["steps"]) == 2
    assert replay["steps"][0]["label"] == "Game start"
    assert replay["steps"][1]["card"]["name"] == "Great River"
    assert replay["steps"][1]["is_season_end"] is True
    assert replay["season_end_boards"]["Spring"][1] == [[3]]
    assert replay["scoring_cards"]["A"]["name"] == "Sentinel Wood"


@pytest.mark.asyncio
async def test_start_game_clears_stale_final_scores() -> None:
    manager = GameManager()

    room = GameRoom(session_code="TEST02", invite_key="key", name="Reset", max_players=2)
    room.final_scores = [{"player_id": 1, "username": "alice", "total_score": 12, "rank": 1}]
    host = ConnectedPlayer(
        websocket=DummyWebSocket(),
        player_id=1,
        username="alice",
        is_host=True,
        board_state=PlayerBoardState(),
    )
    room.players = {1: host}
    manager.rooms[room.session_code] = room

    started = await manager.start_game(room.session_code, host.player_id)

    assert started is True
    assert room.final_scores is None


@pytest.mark.asyncio
async def test_end_season_draws_new_first_card_for_next_season(monkeypatch: pytest.MonkeyPatch) -> None:
    manager = GameManager()

    last_spring_card = SimpleNamespace(
        name="Last Spring Card",
        image_path="last-spring.jpg",
        timecost=2,
        types=["forest"],
        shapes=[[(0, 0)]],
        coins=[0],
        ruins_trigger=False,
    )
    first_summer_card = SimpleNamespace(
        name="First Summer Card",
        image_path="first-summer.jpg",
        timecost=1,
        types=["water"],
        shapes=[[(0, 0), (0, 1)]],
        coins=[1],
        ruins_trigger=False,
    )

    room = GameRoom(session_code="TEST04", invite_key="key", name="Season Swap", max_players=2)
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
            board_state=PlayerBoardState(),
        ),
    }

    monkeypatch.setattr(
        game_manager_module,
        "calculate_season_score",
        lambda *_args, **_kwargs: {"total": 3, "edict_scores": {}},
    )
    monkeypatch.setattr(game_manager_module, "create_explore_deck", lambda: [first_summer_card])

    result = await manager._end_season(room)

    assert result["action"] == "season_end"
    assert room.current_season.name == "Summer"
    assert room.current_card is first_summer_card
    assert result["next_card"]["name"] == "First Summer Card"

    room_state = manager.get_room_state(room)
    assert room_state["current_season"] == "Summer"
    assert room_state["current_card"]["name"] == "First Summer Card"
