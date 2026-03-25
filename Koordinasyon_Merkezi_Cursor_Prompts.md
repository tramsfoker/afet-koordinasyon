# Nilüfer Afet Koordinasyon Merkezi — Masaüstü Uygulama
# Cursor Prompt Rehberi

> **Proje:** Afet yönetim merkezi için masaüstü izleme ve koordinasyon paneli
> **Teknoloji:** Python (FastAPI) + React (Vite) + meshtastic-python
> **Bağlantı:** USB ile bilgisayara bağlı Meshtastic cihaz ("Master Node")
> **Çalışma:** Tamamen çevrimdışı (internet gerektirmez)

---

## KURULUM

### Adım 1: Yeni proje oluştur

Terminalde:
```bash
mkdir nilufer-koordinasyon
cd nilufer-koordinasyon
git init
```

Cursor'da bu klasörü aç: File > Open Folder

### Adım 2: Cursor Rules dosyası oluştur

`.cursor/rules/koordinasyon.mdc` dosyasını oluştur (Cursor otomatik okur):
Aşağıdaki PROMPT K0'ı kullan.

---
---

## PROMPT K0 — Cursor Rules Dosyası

Cursor'da `.cursor/rules/koordinasyon.mdc` dosyasını oluştur, içeriği:

```
---
description: Nilüfer Afet Koordinasyon Merkezi - masaüstü uygulama
globs: "**/*"
alwaysApply: true
---

# Proje Bağlamı
Nilüfer Belediyesi afet koordinasyon merkezi masaüstü uygulaması.
Bilgisayara USB ile bağlı Meshtastic cihaz üzerinden tüm saha ağını izler.
Tamamen çevrimdışı çalışır (internet gerekmez).

# Teknoloji Stack
- Backend: Python 3.11+, FastAPI, meshtastic-python, WebSocket
- Frontend: React (Vite), TypeScript, Tailwind CSS, Leaflet.js
- DB: SQLite (yerel)
- Harita: Leaflet.js + çevrimdışı .mbtiles tile sunucusu
- İletişim: Backend ↔ Frontend arası WebSocket (gerçek zamanlı)

# Renk Teması (Nilüfer Belediyesi)
- Primary: #00979D (teal)
- Primary Dark: #007A7F
- Primary Light: #4DB8BD
- Background: #F5F5F5
- Surface: #FFFFFF
- Text: #2D2D2D
- Error/Acil: #D32F2F
- Success: #388E3C
- Warning: #FF9800

# Klasör Yapısı
nilufer-koordinasyon/
├── backend/
│   ├── main.py              # FastAPI sunucu + WebSocket
│   ├── mesh_bridge.py       # meshtastic-python bağlantı katmanı
│   ├── models.py            # SQLite modelleri
│   ├── database.py          # DB bağlantısı
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── App.tsx
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── types/
│   │   └── pages/
│   ├── public/
│   │   └── tiles/           # çevrimdışı harita dosyaları
│   ├── package.json
│   └── vite.config.ts
├── .cursor/rules/
└── README.md

# Kurallar
- Tüm UI metinleri Türkçe
- Tarih/saat formatı: DD.MM.YYYY HH:mm:ss
- Harita varsayılan merkez: 40.22, 28.95 (Bursa/Nilüfer)
- Tüm veriler SQLite'a loglanmalı (afet sonrası analiz için)
- WebSocket ile gerçek zamanlı güncelleme (polling yok)
- Hata durumlarında kullanıcıya açık Türkçe mesaj göster
```

---
---

## FAZ 1: BACKEND ALTYAPISI

---

### PROMPT B1 — Proje İskeleti

