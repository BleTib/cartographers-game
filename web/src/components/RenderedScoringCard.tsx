/** Rendered Scoring Card — no images, pure SVG/CSS */

import { createContext, useContext } from 'react';
import { TILE_COLORS, TILES, TileSetId } from '../types';

const TileSetContext = createContext<TileSetId>('basic');

interface RenderedScoringCardProps {
  name: string;
  isActive?: boolean;
  onClick?: () => void;
  tileSetId?: TileSetId;
}

const CATEGORY_COLORS: Record<string, string> = {
  forest: '#22884b',
  village: '#9f3126',
  'land+water': '#3f78b3',
  space: '#6b5a48',
};

const C = 26;
const GAP = 2;
const S = C + GAP;
const CARD_W = 180;

function starPoints(cx: number, cy: number, outer: number, inner: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 5; i++) {
    const aOuter = (Math.PI / 2) + (i * 2 * Math.PI / 5);
    const aInner = aOuter + Math.PI / 5;
    pts.push(`${cx + outer * Math.cos(-aOuter)},${cy + outer * Math.sin(-aOuter)}`);
    pts.push(`${cx + inner * Math.cos(-aInner)},${cy + inner * Math.sin(-aInner)}`);
  }
  return pts.join(' ');
}

// ── Building blocks ──

// Minimalistic icons — simple geometric shapes
function MiniIcon({ cx, cy, type, iconColor }: { cx: number; cy: number; type: string; iconColor: string }) {
  switch (type) {
    case 'forest': return <polygon points={`${cx},${cy - 7} ${cx + 4},${cy + 5} ${cx - 4},${cy + 5}`} fill={iconColor} opacity={0.4} />;
    case 'mountain': return <polygon points={`${cx},${cy - 6} ${cx + 7},${cy + 5} ${cx - 7},${cy + 5}`} fill={iconColor} opacity={0.4} />;
    case 'village': return <g opacity={0.4}><rect x={cx - 5} y={cy - 1} width={10} height={7} fill={iconColor} /><polygon points={`${cx - 5},${cy - 1} ${cx},${cy - 8} ${cx + 5},${cy - 1}`} fill={iconColor} /></g>;
    case 'water': return <path d={`M${cx - 6},${cy} Q${cx - 3},${cy - 4} ${cx},${cy} Q${cx + 3},${cy + 4} ${cx + 6},${cy}`} fill="none" stroke={iconColor} strokeWidth={1.5} opacity={0.4} />;
    case 'farm': return <g opacity={0.4}><line x1={cx - 5} y1={cy - 2} x2={cx + 5} y2={cy - 2} stroke={iconColor} strokeWidth={1.2} /><line x1={cx - 5} y1={cy + 2} x2={cx + 5} y2={cy + 2} stroke={iconColor} strokeWidth={1.2} /></g>;
    case 'ruins': return <g opacity={0.5}><rect x={cx - 3} y={cy - 6} width={3} height={12} fill={iconColor} /><rect x={cx + 1} y={cy - 3} width={3} height={9} fill={iconColor} /></g>;
    default: return null;
  }
}

