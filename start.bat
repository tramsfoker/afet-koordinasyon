@echo off
setlocal
cd /d "%~dp0"
set "ROOT=%CD%"

if exist "%ROOT%\.venv\Scripts\python.exe" (
  set "PY=%ROOT%\.venv\Scripts\python.exe"
) else (
  set "PY=python"
)

echo Nilufer Afet Koordinasyon Merkezi baslatiliyor...
echo.
echo [1/3] Python bagimliliklari kontrol ediliyor...
"%PY%" -m pip install -r backend\requirements.txt -q
if errorlevel 1 (
  echo Hata: pip install basarisiz.
  pause
  exit /b 1
)

echo [2/3] Backend baslatiliyor (yeni pencere)...
start "Nilufer Backend" cmd /k "cd /d \"%ROOT%\" && \"%PY%\" -m uvicorn backend.main:app --host 0.0.0.0 --port 8000"

timeout /t 3 /nobreak >nul

echo [3/3] Tarayici ve Vite...
start http://localhost:5173

cd /d "%ROOT%\frontend"
where npm >nul 2>&1
if errorlevel 1 (
  echo Hata: npm bulunamadi. Node.js 18+ kurun.
  pause
  exit /b 1
)
call npm install
call npm run dev

endlocal
