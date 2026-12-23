#!/bin/bash
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed."
  echo "Please install Node.js LTS from https://nodejs.org and run this script again."
  exit 1
fi

echo "[1/2] Installing dependencies..."
npm install

echo "[2/2] Building macOS desktop app..."
npm run electron:build:mac

echo ""
echo "Done! Your desktop app is in the dist-electron folder."
open "$(pwd)/dist-electron"
