#!/bin/bash
# ==============================================================================
# SE Caption Generator - build the macOS engine (run this ON A MAC)
#
# Produces, in engine/mac/:
#   whisper-cli   whisper.cpp CLI, static, Metal GPU enabled (Apple Silicon + Intel)
#   ffmpeg        static FFmpeg release build (ffmpeg.martin-riedl.de)
#
# Requirements: Xcode Command Line Tools (xcode-select --install) and CMake
#               (brew install cmake). Internet access for git/curl.
#
# Usage:
#   bash build-mac-engine.sh                 # universal (arm64 + x86_64)
#   ARCHS="arm64" bash build-mac-engine.sh   # Apple Silicon only (smaller)
#   WHISPER_TAG=v1.9.4 bash build-mac-engine.sh
#   CODESIGN_ID="Developer ID Application: Your Name (TEAMID)" bash build-mac-engine.sh
# ==============================================================================

set -euo pipefail

WHISPER_TAG="${WHISPER_TAG:-v1.9.4}"          # same version as the Windows engine
ARCHS="${ARCHS:-arm64 x86_64}"
CODESIGN_ID="${CODESIGN_ID:--}"               # "-" = ad-hoc signature
ROOT="$(cd "$(dirname "$0")" && pwd -P)"
OUT="$ROOT/engine/mac"
WORK="${TMPDIR:-/tmp}/se-caption-engine-build"

say()  { printf "\n\033[36m==> %s\033[0m\n" "$1"; }
die()  { printf "\033[31mERROR: %s\033[0m\n" "$1" >&2; exit 1; }

[ "$(uname -s)" = "Darwin" ] || die "Run this script on macOS."
xcode-select -p >/dev/null 2>&1 || die "Xcode Command Line Tools missing. Run: xcode-select --install"
for t in cmake git curl unzip lipo codesign; do
    command -v "$t" >/dev/null 2>&1 || die "'$t' not found. (CMake: brew install cmake)"
done

mkdir -p "$WORK" "$OUT"
JOBS="$(sysctl -n hw.ncpu)"

# ------------------------------------------------------------------------------
# 1. whisper.cpp
# ------------------------------------------------------------------------------
say "Fetching whisper.cpp $WHISPER_TAG"
SRC="$WORK/whisper.cpp-$WHISPER_TAG"
if [ ! -d "$SRC" ]; then
    git clone --depth 1 --branch "$WHISPER_TAG" https://github.com/ggml-org/whisper.cpp.git "$SRC"
fi

WHISPER_SLICES=()
for arch in $ARCHS; do
    say "Building whisper-cli for $arch"
    B="$WORK/build-whisper-$arch"
    # Intel slice: AVX2/FMA (every Intel Mac since 2013) instead of plain SSE
    X86_FLAGS=()
    [ "$arch" = "x86_64" ] && X86_FLAGS=(-DGGML_AVX=ON -DGGML_AVX2=ON -DGGML_FMA=ON -DGGML_F16C=ON)
    cmake -S "$SRC" -B "$B" \
        "${X86_FLAGS[@]+"${X86_FLAGS[@]}"}" \
        -DCMAKE_BUILD_TYPE=Release \
        -DCMAKE_OSX_ARCHITECTURES="$arch" \
        -DCMAKE_OSX_DEPLOYMENT_TARGET=11.0 \
        -DBUILD_SHARED_LIBS=OFF \
        -DGGML_NATIVE=OFF \
        -DGGML_METAL=ON \
        -DGGML_METAL_EMBED_LIBRARY=ON \
        -DGGML_OPENMP=OFF \
        -DWHISPER_BUILD_TESTS=OFF \
        -DWHISPER_BUILD_SERVER=OFF \
        -DWHISPER_SDL2=OFF >/dev/null
    cmake --build "$B" --config Release --target whisper-cli -j "$JOBS"
    BIN="$(find "$B" -type f -name whisper-cli -perm -u+x | head -1)"
    [ -n "$BIN" ] || die "whisper-cli was not produced for $arch"
    WHISPER_SLICES+=("$BIN")
done

lipo -create "${WHISPER_SLICES[@]}" -output "$OUT/whisper-cli"

# ------------------------------------------------------------------------------
# 2. FFmpeg (static release builds)
# ------------------------------------------------------------------------------
FFMPEG_SLICES=()
for arch in $ARCHS; do
    dl_arch="$arch"; [ "$arch" = "x86_64" ] && dl_arch="amd64"
    say "Downloading static FFmpeg for $arch"
    D="$WORK/ffmpeg-$arch"
    rm -rf "$D"; mkdir -p "$D"
    curl -fL --retry 3 -o "$D/ffmpeg.zip" \
        "https://ffmpeg.martin-riedl.de/redirect/latest/macos/$dl_arch/release/ffmpeg.zip"
    unzip -q -o "$D/ffmpeg.zip" -d "$D"
    [ -f "$D/ffmpeg" ] || die "ffmpeg binary missing in download for $arch"
    FFMPEG_SLICES+=("$D/ffmpeg")
done

lipo -create "${FFMPEG_SLICES[@]}" -output "$OUT/ffmpeg"

# ------------------------------------------------------------------------------
# 3. Sign, clean, verify
# ------------------------------------------------------------------------------
say "Signing binaries (identity: $CODESIGN_ID)"
chmod 755 "$OUT/whisper-cli" "$OUT/ffmpeg"
xattr -c "$OUT/whisper-cli" "$OUT/ffmpeg" 2>/dev/null || true
if [ "$CODESIGN_ID" = "-" ]; then
    codesign --force --sign - "$OUT/whisper-cli" "$OUT/ffmpeg"
else
    codesign --force --timestamp --options runtime --sign "$CODESIGN_ID" "$OUT/whisper-cli" "$OUT/ffmpeg"
fi

say "Verifying"
lipo -info "$OUT/whisper-cli"
lipo -info "$OUT/ffmpeg"

# Only system libraries/frameworks are allowed, otherwise it breaks on other Macs
# (only indented lines are libraries; fat binaries also print "(architecture x):" headers)
if otool -L "$OUT/whisper-cli" | grep -E '^[[:space:]]' | grep -vE '^[[:space:]]*(/usr/lib/|/System/Library/)' | grep -q .; then
    otool -L "$OUT/whisper-cli"
    die "whisper-cli links to non-system libraries (see above)."
fi

"$OUT/whisper-cli" --help >/dev/null 2>&1 || die "whisper-cli does not run"
"$OUT/ffmpeg" -hide_banner -version | head -1

if [ -f "$ROOT/ggml-small.bin" ] && [ -f "$SRC/samples/jfk.wav" ]; then
    say "Test transcription (jfk.wav sample)"
    "$OUT/whisper-cli" -m "$ROOT/ggml-small.bin" -f "$SRC/samples/jfk.wav" -l en -nt 2>&1 \
        | grep -E "Metal|GPU|^ *And so" | head -5 || true
fi

say "Done. Engine written to: $OUT"
du -sh "$OUT"/*
echo
echo "Next: run install.command, then restart After Effects."
if [ "$CODESIGN_ID" != "-" ]; then
    echo "For distribution, notarize the release zip with: xcrun notarytool submit <zip> --keychain-profile <profile> --wait"
fi
