@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instale Node.js 24.14 ou superior pelo site oficial nodejs.org.
  pause
  exit /b 1
)
if not exist "node_modules\express" (
  call npm.cmd ci
  if errorlevel 1 (
    echo Nao foi possivel instalar as dependencias.
    pause
    exit /b 1
  )
)
echo Acesse http://127.0.0.1:3000 no navegador quando o servidor iniciar.
echo Demonstracao local: sem cobrancas ou entregas reais.
node --env-file=.env.demo scripts/demo.mjs
pause
