/** Main App Component with Routing */

import { Routes, Route, Navigate } from 'react-router-dom';
import { GamePage } from './pages/GamePage';
import { JoinPage } from './pages/JoinPage';
import { AdminPage } from './pages/AdminPage';

function InviteOnlyPage() {
  return (
    <div style={{
      maxWidth: '560px',
      margin: '80px auto',
      padding: '24px',
      textAlign: 'center',
      fontFamily: 'Arial, sans-serif',
    }}>
      <h1 style={{ color: '#2c5530', marginBottom: '10px' }}>Cartographers</h1>
      <p style={{ color: '#666', marginBottom: '16px' }}>
        This game is invite-only.
      </p>
      <p style={{ color: '#666', marginBottom: '8px' }}>
        Open your personal invite link to join a lobby.
      </p>
      <p style={{ color: '#666' }}>
        Admin dashboard: <a href="/admin">/admin</a>
      </p>
    </div>
  );
}

export function App() {
  return (
    <div className="app">
      <Routes>
        <Route path="/" element={<InviteOnlyPage />} />
        <Route path="/game/:sessionCode" element={<GamePage />} />
        <Route path="/join/:sessionCode" element={<JoinPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}