```
@Codebase

Masaüstü koordinasyon merkezi uygulamasının backend iskeletini oluştur.

1. backend/requirements.txt:
   fastapi==0.115.0
   uvicorn[standard]==0.30.0
   meshtastic==2.5.0
   websockets==13.0
   sqlalchemy==2.0.35
   aiosqlite==0.20.0
   pydantic==2.9.0

2. backend/main.py:
   - FastAPI uygulaması
   - CORS middleware (frontend'e izin)
   - WebSocket endpoint: /ws
   - REST endpoint'leri:
     GET /api/nodes → tüm cihaz listesi
     GET /api/nodes/{node_id} → tek cihaz detayı
     GET /api/messages → mesaj geçmişi
     POST /api/messages/send → mesaj gönder
     GET /api/channels → kanal listesi
     GET /api/status → bağlantı durumu
   - Uygulama başlangıcında meshtastic cihaza otomatik bağlantı
   - Startup/shutdown event'leri

3. backend/database.py:
   - SQLite bağlantısı (async, aiosqlite)
   - DB dosyası: backend/koordinasyon.db
   - Tablo oluşturma

4. backend/models.py (SQLAlchemy):
   Tablo: nodes
   - node_id (TEXT, PK)
   - long_name (TEXT)
   - short_name (TEXT)
   - full_name (TEXT, kişi kartından)
   - role (TEXT)
   - team (TEXT)
   - latitude (REAL)
   - longitude (REAL)
   - altitude (REAL)
   - battery_level (INTEGER)
   - snr (REAL)
   - rssi (INTEGER)
   - last_heard (DATETIME)
   - hops_away (INTEGER)
   - is_online (BOOLEAN)
   - firmware_version (TEXT)

   Tablo: messages
   - id (INTEGER, PK, autoincrement)
   - from_node (TEXT)
   - to_node (TEXT, null=broadcast)
   - channel (INTEGER)
   - text (TEXT)
   - timestamp (DATETIME)
   - is_emergency (BOOLEAN)
   - is_read (BOOLEAN)
   - rx_snr (REAL)
   - hop_start (INTEGER)

   Tablo: positions
   - id (INTEGER, PK, autoincrement)
   - node_id (TEXT)
   - latitude (REAL)
   - longitude (REAL)
   - altitude (REAL)
   - timestamp (DATETIME)

Sadece iskelet, henüz meshtastic bağlantısı yapma.
Build: pip install -r requirements.txt && python -c "from backend.main import app"
```

---

### PROMPT B2 — Meshtastic Bağlantı Katmanı

```
@Codebase

backend/mesh_bridge.py dosyasını oluştur.
Bu, bilgisayara USB ile bağlı Meshtastic cihazla iletişim kurar.

1. MeshBridge sınıfı:
   - __init__(): meshtastic.serial_interface.SerialInterface kullan
   - connect(): USB'den otomatik cihaz bul ve bağlan
     - Bulamazsa 5 saniyede bir tekrar dene
     - Bağlantı durumunu logla
   - disconnect(): temiz kapanış
   - send_message(text, destination, channel): mesaj gönder
     - destination=None → broadcast (herkese)
     - destination=node_id → özel mesaj
   - get_nodes(): bağlı ağdaki tüm node bilgilerini döndür
   - get_channels(): kanal listesini döndür
   - get_my_info(): master cihaz bilgisini döndür

2. Callback'ler (meshtastic pub/sub):
   - on_receive(packet): gelen her paket
     - TEXT_MESSAGE_APP → mesaj DB'ye kaydet + WebSocket'e yayınla
     - POSITION_APP → konum güncelle + WebSocket'e yayınla
     - NODEINFO_APP → node bilgisi güncelle
     - TELEMETRY_APP → batarya/sinyal güncelle
   - on_connection(interface, topic): bağlantı durumu değişiklikleri
   - on_node(node): yeni node keşfi

3. Acil durum algılama:
   - Gelen mesajda "ACİL DURUM", "SOS", "YARDIM" geçiyorsa
     is_emergency=True olarak işaretle
   - WebSocket'e öncelikli bildirim gönder

4. Hata yönetimi:
   - USB bağlantısı koptuğunda otomatik yeniden bağlanma
   - Timeout ve hata logları

meshtastic kütüphanesinin pub/sub yapısını kullan:
from pubsub import pub
pub.subscribe(on_receive, "meshtastic.receive")
pub.subscribe(on_connection, "meshtastic.connection.established")

Test: python -c "from backend.mesh_bridge import MeshBridge; print('OK')"
```

---

### PROMPT B3 — WebSocket Gerçek Zamanlı İletişim

