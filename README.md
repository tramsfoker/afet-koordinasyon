# Nilüfer Afet Koordinasyon Merkezi

Nilüfer Belediyesi afet koordinasyon merkezi masaüstü uygulaması. USB ile bağlı Meshtastic cihazı üzerinden saha ağını izler; tamamen çevrimdışı çalışabilir.

## Kurulum

1. **Python 3.11+** ve **Node.js 18+** kurun.
2. Meshtastic cihazını USB ile bağlayın (isteğe bağlı; uygulama cihaz olmadan da açılır).
3. Proje kökünde sanal ortam (önerilir):
   ```bash
   python -m venv .venv
   .venv\Scripts\activate
   pip install -r backend/requirements.txt
   cd frontend && npm install && cd ..
   ```
4. **Windows:** `start.bat` çalıştırın.  
   **Linux / macOS:** `chmod +x start.sh && ./start.sh`
5. Tarayıcıda Vite adresi açılır: `http://localhost:5173` (API ve WebSocket Vite proxy ile `8000` portuna gider).

## Kullanım

- **Sol panel:** Saha personeli listesi ve filtreler
- **Orta alan:** Canlı harita (çevrimdışı `.mbtiles` varsa yerel karolar)
- **Sağ panel:** Mesajlaşma ve **Olay günlüğü** sekmesi
- **Üst çubuk:** Bağlantı durumu, **İstatistik** menüsü, tüm sahaya mesaj
- **Kırmızı banner:** Acil durum bildirimleri

## Çevrimdışı harita

`backend/maps/` klasörüne Bursa bölgesi `.mbtiles` dosyasını koyun (ör. `nilufer.mbtiles`).  
Örnek kaynak: [OpenMapTiles](https://openmaptiles.org/) veya QGIS ile bölge çıktısı.

## Geliştirici komutları

```bash
# Backend
python -m uvicorn backend.main:app --reload --port 8000

# Frontend
cd frontend && npm run dev
```

## Teknoloji

FastAPI, meshtastic-python, WebSocket, React (Vite), TypeScript, Tailwind CSS, Leaflet, SQLite.
