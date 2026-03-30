# API routes module
from fastapi import APIRouter
from .routes import sessions, admin, websocket

api_router = APIRouter()
websocket_router = APIRouter()

api_router.include_router(sessions.router)
api_router.include_router(admin.router)
websocket_router.include_router(websocket.router)

__all__ = ["api_router", "websocket_router"]
