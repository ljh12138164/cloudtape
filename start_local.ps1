# One-command local dev launcher for CloudTape (PG 18 + Turborepo Go API + Astro)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

if (-not (Test-Path ".env")) { Copy-Item ".env.example" ".env" }
Write-Host "[1/2] Starting low-memory PostgreSQL 18..." -ForegroundColor Cyan
pnpm db:up

Write-Host "[2/2] Starting Go API (:8090) and Astro (:4321) via Turborepo..." -ForegroundColor Green
pnpm dev
