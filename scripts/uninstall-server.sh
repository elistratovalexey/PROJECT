#!/usr/bin/env bash
# Удаление старой серверной версии (pm, systemd, порт 3000)
set -uo pipefail
systemctl --user disable --now pm.service 2>/dev/null || true
rm -f "$HOME/.config/systemd/user/pm.service"
systemctl --user daemon-reload 2>/dev/null || true
"$HOME/.local/bin/pm" stop 2>/dev/null || true
pkill -f 'node src/index.js' 2>/dev/null || true
rm -f "$HOME/.local/bin/pm"
echo "Старая база сохранена как архив: $HOME/.local/share/project-manager/data/projects.db"
echo "Каталог серверной версии можно удалить: rm -rf $HOME/.local/share/project-manager"
