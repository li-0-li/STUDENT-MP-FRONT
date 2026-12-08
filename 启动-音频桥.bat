@echo off
chcp 65001 >nul
title Audio Bridge (Student MP live voice) - port 8081

rem ================================================================
rem Audio bridge launcher for student MP live voice (2026-12-08).
rem
rem Use case: VOICE_MODE=bridge (default). The bridge is a local
rem Node + ffmpeg process, INDEPENDENT from the local backend (8080).
rem   downlink: ffmpeg pulls rtmp://192.168.100.3:1071/room/{room}
rem             -> transcodes to mp3 -> HTTP :8081/audio/{room}.mp3
rem   uplink  : WS :8081/ws/uplink receives PCM chunks from miniapp
rem             -> ffmpeg -> LiveKit ingress (RTMP)
rem
rem Prerequisites:
rem   1. Company intranet / VPN (SRS 192.168.100.3:1071 reachable)
rem   2. Node.js installed (node/npm on PATH)
rem   3. ffmpeg installed (on PATH)
rem   4. npm deps under tools/ (ws) - auto installed on first run
rem
rem Keep rem comments ASCII-only; mixed-encoding rem lines break cmd.
rem ================================================================

echo ============================================
echo  Student MP audio bridge  (port 8081)
echo ============================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] node not found on PATH. Install Node.js first.
  goto :end
)
where ffmpeg >nul 2>&1
if errorlevel 1 (
  echo [ERROR] ffmpeg not found on PATH. Install ffmpeg first.
  goto :end
)

cd /d "%~dp0tools"

if not exist "node_modules\ws" (
  echo [INFO] First run: installing ws dependency...
  call npm install
  if errorlevel 1 (
    echo [ERROR] npm install failed. Check npm registry / network.
    goto :end
  )
)

echo [INFO] Checking if port 8081 is free...
powershell -NoProfile -Command "if (Get-NetTCPConnection -LocalPort 8081 -State Listen -ErrorAction SilentlyContinue) { exit 1 } else { exit 0 }" >nul 2>&1
if errorlevel 1 (
  echo [WARN] Port 8081 already in use. Bridge may already be running.
  echo         If not, stop the occupying process before continuing.
)

echo [INFO] Checking SRS reachability (192.168.100.3:1071)...
powershell -NoProfile -Command "if (Test-NetConnection 192.168.100.3 -Port 1071 -InformationLevel Quiet -WarningAction SilentlyContinue) { exit 0 } else { exit 1 }" >nul 2>&1
if errorlevel 1 (
  echo [WARN] 192.168.100.3:1071 unreachable. Connect company intranet/VPN,
  echo         otherwise audio downlink will fail.
)

echo.
echo [OK] Starting audio bridge: http://127.0.0.1:8081
echo   mp3 downlink : /audio/{room}.mp3
echo   pcm  uplink  : ws://127.0.0.1:8081/ws/uplink
echo   Stop with Ctrl+C. Keep this window open while testing voice.
echo.

node audio-bridge.js

:end
echo.
echo Bridge stopped (or an error occurred).
pause
