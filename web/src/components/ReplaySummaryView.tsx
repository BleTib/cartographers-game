import { useEffect, useMemo, useState } from 'react';
import {
  BOARD_SIZE,
  PlayerScore,
  ReplayData,
  RUINS,
  ScoringCardInfo,
  SEASON_EDICTS,
  TILES,
} from '../types';
import { RenderedScoringCard } from './RenderedScoringCard';

interface ReplaySummaryViewProps {
  heading?: string;
  subtitle?: string;
  finalScores: PlayerScore[];
  replayData?: ReplayData | null;
  scoringCards?: Record<string, ScoringCardInfo> | null;
  action?: React.ReactNode;
}

function renderReadonlyBoard(board: number[][]) {
  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: `repeat(${BOARD_SIZE}, 14px)`,
      gap: '1px',
      backgroundColor: '#222',
      padding: '2px',
      borderRadius: '4px',
      width: 'fit-content',
      marginTop: '8px',
    }}>
      {board.flatMap((row, rowIndex) =>
        row.map((tile, colIndex) => {
          const isRuin = RUINS.some(([ruinRow, ruinCol]) => ruinRow === rowIndex && ruinCol === colIndex);
          const label = tile === TILES.mountain ? 'M' : ((tile === TILES.empty || tile === TILES.playable) && isRuin ? 'R' : '');

          return (
          <div
            key={`${rowIndex}-${colIndex}`}
            style={{
              width: '14px',
              height: '14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: tile === TILES.empty || tile === TILES.playable
                ? '#d8c3a5'
                : tile === TILES.water
                  ? '#3f78b3'
                  : tile === TILES.farm
                    ? '#d1ad33'
                    : tile === TILES.village
                      ? '#9f3126'
                      : tile === TILES.forest
                        ? '#22884b'
                        : tile === TILES.monster
                          ? '#6f3789'
                          : '#6f7778',
              color: '#1f1f1f',
              fontSize: '10px',
              fontWeight: 700,
              fontFamily: 'Georgia, serif',
            }}
          >
            {label}
          </div>
          );
        }),
      )}
    </div>
  );
}


function getOrderedSeasonsFromScores(score?: PlayerScore | null): string[] {
  if (!score?.season_scores) {
    return [];
  }

  return ['Spring', 'Summer', 'Fall', 'Winter'].filter((season) => typeof score.season_scores?.[season] === 'number');
}

