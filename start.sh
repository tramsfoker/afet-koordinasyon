#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(pwd)"

if [[ -x "$ROOT/.venv/bin/python" ]]; then
  PY="$ROOT/.venv/bin/python"
elif command -v python3 >/dev/null 2>&1; then
  PY="python3"
else
  PY="python"
fi

echo "Nilüfer Afet Koordinasyon Merkezi başlatılıyor..."
echo ""
echo "[1/3] Python bağımlılıkları kontrol ediliyor..."
"$PY" -m pip install -r backend/requirements.txt -q

echo "[2/3] Backend başlatılıyor..."
"$PY" -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 &
BACK_PID=$!
sleep 3

echo "[3/3] Tarayıcı ve Vite..."
(command -v xdg-open >/dev/null && xdg-open http://localhost:5173) || true
(command -v open >/dev/null && open http://localhost:5173) || true

cd "$ROOT/frontend"
npm install
npm run dev
wait "$BACK_PID"
