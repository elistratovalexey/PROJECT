#!/usr/bin/env bash
# Установка настольного приложения на Ubuntu (без сервера)
set -euo pipefail
REPO="elistratovalexey/PROJECT"
APPDIR="$HOME/.local/share/project-manager-desktop"
BIN="$HOME/.local/bin"
mkdir -p "$APPDIR" "$BIN" "$HOME/.local/share/applications"
sudo apt-get update -qq
sudo apt-get install -y -qq curl libfuse2t64 libsecret-1-0 2>/dev/null || sudo apt-get install -y -qq curl libfuse2 libsecret-1-0
API="https://api.github.com/repos/$REPO/releases/latest"
URL="$(curl -fsSL "$API" | grep browser_download_url | grep -m1 '\.AppImage' | cut -d'"' -f4)"
[ -n "$URL" ] || { echo "В релизах пока нет AppImage — соберите из исходников: cd ui && npm i && npm run build; cd ../desktop && npm i && npm start"; exit 1; }
echo "Скачиваю $URL"
curl -fL "$URL" -o "$APPDIR/ProjectManager.AppImage"
chmod +x "$APPDIR/ProjectManager.AppImage"
printf '%s\n' '#!/usr/bin/env bash' "exec \"\$HOME/.local/share/project-manager-desktop/ProjectManager.AppImage\" \"\$@\"" > "$BIN/project-manager"
chmod +x "$BIN/project-manager"
printf '%s\n' '[Desktop Entry]' 'Type=Application' 'Name=Project Manager' \
  "Exec=$BIN/project-manager" 'Terminal=false' 'Categories=Office;ProjectManagement;' \
  > "$HOME/.local/share/applications/project-manager.desktop"
echo "Готово. Запуск: project-manager (или из меню приложений)"
