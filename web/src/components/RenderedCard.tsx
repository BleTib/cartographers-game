/** Rendered Explore Card — no images, pure SVG/CSS */

import { ExploreCard, TileType, TILES, TILE_COLORS } from '../types';

interface RenderedCardProps {
  card: ExploreCard;
  selectedShapeIndex: number;
  selectedTypeIndex: number;
  placementLocked?: boolean;
  ruinsDrawn?: boolean;
  onShapeChange: (index: number) => void;
  onTypeChange: (index: number) => void;
}

function ShapeSvg({
  shape,
  tileType,
  cellSize = 20,
  showGrid = true,
}: {
  shape: [number, number][];
  tileType: TileType;
  cellSize?: number;
  showGrid?: boolean;
}) {
  const minX = Math.min(...shape.map(([x]) => x));
  const minY = Math.min(...shape.map(([, y]) => y));
  const norm = shape.map(([x, y]) => [x - minX, y - minY] as [number, number]);
  const cols = Math.max(...norm.map(([x]) => x)) + 1;
  const rows = Math.max(...norm.map(([, y]) => y)) + 1;
  const pad = 1;
  const w = cols * cellSize + pad * 2;
  const h = rows * cellSize + pad * 2;
  const fill = TILE_COLORS[TILES[tileType]];

  // Build a set for quick lookup
  const filled = new Set(norm.map(([x, y]) => `${x},${y}`));

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      {/* Grid background cells */}
      {showGrid && Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) => {
          if (filled.has(`${c},${r}`)) return null;
          return (
            <rect
              key={`bg-${c}-${r}`}
              x={pad + c * cellSize}
              y={pad + r * cellSize}
              width={cellSize - 1}
              height={cellSize - 1}
              fill="none"
              stroke="rgba(0,0,0,0.08)"
              strokeWidth={0.5}
            />
          );
        })
      )}
      {/* Filled cells */}
      {norm.map(([x, y], i) => (
        <rect
          key={i}
          x={pad + x * cellSize}
          y={pad + y * cellSize}
          width={cellSize - 1}
          height={cellSize - 1}
          rx={2}
          fill={fill}
          stroke="rgba(0,0,0,0.3)"
          strokeWidth={1}
        />
      ))}
    </svg>
  );
}

function CoinBadge({ value }: { value: number }) {
  if (value <= 0) return null;
  return (
    <span style={{
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: 22,
      height: 22,
      borderRadius: '50%',
      backgroundColor: '#f1c40f',
      border: '2px solid #c9a20a',
      fontSize: 12,
      fontWeight: 800,
      color: '#5a4500',
      flexShrink: 0,
    }}>
      {value}
    </span>
  );
}

function TimeCostPips({ cost }: { cost: number }) {
  if (cost === 0) {
    return (
      <span style={{
        fontSize: 11,
        fontWeight: 700,
        color: '#888',
        letterSpacing: 1,
      }}>
        0
      </span>
    );
  }
  return (
    <div style={{ display: 'flex', gap: 3 }}>
      {Array.from({ length: cost }, (_, i) => (
        <svg key={i} width={14} height={14} viewBox="0 0 14 14">
          <polygon
            points="7,1 9,5 13,5 10,8 11,12 7,10 3,12 4,8 1,5 5,5"
            fill="#163421"
          />
        </svg>
      ))}
    </div>
  );
}