```
@Codebase

backend/main.py'deki WebSocket endpoint'ini tamamla.

1. WebSocket Manager sınıfı:
   - active_connections listesi
   - connect(websocket): yeni bağlantı ekle
   - disconnect(websocket): bağlantı çıkar
   - broadcast(data): tüm bağlı client'lara JSON gönder

2. WebSocket mesaj tipleri (JSON):
   Sunucudan client'a:
   {
     "type": "node_update",
     "data": { node bilgileri }
   }
   {
     "type": "message_received",
     "data": { mesaj bilgileri }
   }
   {
     "type": "position_update",
     "data": { node_id, lat, lon, timestamp }
   }
   {
     "type": "emergency",
     "data": { mesaj bilgileri, öncelik: "critical" }
   }
   {
     "type": "connection_status",
     "data": { "connected": true/false, "device": "..." }
   }

   Client'tan sunucuya:
   {
     "type": "send_message",
     "data": { "text": "...", "to": "node_id or null", "channel": 0 }
   }

3. MeshBridge callback'lerini WebSocket'e bağla:
   - Mesaj geldiğinde → broadcast("message_received", ...)
   - Konum geldiğinde → broadcast("position_update", ...)
   - Acil durum → broadcast("emergency", ...) — ayrı tip
   - Node güncellendiğinde → broadcast("node_update", ...)

4. Backend başlangıç akışı:
   startup event:
   - DB tablolarını oluştur
   - MeshBridge'i başlat ve USB cihaza bağlan
   - Bağlantı durumunu logla
   shutdown event:
   - MeshBridge kapat
   - DB bağlantısını kapat

Test: uvicorn backend.main:app --reload
Tarayıcıda: http://localhost:8000/docs (Swagger UI)
```

---
---

## FAZ 2: FRONTEND DASHBOARD

---

### PROMPT F1 — React Proje İskeleti

```
@Codebase

frontend/ klasöründe React + Vite + TypeScript projesi oluştur.

1. Proje oluştur:
   cd frontend
   npm create vite@latest . -- --template react-ts
   npm install
   npm install tailwindcss @tailwindcss/vite
   npm install leaflet react-leaflet @types/leaflet
   npm install lucide-react
   npm install recharts

2. tailwind.config.js'te Nilüfer renk temasını ekle:
   colors: {
     nilufer: {
       primary: '#00979D',
       dark: '#007A7F',
       light: '#4DB8BD',
       bg: '#F5F5F5',
       surface: '#FFFFFF',
       text: '#2D2D2D',
       error: '#D32F2F',
       success: '#388E3C',
       warning: '#FF9800',
     }
   }

3. Temel dosya yapısı:
   src/
   ├── App.tsx              # Ana layout
   ├── hooks/
   │   └── useWebSocket.ts  # WebSocket bağlantı hook'u
   ├── types/
   │   └── index.ts         # TypeScript tipleri
   ├── components/
   │   ├── Sidebar.tsx       # Sol panel: node listesi
   │   ├── MapView.tsx       # Harita
   │   ├── ChatPanel.tsx     # Mesajlaşma paneli
   │   ├── NodeCard.tsx      # Cihaz durum kartı
   │   ├── StatusBar.tsx     # Üst durum çubuğu
   │   └── EmergencyBanner.tsx # Acil durum banner'ı
   └── pages/
       └── Dashboard.tsx     # Ana dashboard sayfası

4. TypeScript tipleri (types/index.ts):
   interface Node {
     nodeId: string
     longName: string
     shortName: string
     fullName: string | null
     role: string | null
     team: string | null
     latitude: number | null
     longitude: number | null
     batteryLevel: number | null
     snr: number | null
     rssi: number | null
     lastHeard: string
     hopsAway: number
     isOnline: boolean
   }

   interface Message {
     id: number
     fromNode: string
     toNode: string | null
     channel: number
     text: string
     timestamp: string
     isEmergency: boolean
   }

   interface WebSocketMessage {
     type: 'node_update' | 'message_received' | 'position_update' | 'emergency' | 'connection_status'
     data: any
   }

5. useWebSocket hook:
   - ws://localhost:8000/ws adresine bağlan
   - Otomatik yeniden bağlanma (3 saniye)
   - Gelen mesajları parse et ve callback'lere dağıt
   - Bağlantı durumu state'i

Test: cd frontend && npm run dev
Tarayıcıda: http://localhost:5173
```

---

### PROMPT F2 — Ana Dashboard Layout