// Basic icons — detailed multi-element drawings using 0-100 coordinate space, scaled to cell
function BasicIcon({ x, y, type }: { x: number; y: number; type: string }) {
  const s = C / 100;
  // Helper to convert from 0-100 space to absolute position
  const px = (v: number) => x + v * s;
  const py = (v: number) => y + v * s;
  const pt = (vx: number, vy: number) => `${px(vx)},${py(vy)}`;

  switch (type) {
    case 'forest': return (
      <g opacity={0.55}>
        {/* Back center tree */}
        <polygon points={`${pt(50,14)} ${pt(62,46)} ${pt(38,46)}`} fill="#1a6b35" stroke="#0f4a24" strokeWidth={0.5} />
        <rect x={px(47)} y={py(46)} width={6*s} height={8*s} fill="#5a3a1a" />
        {/* Front left tree */}
        <polygon points={`${pt(30,12)} ${pt(47,42)} ${pt(40,42)} ${pt(53,70)} ${pt(7,70)} ${pt(20,42)} ${pt(13,42)}`} fill="#1a6b35" stroke="#0f4a24" strokeWidth={0.6} />
        <rect x={px(26)} y={py(70)} width={8*s} height={12*s} fill="#5a3a1a" />
        {/* Front right tree */}
        <polygon points={`${pt(68,18)} ${pt(81,46)} ${pt(76,46)} ${pt(87,72)} ${pt(49,72)} ${pt(60,46)} ${pt(55,46)}`} fill="#22884b" stroke="#0f4a24" strokeWidth={0.6} />
        <rect x={px(64)} y={py(72)} width={8*s} height={10*s} fill="#5a3a1a" />
      </g>
    );
    case 'village': return (
      <g opacity={0.55}>
        {/* Back house */}
        <rect x={px(40)} y={py(38)} width={24*s} height={22*s} fill="#a03a30" stroke="#7a2e25" strokeWidth={0.4} />
        <polygon points={`${pt(38,40)} ${pt(52,26)} ${pt(66,40)}`} fill="#8b3328" stroke="#7a2e25" strokeWidth={0.4} />
        {/* Front left house */}
        <rect x={px(8)} y={py(48)} width={34*s} height={34*s} fill="#b5453a" stroke="#7a2e25" strokeWidth={0.6} />
        <polygon points={`${pt(4,50)} ${pt(25,20)} ${pt(46,50)}`} fill="#8b3328" stroke="#7a2e25" strokeWidth={0.5} />
        <rect x={px(11)} y={py(56)} width={7*s} height={7*s} fill="#5a3a1a" />
        <rect x={px(21)} y={py(62)} width={8*s} height={20*s} fill="#5a3a1a" />
        {/* Front right house */}
        <rect x={px(54)} y={py(48)} width={34*s} height={34*s} fill="#b5453a" stroke="#7a2e25" strokeWidth={0.6} />
        <polygon points={`${pt(50,50)} ${pt(71,20)} ${pt(92,50)}`} fill="#8b3328" stroke="#7a2e25" strokeWidth={0.5} />
        <rect x={px(67)} y={py(62)} width={8*s} height={20*s} fill="#5a3a1a" />
      </g>
    );
    case 'farm': return (
      <g opacity={0.55}>
        {[20, 36, 52, 68].map((ry, i) => (
          <g key={ry}>
            <rect x={px(10)} y={py(ry)} width={80*s} height={10*s} rx={2*s} fill={i % 2 === 0 ? '#c49a28' : '#d1ad33'} stroke="#a07a10" strokeWidth={0.5} />
            {[20, 35, 50, 65, 80].map((cx) => (
              <line key={cx} x1={px(cx)} y1={py(ry)} x2={px(cx)} y2={py(ry - 8)} stroke="#5a8a2a" strokeWidth={1} />
            ))}
          </g>
        ))}
      </g>
    );
    case 'water': return (
      <g opacity={0.55}>
        {[35, 55, 75].map((wy) => (
          <path key={wy} d={`M${px(5)},${py(wy)} Q${px(20)},${py(wy-10)} ${px(35)},${py(wy)} Q${px(50)},${py(wy+10)} ${px(65)},${py(wy)} Q${px(80)},${py(wy-10)} ${px(95)},${py(wy)}`} fill="none" stroke="#2a5a8a" strokeWidth={2*s} strokeLinecap="round" />
        ))}
      </g>
    );
    case 'monster': return (
      <g opacity={0.55}>
        <path d={`M${px(50)},${py(15)} L${px(25)},${py(35)} L${px(15)},${py(15)} L${px(20)},${py(45)} L${px(10)},${py(70)} Q${px(50)},${py(88)} ${px(90)},${py(70)} L${px(80)},${py(45)} L${px(85)},${py(15)} L${px(75)},${py(35)} Z`} fill="#6f3789" stroke="#4a2060" strokeWidth={0.8} />
        <circle cx={px(35)} cy={py(45)} r={5*s} fill="#d1ad33" stroke="#4a2060" strokeWidth={0.4} />
        <circle cx={px(65)} cy={py(45)} r={5*s} fill="#d1ad33" stroke="#4a2060" strokeWidth={0.4} />
        <circle cx={px(35)} cy={py(45)} r={2.5*s} fill="#2a0a3a" />
        <circle cx={px(65)} cy={py(45)} r={2.5*s} fill="#2a0a3a" />
        <ellipse cx={px(50)} cy={py(62)} rx={12*s} ry={8*s} fill="#5a2870" stroke="#4a2060" strokeWidth={0.4} />
      </g>
    );
    case 'mountain': return (
      <g opacity={0.55}>
        {/* Back mountain */}
        <polygon points={`${pt(62,30)} ${pt(90,85)} ${pt(34,85)}`} fill="#8a9092" stroke="#4a5053" strokeWidth={0.5} />
        <polygon points={`${pt(62,30)} ${pt(69,45)} ${pt(55,45)}`} fill="#d8dde0" />
        {/* Front mountain */}
        <polygon points={`${pt(42,18)} ${pt(76,90)} ${pt(8,90)}`} fill="#6f7778" stroke="#4a5053" strokeWidth={0.6} />
        <polygon points={`${pt(42,18)} ${pt(51,36)} ${pt(33,36)}`} fill="#d8dde0" />
      </g>
    );
    case 'ruins': return (
      <g opacity={0.5}>
        <rect x={px(25)} y={py(15)} width={12*s} height={55*s} fill="#6b5a48" />
        <rect x={px(55)} y={py(30)} width={12*s} height={40*s} fill="#6b5a48" />
        <rect x={px(20)} y={py(10)} width={22*s} height={8*s} fill="#6b5a48" />
      </g>
    );
    default: return null;
  }
}

function Cell({ col, row, type }: { col: number; row: number; type: string }) {
  const tileSetId = useContext(TileSetContext);
  const x = col * S;
  const y = row * S;
  let fill: string;
  let iconColor: string;
  switch (type) {
    case 'forest': fill = TILE_COLORS[TILES.forest]; iconColor = '#0f4a24'; break;
    case 'village': fill = TILE_COLORS[TILES.village]; iconColor = '#5a1510'; break;
    case 'farm': fill = TILE_COLORS[TILES.farm]; iconColor = '#7a5a10'; break;
    case 'water': fill = TILE_COLORS[TILES.water]; iconColor = '#1a4a6a'; break;
    case 'monster': fill = TILE_COLORS[TILES.monster]; iconColor = '#3a1050'; break;
    case 'mountain': fill = '#8a7560'; iconColor = '#5a4a38'; break;
    case 'ruins': fill = '#b5a080'; iconColor = '#6b5a48'; break;
    case 'any': fill = '#c8bea8'; iconColor = '#6b5a48'; break;
    default: fill = '#666'; iconColor = '#444'; break;
  }
  const cx = x + C / 2;
  const cy = y + C / 2;

  return (
    <g>
      <rect x={x} y={y} width={C} height={C} rx={2} fill={fill} stroke="rgba(0,0,0,0.2)" strokeWidth={0.5} />
      {tileSetId === 'basic' && <BasicIcon x={x} y={y} type={type} />}
      {tileSetId === 'minimalistic' && <MiniIcon cx={cx} cy={cy} type={type} iconColor={iconColor} />}
    </g>
  );
}

