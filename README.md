<p align="center">
  <img src="brand/gumroad-cover-1280x720.png" alt="SE Caption Generator" width="720">
</p>

<h1 align="center">SE Caption Generator</h1>

<p align="center">
  AI captions for Adobe After Effects: speech becomes editable, animated text layers, on your own computer.<br>
  <a href="https://github.com/shahemtiaj/se-caption-generator/releases/latest"><b>Download</b></a> ·
  <a href="https://shahemtiaj.gumroad.com/l/secaptiongenerator"><b>Get a licence key</b></a> ·
  <a href="CHANGELOG.txt">Changelog</a>
</p>

---

## Features

- **Local transcription.** Whisper runs on your Mac or PC, so nothing is uploaded and no API key is needed. It works in 90+ languages, including Bangla, Hindi and Arabic.
- **Precise word timing.** DTW alignment drives word-by-word animations.
- **Smart caption breaks.** Captions follow length, line and duration rules and never end on "the / to / and".
- **Review before building.** Edit, split or merge captions, then create the layers.
- **Animate tab.** Quick Looks or your own In / Out / Loop / Emphasis, with a live preview and one-click Remove.
- **Auto emoji.** Emojis are picked from the spoken words. On Mac they're real Apple emoji; on Windows, Microsoft Fluent 3D.
- **Subtitles.** Export SRT / VTT from the caption layers, or import an SRT.

## Install

| Platform | Installer |
|---|---|
| macOS 11+ (Apple Silicon & Intel) | [SE-Caption-Generator-mac.pkg](https://github.com/shahemtiaj/se-caption-generator/releases/latest/download/SE-Caption-Generator-mac.pkg) |
| Windows 10/11 (64-bit) | [SE-Caption-Generator-windows-setup.exe](https://github.com/shahemtiaj/se-caption-generator/releases/latest/download/SE-Caption-Generator-windows-setup.exe) |

1. Quit After Effects and run the installer.
   - **Mac:** if macOS says it can't check the developer, go to System Settings › Privacy & Security › **Open Anyway**.
   - **Windows:** if SmartScreen appears, click **More info › Run anyway**.
2. In After Effects, open **Window › Extensions › SE Caption Generator**.
3. Paste your licence key in the **License** tab. Keys come from [Gumroad](https://shahemtiaj.gumroad.com/l/secaptiongenerator), free or Pro.

Works with After Effects CC 2019 and newer. The installers include the speech engine and the Whisper Small model (about 500 MB).

**Free plan:** 3 generations a day, on clips up to 5 minutes. **Pro** removes the limits.

## Building the installers

Pushing a `v*` tag runs [`.github/workflows/build-installers.yml`](.github/workflows/build-installers.yml), which:

1. Builds a universal `whisper-cli` with Metal on macOS (`build-mac-engine.sh`) and adds a static FFmpeg.
2. Downloads the whisper.cpp Windows binaries and an LGPL FFmpeg build.
3. Downloads `ggml-small.bin` from Hugging Face.
4. Packages `installer/mac/build-pkg.sh` (pkgbuild + productbuild) and `installer/windows/se-caption-generator.iss` (Inno Setup, per-user, no admin rights).
5. Installs both on clean runners and transcribes a test clip with each, then tests the Windows uninstaller.
6. Publishes a GitHub release.

To run it by hand, use **Actions › Build installers › Run workflow**.

### Manual / developer install

Put `ggml-small.bin` in the repo root and the engine in `engine/mac` (`bash build-mac-engine.sh`) or `engine/win`. Then run `install.command` (macOS) or `install.bat` (Windows). This links the `extension/` folder into the CEP extensions folder.

## Project layout

```
extension/          CEP panel (HTML/JS UI, ExtendScript host in scripts/hostscript.jsx)
installer/mac/      macOS package: postinstall, distribution, welcome pages
installer/windows/  Inno Setup script and wizard artwork
brand/              Logo, icons, store artwork
build-mac-engine.sh Builds engine/mac (whisper.cpp + FFmpeg)
```

## Licence

SE Caption Generator is © Shah Emtiaj, all rights reserved (see [LICENSE](LICENSE)). You need a licence key from Gumroad to use it. Third-party parts (whisper.cpp, the Whisper model, FFmpeg, Fluent Emoji) keep their own licences. See [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).
