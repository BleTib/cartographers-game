/** Explore Card Display Component with rendered card and popup */

import React, { useState } from 'react';
import { ExploreCard } from '../types';
import { RenderedCard } from './RenderedCard';

interface CardDisplayProps {
  card: ExploreCard;
  selectedShapeIndex: number;
  selectedTypeIndex: number;
  placementLocked?: boolean;
  ruinsDrawn?: boolean;
  onShapeChange: (index: number) => void;
  onTypeChange: (index: number) => void;
}

// Card popup overlay component
function CardPopup({ children, onClose, dismissible = true, scale = 1.5 }: { children: React.ReactNode; onClose: () => void; dismissible?: boolean; scale?: number }) {
  return (
    <div
      onClick={dismissible ? onClose : undefined}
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
        cursor: dismissible ? 'pointer' : 'default',
      }}
    >
      <div onClick={(e) => e.stopPropagation()} style={{ transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

export { CardPopup };

export function CardDisplay({
  card,
  selectedShapeIndex,
  selectedTypeIndex,
  placementLocked = false,
  ruinsDrawn = false,
  onShapeChange,
  onTypeChange,
}: CardDisplayProps) {
  const [showPopup, setShowPopup] = useState(false);

  return (
    <div className="card-display">
      <div
        onClick={() => setShowPopup(true)}
        style={{ cursor: 'pointer', opacity: placementLocked ? 0.55 : 1 }}
        title="Click to enlarge"
      >
        <RenderedCard
          card={card}
          selectedShapeIndex={selectedShapeIndex}
          selectedTypeIndex={selectedTypeIndex}
          placementLocked={placementLocked}
          ruinsDrawn={ruinsDrawn}
          onShapeChange={onShapeChange}
          onTypeChange={onTypeChange}
        />
      </div>

      {showPopup && (
        <CardPopup onClose={() => setShowPopup(false)}>
          <RenderedCard
            card={card}
            selectedShapeIndex={selectedShapeIndex}
            selectedTypeIndex={selectedTypeIndex}
            placementLocked={placementLocked}
            ruinsDrawn={ruinsDrawn}
            onShapeChange={onShapeChange}
            onTypeChange={onTypeChange}
          />
        </CardPopup>
      )}
    </div>
  );
}