```
@Codebase

Dashboard.tsx'i tam özellikli olarak tasarla.

Layout (tam ekran, 3 sütun):

┌──────────────────────────────────────────────────┐
│ StatusBar (üst, tam genişlik)                    │
├──────────┬───────────────────────┬───────────────┤
│ Sidebar  │     MapView           │  ChatPanel    │
│ (280px)  │     (esnek)           │  (360px)      │
│          │                       │               │
│ Node     │  Harita + pinler      │  Mesajlar     │
│ listesi  │                       │  + gönderme   │
│          │                       │               │
│ Filtre   │                       │  Hızlı mesaj  │
│ ve arama │                       │  butonları    │
│          │                       │               │
├──────────┴───────────────────────┴───────────────┤
│ EmergencyBanner (acil durum varsa, altta)         │
└──────────────────────────────────────────────────┘

1. StatusBar (üst çubuk):
   - Sol: "Nilüfer Afet Koordinasyon Merkezi" başlık
   - Orta: Bağlantı durumu (🟢 Bağlı / 🔴 Bağlantı Yok)
   - Sağ: Aktif cihaz sayısı, son güncelleme zamanı, saat
   - Arka plan: #00979D, metin: beyaz

2. Sidebar (sol panel):
   - Üstte arama kutusu
   - Filtre: "Tümü" / "Çevrimiçi" / "Çevrimdışı" / "Acil"
   - Node listesi (kaydırılabilir):
     Her satır: Avatar (baş harfler) + Ad + Görev + Batarya + Sinyal
     Çevrimiçi: beyaz arka plan
     Çevrimdışı: gri arka plan, soluk metin
     Acil durum: kırmızı kenarlı
   - Bir node'a tıklayınca: haritada odakla + sağda detay aç

3. MapView (orta):
   - Leaflet.js harita, varsayılan merkez: 40.22, 28.95 (Nilüfer)
   - Her node için pin (baş harfler içinde)
   - Pin rengi role göre:
     Arama Kurtarma: kırmızı
     Lojistik: turuncu
     Sağlık: yeşil
     Koordinatör: mavi
     Sivil: mor
     Diğer: teal
   - Pin'e tıklayınca popup: Ad, Görev, Batarya, Son görülme, Mesaj Gönder

4. ChatPanel (sağ panel):
   - Üstte kanal/kişi seçimi (tab veya dropdown)
   - Mesaj listesi (kaydırılabilir, en yeni altta)
   - Her mesaj: Gönderen adı + metin + saat
   - Acil mesajlar kırmızı arka plan
   - Altta: mesaj input + gönder butonu
   - Hızlı mesaj butonları: "Durum Raporu İste", "Toplanma Emri", "Geri Çekil"

5. EmergencyBanner:
   - Acil durum mesajı gelince ekranın altında kırmızı banner
   - Titreşim animasyonu
   - "🚨 ACİL: [Ad] yardım istiyor — [Konum] — [Saat]"
   - Tıklayınca haritada odakla
   - Kapatma butonu (X)

Tüm metinler Türkçe.
Arka plan: #F5F5F5, kartlar: beyaz, vurgu: #00979D.
```

---

### PROMPT F3 — Canlı Harita

```
@Codebase

components/MapView.tsx'i detaylandır.

1. Leaflet harita:
   - Varsayılan tile: OpenStreetMap
   - Varsayılan merkez: [40.22, 28.95] zoom: 13
   - Çevrimdışı destek: eğer public/tiles/ klasöründe
     .mbtiles veya {z}/{x}/{y}.png tile dosyaları varsa
     önce onları kullan, yoksa online fallback

2. Node pin'leri:
   - Her node için özel DivIcon (Leaflet custom marker)
   - Yuvarlak, 36px, role rengine göre arka plan
   - İçinde baş harfler (beyaz, bold)
   - Çevrimdışı node'lar: yarı saydam (%50 opacity)
   - Acil durum node'u: etrafında kırmızı halka animasyonu (pulse)

3. Pin popup:
   - Ad Soyad (bold)
   - Görev / Ekip
   - 🔋 Batarya: %XX
   - 📡 Sinyal: XX dBm
   - 🕐 Son: 14:32:15
   - [Mesaj Gönder] butonu → ChatPanel'e yönlendir
   - [Yol Tarifi] butonu → Google Maps deep link (varsa)

4. Konum çizgileri:
   - Seçili node'un son 1 saatteki hareket izini çizgi olarak göster
   - Renk: node'un role rengi, yarı saydam

5. Harita kontrolleri:
   - Sağ üst: "Tümünü Göster" butonu (tüm pin'leri kapsayan zoom)
   - Sağ üst: Katman seçici (Personel / İşaret Noktaları / Hareket İzi)
   - Sol alt: Ölçek çubuğu

6. WebSocket entegrasyonu:
   - position_update gelince ilgili pin'i anında güncelle (animasyonlu)
   - Yeni node gelince pin ekle
   - Node çevrimdışı olunca pin soldur
```