export function ReplaySummaryView({
  heading,
  subtitle,
  finalScores,
  replayData,
  scoringCards,
  action,
}: ReplaySummaryViewProps) {
  const [selectedPlayerId, setSelectedPlayerId] = useState<number | null>(null);
  const [selectedBoardView, setSelectedBoardView] = useState<'final' | string>('final');
  const [replayStepIndex, setReplayStepIndex] = useState(0);

  const replaySteps = replayData?.steps || [];
  const replayStep = replaySteps[replayStepIndex] || null;
  const replayEdicts = replayStep?.season ? (SEASON_EDICTS[replayStep.season] || []) : [];

  const selectedFinalScore = finalScores.length > 0
    ? (selectedPlayerId === null
        ? finalScores[0]
        : finalScores.find((score) => score.player_id === selectedPlayerId) || finalScores[0])
    : null;

  const availableSeasonBoardViews = useMemo(() => {
    if (!selectedFinalScore) {
      return [] as string[];
    }

    const ordered = getOrderedSeasonsFromScores(selectedFinalScore);
    return ordered.filter((season) => {
      const replaySeasonBoard = replayData?.season_end_boards?.[season]?.[selectedFinalScore.player_id];
      return !!selectedFinalScore.season_end_boards?.[season] || !!replaySeasonBoard;
    });
  }, [replayData, selectedFinalScore]);

  const showSeparateFinalBoardView = !availableSeasonBoardViews.includes('Winter');

  const selectedFinalBoard = useMemo(() => {
    if (!selectedFinalScore) {
      return null;
    }

    if (selectedBoardView === 'final') {
      return selectedFinalScore.board || null;
    }

    return selectedFinalScore.season_end_boards?.[selectedBoardView]
      || replayData?.season_end_boards?.[selectedBoardView]?.[selectedFinalScore.player_id]
      || null;
  }, [replayData, selectedBoardView, selectedFinalScore]);

  useEffect(() => {
    if (!finalScores.length) {
      return;
    }
    if (selectedPlayerId === null || !finalScores.some((score) => score.player_id === selectedPlayerId)) {
      setSelectedPlayerId(finalScores[0].player_id);
    }
  }, [finalScores, selectedPlayerId]);

  useEffect(() => {
    if (selectedBoardView === 'final') {
      if (!showSeparateFinalBoardView) {
        setSelectedBoardView('Winter');
      }
      return;
    }
    if (!availableSeasonBoardViews.includes(selectedBoardView)) {
      setSelectedBoardView(showSeparateFinalBoardView ? 'final' : 'Winter');
    }
  }, [availableSeasonBoardViews, selectedBoardView, showSeparateFinalBoardView]);

  useEffect(() => {
    setSelectedBoardView(showSeparateFinalBoardView ? 'final' : 'Winter');
  }, [selectedPlayerId, showSeparateFinalBoardView]);

  useEffect(() => {
    setReplayStepIndex(0);
  }, [replayData]);

  if (!finalScores.length) {
    return null;
  }

  return (
    <>
      {heading && <h1 style={{ textAlign: 'center', color: '#2c5530' }}>{heading}</h1>}
      {subtitle && <div style={{ textAlign: 'center', color: '#666', marginBottom: '16px' }}>{subtitle}</div>}

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '12px' }}>
        <div />
        {action}
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(300px, 1fr) minmax(320px, 1.2fr)',
        gap: '16px',
        alignItems: 'start',
      }}>
        <div style={{ backgroundColor: '#f9f9f9', padding: '16px', borderRadius: '10px', border: '2px solid #ddd' }}>
          <h2 style={{ marginTop: 0 }}>Final Scores</h2>
          <div style={{ fontSize: '13px', color: '#666', marginBottom: '10px' }}>
            Click a player to inspect their board and point breakdown.
          </div>
          <ol style={{ fontSize: '18px', margin: 0, paddingLeft: '24px' }}>
            {finalScores.map((score, index) => {
              const isSelected = selectedFinalScore?.player_id === score.player_id;
              return (
                <li key={score.player_id} style={{ marginBottom: '10px' }}>
                  <button
                    onClick={() => setSelectedPlayerId(score.player_id)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '10px',
                      backgroundColor: isSelected ? '#e8f5e9' : (index === 0 ? '#fff9c4' : 'white'),
                      borderRadius: '6px',
                      border: isSelected ? '2px solid #2c5530' : (index === 0 ? '2px solid #f1c40f' : '1px solid #ddd'),
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', alignItems: 'center' }}>
                      <strong>{score.username}</strong>
                      <span style={{ fontWeight: 'bold' }}>{score.total_score} points</span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>

        <div style={{ backgroundColor: '#f9f9f9', padding: '16px', borderRadius: '10px', border: '2px solid #ddd' }}>
          {selectedFinalScore && (
            <>
              <h2 style={{ marginTop: 0, marginBottom: '10px' }}>{selectedFinalScore.username}</h2>

              <div style={{ fontSize: '13px', color: '#444', marginBottom: '14px' }}>
                {Object.entries(selectedFinalScore.season_scores || {}).map(([seasonName, seasonTotal]) => {
                  const edicts = selectedFinalScore.season_edict_scores?.[seasonName] || {};
                  const coins = selectedFinalScore.season_coin_scores?.[seasonName] ?? 0;
                  const monsters = selectedFinalScore.season_monster_penalties?.[seasonName] ?? 0;
                  return (
                    <div key={`${selectedFinalScore.player_id}-${seasonName}`} style={{ marginBottom: '8px', padding: '8px 10px', border: '1px solid #ddd', borderRadius: '6px', backgroundColor: 'white' }}>
                      <div style={{ fontWeight: 'bold', marginBottom: '6px', display: 'flex', justifyContent: 'space-between' }}>
                        <span>{seasonName}</span>
                        <span>{seasonTotal} pts</span>
                      </div>
                      <div style={{ fontSize: '12px', color: '#555', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        {Object.entries(edicts).map(([edict, entry]) => (
                          <div key={edict} style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span style={{ color: '#777' }}>{entry.card_name} ({edict})</span>
                            <span>{entry.score} pts</span>
                          </div>
                        ))}
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: '#777' }}>Coins</span>
                          <span>{coins} pts</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: '#b71c1c' }}>Monster penalty</span>
                          <span style={{ color: '#b71c1c' }}>-{Math.abs(monsters)} pts</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div style={{ fontWeight: 'bold', marginTop: '4px' }}>Total: {selectedFinalScore.total_score} points</div>
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
                {availableSeasonBoardViews.map((season) => (
                  <button
                    key={`${selectedFinalScore.player_id}-${season}-board-view`}
                    onClick={() => setSelectedBoardView(season)}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '999px',
                      border: selectedBoardView === season ? '2px solid #2c5530' : '1px solid #ccc',
                      backgroundColor: selectedBoardView === season ? '#e8f5e9' : 'white',
                      cursor: 'pointer',
                      fontWeight: 600,
                    }}
                  >
                    {season === 'Winter' && !showSeparateFinalBoardView ? 'Winter (Final)' : season}
                  </button>
                ))}
                {showSeparateFinalBoardView && (
                  <button
                    onClick={() => setSelectedBoardView('final')}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '999px',
                      border: selectedBoardView === 'final' ? '2px solid #2c5530' : '1px solid #ccc',
                      backgroundColor: selectedBoardView === 'final' ? '#e8f5e9' : 'white',
                      cursor: 'pointer',
                      fontWeight: 600,
                    }}
                  >
                    Final
                  </button>
                )}
              </div>

              {selectedFinalBoard ? renderReadonlyBoard(selectedFinalBoard) : (
                <div style={{ fontSize: '12px', color: '#777' }}>Board unavailable for this view.</div>
              )}
            </>
          )}
        </div>
      </div>

      {replayStep && (
        <div style={{ marginTop: '16px', backgroundColor: '#f9f9f9', padding: '16px', borderRadius: '10px', border: '2px solid #ddd' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '12px' }}>
            <div>
              <h2 style={{ margin: 0 }}>Replay</h2>
              <div style={{ fontSize: '13px', color: '#666' }}>
                {replayStep.label}{replayStep.season ? ` - ${replayStep.season}` : ''}
                {replayStep.is_season_end ? ' - season end' : ''}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button onClick={() => setReplayStepIndex((current) => Math.max(0, current - 1))} disabled={replayStepIndex === 0} style={{ padding: '8px 12px', borderRadius: '6px', border: '1px solid #ccc', cursor: replayStepIndex === 0 ? 'not-allowed' : 'pointer' }}>Previous</button>
              <button onClick={() => setReplayStepIndex((current) => Math.min(replaySteps.length - 1, current + 1))} disabled={replayStepIndex >= replaySteps.length - 1} style={{ padding: '8px 12px', borderRadius: '6px', border: '1px solid #ccc', cursor: replayStepIndex >= replaySteps.length - 1 ? 'not-allowed' : 'pointer' }}>Next</button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '14px' }}>
            <div style={{ backgroundColor: '#fffaf0', border: '1px solid #e7d6ac', borderRadius: '8px', padding: '12px' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#8b6b1f', marginBottom: '6px' }}>Current Card</div>
              <div style={{ fontSize: '18px', fontWeight: 700, color: '#2f2411', marginBottom: '6px' }}>{replayStep.card?.name || 'Setup'}</div>
              {replayStep.card ? (
                <div style={{ fontSize: '13px', color: '#6d5530', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                  <span>Time {replayStep.card.timecost}</span>
                  <span>{replayStep.card.types.join(', ')}</span>
                </div>
              ) : (
                <div style={{ fontSize: '13px', color: '#6d5530' }}>Initial boards before the first draw.</div>
              )}
            </div>

            <div style={{ backgroundColor: 'white', border: '1px solid #ddd', borderRadius: '8px', padding: '12px' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#666', marginBottom: '8px' }}>Season Timing</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', alignItems: 'baseline', marginBottom: '8px' }}>
                <strong style={{ fontSize: '18px', color: '#2c5530' }}>{replayStep.season || 'Game start'}</strong>
                <span style={{ fontSize: '14px', color: '#444' }}>{replayStep.season_time_after}/{replayStep.season_time_total || 0}</span>
              </div>
              <div style={{ height: '10px', backgroundColor: '#e6ece7', borderRadius: '999px', overflow: 'hidden' }}>
                <div style={{ width: `${replayStep.season_time_total ? Math.min(100, (replayStep.season_time_after / replayStep.season_time_total) * 100) : 0}%`, height: '100%', background: replayStep.is_season_end ? 'linear-gradient(90deg, #d97706, #f59e0b)' : 'linear-gradient(90deg, #2c5530, #58a05f)' }} />
              </div>
              <div style={{ fontSize: '12px', color: '#666', marginTop: '8px' }}>{replayStep.is_season_end ? 'This step ends the season.' : `Before card: ${replayStep.season_time_spent}/${replayStep.season_time_total || 0}`}</div>
              <div style={{ marginTop: '12px' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#666', marginBottom: '8px' }}>Current Edicts</div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {replayEdicts.length > 0 ? replayEdicts.map((edict) => {
                    const scoringCard = scoringCards?.[edict];
                    return (
                      <div key={`replay-edict-${edict}`} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px', borderRadius: '12px', backgroundColor: '#f3f6f4', border: '1px solid #d7dfda', color: '#2c5530', fontSize: '12px', fontWeight: 600 }}>
                        {scoringCard?.name ? (
                          <div style={{ transform: 'scale(0.35)', transformOrigin: 'top left', width: '63px', height: '88px', flexShrink: 0 }}>
                            <RenderedScoringCard name={scoringCard.name} isActive={true} />
                          </div>
                        ) : null}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <span>{edict}</span>
                          <span style={{ color: '#5c6b61', fontWeight: 500 }}>{scoringCard?.name || 'Unknown card'}</span>
                        </div>
                      </div>
                    );
                  }) : (
                    <div style={{ fontSize: '12px', color: '#777' }}>No active edicts for this step.</div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px' }}>
            {replayStep.players.map((playerBoard: any) => (
              <div key={`${replayStep.step}-${playerBoard.player_id}`} style={{ backgroundColor: 'white', border: '1px solid #ddd', borderRadius: '8px', padding: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', alignItems: 'center' }}>
                  <strong>{playerBoard.username}</strong>
                  <span style={{ fontSize: '12px', color: '#666' }}>{playerBoard.total_points} pts</span>
                </div>
                <div style={{ fontSize: '12px', color: '#c69200', marginTop: '4px' }}>Coins: {playerBoard.coins}</div>
                {renderReadonlyBoard(playerBoard.board)}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