// Empty = dashed, truly empty space on the board
function Empty({ col, row }: { col: number; row: number }) {
  return <rect x={col * S} y={row * S} width={C} height={C} rx={2} fill="none" stroke="rgba(0,0,0,0.2)" strokeWidth={1} strokeDasharray="3 2" />;
}

// "Other" = any filled tile type (bright/solid, not dashed)
function Other({ col, row }: { col: number; row: number }) {
  const x = col * S;
  const y = row * S;
  return <rect x={x} y={y} width={C} height={C} rx={2} fill="#c8bea8" stroke="rgba(0,0,0,0.15)" strokeWidth={0.5} />;
}

const STAR_SIZE = 11;

function Star({ x, y, value }: { x: number; y: number; value: number }) {
  return (
    <g>
      <polygon points={starPoints(x, y, STAR_SIZE, STAR_SIZE * 0.45)} fill="#d4a017" stroke="#a07a10" strokeWidth={1} />
      <text x={x} y={y + 1} textAnchor="middle" dominantBaseline="central" fontSize={STAR_SIZE * 0.8} fontWeight={800} fill="#fff" fontFamily="sans-serif">{value}</text>
    </g>
  );
}

function XMark({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <line x1={x - 6} y1={y - 6} x2={x + 6} y2={y + 6} stroke="#d8dde0" strokeWidth={3} strokeLinecap="round" />
      <line x1={x + 6} y1={y - 6} x2={x - 6} y2={y + 6} stroke="#d8dde0" strokeWidth={3} strokeLinecap="round" />
    </g>
  );
}

// Edge border: solid line on top+left, nothing on right+bottom (to show map edge)
function EdgeBorder({ w, h }: { w: number; h: number }) {
  return (
    <g>
      <line x1={-3} y1={-3} x2={w + 3} y2={-3} stroke="#8a7560" strokeWidth={2.5} />
      <line x1={-3} y1={-3} x2={-3} y2={h + 3} stroke="#8a7560" strokeWidth={2.5} />
    </g>
  );
}

// Full dashed border (whole grid = map)
function DashedBorder({ w, h }: { w: number; h: number }) {
  return <rect x={-3} y={-3} width={w + 6} height={h + 6} rx={3} fill="none" stroke="#8a7560" strokeWidth={1.5} strokeDasharray="5 3" />;
}

// <-----> style arrow in yellow with black outline
function HArrow({ x1, x2, y }: { x1: number; x2: number; y: number }) {
  return (
    <g>
      <line x1={x1} y1={y} x2={x2} y2={y} stroke="#1a1008" strokeWidth={4} />
      <polygon points={`${x1},${y} ${x1 + 6},${y - 4} ${x1 + 6},${y + 4}`} fill="#1a1008" />
      <polygon points={`${x2},${y} ${x2 - 6},${y - 4} ${x2 - 6},${y + 4}`} fill="#1a1008" />
      <line x1={x1} y1={y} x2={x2} y2={y} stroke="#f1c40f" strokeWidth={2.5} />
      <polygon points={`${x1},${y} ${x1 + 5},${y - 3} ${x1 + 5},${y + 3}`} fill="#f1c40f" />
      <polygon points={`${x2},${y} ${x2 - 5},${y - 3} ${x2 - 5},${y + 3}`} fill="#f1c40f" />
    </g>
  );
}
function VArrow({ y1, y2, x }: { y1: number; y2: number; x: number }) {
  return (
    <g>
      <line x1={x} y1={y1} x2={x} y2={y2} stroke="#1a1008" strokeWidth={4} />
      <polygon points={`${x},${y1} ${x - 4},${y1 + 6} ${x + 4},${y1 + 6}`} fill="#1a1008" />
      <polygon points={`${x},${y2} ${x - 4},${y2 - 6} ${x + 4},${y2 - 6}`} fill="#1a1008" />
      <line x1={x} y1={y1} x2={x} y2={y2} stroke="#f1c40f" strokeWidth={2.5} />
      <polygon points={`${x},${y1} ${x - 3},${y1 + 5} ${x + 3},${y1 + 5}`} fill="#f1c40f" />
      <polygon points={`${x},${y2} ${x - 3},${y2 - 5} ${x + 3},${y2 - 5}`} fill="#f1c40f" />
    </g>
  );
}

// ── FOREST DIAGRAMS ──
// Shared grid: w=forest, e=empty, o=other, m=mountain
// w e w m
// w w w o
// m o o e
// e e o m

function ForestGrid() {
  return (
    <g>
      {/* Row 0 */}<Cell col={0} row={0} type="forest" /><Empty col={1} row={0} /><Cell col={2} row={0} type="forest" /><Cell col={3} row={0} type="mountain" />
      {/* Row 1 */}<Cell col={0} row={1} type="forest" /><Cell col={1} row={1} type="forest" /><Cell col={2} row={1} type="forest" /><Other col={3} row={1} />
      {/* Row 2 */}<Cell col={0} row={2} type="mountain" /><Other col={1} row={2} /><Other col={2} row={2} /><Empty col={3} row={2} />
      {/* Row 3 */}<Empty col={0} row={3} /><Empty col={1} row={3} /><Other col={2} row={3} /><Cell col={3} row={3} type="mountain" />
    </g>
  );
}

// SENTINEL WOOD: 1pt per forest on board edge. Edge = top+left
function SentinelWoodDiagram() {
  const w = 4 * S - GAP, h = 4 * S - GAP;
  return (
    <svg width={w + 12} height={h + 12} viewBox={`-6 -6 ${w + 12} ${h + 12}`}>
      <EdgeBorder w={w} h={h} />
      <ForestGrid />
      {/* Stars on forests touching top or left edge */}
      <Star x={0 * S + C / 2} y={0 * S + C / 2} value={1} />
      <Star x={2 * S + C / 2} y={0 * S + C / 2} value={1} />
      <Star x={0 * S + C / 2} y={1 * S + C / 2} value={1} />
    </svg>
  );
}

