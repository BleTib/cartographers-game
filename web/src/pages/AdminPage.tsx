/** Admin Dashboard Page */

import { useState, useEffect, useCallback } from 'react';
import {
  AdminStats,
  ActiveSession,
  getAdminStats,
  getActiveSessions,
  adminDeleteSession,
  adminStartSession,
  adminCreateSession,
  adminListReplayGameStates,
  adminCreateReplaySession,
  adminGetReplayGameState,
  AdminReplayDataResponse,
  ReplayGameStateSource,
  setAdminCredentials,
  clearAdminCredentials,
  hasAdminCredentials,
} from '../services/api';
import { copyTextToClipboard } from '../services/clipboard';
import { getInviteUrl } from '../services/invite';
import { PlayerScore, ReplayData, ScoringCardInfo } from '../types';
import { ReplaySummaryView } from '../components';

type TabType = 'overview' | 'sessions' | 'replays' | 'testing';

export function AdminPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(hasAdminCredentials());
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [activeTab, setActiveTab] = useState<TabType>('overview');
  
  // Data state
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [activeSessions, setActiveSessions] = useState<ActiveSession[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Create session state
  const [newSessionName, setNewSessionName] = useState('');
  const [newSessionMaxPlayers, setNewSessionMaxPlayers] = useState(100);
  const [creating, setCreating] = useState(false);
  const [lastInviteUrl, setLastInviteUrl] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedInviteLink, setCopiedInviteLink] = useState(false);
  const [startingSession, setStartingSession] = useState<string | null>(null);
  const [replaySources, setReplaySources] = useState<ReplayGameStateSource[]>([]);
  const [selectedReplaySourceId, setSelectedReplaySourceId] = useState('');
  const [selectedReplayTurn, setSelectedReplayTurn] = useState<number | ''>('');
  const [replaySessionName, setReplaySessionName] = useState('');
  const [replayMaxPlayers, setReplayMaxPlayers] = useState(2);
  const [creatingReplay, setCreatingReplay] = useState(false);
  const [openingReplaySourceId, setOpeningReplaySourceId] = useState<string | null>(null);
  const [replayViewer, setReplayViewer] = useState<AdminReplayDataResponse | null>(null);
  const replayViewerData = replayViewer as (AdminReplayDataResponse & ReplayData) | null;
  const replayViewerFinalScores = (replayViewerData?.final_scores || []) as PlayerScore[];

  const getLatestReplayTurn = useCallback((source: ReplayGameStateSource) => {
    return source.available_rounds[source.available_rounds.length - 1]?.turn;
  }, []);

  const fetchData = useCallback(async () => {
    if (!isAuthenticated) return;
    
    setLoading(true);
    setError('');
    
    try {
      switch (activeTab) {
        case 'overview':
          const statsData = await getAdminStats();
          setStats(statsData);
          const replayData = await adminListReplayGameStates();
          setReplaySources(replayData);
          break;
        case 'sessions':
          const sessionsData = await getActiveSessions();
          setActiveSessions(sessionsData);
          break;
        case 'replays':
          const replayHistoryData = await adminListReplayGameStates();
          setReplaySources(replayHistoryData);
          break;
        case 'testing':
          const testingReplayData = await adminListReplayGameStates();
          setReplaySources(testingReplayData);
          break;
      }
    } catch (e) {
      if (e instanceof Error && e.message === 'Invalid credentials') {
        setIsAuthenticated(false);
      } else {
        setError(e instanceof Error ? e.message : 'Failed to fetch data');
      }
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, activeTab]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleLogin = async () => {
    if (!username || !password) {
      setLoginError('Please enter username and password');
      return;
    }
    
    setAdminCredentials(username, password);
    setLoginError('');
    
    try {
      await getAdminStats();
      setIsAuthenticated(true);
    } catch (e) {
      clearAdminCredentials();
      setLoginError('Invalid credentials');
    }
  };

  const handleLogout = () => {
    clearAdminCredentials();
    setIsAuthenticated(false);
    setStats(null);
    setActiveSessions([]);
  };

  const handleDeleteSession = async (sessionCode: string) => {
    if (!confirm(`Are you sure you want to delete session ${sessionCode}?`)) {
      return;
    }
    
    try {
      await adminDeleteSession(sessionCode);
      fetchData();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete session');
    }
  };

  const handleCreateSession = async () => {
    setCreating(true);
    setError('');
    setLastInviteUrl('');
    setCopiedLink(false);
    setCopiedInviteLink(false);

    try {
      const result = await adminCreateSession({
        name: newSessionName || undefined,
        max_players: newSessionMaxPlayers,
      });
      const shareableInviteUrl = getInviteUrl(result.session_code, result.invite_url);
      setLastInviteUrl(shareableInviteUrl);
      setCopiedInviteLink(await copyTextToClipboard(shareableInviteUrl));
      setNewSessionName('');
      // Refresh sessions list if on that tab
      if (activeTab === 'sessions') {
        fetchData();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create session');
    } finally {
      setCreating(false);
    }
  };

  const handleStartSession = async (sessionCode: string) => {
    setStartingSession(sessionCode);
    setError('');

    try {
      await adminStartSession(sessionCode);
      if (activeTab === 'sessions') {
        fetchData();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to start session');
    } finally {
      setStartingSession(null);
    }
  };

  const handleCreateReplaySession = async () => {
    if (!selectedReplaySourceId) {
      setError('Please choose a game state file');
      return;
    }

    if (!selectedReplayTurn) {
      setError('Please choose a round/turn');
      return;
    }

    setCreatingReplay(true);
    setError('');
    setLastInviteUrl('');
    setCopiedLink(false);
    setCopiedInviteLink(false);

    try {
      const result = await adminCreateReplaySession({
        game_state_id: selectedReplaySourceId,
        round_turn: selectedReplayTurn,
        name: replaySessionName || undefined,
        max_players: replayMaxPlayers,
      });
      const shareableInviteUrl = getInviteUrl(result.session_code, result.invite_url);
      setLastInviteUrl(shareableInviteUrl);
      setCopiedInviteLink(await copyTextToClipboard(shareableInviteUrl));
      setReplaySessionName('');
      if (activeTab === 'sessions') {
        fetchData();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create replay session');
    } finally {
      setCreatingReplay(false);
    }
  };

  const handleOpenReplaySource = async (source: ReplayGameStateSource) => {
    setOpeningReplaySourceId(source.game_state_id);
    setError('');

    try {
      const replay = await adminGetReplayGameState(source.game_state_id);
      setReplayViewer(replay);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load replay');
    } finally {
      setOpeningReplaySourceId(null);
    }
  };

  const handleCopyInviteLink = async (url: string) => {
    const copied = await copyTextToClipboard(url);
    setCopiedLink(copied);
    if (copied) {
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  // Login form
  if (!isAuthenticated) {
    return (
      <div style={{
        maxWidth: '400px',
        margin: '100px auto',
        padding: '30px',
        backgroundColor: 'white',
        borderRadius: '10px',
        boxShadow: '0 2px 10px rgba(0, 0, 0, 0.1)',
      }}>
        <h1 style={{ textAlign: 'center', color: '#2c5530', marginBottom: '30px' }}>
          Admin Login
        </h1>
        
        {loginError && (
          <div className="error-message">{loginError}</div>
        )}
        
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
            Username
          </label>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="input"
            onKeyPress={(e) => e.key === 'Enter' && handleLogin()}
          />
        </div>
        
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
            Password
          </label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="input"
            onKeyPress={(e) => e.key === 'Enter' && handleLogin()}
          />
        </div>
        
        <button
          onClick={handleLogin}
          className="btn btn-primary"
          style={{ width: '100%' }}
        >
          Login
        </button>
        
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="admin-header">
        <div style={{ maxWidth: '1200px', margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h1 style={{ margin: 0 }}>Cartographers Admin</h1>
            <p style={{ margin: '5px 0 0', opacity: 0.8 }}>Game Management Dashboard</p>
          </div>
          <div>
            <button onClick={handleLogout} className="btn btn-danger">
              Logout
            </button>
          </div>
        </div>
      </div>
      
      <div className="container">
        {/* Tabs */}
        <div className="tabs">
          <button 
            className={`tab ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => setActiveTab('overview')}
          >
            Overview
          </button>
          <button 
            className={`tab ${activeTab === 'sessions' ? 'active' : ''}`}
            onClick={() => setActiveTab('sessions')}
          >
            Active Sessions
          </button>
          <button 
            className={`tab ${activeTab === 'replays' ? 'active' : ''}`}
            onClick={() => setActiveTab('replays')}
          >
            Replays
          </button>
          <button 
            className={`tab ${activeTab === 'testing' ? 'active' : ''}`}
            onClick={() => setActiveTab('testing')}
          >
            Testing
          </button>
        </div>

        {/* Create Session Card */}
        <div className="card" style={{ marginBottom: '20px', padding: '20px', backgroundColor: '#e8f5e9', borderRadius: '10px' }}>
          <h3 style={{ margin: '0 0 15px 0' }}>Create New Session</h3>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ flex: 1, minWidth: '200px' }}>
              <label style={{ display: 'block', marginBottom: '4px', fontSize: '14px' }}>Session Name</label>
              <input
                type="text"
                value={newSessionName}
                onChange={(e) => setNewSessionName(e.target.value)}
                placeholder="e.g., Friday Night Game"
                className="input"
                style={{ width: '100%', padding: '8px' }}
              />
            </div>
            <div style={{ width: '120px' }}>
              <label style={{ display: 'block', marginBottom: '4px', fontSize: '14px' }}>Max Players</label>
              <input
                type="number"
                value={newSessionMaxPlayers}
                onChange={(e) => setNewSessionMaxPlayers(Number(e.target.value))}
                min={2}
                max={100}
                className="input"
                style={{ width: '100%', padding: '8px' }}
              />
            </div>
            <button
              onClick={handleCreateSession}
              disabled={creating}
              className="btn btn-primary"
              style={{ padding: '8px 20px', whiteSpace: 'nowrap' }}
            >
              {creating ? 'Creating...' : 'Create Session'}
            </button>
          </div>

          {lastInviteUrl && (
            <div style={{
              marginTop: '15px',
              padding: '12px',
              backgroundColor: '#fff',
              borderRadius: '6px',
              border: '2px solid #27ae60',
            }}>
              <strong>Invite Link:</strong>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '6px' }}>
                <code style={{
                  flex: 1,
                  padding: '8px',
                  backgroundColor: '#f5f5f5',
                  borderRadius: '4px',
                  wordBreak: 'break-all',
                  fontSize: '13px',
                }}>
                  {lastInviteUrl}
                </code>
                <button
                  onClick={() => handleCopyInviteLink(lastInviteUrl)}
                  className="btn btn-secondary"
                  style={{ padding: '8px 16px', whiteSpace: 'nowrap' }}
                >
                  {copiedLink || copiedInviteLink ? 'Copied!' : 'Copy'}
                </button>
              </div>
              <p style={{ margin: '8px 0 0', fontSize: '13px', color: '#666' }}>
                {copiedInviteLink ? 'Invite link copied automatically. ' : ''}
                Share this link with players. They will need to enter a username to join.
              </p>
            </div>
          )}
        </div>

        {error && <div className="error-message">{error}</div>}
        
        {loading ? (
          <div className="spinner"></div>
        ) : (
          <>
            {/* Overview Tab */}
            {activeTab === 'overview' && stats && (
              <div className="admin-grid">
                <div className="stat-card">
                  <div className="stat-value">{stats.active_sessions}</div>
                  <div className="stat-label">Active Sessions</div>
                </div>
                <div className="stat-card">
                  <div className="stat-value">{stats.total_sessions}</div>
                  <div className="stat-label">Live Sessions</div>
                </div>
                <div className="stat-card">
                  <div className="stat-value">{replaySources.length}</div>
                  <div className="stat-label">Replay Logs</div>
                </div>
              </div>
            )}
            
            {/* Active Sessions Tab */}
            {activeTab === 'sessions' && (
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                  <h2 style={{ margin: 0 }}>Active Sessions ({activeSessions.length})</h2>
                  <button onClick={fetchData} className="btn btn-secondary" style={{ padding: '8px 16px' }}>
                    Refresh
                  </button>
                </div>
                
                {activeSessions.length === 0 ? (
                  <p style={{ color: '#666', textAlign: 'center', padding: '40px' }}>
                    No active sessions
                  </p>
                ) : (
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Name</th>
                        <th>Status</th>
                        <th>Players</th>
                        <th>Season</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeSessions.map((session) => (
                        <tr key={session.session_code}>
                          <td>
                            <code style={{ fontWeight: 'bold' }}>{session.session_code}</code>
                          </td>
                          <td>{session.name || '-'}</td>
                          <td>
                            <span className={`badge ${
                              session.status === 'in_progress' ? 'badge-success' :
                              session.status === 'waiting' ? 'badge-warning' : 'badge-info'
                            }`}>
                              {session.status}
                            </span>
                          </td>
                          <td>{session.player_count} / {session.max_players}</td>
                          <td>{session.current_season || '-'}</td>
                          <td>
                            {session.status === 'waiting' && (
                              <button
                                onClick={() => handleStartSession(session.session_code)}
                                disabled={startingSession === session.session_code || session.player_count < 1}
                                className="btn btn-primary"
                                style={{ padding: '4px 12px', fontSize: '14px', marginRight: '6px' }}
                                title={session.player_count < 1 ? 'Need at least one connected player' : 'Start game'}
                              >
                                {startingSession === session.session_code ? 'Starting...' : 'Start'}
                              </button>
                            )}
                            {session.invite_url && (
                              <button
                                onClick={() => {
                                  void handleCopyInviteLink(getInviteUrl(session.session_code, session.invite_url));
                                }}
                                className="btn btn-secondary"
                                style={{ padding: '4px 12px', fontSize: '14px', marginRight: '6px' }}
                              >
                                Copy Link
                              </button>
                            )}
                            <button
                              onClick={() => handleDeleteSession(session.session_code)}
                              className="btn btn-danger"
                              style={{ padding: '4px 12px', fontSize: '14px' }}
                            >
                              End
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
            
            {activeTab === 'replays' && (
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                  <h2 style={{ margin: 0 }}>Replay History</h2>
                  <button onClick={fetchData} className="btn btn-secondary" style={{ padding: '8px 16px' }}>
                    Refresh
                  </button>
                </div>

                <p style={{ marginTop: 0, color: '#666' }}>
                  Open a replay session from any logged game history.
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>

                  <div style={{ order: 2 }}>
                    {replaySources.length === 0 ? (
                      <div style={{ color: '#777', padding: '16px', border: '1px dashed #ccc', borderRadius: '8px' }}>
                        No replay logs found.
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gap: '10px', marginBottom: '8px' }}>
                        {replaySources.map((source) => {
                          const latestTurn = getLatestReplayTurn(source);
                          const latestRound = source.available_rounds[source.available_rounds.length - 1];
                          return (
                            <div key={`history-${source.game_state_id}`} style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              gap: '12px',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              padding: '12px 14px',
                              border: '1px solid #ddd',
                              borderRadius: '8px',
                              backgroundColor: '#fafafa',
                            }}>
                              <div style={{ minWidth: '260px', flex: 1 }}>
                                <div style={{ fontWeight: 700 }}>{source.game_state_id}</div>
                                <div style={{ fontSize: '12px', color: '#666', marginTop: '2px' }}>{source.relative_path}</div>
                                <div style={{ fontSize: '12px', color: '#555', marginTop: '6px' }}>
                                  Players: {source.players.join(', ') || 'Unknown'}
                                </div>
                                <div style={{ fontSize: '12px', color: '#555', marginTop: '2px' }}>
                                  Latest: {latestRound ? `Turn ${latestRound.turn} - ${latestRound.season}` : 'No turns'}
                                </div>
                              </div>
                              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                <button
                                  onClick={() => {
                                    setSelectedReplaySourceId(source.game_state_id);
                                    setSelectedReplayTurn(latestTurn || '');
                                    setActiveTab('testing');
                                  }}
                                  className="btn btn-secondary"
                                  style={{ padding: '8px 12px' }}
                                >
                                  Load in Testing
                                </button>
                                <button
                                  onClick={() => void handleOpenReplaySource(source)}
                                  disabled={openingReplaySourceId === source.game_state_id || !latestTurn}
                                  className="btn btn-primary"
                                  style={{ padding: '8px 12px' }}
                                >
                                  {openingReplaySourceId === source.game_state_id ? 'Opening...' : 'Open Replay'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                {replayViewerData && replayViewerFinalScores.length > 0 && (
                  <div style={{ order: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '14px' }}>
                      <div>
                        <h3 style={{ margin: 0 }}>Replay Viewer</h3>
                        <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>
                          {replayViewerData.game_state_id} - {replayViewerData.relative_path}
                        </div>
                      </div>
                      <button
                        onClick={() => setReplayViewer(null)}
                        className="btn btn-secondary"
                        style={{ padding: '8px 12px' }}
                      >
                        Close Viewer
                      </button>
                    </div>

                    <ReplaySummaryView
                      finalScores={replayViewerFinalScores}
                      replayData={replayViewerData}
                      scoringCards={replayViewerData.scoring_cards as Record<string, ScoringCardInfo> | null | undefined}
                    />
                  </div>
                )}
                </div>
              </div>
            )}

            {activeTab === 'testing' && (
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                  <h2 style={{ margin: 0 }}>Replay Testing</h2>
                  <button onClick={fetchData} className="btn btn-secondary" style={{ padding: '8px 16px' }}>
                    Refresh
                  </button>
                </div>

                <p style={{ marginTop: 0, color: '#666' }}>
                  Create a test session from a logged game and choose the exact round where players must place tiles.
                </p>

                <div style={{ display: 'grid', gap: '12px', maxWidth: '760px' }}>
                  <div>
                    <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>Game State File</label>
                    <select
                      value={selectedReplaySourceId}
                      onChange={(e) => {
                        const sourceId = e.target.value;
                        setSelectedReplaySourceId(sourceId);
                        const source = replaySources.find((s) => s.game_state_id === sourceId);
                        const lastTurn = source?.available_rounds[source.available_rounds.length - 1]?.turn;
                        setSelectedReplayTurn(lastTurn || '');
                      }}
                      style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc' }}
                    >
                      <option value="">Select a game state...</option>
                      {replaySources.map((source) => (
                        <option key={source.game_state_id} value={source.game_state_id}>
                          {source.game_state_id} ({source.relative_path})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>Round / Turn</label>
                    <select
                      value={selectedReplayTurn}
                      onChange={(e) => setSelectedReplayTurn(Number(e.target.value))}
                      disabled={!selectedReplaySourceId}
                      style={{ width: '100%', padding: '10px', borderRadius: '5px', border: '1px solid #ccc' }}
                    >
                      <option value="">Select turn...</option>
                      {(replaySources.find((s) => s.game_state_id === selectedReplaySourceId)?.available_rounds || []).map((round) => (
                        <option key={round.turn} value={round.turn}>
                          Turn {round.turn} - {round.season} ({round.season_time_spent}/{round.season_time_total}) {round.card_name ? `- ${round.card_name}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>Original Players In This Game</label>
                    <div style={{ padding: '10px', border: '1px solid #ddd', borderRadius: '5px', backgroundColor: '#fafafa', minHeight: '40px' }}>
                      {(replaySources.find((s) => s.game_state_id === selectedReplaySourceId)?.players || []).join(', ') || 'Select a game state to see players'}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: '220px' }}>
                      <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>Test Session Name</label>
                      <input
                        type="text"
                        value={replaySessionName}
                        onChange={(e) => setReplaySessionName(e.target.value)}
                        placeholder="Optional name"
                        className="input"
                      />
                    </div>
                    <div style={{ width: '140px' }}>
                      <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>Max Players</label>
                      <input
                        type="number"
                        min={2}
                        max={100}
                        value={replayMaxPlayers}
                        onChange={(e) => setReplayMaxPlayers(Number(e.target.value))}
                        className="input"
                      />
                    </div>
                  </div>

                  <div>
                    <button
                      onClick={handleCreateReplaySession}
                      disabled={creatingReplay || !selectedReplaySourceId || !selectedReplayTurn}
                      className="btn btn-primary"
                    >
                      {creatingReplay ? 'Creating Replay...' : 'Create Replay Session'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
