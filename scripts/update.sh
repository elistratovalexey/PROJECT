#!/usr/bin/env bash
# Обновление установленной копии из GitHub (ветка main) + проверка последнего релиза
set -euo pipefail
PREFIX="${PM_PREFIX:-$HOME/.local/share/project-manager}"
APPDIR="$PREFIX/app"
REPO_URL="https://github.com/elistratovalexey/PROJECT.git"
cd "$APPDIR"
if [ -d .git ]; then
  git fetch --all --prune && git reset --hard origin/main
else
  TMP="$(mktemp -d)"; git clone --depth 1 "$REPO_URL" "$TMP/src"
  tar -C "$TMP/src" --exclude=node_modules --exclude=.git -cf - . | tar -C "$APPDIR" -xf -
  rm -rf "$TMP"
fi
(cd backend && npm install --omit=dev --no-audit --no-fund)
(cd frontend && npm install --no-audit --no-fund && npm run build)
LATEST="$(curl -fsSL https://api.github.com/repos/elistratovalexey/PROJECT/releases/latest | grep -m1 '"tag_name"' | cut -d'"' -f4 || true)"
echo "Установлено: $(cat VERSION 2>/dev/null || echo '?'); последний релиз GitHub: ${LATEST:-нет данных}"
"$HOME/.local/bin/pm" restart || true