// GREENBOUGH: 1pt per row & column with at least one forest
function GreenboughDiagram() {
  // Grid is 4x4 (cols 0-3, rows 0-3). Stars in virtual col -1 and row -1.
  const vw = 5 * S - GAP, vh = 5 * S - GAP; // 5 = 4 grid + 1 virtual
  return (
    <svg width={vw + 6} height={vh + 6} viewBox={`${-S - 3} ${-S - 3} ${vw + 6} ${vh + 6}`}>
      <ForestGrid />
      {/* Row stars (virtual col -1) — rows 0 and 1 have forest */}
      <Star x={-1 * S + C / 2} y={0 * S + C / 2} value={1} />
      <Star x={-1 * S + C / 2} y={1 * S + C / 2} value={1} />
      {/* Column stars (virtual row -1) — cols 0, 1, 2 have forest */}
      <Star x={0 * S + C / 2} y={-1 * S + C / 2} value={1} />
      <Star x={1 * S + C / 2} y={-1 * S + C / 2} value={1} />
      <Star x={2 * S + C / 2} y={-1 * S + C / 2} value={1} />
    </svg>
  );
}

// TREETOWER: 1pt per forest surrounded on all 4 sides by filled tiles or edge
function TreetowerDiagram() {
  const w = 4 * S - GAP, h = 4 * S - GAP;
  return (
    <svg width={w + 12} height={h + 12} viewBox={`-6 -6 ${w + 12} ${h + 12}`}>
      <EdgeBorder w={w} h={h} />
      <ForestGrid />
      {/* (0,0): top=edge, left=edge, right=(0,1)=empty ✗ */}
      {/* (0,2): top=edge, left=(0,1)=empty ✗ */}
      {/* (1,0): top=(0,0)=forest, bottom=(2,0)=mountain, left=edge, right=(1,1)=forest ✓ */}
      <Star x={0 * S + C / 2} y={1 * S + C / 2} value={1} />
      {/* (1,1): top=(0,1)=empty ✗ */}
      {/* (1,2): top=(0,2)=forest, bottom=(2,2)=other, left=(1,1)=forest, right=(1,3)=other ✓ */}
      <Star x={2 * S + C / 2} y={1 * S + C / 2} value={1} />
    </svg>
  );
}

// STONESIDE FOREST: 3pt per mountain connected to another mountain by a forest cluster
function StonesideForestDiagram() {
  const w = 4 * S - GAP, h = 4 * S - GAP;
  return (
    <svg width={w + 12} height={h + 12} viewBox={`-6 -6 ${w + 12} ${h + 12}`}>
      <EdgeBorder w={w} h={h} />
      <ForestGrid />
      {/* Forest cluster: (0,0),(0,2),(1,0),(1,1),(1,2) connected */}
      {/* (0,0) adj to (1,0) adj to (2,0)=mountain ✓ */}
      {/* (0,2) adj to (0,3)? No, (0,3)=mountain. (0,0)-(1,0)-(1,1)-(1,2)-(0,2) = one cluster */}
      {/* This cluster is adjacent to mountains at (2,0) and (0,3) */}
      {/* Two mountains connected by one forest cluster = both score 3 */}
      <Star x={0 * S + C / 2} y={2 * S + C / 2} value={3} />
      <Star x={3 * S + C / 2} y={0 * S + C / 2} value={3} />
    </svg>
  );
}

// ── VILLAGE DIAGRAMS ──

// WILDHOLDS: 8pt per village cluster of 6+
function WildholdsDiagram() {
  // 3x2 grid + virtual col -1 for star and label
  const vw = 4 * S - GAP, vh = 2 * S - GAP;
  return (
    <svg width={vw + 6} height={vh + 6} viewBox={`${-S - 3} ${-3} ${vw + 6} ${vh + 6}`}>
      <text x={-1 * S + C / 2} y={S + C / 2 + 1} textAnchor="middle" dominantBaseline="central" fontSize={12} fontWeight={800} fill="#c8bea8" fontFamily="sans-serif">6+</text>
      <Cell col={0} row={0} type="village" /><Cell col={1} row={0} type="village" /><Cell col={2} row={0} type="village" />
      <Cell col={0} row={1} type="village" /><Cell col={1} row={1} type="village" /><Cell col={2} row={1} type="village" />
      <Star x={-1 * S + C / 2} y={C / 2} value={8} />
    </svg>
  );
}

// GREENGOLD PLAINS: 3pt per village cluster adjacent to 3+ different terrain types
function GreengoldPlainsDiagram() {
  // 3x3 grid + virtual row 3 for label + star
  const vw = 3 * S - GAP, vh = 5 * S - GAP;
  return (
    <svg width={vw + 6} height={vh + 6} viewBox={`-3 -3 ${vw + 6} ${vh + 6}`}>
      {/* Top row: different terrain types */}
      <Cell col={0} row={0} type="water" /><Empty col={1} row={0} /><Cell col={2} row={0} type="forest" />
      {/* Village cluster */}
      <Cell col={0} row={1} type="village" /><Cell col={1} row={1} type="village" /><Cell col={2} row={1} type="village" />
      <Cell col={0} row={2} type="village" /><Cell col={1} row={2} type="village" /><Cell col={2} row={2} type="farm" />
      {/* Label in virtual row 3 */}
      <text x={1 * S + C / 2} y={3 * S + C / 2 - 4} textAnchor="middle" dominantBaseline="central" fontSize={9} fill="#c8bea8" fontFamily="sans-serif">3+ different adj.</text>
      {/* Star in virtual row 4 */}
      <Star x={1 * S + C / 2} y={4 * S + C / 2} value={3} />
    </svg>
  );
}

