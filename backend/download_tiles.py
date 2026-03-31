#!/usr/bin/env python3
"""
Bursa / Nilüfer için OpenStreetMap karolarını indirir.

Çıktılar:
  - frontend/public/tiles/{z}/{x}/{y}.png
  - backend/maps/nilufer.mbtiles (SQLite MBTiles, TMS tile_row)

Kullanım (proje kökünden):
  python backend/download_tiles.py
"""

from __future__ import annotations

import json
import math
import sqlite3
import sys
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

# Proje kökü (backend/ bir üst)
ROOT = Path(__file__).resolve().parent.parent
TILES_ROOT = ROOT / "frontend" / "public" / "tiles"
MAPS_DIR = ROOT / "backend" / "maps"
MBTILES_PATH = MAPS_DIR / "nilufer.mbtiles"

# Sınırlar (derece) — Nilüfer merkez (40.22, 28.95), yatay pencere (~16:9) için enlem boyundan geniş.
# MapView.tsx içindeki MAX_BOUNDS ile uyumlu olmalı.
NORTH = 40.32
SOUTH = 40.10
WEST = 28.75
EAST = 29.15

# OSM’e aşırı yük olmaması için çevrimdışı üst zoom 17; haritada 18–19 için Leaflet ölçekler (maxNativeZoom).
ZOOM_MIN = 9
ZOOM_MAX = 17

DELAY_AFTER_DOWNLOAD_SEC = 0.5
USER_AGENT = "NiluferAfetKoordinasyon/1.0"
OSM_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
MAX_RETRIES = 3


def deg2num(lat_deg: float, lon_deg: float, zoom: int) -> tuple[int, int]:
    """Web Mercator XYZ karo indeksi (y kuzeyden güneye artar)."""
    lat_rad = math.radians(lat_deg)
    n = 2.0**zoom
    xtile = int((lon_deg + 180.0) / 360.0 * n)
    ytile = int(
        (1.0 - math.log(math.tan(lat_rad) + 1.0 / math.cos(lat_rad)) / math.pi)
        / 2.0
        * n
    )
    return xtile, ytile


def tile_range_for_zoom(
    zoom: int,
    north: float,
    south: float,
    west: float,
    east: float,
) -> tuple[int, int, int, int]:
    """Bbox ile kesişen karoların x_min, x_max, y_min, y_max (dahil)."""
    corners = (
        deg2num(north, west, zoom),
        deg2num(north, east, zoom),
        deg2num(south, west, zoom),
        deg2num(south, east, zoom),
    )
    xs = [c[0] for c in corners]
    ys = [c[1] for c in corners]
    x_min, x_max = min(xs), max(xs)
    y_min, y_max = min(ys), max(ys)
    lim = 2**zoom - 1
    x_min = max(0, min(x_min, lim))
    x_max = max(0, min(x_max, lim))
    y_min = max(0, min(y_min, lim))
    y_max = max(0, min(y_max, lim))
    if x_min > x_max:
        x_min, x_max = x_max, x_min
    if y_min > y_max:
        y_min, y_max = y_max, y_min
    return x_min, x_max, y_min, y_max


def count_tiles() -> tuple[int, dict[int, int]]:
    """Toplam karo sayısı ve zoom başına sayı."""
    per_z: dict[int, int] = {}
    total = 0
    for z in range(ZOOM_MIN, ZOOM_MAX + 1):
        xm, xM, ym, yM = tile_range_for_zoom(z, NORTH, SOUTH, WEST, EAST)
        c = (xM - xm + 1) * (yM - ym + 1)
        per_z[z] = c
        total += c
    return total, per_z


def download_bytes(z: int, x: int, y: int) -> bytes:
    url = OSM_URL.format(z=z, x=x, y=y)
    last_err: Exception | None = None
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            req = Request(url, headers={"User-Agent": USER_AGENT})
            with urlopen(req, timeout=60) as resp:
                data = resp.read()
            if not data:
                raise ValueError("Boş yanıt")
            time.sleep(DELAY_AFTER_DOWNLOAD_SEC)
            return data
        except (HTTPError, URLError, TimeoutError, ValueError, OSError) as e:
            last_err = e
            if attempt < MAX_RETRIES:
                time.sleep(1.0 * attempt)
    raise RuntimeError(f"İndirilemedi z={z} x={x} y={y}: {last_err}") from last_err


