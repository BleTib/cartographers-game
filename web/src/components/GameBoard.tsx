/** Game Board Component - Canvas-based rendering with tile images */

import React, { useRef, useEffect, useState, useCallback } from 'react';
import { 
  BOARD_SIZE, 
  TILES, 
  TILE_COLORS, 
  RUINS, 
  TileType,
  TileSetId,
  getTileSetAssets,
} from '../types';

interface GameBoardProps {
  board: number[][];
  selectedShape: [number, number][];
  selectedTileType: TileType;
  tileSetId: TileSetId;
  hoverPosition: [number, number];
  canPlaceTile: boolean;
  requireRuins: boolean;
  ruinsPlacementPossible: boolean;
  onPositionChange: (position: [number, number]) => void;
  onPlace: () => void;
  onRotate: (clockwise: boolean) => void;
  onFlip: () => void;
  onCycleVariant: () => void;
}

const TILE_SIZE = 48;
const BOARD_PIXEL_SIZE = BOARD_SIZE * TILE_SIZE;
const BASIC_TILE_SET_ID: TileSetId = 'basic';
const BASIC_MARKERS: Record<number, string> = {};
const BASIC_RUIN_FILL = 'rgba(122, 75, 0, 0.18)';

function drawRuinsIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  const s = size / 100;
  ctx.translate(x, y);

  const stroke = '#6b5a48';
  const fill1 = '#8a7560';
  const fill2 = '#97876f';
  const fill3 = '#7d6e58';

  // Ground line
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 0.8 * s;
  ctx.beginPath();
  ctx.moveTo(5 * s, 95 * s);
  ctx.lineTo(95 * s, 95 * s);
  ctx.stroke();

  // Left column
  ctx.fillStyle = fill1;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1 * s;
  ctx.fillRect(18 * s, 15 * s, 14 * s, 80 * s);
  ctx.strokeRect(18 * s, 15 * s, 14 * s, 80 * s);
  // Left cap
  ctx.fillStyle = fill2;
  ctx.fillRect(16 * s, 10 * s, 18 * s, 7 * s);
  ctx.strokeRect(16 * s, 10 * s, 18 * s, 7 * s);
  // Left base
  ctx.fillRect(16 * s, 93 * s, 18 * s, 5 * s);
  ctx.strokeRect(16 * s, 93 * s, 18 * s, 5 * s);
  // Cracks
  ctx.lineWidth = 0.6 * s;
  ctx.beginPath();
  ctx.moveTo(21 * s, 35 * s); ctx.lineTo(29 * s, 42 * s);
  ctx.moveTo(27 * s, 65 * s); ctx.lineTo(21 * s, 72 * s);
  ctx.stroke();

  // Right column — shorter
  ctx.fillStyle = fill1;
  ctx.lineWidth = 1 * s;
  ctx.fillRect(68 * s, 50 * s, 14 * s, 45 * s);
  ctx.strokeRect(68 * s, 50 * s, 14 * s, 45 * s);
  // Right base
  ctx.fillStyle = fill2;
  ctx.fillRect(66 * s, 93 * s, 18 * s, 5 * s);
  ctx.strokeRect(66 * s, 93 * s, 18 * s, 5 * s);
  // Jagged top
  ctx.fillStyle = fill1;
  ctx.beginPath();
  ctx.moveTo(68 * s, 50 * s);
  ctx.lineTo(71 * s, 42 * s);
  ctx.lineTo(75 * s, 50 * s);
  ctx.lineTo(79 * s, 44 * s);
  ctx.lineTo(82 * s, 50 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Crack
  ctx.lineWidth = 0.6 * s;
  ctx.beginPath();
  ctx.moveTo(71 * s, 70 * s); ctx.lineTo(78 * s, 76 * s);
  ctx.stroke();

  // Stone blocks
  ctx.lineWidth = 0.8 * s;
  ctx.fillStyle = fill2;
  ctx.fillRect(40 * s, 87 * s, 14 * s, 10 * s);
  ctx.strokeRect(40 * s, 87 * s, 14 * s, 10 * s);
  ctx.fillStyle = fill1;
  ctx.fillRect(44 * s, 78 * s, 11 * s, 9 * s);
  ctx.strokeRect(44 * s, 78 * s, 11 * s, 9 * s);
  ctx.fillStyle = fill3;
  ctx.fillRect(56 * s, 89 * s, 9 * s, 7 * s);
  ctx.strokeRect(56 * s, 89 * s, 9 * s, 7 * s);
  ctx.fillStyle = fill1;
  ctx.fillRect(37 * s, 91 * s, 7 * s, 5 * s);
  ctx.strokeRect(37 * s, 91 * s, 7 * s, 5 * s);

  // Small debris
  ctx.fillStyle = fill3;
  ctx.beginPath();
  ctx.arc(62 * s, 94 * s, 2 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = fill2;
  ctx.beginPath();
  ctx.arc(36 * s, 95 * s, 1.5 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawMountainIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  const s = size / 100;
  ctx.translate(x, y);

  const dark = '#5a6063';
  const mid = '#6f7778';
  const light = '#8a9092';
  const snow = '#d8dde0';
  const stroke = '#4a5053';

  // Back mountain (smaller, behind)
  ctx.fillStyle = light;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1 * s;
  ctx.beginPath();
  ctx.moveTo(62 * s, 30 * s);
  ctx.lineTo(90 * s, 85 * s);
  ctx.lineTo(34 * s, 85 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Snow cap back
  ctx.fillStyle = snow;
  ctx.beginPath();
  ctx.moveTo(62 * s, 30 * s);
  ctx.lineTo(69 * s, 45 * s);
  ctx.lineTo(55 * s, 45 * s);
  ctx.closePath();
  ctx.fill();

  // Front mountain (larger, in front)
  ctx.fillStyle = mid;
  ctx.strokeStyle = stroke;
  ctx.beginPath();
  ctx.moveTo(42 * s, 18 * s);
  ctx.lineTo(76 * s, 90 * s);
  ctx.lineTo(8 * s, 90 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Snow cap front
  ctx.fillStyle = snow;
  ctx.beginPath();
  ctx.moveTo(42 * s, 18 * s);
  ctx.lineTo(51 * s, 36 * s);
  ctx.lineTo(33 * s, 36 * s);
  ctx.closePath();
  ctx.fill();

  // Ridge lines on front mountain
  ctx.strokeStyle = dark;
  ctx.lineWidth = 0.6 * s;
  ctx.beginPath();
  ctx.moveTo(42 * s, 36 * s);
  ctx.lineTo(37 * s, 55 * s);
  ctx.moveTo(42 * s, 36 * s);
  ctx.lineTo(50 * s, 58 * s);
  ctx.stroke();

  // Coin at bottom center — matches card CoinBadge
  const coinR = 11 * s;
  const coinX = 50 * s;
  const coinY = 88 * s;
  ctx.fillStyle = '#f1c40f';
  ctx.strokeStyle = '#c9a20a';
  ctx.lineWidth = 2 * s;
  ctx.beginPath();
  ctx.arc(coinX, coinY, coinR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Number "1" inside
  ctx.fillStyle = '#5a4500';
  ctx.font = `800 ${Math.round(14 * s)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('1', coinX, coinY);

  ctx.restore();
}

// Forest icon: Two pines with background tree (ForestB)
function drawForestIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  const s = size / 100;
  ctx.translate(x, y);

  // Background trees — same layered pine shape as front, smaller
  ctx.strokeStyle = '#0f4a24';
  ctx.lineWidth = 0.7 * s;
  // Far left background pine
  ctx.fillStyle = '#1a6b35';
  ctx.beginPath();
  ctx.moveTo(8*s,22*s); ctx.lineTo(16*s,38*s); ctx.lineTo(13*s,38*s); ctx.lineTo(20*s,52*s); ctx.lineTo(-4*s,52*s); ctx.lineTo(3*s,38*s); ctx.lineTo(0*s,38*s);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#5a3a1a'; ctx.fillRect(5*s,52*s,6*s,10*s);
  // Far right background pine
  ctx.fillStyle = '#22884b';
  ctx.beginPath();
  ctx.moveTo(92*s,18*s); ctx.lineTo(100*s,34*s); ctx.lineTo(97*s,34*s); ctx.lineTo(104*s,50*s); ctx.lineTo(80*s,50*s); ctx.lineTo(87*s,34*s); ctx.lineTo(84*s,34*s);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#5a3a1a'; ctx.fillRect(89*s,50*s,6*s,10*s);
  // Center back pine
  ctx.fillStyle = '#1a6b35';
  ctx.beginPath();
  ctx.moveTo(50*s,14*s); ctx.lineTo(58*s,30*s); ctx.lineTo(55*s,30*s); ctx.lineTo(62*s,46*s); ctx.lineTo(38*s,46*s); ctx.lineTo(45*s,30*s); ctx.lineTo(42*s,30*s);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#5a3a1a'; ctx.fillRect(47*s,46*s,6*s,10*s);

  // Left pine — front
  ctx.fillStyle = '#1a6b35';
  ctx.strokeStyle = '#0f4a24';
  ctx.lineWidth = 1 * s;
  ctx.beginPath();
  ctx.moveTo(30*s,12*s); ctx.lineTo(47*s,42*s); ctx.lineTo(40*s,42*s); ctx.lineTo(53*s,70*s); ctx.lineTo(7*s,70*s); ctx.lineTo(20*s,42*s); ctx.lineTo(13*s,42*s);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#5a3a1a';
  ctx.strokeStyle = '#3a2510';
  ctx.lineWidth = 0.8 * s;
  ctx.fillRect(26*s,70*s,8*s,14*s); ctx.strokeRect(26*s,70*s,8*s,14*s);

  // Right pine — front
  ctx.fillStyle = '#22884b';
  ctx.strokeStyle = '#0f4a24';
  ctx.lineWidth = 1 * s;
  ctx.beginPath();
  ctx.moveTo(68*s,18*s); ctx.lineTo(81*s,46*s); ctx.lineTo(76*s,46*s); ctx.lineTo(87*s,72*s); ctx.lineTo(49*s,72*s); ctx.lineTo(60*s,46*s); ctx.lineTo(55*s,46*s);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#5a3a1a';
  ctx.strokeStyle = '#3a2510';
  ctx.lineWidth = 0.8 * s;
  ctx.fillRect(64*s,72*s,8*s,12*s); ctx.strokeRect(64*s,72*s,8*s,12*s);

  ctx.restore();
}

// Village icon: Two houses with background houses (VillageC)
function drawVillageIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  const s = size / 100;
  ctx.translate(x, y);

  // Background house — small, behind
  ctx.fillStyle = '#a03a30'; ctx.strokeStyle = '#7a2e25'; ctx.lineWidth = 0.6*s;
  ctx.fillRect(40*s,38*s,24*s,22*s); ctx.strokeRect(40*s,38*s,24*s,22*s);
  ctx.fillStyle = '#7a2820';
  ctx.beginPath(); ctx.moveTo(38*s,40*s); ctx.lineTo(52*s,26*s); ctx.lineTo(66*s,40*s); ctx.closePath(); ctx.fill(); ctx.stroke();

  // Draw a house at given x offset
  function drawHouse(hx: number) {
    ctx.fillStyle = '#b5453a'; ctx.strokeStyle = '#7a2e25'; ctx.lineWidth = 1*s;
    ctx.fillRect(hx*s,48*s,34*s,34*s); ctx.strokeRect(hx*s,48*s,34*s,34*s);
    ctx.fillStyle = '#8b3328'; ctx.lineWidth = 0.8*s;
    ctx.beginPath(); ctx.moveTo((hx-4)*s,50*s); ctx.lineTo((hx+17)*s,20*s); ctx.lineTo((hx+38)*s,50*s); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#5a3a1a'; ctx.strokeStyle = '#7a2e25'; ctx.lineWidth = 0.6*s;
    ctx.fillRect((hx+3)*s,56*s,7*s,7*s); ctx.strokeRect((hx+3)*s,56*s,7*s,7*s);
    ctx.fillStyle = '#5a3a1a';
    ctx.fillRect((hx+13)*s,62*s,8*s,20*s);
    ctx.fillStyle = '#5a3a1a'; ctx.strokeStyle = '#7a2e25';
    ctx.fillRect((hx+24)*s,56*s,7*s,7*s); ctx.strokeRect((hx+24)*s,56*s,7*s,7*s);
  }

  // Front left house
  drawHouse(8);
  // Front right house
  drawHouse(54);

  ctx.restore();
}

// Farm icon: Plowed rows with crops (FarmB)
function drawFarmIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  const s = size / 100;
  ctx.translate(x, y);
  const rowColor1 = '#c49a28';
  const rowColor2 = '#d1ad33';
  const rowStroke = '#a07a10';
  const cropColor = '#5a8a2a';

  // Rows
  const rows = [[20, rowColor1], [36, rowColor2], [52, rowColor1], [68, rowColor2]] as const;
  for (const [ry, fill] of rows) {
    ctx.fillStyle = fill; ctx.strokeStyle = rowStroke; ctx.lineWidth = 0.8*s;
    ctx.beginPath(); ctx.roundRect(10*s, ry*s, 80*s, 10*s, 2*s); ctx.fill(); ctx.stroke();
  }

  // Crops on each row
  ctx.strokeStyle = cropColor; ctx.lineWidth = 1.5*s;
  const cropPositions = [
    [20, [20,35,50,65,80]],
    [36, [25,40,55,70,85]],
    [52, [18,33,48,63,78]],
    [68, [22,37,52,67,82]],
  ] as const;
  for (const [ry, xs] of cropPositions) {
    for (const cx of xs) {
      ctx.beginPath();
      ctx.moveTo(cx*s, ry*s);
      ctx.lineTo(cx*s, (ry-8)*s);
      ctx.stroke();
    }
  }

  ctx.restore();
}

// Water icon: Three waves (WaterA)
function drawWaterIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  const s = size / 100;
  ctx.translate(x, y);
  ctx.strokeStyle = '#2a5a8a';
  ctx.lineWidth = 3 * s;
  ctx.lineCap = 'round';

  for (const wy of [35, 55, 75]) {
    ctx.beginPath();
    ctx.moveTo(5*s, wy*s);
    ctx.quadraticCurveTo(20*s, (wy-10)*s, 35*s, wy*s);
    ctx.quadraticCurveTo(50*s, (wy+10)*s, 65*s, wy*s);
    ctx.quadraticCurveTo(80*s, (wy-10)*s, 95*s, wy*s);
    ctx.stroke();
  }

  ctx.restore();
}

// Monster icon: Beast head (MonsterD)
function drawMonsterIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  const s = size / 100;
  ctx.translate(x, y);

  // Head shape
  ctx.fillStyle = '#6f3789';
  ctx.strokeStyle = '#4a2060';
  ctx.lineWidth = 1.5 * s;
  ctx.beginPath();
  ctx.moveTo(50*s,15*s); ctx.lineTo(25*s,35*s); ctx.lineTo(15*s,15*s); ctx.lineTo(20*s,45*s);
  ctx.lineTo(10*s,70*s); ctx.quadraticCurveTo(50*s,88*s,90*s,70*s);
  ctx.lineTo(80*s,45*s); ctx.lineTo(85*s,15*s); ctx.lineTo(75*s,35*s);
  ctx.closePath(); ctx.fill(); ctx.stroke();

  // Eyes
  ctx.fillStyle = '#d1ad33'; ctx.strokeStyle = '#4a2060'; ctx.lineWidth = 0.8*s;
  ctx.beginPath(); ctx.arc(35*s,45*s,5*s,0,Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(65*s,45*s,5*s,0,Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#2a0a3a';
  ctx.beginPath(); ctx.arc(35*s,45*s,2.5*s,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(65*s,45*s,2.5*s,0,Math.PI*2); ctx.fill();

  // Snout
  ctx.fillStyle = '#5a2870'; ctx.strokeStyle = '#4a2060'; ctx.lineWidth = 0.8*s;
  ctx.beginPath(); ctx.ellipse(50*s,62*s,12*s,8*s,0,0,Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#2a0a3a';
  ctx.beginPath(); ctx.arc(46*s,60*s,2*s,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(54*s,60*s,2*s,0,Math.PI*2); ctx.fill();

  ctx.restore();
}

// Map of tile values to their canvas icon draw functions (basic = detailed icons)
const TILE_ICON_DRAWERS: Record<number, (ctx: CanvasRenderingContext2D, x: number, y: number, size: number) => void> = {
  [TILES.forest]: drawForestIcon,
  [TILES.village]: drawVillageIcon,
  [TILES.farm]: drawFarmIcon,
  [TILES.water]: drawWaterIcon,
  [TILES.monster]: drawMonsterIcon,
  [TILES.mountain]: drawMountainIcon,
};

// Minimalistic icons — simple geometric shapes matching scoring card style
function drawMiniForest(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  const s = size / 100;
  const cx = x + size / 2, cy = y + size / 2;
  ctx.fillStyle = '#0f4a24';
  ctx.globalAlpha = 0.4;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 28 * s); ctx.lineTo(cx + 16 * s, cy + 20 * s); ctx.lineTo(cx - 16 * s, cy + 20 * s);
  ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawMiniVillage(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  const s = size / 100;
  const cx = x + size / 2, cy = y + size / 2;
  const hw = 20 * s; // half width of square
  ctx.fillStyle = '#5a1510';
  ctx.globalAlpha = 0.4;
  // Square body
  ctx.fillRect(cx - hw, cy - 4 * s, hw * 2, hw + 8 * s);
  // Triangle roof — same width as square
  ctx.beginPath();
  ctx.moveTo(cx - hw, cy - 4 * s); ctx.lineTo(cx, cy - 4 * s - hw); ctx.lineTo(cx + hw, cy - 4 * s);
  ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawMiniFarm(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  const s = size / 100;
  const cx = x + size / 2, cy = y + size / 2;
  ctx.strokeStyle = '#7a5a10';
  ctx.lineWidth = 5 * s;
  ctx.globalAlpha = 0.4;
  ctx.beginPath(); ctx.moveTo(cx - 20 * s, cy - 8 * s); ctx.lineTo(cx + 20 * s, cy - 8 * s); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx - 20 * s, cy + 8 * s); ctx.lineTo(cx + 20 * s, cy + 8 * s); ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawMiniWater(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  const s = size / 100;
  const cx = x + size / 2, cy = y + size / 2;
  ctx.strokeStyle = '#1a4a6a';
  ctx.lineWidth = 5 * s;
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.4;
  ctx.beginPath();
  ctx.moveTo(cx - 22 * s, cy);
  ctx.quadraticCurveTo(cx - 11 * s, cy - 14 * s, cx, cy);
  ctx.quadraticCurveTo(cx + 11 * s, cy + 14 * s, cx + 22 * s, cy);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawMiniMonster(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  const s = size / 100;
  const cx = x + size / 2, cy = y + size / 2;
  ctx.fillStyle = '#3a1050';
  ctx.globalAlpha = 0.4;
  // Simple skull-like circle + eyes
  ctx.beginPath(); ctx.arc(cx, cy, 20 * s, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = TILE_COLORS[TILES.monster];
  ctx.beginPath(); ctx.arc(cx - 8 * s, cy - 4 * s, 5 * s, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + 8 * s, cy - 4 * s, 5 * s, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawMiniMountain(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  const s = size / 100;
  const cx = x + size / 2, cy = y + size / 2;
  ctx.fillStyle = '#5a4a38';
  ctx.globalAlpha = 0.4;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 36 * s); ctx.lineTo(cx + 40 * s, cy + 28 * s); ctx.lineTo(cx - 40 * s, cy + 28 * s);
  ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawMiniRuins(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  const s = size / 100;
  const cx = x + size / 2, cy = y + size / 2;
  ctx.fillStyle = '#6b5a48';
  ctx.globalAlpha = 0.5;
  // Two simple columns
  ctx.fillRect(cx - 12 * s, cy - 22 * s, 10 * s, 44 * s);
  ctx.fillRect(cx + 4 * s, cy - 12 * s, 10 * s, 34 * s);
  ctx.globalAlpha = 1;
  ctx.restore();
}

const MINI_ICON_DRAWERS: Record<number, (ctx: CanvasRenderingContext2D, x: number, y: number, size: number) => void> = {
  [TILES.forest]: drawMiniForest,
  [TILES.village]: drawMiniVillage,
  [TILES.farm]: drawMiniFarm,
  [TILES.water]: drawMiniWater,
  [TILES.monster]: drawMiniMonster,
  [TILES.mountain]: drawMiniMountain,
};

function drawBasicMarker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  marker: string,
  options?: { color?: string; alpha?: number },
) {
  ctx.save();
  ctx.globalAlpha = options?.alpha ?? 1;
  ctx.fillStyle = options?.color ?? '#1f1f1f';
  ctx.font = '700 24px Georgia';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(marker, x + TILE_SIZE / 2, y + TILE_SIZE / 2 + 1);
  ctx.restore();
}

// Preload tile images
function useImageCache(paths: string[]) {
  const [images, setImages] = useState<Record<string, HTMLImageElement>>({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const uniquePaths = [...new Set(paths)];
    if (uniquePaths.length === 0) {
      setImages({});
      setLoaded(true);
      return;
    }

    const imgMap: Record<string, HTMLImageElement> = {};
    let loadedCount = 0;

    uniquePaths.forEach(path => {
      const img = new Image();
      img.onload = () => {
        loadedCount++;
        if (loadedCount === uniquePaths.length) {
          setImages(imgMap);
          setLoaded(true);
        }
      };
      img.onerror = () => {
        loadedCount++;
        if (loadedCount === uniquePaths.length) {
          setImages(imgMap);
          setLoaded(true);
        }
      };
      img.src = path;
      imgMap[path] = img;
    });
  }, [paths]);

  return { images, loaded };
}

// Draw dashed rectangle (matching pygame aesthetic)
function drawDashedRect(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number,
  dashLen: number = 2, gapLen: number = 5,
  color: string = '#000000'
) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.setLineDash([dashLen, gapLen]);
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.setLineDash([]);
}

// Check if a shape can be placed at a given position on the board
function canPlaceAt(
  board: number[][],
  shape: [number, number][],
  pos: [number, number],
  requireRuins: boolean,
): boolean {
  for (const [dx, dy] of shape) {
    const x = pos[0] + dx;
    const y = pos[1] + dy;
    if (x < 0 || x >= BOARD_SIZE || y < 0 || y >= BOARD_SIZE) return false;
    if (board[y][x] !== TILES.playable) return false;
  }
  if (requireRuins) {
    const touchesRuins = shape.some(([dx, dy]) => {
      const x = pos[0] + dx;
      const y = pos[1] + dy;
      return RUINS.some(([ry, rx]) => rx === x && ry === y);
    });
    if (!touchesRuins) return false;
  }
  return true;
}

// Generate all shape variants (rotations + flips)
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

// Check if a ruins cell has a viable placement for any variant of the shape
function ruinsCellHasViablePlacement(
  board: number[][],
  ruinsRow: number,
  ruinsCol: number,
  shapes: [number, number][][],
): boolean {
  for (const shape of shapes) {
    const variants = getShapeVariants(shape);
    for (const variant of variants) {
      // For each cell in the variant, try placing it so this cell lands on the ruins position
      for (const [dx, dy] of variant) {
        const hx = ruinsCol - dx;
        const hy = ruinsRow - dy;
        if (canPlaceAt(board, variant, [hx, hy], true)) {
          return true;
        }
      }
    }
  }
  return false;
}

export function GameBoard({
  board,
  selectedShape,
  selectedTileType,
  tileSetId,
  hoverPosition,
  canPlaceTile,
  requireRuins,
  ruinsPlacementPossible,
  onPositionChange,
  onPlace,
  onRotate,
  onFlip,
  onCycleVariant,
}: GameBoardProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tileSetAssets = React.useMemo(() => getTileSetAssets(tileSetId), [tileSetId]);
  const isBasicTileSet = tileSetId === BASIC_TILE_SET_ID;
  const isMinimalisticTileSet = tileSetId === 'minimalistic';
  const isSimpleTileSet = tileSetId === 'simple';
  const tileImages = React.useMemo<Record<number, string | null>>(() => ({
    [TILES.empty]: tileSetAssets.playable,
    [TILES.playable]: tileSetAssets.playable,
    [TILES.water]: tileSetAssets.water,
    [TILES.farm]: tileSetAssets.farm,
    [TILES.village]: tileSetAssets.village,
    [TILES.forest]: tileSetAssets.forest,
    [TILES.monster]: tileSetAssets.monster,
    [TILES.mountain]: tileSetAssets.mountain,
  }), [tileSetAssets]);
  const imagePaths = React.useMemo(
    () => [...Object.values(tileImages), tileSetAssets.ruin].filter((path): path is string => Boolean(path)),
    [tileImages, tileSetAssets.ruin],
  );
  const { images, loaded: imagesLoaded } = useImageCache(imagePaths);

  // Check if shape can be placed at current position
  const canPlace = useCallback(() => {
    if (!canPlaceTile || selectedShape.length === 0) {
      return false;
    }
    return canPlaceAt(board, selectedShape, hoverPosition, requireRuins && ruinsPlacementPossible);
  }, [board, selectedShape, hoverPosition, canPlaceTile, requireRuins, ruinsPlacementPossible]);

  // Draw the board
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear canvas
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, BOARD_PIXEL_SIZE, BOARD_PIXEL_SIZE);

    // Draw tiles
    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        const x = col * TILE_SIZE;
        const y = row * TILE_SIZE;
        const tileValue = board[row][col];
        const marker = isBasicTileSet ? BASIC_MARKERS[tileValue] : undefined;
        
        // Draw tile
        const iconDrawer = isBasicTileSet ? TILE_ICON_DRAWERS[tileValue]
          : isMinimalisticTileSet ? MINI_ICON_DRAWERS[tileValue]
          : undefined;
        if (iconDrawer) {
          // Basic tileset: colored background + rendered icon
          ctx.fillStyle = TILE_COLORS[tileValue] || '#ffffff';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          iconDrawer(ctx, x, y, TILE_SIZE);
        } else {
          const imgPath = tileImages[tileValue];
          const img = imgPath ? images[imgPath] : null;
          if (img && img.complete && img.naturalWidth > 0) {
            ctx.drawImage(img, x, y, TILE_SIZE, TILE_SIZE);
          } else {
            ctx.fillStyle = TILE_COLORS[tileValue] || '#ffffff';
            ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
            if (marker && isBasicTileSet) {
              drawBasicMarker(ctx, x, y, marker);
            }
          }
        }
        
        // Draw dashed border (map aesthetic like pygame)
        drawDashedRect(ctx, x, y, TILE_SIZE, TILE_SIZE, 2, 5, '#000000');
        
        // Draw ruins marker overlay on playable cells
        if (tileValue === TILES.playable) {
          const isRuins = RUINS.some(([ry, rx]) => rx === col && ry === row);
          if (isRuins) {
            if (isSimpleTileSet) {
              ctx.fillStyle = BASIC_RUIN_FILL;
              ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
            } else if (isMinimalisticTileSet) {
              drawMiniRuins(ctx, x, y, TILE_SIZE);
            } else {
              drawRuinsIcon(ctx, x, y, TILE_SIZE);
            }
          }
        }
      }
    }

    // Draw ruins green highlights for viable placement cells
    if (requireRuins && ruinsPlacementPossible) {
      for (const [ruinsRow, ruinsCol] of RUINS) {
        if (board[ruinsRow][ruinsCol] !== TILES.playable) continue;
        // Check if this ruins cell has any viable placement
        if (ruinsCellHasViablePlacement(board, ruinsRow, ruinsCol, [selectedShape])) {
          const x = ruinsCol * TILE_SIZE;
          const y = ruinsRow * TILE_SIZE;
          ctx.strokeStyle = 'rgb(50, 180, 50)';
          ctx.lineWidth = 3;
          ctx.strokeRect(x + 1.5, y + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);
        }
      }
    }

    if (canPlaceTile && selectedShape.length > 0) {
      // Draw preview shape with smart polyomino outline
      const placeable = canPlace();
      const previewTileValue = TILES[selectedTileType];
      const previewColor = TILE_COLORS[previewTileValue];
      const previewImgPath = tileImages[previewTileValue];
      const previewImg = previewImgPath ? images[previewImgPath] : null;
      const previewIconDrawer = isBasicTileSet ? TILE_ICON_DRAWERS[previewTileValue]
        : isMinimalisticTileSet ? MINI_ICON_DRAWERS[previewTileValue]
        : undefined;

      // Build a set of shape cells for outline computation
      const shapeCellSet = new Set<string>();
      for (const [dx, dy] of selectedShape) {
        shapeCellSet.add(`${hoverPosition[0] + dx},${hoverPosition[1] + dy}`);
      }

      for (const [dx, dy] of selectedShape) {
        const cellX = hoverPosition[0] + dx;
        const cellY = hoverPosition[1] + dy;
        const px = cellX * TILE_SIZE;
        const py = cellY * TILE_SIZE;

        if (px >= 0 && px < BOARD_PIXEL_SIZE && py >= 0 && py < BOARD_PIXEL_SIZE) {
          // Fill preview tile
          ctx.globalAlpha = placeable ? 1 : 0.5;
          if (previewImg && previewImg.complete && previewImg.naturalWidth > 0) {
            ctx.drawImage(previewImg, px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
          } else {
            ctx.fillStyle = previewColor;
            ctx.fillRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
            if (previewIconDrawer) {
              previewIconDrawer(ctx, px, py, TILE_SIZE);
            }
          }
          ctx.globalAlpha = 1;

          // Smart polyomino outline: only draw outer edges
          const borderColor = placeable ? 'rgb(50, 180, 50)' : 'rgb(220, 40, 40)';
          ctx.strokeStyle = borderColor;
          ctx.lineWidth = 2;

          // Check each direction: if neighbor is NOT in shape, draw that edge
          // Top edge
          if (!shapeCellSet.has(`${cellX},${cellY - 1}`)) {
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(px + TILE_SIZE, py);
            ctx.stroke();
          }
          // Bottom edge
          if (!shapeCellSet.has(`${cellX},${cellY + 1}`)) {
            ctx.beginPath();
            ctx.moveTo(px, py + TILE_SIZE);
            ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
            ctx.stroke();
          }
          // Left edge
          if (!shapeCellSet.has(`${cellX - 1},${cellY}`)) {
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(px, py + TILE_SIZE);
            ctx.stroke();
          }
          // Right edge
          if (!shapeCellSet.has(`${cellX + 1},${cellY}`)) {
            ctx.beginPath();
            ctx.moveTo(px + TILE_SIZE, py);
            ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
            ctx.stroke();
          }
        }
      }
    }

  }, [board, selectedShape, selectedTileType, hoverPosition, canPlace, canPlaceTile, images, imagesLoaded, isBasicTileSet, isMinimalisticTileSet, isSimpleTileSet, requireRuins, ruinsPlacementPossible, tileImages, tileSetAssets.ruin]);

  // Handle mouse hover (without click/drag - just moving the mouse updates preview)
  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left) / TILE_SIZE);
    const y = Math.floor((e.clientY - rect.top) / TILE_SIZE);
    
    if (!canPlaceTile) {
      return;
    }

    if (x >= 0 && x < BOARD_SIZE && y >= 0 && y < BOARD_SIZE) {
      if (x !== hoverPosition[0] || y !== hoverPosition[1]) {
        onPositionChange([x, y]);
      }
    }
  }, [canPlaceTile, onPositionChange, hoverPosition]);

  // Handle click to place
  const handleClick = useCallback(() => {
    if (!canPlaceTile) {
      return;
    }
    if (canPlace()) {
      onPlace();
    }
  }, [canPlace, canPlaceTile, onPlace]);

  const handleWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!canPlaceTile) {
      return;
    }

    e.preventDefault();
    if (e.deltaY > 0) {
      onRotate(true);
    } else if (e.deltaY < 0) {
      onRotate(false);
    }
  }, [canPlaceTile, onRotate]);

  const handleMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canPlaceTile || e.button !== 1) {
      return;
    }

    e.preventDefault();
    onFlip();
  }, [canPlaceTile, onFlip]);

  // Handle keyboard
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't capture keys when typing in inputs
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!canPlaceTile) return;
      
      switch (e.key.toLowerCase()) {
        case 'w':
          onPositionChange([hoverPosition[0], hoverPosition[1] - 1]);
          break;
        case 's':
          onPositionChange([hoverPosition[0], hoverPosition[1] + 1]);
          break;
        case 'a':
          onPositionChange([hoverPosition[0] - 1, hoverPosition[1]]);
          break;
        case 'd':
          onPositionChange([hoverPosition[0] + 1, hoverPosition[1]]);
          break;
        case 'q':
          onRotate(false);
          break;
        case 'r':
          onRotate(true);
          break;
        case 'f':
          onFlip();
          break;
        case 't':
          onCycleVariant();
          break;
        case 'e':
        case 'enter':
          if (canPlace()) {
            onPlace();
          }
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hoverPosition, canPlaceTile, onPositionChange, onRotate, onFlip, onCycleVariant, onPlace, canPlace]);

  return (
    <div className="game-board">
      <canvas
        ref={canvasRef}
        width={BOARD_PIXEL_SIZE}
        height={BOARD_PIXEL_SIZE}
        onClick={handleClick}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onWheel={handleWheel}
        style={{ border: '2px solid rgba(22, 52, 33, 0.3)', cursor: canPlaceTile ? 'pointer' : 'default', borderRadius: '2px' }}
      />
    </div>
  );
}