// SHIELDGATE: 2pt per village in the second largest cluster
function ShieldgateDiagram() {
  const w = 5 * S - GAP, h = 2 * S - GAP;
  return (
    <svg width={w + 12} height={h + 6} viewBox={`-6 -3 ${w + 12} ${h + 6}`}>
      {/* Larger cluster 2x2 */}
      <Cell col={0} row={0} type="village" /><Cell col={1} row={0} type="village" />
      <Cell col={0} row={1} type="village" /><Cell col={1} row={1} type="village" />
      {/* ">" */}
      <text x={2 * S + C / 2} y={S - GAP} textAnchor="middle" dominantBaseline="central" fontSize={18} fontWeight={700} fill="#8a7560" fontFamily="sans-serif">{'>'}</text>
      {/* Smaller cluster = scores */}
      <Cell col={3} row={0} type="village" /><Star x={3 * S + C / 2} y={C / 2} value={2} />
      <Cell col={4} row={0} type="village" /><Star x={4 * S + C / 2} y={C / 2} value={2} />
      <Cell col={3} row={1} type="village" /><Star x={3 * S + C / 2} y={S + C / 2} value={2} />
    </svg>
  );
}

// GREAT CITY: 1pt per village in largest cluster NOT adjacent to mountain
function GreatCityDiagram() {
  const w = 3 * S - GAP, h = 2 * S - GAP;
  return (
    <svg width={w + 48} height={h + 6} viewBox={`-6 -3 ${w + 48} ${h + 6}`}>
      {/* Village cluster with stars */}
      <Cell col={0} row={0} type="village" /><Star x={C / 2} y={C / 2} value={1} />
      <Cell col={1} row={0} type="village" /><Star x={S + C / 2} y={C / 2} value={1} />
      <Cell col={0} row={1} type="village" /><Star x={C / 2} y={S + C / 2} value={1} />
      <Cell col={1} row={1} type="village" /><Star x={S + C / 2} y={S + C / 2} value={1} />
      {/* Excluded: village adj to mountain */}
      <text x={2 * S + C / 2 + 2} y={S - GAP} textAnchor="middle" dominantBaseline="central" fontSize={10} fill="#8a7560" fontFamily="sans-serif">(</text>
      <Cell col={3} row={0} type="village" />
      <Cell col={3} row={1} type="mountain" />
      <XMark x={3 * S + C / 2} y={S / 2} />
      <text x={3 * S + C + 6} y={S - GAP} textAnchor="middle" dominantBaseline="central" fontSize={10} fill="#8a7560" fontFamily="sans-serif">)</text>
    </svg>
  );
}

// ── LAND+WATER DIAGRAMS ──

// CANAL LAKE: 1pt per water adj farm + 1pt per farm adj water
function CanalLakeDiagram() {
  const w = 2 * S - GAP, h = 2 * S - GAP;
  return (
    <svg width={w + 12} height={h + 12} viewBox={`-6 -6 ${w + 12} ${h + 12}`}>
      <Cell col={0} row={0} type="farm" /><Star x={C / 2} y={C / 2} value={1} />
      <Cell col={1} row={0} type="water" /><Star x={S + C / 2} y={C / 2} value={1} />
      <Cell col={0} row={1} type="water" /><Star x={C / 2} y={S + C / 2} value={1} />
      <Empty col={1} row={1} />
    </svg>
  );
}

// THE GOLDEN GRANARY: 3pt farm on ruins, 1pt water adjacent to ruins
function GoldenGranaryDiagram() {
  // 3x3 grid + virtual row 3 for ★3, virtual col 3 for ★1
  const vw = 4 * S - GAP, vh = 4 * S - GAP;
  return (
    <svg width={vw + 6} height={vh + 6} viewBox={`-3 -3 ${vw + 6} ${vh + 6}`}>
      {/* Row 0 */}
      <Cell col={0} row={0} type="farm" /><Cell col={1} row={0} type="water" /><Cell col={2} row={0} type="water" />
      {/* Row 1: ruins, water adj to ruins */}
      <Cell col={0} row={1} type="farm" />
      <Cell col={1} row={1} type="ruins" />
      <Cell col={2} row={1} type="water" />
      {/* Row 2: diagonal split farm/ruins tile, water, empty */}
      <g>
        <defs>
          <clipPath id="farm-half"><polygon points={`${0 * S},${2 * S} ${0 * S + C},${2 * S} ${0 * S},${2 * S + C}`} /></clipPath>
          <clipPath id="ruins-half"><polygon points={`${0 * S + C},${2 * S} ${0 * S + C},${2 * S + C} ${0 * S},${2 * S + C}`} /></clipPath>
        </defs>
        <g clipPath="url(#farm-half)"><Cell col={0} row={2} type="farm" /></g>
        <g clipPath="url(#ruins-half)"><Cell col={0} row={2} type="ruins" /></g>
        <rect x={0 * S} y={2 * S} width={C} height={C} rx={2} fill="none" stroke="rgba(0,0,0,0.2)" strokeWidth={0.5} />
        <line x1={0 * S} y1={2 * S + C} x2={0 * S + C} y2={2 * S} stroke="rgba(0,0,0,0.3)" strokeWidth={1} />
      </g>
      <Cell col={1} row={2} type="water" />
      <Empty col={2} row={2} />
      {/* ★3 for farm on ruins — virtual row 3, col 0 */}
      <Star x={0 * S + C / 2} y={3 * S + C / 2} value={3} />
      {/* ★1 for water adj to ruins — virtual col 3, row 1 */}
      <Star x={3 * S + C / 2} y={1 * S + C / 2} value={1} />
    </svg>
  );
}

