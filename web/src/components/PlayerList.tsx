/** Player List Component */

import { Player } from '../types';

interface PlayerListProps {
  players: Player[];
  currentPlayerId: number;
  showSeasonScores?: boolean;
  currentSeason?: string | null;
}

const SEASONS = ['Spring', 'Summer', 'Fall', 'Winter'] as const;

export function PlayerList({ players, currentPlayerId, showSeasonScores = false, currentSeason = null }: PlayerListProps) {
  const sortedPlayers = [...players].sort((a, b) => {
    const pointsDiff = (b.points ?? 0) - (a.points ?? 0);
    if (pointsDiff !== 0) return pointsDiff;
    return a.username.localeCompare(b.username);
  });

  if (showSeasonScores) {
    return (
      <div className="player-list" style={{
        padding: '16px',
        background: 'linear-gradient(180deg, #fffdf8 0%, #f7f1e5 100%)',
        borderRadius: '18px',
        border: '1px solid rgba(125, 93, 58, 0.18)',
        boxShadow: '0 18px 36px rgba(63, 39, 18, 0.08)',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '12px' }}>
          <h3 style={{ margin: 0, color: '#3f2f21' }}>Players & Scores</h3>
          <span style={{ fontSize: '12px', color: '#7a6a57', fontWeight: 700 }}>
            {players.length} players
          </span>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(160px, 1.6fr) repeat(4, minmax(52px, 0.7fr)) minmax(66px, 0.8fr)',
          gap: '8px',
          alignItems: 'stretch',
        }}>
          <div style={{ fontSize: '11px', fontWeight: 800, color: '#7a6a57', textTransform: 'uppercase', letterSpacing: '0.08em', padding: '0 4px' }}>
            Player
          </div>
          {SEASONS.map((season) => (
            <div
              key={`header-${season}`}
              style={{
                fontSize: '11px',
                fontWeight: 800,
                color: currentSeason === season ? '#1e4d2b' : '#7a6a57',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                textAlign: 'center',
                padding: '0 4px',
              }}
            >
              {season.slice(0, 2)}
            </div>
          ))}
          <div style={{ fontSize: '11px', fontWeight: 800, color: '#7a6a57', textTransform: 'uppercase', letterSpacing: '0.08em', textAlign: 'center', padding: '0 4px' }}>
            Total
          </div>

          {sortedPlayers.map((player, index) => {
            const isCurrentPlayer = player.player_id === currentPlayerId;
            return (
              <>
                <div
                  key={`${player.player_id}-name`}
                  style={{
                    padding: '12px 10px',
                    backgroundColor: isCurrentPlayer ? '#eef6ff' : 'rgba(255, 255, 255, 0.9)',
                    borderRadius: '12px',
                    border: isCurrentPlayer ? '1px solid #7bb6ff' : '1px solid rgba(125, 93, 58, 0.14)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.7)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '5px' }}>
                    <span style={{
                      width: '22px',
                      height: '22px',
                      borderRadius: '999px',
                      backgroundColor: index === 0 ? '#d4af37' : '#ded6c6',
                      color: index === 0 ? '#4a3311' : '#5d4d3b',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '12px',
                      fontWeight: 800,
                      flexShrink: 0,
                    }}>
                      {index + 1}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 800, color: '#2f2419', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {player.username}
                        {isCurrentPlayer && ' (You)'}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {player.is_host && (
                      <span style={{ backgroundColor: '#f1c40f', color: '#4a3b00', padding: '2px 6px', borderRadius: '999px', fontSize: '11px', fontWeight: 800 }}>
                        Host
                      </span>
                    )}
                    {player.ready && (
                      <span style={{ backgroundColor: '#27ae60', color: 'white', padding: '2px 6px', borderRadius: '999px', fontSize: '11px', fontWeight: 700 }}>
                        Ready
                      </span>
                    )}
                  </div>
                </div>

                {SEASONS.map((season) => {
                  const value = player.season_scores?.[season];
                  const isActiveSeason = currentSeason === season;
                  return (
                    <div
                      key={`${player.player_id}-${season}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '12px 6px',
                        borderRadius: '12px',
                        backgroundColor: isActiveSeason ? '#edf7ef' : 'rgba(255, 255, 255, 0.88)',
                        border: isActiveSeason ? '1px solid rgba(39, 174, 96, 0.35)' : '1px solid rgba(125, 93, 58, 0.12)',
                        color: value !== undefined ? '#2f2419' : '#9b8c7a',
                        fontWeight: value !== undefined ? 800 : 600,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {value ?? '—'}
                    </div>
                  );
                })}

                <div
                  key={`${player.player_id}-total`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '12px 6px',
                    borderRadius: '12px',
                    backgroundColor: '#2c5530',
                    border: '1px solid rgba(24, 65, 34, 0.32)',
                    color: 'white',
                    fontWeight: 900,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {player.points ?? 0}
                </div>
              </>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="player-list" style={{
      padding: '15px',
      backgroundColor: '#f9f9f9',
      borderRadius: '10px',
      border: '2px solid #ddd',
    }}>
      <h3 style={{ margin: '0 0 10px 0' }}>Players ({players.length})</h3>
      <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {sortedPlayers.map((player, index) => (
          <li
            key={player.player_id}
            style={{
              padding: '8px 10px',
              marginBottom: '5px',
              backgroundColor: player.player_id === currentPlayerId ? '#e3f2fd' : 'white',
              borderRadius: '5px',
              border: '1px solid #ddd',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span>
              #{index + 1} {player.username}
              {player.player_id === currentPlayerId && ' (You)'}
            </span>
            <div style={{ display: 'flex', gap: '5px' }}>
              <span style={{
                backgroundColor: '#2c5530',
                color: 'white',
                padding: '2px 6px',
                borderRadius: '3px',
                fontSize: '12px',
                fontWeight: 'bold',
              }}>
                {player.points ?? 0} pts
              </span>
              {player.is_host && (
                <span style={{
                  backgroundColor: '#f1c40f',
                  color: '#333',
                  padding: '2px 6px',
                  borderRadius: '3px',
                  fontSize: '12px',
                  fontWeight: 'bold',
                }}>
                  HOST
                </span>
              )}
              {player.ready && (
                <span style={{
                  backgroundColor: '#27ae60',
                  color: 'white',
                  padding: '2px 6px',
                  borderRadius: '3px',
                  fontSize: '12px',
                }}>
                  READY
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
