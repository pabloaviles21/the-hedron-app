"""Control only this server, through an explicitly registered graceful-stop callback."""

import secrets
from urllib.parse import urlsplit

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
from pydantic import BaseModel

from backend.services.imports import write_lock


class Runtime:
    def __init__(self):
        self.token = secrets.token_urlsafe(32)
        self.stop = None
        self.stopping = False

    def shutdown(self):
        if self.stop is not None:
            self.stop()


runtime = Runtime()
router = APIRouter(prefix="/api/runtime", tags=["Aplicación local"])


def check_origin(request, *, required=False):
    if request.url.hostname not in {"127.0.0.1", "localhost", "::1"}:
        raise HTTPException(403, "Esta acción solo está disponible desde la aplicación local.")
    origin = request.headers.get("origin")
    if required and not origin:
        raise HTTPException(403, "Falta el origen de la petición.")
    allowed = {
        f"{request.url.scheme}://{request.url.netloc}",
        "http://127.0.0.1:5173",
        "http://localhost:5173",
    }
    if origin and (
        origin not in allowed or urlsplit(origin).hostname not in {"localhost", "127.0.0.1", "::1"}
    ):
        raise HTTPException(403, "El origen de la petición no está autorizado.")


@router.get("/status")
def status(request: Request):
    check_origin(request)
    return {
        "can_shutdown": runtime.stop is not None,
        "stopping": runtime.stopping,
        "shutdown_token": runtime.token if runtime.stop is not None else None,
    }


class ShutdownRequest(BaseModel):
    token: str


@router.post("/shutdown", status_code=202)
async def shutdown(payload: ShutdownRequest, request: Request, background: BackgroundTasks):
    check_origin(request, required=True)
    if not secrets.compare_digest(payload.token.encode("utf-8"), runtime.token.encode("utf-8")):
        raise HTTPException(403, "La sesión de apagado ha cambiado. Recarga la página.")
    if runtime.stop is None:
        raise HTTPException(
            503, "Abre The Hedron desde su acceso directo para habilitar el apagado."
        )
    if runtime.stopping:
        return {"status": "stopping"}
    if write_lock.locked():
        raise HTTPException(
            409, "Hay una operación en curso. Espera a que termine y vuelve a apagar."
        )
    runtime.stopping = True
    # Send the acknowledgement before Uvicorn stops accepting connections.
    background.add_task(runtime.shutdown)
    return {"status": "stopping"}
