@echo off
REM Launch "How To Grow a Black Hole" with remote debugging enabled
REM This allows injecting JavaScript via Chrome DevTools Protocol
REM
REM NOTE: Edit the path below if your Steam library is in a different location.

set GAME_EXE="D:\Steam\steamapps\common\How To Grow a Black Hole\How To Grow a Black Hole.exe"

echo Stopping current game process...
taskkill /F /IM "How To Grow a Black Hole.exe" 2>nul
timeout /t 2 /nobreak >nul

echo Starting game with remote debugging on port 9222...
start "" %GAME_EXE% --remote-debugging-port=9222 --remote-allow-origins=*

echo Waiting for game to initialize...
timeout /t 8 /nobreak >nul

echo Game started. Debug port should be at http://127.0.0.1:9222
echo.
echo Now run: node htg_cheat.js read
pause
