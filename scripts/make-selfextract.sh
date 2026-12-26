#!/usr/bin/env bash
# Сборка самоустанавливающегося файла pm-<версия>-linux.run (архив + установщик в одном файле)
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
VER="$(cat VERSION)"
OUT="dist"; mkdir -p "$OUT"
TMP="$(mktemp -d)"
tar --exclude=node_modules --exclude=.git --exclude=data --exclude=dist -czf "$TMP/payload.tar.gz" .
cat > "$TMP/header.sh" <<'PM_HEADER'
#!/usr/bin/env bash
set -euo pipefail
echo "Self-extracting Project Manager installer"
TMPD="$(mktemp -d)"
LINE=$(LC_ALL=C awk '/^__PM_PAYLOAD__$/{print NR + 1; exit 0; }' "$0")
tail -n +"$LINE" "$0" | tar xz -C "$TMPD"
bash "$TMPD/install.sh" "$@"
rc=$?
rm -rf "$TMPD"
exit $rc
__PM_PAYLOAD__
PM_HEADER
cat "$TMP/header.sh" "$TMP/payload.tar.gz" > "$OUT/pm-$VER-linux.run"
chmod +x "$OUT/pm-$VER-linux.run"
rm -rf "$TMP"
echo "Готово: $OUT/pm-$VER-linux.run  (запуск: ./pm-$VER-linux.run)"
