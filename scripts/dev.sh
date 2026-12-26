#!/usr/bin/env bash
# Запуск из исходников: собирает интерфейс и открывает окно Electron
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
cp -r core desktop/core 2>/dev/null || true
(cd ui && npm install --no-audit --no-fund && npm run build)
(cd desktop && npm install --no-audit --no-fund && npm start)
