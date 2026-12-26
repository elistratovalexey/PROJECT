#!/usr/bin/env bash
set -euo pipefail
PREFIX="${PM_PREFIX:-$HOME/.local/share/project-manager}"
"$HOME/.local/bin/pm" stop || true
rm -f "$HOME/.local/bin/pm" "$HOME/.local/share/applications/project-manager.desktop"
if [ "${1:-}" = "--purge" ]; then rm -rf "$PREFIX"; echo "Удалено полностью"; else rm -rf "$PREFIX/app"; echo "Удалено, данные сохранены в $PREFIX/data"; fi
