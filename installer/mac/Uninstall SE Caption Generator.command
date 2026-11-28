#!/bin/bash
# Removes SE Caption Generator installed by the macOS package.
# Double-click, then enter your Mac password when asked.
echo "Removing SE Caption Generator..."
sudo rm -rf "/Library/Application Support/Adobe/CEP/extensions/com.se.captiongenerator" \
            "/Library/Application Support/SE Caption Generator"
sudo pkgutil --forget com.se.captiongenerator.pkg >/dev/null 2>&1
echo "Done. Restart After Effects."
