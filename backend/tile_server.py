"""Çevrimdışı harita: nilufer.mbtiles üzerinden PNG karo sunumu."""

from __future__ import annotations

import sqlite3
from pathlib import Path

from fastapi import APIRouter, HTTPException, Response

MAPS_DIR = Path(__file__).resolve().parent / "maps"
MBTILES_PATH = MAPS_DIR / "nilufer.mbtiles"


def _sqlite_ro_uri(path: Path) -> str:
    p = path.resolve().as_posix()
    if len(p) >= 2 and p[1] == ":":
        return f"file:/{p}?mode=ro"
    return f"file:{p}?mode=ro"


router = APIRouter(tags=["tiles"])


@router.get("/tiles/{z}/{x}/{y}.png")
def serve_mbtiles_tile(z: int, x: int, y: int) -> Response:
    """
    Leaflet XYZ (y kuzeyden). MBTiles TMS tile_row dönüşümü: row = 2^z - 1 - y.
    """
    if not MBTILES_PATH.is_file():
        raise HTTPException(status_code=404, detail="Harita dosyası bulunamadı (.mbtiles yok).")

    if z < 0 or x < 0 or y < 0:
        raise HTTPException(status_code=400, detail="Geçersiz karo indeksi.")

    y_tms = (2**z - 1) - y
    uri = _sqlite_ro_uri(MBTILES_PATH)
    try:
        conn = sqlite3.connect(uri, uri=True, timeout=10.0)
    except sqlite3.Error:
        raise HTTPException(status_code=500, detail="Veritabanı açılamadı.") from None

    try:
        row = conn.execute(
            "SELECT tile_data FROM tiles WHERE zoom_level = ? AND tile_column = ? AND tile_row = ?",
            (z, x, y_tms),
        ).fetchone()
    finally:
        conn.close()

    if not row or not row[0]:
        raise HTTPException(status_code=404, detail="Karo yok.")

    return Response(content=row[0], media_type="image/png")
