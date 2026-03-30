"""
Cartographers Multiplayer Server

FastAPI application for real-time multiplayer Cartographers board game.
"""
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse

from .core import get_settings
from .api import api_router, websocket_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan - startup and shutdown events."""
    yield
    # Shutdown
    print("Shutting down...")


settings = get_settings()

# Production safety checks
if not settings.debug:
    if settings.admin_password == "admin123":
        raise RuntimeError("ADMIN_PASSWORD must be changed in production (debug=False)")
    if not settings.secret_key:
        raise RuntimeError("SECRET_KEY must be set in production (debug=False)")

app = FastAPI(
    title=settings.app_name,
    description="Multiplayer Cartographers board game server with real-time WebSocket support",
    version="1.0.0",
    lifespan=lifespan,
    # Disable docs in production
    docs_url="/docs" if settings.debug else None,
    redoc_url="/redoc" if settings.debug else None,
)

# CORS middleware — permissive in dev, locked down in production
origins = settings.allowed_origins
if origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

# Include API routes
app.include_router(api_router, prefix="/api")
app.include_router(websocket_router)


@app.get("/", response_class=HTMLResponse)
async def root():
    """Root endpoint with basic info and links."""
    if not settings.debug:
        return "<html><body><p>Cartographers Server</p></body></html>"
    return """
    <!DOCTYPE html>
    <html>
    <head>
        <title>Cartographers Multiplayer Server</title>
        <style>
            body { font-family: Arial, sans-serif; max-width: 800px; margin: 50px auto; padding: 20px; }
            h1 { color: #2c5530; }
            .endpoint { background: #f5f5f5; padding: 10px; margin: 10px 0; border-radius: 5px; }
            code { background: #e0e0e0; padding: 2px 6px; border-radius: 3px; }
            a { color: #2c5530; }
        </style>
    </head>
    <body>
        <h1>Cartographers Multiplayer Server</h1>
        <p>Welcome to the Cartographers multiplayer game server!</p>
        
        <h2>Quick Start</h2>
        <ol>
            <li>Create a session: <code>POST /api/sessions/</code></li>
            <li>Share the join link with friends</li>
            <li>Connect via WebSocket: <code>/ws/game/{session_code}</code></li>
            <li>Host starts the game, everyone plays simultaneously!</li>
        </ol>
        
        <h2>API Endpoints</h2>
        <div class="endpoint">
            <strong>Sessions</strong>
            <ul>
                <li><code>POST /api/sessions/</code> - Create new game session</li>
                <li><code>GET /api/sessions/</code> - List all sessions</li>
                <li><code>GET /api/sessions/{code}</code> - Get session details</li>
                <li><code>POST /api/sessions/{code}/join</code> - Join a session</li>
            </ul>
        </div>
        
        <div class="endpoint">
            <strong>Admin</strong> (Basic Auth required)
            <ul>
                <li><code>GET /api/admin/stats</code> - Dashboard statistics</li>
                <li><code>GET /api/admin/sessions/active</code> - Active sessions</li>
                <li><code>GET /api/admin/sessions/history</code> - Game history</li>
                <li><code>GET /api/admin/players</code> - Player statistics</li>
            </ul>
        </div>
        
        <div class="endpoint">
            <strong>WebSocket</strong>
            <ul>
                <li><code>WS /ws/game/{session_code}?player_id=X&username=Y</code> - Game connection</li>
            </ul>
        </div>
        
        <h2>Documentation</h2>
        <p>
            <a href="/docs">Interactive API Documentation (Swagger UI)</a><br>
            <a href="/redoc">Alternative Documentation (ReDoc)</a>
        </p>
    </body>
    </html>
    """


@app.get("/health")
async def health_check():
    """Health check endpoint."""
    return {"status": "healthy", "service": settings.app_name}
