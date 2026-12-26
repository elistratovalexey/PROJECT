#!/usr/bin/env bash
# Диагностика и починка установки на Ubuntu
set -uo pipefail
PREFIX="${PM_PREFIX:-$HOME/.local/share/project-manager}"
APP="$PREFIX/app"; DATA="$PREFIX/data"; PORT="${PM_PORT:-3000}"
echo "== Окружение =="; . /etc/os-release; echo "$PRETTY_NAME"; node -v 2>/dev/null || echo "node: НЕТ"; npm -v 2>/dev/null || echo "npm: НЕТ"
echo "== Файлы =="; ls "$APP" 2>/dev/null || echo "Приложение не установлено: $APP"
echo "== Сборка UI =="; [ -f "$APP/frontend/dist/index.html" ] && echo "dist: OK" || echo "dist: НЕТ (нужна пересборка)"

if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  echo "== Ставлю Node 22 =="
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - >/dev/null 2>&1 && sudo apt-get install -y nodejs \
    || { echo "NodeSource недоступен для этой версии Ubuntu — ставлю из репозитория"; sudo apt-get update -qq && sudo apt-get install -y nodejs npm; }
  node -v
fi

echo "== Зависимости backend =="
(cd "$APP/backend" && npm install --omit=dev --no-audit --no-fund) || (cd "$APP/backend" && npm rebuild better-sqlite3 --build-from-source)
echo "== Сборка frontend =="
(cd "$APP/frontend" && npm install --no-audit --no-fund && npm run build)

echo "== Порт $PORT =="; (ss -ltnp 2>/dev/null | grep ":$PORT ") || echo "свободен"
echo "== Пробный запуск (8 сек) =="
(cd "$APP/backend" && PM_PORT="$PORT" PM_DATA_DIR="$DATA" PM_STATIC="$APP/frontend/dist" timeout 8 node src/index.js) 2>&1 | tail -20
echo "== Проверка API =="
(cd "$APP/backend" && PM_PORT="$PORT" PM_DATA_DIR="$DATA" PM_STATIC="$APP/frontend/dist" nohup node src/index.js >>"$PREFIX/pm.log" 2>&1 & echo $! > "$PREFIX/pm.pid")
sleep 3; curl -s "http://localhost:$PORT/api/version" || echo "API не отвечает — смотрите $PREFIX/pm.log"
echo; echo "IP для телефона:"; hostname -I
