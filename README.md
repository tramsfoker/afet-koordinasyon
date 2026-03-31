# Nilüfer Afet Koordinasyon Merkezi

Nilüfer Belediyesi afet koordinasyon merkezi masaüstü uygulaması. USB ile bağlı Meshtastic cihazı üzerinden saha ağını izler; tamamen çevrimdışı çalışabilir.

## Gereksinimler

- **Python 3.11+**
- **Node.js 18+**

## Kurulum

1. Meshtastic cihazını USB ile bağlayın (isteğe bağlı; uygulama cihaz olmadan da açılır).
2. Proje kökünde sanal ortam (önerilir):

   ```bash
   python -m venv .venv
   .venv\Scripts\activate
   pip install -r backend/requirements.txt
   cd frontend && npm install && cd ..
   ```

## Çevrimdışı harita

OpenStreetMap karoları tek komutla indirilir; çıktılar:

- `frontend/public/tiles/{z}/{x}/{y}.png`
- `backend/maps/nilufer.mbtiles` (SQLite MBTiles)
- `frontend/public/tiles/offline-ready.json` ve `.offline` işaret dosyası

Proje kökünden:

```bash
python backend/download_tiles.py
```

**Bölge ve zoom:** Nilüfer merkezli dikdörtgen (yaklaşık Bursa kent merkezi / Nilüfer ilçe çevresi): kuzey `40.32°`, güney `40.10°`, batı `28.75°`, doğu `29.15°`. Çevrimdışı paket zoom **9–17**. Arayüzde harita zoom **9–19** (yerel katmanda 18–19, son gerçek karo seviyesi 17’den ölçeklenir). `MapView.tsx` içindeki `MAX_BOUNDS` ile `download_tiles.py` bbox’ı senkron tutulmalıdır.

İndirme yarım kalırsa script tekrar çalıştırılabilir; diskte olan karolar atlanır, `.mbtiles` her tam çalıştırmada baştan üretilir.

## Çalıştırma

**Windows:** proje kökünde `start.bat` (backend ayrı pencerede, Vite bu pencerede).

**Manuel:**

```bash
# Terminal 1 — proje kökü
python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000

# Terminal 2
cd frontend && npm run dev
```

Tarayıcı: **http://localhost:5173** — API ve WebSocket, Vite proxy ile `8000` portuna gider. Yerel karolar geliştirme modunda `public/tiles` üzerinden sunulur.

## Kullanım

- **Sol panel:** Saha personeli listesi ve filtreler
- **Orta alan:** Canlı harita (çevrimdışı karolar veya OpenStreetMap)
- **Sağ panel:** Mesajlaşma ve **Olay günlüğü** sekmesi
- **Üst çubuk:** Bağlantı durumu, **İstatistik** menüsü, tüm sahaya mesaj
- **Kırmızı banner:** Acil durum bildirimleri

## Teknoloji

FastAPI, meshtastic-python, WebSocket, React (Vite), TypeScript, Tailwind CSS, Leaflet, SQLite.