// SHORESIDE EXPANSE: 3pt per farm cluster not touching water or edge,
// 3pt per water cluster not touching farm or edge
function ShoresideExpanseDiagram() {
  // From the test grid (without right col and bottom row, edge = top+left):
  // Row 0: f f e e e    ← farm on top edge → X
  // Row 1: e e w f e    ← farm adj to water → X
  // Row 2: o w w e w    ← water cluster adj to farm → X; water(col4) not on edge, not adj farm → ★3
  // Row 3: e e e e w    ← water continues cluster with (2,4) → scores together
  // Row 4: e f f e e    ← farm not on edge, not adj water → ★3
  const cols = 5, rows = 5;
  const w = cols * S - GAP, h = rows * S - GAP;
  return (
    <svg width={w + S + 6} height={h + S + 6} viewBox={`-3 -3 ${w + S + 6} ${h + S + 6}`}>
      <EdgeBorder w={w} h={h} />
      {/* Fill all empty */}
      {Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) => <Empty key={`${r}-${c}`} col={c} row={r} />)
      )}
      {/* Row 0: farm, farm, empty, empty, empty */}
      <Cell col={0} row={0} type="farm" /><XMark x={C / 2} y={C / 2} />
      <Cell col={1} row={0} type="farm" /><XMark x={S + C / 2} y={C / 2} />
      {/* Row 1: empty, empty, water, farm, empty */}
      <Cell col={2} row={1} type="water" /><XMark x={2 * S + C / 2} y={S + C / 2} />
      <Cell col={3} row={1} type="farm" /><XMark x={3 * S + C / 2} y={S + C / 2} />
      {/* Row 2: village(other), water, water, empty, water */}
      <Other col={0} row={2} />
      <Cell col={1} row={2} type="water" /><XMark x={S + C / 2} y={2 * S + C / 2} />
      <Cell col={2} row={2} type="water" /><XMark x={2 * S + C / 2} y={2 * S + C / 2} />
      <Cell col={4} row={2} type="water" />
      {/* Row 3: empty, empty, empty, empty, water */}
      <Cell col={4} row={3} type="water" />
      {/* Row 4: empty, farm, farm, empty, empty */}
      <Cell col={1} row={4} type="farm" />
      <Cell col={2} row={4} type="farm" />
      {/* Star for water cluster (2,4)+(3,4) — virtual col 5 */}
      <Star x={5 * S + C / 2} y={2 * S + C / 2 + S / 2} value={3} />
      {/* Star for farm cluster (4,1)+(4,2) — below, centered between the two farms */}
      <Star x={1 * S + C / 2 + S / 2} y={5 * S + C / 2} value={3} />
    </svg>
  );
}

// MAGES VALLEY: 2pt water adjacent (orthogonal) to mountain, 1pt farm adjacent to mountain
function MagesValleyDiagram() {
  const w = 3 * S - GAP, h = 3 * S - GAP;
  return (
    <svg width={w + 12} height={h + 12} viewBox={`-6 -6 ${w + 12} ${h + 12}`}>
      {/* Row 0: water★2, water★2, farm */}
      <Cell col={0} row={0} type="water" />
      <Cell col={1} row={0} type="water" /><Star x={S + C / 2} y={C / 2} value={2} />
      <Cell col={2} row={0} type="farm" />
      {/* Row 1: water, mountain, farm★1 */}
      <Cell col={0} row={1} type="water" />
      <Cell col={1} row={1} type="mountain" />
      <Cell col={2} row={1} type="farm" /><Star x={2 * S + C / 2} y={S + C / 2} value={1} />
      {/* Row 2: empty, farm★1, empty */}
      <Empty col={0} row={2} />
      <Cell col={1} row={2} type="farm" /><Star x={S + C / 2} y={2 * S + C / 2} value={1} />
      <Empty col={2} row={2} />
      {/* water at (0,0): adj to mountain? neighbors: (0,1)=water, (1,0)=water. NOT adj to mountain */}
      {/* water at (1,0): adj to mountain? neighbors: (0,0)=water, (2,0)=empty, (1,1)=mountain ✓ */}
      <Star x={C / 2} y={S + C / 2} value={2} />
    </svg>
  );
}

// ── SPACE DIAGRAMS ──

// BORDERLANDS: 6pt per complete row or complete column
function BorderlandsDiagram() {
  const cols = 5, rows = 5;
  // 5x5 grid + virtual row -1 for col star, virtual col 5 for row star
  const vw = 6 * S - GAP, vh = 6 * S - GAP;
  const w = cols * S - GAP, h = rows * S - GAP;
  return (
    <svg width={vw + 6} height={vh + 6} viewBox={`-3 ${-S - 3} ${vw + 6} ${vh + 6}`}>
      <DashedBorder w={w} h={h} />
      {Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) => <Empty key={`${r}-${c}`} col={c} row={r} />)
      )}
      {/* Full row 1 */}
      {Array.from({ length: cols }, (_, c) => <Cell key={`row-${c}`} col={c} row={1} type="any" />)}
      {/* Full column 3 */}
      {Array.from({ length: rows }, (_, r) => <Cell key={`col-${r}`} col={3} row={r} type="any" />)}
      {/* Horizontal <----> arrow through middle of row 1 */}
      <HArrow x1={0} x2={w} y={1 * S + C / 2} />
      {/* ★6 in virtual col 5, row 1 */}
      <Star x={5 * S + C / 2} y={1 * S + C / 2} value={6} />
      {/* Vertical <----> arrow through middle of col 3 */}
      <VArrow y1={0} y2={h} x={3 * S + C / 2} />
      {/* ★6 in virtual row -1, col 3 */}
      <Star x={3 * S + C / 2} y={-1 * S + C / 2} value={6} />
    </svg>
  );
}

