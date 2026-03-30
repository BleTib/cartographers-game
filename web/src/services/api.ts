/** API service for communicating with the backend */

const API_BASE = '/api';


export interface JoinSessionRequest {
  username: string;
  key?: string;  // Invite key for secure sessions
  replay_as?: string;
}

export interface JoinSessionResponse {
  player_id: number;
  username: string;
  session_code: string;
  token: string;
  websocket_url: string;
}


export async function getSession(sessionCode: string, inviteKey?: string): Promise<any> {
  const url = new URL(`${window.location.origin}${API_BASE}/sessions/${sessionCode}`);
  if (inviteKey) {
    url.searchParams.set('key', inviteKey);
  }
  const response = await fetch(url.toString());

  if (!response.ok) {
    throw new Error('Session not found');
  }

  return response.json();
}

export interface SessionParticipant {
  id: number;
  username: string;
  is_host: boolean;
  is_connected: boolean;
  coins: number;
  final_score: number | null;
}

export interface SessionDetail {
  id: number;
  session_code: string;
  name: string | null;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  status: string;
  max_players: number;
  current_season: number;
  player_count: number;
  participants: SessionParticipant[];
  scoring_cards?: Record<string, string> | null;
  replay_available_players?: string[] | null;
  replay_claims?: Record<string, string> | null;
  final_scores?: any[] | null;
  replay?: any | null;
}

export async function getSessionDetail(sessionCode: string, inviteKey?: string): Promise<SessionDetail> {
  const url = new URL(`${window.location.origin}${API_BASE}/sessions/${sessionCode}`);
  if (inviteKey) {
    url.searchParams.set('key', inviteKey);
  }
  const response = await fetch(url.toString());

  if (!response.ok) {
    throw new Error('Session not found');
  }

  return response.json();
}


export async function joinSession(sessionCode: string, data: JoinSessionRequest): Promise<JoinSessionResponse> {
  const url = new URL(`${window.location.origin}${API_BASE}/sessions/${sessionCode}/join`);
  if (data.key) {
    url.searchParams.set('key', data.key);
  }
  
  const { key, ...body } = data;
  
  const response = await fetch(url.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.detail || 'Failed to join session');
  }
  
  return response.json();
}

// Admin API types
export interface AdminStats {
  total_players: number;
  total_sessions: number;
  active_sessions: number;
  completed_sessions: number;
  total_games_played: number;
  average_score: number;
}

export interface ActiveSession {
  session_code: string;
  name: string | null;
  status: string;
  player_count: number;
  max_players: number;
  current_season: string | null;
  created_at: string;
  invite_url?: string;
}

// Admin API helper function
function adminFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const credentials = localStorage.getItem('admin_credentials');
  if (!credentials) {
    throw new Error('Admin credentials required');
  }
  
  return fetch(url, {
    ...options,
    headers: {
      ...options.headers,
      'Authorization': `Basic ${credentials}`,
    },
  });
}

// Store admin credentials (base64 encoded)
export function setAdminCredentials(username: string, password: string): void {
  const credentials = btoa(`${username}:${password}`);
  localStorage.setItem('admin_credentials', credentials);
}

export function clearAdminCredentials(): void {
  localStorage.removeItem('admin_credentials');
}

export function hasAdminCredentials(): boolean {
  return !!localStorage.getItem('admin_credentials');
}

// Admin API functions
export async function getAdminStats(): Promise<AdminStats> {
  const response = await adminFetch(`${API_BASE}/admin/stats`);
  
  if (response.status === 401) {
    clearAdminCredentials();
    throw new Error('Invalid credentials');
  }
  
  if (!response.ok) {
    throw new Error('Failed to fetch stats');
  }
  
  return response.json();
}

export async function getActiveSessions(): Promise<ActiveSession[]> {
  const response = await adminFetch(`${API_BASE}/admin/sessions/active`);
  
  if (response.status === 401) {
    clearAdminCredentials();
    throw new Error('Invalid credentials');
  }
  
  if (!response.ok) {
    throw new Error('Failed to fetch active sessions');
  }
  
  return response.json();
}

export async function adminDeleteSession(sessionCode: string): Promise<void> {
  const response = await adminFetch(`${API_BASE}/admin/sessions/${sessionCode}`, {
    method: 'DELETE',
  });
  
  if (response.status === 401) {
    clearAdminCredentials();
    throw new Error('Invalid credentials');
  }
  
  if (!response.ok) {
    throw new Error('Failed to delete session');
  }
}

export async function adminStartSession(sessionCode: string): Promise<void> {
  const response = await adminFetch(`${API_BASE}/admin/sessions/${sessionCode}/start`, {
    method: 'POST',
  });

  if (response.status === 401) {
    clearAdminCredentials();
    throw new Error('Invalid credentials');
  }

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.detail || 'Failed to start session');
  }
}

export interface AdminCreateSessionRequest {
  name?: string;
  max_players?: number;
}

export interface AdminCreateReplaySessionRequest {
  game_state_id: string;
  round_turn?: number;
  name?: string;
  max_players?: number;
}

export interface ReplayRoundOption {
  turn: number;
  season: string;
  season_time_spent: number;
  season_time_total: number;
  card_name: string | null;
}

export interface ReplayGameStateSource {
  game_state_id: string;
  relative_path: string;
  available_rounds: ReplayRoundOption[];
  players: string[];
}

export interface AdminReplayDataResponse {
  game_state_id: string;
  relative_path: string;
  scoring_cards?: Record<string, { name: string; image_path: string }> | null;
  final_scores?: any[] | null;
  season_end_boards?: Record<string, Record<string, number[][]>>;
  steps: any[];
}

export interface AdminCreateSessionResponse {
  id: number;
  session_code: string;
  name: string | null;
  status: string;
  max_players: number;
  current_season: number;
  player_count: number;
  invite_url: string;
  created_at: string;
}

export async function adminCreateSession(data: AdminCreateSessionRequest): Promise<AdminCreateSessionResponse> {
  const response = await adminFetch(`${API_BASE}/admin/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  
  if (response.status === 401) {
    clearAdminCredentials();
    throw new Error('Invalid credentials');
  }
  
  if (!response.ok) {
    throw new Error('Failed to create session');
  }
  
  return response.json();
}

export async function adminCreateReplaySession(data: AdminCreateReplaySessionRequest): Promise<AdminCreateSessionResponse> {
  const response = await adminFetch(`${API_BASE}/admin/sessions/replay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });

  if (response.status === 401) {
    clearAdminCredentials();
    throw new Error('Invalid credentials');
  }

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.detail || 'Failed to create replay session');
  }

  return response.json();
}

export async function adminListReplayGameStates(): Promise<ReplayGameStateSource[]> {
  const response = await adminFetch(`${API_BASE}/admin/testing/game-states`);

  if (response.status === 401) {
    clearAdminCredentials();
    throw new Error('Invalid credentials');
  }

  if (!response.ok) {
    throw new Error('Failed to load testing game states');
  }

  return response.json();
}

export async function adminGetReplayGameState(gameStateId: string): Promise<AdminReplayDataResponse> {
  const response = await adminFetch(`${API_BASE}/admin/testing/game-states/${gameStateId}`);

  if (response.status === 401) {
    clearAdminCredentials();
    throw new Error('Invalid credentials');
  }

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.detail || 'Failed to load replay data');
  }

  return response.json();
}
