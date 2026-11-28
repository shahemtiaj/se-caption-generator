#!/bin/bash
# ==============================================================================
# SE Caption Generator - build the macOS installer package (run on a Mac)
#
# Needs: engine/mac/whisper-cli + engine/mac/ffmpeg (build-mac-engine.sh)
#        ggml-small.bin in the repo root
# Output: dist/SE-Caption-Generator-mac.pkg
# Optional: INSTALLER_SIGN_ID="Developer ID Installer: Name (TEAMID)"
# ==============================================================================
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd -P)"
ROOT="$(cd "$HERE/../.." && pwd -P)"
VERSION="$(sed -n 's/.*ExtensionBundleVersion="\([^"]*\)".*/\1/p' "$ROOT/extension/CSXS/manifest.xml" | head -1)"
PKG_ID="com.se.captiongenerator.pkg"
WORK="$(mktemp -d)"
PAYLOAD="$WORK/payload"
APP="$PAYLOAD/Library/Application Support/SE Caption Generator"
DIST="$ROOT/dist"
OUT="$DIST/SE-Caption-Generator-mac.pkg"

die() { echo "ERROR: $*" >&2; exit 1; }
[ -x "$ROOT/engine/mac/whisper-cli" ] || die "engine/mac/whisper-cli missing (run build-mac-engine.sh)"
[ -x "$ROOT/engine/mac/ffmpeg" ]      || die "engine/mac/ffmpeg missing (run build-mac-engine.sh)"
[ -f "$ROOT/ggml-small.bin" ]         || die "ggml-small.bin missing"

echo "==> Staging payload v$VERSION"
mkdir -p "$APP/engine" "$APP/temp" "$APP/output"
cp -p "$ROOT/ggml-small.bin" "$ROOT/README.txt" "$ROOT/CHANGELOG.txt" "$ROOT/THIRD-PARTY-NOTICES.txt" "$APP/"
cp -Rp "$ROOT/engine/mac" "$APP/engine/mac"
rsync -a --exclude '.DS_Store' --exclude 'install-config.json' "$ROOT/extension/" "$APP/extension/"
cp -p "$HERE/Uninstall SE Caption Generator.command" "$APP/"
chmod 755 "$APP/engine/mac/"* "$APP/Uninstall SE Caption Generator.command"
xattr -cr "$PAYLOAD" 2>/dev/null || true

chmod 755 "$HERE/scripts/postinstall"

echo "==> pkgbuild"
pkgbuild --root "$PAYLOAD" \
         --identifier "$PKG_ID" \
         --version "$VERSION" \
         --scripts "$HERE/scripts" \
         --install-location "/" \
         "$WORK/core.pkg"

echo "==> productbuild"
RES="$WORK/resources"
mkdir -p "$RES"
cp "$HERE/resources/"*.html "$RES/"
cp "$ROOT/brand/se-caption-icon-256.png" "$RES/background.png"
sed "s/@VERSION@/$VERSION/g" "$HERE/distribution.xml" > "$WORK/distribution.xml"

mkdir -p "$DIST"
SIGN_ARGS=()
[ -n "${INSTALLER_SIGN_ID:-}" ] && SIGN_ARGS=(--sign "$INSTALLER_SIGN_ID")
productbuild --distribution "$WORK/distribution.xml" \
             --resources "$RES" \
             --package-path "$WORK" \
             "${SIGN_ARGS[@]+"${SIGN_ARGS[@]}"}" \
             "$OUT"

rm -rf "$WORK"
echo "==> Created $OUT ($(du -h "$OUT" | cut -f1))"
