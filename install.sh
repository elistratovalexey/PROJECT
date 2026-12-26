#!/usr/bin/env bash
# Самоустанавливающийся установщик Project Manager (Ubuntu 22.04/24.04/26.04)
set -euo pipefail
REPO_URL="https://github.com/elistratovalexey/PROJECT.git"
APP="project-manager"
PREFIX="${PM_PREFIX:-$HOME/.local/share/$APP}"
APPDIR="$PREFIX/app"
BIN="$HOME/.local/bin"
PORT="${PM_PORT:-3000}"
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "== Project Manager -> $PREFIX =="
[ "$(id -u)" -eq 0 ] && { echo "Запускайте от обычного пользователя (sudo используется точечно)"; exit 1; }

echo "== Зависимости =="
sudo apt-get update -qq
sudo apt-get install -y -qq curl git ca-certificates build-essential python3
if ! command -v node >/dev/null 2>&1 || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - >/dev/null
  sudo apt-get install -y -qq nodejs
fi
node -v; npm -v

mkdir -p "$APPDIR" "$BIN" "$PREFIX/data"
if [ -f "$SRC/backend/package.json" ]; then
  echo "== Копирую исходники из $SRC =="
  tar -C "$SRC" --exclude=node_modules --exclude=.git --exclude=data --exclude=dist -cf - . | tar -C "$APPDIR" -xf -
else
  echo "== Клонирую $REPO_URL =="
  if [ -d "$APPDIR/.git" ]; then git -C "$APPDIR" pull --ff-only; else git clone "$REPO_URL" "$APPDIR"; fi
fi

echo "== Backend =="
(cd "$APPDIR/backend" && npm install --omit=dev --no-audit --no-fund)
echo "== Frontend (сборка) =="
(cd "$APPDIR/frontend" && npm install --no-audit --no-fund && npm run build)

cat > "$BIN/pm" <<'PM_LAUNCHER'
#!/usr/bin/env bash
set -euo pipefail
PREFIX="${PM_PREFIX:-$HOME/.local/share/project-manager}"
APPDIR="$PREFIX/app"; DATA="$PREFIX/data"; LOG="$PREFIX/pm.log"; PIDF="$PREFIX/pm.pid"
PORT="${PM_PORT:-3000}"
running(){ [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF")" 2>/dev/null; }
case "${1:-start}" in
  start)
    if running; then echo "Уже запущено: http://localhost:$PORT"; exit 0; fi
    cd "$APPDIR/backend"
    PM_PORT="$PORT" PM_DATA_DIR="$DATA" PM_STATIC="$APPDIR/frontend/dist" nohup node src/index.js >>"$LOG" 2>&1 &
    echo $! > "$PIDF"; sleep 2
    running && echo "Project Manager: http://localhost:$PORT" || { echo "Ошибка запуска, см. $LOG"; tail -20 "$LOG"; exit 1; } ;;
  stop) running && { kill "$(cat "$PIDF")"; rm -f "$PIDF"; echo "Остановлено"; } || echo "Не запущено" ;;
  restart) "$0" stop; "$0" start ;;
  status) running && echo "работает (PID $(cat "$PIDF")), порт $PORT" || echo "остановлено" ;;
  logs) tail -n 60 -f "$LOG" ;;
  seed) cd "$APPDIR/backend" && PM_DATA_DIR="$DATA" node src/seed.js ;;
  update) bash "$APPDIR/scripts/update.sh" ;;
  uninstall) bash "$APPDIR/scripts/uninstall.sh" "${2:-}" ;;
  version) cat "$APPDIR/VERSION" ;;
  *) echo "pm {start|stop|restart|status|logs|seed|update|version|uninstall}" ;;
esac
PM_LAUNCHER
chmod +x "$BIN/pm"

mkdir -p "$HOME/.local/share/applications"
printf '%s\n' '[Desktop Entry]' 'Type=Application' 'Name=Project Manager' \
  "Exec=$BIN/pm start" 'Terminal=false' 'Categories=Office;ProjectManagement;' \
  > "$HOME/.local/share/applications/project-manager.desktop"

echo "== Готово =="
echo "Запуск:      pm start   -> http://localhost:$PORT"
echo "Демо-данные: pm seed"
echo "Обновление:  pm update"
echo "Логи/статус: pm logs | pm status"
case ":$PATH:" in *":$BIN:"*) ;; *) echo "Добавьте в PATH: echo 'export PATH=\"\$HOME/.local/bin:\$PATH\"' >> ~/.bashrc && source ~/.bashrc";; esac
