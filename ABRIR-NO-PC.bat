@echo off
chcp 65001 >nul
title AMS Orthanc
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js nao encontrado.
  echo Instale em: https://nodejs.org  ^(versao LTS^)
  echo Depois volte a abrir este ficheiro.
  echo.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo npm nao encontrado. Reinstale o Node.js LTS.
  pause
  exit /b 1
)

echo.
echo A preparar AMS Orthanc...
if not exist "node_modules\" (
  echo A instalar dependencias ^(so na primeira vez^)...
  call npm install
  if errorlevel 1 (
    echo Falha no npm install.
    pause
    exit /b 1
  )
)

echo.
echo A iniciar... Em seguida abra no browser:
echo.
echo    http://127.0.0.1:8042
echo.
echo Nao feche esta janela enquanto estiver a usar.
echo.
start "" "http://127.0.0.1:8042"
call npm start
pause