// THE CAULDRONS: 1pt per empty space surrounded on all 4 sides (edge counts as surrounded)
function CauldronsDiagram() {
  const w = 3 * S - GAP, h = 3 * S - GAP;
  return (
    <svg width={w + 12} height={h + 12} viewBox={`-6 -6 ${w + 12} ${h + 12}`}>
      <EdgeBorder w={w} h={h} />
      {/* Row 0: empty★(edge top+left), any, any */}
      <Empty col={0} row={0} /><Star x={C / 2} y={C / 2} value={1} />
      <Cell col={1} row={0} type="any" /><Cell col={2} row={0} type="any" />
      {/* Row 1: any, empty★(surrounded), any */}
      <Cell col={0} row={1} type="any" />
      <Empty col={1} row={1} /><Star x={S + C / 2} y={S + C / 2} value={1} />
      <Cell col={2} row={1} type="any" />
      {/* Row 2: empty (not surrounded - bottom open), any, empty (not surrounded - right+bottom open) */}
      <Empty col={0} row={2} />
      <Cell col={1} row={2} type="any" />
      <Empty col={2} row={2} />
    </svg>
  );
}

// THE BROKEN ROAD: 3pt per complete diagonal (edge to edge, bottom-left to top-right)
function BrokenRoadDiagram() {
  // 4x4 grid + virtual row -1 and col 4 for stars
  const w = 4 * S - GAP, h = 4 * S - GAP;
  const dArrow = (cx: number, cy: number, len: number) => {
    const d = len / 2 * 0.7;
    return (
      <g>
        <line x1={cx - d} y1={cy + d} x2={cx + d} y2={cy - d} stroke="#1a1008" strokeWidth={4} />
        <polygon points={`${cx - d},${cy + d} ${cx - d + 6},${cy + d - 1} ${cx - d + 1},${cy + d - 6}`} fill="#1a1008" />
        <polygon points={`${cx + d},${cy - d} ${cx + d - 6},${cy - d + 1} ${cx + d - 1},${cy - d + 6}`} fill="#1a1008" />
        <line x1={cx - d} y1={cy + d} x2={cx + d} y2={cy - d} stroke="#f1c40f" strokeWidth={2.5} />
        <polygon points={`${cx - d},${cy + d} ${cx - d + 5},${cy + d - 1} ${cx - d + 1},${cy + d - 5}`} fill="#f1c40f" />
        <polygon points={`${cx + d},${cy - d} ${cx + d - 5},${cy - d + 1} ${cx + d - 1},${cy - d + 5}`} fill="#f1c40f" />
      </g>
    );
  };
  return (
    <svg width={w + 6} height={5 * S + 6} viewBox={`-3 ${-S - 3} ${w + 6} ${5 * S + 6}`}>
      {/* Map edges — top and left only */}
      <EdgeBorder w={w} h={h} />
      {Array.from({ length: 4 }, (_, r) =>
        Array.from({ length: 4 }, (_, c) => <Empty key={`${r}-${c}`} col={c} row={r} />)
      )}
      {/* Main diagonal: (3,0)->(2,1)->(1,2)->(0,3) */}
      <Cell col={0} row={3} type="any" /><Cell col={1} row={2} type="any" />
      <Cell col={2} row={1} type="any" /><Cell col={3} row={0} type="any" />
      {/* <----> diagonal line with arrowheads on main diagonal */}
      {dArrow((C / 2 + 3 * S + C / 2) / 2, (3 * S + C / 2 + C / 2) / 2, w * 1.1)}
      {/* ★3 in virtual row -1 above end of diagonal (col 3) */}
      <Star x={3 * S + C / 2} y={-1 * S + C / 2} value={3} />
      {/* Corner cell (0,0) = single cell diagonal */}
      <Cell col={0} row={0} type="any" />
      {/* Diagonal <-> arrow on the single tile (parallel to main diagonal) */}
      {dArrow(C / 2, C / 2, C * 0.9)}
      {/* ★3 in virtual row -1 for corner diagonal */}
      <Star x={0 * S + C / 2} y={-1 * S + C / 2} value={3} />
      {/* Empty tile bottom-right — doesn't complete a diagonal, no score */}
      <Cell col={3} row={3} type="any" />
    </svg>
  );
}

// LOST BARONY: 3pt per side of the largest filled square (nxn = n×3)
function LostBaronyDiagram() {
  // 3x3 grid + virtual row -1 for stars
  const w = 3 * S - GAP, h = 3 * S - GAP;
  return (
    <svg width={w + 6} height={4 * S + 6} viewBox={`-3 ${-S - 3} ${w + 6} ${4 * S + 6}`}>
      <DashedBorder w={w} h={h} />
      {/* 3x3 grid, all empty dashed */}
      {Array.from({ length: 3 }, (_, r) =>
        Array.from({ length: 3 }, (_, c) => <Empty key={`${r}-${c}`} col={c} row={r} />)
      )}
      {/* 2x2 filled square in top-left */}
      <Cell col={0} row={0} type="any" /><Cell col={1} row={0} type="any" />
      <Cell col={0} row={1} type="any" /><Cell col={1} row={1} type="any" />
      {/* Diagonal <----> with arrowheads (top-left to bottom-right) */}
      {(() => {
        const cx = (0 + 1 * S + C) / 2;
        const cy = (0 + 1 * S + C) / 2;
        const d = (1 * S + C) / 2 * 0.85;
        return (
          <g>
            <line x1={cx - d} y1={cy - d} x2={cx + d} y2={cy + d} stroke="#1a1008" strokeWidth={4} />
            <polygon points={`${cx - d},${cy - d} ${cx - d + 6},${cy - d + 1} ${cx - d + 1},${cy - d + 6}`} fill="#1a1008" />
            <polygon points={`${cx + d},${cy + d} ${cx + d - 6},${cy + d - 1} ${cx + d - 1},${cy + d - 6}`} fill="#1a1008" />
            <line x1={cx - d} y1={cy - d} x2={cx + d} y2={cy + d} stroke="#f1c40f" strokeWidth={2.5} />
            <polygon points={`${cx - d},${cy - d} ${cx - d + 5},${cy - d + 1} ${cx - d + 1},${cy - d + 5}`} fill="#f1c40f" />
            <polygon points={`${cx + d},${cy + d} ${cx + d - 5},${cy + d - 1} ${cx + d - 1},${cy + d - 5}`} fill="#f1c40f" />
          </g>
        );
      })()}
      {/* Stars in virtual row -1 */}
      <Star x={0 * S + C / 2} y={-1 * S + C / 2} value={3} />
      <Star x={1 * S + C / 2} y={-1 * S + C / 2} value={3} />
    </svg>
  );
}

