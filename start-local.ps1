$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $Root "backend"
$FrontendDir = Join-Path $Root "frontend"

$env:DATABASE_URL = "sqlite+aiosqlite:///./civicfix_dev.db"

Write-Host "Seeding CivicFix AI local database..." -ForegroundColor Cyan
Push-Location $BackendDir
& ".\.venv\Scripts\python.exe" -m app.seed
Pop-Location

Write-Host "Starting FastAPI backend on http://localhost:8000 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$BackendDir'; `$env:DATABASE_URL='sqlite+aiosqlite:///./civicfix_dev.db'; .\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000"

Write-Host "Starting React frontend on http://localhost:5173 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$FrontendDir'; npm run dev"

Write-Host "CivicFix AI is starting! Open http://localhost:5173 in your browser." -ForegroundColor Green

