"""USB üzerinden Meshtastic köprüsü — pub/sub, yeniden bağlanma, olay bildirimi."""

from __future__ import annotations

import asyncio
import logging
import threading
import time
from datetime import datetime
from typing import Any, Callable, Optional

from pubsub import pub

from meshtastic import BROADCAST_ADDR
from meshtastic.serial_interface import SerialInterface

logger = logging.getLogger(__name__)

_EMERGENCY_MARKERS = ("ACİL DURUM", "SOS", "YARDIM")


def is_emergency_text(text: str) -> bool:
    u = text.upper()
    return any(m in u for m in _EMERGENCY_MARKERS)


MeshEventHandler = Optional[Callable[[str, dict[str, Any]], None]]


class MeshBridge:
    """Meshtastic SerialInterface sarmalayıcı; pub/sub ile paketleri işler."""

    def __init__(self, dev_path: str | None = None) -> None:
        self._dev_path = dev_path
        self.interface: SerialInterface | None = None
        self._lock = threading.Lock()
        self._connect_thread: threading.Thread | None = None
        self._stop_reconnect = threading.Event()
        self._loop: asyncio.AbstractEventLoop | None = None
        self._on_event: MeshEventHandler = None
        self._subscribed = False
        self._subscribe_pub()

    def set_event_loop(self, loop: asyncio.AbstractEventLoop | None) -> None:
        self._loop = loop

    def set_event_handler(self, handler: MeshEventHandler) -> None:
        self._on_event = handler

    def _subscribe_pub(self) -> None:
        if self._subscribed:
            return
        pub.subscribe(self._on_receive_text, "meshtastic.receive.text")
        pub.subscribe(self._on_receive_position, "meshtastic.receive.position")
        pub.subscribe(self._on_receive_user, "meshtastic.receive.user")
        pub.subscribe(self._on_receive_telemetry, "meshtastic.receive.telemetry")
        pub.subscribe(self._on_connection_established, "meshtastic.connection.established")
        pub.subscribe(self._on_connection_lost, "meshtastic.connection.lost")
        pub.subscribe(self._on_node_updated, "meshtastic.node.updated")
        pub.subscribe(
            self._on_receive_nodeinfo_packet,
            "meshtastic.receive.data.NODEINFO_APP",
        )
        self._subscribed = True

    def _unsubscribe_pub(self) -> None:
        if not self._subscribed:
            return
        try:
            pub.unsubscribe(self._on_receive_text, "meshtastic.receive.text")
            pub.unsubscribe(self._on_receive_position, "meshtastic.receive.position")
            pub.unsubscribe(self._on_receive_user, "meshtastic.receive.user")
            pub.unsubscribe(self._on_receive_telemetry, "meshtastic.receive.telemetry")
            pub.unsubscribe(self._on_connection_established, "meshtastic.connection.established")
            pub.unsubscribe(self._on_connection_lost, "meshtastic.connection.lost")
            pub.unsubscribe(self._on_node_updated, "meshtastic.node.updated")
            pub.unsubscribe(
                self._on_receive_nodeinfo_packet,
                "meshtastic.receive.data.NODEINFO_APP",
            )
        except Exception as ex:
            logger.debug("pub.unsubscribe: %s", ex)
        self._subscribed = False

    def _emit(self, event_type: str, data: dict[str, Any]) -> None:
        if self._on_event:
            try:
                self._on_event(event_type, data)
            except Exception:
                logger.exception("Olay işleyici hatası: %s", event_type)

    def _schedule_coro(self, coro: Any) -> None:
        loop = self._loop
        if loop is None or not loop.is_running():
            logger.debug("Event loop yok; DB işlemi atlandı.")
            return
        try:
            asyncio.run_coroutine_threadsafe(coro, loop)
        except Exception:
            logger.exception("Coroutine zamanlama hatası")

    def _on_receive_text(self, packet: dict | None = None, interface=None, **_: Any) -> None:
        if interface is not self.interface or packet is None:
            return
        decoded = packet.get("decoded") or {}
        text = decoded.get("text") or ""
        from_id = packet.get("fromId") or str(packet.get("from", ""))
        to_id = packet.get("toId")
        channel = packet.get("channel")
        if channel is None:
            channel = decoded.get("channel", 0)
        if not isinstance(channel, int):
            channel = 0
        rx_snr = packet.get("rxSnr") or packet.get("snr")
        hop_start = packet.get("hopStart")
        emergency = is_emergency_text(text) if text else False
        payload = {
            "from_node": from_id,
            "to_node": to_id,
            "channel": channel,
            "text": text,
            "timestamp": datetime.utcnow().isoformat(),
            "is_emergency": emergency,
            "rx_snr": rx_snr,
            "hop_start": hop_start,
        }
        event = "emergency" if emergency else "message_received"
        self._emit(event, payload)
        self._schedule_coro(self._persist_incoming_message(payload))

    def _on_receive_position(self, packet: dict | None = None, interface=None, **_: Any) -> None:
        if interface is not self.interface or packet is None:
            return
        decoded = packet.get("decoded") or {}
        pos = decoded.get("position") or {}
        from_id = packet.get("fromId") or str(packet.get("from", ""))
        lat_i = pos.get("latitudeI")
        lon_i = pos.get("longitudeI")
        lat = lat_i / 1e7 if lat_i is not None else None
        lon = lon_i / 1e7 if lon_i is not None else None
        alt = pos.get("altitude")
        payload = {
            "node_id": from_id,
            "latitude": lat,
            "longitude": lon,
            "altitude": float(alt) if alt is not None else None,
            "timestamp": datetime.utcnow().isoformat(),
        }
        self._emit("position_update", payload)
        self._schedule_coro(self._persist_position(payload))

    def _on_receive_user(self, packet: dict | None = None, interface=None, **_: Any) -> None:
        if interface is not self.interface or packet is None:
            return
        self._handle_node_packet(packet)

    def _on_receive_telemetry(self, packet: dict | None = None, interface=None, **_: Any) -> None:
        if interface is not self.interface or packet is None:
            return
        decoded = packet.get("decoded") or {}
        telem = decoded.get("telemetry") or {}
        metrics = telem.get("deviceMetrics") or {}
        battery = metrics.get("batteryLevel")
        from_id = packet.get("fromId") or str(packet.get("from", ""))
        payload = {
            "node_id": from_id,
            "battery_level": int(battery) if battery is not None else None,
            "snr": packet.get("rxSnr") or packet.get("snr"),
            "rssi": packet.get("rxRssi") or packet.get("rssi"),
        }
        self._emit("node_update", payload)
        self._schedule_coro(self._merge_node_telemetry(payload))

    def _on_receive_nodeinfo_packet(
        self, packet: dict | None = None, interface=None, **_: Any
    ) -> None:
        """NODEINFO_APP (protobuf yolu); nodedb güncellemesi + user ile aynı işleme."""
        if interface is not self.interface or packet is None:
            return
        self._handle_node_packet(packet)

    def _on_node_updated(self, node: dict | None = None, interface=None, **_: Any) -> None:
        if interface is not self.interface or not node:
            return
        self._ingest_mesh_node_dict(node, None)

    def _on_connection_established(self, interface=None, **_: Any) -> None:
        if interface is not self.interface:
            return
        dev = getattr(interface, "devPath", None) or getattr(
            getattr(interface, "stream", None), "port", None
        )
        logger.info("Meshtastic bağlantısı kuruldu: %s", dev)
        self._emit(
            "connection_status",
            {
                "connected": True,
                "device": str(dev) if dev else "serial",
                "my_node_id": self.get_my_node_id(),
            },
        )
        self._schedule_delayed_node_sync(interface)

    def _on_connection_lost(self, interface=None, **_: Any) -> None:
        if interface is not self.interface:
            return
        logger.warning("Meshtastic bağlantısı koptu.")
        self._emit(
            "connection_status",
            {"connected": False, "device": None, "my_node_id": None},
        )
        with self._lock:
            self.interface = None

    def _handle_node_packet(self, packet: dict) -> None:
        decoded = packet.get("decoded") or {}
        user = decoded.get("user") or {}
        raw_id = user.get("id")
        if raw_id is None or (isinstance(raw_id, str) and not raw_id.strip()):
            raw_id = packet.get("fromId")
        if raw_id is None:
            raw_id = packet.get("from")
        node_id = str(raw_id).strip() if raw_id is not None else ""
        if not node_id:
            return
        print(f"[NODE] {node_id} bulundu", flush=True)
        payload = {
            "node_id": node_id,
            "long_name": user.get("longName"),
            "short_name": user.get("shortName"),
            "full_name": user.get("longName"),
            "role": None,
            "team": None,
            "last_heard": datetime.utcnow(),
            "is_online": True,
        }
        pos = decoded.get("position") or user.get("position")
        if isinstance(pos, dict):
            lat_i = pos.get("latitudeI")
            lon_i = pos.get("longitudeI")
            if lat_i is not None:
                payload["latitude"] = lat_i / 1e7
            if lon_i is not None:
                payload["longitude"] = lon_i / 1e7
            if pos.get("altitude") is not None:
                payload["altitude"] = float(pos["altitude"])
        self._emit("node_update", payload)
        self._schedule_coro(self._upsert_node_db(payload))

    def _ingest_mesh_node_dict(self, node: dict, map_key: str | None) -> None:
        payload = self._node_dict_to_payload(node, map_key)
        nid = str(payload.get("node_id") or "").strip()
        if not nid:
            return
        print(f"[NODE] {nid} bulundu", flush=True)
        self._emit("node_update", payload)
        self._schedule_coro(self._upsert_node_db(payload))

    def _sync_nodes_from_interface(self, interface: Any) -> None:
        with self._lock:
            if interface is not self.interface:
                return
            nodes_dict = getattr(interface, "nodes", None) or {}
        n = len(nodes_dict)
        print(f"[NODE] interface.nodes count={n}", flush=True)
        if n == 0:
            print("[NODE] uyari: interface.nodes bos (config/node indirimi bekleniyor olabilir)", flush=True)
        for map_key, node in list(nodes_dict.items()):
            if not isinstance(node, dict):
                continue
            mk = str(map_key) if map_key is not None else None
            self._ingest_mesh_node_dict(node, mk)

    def _schedule_delayed_node_sync(self, interface: Any) -> None:
        """Radio node veritabanı dolana kadar birkaç kez dene."""

        def run(delay: float) -> None:
            time.sleep(delay)
            self._sync_nodes_from_interface(interface)

        for d in (0.5, 3.0, 8.0):
            threading.Thread(
                target=run,
                args=(d,),
                daemon=True,
                name=f"mesh-sync-nodes-{d}",
            ).start()

    def _node_dict_to_payload(self, node: dict, map_key: str | None = None) -> dict[str, Any]:
        user = node.get("user") or {}
        num = node.get("num")
        uid = user.get("id")
        node_id = str(uid).strip() if uid is not None and str(uid).strip() else ""
        if not node_id and map_key:
            node_id = str(map_key).strip()
        if not node_id and num is not None:
            try:
                node_id = f"!{int(num):08x}"
            except (TypeError, ValueError):
                node_id = str(num)
        pos = node.get("position") or {}
        lat, lon, alt = None, None, None
        if isinstance(pos, dict):
            li, lo = pos.get("latitudeI"), pos.get("longitudeI")
            if li is not None:
                lat = li / 1e7
            if lo is not None:
                lon = lo / 1e7
            if pos.get("altitude") is not None:
                alt = float(pos["altitude"])
        return {
            "node_id": node_id,
            "long_name": user.get("longName"),
            "short_name": user.get("shortName"),
            "full_name": user.get("longName"),
            "role": None,
            "team": None,
            "latitude": lat,
            "longitude": lon,
            "altitude": alt,
            "last_heard": datetime.utcnow(),
            "is_online": True,
        }

    async def _persist_incoming_message(self, p: dict[str, Any]) -> None:
        from backend.database import AsyncSessionLocal
        from backend.models import Message

        async with AsyncSessionLocal() as session:
            msg = Message(
                from_node=p.get("from_node"),
                to_node=p.get("to_node"),
                channel=int(p.get("channel") or 0),
                text=p.get("text") or "",
                timestamp=datetime.utcnow(),
                is_emergency=bool(p.get("is_emergency")),
                is_read=False,
                rx_snr=p.get("rx_snr"),
                hop_start=p.get("hop_start"),
                status="sent",
            )
            session.add(msg)
            await session.commit()

    async def _persist_position(self, p: dict[str, Any]) -> None:
        from backend.database import AsyncSessionLocal
        from backend.models import Node, Position

        async with AsyncSessionLocal() as session:
            pos = Position(
                node_id=p["node_id"],
                latitude=p.get("latitude"),
                longitude=p.get("longitude"),
                altitude=p.get("altitude"),
                timestamp=datetime.utcnow(),
            )
            session.add(pos)
            node = await session.get(Node, p["node_id"])
            if node:
                node.latitude = p.get("latitude")
                node.longitude = p.get("longitude")
                node.altitude = p.get("altitude")
                node.last_heard = datetime.utcnow()
            await session.commit()

    async def _merge_node_telemetry(self, p: dict[str, Any]) -> None:
        from backend.database import AsyncSessionLocal
        from backend.models import Node

        async with AsyncSessionLocal() as session:
            node = await session.get(Node, p["node_id"])
            if not node:
                node = Node(node_id=p["node_id"], is_online=True)
                session.add(node)
            if p.get("battery_level") is not None:
                node.battery_level = p["battery_level"]
            if p.get("snr") is not None:
                node.snr = float(p["snr"])
            if p.get("rssi") is not None:
                node.rssi = int(p["rssi"])
            node.last_heard = datetime.utcnow()
            await session.commit()

    async def _upsert_node_db(self, p: dict[str, Any]) -> None:
        from backend.database import AsyncSessionLocal
        from backend.models import Node

        nid = p.get("node_id")
        if not nid:
            return
        async with AsyncSessionLocal() as session:
            node = await session.get(Node, nid)
            if not node:
                node = Node(node_id=nid)
                session.add(node)
            for key in (
                "long_name",
                "short_name",
                "full_name",
                "role",
                "team",
                "latitude",
                "longitude",
                "altitude",
                "battery_level",
                "snr",
                "rssi",
                "is_online",
            ):
                if key in p and p[key] is not None:
                    setattr(node, key, p[key])
            if p.get("last_heard"):
                node.last_heard = p["last_heard"]
            await session.commit()

    def connect(self) -> None:
        if self._connect_thread and self._connect_thread.is_alive():
            return
        self._stop_reconnect.clear()

        def runner() -> None:
            logger.info("Meshtastic bağlantı döngüsü başladı.")
            while not self._stop_reconnect.is_set():
                with self._lock:
                    connected = self.interface is not None and self.interface.isConnected.is_set()
                if connected:
                    time.sleep(1)
                    continue
                try:
                    iface = SerialInterface(
                        devPath=self._dev_path, connectNow=True, noProto=False
                    )
                    if getattr(iface, "stream", None) is None or not hasattr(
                        iface, "isConnected"
                    ):
                        logger.warning(
                            "Seri port bulunamadı veya arayüz hazır değil; 5 sn sonra tekrar."
                        )
                        time.sleep(5)
                        continue
                    with self._lock:
                        self.interface = iface
                    logger.info("USB Meshtastic cihazına bağlanıldı.")
                except Exception:
                    logger.exception(
                        "Meshtastic bağlantı hatası; 5 saniye sonra yeniden denenecek."
                    )
                    time.sleep(5)

        self._connect_thread = threading.Thread(target=runner, name="mesh-reconnect", daemon=True)
        self._connect_thread.start()

    def disconnect(self) -> None:
        self._stop_reconnect.set()
        with self._lock:
            iface = self.interface
            self.interface = None
        if iface:
            try:
                iface.close()
            except Exception:
                logger.exception("Kapanış sırasında hata")
        if self._connect_thread:
            self._connect_thread.join(timeout=5)
            self._connect_thread = None

    @staticmethod
    def _normalize_destination(destination: Any) -> Any:
        """BROADCAST, !hex, ondalık node numarası veya nodes sözlük anahtarı."""
        if destination is None:
            return BROADCAST_ADDR
        if isinstance(destination, int):
            return destination
        s = str(destination).strip()
        if not s or s.lower() in ("broadcast", "all", "^all"):
            return BROADCAST_ADDR
        if s.startswith("!"):
            return s
        # 8 haneli hex (Meshtastic node id gövdesi)
        if len(s) == 8 and all(c in "0123456789abcdefABCDEF" for c in s):
            return f"!{s.lower()}"
        if s.isdigit():
            return int(s)
        return s

    def _resolve_destination_for_interface(self, iface: Any, dest: Any) -> Any:
        """meshtastic our_exit (sys.exit) tetiklenmesin diye nodes ön kontrolü."""
        if dest == BROADCAST_ADDR or isinstance(dest, int):
            return dest
        if isinstance(dest, str) and dest.startswith("!"):
            return dest
        nodes = getattr(iface, "nodes", None) or {}
        if isinstance(dest, str):
            if dest in nodes:
                return dest
            for key in nodes:
                if key == dest or key.endswith(dest) or dest in key:
                    logger.debug("Hedef node anahtarı eşlendi: %r -> %r", dest, key)
                    return key
            raise RuntimeError(
                f"Node ağ veritabanında yok: {dest!r}. "
                "Meshtastic'ten gelen tam id (!xxxx) veya yayın kullanın."
            )
        return dest

    def send_message(
        self,
        text: str,
        destination: str | None = None,
        channel: int = 0,
    ) -> None:
        """
        Metni RF üzerinden gönderir. Seri kuyruk/sleep asyncio döngüsünü kilitlemesin diye
        çağıran tarafta asyncio.to_thread kullanılmalıdır.
        """
        dest_raw = self._normalize_destination(destination)
        print(
            "[MESH] Gönderiliyor:",
            {
                "text": text[:120],
                "destination_raw": destination,
                "dest_normalized": repr(dest_raw),
                "channel": channel,
            },
            flush=True,
        )
        with self._lock:
            iface = self.interface
            if not iface or not iface.isConnected.is_set():
                raise RuntimeError("Meshtastic bağlı değil; mesaj gönderilemedi.")
            dest = self._resolve_destination_for_interface(iface, dest_raw)
            # CLI sendText() varsayılanı wantAck=False; True bazı ortamlarda kuyruk/ACK ile sorun çıkarabiliyor.
            want_ack = False
            logger.info(
                "RF metin gönderiliyor: kanal=%s hedef=%r wantAck=%s (broadcast=%s)",
                channel,
                dest,
                want_ack,
                dest == BROADCAST_ADDR,
            )
            iface.sendText(
                text,
                destinationId=dest,
                channelIndex=int(channel),
                wantAck=want_ack,
            )
        print("[MESH] Gönderildi!", flush=True)

    def get_nodes(self) -> dict[str, Any]:
        with self._lock:
            iface = self.interface
        if not iface or not iface.nodes:
            return {}
        return dict(iface.nodes)

    def get_channels(self) -> list[dict[str, Any]]:
        with self._lock:
            iface = self.interface
        if not iface:
            return []
        chans = getattr(iface, "_localChannels", []) or []
        out = []
        for c in chans:
            try:
                out.append(c if isinstance(c, dict) else c.__dict__)
            except Exception:
                out.append({"repr": repr(c)})
        return out

    def get_my_info(self) -> dict[str, Any] | None:
        with self._lock:
            iface = self.interface
        if not iface or not iface.myInfo:
            return None
        try:
            from google.protobuf.json_format import MessageToDict

            return MessageToDict(iface.myInfo)
        except Exception:
            return {"repr": repr(iface.myInfo)}

    def get_my_node_id(self) -> str | None:
        """Bu cihazın ağdaki node id'si (!xxxxxxxx), bağlı değilse None."""
        with self._lock:
            iface = self.interface
        if not iface or not iface.myInfo:
            return None
        try:
            num = int(iface.myInfo.my_node_num)
        except (TypeError, ValueError, AttributeError):
            return None
        return f"!{num & 0xFFFFFFFF:08x}"
