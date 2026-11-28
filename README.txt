================================================================================
SE CAPTION GENERATOR - PRODUCTION ADOBE AFTER EFFECTS EXTENSION
Version: 1.2.0  (see CHANGELOG.txt for what's new)
================================================================================

SE Caption Generator is a professional, commercial-ready Adobe After Effects
extension that transforms spoken audio into fully editable, frame-accurate
After Effects text layers using a completely local, bundled multilingual AI
engine (Whisper Small).

No external APIs, cloud keys, or internet connections are required for speech
recognition. All speech-to-text processing occurs 100% locally on your machine.


================================================================================
QUICK START (v1.2)
================================================================================

1. Open the comp you want captions in. On the Generate tab pick the audio layer
   (moved / trimmed / sped-up layers are handled; precomps are rendered by AE).
2. Pick a Caption Preset (Reels, YouTube, TV...) or set Caption Length and
   Line Layout - the preview box shows how a caption will break into lines.
3. Optional: open Speech Recognition to set the language, add names/brands to
   "Names & Special Words", or translate to English.
4. Click GENERATE CAPTIONS. Turn on "Review captions" to edit, split or merge
   captions before layers are created. "Rebuild" re-applies new layout rules
   to the last transcript without transcribing again.
5. Animate tab: select text layers (or use All SE Captions), choose a Quick Look
   or build your own In / Out / Loop / Sync / Emphasis, watch the live preview,
   then Apply. "Remove" takes SE animations off again. Animations follow the
   layer when you trim or move it.

6. Emoji tab: turn on "Add emojis automatically when generating", or click
   ADD EMOJIS TO CAPTIONS for captions you already have. Emojis are picked from
   the spoken words (English, Bangla, Hindi + your own keywords), pop in on the
   word and leave with the caption. With Review on, click the emoji next to a
   caption to change or remove it.
   - macOS: real Apple emoji, drawn on your Mac by macOS.
   - Windows: Microsoft Fluent 3D emoji (MIT licence). Rare emojis are
     downloaded once and cached; the common ones are bundled.

Optional extras:
- Skip silence (VAD): put ggml-silero-v5.1.2.bin next to ggml-small.bin.
- Import SRT / VTT: Generate tab > Subtitle Files > Import SRT.

================================================================================
1. ARCHITECTURE & FOLDER STRUCTURE
================================================================================

SE Caption Generator/
│
├── ggml-small.bin                 (Full-quality multilingual Whisper Small model)
│
├── engine/                        (Bundled native runtime for Windows x64)
│   ├── mac/                       (macOS runtime: whisper-cli + ffmpeg, universal arm64/x86_64)
│   ├── whisper-cli.exe            (whisper.cpp command-line binary)
│   ├── ffmpeg.exe                 (FFmpeg 6.1 audio extraction tool)
│   ├── whisper.dll                (Native inference library)
│   ├── ggml.dll, ggml-base.dll    (Tensor and compute engine libraries)
│   └── ggml-cpu-*.dll             (CPU hardware acceleration backends: AVX2/FMA)
│
├── extension/                     (Adobe CEP Extension Package)
│   ├── CSXS/
│   │   └── manifest.xml           (Extension configuration for AE CC 2019 - 2026+)
│   ├── index.html                 (Modern Apple-inspired Dark UI)
│   ├── css/
│   │   └── style.css              (Responsive styling, dark theme, animations)
│   ├── js/
│   │   ├── CSInterface.js         (Official Adobe CEP communication library)
│   │   ├── bridge.js              (Process bridge to FFmpeg & whisper-cli)
│   │   ├── normalizer.js          (Transcript JSON normalizer with word timestamps)
│   │   ├── segmentation.js        (Smart linguistic segmentation engine)
│   │   ├── timing.js              (Frame-accurate AE timing quantization)
│   │   ├── presets.js             (Caption style presets & persistent storage)
│   │   ├── export.js              (SRT, VTT, TXT, and JSON transcript exporter)
│   │   ├── diagnostics.js         (Engine health check & logging)
│   │   ├── license.js             (Gumroad verification & plan limits engine)
│   │   └── main.js                (Application coordinator)
│   ├── scripts/
│   │   └── hostscript.jsx         (ExtendScript layer generator for After Effects)
│   └── assets/                    (Brand mark icons & visual assets)
│
├── scripts/
│   └── hostscript.jsx             (ExtendScript host script)
│
├── temp/                          (Automated per-job temporary workspace)
├── output/                        (Exported transcript and package output)
├── install.bat                    (One-click Windows installer batch script)
├── install.ps1                    (PowerShell installer script)
├── install.command                (One-click macOS installer)
├── build-mac-engine.sh            (Builds engine/mac on a Mac: whisper-cli with Metal + ffmpeg)
├── package.ps1                    (Windows release packager)
├── package-mac.sh                 (macOS release packager)
└── README.txt                     (This comprehensive manual)


================================================================================
2. SYSTEM REQUIREMENTS
================================================================================

- Operating System: Windows 10 or Windows 11 (64-bit),
  or macOS 11 Big Sur or newer (Apple Silicon M1-M4 or Intel)
- Host Application: Adobe After Effects CC 2019 to 2026+ (v16.0 - v24.x+)
- Hardware (Windows): Modern x64 CPU with AVX2 support (Intel Haswell / AMD Zen or newer)
- Hardware (macOS): any Apple Silicon Mac (GPU accelerated via Metal) or Intel Mac
- Memory: 4 GB RAM minimum (8 GB+ recommended)
- Disk Space: ~1.2 GB (includes model, binaries, and temporary render workspace)

NOTE: Users do NOT need to install Python, Node.js, Git, FFmpeg, Whisper,
CUDA, or Visual Studio. All required executables and libraries are self-contained.


================================================================================
3. INSTALLATION INSTRUCTIONS
================================================================================

Method A: One-Click Installation (Recommended)
-----------------------------------------------
1. Unzip the "SE Caption Generator" package to your desired folder
   (e.g., D:\SE Caption Generator or C:\SE Caption Generator).
2. Right-click "install.bat" and choose "Run as administrator" (or double-click).
3. The script will automatically:
   - Enable Adobe CEP PlayerDebugMode in the Windows Registry.
   - Register the extension in %APPDATA%\Adobe\CEP\extensions\.
   - Verify the bundled model and engine executables.
4. Launch (or restart) Adobe After Effects.
5. In After Effects top menu, go to:
   Window -> Extensions -> SE Caption Generator


Method B: Manual Installation
------------------------------
1. Copy or link the "extension" folder to:
   C:\Users\<YourUsername>\AppData\Roaming\Adobe\CEP\extensions\com.se.captiongenerator
2. Enable Adobe CEP PlayerDebugMode in Windows Registry:
   Open Registry Editor (regedit.exe) and navigate to:
   HKEY_CURRENT_USER\Software\Adobe\
   Under each CSXS version key (e.g., CSXS.9, CSXS.10, CSXS.11, ..., CSXS.16),
   set String Value:
   PlayerDebugMode = 1
3. Restart Adobe After Effects and open Window -> Extensions -> SE Caption Generator.


Method C: macOS Installation
-----------------------------
1. Unzip the macOS package (e.g. into ~/Applications/SE Caption Generator).
   Keep the folder where it is after installing - the panel loads the model and
   engine from it. If you move it, run install.command again.
2. Right-click "install.command" and choose "Open" (first time only - macOS asks
   because the file came from the internet). Later you can double-click it.
3. The script will automatically:
   - Enable Adobe CEP PlayerDebugMode (defaults write com.adobe.CSXS.9 - 16).
   - Remove the download quarantine flag from the bundle and make the engine
     binaries executable.
   - Link the extension into
     ~/Library/Application Support/Adobe/CEP/extensions/com.se.captiongenerator
     (use "bash install.command --copy" to copy instead of link).
   - Verify the model, whisper-cli and ffmpeg.
4. Quit and reopen Adobe After Effects.
5. Window -> Extensions -> SE Caption Generator

Engine search order on macOS (first match wins):
   engine/mac-arm64 or engine/mac-x64  ->  engine/mac  ->  engine
   ->  /opt/homebrew/bin  ->  /usr/local/bin  ->  /opt/local/bin
So for your own testing, "brew install whisper-cpp ffmpeg" is enough even
without a bundled engine. Customers should get the bundled engine/mac.

Building the macOS engine (developer, on a Mac):
   xcode-select --install          (once)
   brew install cmake              (once)
   bash build-mac-engine.sh        (universal arm64 + x86_64)
   ARCHS="arm64" bash build-mac-engine.sh   (Apple Silicon only, smaller)
   bash package-mac.sh             (creates output/SE_Caption_Generator_v1.1.0_macOS.zip)
For paid distribution, sign with a Developer ID
(CODESIGN_ID="Developer ID Application: ..." bash build-mac-engine.sh) and
notarize the zip with xcrun notarytool, so Gatekeeper never blocks the engine.


================================================================================
4. GUMROAD LICENSING CONFIGURATION & LIMITS
================================================================================

Gumroad Product Configuration:
------------------------------
- Product Name: SE Caption Generator Pro
- Configured Product ID: g4D7tyQ-Jywr3nfpmYgJdw==
- Configuration File: extension/js/license.config.js

To change your Gumroad Product ID in the future:
Open `extension/js/license.config.js` and change `PRO_PRODUCT_ID`:
    PRO_PRODUCT_ID: "YOUR_GUMROAD_PRODUCT_ID_HERE"

Architecture Overview:
----------------------
- License verification connects directly to Gumroad's official API:
  POST https://api.gumroad.com/v2/licenses/verify
- Parameters sent:
  * product_id: g4D7tyQ-Jywr3nfpmYgJdw==
  * license_key: [Entered by customer]
  * increment_uses_count: "true"
- No merchant secret API keys or private tokens are stored in the extension.
- Verified licenses are saved locally with a cryptographic signature to prevent
  manual tampering with localStorage.
- Offline Grace Period: 7 Days (configurable in license.config.js).
  Customers can edit offline without needing an active internet connection for
  every generation. Once the grace period expires, online re-verification is required.

Plan Entitlements:
------------------
- PRO Plan (Valid Gumroad License):
  * UNLIMITED caption generations
  * ZERO artificial daily limits
  * ZERO artificial video duration limit
  * ZERO artificial caption character/word/frame limits
- NONE Plan (Unlicensed / Expired):
  * Blocks generation and prompts the user to activate their Pro license key.
  * Centralized Free Limits architecture in license.config.js ready for any future free tiers.

Deactivation:
-------------
- Users can click "Deactivate License" at any time from the License panel.
- Prompts for confirmation and cleanly clears the local entitlement cache.


================================================================================
5. CORE FEATURES & CAPTION QUALITY
================================================================================

Frame-Accurate After Effects Timing:
------------------------------------
- Continuous Whisper timestamps are quantized into exact comp frame boundaries:
  startFrame = Math.round(startSec * fps)
  endFrame = Math.round(endSec * fps)
- Timing respects composition frame boundaries and prevents overlaps.
- Caption layers never exceed the composition's out point.

Smart Caption Segmentation Engine:
----------------------------------
- Prioritizes natural speech rhythm:
  Words -> Punctuation -> Pauses -> Phrase Boundaries -> Char Limit -> Word Limit
- Never splits words in half or leaves orphaned punctuation.
- "Keep Caption Structure Consistent" (Toggle ON/OFF, default ON):
  Ensures multi-layer split sentences are broken into visually balanced,
  linguistically coherent chunks.
- Single vs. Two-Line balancing:
  Intelligently finds the midpoint break near natural conjunctions/prepositions.

Word Highlighting (Active Word Animation):
------------------------------------------
- When "Highlight Active Spoken Word" is enabled, native After Effects Text
  Animators (ADBE Text Animator) with Range Selectors (Based On: Words) are
  automatically added and keyframed to the text layer.
- Zero extra duplicate layers are created! High-performance, single-layer animation.

Full After Effects Integration:
-------------------------------
- Layer Naming Standard: Every generated caption text layer is named `SE: <actual caption text>`
  (e.g., `SE: You should do it!`). No index numbers are added, and punctuation is preserved.
- Text Position Control: Clean segmented control [ TOP ] [ CENTER ] [ BOTTOM ] calculates
  exact vertical placement taking into account composition dimensions, multi-line
  sourceRectAtTime() bounding box measurements, and safe margin offsets.
- Caption Layer Spacing: Visual/vertical spacing between caption layers (ON/OFF toggle,
  range 0–200 px, default OFF/10 px). Only affects spatial arrangement—caption start,
  end, and Whisper timestamps are 100% preserved.
- Multilingual Speech Recognition: Clean dropdown offering Auto Detect (auto), English (en),
  Bangla (bn), Spanish (es), French (fr), German (de), Arabic (ar), Hindi (hi),
  Portuguese (pt), Italian (it), Japanese (ja), Korean (ko), and Chinese (zh).
- Detected Language Display: Real-time and completion feedback showing
  "Detected language: <Language>" when Auto Detect is active, or "Language: <Language>"
  when manually selected.
- Undo Support: All operations wrapped in `app.beginUndoGroup("SE Caption Generator")`.
  Undo the entire caption generation with a single Ctrl+Z.
- Duplicate Protection: Automatically prompts [Replace | Add Below | Cancel]
  if existing captions are detected in the active composition.
- Editable Text: All layers are 100% editable native After Effects Text Layers.
- Auto Background Box: Optional dynamic shape layer background that automatically
  resizes to hug caption text using sourceRectAtTime expressions.
- Transcript Export: Export any transcript to SRT, VTT, TXT, or JSON.


================================================================================
6. HOW TO BUILD A RELEASE ZIP
================================================================================

To create the release ZIP package:
1. Open PowerShell.
2. Run:
   powershell -NoProfile -ExecutionPolicy Bypass -File "package.ps1"
3. The packaged ZIP will be saved to:
   output/SE_Caption_Generator_v1.1.0_Windows.zip


================================================================================
7. TROUBLESHOOTING & DIAGNOSTICS
================================================================================

Extension does not appear in After Effects menu:
- Ensure After Effects was restarted after running install.bat.
- Verify PlayerDebugMode is set to 1 in the registry:
  HKCU\Software\Adobe\CSXS.10 (or matching your AE version).
- Verify the directory junction exists in %APPDATA%\Adobe\CEP\extensions\.

Extension does not appear on macOS:
- Run install.command again and fully quit After Effects (Cmd+Q) before reopening.
- Check the link exists:
  ls -l ~/Library/Application\ Support/Adobe/CEP/extensions/
- Check PlayerDebugMode: defaults read com.adobe.CSXS.11 PlayerDebugMode  (should print 1)

"Whisper/FFmpeg was blocked by macOS (Gatekeeper)" on macOS:
- Run install.command again (it removes the quarantine flag), or
- System Settings -> Privacy & Security -> click "Allow Anyway", then retry.

Whisper or FFmpeg test fails:
- Open the "About" tab in the extension.
- Click "Test FFmpeg", "Test Whisper", and "Test AE Connection".
- Ensure "ggml-small.bin" is present in the main project folder.
- Click "View Local Logs" to inspect detailed execution traces.
================================================================================
