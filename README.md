<p align="center">
  <img src="brand/gumroad-cover-1280x720.png" alt="SE Caption Generator: AI captions for After Effects" width="760">
</p>

<h1 align="center">SE Caption Generator</h1>

<p align="center">
  <b>AI captions for Adobe After Effects.</b><br>
  Turn speech into editable, animated text layers on your own computer, with no uploads and no per-minute fees.
</p>

<p align="center">
  <a href="https://github.com/shahemtiaj/se-caption-generator/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/shahemtiaj/se-caption-generator?style=flat-square&color=5B8CFF&labelColor=0E1014&label=release"></a>
  <img alt="macOS and Windows" src="https://img.shields.io/badge/macOS%20%7C%20Windows-supported-5B8CFF?style=flat-square&labelColor=0E1014">
  <img alt="After Effects CC 2019+" src="https://img.shields.io/badge/After%20Effects-CC%202019%2B-5B8CFF?style=flat-square&labelColor=0E1014">
  <img alt="Runs locally" src="https://img.shields.io/badge/transcription-100%25%20local-5B8CFF?style=flat-square&labelColor=0E1014">
  <a href="https://github.com/shahemtiaj/se-caption-generator/actions/workflows/build-installers.yml"><img alt="Build" src="https://img.shields.io/github/actions/workflow/status/shahemtiaj/se-caption-generator/build-installers.yml?style=flat-square&labelColor=0E1014&label=installers"></a>
</p>

<p align="center">
  <a href="https://github.com/shahemtiaj/se-caption-generator/releases/latest/download/SE-Caption-Generator-mac.pkg"><b>⬇ Download for Mac</b></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/shahemtiaj/se-caption-generator/releases/latest/download/SE-Caption-Generator-windows-setup.exe"><b>⬇ Download for Windows</b></a>
  &nbsp;·&nbsp;
  <a href="https://shahemtiaj.gumroad.com/l/secaptiongenerator"><b>Get a licence key</b></a>
</p>

<br>

<p align="center">
  <img src="docs/images/showcase.png" alt="The SE Caption Generator panel: Generate, Review and Animate" width="100%">
</p>

---

## Contents

