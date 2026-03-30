/** Join Page - Direct join via shareable link */

import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { getSession, getSessionDetail, joinSession } from '../services/api';

export function JoinPage() {
  const { sessionCode } = useParams<{ sessionCode: string }>();
  const [searchParams] = useSearchParams();
  const inviteKey = searchParams.get('key') || '';
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionInfo, setSessionInfo] = useState<any>(null);
  const [replayAs, setReplayAs] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);
  const [sessionLoading, setSessionLoading] = useState(true);
  const autoRejoinAttemptedRef = useRef(false);

  const replayPlayers = useMemo<string[]>(() => {
    if (!sessionInfo?.replay_available_players) return [];
    return sessionInfo.replay_available_players as string[];
  }, [sessionInfo]);

  const replayClaims = useMemo<Record<string, string>>(() => {
    if (!sessionInfo?.replay_claims) return {};
    return sessionInfo.replay_claims as Record<string, string>;
  }, [sessionInfo]);

  // Check for existing player info
  useEffect(() => {
    const sessionPlayerInfo = JSON.parse(sessionStorage.getItem('cartographers_player') || '{}');
    if (sessionPlayerInfo.username) {
      setUsername(sessionPlayerInfo.username);
      return;
    }

    const lastUsername = localStorage.getItem('cartographers_last_username');
    if (lastUsername) {
      setUsername(lastUsername);
    }
  }, []);

  // Auto-rejoin if stored credentials match this session (e.g. page reload or new tab)
  useEffect(() => {
    if (!sessionCode || !sessionInfo || autoRejoinAttemptedRef.current) return;
    if (sessionInfo.status !== 'in_progress') return;

    // Check sessionStorage first, then fall back to localStorage
    const sessionPlayerInfo = JSON.parse(sessionStorage.getItem('cartographers_player') || '{}');
    const reconnectInfo = JSON.parse(localStorage.getItem('cartographers_reconnect') || '{}');
    const stored = (
      sessionPlayerInfo.username &&
      typeof sessionPlayerInfo.sessionCode === 'string' &&
      sessionPlayerInfo.sessionCode.toUpperCase() === sessionCode.toUpperCase()
    )
      ? sessionPlayerInfo
      : (
        reconnectInfo.username &&
        typeof reconnectInfo.sessionCode === 'string' &&
        reconnectInfo.sessionCode.toUpperCase() === sessionCode.toUpperCase()
      )
        ? reconnectInfo
        : null;

    if (stored) {
      autoRejoinAttemptedRef.current = true;
      const search = inviteKey ? `?key=${encodeURIComponent(inviteKey)}` : '';
      // Player already has valid credentials stored — just go back to the game
      navigate(`/game/${sessionCode.toUpperCase()}${search}`, { replace: true });
    }
  }, [sessionCode, sessionInfo, inviteKey, navigate]);

  // Fetch session info
  useEffect(() => {
    async function fetchSession() {
      if (!sessionCode) return;
      
      try {
        const session = await getSession(sessionCode.toUpperCase(), inviteKey);
        setSessionInfo(session);
      } catch (e) {
        setError('Session not found or no longer available');
      } finally {
        setSessionLoading(false);
      }
    }
    
    fetchSession();
  }, [sessionCode, refreshTick]);

  useEffect(() => {
    if (!sessionCode) return;
    const interval = window.setInterval(() => setRefreshTick((v) => v + 1), 3000);
    return () => window.clearInterval(interval);
  }, [sessionCode]);

  useEffect(() => {
    async function fetchReplayMetadata() {
      if (!sessionCode) return;
      try {
        const detail = await getSessionDetail(sessionCode.toUpperCase(), inviteKey);
        if (detail.replay_available_players?.length) {
          setSessionInfo((prev: any) => ({ ...prev, ...detail }));
        }
      } catch {
        // Keep base session info behavior unchanged on metadata fetch failure
      }
    }

    fetchReplayMetadata();
  }, [sessionCode, refreshTick]);

  const handleJoin = async () => {
    if (!username.trim()) {
      setError('Please enter a name');
      return;
    }

    if (!/^[A-Za-z0-9]+$/.test(username.trim())) {
      setError('Name can only contain letters and digits');
      return;
    }

    if (!sessionCode) {
      setError('Invalid session code');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const joinResult = await joinSession(sessionCode.toUpperCase(), {
        username: username.trim(),
        key: inviteKey || undefined,
        replay_as: replayPlayers.length > 0 ? replayAs : undefined,
      });

      // Store player info
      sessionStorage.setItem('cartographers_player', JSON.stringify({
        playerId: joinResult.player_id,
        username: joinResult.username,
        sessionCode: joinResult.session_code,
        token: joinResult.token,
      }));
      localStorage.setItem('cartographers_last_username', joinResult.username);
      localStorage.setItem('cartographers_reconnect', JSON.stringify({
        playerId: joinResult.player_id,
        username: joinResult.username,
        sessionCode: joinResult.session_code,
        token: joinResult.token,
      }));

      const search = inviteKey ? `?key=${encodeURIComponent(inviteKey)}` : '';
      navigate(`/game/${joinResult.session_code.toUpperCase()}${search}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to join session');
    } finally {
      setLoading(false);
    }
  };

  if (sessionLoading) {
    return (
      <div style={{
        maxWidth: '500px',
        margin: '50px auto',
        padding: '20px',
        textAlign: 'center',
      }}>
        <div className="spinner"></div>
        <p>Loading session info...</p>
      </div>
    );
  }

  if (!sessionInfo) {
    return (
      <div style={{
        maxWidth: '500px',
        margin: '50px auto',
        padding: '20px',
        textAlign: 'center',
      }}>
        <h1 style={{ color: '#c62828', marginBottom: '20px' }}>Session Not Found</h1>
        <p style={{ marginBottom: '20px' }}>
          The session "{sessionCode}" doesn't exist or is no longer available.
        </p>
        <p>Ask the host for a valid invite link.</p>
      </div>
    );
  }

  return (
    <div style={{
      maxWidth: '500px',
      margin: '50px auto',
      padding: '20px',
      fontFamily: 'Arial, sans-serif',
    }}>
      <h1 style={{ textAlign: 'center', color: '#2c5530' }}>Join Game</h1>
      
      {/* Session Info */}
      <div style={{
        backgroundColor: '#e8f5e9',
        padding: '20px',
        borderRadius: '10px',
        marginBottom: '20px',
        textAlign: 'center',
      }}>
        <h2 style={{ margin: '0 0 10px 0' }}>
          {sessionInfo.name || 'Cartographers Game'}
        </h2>
        <div style={{
          fontSize: '28px',
          fontFamily: 'monospace',
          letterSpacing: '3px',
          fontWeight: 'bold',
          color: '#2c5530',
        }}>
          {sessionCode?.toUpperCase()}
        </div>
        <p style={{ margin: '10px 0 0', color: '#666' }}>
          {sessionInfo.player_count} / {sessionInfo.max_players} players
          {sessionInfo.status === 'in_progress' && (
            <span style={{ 
              marginLeft: '10px', 
              backgroundColor: '#ff9800', 
              color: 'white',
              padding: '2px 8px',
              borderRadius: '4px',
              fontSize: '12px',
            }}>
              In Progress
            </span>
          )}
        </p>
      </div>

      {error && (
        <div style={{
          backgroundColor: '#ffebee',
          color: '#c62828',
          padding: '10px',
          borderRadius: '5px',
          marginBottom: '20px',
        }}>
          {error}
        </div>
      )}

      {/* Username Form */}
      <div style={{
        backgroundColor: '#f5f5f5',
        padding: '20px',
        borderRadius: '10px',
      }}>
        <h3 style={{ margin: '0 0 15px 0' }}>Enter Your Name</h3>
        
        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
            Name *
          </label>
          <input
            type="text"
            value={username}
            onChange={(e) => {
              const nextValue = e.target.value.replace(/[^A-Za-z0-9]/g, '');
              setUsername(nextValue);
            }}
            placeholder="letters and digits only"
            maxLength={20}
            style={{
              width: '100%',
              padding: '10px',
              borderRadius: '5px',
              border: '1px solid #ccc',
              boxSizing: 'border-box',
            }}
          />
        </div>

        {replayPlayers.length > 0 && (
          <div style={{ marginBottom: '15px' }}>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
              Replay Player *
            </label>
            <select
              value={replayAs}
              onChange={(e) => setReplayAs(e.target.value)}
              style={{
                width: '100%',
                padding: '10px',
                borderRadius: '5px',
                border: '1px solid #ccc',
                boxSizing: 'border-box',
              }}
            >
              <option value="">Select original player</option>
              {replayPlayers.map((playerName) => {
                const takenBy = Object.entries(replayClaims).find(([, claimed]) => claimed === playerName);
                const isTaken = !!takenBy;
                return (
                  <option key={playerName} value={playerName} disabled={isTaken}>
                    {playerName}{isTaken ? ' (taken)' : ''}
                  </option>
                );
              })}
            </select>
          </div>
        )}
        
        <button
          onClick={handleJoin}
          disabled={loading || sessionInfo.status === 'completed' || (replayPlayers.length > 0 && !replayAs)}
          style={{
            width: '100%',
            padding: '12px',
            backgroundColor: sessionInfo.status === 'completed' || (replayPlayers.length > 0 && !replayAs) ? '#ccc' : '#27ae60',
            color: 'white',
            border: 'none',
            borderRadius: '5px',
            fontSize: '16px',
            cursor: sessionInfo.status === 'completed' || (replayPlayers.length > 0 && !replayAs) ? 'not-allowed' : 'pointer',
          }}
        >
          {loading ? 'Joining...' : sessionInfo.status === 'completed' ? 'Game Completed' : sessionInfo.status === 'in_progress' ? 'Rejoin Game' : 'Join Game'}
        </button>
      </div>
    </div>
  );
}
