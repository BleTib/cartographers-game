export type TileAssetKey = 'playable' | 'water' | 'farm' | 'village' | 'forest' | 'monster' | 'mountain' | 'ruin';

export type TileSetId = 'basic' | 'minimalistic' | 'simple';

export interface TileSetOption {
  id: TileSetId;
  label: string;
  description: string;
}

export interface TileSetAssets {
  playable: string | null;
  water: string | null;
  farm: string | null;
  village: string | null;
  forest: string | null;
  monster: string | null;
  mountain: string | null;
  ruin: string | null;
}

export const TILE_SET_OPTIONS: TileSetOption[] = [
  {
    id: 'basic',
    label: 'Basic',
    description: 'Rendered terrain icons on colored tiles.',
  },
  {
    id: 'minimalistic',
    label: 'Minimalistic',
    description: 'Simple geometric shapes on colored tiles.',
  },
  {
    id: 'simple',
    label: 'Simple',
    description: 'Flat colors only, no icons.',
  },
];

export const DEFAULT_TILE_SET_ID: TileSetId = 'basic';

const TILE_SET_ASSETS: Record<TileSetId, TileSetAssets> = {
  basic: {
    playable: null,
    water: null,
    farm: null,
    village: null,
    forest: null,
    monster: null,
    mountain: null,
    ruin: null,
  },
  minimalistic: {
    playable: null,
    water: null,
    farm: null,
    village: null,
    forest: null,
    monster: null,
    mountain: null,
    ruin: null,
  },
  simple: {
    playable: null,
    water: null,
    farm: null,
    village: null,
    forest: null,
    monster: null,
    mountain: null,
    ruin: null,
  },
};

export function getTileSetAssets(tileSetId: TileSetId): TileSetAssets {
  return TILE_SET_ASSETS[tileSetId];
}
