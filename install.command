#!/bin/bash
# ==============================================================================
# SE Caption Generator - macOS installer for Adobe After Effects
# Double-click this file (first time: right-click > Open) or run:
#   bash install.command
# Options:
#   --copy     copy the extension instead of linking it (use if you will move
#              this folder somewhere else afterwards and re-run the installer)
# ==============================================================================

set -u

BUNDLE_ID="com.se.captiongenerator"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd -P)"
EXT_SRC="$SCRIPT_DIR/extension"
CEP_DIR="$HOME/Library/Application Support/Adobe/CEP/extensions"
TARGET="$CEP_DIR/$BUNDLE_ID"
MODE="link"
[ "${1:-}" = "--copy" ] && MODE="copy"

ok()   { printf "      \033[32m%s\033[0m\n" "$1"; }
warn() { printf "      \033[33m%s\033[0m\n" "$1"; }
err()  { printf "      \033[31m%s\033[0m\n" "$1"; }

echo "========================================================"
echo "  SE Caption Generator - macOS Installer"
echo "========================================================"
echo

if [ "$(uname -s)" != "Darwin" ]; then
    err "This installer is for macOS. On Windows run install.bat."
    exit 1
fi

if [ ! -f "$EXT_SRC/CSXS/manifest.xml" ]; then
    err "Could not find the extension folder at: $EXT_SRC"
    exit 1
fi

# 1. Allow unsigned CEP extensions (PlayerDebugMode) for AE CC 2019 - 2026+
echo "[1/4] Enabling Adobe CEP PlayerDebugMode..."
for v in 9 10 11 12 13 14 15 16; do
    defaults write "com.adobe.CSXS.$v" PlayerDebugMode 1 2>/dev/null
done
# cfprefsd caches preferences; restart it so After Effects sees the change
killall cfprefsd 2>/dev/null || true
ok "PlayerDebugMode enabled for CSXS 9 - 16."

# 2. Remove the download quarantine flag and make engine binaries executable
echo "[2/4] Preparing bundled engine..."
xattr -dr com.apple.quarantine "$SCRIPT_DIR" 2>/dev/null || true
ARCH="$(uname -m)"   # arm64 or x86_64
for d in "$SCRIPT_DIR/engine/mac" "$SCRIPT_DIR/engine/mac-arm64" "$SCRIPT_DIR/engine/mac-x64"; do
    [ -d "$d" ] && chmod +x "$d"/* 2>/dev/null
done
ok "Quarantine removed, permissions set ($ARCH)."

# 3. Register the extension with CEP
echo "[3/4] Installing extension into CEP folder..."
mkdir -p "$CEP_DIR"

# Tell the panel where the model and engine live
cat > "$EXT_SRC/install-config.json" <<JSON
{"rootDir":"$SCRIPT_DIR","engineDir":"$SCRIPT_DIR/engine/mac","modelPath":"$SCRIPT_DIR/ggml-small.bin","installedAt":"$(date -u +%Y-%m-%dT%H:%M:%SZ)"}
JSON

if [ -L "$TARGET" ] || [ -e "$TARGET" ]; then
    warn "Removing previous installation at $TARGET"
    rm -rf "$TARGET"
fi

if [ "$MODE" = "link" ] && ln -s "$EXT_SRC" "$TARGET" 2>/dev/null; then
    ok "Linked: $TARGET -> $EXT_SRC"
else
    cp -R "$EXT_SRC" "$TARGET"
    ok "Copied extension to: $TARGET"
fi

# 4. Verify model and engine
echo "[4/4] Verifying model and engine..."
STATUS=0

if [ -f "$SCRIPT_DIR/ggml-small.bin" ]; then
    SIZE_MB=$(( $(stat -f%z "$SCRIPT_DIR/ggml-small.bin") / 1048576 ))
    ok "Model: ggml-small.bin ($SIZE_MB MB)"
else
    err "ggml-small.bin not found in $SCRIPT_DIR"
    STATUS=1
fi

find_bin() {
    # $1 = binary name. Same search order as the panel uses.
    local arch_dir="mac-arm64"
    [ "$ARCH" = "x86_64" ] && arch_dir="mac-x64"
    for d in "$SCRIPT_DIR/engine/$arch_dir" "$SCRIPT_DIR/engine/mac" "$SCRIPT_DIR/engine" \
             /opt/homebrew/bin /usr/local/bin /opt/local/bin; do
        if [ -f "$d/$1" ] && [ -x "$d/$1" ]; then echo "$d/$1"; return 0; fi
    done
    return 1
}

WHISPER="$(find_bin whisper-cli || find_bin whisper-cpp || true)"
FFMPEG="$(find_bin ffmpeg || true)"

if [ -n "$WHISPER" ]; then
    if "$WHISPER" --help >/dev/null 2>&1; then
        ok "Whisper: $WHISPER"
    else
        err "Whisper found but will not run: $WHISPER"
        err "Check System Settings > Privacy & Security, or rebuild with build-mac-engine.sh"
        STATUS=1
    fi
else
    err "whisper-cli not found. Run build-mac-engine.sh, or: brew install whisper-cpp"
    STATUS=1
fi

if [ -n "$FFMPEG" ]; then
    if "$FFMPEG" -version >/dev/null 2>&1; then
        ok "FFmpeg: $FFMPEG"
    else
        err "FFmpeg found but will not run: $FFMPEG"
        STATUS=1
    fi
else
    err "ffmpeg not found. Run build-mac-engine.sh, or: brew install ffmpeg"
    STATUS=1
fi

echo
echo "========================================================"
if [ $STATUS -eq 0 ]; then
    printf "  \033[32mInstallation completed successfully!\033[0m\n"
else
    printf "  \033[33mInstalled, but fix the items marked in red above.\033[0m\n"
fi
echo "========================================================"
echo
echo "Next steps:"
echo "1. Quit and reopen Adobe After Effects."
echo "2. Window > Extensions > SE Caption Generator"
echo "3. Enter your license key in the License tab."
echo
exit $STATUS
