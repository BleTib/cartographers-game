"""WebSocket endpoint for real-time game communication."""
import json
import asyncio
import logging
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query

logger = logging.getLogger(__name__)

from ...services import game_manager
from ...core import get_settings, verify_player_token

router = APIRouter(tags=["websocket"])
settings = get_settings()
TURN_TIME_LIMIT_SECONDS = settings.effective_turn_time_limit
SOLO_AMBUSH_REVEAL_SECONDS = 2


async def broadcast_action_with_solo_ambush_reveal(session_code: str, room, action_type: str) -> None:
    """Broadcast a start/new-card action, pausing on solo ambushes before auto-resolving them."""
    if not room or room.status != "in_progress" or not room.current_card:
        return

    payload_key = "first_card" if action_type == "game_started" else "card"

    await game_manager.broadcast_to_room(session_code, {
        "type": action_type,
        "room_state": game_manager.get_room_state(room),
        payload_key: game_manager._serialize_card(room.current_card),
        "require_ruins": room.require_ruins_placement,
        "season_time_spent": room.season_time_spent,
        "season_time_total": room.current_season.time,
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
            return


@router.websocket("/ws/game/{session_code}")
async def game_websocket(
    websocket: WebSocket,
    session_code: str,
    token: str = Query(...),
):
    """
    WebSocket endpoint for game communication.

    Authenticate with a JWT token obtained from the /join endpoint.

    Message types (client -> server):
    - start_game: Host starts the game
    - place_shape: Place a shape on the board
    - ready: Mark as ready for next card
    - chat: Send chat message

    Message types (server -> client):
    - room_state: Full room state update
    - player_joined: New player joined
    - player_left: Player left
    - game_started: Game has started
    - new_card: New explore card drawn
    - player_placed: Another player placed their shape
    - all_ready: All players ready, advancing
    - season_end: Season ended with scores
    - game_end: Game ended with final scores
    - error: Error message
    - chat: Chat message from another player
    """
    # Validate JWT before accepting the connection
    claims = verify_player_token(token)
    if not claims or claims["session_code"].upper() != session_code.upper():
        await websocket.close(code=4001, reason="Invalid or expired token")
        return

    player_id: int = claims["player_id"]
    username: str = claims["username"]

    await websocket.accept()
    
    # Join the room
    player = await game_manager.join_room(
        session_code=session_code,
        websocket=websocket,
        player_id=player_id,
        username=username,
    )
    
    if not player:
        await websocket.send_text(json.dumps({
            "type": "fatal_error",
            "message": "Failed to join session. Session may not exist, be full, or already in progress.",
        }, default=game_manager._json_default))
        await websocket.close()
        return
    
    room = await game_manager.get_room(session_code)
    if not room:
        await websocket.send_text(json.dumps({
            "type": "fatal_error",
            "message": "Session no longer exists.",
        }, default=game_manager._json_default))
        await websocket.close()
        return
    
    try:
        # Send initial room state to the new player
        room_state_msg = game_manager._build_room_state_message(room, player_id)
        room_state_msg["your_player_id"] = player_id
        room_state_msg["is_host"] = player.is_host
        await websocket.send_text(json.dumps(room_state_msg, default=game_manager._json_default))

        # Keep already-connected players synchronized with the authoritative
        # player list after a join.
        await game_manager.broadcast_room_state(room)
        
        # Notify others that a player joined
        await game_manager.broadcast_to_room(
            session_code,
            {
                "type": "player_joined",
                "player": {
                    "player_id": player_id,
                    "username": username,
                    "is_host": player.is_host,
                },
                "player_count": room.player_count,
            },
            exclude_player=player_id,
        )
        
        # Main message loop
        while True:
            data = await websocket.receive_text()
            try:
                message = json.loads(data)
            except (json.JSONDecodeError, ValueError):
                await websocket.send_text(json.dumps({
                    "type": "error",
                    "message": "Invalid message format",
                }))
                continue
            msg_type = message.get("type")
            
            if msg_type == "start_game":
                await handle_start_game(session_code, player_id, room)
            
            elif msg_type == "place_shape":
                await handle_place_shape(session_code, player_id, message, room)
            
            elif msg_type == "chat":
                await handle_chat(session_code, player_id, username, message, room)

            elif msg_type == "view_board":
                await handle_view_board(session_code, player_id, message, room)

            else:
                await websocket.send_text(json.dumps({
                    "type": "error",
                    "message": f"Unknown message type: {msg_type}",
                }, default=game_manager._json_default))
    
    except WebSocketDisconnect:
        pass
    except Exception:
        logger.exception("WebSocket error")
    finally:
        # Clean up
        removed = await game_manager.leave_room(session_code, player_id, websocket=websocket)
        
        # Notify others
        room = await game_manager.get_room(session_code)
        if removed and room:
            await game_manager.broadcast_room_state(room)
            await game_manager.broadcast_to_room(
                session_code,
                {
                    "type": "player_left",
                    "player_id": player_id,
                    "username": username,
                    "player_count": room.player_count,
                },
            )


async def handle_start_game(session_code: str, player_id: int, room):
    """Handle game start request from host."""
    success = await game_manager.start_game(session_code, player_id)
    
    if not success:
        await game_manager.send_to_player(session_code, player_id, {
            "type": "error",
            "message": "Cannot start game. You may not be the host or there aren't enough players.",
        })
        return
    
    # Refresh room state
    room = await game_manager.get_room(session_code)
    if not room:
        return
    
    # Draw first card
    card = await game_manager.draw_next_card(room)
    if not card:
        return

    await broadcast_action_with_solo_ambush_reveal(session_code, room, "game_started")


async def handle_place_shape(session_code: str, player_id: int, message: dict, room):
    """Handle shape placement from a player."""
    shape = [tuple(pos) for pos in message.get("shape", [])]
    position = tuple(message.get("position", [0, 0]))
    tile_type = message.get("tile_type", "")
    shape_index = message.get("shape_index", 0)
    
    result = await game_manager.process_placement(
        session_code=session_code,
        player_id=player_id,
        shape=shape,
        position=position,
        tile_type=tile_type,
        shape_index=shape_index,
    )
    
    if not result["success"]:
        await game_manager.send_to_player(session_code, player_id, {
            "type": "error",
            "message": result["error"],
        })
        return
    
    # Send confirmation to player
    await game_manager.send_to_player(session_code, player_id, {
        "type": "placement_confirmed",
        "board": result["board"],
        "coins": result["coins"],
        "total_points": result.get("total_points"),
    })
    
    # Notify others that this player has placed (without revealing their placement)
    player = room.players.get(player_id)
    await game_manager.broadcast_to_room(
        session_code,
        {
            "type": "player_ready",
            "player_id": player_id,
            "username": player.username if player else "Unknown",
        },
        exclude_player=player_id,
    )

    # Start turn timer when first player places (if others still pending)
    if room.turn_deadline is None:
        unready_players = [p for p in room.players.values() if not p.ready_for_next_card]
        if unready_players:
            room.turn_deadline = datetime.now(timezone.utc) + timedelta(seconds=TURN_TIME_LIMIT_SECONDS)
            room.turn_timer_task = asyncio.create_task(
                handle_turn_timeout(session_code)
            )

    # Keep everyone in sync (points, ordering, ready state, timer)
    await game_manager.broadcast_room_state(room)
    
    # Check if all players are ready
    if await game_manager.check_all_players_ready(room):
        # Advance the game
        advance_result = await game_manager.advance_game(room)

        if advance_result.get("action") == "new_card" and room.current_card:
            await broadcast_action_with_solo_ambush_reveal(session_code, room, "new_card")
        else:
            await game_manager.broadcast_to_room(session_code, {
                "type": advance_result["action"],
                **advance_result,
            })
            await game_manager.broadcast_room_state(room)


async def handle_turn_timeout(session_code: str):
    """Auto-place for players who did not place before timeout."""
    try:
        await asyncio.sleep(TURN_TIME_LIMIT_SECONDS)
    except asyncio.CancelledError:
        return

    room = await game_manager.get_room(session_code)
    if not room or room.status != "in_progress" or not room.current_card:
        return

    for pid, player in list(room.players.items()):
        if player.ready_for_next_card:
            continue

        auto_result = await game_manager.auto_place_random(room, pid)
        if not auto_result.get("success"):
            continue

        await game_manager.send_to_player(session_code, pid, {
            "type": "placement_confirmed",
            "board": auto_result["board"],
            "coins": auto_result["coins"],
            "total_points": auto_result.get("total_points"),
            "auto_placed": True,
        })

        auto_player = room.players.get(pid)
        await game_manager.broadcast_to_room(
            session_code,
            {
                "type": "player_ready",
                "player_id": pid,
                "username": auto_player.username if auto_player else "Unknown",
                "auto_placed": True,
            },
            exclude_player=pid,
        )

    await game_manager.broadcast_room_state(room)

    if await game_manager.check_all_players_ready(room):
        advance_result = await game_manager.advance_game(room)

        if advance_result.get("action") == "new_card" and room.current_card:
            await broadcast_action_with_solo_ambush_reveal(session_code, room, "new_card")
        else:
            await game_manager.broadcast_to_room(session_code, {
                "type": advance_result["action"],
                **advance_result,
            })
            await game_manager.broadcast_room_state(room)


async def handle_view_board(session_code: str, player_id: int, message: dict, room):
    """Return another player's board grid for observer mode."""
    target_player_id = message.get("target_player_id")
    if not target_player_id or room.status != "in_progress":
        await game_manager.send_to_player(session_code, player_id, {
            "type": "error",
            "message": "Cannot view board right now.",
        })
        return

    target = room.players.get(target_player_id)
    # Also check participants for disconnected players
    target_snapshot = room.participants.get(target_player_id)
    if target:
        bs = target.board_state
        board_grid = bs.board
        coins = bs.coins
        season_scores = bs.season_scores
        season_edict_scores = bs.season_edict_scores
        season_monster_penalties = bs.season_monster_penalties
        season_coin_scores = bs.season_coin_scores
        target_username = target.username
    elif target_snapshot and target_snapshot.board_state:
        board_grid = target_snapshot.board_state
        coins = target_snapshot.coins
        season_scores = target_snapshot.season_scores
        season_edict_scores = target_snapshot.season_edict_scores
        season_monster_penalties = target_snapshot.season_monster_penalties
        season_coin_scores = target_snapshot.season_coin_scores
        target_username = target_snapshot.username
    else:
        await game_manager.send_to_player(session_code, player_id, {
            "type": "error",
            "message": "Player not found.",
        })
        return

    await game_manager.send_to_player(session_code, player_id, {
        "type": "board_view",
        "target_player_id": target_player_id,
        "target_username": target_username,
        "board": board_grid,
        "coins": coins,
        "season_scores": season_scores,
        "season_edict_scores": season_edict_scores,
        "season_monster_penalties": season_monster_penalties,
        "season_coin_scores": season_coin_scores,
    })


async def handle_chat(session_code: str, player_id: int, username: str, message: dict, room):
    """Handle chat message."""
    chat_text = message.get("text", "")[:500]  # Limit message length
    
    await game_manager.broadcast_to_room(session_code, {
        "type": "chat",
        "player_id": player_id,
        "username": username,
        "text": chat_text,
    })