function TerrainPicker({
  types,
  selectedIndex,
  onSelect,
  disabled,
}: {
  types: string[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  disabled?: boolean;
}) {
  if (types.length === 0) return null;
  // Match the ShapeSvg cell rendering: cellSize=18, rect is cellSize-1=17, with 1px stroke
  const size = 17;
  return (
    <div style={{
      display: 'flex',
      gap: 5,
      alignItems: 'center',
      justifyContent: 'center',
    }}>
      {types.map((t, idx) => (
        <svg
          key={t}
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          onClick={() => { if (!disabled) onSelect(idx); }}
          style={{
            cursor: disabled ? 'not-allowed' : 'pointer',
            opacity: idx === selectedIndex ? 1 : 0.45,
            transition: 'opacity 0.15s',
          }}
        >
          <rect
            x={0}
            y={0}
            width={size}
            height={size}
            rx={2}
            fill={TILE_COLORS[TILES[t as TileType]]}
            stroke={idx === selectedIndex ? 'rgba(0,0,0,0.3)' : 'rgba(0,0,0,0.15)'}
            strokeWidth={1}
          />
        </svg>
      ))}
    </div>
  );
}

// Ruins icon: Two columns with scattered stone blocks
function RuinsArchG() {
  return (
    <svg width={100} height={110} viewBox="0 0 100 110">
      {/* Ground line */}
      <line x1={5} y1={100} x2={95} y2={100} stroke="#6b5a48" strokeWidth={0.8} />

      {/* Left column — tall */}
      <rect x={18} y={15} width={14} height={85} fill="#8a7560" stroke="#6b5a48" strokeWidth={1} />
      <rect x={16} y={10} width={18} height={7} fill="#97876f" stroke="#6b5a48" strokeWidth={0.8} />
      <rect x={16} y={98} width={18} height={5} fill="#97876f" stroke="#6b5a48" strokeWidth={0.8} />
      {/* Cracks */}
      <line x1={21} y1={35} x2={29} y2={42} stroke="#6b5a48" strokeWidth={0.6} />
      <line x1={27} y1={65} x2={21} y2={72} stroke="#6b5a48" strokeWidth={0.6} />

      {/* Right column — shorter, broken */}
      <rect x={68} y={50} width={14} height={50} fill="#8a7560" stroke="#6b5a48" strokeWidth={1} />
      <rect x={66} y={98} width={18} height={5} fill="#97876f" stroke="#6b5a48" strokeWidth={0.8} />
      <polygon points="68,50 71,42 75,50 79,44 82,50" fill="#8a7560" stroke="#6b5a48" strokeWidth={0.8} />
      <line x1={71} y1={70} x2={78} y2={76} stroke="#6b5a48" strokeWidth={0.6} />

      {/* Scattered stone blocks */}
      <rect x={40} y={92} width={14} height={10} fill="#97876f" stroke="#6b5a48" strokeWidth={0.8} />
      <rect x={44} y={82} width={11} height={9} fill="#8a7560" stroke="#6b5a48" strokeWidth={0.8} />
      <rect x={56} y={94} width={9} height={7} fill="#7d6e58" stroke="#6b5a48" strokeWidth={0.7} />
      <rect x={37} y={96} width={7} height={5} fill="#8a7560" stroke="#6b5a48" strokeWidth={0.6} />

      {/* Small debris */}
      <circle cx={62} cy={99} r={2} fill="#7d6e58" stroke="#6b5a48" strokeWidth={0.5} />
      <circle cx={36} cy={100} r={1.5} fill="#97876f" stroke="#6b5a48" strokeWidth={0.5} />
    </svg>
  );
}


export function RenderedCard({
  card,
  selectedShapeIndex,
  selectedTypeIndex,
  placementLocked = false,
  ruinsDrawn = false,
  onShapeChange,
  onTypeChange,
}: RenderedCardProps) {
  const isRuinsCard = card.types.length === 0 && card.shapes.length === 0;
  const currentType = (card.types[selectedTypeIndex] || 'water') as TileType;
  const hasMultipleShapes = card.shapes.length > 1;

  if (isRuinsCard) {
    return (
      <div style={{
        width: 220,
        height: 240,
        background: 'linear-gradient(180deg, #e8dcc4 0%, #d9ccb0 40%, #cfc0a0 100%)',
        borderRadius: 12,
        border: '2px solid #8a7560',
        boxShadow: '0 4px 16px rgba(60, 30, 0, 0.2), inset 0 1px 0 rgba(255,255,255,0.2)',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}>
        {/* Header */}
        <div style={{
          height: 40,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          padding: '0 14px',
          flexShrink: 0,
        }}>
          <h3 style={{
            margin: 0,
            fontFamily: 'Newsreader, Georgia, serif',
            fontStyle: 'italic',
            fontWeight: 700,
            fontSize: 16,
            color: '#5a4a3a',
            lineHeight: 1.2,
          }}>
            Ruins
          </h3>
        </div>

        {/* Arch illustration — fills remaining space */}
        <div style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
          <RuinsArchG />
        </div>
      </div>
    );
  }

  return (
    <div style={{
      width: 220,
      height: 240,
      background: 'linear-gradient(180deg, #f5ead0 0%, #ede0c4 40%, #e6d5b0 100%)',
      borderRadius: 12,
      border: ruinsDrawn
        ? '2px solid #d68910'
        : '2px solid #a08060',
      boxShadow: '0 4px 16px rgba(60, 30, 0, 0.15), inset 0 1px 0 rgba(255,255,255,0.3)',
      overflow: 'hidden',
      opacity: placementLocked ? 0.6 : 1,
      transition: 'opacity 0.2s',
      display: 'flex',
      flexDirection: 'column',
    }}>
      {/* Header: Name + Time — fixed height */}
      <div style={{
        height: 40,
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '0 14px',
        flexShrink: 0,
      }}>
        <h3 style={{
          margin: 0,
          fontFamily: 'Newsreader, Georgia, serif',
          fontStyle: 'italic',
          fontWeight: 700,
          fontSize: 16,
          color: '#3a2a1a',
          lineHeight: 1.2,
        }}>
          {card.name}
        </h3>
        <TimeCostPips cost={card.timecost} />
      </div>

      {/* Terrain type picker — fixed height */}
      <div style={{
        height: 28,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0 14px',
        flexShrink: 0,
      }}>
        <TerrainPicker
          types={card.types}
          selectedIndex={selectedTypeIndex}
          onSelect={onTypeChange}
          disabled={placementLocked}
        />
      </div>

      {/* Golden separator between types and shapes */}
      <div style={{
        height: 2,
        margin: '0 14px',
        background: 'linear-gradient(90deg, transparent, #c4a870, transparent)',
        flexShrink: 0,
      }} />

      {/* Main shape display area — fills remaining space */}
      <div style={{
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0 14px',
      }}>
        {hasMultipleShapes ? (
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            {card.shapes.map((shape, idx) => (
              <div
                key={idx}
                onClick={() => { if (!placementLocked) onShapeChange(idx); }}
                style={{
                  cursor: placementLocked ? 'not-allowed' : 'pointer',
                  padding: 6,
                  borderRadius: 8,
                  border: idx === selectedShapeIndex
                    ? '2px solid #3a2a1a'
                    : '2px solid transparent',
                  backgroundColor: idx === selectedShapeIndex
                    ? 'rgba(255,255,255,0.4)'
                    : 'rgba(255,255,255,0.15)',
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  transition: 'border-color 0.15s, background-color 0.15s',
                }}
              >
                <ShapeSvg shape={shape} tileType={currentType} cellSize={18} />
                <CoinBadge value={card.coins[idx]} />
              </div>
            ))}
          </div>
        ) : card.shapes.length === 1 ? (
          <div style={{
            padding: 8,
            borderRadius: 8,
            backgroundColor: 'rgba(255,255,255,0.25)',
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
          }}>
            <ShapeSvg shape={card.shapes[0]} tileType={currentType} cellSize={22} />
            <CoinBadge value={card.coins[0]} />
          </div>
        ) : null}
      </div>

      {/* Ruins badge */}
      {ruinsDrawn && (
        <div style={{
          padding: '6px 14px',
          display: 'flex',
          justifyContent: 'center',
          flexShrink: 0,
        }}>
          <span style={{
            padding: '4px 12px',
            borderRadius: 999,
            backgroundColor: 'rgba(122, 75, 0, 0.85)',
            color: 'white',
            fontSize: 11,
            fontWeight: 800,
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
          }}>
            Ruins
          </span>
        </div>
      )}

    </div>
  );
}
