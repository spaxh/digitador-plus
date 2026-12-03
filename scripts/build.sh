#!/usr/bin/env bash
# Gera dist/digitador-plus-<versão>.zip pronto para a Chrome Web Store.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(python3 -c "import json;print(json.load(open('extension/manifest.json'))['version'])")
mkdir -p dist
OUT="dist/digitador-plus-$VERSION.zip"
rm -f "$OUT"
(cd extension && zip -qr "../$OUT" . -x '*.DS_Store')
echo "$OUT"