- [Why SE Caption Generator](#why-se-caption-generator)
- [How it works](#how-it-works)
- [Features](#features)
- [Install](#install)
- [Free and Pro](#free-and-pro)
- [System requirements](#system-requirements)
- [FAQ](#faq)
- [Building from source](#building-from-source)
- [Licence and credits](#licence-and-credits)

## Why SE Caption Generator

| | |
|---|---|
| **Private by design** | Your audio never leaves your computer. The Whisper speech model runs locally, so there's no cloud service, no API key and no upload. |
| **Real After Effects layers** | Every caption is a normal text layer you can restyle, keyframe, move or precompose, not a plug-in effect or a baked render. |
| **Made for editors** | Word-level timing, smart line breaks, a review step, 15 one-click animations and auto emoji. Built by a working video editor for Reels, Shorts and YouTube. |
| **No per-minute pricing** | A long podcast costs the same as a 15-second Reel. |

## How it works

<p align="center">
  <img src="docs/images/how-it-works.png" alt="Audio → Whisper (local) → word timing → smart captions → After Effects text layers" width="100%">
</p>

The panel reads the audio from your comp. After Effects renders precomps, and moved, trimmed or sped-up layers are handled. The audio is transcribed with [whisper.cpp](https://github.com/ggml-org/whisper.cpp), and DTW alignment times every word. The segmentation engine then splits the text into readable captions, and an ExtendScript host script builds the text layers in your comp.

## Features

<table>
<tr>
<td width="42%" valign="top"><img src="docs/images/panel-generate.png" alt="Generate tab" width="100%"></td>
<td valign="top">

### Generate

Pick the comp (or just the work area) and the audio layer, choose a caption preset, and click **Generate Captions**.

- **Caption presets:** Reels / Shorts, Reels 1-Line, Word by Word, YouTube, TV / Netflix, Standard, or your own length and line rules.
- **Live layout preview:** see how a caption breaks into lines before you generate.
- **Speech recognition:** auto-detect the language, or pick from English, Bangla, Hindi, Arabic, Spanish, French, German, Japanese, Korean and more. Whisper supports 99 languages.
- **Names and special words:** teach it brand names, people and jargon so they're spelled right.
- **Translate to English** from any language, **skip silence (VAD)**, and Fast / Balanced / Best quality.
- **Rebuild:** apply new layout rules to the last transcript without transcribing again.

</td>
</tr>
<tr>
<td width="42%" valign="top"><img src="docs/images/panel-review.png" alt="Review captions" width="100%"></td>
<td valign="top">

### Review before building

Turn on **Review captions** to check everything before a single layer is created.

- Edit the text directly. Timing follows your edits word by word.
- **Split** at the text cursor, **Merge** with the next caption, or **Delete**.
- Click a timecode to jump the After Effects time indicator to that caption.
- Change or remove each caption's **emoji** with the button next to it.
- Undo any change.

Timecodes use the After Effects format (`0:00:01:14`).

</td>
</tr>
<tr>
<td width="42%" valign="top"><img src="docs/images/panel-animate.png" alt="Animate tab" width="100%"></td>
<td valign="top">

### Animate

Animate any text layer: your captions or your own titles. Hover a look to preview it live, then apply it to the selected layers or to all SE captions at once.

- **15 Quick Looks:** Smooth Fade, Pop Words, Slide Up Lines, Typewriter, Blur In, Bounce Drop, Elastic Pop, Decode, Center Zoom, Karaoke, Spoken Reveal, Active Word Pop, Wavy Title, Glitch and Spin In.
- **Build your own:** In, Out and Loop animations by character, word or line, with order, easing, overlap and distance.
- **Synced to speech:** highlight, pop or reveal each word exactly when it's said.
- **Emphasis:** colour the words that matter.
- Animations follow the layer when you trim or move it. **Remove** takes SE animations off cleanly.

</td>
</tr>
</table>

### Every look is built from real After Effects text animators

<p align="center">
  <img src="docs/images/animations.gif" alt="Animation presets: Pop Words, Active Word Pop, Karaoke, Typewriter, Bounce Drop, Blur In" width="100%">
</p>

<p align="center"><sub>These are the panel's own live previews. In After Effects the same looks are built from native text animators and expression selectors.</sub></p>

<table>
<tr>
<td width="42%" valign="top"><img src="docs/images/panel-emoji.png" alt="Auto Emoji tab" width="100%"></td>
<td valign="top">

### Auto Emoji

Emojis are picked from what's said and pop in on the spoken word.

- **On macOS: real Apple emoji**, drawn from your Mac's own system font.
- **On Windows: Microsoft Fluent 3D emoji.** The common ones are bundled and rare ones are downloaded once and cached.
- 140+ keyword groups in **English, Bangla and Hindi**, plus phrases, plurals and money amounts. Add your own `word = emoji` keywords, which always win.
- Amount: Few, Balanced or Lots. Size S to XL relative to the caption, placed Above, Beside or Below. An emoji never leaves the frame.
- Animations: Pop, Bounce, Slide up, Fade or None, with an optional gentle float.
- Emoji layers are parented to their caption, so they move with it.

<sub>The screenshots here show the Windows (Fluent 3D) emoji.</sub>

</td>
</tr>
<tr>
<td width="42%" valign="top"><img src="docs/images/panel-style.png" alt="Caption Style tab" width="100%"></td>
<td valign="top">

### Style, timing and rules

- **Quick Styles:** AE Default, YouTube, TikTok, Instagram, Bold, Minimal and Highlight. Or use your own After Effects Character panel settings.
- Font, fill, stroke, shadow, background box, alignment and safe margins.
- **Scales with the comp**, so captions keep the same relative size in 4K, 1080p or 720p.
- **Frame-accurate timing:** minimum and maximum caption duration, close small gaps, minimum gap between captions (Netflix-style) and a sync offset.
- **Text clean-up:** punctuation rules, letter case, and a censor list (`[bleep]`, `d***`, `#$%&`).
- **Subtitles:** export SRT, WebVTT, plain text or JSON from the caption layers (including your edits in AE), or import an SRT.

</td>
</tr>
</table>

## Install

| Platform | Download | Size |
|---|---|---|
| **macOS** 12 or later, Apple Silicon and Intel | [SE-Caption-Generator-mac.pkg](https://github.com/shahemtiaj/se-caption-generator/releases/latest/download/SE-Caption-Generator-mac.pkg) | ~500 MB |
| **Windows** 10 / 11, 64-bit | [SE-Caption-Generator-windows-setup.exe](https://github.com/shahemtiaj/se-caption-generator/releases/latest/download/SE-Caption-Generator-windows-setup.exe) | ~530 MB |

The installers include everything: the panel, the speech engine and the Whisper Small model. Nothing else to download.

1. **Quit After Effects** and run the installer.
2. Open After Effects and choose **Window › Extensions › SE Caption Generator**.
3. Open the **License** tab and paste the licence key from your Gumroad email.

<details>
<summary><b>macOS says it can't check the developer</b></summary>

The package isn't notarised by Apple yet. Open **System Settings › Privacy & Security**, scroll down and click **Open Anyway** next to the SE Caption Generator message, then run the installer again. You can also right-click the `.pkg` and choose **Open**.
</details>

<details>
<summary><b>Windows SmartScreen appears</b></summary>

Click **More info › Run anyway**. The installer works per user and doesn't need administrator rights.
</details>

<details>
<summary><b>The panel isn't in Window › Extensions</b></summary>

Restart After Effects completely. The installer enables unsigned panels (`PlayerDebugMode`) for After Effects CC 2019 and newer. If you installed while After Effects was open, it needs a restart to pick that up.
</details>

<details>
<summary><b>Uninstall</b></summary>

- **macOS:** open `/Library/Application Support/SE Caption Generator` and double-click **Uninstall SE Caption Generator**.
- **Windows:** Settings › Apps › SE Caption Generator › Uninstall.
</details>

## Free and Pro

| | Free | Pro |
|---|:---:|:---:|
| Caption generations | 3 per day | **Unlimited** |
| Clip length | up to 5 minutes | **Any length** |
| Animations, emoji, styles, review, export | ✓ | ✓ |
| Runs locally, no upload | ✓ | ✓ |

Get a free or Pro key at **[shahemtiaj.gumroad.com](https://shahemtiaj.gumroad.com/l/secaptiongenerator)**. Keys are checked with Gumroad when you activate, then about once a day. Generation keeps working offline for up to 7 days between checks.

## System requirements

| | macOS | Windows |
|---|---|---|
| After Effects | CC 2019 or newer | CC 2019 or newer |
| OS | macOS 12 Monterey or later | Windows 10 / 11, 64-bit |
| Processor | Apple Silicon (M1+) or Intel | x64, AVX recommended |
| Acceleration | Metal GPU | Picks the fastest CPU mode automatically |
| Disk | ~1 GB | ~1 GB |
| Internet | Only for licence checks and rare emoji downloads | Same |

## FAQ

<details>
<summary><b>Does my audio get uploaded anywhere?</b></summary>

No. Transcription runs entirely on your computer with whisper.cpp. The only network calls are the Gumroad licence check and, on Windows, a one-time download of an emoji image that isn't bundled.
</details>

<details>
<summary><b>How fast is it?</b></summary>

On an Apple Silicon Mac, a 2-minute clip takes about 10 seconds to transcribe with precise word timing. Windows speed depends on the CPU. Choose **Fast** quality for quicker drafts.
</details>

<details>
<summary><b>Which languages work?</b></summary>

Whisper supports 99 languages, and auto-detect picks the spoken language for you. Bangla, Hindi, Arabic and CJK text are shown correctly. Auto emoji keywords cover English, Bangla and Hindi, and you can add your own for any language.
</details>

<details>
<summary><b>Can I use my own fonts and styles?</b></summary>

Yes. Use **AE Default** to inherit whatever is set in After Effects' Character panel, or pick a Quick Style and change the font, colours, stroke, shadow and box. Captions are normal text layers, so you can restyle them afterwards too.
</details>

<details>
<summary><b>Can I edit captions after they're created?</b></summary>

Yes. Edit the text layers directly in After Effects. Subtitle export reads the layers in the comp, so your edits are included. **Rebuild** re-applies new layout rules to the last transcript.
</details>

## Building from source

The installers are built, tested and released by GitHub Actions ([`build-installers.yml`](.github/workflows/build-installers.yml)) whenever a `v*` tag is pushed. You can also run it from **Actions › Build installers › Run workflow**.

| Step | macOS | Windows |
|---|---|---|
| Speech engine | whisper.cpp built universal (arm64 + x86_64) with Metal: [`build-mac-engine.sh`](build-mac-engine.sh) | whisper.cpp built from the same tag with runtime-selected CPU backends |
| FFmpeg | Static release build | LGPL build (BtbN) |
| Model | `ggml-small.bin` from Hugging Face | same |
| Package | `pkgbuild` + `productbuild`: [`installer/mac`](installer/mac) | Inno Setup, per-user: [`installer/windows`](installer/windows) |
| Tests | Installs the package, transcribes a sample clip, checks word timings | Silent install, transcription test, uninstall test |

**Developer install:** put `ggml-small.bin` in the repo root and the engine in `engine/mac` (run `bash build-mac-engine.sh`) or `engine/win`. Then run `install.command` (macOS) or `install.bat` (Windows), which links `extension/` into the CEP extensions folder.

```
extension/            CEP panel: HTML/CSS/JS UI, ExtendScript host (scripts/hostscript.jsx)
  js/bridge.js        finds the engine and model, runs FFmpeg and whisper-cli
  js/segmentation.js  caption break engine
  js/emoji.js         emoji keywords, picking and asset rendering
installer/mac/        package scripts, postinstall, welcome pages
installer/windows/    Inno Setup script and wizard artwork
brand/                logo, icons, store artwork
docs/images/          README images
```

## Licence and credits

SE Caption Generator is © 2026 Shah Emtiaj, all rights reserved (see [LICENSE](LICENSE)). The source is public so you can see how it works. Using it requires a licence key from [Gumroad](https://shahemtiaj.gumroad.com/l/secaptiongenerator).

It builds on great open-source work. Each keeps its own licence (see [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt)):
[whisper.cpp](https://github.com/ggml-org/whisper.cpp) (MIT) ·
[OpenAI Whisper](https://github.com/openai/whisper) model (MIT) ·
[FFmpeg](https://ffmpeg.org) (LGPL/GPL) ·
[Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji) (MIT).

<p align="center">
  <br>
  <img src="brand/se-caption-icon-128.png" width="56" alt=""><br>
  <sub>Made by <a href="https://shahemtiaj.com">Shah Emtiaj</a> · Questions? Message me through <a href="https://shahemtiaj.gumroad.com">Gumroad</a> or visit <a href="https://shahemtiaj.com">shahemtiaj.com</a></sub>
</p>