def init_mbtiles(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS metadata (
            name TEXT UNIQUE,
            value TEXT
        );
        CREATE TABLE IF NOT EXISTS tiles (
            zoom_level INTEGER,
            tile_column INTEGER,
            tile_row INTEGER,
            tile_data BLOB
        );
        CREATE UNIQUE INDEX IF NOT EXISTS tile_index
            ON tiles (zoom_level, tile_column, tile_row);
        """
    )
    meta = [
        ("name", "Nilufer Afet Koordinasyon"),
        ("type", "baselayer"),
        ("version", "1.3"),
        ("format", "png"),
        ("description", "Bursa Nilüfer OSM karoları"),
        ("bounds", f"{WEST},{SOUTH},{EAST},{NORTH}"),
        ("minzoom", str(ZOOM_MIN)),
        ("maxzoom", str(ZOOM_MAX)),
    ]
    conn.executemany(
        "INSERT OR REPLACE INTO metadata (name, value) VALUES (?, ?)", meta
    )


def insert_tile_mbtiles(
    conn: sqlite3.Connection, z: int, x: int, y_xyz: int, png: bytes
) -> None:
    y_tms = (2**z - 1) - y_xyz
    conn.execute(
        "INSERT OR REPLACE INTO tiles (zoom_level, tile_column, tile_row, tile_data) "
        "VALUES (?, ?, ?, ?)",
        (z, x, y_tms, png),
    )


def main() -> int:
    print("Bursa/Nilüfer harita verileri indiriliyor...")
    print(
        f"  Bbox: N={NORTH} S={SOUTH} W={WEST} E={EAST}  |  Zoom {ZOOM_MIN}–{ZOOM_MAX}"
    )

    TILES_ROOT.mkdir(parents=True, exist_ok=True)
    MAPS_DIR.mkdir(parents=True, exist_ok=True)

    total_planned, per_z = count_tiles()
    print(f"  Tahmini toplam karo: {total_planned}")

    if MBTILES_PATH.exists():
        MBTILES_PATH.unlink()

    conn = sqlite3.connect(MBTILES_PATH, timeout=60)
    try:
        init_mbtiles(conn)

        done = 0
        skipped = 0
        downloaded = 0
        total_bytes = 0

        for z in range(ZOOM_MIN, ZOOM_MAX + 1):
            xm, xM, ym, yM = tile_range_for_zoom(z, NORTH, SOUTH, WEST, EAST)
            z_total = per_z[z]
            z_done = 0

            for x in range(xm, xM + 1):
                for y in range(ym, yM + 1):
                    path = TILES_ROOT / str(z) / str(x) / f"{y}.png"
                    png: bytes

                    if path.exists() and path.stat().st_size > 0:
                        png = path.read_bytes()
                        skipped += 1
                    else:
                        png = download_bytes(z, x, y)
                        path.parent.mkdir(parents=True, exist_ok=True)
                        path.write_bytes(png)
                        downloaded += 1

                    insert_tile_mbtiles(conn, z, x, y, png)
                    total_bytes += len(png)

                    done += 1
                    z_done += 1
                    pct_z = 100.0 * z_done / z_total if z_total else 100.0
                    pct_all = 100.0 * done / total_planned if total_planned else 100.0
                    sys.stdout.write(
                        f"\rZoom {z}: {z_done}/{z_total} tile indirildi (%{pct_z:.0f})"
                        f" | Toplam: {done}/{total_planned} (%{pct_all:.0f})   "
                    )
                    sys.stdout.flush()

                    if done % 40 == 0:
                        conn.commit()

            conn.commit()
            sys.stdout.write("\n")
            print(f"  — Zoom {z} bitti ({z_total} karo)", flush=True)

        conn.commit()
    finally:
        conn.close()

    # Çevrimdışı işaretleri (Vite public)
    (TILES_ROOT / ".offline").write_text("ok\n", encoding="utf-8")
    manifest = {
        "region": "nilufer",
        "zoomMin": ZOOM_MIN,
        "zoomMax": ZOOM_MAX,
        "bounds": {"north": NORTH, "south": SOUTH, "west": WEST, "east": EAST},
    }
    (TILES_ROOT / "offline-ready.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    mb = total_bytes / (1024 * 1024)
    print(
        f"Tamamlandı! {done} tile indirildi ({mb:.0f}MB) "
        f"— yeni ağ: {downloaded}, önbellekten: {skipped}"
    )
    print(f"  Dosyalar: {TILES_ROOT}")
    print(f"  MBTiles:  {MBTILES_PATH}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        print("\nİptal edildi.", file=sys.stderr)
        raise SystemExit(130)
