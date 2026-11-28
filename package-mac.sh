#!/bin/bash
# ==============================================================================
# SE Caption Generator - build the macOS release zip (run on a Mac)
# Output: output/SE_Caption_Generator_v<version>_macOS.zip
# ==============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd -P)"
VERSION="$(sed -n 's/.*ExtensionBundleVersion="\([^"]*\)".*/\1/p' "$ROOT/extension/CSXS/manifest.xml" | head -1)"
VERSION="${VERSION:-1.2.0}"
NAME="SE Caption Generator"
STAGE="$(mktemp -d)/$NAME"
OUTZIP="$ROOT/output/SE_Caption_Generator_v${VERSION}_macOS.zip"

[ -x "$ROOT/engine/mac/whisper-cli" ] || { echo "engine/mac/whisper-cli missing - run build-mac-engine.sh first"; exit 1; }
[ -x "$ROOT/engine/mac/ffmpeg" ]      || { echo "engine/mac/ffmpeg missing - run build-mac-engine.sh first"; exit 1; }
[ -f "$ROOT/ggml-small.bin" ]         || { echo "ggml-small.bin missing"; exit 1; }

echo "Staging $NAME v$VERSION ..."
mkdir -p "$STAGE/engine" "$STAGE/temp" "$STAGE/output"
cp -p "$ROOT/ggml-small.bin" "$ROOT/README.txt" "$ROOT/install.command" "$STAGE/"
[ -f "$ROOT/CHANGELOG.txt" ] && cp -p "$ROOT/CHANGELOG.txt" "$STAGE/"
[ -f "$ROOT/THIRD-PARTY-NOTICES.txt" ] && cp -p "$ROOT/THIRD-PARTY-NOTICES.txt" "$STAGE/"
cp -Rp "$ROOT/engine/mac" "$STAGE/engine/mac"
for v in "$ROOT"/ggml-silero*.bin; do [ -f "$v" ] && cp -p "$v" "$STAGE/"; done   # optional VAD model
rsync -a --exclude '.DS_Store' --exclude 'install-config.json' "$ROOT/extension/" "$STAGE/extension/"
chmod +x "$STAGE/install.command" "$STAGE/engine/mac/"*

mkdir -p "$ROOT/output"
rm -f "$OUTZIP"
# ditto keeps executable bits and symlinks (plain zip can lose them)
ditto -c -k --sequesterRsrc --keepParent "$STAGE" "$OUTZIP"
rm -rf "$(dirname "$STAGE")"

echo "Created: $OUTZIP ($(du -h "$OUTZIP" | cut -f1))"
