from __future__ import annotations

import asyncio
import json
import logging
import sys

# Windows konsolunda Türkçe / JSON içeriği print ederken UnicodeEncodeError önlemi
if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except (OSError, ValueError):
        pass
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.database import AsyncSessionLocal, dispose_engine, init_db
from backend.mesh_bridge import MeshBridge, is_emergency_text
from backend.models import Message, Node
from backend.tile_server import router as tiles_router

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class WebSocketManager:
    def __init__(self) -> None:
        self.active_connections: list[WebSocket] = []

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast(self, data: dict[str, Any]) -> None:
        stale: list[WebSocket] = []
        for connection in self.active_connections:
            try:
                await connection.send_json(data)
            except Exception:
                stale.append(connection)
        for connection in stale:
            self.disconnect(connection)


def _json_safe(obj: Any) -> Any:
    if isinstance(obj, datetime):
        return obj.isoformat()
    if isinstance(obj, dict):
        return {k: _json_safe(v) for k, v in obj.items() if k != "raw_packet"}
    if isinstance(obj, list):
        return [_json_safe(x) for x in obj]
    return obj


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    ws_manager = WebSocketManager()
    mesh = MeshBridge()
    app.state.ws_manager = ws_manager
    app.state.mesh_bridge = mesh

    loop = asyncio.get_running_loop()
    mesh.set_event_loop(loop)

    def on_mesh_event(event_type: str, data: dict[str, Any]) -> None:
        out = dict(data)
        if event_type == "emergency":
            out["priority"] = "critical"
        payload = {"type": event_type, "data": _json_safe(out)}
        try:
            fut = asyncio.run_coroutine_threadsafe(ws_manager.broadcast(payload), loop)

            def _done(f: asyncio.Future) -> None:
                ex = f.exception()
                if ex:
                    logger.error("WebSocket yayını başarısız: %s", ex)

            fut.add_done_callback(_done)
        except Exception:
            logger.exception("WebSocket yayını zamanlanamadı")

    mesh.set_event_handler(on_mesh_event)
    mesh.connect()
    logger.info("MeshBridge başlatıldı; USB bağlantısı arka planda deneniyor.")
    yield
    mesh.disconnect()
    await dispose_engine()
    logger.info("Uygulama kapatıldı.")


app = FastAPI(title="Nilüfer Afet Koordinasyon API", lifespan=lifespan)
app.include_router(tiles_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


async def get_db():
    async with AsyncSessionLocal() as session:
        yield session


def _node_to_dict(n: Node) -> dict[str, Any]:
    return {
        "node_id": n.node_id,
        "long_name": n.long_name,
        "short_name": n.short_name,
        "full_name": n.full_name,
        "role": n.role,
        "team": n.team,
        "latitude": n.latitude,
        "longitude": n.longitude,
        "altitude": n.altitude,
        "battery_level": n.battery_level,
        "snr": n.snr,
        "rssi": n.rssi,
        "last_heard": n.last_heard.isoformat() if n.last_heard else None,
        "hops_away": n.hops_away,
        "is_online": n.is_online,
        "firmware_version": n.firmware_version,
        "is_team": bool(n.is_team),
    }


def _message_to_dict(m: Message) -> dict[str, Any]:
    return {
        "id": m.id,
        "from_node": m.from_node,
        "to_node": m.to_node,
        "channel": m.channel,
        "text": m.text,
        "timestamp": m.timestamp.isoformat() if m.timestamp else None,
        "is_emergency": m.is_emergency,
        "is_read": m.is_read,
        "rx_snr": m.rx_snr,
        "hop_start": m.hop_start,
        "status": getattr(m, "status", None) or "sent",
    }


class SendMessageBody(BaseModel):
    text: str = Field(..., min_length=1)
    to: str | None = Field(None, description="Hedef node_id; null = yayın")
    channel: int = Field(0, ge=0)


class NodeRenameBody(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)


class NodeTeamBody(BaseModel):
    is_team: bool


async def process_outbound_text(
    mesh: MeshBridge,
    ws_manager: WebSocketManager,
    db: AsyncSession,
    text: str,
    to: str | None,
    channel: int,
) -> dict[str, Any]:
    """Önce status=sending ile yayınlar, RF dener, sonra sent/failed ile tekrar yayınlar."""
    emergency = is_emergency_text(text)
    my_id = mesh.get_my_node_id() or "local"
    msg = Message(
        from_node=my_id,
        to_node=to,
        channel=channel,
        text=text,
        timestamp=datetime.utcnow(),
        is_emergency=emergency,
        is_read=True,
        status="sending",
    )
    db.add(msg)
    await db.commit()
    await db.refresh(msg)
    md = _message_to_dict(msg)
    out0 = dict(md)
    if emergency:
        out0["priority"] = "critical"
    # Giden normal mesajlar: message_sent; acil: emergency (alarm + sohbet güncellemesi)
    evt0 = "emergency" if emergency else "message_sent"
    await ws_manager.broadcast({"type": evt0, "data": out0})

    sent_radio = False
    radio_error: str | None = None
    final_status = "failed"
    if mesh.interface and mesh.interface.isConnected.is_set():
        try:
            await asyncio.to_thread(mesh.send_message, text, to, channel)
            sent_radio = True
            final_status = "sent"
        except Exception as ex:
            radio_error = str(ex)
            logger.warning("RF gönderim hatası: %s", ex)
            final_status = "failed"
    else:
        radio_error = "Meshtastic bağlı değil"
        final_status = "failed"

    msg.status = final_status
    await db.commit()
    await db.refresh(msg)
    md2 = _message_to_dict(msg)
    out2 = dict(md2)
    if emergency:
        out2["priority"] = "critical"
    out2["radio_error"] = radio_error
    out2["sent_radio"] = sent_radio
    evt1 = "emergency" if emergency else "message_sent"
    await ws_manager.broadcast({"type": evt1, "data": out2})
    return md2


@app.get("/api/nodes")
async def list_nodes(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Node))
    rows = result.scalars().all()
    return [_node_to_dict(n) for n in rows]


