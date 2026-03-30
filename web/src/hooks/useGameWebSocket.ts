/** WebSocket hook for game communication with reconnection support */

import { useCallback, useEffect, useRef, useState } from 'react';
import { RoomState, BoardState, ExploreCard, PlacementTarget, PlayerScore, SeasonEndData, ReplayData } from '../types';

export interface GameMessage {
  type: string;
  [key: string]: any;
}

export interface UseGameWebSocketOptions {
  sessionCode: string;
  playerId: number;
  username: string;
  token: string;
  onRoomState?: (state: RoomState, boardState?: BoardState, hasPlaced?: boolean, placementTarget?: PlacementTarget) => void;
  onBoardUpdate?: (board: BoardState) => void;
  onNewCard?: (card: ExploreCard, requireRuins: boolean) => void;
  onSeasonEnd?: (data: SeasonEndData) => void;
  onGameEnd?: (scores: PlayerScore[], replay?: ReplayData | null) => void;
  onPlayerJoined?: (player: any) => void;
  onPlayerLeft?: (playerId: number) => void;
  onPlayerReady?: (playerId: number) => void;
  onError?: (message: string) => void;
  onSessionTerminated?: () => void;
  onAutoPlaced?: () => void;
  onBoardView?: (data: {
    targetPlayerId: number;
    targetUsername: string;
    board: number[][];
    coins: number;
    seasonScores: Record<string, number>;
    seasonEdictScores: Record<string, Record<string, { score: number }>>;
    seasonMonsterPenalties: Record<string, number>;
    seasonCoinScores: Record<string, number>;
  }) => void;
}

const RECONNECT_DELAYS = [1000, 2000, 4000, 8000, 16000]; // Exponential backoff
const MAX_RECONNECT_ATTEMPTS = 10;

export function useGameWebSocket(options: UseGameWebSocketOptions) {
  const { sessionCode, token } = options;

  const wsRef = useRef<WebSocket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isHost, setIsHost] = useState(false);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intentionalCloseRef = useRef(false);

  // Store latest callbacks in refs to avoid stale closures in reconnect
  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  const handleMessage = useCallback((message: GameMessage) => {
    const cbs = callbacksRef.current;
    switch (message.type) {
      case 'room_state':
        if (typeof message.is_host === 'boolean') {
          setIsHost(message.is_host);
        }
        // Include board state if provided (for reconnecting to in-progress games)
        if (message.board_state) {
          cbs.onRoomState?.(message.data, message.board_state, message.has_placed, message.placement_target);
        } else {
          cbs.onRoomState?.(message.data);
        }
        break;

      case 'player_joined':
        cbs.onPlayerJoined?.(message.player);
        break;

      case 'player_left':
        cbs.onPlayerLeft?.(message.player_id);
        break;

      case 'game_started':
        cbs.onRoomState?.(message.room_state);
        if (message.first_card) {
          cbs.onNewCard?.(message.first_card, message.require_ruins);
        }
        break;

      case 'new_card':
        cbs.onNewCard?.(message.card, message.require_ruins);
        break;

      case 'placement_confirmed':
        cbs.onBoardUpdate?.({
          grid: message.board,
          coins: message.coins,
        });
        if (message.auto_placed && !message.solo_ambush_auto_placed) {
          cbs.onAutoPlaced?.();
        }
        break;

      case 'player_ready':
        cbs.onPlayerReady?.(message.player_id);
        break;

      case 'season_end':
        cbs.onSeasonEnd?.(message as unknown as SeasonEndData);
        break;

      case 'game_end':
        cbs.onGameEnd?.(message.final_scores, message.replay || null);
        break;

      case 'error':
        cbs.onError?.(message.message);
        break;

      case 'fatal_error':
        // Stop reconnecting -- the server explicitly rejected us
        intentionalCloseRef.current = true;
        if (reconnectTimerRef.current) {
          clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
        }
        cbs.onError?.(message.message);
        break;

      case 'session_ended':
      case 'session_deleted':
        // Stop reconnecting -- the session is permanently gone
        intentionalCloseRef.current = true;
        if (reconnectTimerRef.current) {
          clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
        }
        cbs.onSessionTerminated?.();
        cbs.onError?.(message.reason || message.message || 'Session ended');
        break;

      case 'board_view':
        cbs.onBoardView?.({
          targetPlayerId: message.target_player_id,
          targetUsername: message.target_username,
          board: message.board,
          coins: message.coins,
          seasonScores: message.season_scores || {},
          seasonEdictScores: message.season_edict_scores || {},
          seasonMonsterPenalties: message.season_monster_penalties || {},
          seasonCoinScores: message.season_coin_scores || {},
        });
        break;

    }
  }, []);

  const connect = useCallback(() => {
    // Clean up any existing connection
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/game/${sessionCode}?token=${encodeURIComponent(token)}`;

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setIsConnected(true);
      reconnectAttemptRef.current = 0; // Reset on successful connection
    };

    ws.onclose = () => {
      setIsConnected(false);
      
      // Attempt reconnection unless intentionally closed or max attempts exceeded
      if (!intentionalCloseRef.current) {
        const attempt = reconnectAttemptRef.current;
        if (attempt >= MAX_RECONNECT_ATTEMPTS) {
          console.warn(`WebSocket: max reconnect attempts (${MAX_RECONNECT_ATTEMPTS}) reached, giving up`);
          callbacksRef.current.onError?.('Connection lost. Please refresh the page to rejoin.');
          return;
        }
        const delay = RECONNECT_DELAYS[Math.min(attempt, RECONNECT_DELAYS.length - 1)];
        reconnectAttemptRef.current = attempt + 1;
        
        reconnectTimerRef.current = setTimeout(() => {
          connect();
        }, delay);
      }
    };

    ws.onerror = () => {
      // Error will trigger onclose, which handles reconnection
    };

    ws.onmessage = (event) => {
      try {
        const message: GameMessage = JSON.parse(event.data);
        handleMessage(message);
      } catch (e) {
        console.error('Failed to parse message:', e);
      }
    };
  }, [sessionCode, token, handleMessage]);

  const sendMessage = useCallback((message: GameMessage) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(message));
    }
  }, []);

  const startGame = useCallback(() => {
    sendMessage({ type: 'start_game' });
  }, [sendMessage]);

  const placeShape = useCallback((
    shape: [number, number][],
    position: [number, number],
    tileType: string,
    shapeIndex: number = 0
  ) => {
    sendMessage({
      type: 'place_shape',
      shape,
      position,
      tile_type: tileType,
      shape_index: shapeIndex,
    });
  }, [sendMessage]);

  const requestBoard = useCallback((targetPlayerId: number) => {
    sendMessage({ type: 'view_board', target_player_id: targetPlayerId });
  }, [sendMessage]);

  const disconnect = useCallback(() => {
    intentionalCloseRef.current = true;
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    wsRef.current?.close();
  }, []);

  useEffect(() => {
    intentionalCloseRef.current = false;
    connect();
    return () => {
      disconnect();
    };
  }, [connect, disconnect]);

  return {
    isConnected,
    isHost,
    startGame,
    placeShape,
    requestBoard,
    disconnect,
  };
}