---

### PROMPT F4 — Detaylı Node Paneli

```
@Codebase

Sidebar'da bir node'a tıklayınca açılan detay paneli oluştur.

Sidebar'ın altında veya üstünde slide-in panel:

1. Başlık bölümü:
   - Büyük avatar (48px, baş harfler)
   - Ad Soyad (bold, 18px)
   - Görev + Ekip kodu
   - Durum badge: "Çevrimiçi" (yeşil) / "Çevrimdışı" (gri)

2. Cihaz bilgileri (grid, 2 sütun):
   - Batarya: %XX (renkli çubuk)
   - Sinyal: XX dBm (ikon)
   - Mesafe: ~2.3 km
   - Atlama: 2 hop
   - Son görülme: 14:32:15
   - Yazılım: 2.5.1

3. Konum bilgileri:
   - Enlem, Boylam (kopyalanabilir)
   - Rakım: XXX m
   - "Haritada Göster" butonu

4. Eylemler:
   - "Mesaj Gönder" butonu → ChatPanel'de bu kişiyi seç
   - "Konum İste" butonu → cihaza konum isteği gönder
   - "Durum Raporu İste" → hazır mesaj gönder

5. Mesaj geçmişi:
   - Bu node ile yapılan son 10 mesajın özeti
   - Her mesaj: metin (kısaltılmış) + saat
   - "Tüm mesajları gör" linki
```

---

### PROMPT F5 — Acil Durum Yönetimi

```
@Codebase

Acil durum (SOS) için özel yönetim bileşenleri oluştur.

1. EmergencyBanner.tsx:
   - Acil mesaj gelince ekranın altında tam genişlik kırmızı banner
   - Animasyon: 2 saniye pulse efekti
   - İçerik: "🚨 [Ad] — [Görev] ACİL YARDIM İSTİYOR"
   - "📍 Konuma Git" butonu → haritada odakla
   - "💬 Yanıtla" butonu → chat aç
   - "✕" kapatma butonu
   - Birden fazla acil durum varsa stack olarak göster

2. Ses bildirimi:
   - Acil durum gelince tarayıcıda alarm sesi çal
   - new Audio('/alarm.mp3').play()
   - public/ klasörüne basit bir alarm.mp3 ekle (placeholder)

3. Acil durum listesi:
   - Sidebar'da "Acil" filtresine tıklayınca
     sadece acil durum bildirimi olan node'lar görünsün
   - Her biri kırmızı kenarlı kart
   - Üzerinde geçen süre sayacı: "3 dk önce"

4. Toplu bildirim gönderme:
   - StatusBar'da "📢 Tüm Sahaya Mesaj" butonu
   - Tıklayınca modal: mesaj yaz + broadcast gönder
   - Hazır şablonlar: "Toplanma Emri", "Bölge Boşaltma",
     "Durum Raporu Gönderin", "Görev Sonu"
```

---
---

## FAZ 3: ÇEVRIMDIŞI HARİTA

---

### PROMPT H1 — Tile Sunucusu

```
@Codebase

Çevrimdışı harita desteği ekle.

1. backend/tile_server.py:
   - .mbtiles dosyasını oku (SQLite formatında)
   - FastAPI endpoint: GET /tiles/{z}/{x}/{y}.png
   - .mbtiles dosyası backend/maps/ klasöründe aranacak
   - Dosya yoksa 404 döndür

2. frontend MapView'da:
   - Tile URL'i: http://localhost:8000/tiles/{z}/{x}/{y}.png
   - Bu URL çalışmazsa OpenStreetMap fallback
   - Harita sol alt köşede durum: "🟢 Çevrimdışı Harita" / "🟡 Çevrimiçi"

3. README.md'ye çevrimdışı harita indirme talimatı ekle:
   - https://openmaptiles.org veya QGIS ile Bursa bölgesi .mbtiles indir
   - backend/maps/nilufer.mbtiles olarak kaydet
   - Otomatik algılanır

Backend: python -m uvicorn backend.main:app --reload
Frontend: cd frontend && npm run dev
```

---
---

## FAZ 4: RAPORLAMA

---

### PROMPT R1 — İstatistik ve Log Paneli

