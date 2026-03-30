/** Game Page - Main game interface */

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { GameBoard, CardPopup, PlayerList, ReplaySummaryView } from '../components';
import { RenderedCard } from '../components/RenderedCard';
import { RenderedScoringCard } from '../components/RenderedScoringCard';
import { useGameWebSocket } from '../hooks';
import { getSessionDetail, SessionDetail } from '../services/api';
import { copyTextToClipboard } from '../services/clipboard';
import { 
  RoomState, 
  BoardState, 
  ExploreCard, 
  PlacementTarget,
  Player, 
  PlayerScore,
  SeasonEndData,
  ScoringCardInfo,
  ReplayData,
  TileType, 
  TILES, 
  BOARD_SIZE,
  MOUNTAINS,
  RUINS,
  SEASON_EDICTS,
  DEFAULT_TILE_SET_ID,
  TILE_SET_OPTIONS,
  TileSetId,
} from '../types';

const TILE_SET_STORAGE_KEY = 'cartographers.tile-set';
const DARK_MODE_STORAGE_KEY = 'cartographers.dark-mode';

function getSeasonThemeClass(season?: string | null): string {
  switch (season) {
    case 'Spring':
      return 'game-season-theme-spring';
    case 'Summer':
      return 'game-season-theme-summer';
    case 'Fall':
      return 'game-season-theme-fall';
    case 'Winter':
      return 'game-season-theme-winter';
    default:
      return '';
  }
}

function getInitialTileSetId(): TileSetId {
  if (typeof window === 'undefined') {
    return DEFAULT_TILE_SET_ID;
  }

  const saved = window.localStorage.getItem(TILE_SET_STORAGE_KEY);
  if (saved && TILE_SET_OPTIONS.some((option) => option.id === saved)) {
    return saved as TileSetId;
  }

  return DEFAULT_TILE_SET_ID;
}

function normalizeScoringCards(
  scoringCards?: Record<string, string> | Record<string, ScoringCardInfo> | null,
): Record<string, ScoringCardInfo> | null {
  if (!scoringCards) {
    return null;
  }

  return Object.fromEntries(
    Object.entries(scoringCards).map(([edict, value]) => [
      edict,
      typeof value === 'string'
        ? { name: value, image_path: '' }
        : value,
    ]),
  );
}

function buildFinalScoresFromSessionDetail(detail: SessionDetail): PlayerScore[] | null {
  if (detail.final_scores && detail.final_scores.length > 0) {
    return detail.final_scores as PlayerScore[];
  }

  if (!detail.participants || detail.participants.length === 0) {
    return null;
  }

  const scores = detail.participants
    .filter((participant) => participant.final_score !== null)
    .sort((a, b) => (b.final_score || 0) - (a.final_score || 0))
    .map((participant, index) => ({
      player_id: participant.id,
      username: participant.username,
      season_scores: {},
      coins: participant.coins,
      total_score: participant.final_score || 0,
      rank: index + 1,
    }));

  return scores.length > 0 ? scores : null;
}

function CoinIcon({ size = 16 }: { size?: number }) {
  const r = size / 2;
  const border = size * 0.09;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flexShrink: 0 }}>
      <circle cx={r} cy={r} r={r - border} fill="#f1c40f" stroke="#c9a20a" strokeWidth={border} />
      <text
        x={r}
        y={r}
        textAnchor="middle"
        dominantBaseline="central"
        fill="#5a4500"
        fontSize={size * 0.6}
        fontWeight={800}
        fontFamily="sans-serif"
      >
        1
      </text>
    </svg>
  );
}

function buildFinalScoresWithSeasonBoards(
  scores: PlayerScore[] | null,
  replay: ReplayData | null | undefined,
): PlayerScore[] | null {
  if (!scores || scores.length === 0) {
    return scores;
  }

  const seasonBoards = replay?.season_end_boards || {};
  return scores.map((score) => {
    const seasonEndBoards: Record<string, number[][]> = {};
    for (const season of Object.keys(seasonBoards)) {
      const board = seasonBoards[season]?.[score.player_id];
      if (board) {
        seasonEndBoards[season] = board;
      }
    }

    return Object.keys(seasonEndBoards).length > 0
      ? { ...score, season_end_boards: seasonEndBoards }
      : score;
  });
}

interface SeasonTransitionNotice {
  completedSeason: string;
  nextSeason: string;
  total: number;
  coins: number;
  monsterPenalty: number;
  edictScores: Record<string, number>;
}

interface SeasonStartBanner {
  season: string;
  edicts: string[];
}

// Create initial board
function createInitialBoard(): number[][] {
  const board = Array(BOARD_SIZE).fill(null).map(() => 
    Array(BOARD_SIZE).fill(TILES.playable)
  );
  for (const [row, col] of MOUNTAINS) {
    board[row][col] = TILES.mountain;
  }
  return board;
}

// Rotate shape
function rotateShape(shape: [number, number][], clockwise: boolean): [number, number][] {
  if (clockwise) {
    return shape.map(([x, y]) => [-y, x] as [number, number]);
  } else {
    return shape.map(([x, y]) => [y, -x] as [number, number]);
  }
}

// Flip shape
function flipShape(shape: [number, number][]): [number, number][] {
  return shape.map(([x, y]) => [-x, y] as [number, number]);
}

function isShapeOutOfBounds(
  hoverPos: [number, number],
  shape: [number, number][],
): boolean {
  return shape.some(([dx, dy]) => {
    const x = hoverPos[0] + dx;
    const y = hoverPos[1] + dy;
    return x < 0 || x >= BOARD_SIZE || y < 0 || y >= BOARD_SIZE;
  });
}

// Get all shape variants (rotations + flips) for 1x1 fallback check
function getShapeVariants(shape: [number, number][]): [number, number][][] {
  const variants: [number, number][][] = [];
  const seen = new Set<string>();

  let current = shape;
  for (let i = 0; i < 4; i++) {
    const key = JSON.stringify([...current].sort((a, b) => a[0] - b[0] || a[1] - b[1]));
    if (!seen.has(key)) {
      seen.add(key);
      variants.push(current);
    }
    current = current.map(([x, y]) => [-y, x] as [number, number]);
  }

  let flipped: [number, number][] = shape.map(([x, y]) => [-x, y] as [number, number]);
  for (let i = 0; i < 4; i++) {
    const key = JSON.stringify([...flipped].sort((a, b) => a[0] - b[0] || a[1] - b[1]));
    if (!seen.has(key)) {
      seen.add(key);
      variants.push(flipped);
    }
    flipped = flipped.map(([x, y]) => [-y, x] as [number, number]);
  }

  return variants;
}

// Check if a shape variant can be placed anywhere on the board
function canPlaceAnywhere(
  board: number[][],
  shape: [number, number][],
  requireRuins: boolean,
): boolean {
  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      let valid = true;
      let touchesRuins = false;
      
      for (const [dx, dy] of shape) {
        const x = col + dx;
        const y = row + dy;
        if (x < 0 || x >= BOARD_SIZE || y < 0 || y >= BOARD_SIZE) { valid = false; break; }
        if (board[y][x] !== TILES.playable) { valid = false; break; }
        if (requireRuins && RUINS.some(([ry, rx]) => rx === x && ry === y)) {
          touchesRuins = true;
        }
      }
      
      if (valid && (!requireRuins || touchesRuins)) return true;
    }
  }
  return false;
}

// Check if ANY variant of ANY shape on the card can fit
function doesAnyShapeFit(
  board: number[][],
  shapes: [number, number][][],
  requireRuins: boolean,
): boolean {
  for (const shape of shapes) {
    const variants = getShapeVariants(shape);
    for (const variant of variants) {
      if (canPlaceAnywhere(board, variant, requireRuins)) return true;
    }
  }
  return false;
}

// Check if ruins placement is possible for any shape
function isRuinsPlacementPossible(
  board: number[][],
  shapes: [number, number][][],
): boolean {
  return doesAnyShapeFit(board, shapes, true);
}

