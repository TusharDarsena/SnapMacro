#!/bin/bash
set -e

echo "========================================"
echo "  SnapMacro 3.0 — Midterm Demo"
echo "  $(date)"
echo "========================================"

echo ""
echo "1. Checking Python dependencies..."
cd engine
if [[ "$OSTYPE" == "darwin"* ]]; then
  pip install -q pynput pyobjc-framework-ApplicationServices pyobjc-framework-Quartz 2>/dev/null \
    || echo "  (pyobjc install failed — check Xcode CLT)"
else
  echo "  Linux: using system pyatspi (sudo apt install python3-pyatspi xdotool wmctrl)"
  pip install -q pynput python-dotenv Pillow anthropic 2>/dev/null \
    || echo "  (some pip deps failed — check venv)"
fi
cd ..

echo ""
echo "2. Running benchmark comparison..."
python demo/benchmark.py

echo ""
echo "3. Seeding demo macro..."
node demo/seed.js

echo ""
echo "4. Launching SnapMacro..."
npm run dev

echo ""
echo "========================================"
echo "  Demo complete."
echo "========================================"
