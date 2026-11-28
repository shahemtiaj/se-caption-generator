#!/bin/bash
# Prints GitHub release notes for version $1, using that section of CHANGELOG.txt
VER="$1"
ROOT="$(cd "$(dirname "$0")/.." && pwd -P)"
cat <<EOF
## Download

| | Installer |
|---|---|
| **macOS** 11+ (Apple Silicon & Intel) | [SE-Caption-Generator-mac.pkg](https://github.com/shahemtiaj/se-caption-generator/releases/download/v$VER/SE-Caption-Generator-mac.pkg) |
| **Windows** 10/11 64-bit | [SE-Caption-Generator-windows-setup.exe](https://github.com/shahemtiaj/se-caption-generator/releases/download/v$VER/SE-Caption-Generator-windows-setup.exe) |

Quit After Effects, run the installer, then open **Window › Extensions › SE Caption Generator** and paste your licence key in the **License** tab.
No key yet? Get one (free or Pro) at **[shahemtiaj.gumroad.com](https://shahemtiaj.gumroad.com/l/secaptiongenerator)**.

- **Mac:** if macOS says it can't check the developer, open System Settings › Privacy & Security and click **Open Anyway**.
- **Windows:** if SmartScreen appears, click **More info › Run anyway**.

## What's new in $VER

\`\`\`
EOF
awk -v v="$VER" '
  $0 ~ "^"v" " {on=1; getline; next}
  on && /^[0-9]+\.[0-9]+\.[0-9]+ \(/ {exit}
  on {print}
' "$ROOT/CHANGELOG.txt" | sed -e :a -e '/^\n*$/{$d;N;ba' -e '}'
echo '```'
