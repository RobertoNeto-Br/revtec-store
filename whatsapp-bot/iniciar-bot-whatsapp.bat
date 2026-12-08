@echo off
cd /d "%~dp0"
if not exist "node_modules" (
  echo Instalando dependencias do conector WhatsApp...
  call npm install
)
echo Iniciando conector WhatsApp RevTec...
node index.mjs
pause
