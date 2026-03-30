/** Game-related types */

import { DEFAULT_TILE_SET_ID, getTileSetAssets } from './tilesets';

export interface Player {
  player_id: number;
  username: string;
  is_host: boolean;
  ready?: boolean;
  season_scores?: Record<string, number>;
  points?: number;
}

export interface ExploreCard {
  name: string;
  image_path: string;
  timecost: number;
  types: string[];
  shapes: [number, number][][];
  coins: number[];
  is_ambush?: boolean;
}

export interface PlacementTarget {
  player_id: number;
  username: string;
  is_self: boolean;
  is_ambush: boolean;
}

export interface ScoringCardInfo {
  name: string;
  image_path: string;
}

export interface RoomState {
  session_code: string;
  name: string | null;
  status: 'waiting' | 'in_progress' | 'completed';
  player_count: number;
  max_players: number;
  players: Player[];
  current_season: string | null;
  season_time_spent: number;
  season_time_total: number | null;
  scoring_cards: Record<string, ScoringCardInfo> | null;
  active_edicts: string[] | null;
  current_card: ExploreCard | null;
  require_ruins_placement: boolean;
  turn_deadline: string | null;
  turn_time_limit_seconds: number;
  final_scores?: PlayerScore[] | null;
  replay?: ReplayData | null;
}

export interface BoardState {
  grid: number[][];
  coins: number;
}

export interface SeasonScore {
  card_name: string;
  score: number;
}

export interface EdictScore {
  card_name: string;
  score: number;
}

export interface SeasonEndPlayerScore {
  username: string;
  season_score: number;
  edict_scores: Record<string, EdictScore>;
  coins: number;
  monster_penalty?: number;
  total_so_far: number;
}

export interface SeasonEndData {
  completed_season: string;
  player_scores: Record<number, SeasonEndPlayerScore>;
  next_season: string;
  next_season_edicts: string[];
}

export interface PlayerScore {
  player_id: number;
  username: string;
  season_scores: Record<string, number>;
  season_edict_scores?: Record<string, Record<string, EdictScore>>;
  season_monster_penalties?: Record<string, number>;
  season_coin_scores?: Record<string, number>;
  coins: number;
  monster_penalty_total?: number;
  total_score: number;
  rank?: number;
  board?: number[][];
  season_end_boards?: Record<string, number[][]>;
}

export interface ReplayPlayerState {
  player_id: number;
  username: string;
  board: number[][];
  coins: number;
  season_scores: Record<string, number>;
  total_points: number;
}

export interface ReplayStep {
  step: number;
  turn: number;
  label: string;
  season: string | null;
  season_time_spent: number;
  season_time_total: number;
  season_time_after: number;
  is_season_end: boolean;
  card: ExploreCard | null;
  players: ReplayPlayerState[];
}

export interface ReplayData {
  steps: ReplayStep[];
  season_end_boards: Record<string, Record<number, number[][]>>;
}

// Tile type constants
export const TILES = {
  empty: 0,
  playable: 1,
  water: 2,
  farm: 3,
  village: 4,
  forest: 5,
  monster: 6,
  mountain: 7,
} as const;

export type TileType = keyof typeof TILES;

// Tile colors for rendering (fallback when images not loaded)
export const TILE_COLORS: Record<number, string> = {
  [TILES.empty]: '#d8c3a5',
  [TILES.playable]: '#d8c3a5',
  [TILES.water]: '#3f78b3',
  [TILES.farm]: '#d1ad33',
  [TILES.village]: '#9f3126',
  [TILES.forest]: '#22884b',
  [TILES.monster]: '#6f3789',
  [TILES.mountain]: '#8a9194',
};

const DEFAULT_TILE_ASSETS = getTileSetAssets(DEFAULT_TILE_SET_ID);

// Tile image paths for the default visual set
export const TILE_IMAGES: Record<number, string> = {
  [TILES.empty]: DEFAULT_TILE_ASSETS.playable || '',
  [TILES.playable]: DEFAULT_TILE_ASSETS.playable || '',
  [TILES.water]: DEFAULT_TILE_ASSETS.water || '',
  [TILES.farm]: DEFAULT_TILE_ASSETS.farm || '',
  [TILES.village]: DEFAULT_TILE_ASSETS.village || '',
  [TILES.forest]: DEFAULT_TILE_ASSETS.forest || '',
  [TILES.monster]: DEFAULT_TILE_ASSETS.monster || '',
  [TILES.mountain]: DEFAULT_TILE_ASSETS.mountain || '',
};

// Board constants
export const BOARD_SIZE = 11;
export const MOUNTAINS: [number, number][] = [[1, 3], [2, 8], [5, 5], [8, 2], [9, 7]];
export const RUINS: [number, number][] = [[1, 5], [2, 1], [2, 9], [8, 1], [8, 9], [9, 5]];

// Season edict mapping
export const SEASON_EDICTS: Record<string, string[]> = {
  'Spring': ['A', 'B'],
  'Summer': ['B', 'C'],
  'Fall': ['C', 'D'],
  'Winter': ['D', 'A'],
};