// ── Card data ──

const SCORING_CARD_DATA: Record<string, {
  category: string;
  description: string;
  Diagram: () => JSX.Element;
}> = {
  'Sentinel Wood': { category: 'forest', description: '1★ per forest adjacent to the edge', Diagram: SentinelWoodDiagram },
  'Greenbough': { category: 'forest', description: '1★ per row and column with forest', Diagram: GreenboughDiagram },
  'Treetower': { category: 'forest', description: '1★ per forest surrounded on all four sides', Diagram: TreetowerDiagram },
  'Stoneside Forest': { category: 'forest', description: '3★ per mountain connected to another by forest', Diagram: StonesideForestDiagram },
  'Wildholds': { category: 'village', description: '8★ per village cluster of 6 or more', Diagram: WildholdsDiagram },
  'Greengold Plains': { category: 'village', description: '3★ per village cluster adj. to 3+ terrain types', Diagram: GreengoldPlainsDiagram },
  'Shieldgate': { category: 'village', description: '2★ per village in the second largest cluster', Diagram: ShieldgateDiagram },
  'Great City': { category: 'village', description: '1★ per village in largest cluster not adj. to mountain', Diagram: GreatCityDiagram },
  'Canal Lake': { category: 'land+water', description: '1★ per water adj. to farm and vice versa', Diagram: CanalLakeDiagram },
  'The Golden Granary': { category: 'land+water', description: '3★ farm on ruins, 1★ water adj. to ruins', Diagram: GoldenGranaryDiagram },
  'Shoreside Expanse': { category: 'land+water', description: '3★ per farm cluster not touching water or edge. 3★ per water cluster not touching farm or edge', Diagram: ShoresideExpanseDiagram },
  'Mages Valley': { category: 'land+water', description: '2★ water adj. to mountain, 1★ farm adj. to mountain', Diagram: MagesValleyDiagram },
  'Borderlands': { category: 'space', description: '6★ per complete row or column', Diagram: BorderlandsDiagram },
  'The Cauldrons': { category: 'space', description: '1★ per empty surrounded on all sides or edge', Diagram: CauldronsDiagram },
  'The Broken Road': { category: 'space', description: '3★ per complete diagonal, corners count', Diagram: BrokenRoadDiagram },
  'Lost Barony': { category: 'space', description: 'n×3★ for largest n×n filled square', Diagram: LostBaronyDiagram },
};

const ALL_SCORING_CARD_NAMES = Object.keys(SCORING_CARD_DATA);

// ── Component ──

export function RenderedScoringCard({ name, isActive = true, onClick, tileSetId = 'basic' }: RenderedScoringCardProps) {
  const data = SCORING_CARD_DATA[name];
  if (!data) return null;

  const accentColor = CATEGORY_COLORS[data.category] || '#6b5a48';
  const { Diagram } = data;

  return (
    <TileSetContext.Provider value={tileSetId}>
    <div
      onClick={onClick}
      style={{
        width: CARD_W,
        height: 250,
        background: '#3a2a1a',
        borderRadius: 12,
        border: isActive ? `2px solid ${accentColor}` : '2px solid #5a4a3a',
        boxShadow: isActive
          ? '0 4px 16px rgba(60, 30, 0, 0.3)'
          : '0 4px 16px rgba(60, 30, 0, 0.15)',
        overflow: 'hidden',
        opacity: isActive ? 1 : 0.55,
        cursor: onClick ? 'pointer' : 'default',
        transition: 'opacity 0.2s',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Header — fixed */}
      <div style={{ padding: '10px 12px 6px', borderBottom: `2px solid ${accentColor}`, flexShrink: 0 }}>
        <h3 style={{
          margin: 0, fontFamily: 'Newsreader, Georgia, serif', fontStyle: 'italic',
          fontWeight: 700, fontSize: 14, color: '#e8e0d0', lineHeight: 1.2, textAlign: 'center',
        }}>{name}</h3>
      </div>
      {/* Diagram — fills space, SVG scales to fit */}
      <div className="scoring-diagram" style={{ flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '4px 8px' }}>
        <Diagram />
      </div>
      <style>{`.scoring-diagram svg { max-width: 100%; max-height: 100%; height: auto; }`}</style>
      {/* Description — fixed bottom */}
      <div style={{ padding: '2px 12px 10px', fontSize: 10, color: '#c8bea8', textAlign: 'center', lineHeight: 1.3, flexShrink: 0 }}>
        {data.description}
      </div>
    </div>
    </TileSetContext.Provider>
  );
}

export { SCORING_CARD_DATA, ALL_SCORING_CARD_NAMES };