export function GamePage() {
  const ruinsRevealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ruinsRevealCardKeyRef = useRef<string | null>(null);
  const autoCopiedShareUrlRef = useRef<string | null>(null);
  const seasonTransitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seasonStartBannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardRevealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { sessionCode } = useParams<{ sessionCode: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const inviteKey = searchParams.get('key') || '';

  // Get player info from sessionStorage (tab-scoped identity).
  // If sessionStorage is empty (new tab / browser restart), fall back to
  // localStorage reconnect data when it matches the current session code.
  const _rawSessionPlayer = sessionStorage.getItem('cartographers_player');
  if (!_rawSessionPlayer && sessionCode) {
    const reconnect = JSON.parse(localStorage.getItem('cartographers_reconnect') || '{}');
    if (
      reconnect.playerId &&
      reconnect.username &&
      typeof reconnect.sessionCode === 'string' &&
      reconnect.sessionCode.toUpperCase() === sessionCode.toUpperCase()
    ) {
      sessionStorage.setItem('cartographers_player', JSON.stringify(reconnect));
    }
  }
  const playerInfo = JSON.parse(sessionStorage.getItem('cartographers_player') || '{}');
  const playerId = playerInfo.playerId;
  const username = playerInfo.username;
  const token = playerInfo.token;
  const playerSessionCode = typeof playerInfo.sessionCode === 'string'
    ? playerInfo.sessionCode.toUpperCase()
    : undefined;

  // Game state
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [board, setBoard] = useState<number[][]>(createInitialBoard());
  const [coins, setCoins] = useState(0);
  const [currentCard, setCurrentCard] = useState<ExploreCard | null>(null);
  const [placementTarget, setPlacementTarget] = useState<PlacementTarget | null>(null);
  const [requireRuins, setRequireRuins] = useState(false);
  const [showRuinsReveal, setShowRuinsReveal] = useState(false);
  const [hasPlaced, setHasPlaced] = useState(false);
  const [error, setError] = useState('');
  const [finalScores, setFinalScores] = useState<PlayerScore[] | null>(null);
  const [replayData, setReplayData] = useState<ReplayData | null>(null);
  const [seasonBreakdowns, setSeasonBreakdowns] = useState<Record<string, {
    total: number;
    edictScores: Record<string, number>;
    coins: number;
    monsterPenalty: number;
  }>>({});
  const [seasonTransition, setSeasonTransition] = useState<SeasonTransitionNotice | null>(null);
  const [seasonStartBanner, setSeasonStartBanner] = useState<SeasonStartBanner | null>(null);
  const [autoPlacedNotice, setAutoPlacedNotice] = useState('');
  const [shareNotice, setShareNotice] = useState('');
  const [shareCopied, setShareCopied] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [timerNow, setTimerNow] = useState(Date.now());
  const [tileSetId, setTileSetId] = useState<TileSetId>(getInitialTileSetId);
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(DARK_MODE_STORAGE_KEY) === 'true';
  });

  // Shape manipulation state
  const [selectedShape, setSelectedShape] = useState<[number, number][]>([[0, 0]]);
  const [selectedTileType, setSelectedTileType] = useState<TileType>('forest');
  const [selectedShapeIndex, setSelectedShapeIndex] = useState(0);
  const [selectedTypeIndex, setSelectedTypeIndex] = useState(0);
  const [hoverPosition, setHoverPosition] = useState<[number, number]>([5, 5]);

  // Observer mode state
  const [viewingPlayerId, setViewingPlayerId] = useState<number | null>(null);
  const [viewingPlayerName, setViewingPlayerName] = useState<string | null>(null);
  const [savedOwnBoard, setSavedOwnBoard] = useState<number[][] | null>(null);
  const [savedOwnCoins, setSavedOwnCoins] = useState<number | null>(null);
  const [observedSeasonBreakdowns, setObservedSeasonBreakdowns] = useState<Record<string, {
    total: number;
    edictScores: Record<string, number>;
    coins: number;
    monsterPenalty: number;
  }>>({});
  const [observedCoins, setObservedCoins] = useState(0);

  // Popup state for cards
  const [popupCard, setPopupCard] = useState<ExploreCard | null>(null);
  const [lockedPopupCard, setLockedPopupCard] = useState<ExploreCard | null>(null);
  const [popupScoringCard, setPopupScoringCard] = useState<string | null>(null);

  const hasDetailedFinalScores = useMemo(() => {
    if (!finalScores || finalScores.length === 0) return false;
    return finalScores.some((score) => Array.isArray(score.board) && score.board.length > 0);
  }, [finalScores]);

  const shareUrl = useMemo(() => {
    if (!sessionCode) {
      return '';
    }

    return inviteKey
      ? `${window.location.origin}/join/${sessionCode}?key=${inviteKey}`
      : `${window.location.origin}/join/${sessionCode}`;
  }, [inviteKey, sessionCode]);

  const copyShareUrl = useCallback(async () => {
    if (!shareUrl) {
      return;
    }

    const copied = await copyTextToClipboard(shareUrl);
    setShareCopied(copied);
    setShareNotice(copied
      ? 'Join link copied to clipboard.'
      : 'Automatic copy was blocked. Use the button to copy the join link.');
  }, [shareUrl]);

  useEffect(() => {
    if (!shareCopied) {
      return;
    }

    const timeout = window.setTimeout(() => {
      setShareCopied(false);
    }, 2000);

    return () => window.clearTimeout(timeout);
  }, [shareCopied]);

  const buildFallbackFinalScores = useCallback((state: RoomState): PlayerScore[] | null => {
    if (!state.players || state.players.length === 0) {
      return null;
    }

    const sorted = [...state.players]
      .sort((a, b) => (b.points || 0) - (a.points || 0))
      .map((player, index) => ({
        player_id: player.player_id,
        username: player.username,
        season_scores: {},
        coins: 0,
        total_score: player.points || 0,
        rank: index + 1,
      }));

    return sorted;
  }, []);

  // Compute whether ruins placement is possible (for the current shapes)
  const ruinsPlacementPossible = useMemo(() => {
    if (!requireRuins || !currentCard) return false;
    return isRuinsPlacementPossible(board, currentCard.shapes as [number, number][][]);
  }, [requireRuins, currentCard, board]);

  // Compute active edicts based on current season
  const activeEdicts = useMemo(() => {
    if (!roomState?.current_season) return [];
    return roomState.active_edicts || SEASON_EDICTS[roomState.current_season] || [];
  }, [roomState]);

  // Compute remaining time (preview after current card)
  const remainingTime = useMemo(() => {
    if (!roomState || !currentCard) return null;
    const total = roomState.season_time_total || 0;
    const spent = roomState.season_time_spent;
    return total - spent - currentCard.timecost;
  }, [roomState, currentCard]);

  const turnTimeRemaining = useMemo(() => {
    if (!roomState?.turn_deadline) return null;
    const deadline = new Date(roomState.turn_deadline).getTime();
    return Math.max(0, Math.ceil((deadline - timerNow) / 1000));
  }, [roomState?.turn_deadline, timerNow]);

  const isLastCardOfSeason = useMemo(() => {
    if (remainingTime === null) return false;
    return remainingTime <= 0;
  }, [remainingTime]);

  const seasonRoadmap = useMemo(() => {
    const orderedSeasons = ['Spring', 'Summer', 'Fall', 'Winter'];
    const currentIndex = roomState?.current_season
      ? orderedSeasons.indexOf(roomState.current_season)
      : -1;

    return orderedSeasons.map((season, index) => ({
      season,
      edicts: SEASON_EDICTS[season] || [],
      status: currentIndex === -1
        ? 'upcoming'
        : index < currentIndex
          ? 'past'
          : index === currentIndex
            ? 'current'
            : 'upcoming',
    }));
  }, [roomState?.current_season]);

  useEffect(() => {
    const selfFinalScore = finalScores?.find((score) => score.player_id === playerId);
    if (!selfFinalScore) {
      return;
    }

    setSeasonBreakdowns((previous) => {
      const next = { ...previous };

      for (const season of ['Spring', 'Summer', 'Fall', 'Winter']) {
        const total = selfFinalScore.season_scores?.[season];
        if (typeof total !== 'number') {
          continue;
        }

        const edictScores = Object.fromEntries(
          Object.entries(selfFinalScore.season_edict_scores?.[season] || {}).map(([edict, entry]) => [edict, entry.score]),
        );

        next[season] = {
          total,
          edictScores,
          coins: selfFinalScore.season_coin_scores?.[season] || 0,
          monsterPenalty: selfFinalScore.season_monster_penalties?.[season] || 0,
        };
      }

      return next;
    });
  }, [finalScores, playerId]);

  useEffect(() => {
    window.localStorage.setItem(TILE_SET_STORAGE_KEY, tileSetId);
  }, [tileSetId]);

  useEffect(() => {
    window.localStorage.setItem(DARK_MODE_STORAGE_KEY, String(darkMode));
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const clearRuinsRevealTimer = useCallback(() => {
    if (ruinsRevealTimerRef.current) {
      clearTimeout(ruinsRevealTimerRef.current);
      ruinsRevealTimerRef.current = null;
    }
  }, []);

  const clearSeasonTransitionTimer = useCallback(() => {
    if (seasonTransitionTimerRef.current) {
      clearTimeout(seasonTransitionTimerRef.current);
      seasonTransitionTimerRef.current = null;
    }
  }, []);

  const clearSeasonStartBannerTimer = useCallback(() => {
    if (seasonStartBannerTimerRef.current) {
      clearTimeout(seasonStartBannerTimerRef.current);
      seasonStartBannerTimerRef.current = null;
    }
  }, []);

  const clearCardRevealTimer = useCallback(() => {
    if (cardRevealTimerRef.current) {
      clearTimeout(cardRevealTimerRef.current);
      cardRevealTimerRef.current = null;
    }
  }, []);

  const getCardKey = useCallback((card: ExploreCard | null) => {
    if (!card) {
      return null;
    }
    return `${card.name}::${card.image_path}::${card.timecost}`;
  }, []);

  const stopRuinsReveal = useCallback(() => {
    clearRuinsRevealTimer();
    ruinsRevealCardKeyRef.current = null;
    setShowRuinsReveal(false);
  }, [clearRuinsRevealTimer]);

  const triggerRuinsReveal = useCallback((card: ExploreCard) => {
    clearRuinsRevealTimer();
    ruinsRevealCardKeyRef.current = getCardKey(card);
    setShowRuinsReveal(true);
    ruinsRevealTimerRef.current = setTimeout(() => {
      setShowRuinsReveal(false);
      ruinsRevealCardKeyRef.current = null;
      ruinsRevealTimerRef.current = null;
    }, 2000);
  }, [clearRuinsRevealTimer, getCardKey]);

  // Redirect if no player info — go to join page if we know the session, otherwise home
  useEffect(() => {
    if (!playerId || !username || !token) {
      if (sessionCode) {
        navigate(`/join/${sessionCode.toUpperCase()}${inviteKey ? `?key=${encodeURIComponent(inviteKey)}` : ''}`, { replace: true });
      } else {
        navigate('/');
      }
    }
  }, [playerId, username, sessionCode, inviteKey, navigate]);

  useEffect(() => () => {
    stopRuinsReveal();
    clearCardRevealTimer();
    clearSeasonStartBannerTimer();
    clearSeasonTransitionTimer();
  }, [clearCardRevealTimer, clearSeasonStartBannerTimer, clearSeasonTransitionTimer, stopRuinsReveal]);

  const triggerCardRevealPopup = useCallback((card: ExploreCard) => {
    clearCardRevealTimer();
    setLockedPopupCard(card);
    cardRevealTimerRef.current = window.setTimeout(() => {
      setLockedPopupCard(null);
      cardRevealTimerRef.current = null;
    }, 2000);
  }, [clearCardRevealTimer]);

  useEffect(() => {
    if (!sessionCode) return;
    if (!playerSessionCode) {
      navigate(`/join/${sessionCode.toUpperCase()}${inviteKey ? `?key=${encodeURIComponent(inviteKey)}` : ''}`, { replace: true });
      return;
    }
    if (playerSessionCode !== sessionCode.toUpperCase()) {
      navigate(`/join/${sessionCode.toUpperCase()}${inviteKey ? `?key=${encodeURIComponent(inviteKey)}` : ''}`, { replace: true });
    }
  }, [sessionCode, playerSessionCode, inviteKey, navigate]);

  useEffect(() => {
    const interval = window.setInterval(() => setTimerNow(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!sessionCode || hasDetailedFinalScores) return;

    const interval = window.setInterval(async () => {
      try {
        const detail = await getSessionDetail(sessionCode.toUpperCase(), inviteKey);
        if (detail.status !== 'completed') {
          return;
        }

        const nextReplayData = (detail.replay || null) as ReplayData | null;
        const resolvedFinalScores = buildFinalScoresWithSeasonBoards(buildFinalScoresFromSessionDetail(detail), nextReplayData);
        const normalizedScoringCards = normalizeScoringCards(detail.scoring_cards);

        setRoomState((prev) => ({
          session_code: detail.session_code,
          name: detail.name,
          status: detail.status as RoomState['status'],
          player_count: detail.player_count,
          max_players: detail.max_players,
          players: detail.participants.map((participant) => ({
            player_id: participant.id,
            username: participant.username,
            is_host: participant.is_host,
            ready: false,
            points: participant.final_score ?? participant.coins,
          })),
          current_season: prev?.current_season ?? null,
          season_time_spent: prev?.season_time_spent ?? 0,
          season_time_total: prev?.season_time_total ?? null,
          scoring_cards: normalizedScoringCards ?? prev?.scoring_cards ?? null,
          active_edicts: prev?.active_edicts ?? null,
          current_card: prev?.current_card ?? null,
          require_ruins_placement: prev?.require_ruins_placement ?? false,
          turn_deadline: prev?.turn_deadline ?? null,
          turn_time_limit_seconds: prev?.turn_time_limit_seconds ?? 0,
          final_scores: resolvedFinalScores,
          replay: nextReplayData,
        }));

        setReplayData(nextReplayData);

        if (resolvedFinalScores && resolvedFinalScores.length > 0) {
          setFinalScores(resolvedFinalScores);
        } else if (detail.status === 'completed') {
          const fallback = buildFallbackFinalScores({
            session_code: detail.session_code,
            name: detail.name,
            status: 'completed',
            player_count: detail.player_count,
            max_players: detail.max_players,
            players: detail.participants.map((participant) => ({
              player_id: participant.id,
              username: participant.username,
              is_host: participant.is_host,
              ready: false,
              points: participant.final_score ?? participant.coins,
            })),
            current_season: null,
            season_time_spent: 0,
            season_time_total: null,
            scoring_cards: normalizedScoringCards,
            active_edicts: null,
            current_card: null,
            require_ruins_placement: false,
            turn_deadline: null,
            turn_time_limit_seconds: 0,
            final_scores: null,
            replay: nextReplayData,
          });
          if (fallback) {
            setFinalScores((previous) => previous ?? fallback);
          }
        }
      } catch {
        // Ignore transient polling errors
      }
    }, 2000);

    return () => window.clearInterval(interval);
  }, [sessionCode, hasDetailedFinalScores]);

  // Apply card with 1x1 fallback logic
  const applyCard = (card: ExploreCard, ruinsRequired: boolean, currentBoard: number[][]) => {
    setCurrentCard(card);
    let shapes = card.shapes as [number, number][][];

    // Check if ruins placement is possible
    const ruinsPossible = ruinsRequired ? isRuinsPlacementPossible(currentBoard, shapes) : false;

    // 1x1 fallback: if no shape fits anywhere, replace with single tile
    const effectiveRuins = ruinsRequired && ruinsPossible;
    if (!doesAnyShapeFit(currentBoard, shapes, effectiveRuins)) {
      shapes = [[[0, 0]]];
      // Update the card shapes for display
      card = { ...card, shapes: [[[0, 0]]], coins: [0] };
      setCurrentCard(card);
    }

    setSelectedShape(shapes[0]);
    setSelectedTileType(card.types[0] as TileType);
    setSelectedShapeIndex(0);
    setSelectedTypeIndex(0);
    setRequireRuins(ruinsRequired);
    setHasPlaced(false);
    setHoverPosition([5, 5]);
  };

  // WebSocket handlers
  const handleRoomState = useCallback((state: RoomState, boardState?: BoardState, serverHasPlaced?: boolean, nextPlacementTarget?: PlacementTarget) => {
    setRoomState(state);

    if (state.status === 'completed') {
      setPlacementTarget(null);
      stopRuinsReveal();
      setReplayData(state.replay || null);
      if (state.final_scores && state.final_scores.length > 0) {
        setFinalScores(buildFinalScoresWithSeasonBoards(state.final_scores, state.replay));
      } else {
        const fallback = buildFallbackFinalScores(state);
        if (fallback) {
          setFinalScores((previous) => previous ?? fallback);
        }
      }
      return;
    }

    const hasServerPlacementState = typeof serverHasPlaced === 'boolean';
    setPlacementTarget(nextPlacementTarget || null);
    
    // Restore board state if provided (reconnection to in-progress game)
    if (boardState) {
      if (viewingPlayerId) {
        // Save own board update silently while observing
        setSavedOwnBoard(boardState.grid);
        setSavedOwnCoins(boardState.coins);
      } else {
        setBoard(boardState.grid);
        setCoins(boardState.coins);
      }
      if (hasServerPlacementState) {
        setHasPlaced(serverHasPlaced);
      }
    }
    
    if (state.current_card) {
      const card = state.current_card;
      if (boardState) {
        applyCard(card, state.require_ruins_placement, boardState.grid);
      } else {
        setCurrentCard(card);
        setSelectedShape(card.shapes[0] as [number, number][]);
        setSelectedTileType(card.types[0] as TileType);
        setSelectedShapeIndex(0);
        setSelectedTypeIndex(0);
        setRequireRuins(state.require_ruins_placement);
      }
      if (hasServerPlacementState) {
        setHasPlaced(serverHasPlaced);
      }
    }

    const currentStateCardKey = getCardKey(state.current_card);
    const isRevealForCurrentCard = !!(
      state.require_ruins_placement
      && currentStateCardKey
      && ruinsRevealCardKeyRef.current === currentStateCardKey
    );

    if (!isRevealForCurrentCard) {
      stopRuinsReveal();
    }
  }, [buildFallbackFinalScores, stopRuinsReveal, viewingPlayerId]);

  const handleBoardUpdate = useCallback((boardState: BoardState) => {
    // If observing another player's board, save own board update silently
    if (viewingPlayerId) {
      setSavedOwnBoard(boardState.grid);
      setSavedOwnCoins(boardState.coins);
    } else {
      setBoard(boardState.grid);
      setCoins(boardState.coins);
    }
    setHasPlaced(true);
  }, [viewingPlayerId]);

  const handleNewCard = useCallback((card: ExploreCard, ruinsRequired: boolean) => {
    // Exit observer mode when a new card arrives so the player can place
    if (viewingPlayerId && savedOwnBoard) {
      setBoard(savedOwnBoard);
      if (savedOwnCoins !== null) setCoins(savedOwnCoins);
      setViewingPlayerId(null);
      setViewingPlayerName(null);
      setSavedOwnBoard(null);
      setSavedOwnCoins(null);
      setObservedSeasonBreakdowns({});
      setObservedCoins(0);
    }
    // Use latest board state for fallback check
    setBoard(prev => {
      applyCard(card, ruinsRequired, prev);
      return prev;
    });
    if (card.is_ambush) {
      triggerCardRevealPopup(card);
    }
    if (ruinsRequired) {
      triggerRuinsReveal(card);
      // Show a ruins placeholder card in the popup
      triggerCardRevealPopup({ name: 'Ruins', image_path: '', timecost: 0, types: [], shapes: [], coins: [], is_ambush: false } as ExploreCard);
    } else {
      stopRuinsReveal();
    }
  }, [stopRuinsReveal, triggerCardRevealPopup, triggerRuinsReveal, viewingPlayerId, savedOwnBoard, savedOwnCoins]);

  const handleSeasonEnd = useCallback((data: SeasonEndData) => {
    setHasPlaced(false);
    const selfScore = data.player_scores[playerId];
    if (selfScore) {
      setSeasonBreakdowns((previous) => ({
        ...previous,
        [data.completed_season]: {
          total: selfScore.season_score,
          edictScores: Object.fromEntries(
            Object.entries(selfScore.edict_scores || {}).map(([edict, entry]) => [edict, entry.score]),
          ),
          coins: selfScore.coins,
          monsterPenalty: selfScore.monster_penalty || 0,
        },
      }));

      clearSeasonTransitionTimer();
      clearSeasonStartBannerTimer();
      setSeasonStartBanner(null);
      setSeasonTransition({
        completedSeason: data.completed_season,
        nextSeason: data.next_season,
        total: selfScore.season_score,
        coins: selfScore.coins,
        monsterPenalty: selfScore.monster_penalty || 0,
        edictScores: Object.fromEntries(
          Object.entries(selfScore.edict_scores || {}).map(([edict, entry]) => [edict, entry.score]),
        ),
      });
      seasonTransitionTimerRef.current = window.setTimeout(() => {
        setSeasonTransition(null);
        seasonTransitionTimerRef.current = null;
        setSeasonStartBanner({
          season: data.next_season,
          edicts: data.next_season_edicts,
        });
        seasonStartBannerTimerRef.current = window.setTimeout(() => {
          setSeasonStartBanner(null);
          seasonStartBannerTimerRef.current = null;
        }, 2800);
      }, 5000);
    }
    // Update room state with new season info
    setRoomState(prev => prev ? {
      ...prev,
      players: prev.players.map((player) => {
        const playerSeason = data.player_scores[player.player_id];
        if (!playerSeason) {
          return player;
        }

        return {
          ...player,
          season_scores: {
            ...(player.season_scores || {}),
            [data.completed_season]: playerSeason.season_score,
          },
          points: playerSeason.total_so_far,
        };
      }),
      current_season: data.next_season,
      season_time_spent: 0,
      season_time_total: prev.season_time_total,
      active_edicts: data.next_season_edicts,
    } : null);
  }, [clearSeasonStartBannerTimer, clearSeasonTransitionTimer, playerId]);

  const handleGameEnd = useCallback((scores: PlayerScore[], replay?: ReplayData | null) => {
    stopRuinsReveal();
    setPlacementTarget(null);
    setReplayData(replay || null);
    if (scores && scores.length > 0) {
      setFinalScores(buildFinalScoresWithSeasonBoards(scores, replay));
    }
    setCurrentCard(null);
    setRoomState((prev) => prev ? {
      ...prev,
      status: 'completed',
      final_scores: buildFinalScoresWithSeasonBoards(scores, replay),
      replay: replay || null,
    } : prev);
    // Game is over — clear the persistent reconnect credential so stale data
    // doesn't carry over into the next game.
    localStorage.removeItem('cartographers_reconnect');
    // Note: sessionStorage is intentionally kept so the endgame screen can
    // render (playerId/username are read from it). It will expire with the tab.
  }, [stopRuinsReveal]);

  const handlePlayerJoined = useCallback((player: Player) => {
    setRoomState(prev => prev ? {
      ...prev,
      players: prev.players.some(existing => existing.player_id === player.player_id)
        ? prev.players.map(existing => existing.player_id === player.player_id ? { ...existing, ...player } : existing)
        : [...prev.players, player],
      player_count: prev.players.some(existing => existing.player_id === player.player_id)
        ? prev.player_count
        : prev.player_count + 1,
    } : null);
  }, []);

  const handlePlayerLeft = useCallback((leftPlayerId: number) => {
    setRoomState(prev => prev ? {
      ...prev,
      players: prev.players.filter(p => p.player_id !== leftPlayerId),
      player_count: prev.player_count - 1,
    } : null);
  }, []);

  const handlePlayerReady = useCallback((readyPlayerId: number) => {
    setRoomState(prev => prev ? {
      ...prev,
      players: prev.players.map(p => 
        p.player_id === readyPlayerId ? { ...p, ready: true } : p
      ),
    } : null);
  }, []);

  const handleError = useCallback((message: string) => {
    setError(message);
    setTimeout(() => setError(''), 5000);
  }, []);

  const handleSessionTerminated = useCallback(() => {
    localStorage.removeItem('cartographers_reconnect');
    // Don't clear sessionStorage here — the error message needs to stay visible.
    // The user will be redirected when they navigate away or the tab is closed.
  }, []);

  const handleAutoPlaced = useCallback(() => {
    setAutoPlacedNotice('Time ran out. A random valid placement was made for you.');
    setTimeout(() => setAutoPlacedNotice(''), 5000);
  }, []);

  const handleBoardView = useCallback((data: {
    targetPlayerId: number;
    targetUsername: string;
    board: number[][];
    coins: number;
    seasonScores: Record<string, number>;
    seasonEdictScores: Record<string, Record<string, { score: number }>>;
    seasonMonsterPenalties: Record<string, number>;
    seasonCoinScores: Record<string, number>;
  }) => {
    setViewingPlayerId(data.targetPlayerId);
    setViewingPlayerName(data.targetUsername);
    // Save own board if not already saved
    setSavedOwnBoard(prev => prev ?? board);
    setSavedOwnCoins(prev => prev ?? coins);
    setBoard(data.board);
    setObservedCoins(data.coins);

    // Build season breakdowns for the observed player
    const breakdowns: typeof observedSeasonBreakdowns = {};
    for (const [season, total] of Object.entries(data.seasonScores)) {
      const edictScores = Object.fromEntries(
        Object.entries(data.seasonEdictScores[season] || {}).map(([edict, entry]) => [edict, entry.score]),
      );
      breakdowns[season] = {
        total,
        edictScores,
        coins: data.seasonCoinScores[season] || 0,
        monsterPenalty: data.seasonMonsterPenalties[season] || 0,
      };
    }
    setObservedSeasonBreakdowns(breakdowns);
  }, [board, coins]);

  const exitObserverMode = useCallback(() => {
    if (savedOwnBoard) {
      setBoard(savedOwnBoard);
    }
    if (savedOwnCoins !== null) {
      setCoins(savedOwnCoins);
    }
    setViewingPlayerId(null);
    setViewingPlayerName(null);
    setSavedOwnBoard(null);
    setSavedOwnCoins(null);
    setObservedSeasonBreakdowns({});
    setObservedCoins(0);
  }, [savedOwnBoard, savedOwnCoins]);

  const showSoloAmbushReveal = Boolean(roomState?.player_count === 1 && currentCard?.is_ambush);
  const isObserving = viewingPlayerId !== null;
  const cardInteractionLocked = hasPlaced || showRuinsReveal || showSoloAmbushReveal || isObserving;
  const placementStatusLabel = placementTarget?.is_ambush
    ? (placementTarget.is_self
      ? 'Monster ambush on your map'
      : `Place the monster on ${placementTarget.username}'s map`)
    : null;

  // Connect to WebSocket
  const { isConnected, isHost, startGame, placeShape, requestBoard } = useGameWebSocket({
    sessionCode: sessionCode!,
    playerId,
    username,
    token,
    onRoomState: handleRoomState,
    onBoardUpdate: handleBoardUpdate,
    onNewCard: handleNewCard,
    onSeasonEnd: handleSeasonEnd,
    onGameEnd: handleGameEnd,
    onPlayerJoined: handlePlayerJoined,
    onPlayerLeft: handlePlayerLeft,
    onPlayerReady: handlePlayerReady,
    onError: handleError,
    onSessionTerminated: handleSessionTerminated,
    onAutoPlaced: handleAutoPlaced,
    onBoardView: handleBoardView,
  });

  useEffect(() => {
    if (!isHost || roomState?.status !== 'waiting' || !shareUrl) {
      return;
    }

    if (autoCopiedShareUrlRef.current === shareUrl) {
      return;
    }

    autoCopiedShareUrlRef.current = shareUrl;
    void copyShareUrl();
  }, [copyShareUrl, isHost, roomState?.status, shareUrl]);

  // Shape handlers
  const handleRotate = useCallback((clockwise: boolean) => {
    setSelectedShape(prev => {
      const rotated = rotateShape(prev, clockwise);
      return isShapeOutOfBounds(hoverPosition, rotated) ? prev : rotated;
    });
  }, [hoverPosition]);

  const handleFlip = useCallback(() => {
    setSelectedShape(prev => {
      const flipped = flipShape(prev);
      return isShapeOutOfBounds(hoverPosition, flipped) ? prev : flipped;
    });
  }, [hoverPosition]);

  const handlePositionChange = useCallback((position: [number, number]) => {
    setHoverPosition(prev => (
      isShapeOutOfBounds(position, selectedShape) ? prev : position
    ));
  }, [selectedShape]);

  const handleShapeChange = useCallback((index: number) => {
    if (currentCard) {
      const nextShape = currentCard.shapes[index] as [number, number][];
      if (isShapeOutOfBounds(hoverPosition, nextShape)) {
        return;
      }
      setSelectedShapeIndex(index);
      setSelectedShape(nextShape);
    }
  }, [currentCard, hoverPosition]);

  const handleTypeChange = useCallback((index: number) => {
    if (currentCard) {
      setSelectedTypeIndex(index);
      setSelectedTileType(currentCard.types[index] as TileType);
    }
  }, [currentCard]);

  const handleCycleVariant = useCallback(() => {
    if (!currentCard || cardInteractionLocked) {
      return;
    }

    if (currentCard.types.length > 1) {
      const nextTypeIndex = (selectedTypeIndex + 1) % currentCard.types.length;
      setSelectedTypeIndex(nextTypeIndex);
      setSelectedTileType(currentCard.types[nextTypeIndex] as TileType);
      return;
    }

    if (currentCard.shapes.length > 1) {
      const nextShapeIndex = (selectedShapeIndex + 1) % currentCard.shapes.length;
      const nextShape = currentCard.shapes[nextShapeIndex] as [number, number][];
      if (isShapeOutOfBounds(hoverPosition, nextShape)) {
        return;
      }
      setSelectedShapeIndex(nextShapeIndex);
      setSelectedShape(nextShape);
    }
  }, [cardInteractionLocked, currentCard, hoverPosition, selectedShapeIndex, selectedTypeIndex]);

  const handlePlace = useCallback(() => {
    if (currentCard && !hasPlaced) {
      placeShape(selectedShape, hoverPosition, selectedTileType, selectedShapeIndex);
    }
  }, [currentCard, hasPlaced, placeShape, selectedShape, hoverPosition, selectedTileType, selectedShapeIndex]);

  // Keyboard shortcut for type/shape switching
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      
      if (e.key.toLowerCase() === 't' && currentCard) {
        if (currentCard.types.length > 1) {
          const nextIndex = (selectedTypeIndex + 1) % currentCard.types.length;
          handleTypeChange(nextIndex);
        } else if (currentCard.shapes.length > 1) {
          const nextIndex = (selectedShapeIndex + 1) % currentCard.shapes.length;
          handleShapeChange(nextIndex);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentCard, selectedTypeIndex, selectedShapeIndex, handleTypeChange, handleShapeChange]);

  const displayedFinalScores = finalScores && finalScores.length > 0 ? finalScores : null;

  // Render loading state
  if (!roomState) {
    return (
      <div style={{ textAlign: 'center', padding: '50px' }}>
        <h2>Connecting to game...</h2>
        {!isConnected && <p>Establishing connection...</p>}
      </div>
    );
  }

  // Render final scores
  if (displayedFinalScores) {
    return (
      <div style={{ maxWidth: '980px', margin: '30px auto', padding: '20px' }}>
        <ReplaySummaryView
          heading="Game Over!"
          finalScores={displayedFinalScores}
          replayData={replayData}
          scoringCards={roomState.scoring_cards || null}
        />
      </div>
    );
  }

  if (roomState.status === 'completed' && !displayedFinalScores) {
    return (
      <div style={{ textAlign: 'center', padding: '50px' }}>
        <h2>Final results are loading...</h2>
        <p style={{ color: '#666' }}>Waiting for final boards and score breakdown from the server.</p>
      </div>
    );
  }

  // Render waiting room
  if (roomState.status === 'waiting') {
    return (
      <div style={{ maxWidth: '600px', margin: '50px auto', padding: '20px' }}>
        <h1 style={{ textAlign: 'center', color: '#2c5530' }}>
          {roomState.name || 'Game Lobby'}
        </h1>
        
        <div style={{
          backgroundColor: '#e8f5e9',
          padding: '20px',
          borderRadius: '10px',
          marginBottom: '20px',
          textAlign: 'center',
        }}>
          <h3 style={{ margin: '0 0 10px 0' }}>Session Code</h3>
          <div style={{
            fontSize: '36px',
            fontFamily: 'monospace',
            letterSpacing: '5px',
            fontWeight: 'bold',
          }}>
            {sessionCode}
          </div>
          <p style={{ margin: '10px 0 0', color: '#666' }}>
            Share this code with your friends!
          </p>
          {shareNotice && (
            <p style={{ margin: '10px 0 0', color: '#2c5530', fontSize: '14px' }}>
              {shareNotice}
            </p>
          )}
          <button
            onClick={() => {
              void copyShareUrl();
            }}
            style={{
              marginTop: '10px',
              padding: '8px 16px',
              backgroundColor: '#2196f3',
              color: 'white',
              border: 'none',
              borderRadius: '5px',
              cursor: 'pointer',
            }}
          >
            {shareCopied ? 'Copied!' : 'Copy Join Link'}
          </button>
        </div>

        <PlayerList players={roomState.players} currentPlayerId={playerId} />

        {isHost && (
          <button
            onClick={startGame}
            disabled={roomState.player_count < 1}
            style={{
              marginTop: '20px',
              padding: '15px 30px',
              fontSize: '18px',
              backgroundColor: roomState.player_count >= 1 ? '#27ae60' : '#ccc',
              color: 'white',
              border: 'none',
              borderRadius: '5px',
              cursor: roomState.player_count >= 1 ? 'pointer' : 'not-allowed',
              display: 'block',
              width: '100%',
            }}
          >
            Start Game
          </button>
        )}

        {!isHost && (
          <p style={{ textAlign: 'center', color: '#666', marginTop: '20px' }}>
            Waiting for host to start the game...
          </p>
        )}
      </div>
    );
  }

  // Get current player info for the footer
  const currentPlayer = roomState.players.find(p => p.player_id === playerId);
  const otherPlayers = roomState.players.filter(p => p.player_id !== playerId);

  // Get scoring card info for edicts display
  const scoringCardEntries = roomState.scoring_cards
    ? Object.entries(roomState.scoring_cards).map(([edict, cardInfo]) => ({
        edict,
        info: cardInfo as ScoringCardInfo,
        isActive: activeEdicts.includes(edict),
      }))
    : [];

  // Determine season label for display
  const seasonLabel = roomState.current_season
    ? `${roomState.current_season} (${activeEdicts.join('/')})`
    : '--';

  // Threshold display
  const thresholdDisplay = roomState.season_time_total
    ? `${roomState.season_time_spent} / ${roomState.season_time_total}`
    : '--';

  // Render game
  return (
    <div className={`font-body overflow-hidden ${darkMode ? 'bg-[#3a2a1a] text-[#e8e0d0]' : 'bg-background text-on-background'}`}>
      {/* Card popup overlays */}
      {lockedPopupCard && (
        <CardPopup
          onClose={() => setLockedPopupCard(null)}
          dismissible={false}
          scale={2}
        >
          <RenderedCard
            card={lockedPopupCard}
            selectedShapeIndex={0}
            selectedTypeIndex={0}
            onShapeChange={() => {}}
            onTypeChange={() => {}}
          />
        </CardPopup>
      )}
      {popupCard && !lockedPopupCard && (
        <CardPopup onClose={() => setPopupCard(null)}>
          <RenderedCard
            card={popupCard}
            selectedShapeIndex={0}
            selectedTypeIndex={0}
            onShapeChange={() => {}}
            onTypeChange={() => {}}
          />
        </CardPopup>
      )}
      {popupScoringCard && (
        <div
          onClick={() => setPopupScoringCard(null)}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            cursor: 'pointer',
          }}
        >
          <div style={{ transform: 'scale(2)' }} onClick={(e) => e.stopPropagation()}>
            <RenderedScoringCard name={popupScoringCard} isActive={true} tileSetId={tileSetId} />
          </div>
        </div>
      )}

      {/* Season transition overlay */}
      {seasonTransition && (
        <div className="game-season-transition-overlay">
          <div className={`game-season-transition-card ${getSeasonThemeClass(seasonTransition.nextSeason)}`}>
            <div className="game-season-transition-kicker">Season Complete</div>
            <h2 className="game-season-transition-title">
              {seasonTransition.completedSeason} to {seasonTransition.nextSeason}
            </h2>
            <p className="game-season-transition-subtitle">
              Your map is scored and the next season begins.
            </p>
            <div className="game-season-transition-grid">
              {Object.entries(seasonTransition.edictScores).map(([edict, score]) => (
                <div key={edict} className="game-season-transition-pill">
                  <span>{edict}</span>
                  <strong>{score}</strong>
                </div>
              ))}
            </div>
            <div className="game-season-transition-summary">
              <div className="game-season-transition-stat game-season-transition-stat-gold">
                <span><CoinIcon size={18} /> {seasonTransition.coins}</span>
              </div>
              <div className="game-season-transition-stat game-season-transition-stat-monster">
                <span>😈 -{seasonTransition.monsterPenalty}</span>
              </div>
              <div className="game-season-transition-total">
                <span>Season total</span>
                <strong>{seasonTransition.total}</strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Season start banner */}
      {seasonStartBanner && (
        <div className={`game-season-start-banner ${getSeasonThemeClass(seasonStartBanner.season)}`}>
          <div className="game-season-start-kicker">New Season</div>
          <div className="game-season-start-title">{seasonStartBanner.season} Begins</div>
          <div className="game-season-start-edicts">
            {seasonStartBanner.edicts.map((edict) => (
              <span key={edict} className="game-chip game-season-start-chip">
                {edict}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Main Content Area — no sidebar, full width */}
      <main className="flex flex-col min-h-screen relative">
        <div className="grainy-bg absolute inset-0"></div>

        {/* Top AppBar */}
        <header className={`sticky top-0 left-0 right-0 flex justify-between items-center px-8 h-14 z-50 backdrop-blur-md shadow-sm ${darkMode ? 'bg-[#2e1f12]/80 border-b-2 border-[#5a4a3a]/30' : 'bg-surface/70 border-b-2 border-primary/10'}`}>
          <div className="flex items-center gap-4">
            <span className="text-xl font-headline italic text-primary">Cartographers</span>
            <span className="text-sm text-secondary font-body">{roomState.name || ''}</span>
            {placementStatusLabel && (
              <span className="bg-tertiary-fixed text-on-tertiary-fixed text-xs font-bold px-3 py-1 rounded-full">
                {placementStatusLabel}
              </span>
            )}
          </div>
          <div className="flex items-center gap-5">
            <label className="flex items-center gap-2 text-xs font-label font-bold text-secondary">
              <span className="material-symbols-outlined text-base">palette</span>
              <select
                className="bg-transparent text-primary dark:text-primary-fixed text-xs font-bold border-none focus:ring-0 cursor-pointer p-0"
                value={tileSetId}
                onChange={(event) => setTileSetId(event.target.value as TileSetId)}
              >
                {TILE_SET_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>{option.label}</option>
                ))}
              </select>
            </label>
            <button
              className="flex items-center gap-1 text-xs font-label font-bold text-secondary cursor-pointer"
              onClick={() => setDarkMode(d => !d)}
              title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              <span className="material-symbols-outlined text-base">
                {darkMode ? 'light_mode' : 'dark_mode'}
              </span>
            </button>
            <div className="relative">
              <span
                className="material-symbols-outlined text-secondary hover:text-tertiary cursor-pointer"
                onClick={() => setShowControls(p => !p)}
              >help_outline</span>
              {showControls && (
                <div className="absolute top-10 right-0 w-72 p-4 bg-surface border border-outline-variant rounded-lg shadow-xl z-50">
                  <div className="font-bold text-sm text-primary mb-3">Board Controls</div>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between"><strong>Move</strong><span className="text-secondary">WASD</span></div>
                    <div className="flex justify-between"><strong>Rotate</strong><span className="text-secondary">Q / R / scroll</span></div>
                    <div className="flex justify-between"><strong>Flip</strong><span className="text-secondary">F / middle-click</span></div>
                    <div className="flex justify-between"><strong>Switch tile/shape</strong><span className="text-secondary">T</span></div>
                    <div className="flex justify-between"><strong>Place</strong><span className="text-secondary">Click / E / Enter</span></div>
                  </div>
                </div>
              )}
            </div>
            <span className="bg-primary text-on-primary px-3 py-1 rounded-full font-mono text-xs font-bold tracking-widest">
              {roomState.session_code}
            </span>
          </div>
        </header>

        {/* Scoring Cards Row (edicts as rendered SVG cards at the top) */}
        {scoringCardEntries.length > 0 && (
          <div className="mt-14 px-6 pt-4 pb-2 flex justify-center gap-5 z-10 relative">
            {scoringCardEntries.map(({ edict, info, isActive }) => (
              <div key={edict} className="text-center">
                <RenderedScoringCard name={info.name} isActive={isActive} tileSetId={tileSetId} onClick={() => setPopupScoringCard(info.name)} />
                <div className="mt-1.5 text-xs">
                  <span className={`font-bold ${isActive ? 'text-primary' : 'text-secondary'}`}>{edict}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Game Interface Grid */}
        <div className={`${scoringCardEntries.length > 0 ? '' : 'mt-14'} px-6 py-4 flex gap-6 justify-center max-w-[1400px] mx-auto`}>

          {/* Left Sidebar: Session Info & Season Scores */}
          <div className="w-72 flex flex-col gap-4 overflow-y-auto pr-2 flex-shrink-0">
            {/* Session Stats */}
            <section className={`p-4 rounded-lg shadow-sm border-b-2 ${darkMode ? 'bg-[#4a3828] border-[#5a4a3a]/30' : 'bg-surface-container-highest border-outline-variant/30'}`}
              style={isObserving ? { borderColor: '#b8956a', borderWidth: '2px', borderStyle: 'solid' } : undefined}
            >
              <h2 className={`font-headline text-lg font-bold italic mb-3 ${darkMode ? 'text-[#e8e0d0]' : 'text-primary'}`}>
                {isObserving ? `${viewingPlayerName}'s Kingdom` : 'Your Kingdom'}
              </h2>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between items-center">
                  <span className={`text-xs font-label uppercase font-semibold ${darkMode ? 'text-[#c8bea8]' : 'text-on-surface'}`}>Season</span>
                  <span className={`font-bold ${darkMode ? 'text-[#e8e0d0]' : 'text-on-surface'}`}>{seasonLabel}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className={`text-xs font-label uppercase font-semibold ${darkMode ? 'text-[#c8bea8]' : 'text-on-surface'}`}>Time</span>
                  <span className={`font-bold ${darkMode ? 'text-[#e8e0d0]' : 'text-on-surface'}`}>{thresholdDisplay}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className={`text-xs font-label uppercase font-semibold flex items-center gap-1 ${darkMode ? 'text-[#c8bea8]' : 'text-on-surface'}`}>Coins <CoinIcon size={12} /></span>
                  <span className={`font-bold ${darkMode ? 'text-[#e8e0d0]' : 'text-on-surface'}`}>{isObserving ? observedCoins : coins}</span>
                </div>
                {turnTimeRemaining !== null && (
                  <div className="flex justify-between items-center">
                    <span className={`text-xs font-label uppercase font-semibold ${darkMode ? 'text-[#c8bea8]' : 'text-secondary'}`}>Round Timer</span>
                    <span className={`font-bold ${turnTimeRemaining <= 10 ? 'text-error' : darkMode ? 'text-[#adcfb3]' : 'text-primary'}`}>
                      {turnTimeRemaining}s
                    </span>
                  </div>
                )}
                {isLastCardOfSeason && (
                  <div className="bg-error-container text-on-error-container text-[10px] font-bold px-2 py-1 rounded text-center mt-1">
                    Last card of the season!
                  </div>
                )}
              </div>
            </section>

            {/* Season Scores — full breakdown per season */}
            <section className="flex-1 flex flex-col gap-2">
              <h3 className={`font-label uppercase text-[10px] tracking-[0.2em] font-bold px-1 ${darkMode ? 'text-[#c8bea8]' : 'text-secondary'}`}>Season Scores</h3>
              {seasonRoadmap.map(({ season, edicts, status }) => {
                const isCurrent = status === 'current';
                const isPast = status === 'past';
                const activeBreakdowns = isObserving ? observedSeasonBreakdowns : seasonBreakdowns;
                const breakdown = activeBreakdowns[season];

                return (
                  <div
                    key={season}
                    className={`p-3 rounded-lg text-xs ${
                      isCurrent
                        ? darkMode ? 'bg-[#5a4a3a]/40 border border-[#8a7560]/30' : 'bg-primary-fixed/20 border border-primary/20'
                        : isPast
                          ? darkMode ? 'bg-[#4a3828]/60' : 'bg-surface-container-high/60'
                          : darkMode ? 'bg-[#3a2a1a]/40 opacity-60' : 'bg-surface-container-low/40 opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className={`font-headline font-bold text-sm ${isCurrent ? (darkMode ? 'text-[#adcfb3]' : 'text-primary') : (darkMode ? 'text-[#e8e0d0]' : 'text-on-surface-variant')}`}>
                        {season}
                      </span>
                      <span className={`text-[10px] uppercase ${darkMode ? 'text-[#c8bea8]' : 'text-secondary'}`}>{edicts.join(' / ')}</span>
                    </div>
                    {(isPast || isCurrent) && breakdown ? (
                      <div className="space-y-1">
                        {edicts.map((edict) => {
                          const cardName = roomState.scoring_cards?.[edict]
                            ? (roomState.scoring_cards[edict] as ScoringCardInfo).name
                            : edict;
                          return (
                            <div key={edict} className="flex justify-between">
                              <span className={`text-xs ${darkMode ? 'text-[#c8bea8]' : 'text-on-surface-variant'}`}>{cardName}</span>
                              <span className={`font-bold text-xs ${darkMode ? 'text-[#adcfb3]' : 'text-primary'}`}>{breakdown.edictScores[edict] ?? 0}</span>
                            </div>
                          );
                        })}
                        <div className="flex justify-between">
                          <span className={`text-xs flex items-center gap-1 ${darkMode ? 'text-[#c8bea8]' : 'text-on-surface-variant'}`}>Coins <CoinIcon size={10} /></span>
                          <span className={`font-bold text-xs ${darkMode ? 'text-[#adcfb3]' : 'text-primary'}`}>{breakdown.coins}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className={`text-xs ${darkMode ? 'text-[#c8bea8]' : 'text-on-surface-variant'}`}>Monster penalty</span>
                          <span className="font-bold text-xs text-error">-{breakdown.monsterPenalty}</span>
                        </div>
                        <div className={`flex justify-between pt-1 mt-1 border-t ${darkMode ? 'border-[#5a4a3a]/30' : 'border-outline-variant/30'}`}>
                          <span className={`font-bold text-xs ${darkMode ? 'text-[#e8e0d0]' : 'text-on-surface'}`}>Total</span>
                          <span className={`font-bold text-xs ${darkMode ? 'text-[#adcfb3]' : 'text-primary'}`}>{breakdown.total}</span>
                        </div>
                      </div>
                    ) : (
                      <div className={`italic ${darkMode ? 'text-[#c8bea8]' : 'text-on-surface-variant'}`}>
                        {isCurrent ? 'In progress...' : '—'}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          </div>

          {/* Main Map Grid (Parchment) */}
          <div className="flex-1 flex flex-col items-center justify-center min-w-0">
            <div className={`relative p-6 rounded shadow-2xl overflow-hidden ${darkMode ? 'bg-[#4a3828]' : 'bg-surface'}`}>
              <div className="absolute inset-0 parchment-grid opacity-40"></div>

              {/* Status notices above board */}
              {error && (
                <div className="relative z-10 mb-3 px-4 py-2 rounded-lg bg-error-container text-on-error-container text-sm font-bold text-center">
                  {error}
                </div>
              )}
              {autoPlacedNotice && (
                <div className="relative z-10 mb-3 px-4 py-2 rounded-lg bg-tertiary-fixed text-on-tertiary-fixed text-sm font-bold text-center">
                  {autoPlacedNotice}
                </div>
              )}

              <div className="relative" style={isObserving ? { border: '3px solid #b8956a', borderRadius: '4px' } : undefined}>
                {isObserving && (
                  <div
                    className="absolute top-2 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer"
                    style={{
                      backgroundColor: 'rgba(90, 62, 27, 0.88)',
                      color: '#f0e4cf',
                      backdropFilter: 'blur(4px)',
                    }}
                    onClick={exitObserverMode}
                    title="Click to return to your map"
                  >
                    <span className="material-symbols-outlined text-sm">visibility</span>
                    {viewingPlayerName}&apos;s map
                    <span className="material-symbols-outlined text-sm">close</span>
                  </div>
                )}
                <GameBoard
                  board={board}
                  selectedShape={cardInteractionLocked ? [] : selectedShape}
                  selectedTileType={selectedTileType}
                  tileSetId={tileSetId}
                  hoverPosition={hoverPosition}
                  canPlaceTile={!cardInteractionLocked}
                  requireRuins={requireRuins}
                  ruinsPlacementPossible={ruinsPlacementPossible}
                  onPositionChange={handlePositionChange}
                  onPlace={handlePlace}
                  onRotate={handleRotate}
                  onFlip={handleFlip}
                  onCycleVariant={handleCycleVariant}
                />
              </div>

            </div>
          </div>

          {/* Right Sidebar: Current Explore Card */}
          <div className="w-72 flex flex-col gap-4 flex-shrink-0">
            {/* Card Display + Action Controls */}
            <div className="flex-1 overflow-y-auto">
              {currentCard ? (
                <div>
                  <RenderedCard
                    card={currentCard}
                    selectedShapeIndex={selectedShapeIndex}
                    selectedTypeIndex={selectedTypeIndex}
                    placementLocked={cardInteractionLocked}
                    ruinsDrawn={requireRuins}
                    onShapeChange={handleShapeChange}
                    onTypeChange={handleTypeChange}
                  />
                  {/* Action Controls — rotate & flip */}
                  <div style={{ width: 220, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginTop: 8 }}>
              <button
                onClick={() => handleRotate(true)}
                disabled={cardInteractionLocked}
                className="bg-surface-container-high border-b-2 border-outline-variant text-primary p-2 rounded flex flex-col items-center gap-1 hover:bg-surface-container-highest transition-all group disabled:opacity-50"
              >
                <span className="material-symbols-outlined group-active:rotate-90 transition-transform" style={{ fontSize: 18 }}>rotate_right</span>
                <span className="text-[10px] font-label font-bold uppercase">Rotate</span>
              </button>
              <button
                onClick={handleFlip}
                disabled={cardInteractionLocked}
                className="bg-surface-container-high border-b-2 border-outline-variant text-primary p-2 rounded flex flex-col items-center gap-1 hover:bg-surface-container-highest transition-all group disabled:opacity-50"
              >
                <span className="material-symbols-outlined group-active:scale-x-[-1] transition-transform" style={{ fontSize: 18 }}>flip</span>
                <span className="text-[10px] font-label font-bold uppercase">Flip</span>
              </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center text-center gap-3 py-12">
                  <p className="text-sm text-on-surface-variant italic">No active card right now.</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Player Bar — inline below content */}
        <div className="relative z-10 mx-6 mt-4 mb-6 bg-surface-container-high/80 border-t-2 border-primary/10 rounded-lg flex items-center px-6 py-3 gap-4 overflow-x-auto">
          {/* Current player — click to return to own board */}
          {currentPlayer && (
            <div
              onClick={isObserving ? exitObserverMode : undefined}
              className={`flex-shrink-0 flex items-center gap-3 bg-surface-container-highest px-4 py-2 rounded-lg border-l-4 border-primary ${isObserving ? 'cursor-pointer hover:ring-2 hover:ring-primary/40' : ''}`}
            >
              <div className="w-10 h-10 rounded-full bg-primary flex items-center justify-center text-on-primary font-bold text-sm">
                {currentPlayer.username.slice(0, 2).toUpperCase()}
              </div>
              <div>
                <div className="text-xs font-bold text-primary">You ({currentPlayer.username})</div>
                <div className="text-lg font-headline font-bold leading-none">{currentPlayer.points ?? 0} pts</div>
              </div>
              {hasPlaced ? (
                <span className="material-symbols-outlined text-primary ml-2" style={{ fontVariationSettings: "'FILL' 1" }}>task_alt</span>
              ) : (
                <div className="w-2 h-2 rounded-full bg-error ml-2 animate-pulse"></div>
              )}
            </div>
          )}

          {/* Other players — click to observe their board */}
          {otherPlayers.map((player) => (
            <div
              key={player.player_id}
              onClick={() => {
                if (viewingPlayerId === player.player_id) {
                  exitObserverMode();
                } else {
                  requestBoard(player.player_id);
                }
              }}
              className={`flex-shrink-0 flex items-center gap-3 px-4 py-2 rounded-lg border-l-4 cursor-pointer transition-all ${
                viewingPlayerId === player.player_id
                  ? 'bg-tertiary-fixed/30 border-tertiary opacity-100 ring-2 ring-tertiary/40'
                  : 'bg-surface-container border-secondary opacity-80 hover:opacity-100 hover:bg-surface-container-high'
              }`}
            >
              <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm ${
                viewingPlayerId === player.player_id
                  ? 'bg-tertiary text-on-tertiary'
                  : 'bg-secondary text-on-secondary'
              }`}>
                {player.username.slice(0, 2).toUpperCase()}
              </div>
              <div>
                <div className={`text-xs font-bold ${viewingPlayerId === player.player_id ? 'text-tertiary' : 'text-secondary'}`}>
                  {player.username}
                  {viewingPlayerId === player.player_id && (
                    <span className="ml-1 text-[10px] font-label uppercase"> Viewing</span>
                  )}
                </div>
                <div className="text-lg font-headline font-bold leading-none">{player.points ?? 0} pts</div>
              </div>
              {player.ready ? (
                <span className="material-symbols-outlined text-primary ml-2" style={{ fontVariationSettings: "'FILL' 1" }}>task_alt</span>
              ) : (
                <div className="w-2 h-2 rounded-full bg-error ml-2 animate-pulse"></div>
              )}
            </div>
          ))}
        </div>
      </main>

      {/* Connection status indicator */}
      {!isConnected && (
        <div className="fixed right-6 bottom-24 bg-tertiary text-on-tertiary px-5 py-3 rounded-full text-sm font-bold shadow-lg z-50 animate-pulse">
          Reconnecting...
        </div>
      )}
    </div>
  );
}