@app.get("/api/nodes/{node_id}")
async def get_node(node_id: str, db: AsyncSession = Depends(get_db)):
    n = await db.get(Node, node_id)
    if not n:
        raise HTTPException(status_code=404, detail="Cihaz bulunamadı.")
    return _node_to_dict(n)


@app.put("/api/nodes/{node_id}/name")
async def put_node_display_name(
    node_id: str,
    body: NodeRenameBody,
    db: AsyncSession = Depends(get_db),
):
    n = await db.get(Node, node_id)
    if not n:
        n = Node(node_id=node_id, is_online=False)
        db.add(n)
    n.full_name = body.name.strip()
    await db.commit()
    await db.refresh(n)
    return _node_to_dict(n)


@app.put("/api/nodes/{node_id}/team")
@app.patch("/api/nodes/{node_id}/team")
async def put_patch_node_team(
    node_id: str,
    body: NodeTeamBody,
    db: AsyncSession = Depends(get_db),
):
    """Ekibimiz işareti; kayıt yoksa oluşturur (mesh henüz DB'ye yazmamış olabilir)."""
    n = await db.get(Node, node_id)
    if not n:
        n = Node(node_id=node_id, is_online=False)
        db.add(n)
    n.is_team = body.is_team
    await db.commit()
    await db.refresh(n)
    return _node_to_dict(n)


@app.get("/api/messages")
async def list_messages(limit: int = 200, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(Message).order_by(Message.timestamp.desc()).limit(max(1, min(limit, 2000)))
    )
    rows = result.scalars().all()
    return [_message_to_dict(m) for m in rows]


@app.post("/api/messages/send")
async def send_message(
    body: SendMessageBody,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    mesh: MeshBridge = request.app.state.mesh_bridge
    ws_manager: WebSocketManager = request.app.state.ws_manager
    return await process_outbound_text(
        mesh, ws_manager, db, body.text, body.to, body.channel
    )


@app.get("/api/channels")
async def list_channels(request: Request):
    mesh: MeshBridge = request.app.state.mesh_bridge
    if mesh.interface and mesh.interface.isConnected.is_set():
        return mesh.get_channels()
    return []


@app.get("/api/status")
async def api_status(request: Request):
    mesh: MeshBridge = request.app.state.mesh_bridge
    connected = bool(mesh.interface and mesh.interface.isConnected.is_set())
    my_info = mesh.get_my_info() if connected else None
    dev = None
    if connected and mesh.interface:
        dev = getattr(mesh.interface, "devPath", None) or getattr(
            getattr(mesh.interface, "stream", None), "port", None
        )
    return {
        "connected": connected,
        "device": str(dev) if dev else None,
        "my_info": my_info,
        "my_node_id": mesh.get_my_node_id(),
        "detail": "Bağlı" if connected else "USB Meshtastic bekleniyor veya bağlı değil.",
    }


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    ws_manager: WebSocketManager = websocket.app.state.ws_manager
    mesh: MeshBridge = websocket.app.state.mesh_bridge
    await ws_manager.connect(websocket)
    connected = bool(mesh.interface and mesh.interface.isConnected.is_set())
    dev = None
    if connected and mesh.interface:
        dev = getattr(mesh.interface, "devPath", None) or getattr(
            getattr(mesh.interface, "stream", None), "port", None
        )
    try:
        await websocket.send_json(
            {
                "type": "connection_status",
                "data": {
                    "connected": connected,
                    "device": str(dev) if dev else None,
                    "my_node_id": mesh.get_my_node_id(),
                },
            }
        )
        while True:
            raw = await websocket.receive_text()
            logger.debug("WebSocket ham metin alındı: %s", raw[:500] + ("…" if len(raw) > 500 else ""))
            try:
                payload = json.loads(raw)
            except json.JSONDecodeError:
                await websocket.send_json(
                    {"type": "error", "data": {"message": "Geçersiz JSON."}}
                )
                continue
            logger.debug("WebSocket JSON: %s", payload)
            msg_type = payload.get("type")
            if msg_type == "send_message":
                data = payload.get("data") or {}
                text = data.get("text")
                if not text or not str(text).strip():
                    await websocket.send_json(
                        {
                            "type": "error",
                            "data": {"message": "Mesaj metni gerekli."},
                        }
                    )
                    continue
                to = data.get("to")
                try:
                    channel = int(data.get("channel", 0))
                except (TypeError, ValueError):
                    channel = 0
                    logger.warning(
                        "WebSocket channel geçersiz, 0 kullanılıyor: %s",
                        data.get("channel"),
                    )
                async with AsyncSessionLocal() as db:
                    await process_outbound_text(
                        mesh, ws_manager, db, str(text), to, channel
                    )
            else:
                await websocket.send_json(
                    {
                        "type": "error",
                        "data": {"message": f"Bilinmeyen mesaj tipi: {msg_type!r}"},
                    }
                )
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    finally:
        ws_manager.disconnect(websocket)