```
@Codebase

Dashboard'a istatistik ve log bölümü ekle.

1. StatusBar'a istatistik dropdown:
   Tıklayınca açılan panel:
   - Toplam cihaz sayısı
   - Çevrimiçi cihaz sayısı
   - Son 1 saatte gelen mesaj sayısı
   - Acil durum sayısı
   - Ortalama batarya seviyesi
   - Ortalama sinyal kalitesi

2. Basit grafikler (recharts):
   - Son 1 saat mesaj yoğunluğu (bar chart)
   - Aktif cihaz sayısı zaman grafiği (line chart)

3. Log paneli:
   - ChatPanel'in altında veya tab olarak
   - Kronolojik event listesi:
     "[14:32] Ahmet Yılmaz bağlandı"
     "[14:33] Yeni mesaj: GENEL kanalında"
     "[14:35] 🚨 SOS alındı: Fatma Demir"
     "[14:36] Mehmet Kaya çevrimdışı oldu"
   - Filtreleme: Tümü / Bağlantı / Mesaj / Acil / Konum

4. CSV export:
   - "Rapor İndir" butonu
   - Son X saatteki tüm mesajları CSV olarak indir
   - Sütunlar: Zaman, Gönderen, Alıcı, Kanal, Mesaj, Acil, Konum
```

---
---

## FAZ 5: PAKETLEME VE ÇALIŞTIRMA

---

### PROMPT P1 — Tek Komutla Başlatma

```
@Codebase

Uygulamayı tek komutla başlatacak script oluştur.

1. start.bat (Windows):
   @echo off
   echo Nilufer Afet Koordinasyon Merkezi baslatiliyor...
   echo.
   echo [1/3] Python bagimliliklari kontrol ediliyor...
   pip install -r backend/requirements.txt -q
   echo [2/3] Backend baslatiliyor...
   start /B python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000
   timeout /t 3 /nobreak
   echo [3/3] Dashboard aciliyor...
   start http://localhost:5173
   cd frontend && npm run dev

2. start.sh (Linux/Mac):
   #!/bin/bash
   echo "Nilüfer Afet Koordinasyon Merkezi başlatılıyor..."
   pip install -r backend/requirements.txt -q
   cd backend && uvicorn main:app --host 0.0.0.0 --port 8000 &
   sleep 3
   cd ../frontend && npm run dev &
   xdg-open http://localhost:5173

3. README.md:
   # Nilüfer Afet Koordinasyon Merkezi

   ## Kurulum
   1. Python 3.11+ ve Node.js 18+ kurun
   2. Meshtastic cihazı USB ile bağlayın
   3. `start.bat` (Windows) veya `./start.sh` (Linux) çalıştırın
   4. Tarayıcıda otomatik açılır

   ## Kullanım
   - Sol panel: Saha personeli listesi
   - Orta: Canlı harita
   - Sağ: Mesajlaşma
   - Kırmızı banner: Acil durum bildirimleri

   ## Çevrimdışı Harita
   backend/maps/ klasörüne .mbtiles dosyası koyun.
   Bursa bölgesi: openmaptiles.org'dan indirin.

   ## Sorun Giderme
   - "Cihaz bulunamadı" → USB kablosunu kontrol edin
   - Harita boş → internet bağlantısı veya .mbtiles dosyası gerekli
   - Mesaj gitmiyor → cihaz bağlantısını kontrol edin
```

---
---

## PIPELINE KULLANIMI

Cursor Composer'ı (Ctrl+I) Agent modunda aç ve şunu yaz:

```
koordinasyon.mdc kurallarını oku.
B1 prompt'undan başla, sırayla B2, B3, F1, F2, F3, F4, F5, H1, R1, P1 yap.
Her adımda: kodu yaz → test et → hata varsa düzelt → sonraki adım.
3 denemede düzelmeyen hata olursa dur ve raporla.
```

---
---

## İLERLEME TAKİP

| Prompt | Açıklama | Durum |
|--------|----------|-------|
| K0 | Cursor rules | ⬜ |
| B1 | Backend iskelet | ⬜ |
| B2 | Meshtastic bağlantı | ⬜ |
| B3 | WebSocket | ⬜ |
| F1 | React proje | ⬜ |
| F2 | Dashboard layout | ⬜ |
| F3 | Canlı harita | ⬜ |
| F4 | Node detay paneli | ⬜ |
| F5 | Acil durum yönetimi | ⬜ |
| H1 | Çevrimdışı harita | ⬜ |
| R1 | İstatistik ve log | ⬜ |
| P1 | Paketleme | ⬜ |
