#!/bin/bash
# Incremental build + run. Never wipes build/ (rebuilding Verovio is expensive).
# To start clean deliberately: rm -rf build && ./build_and_run.sh
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$PROJECT_DIR"

cmake -B build -G Ninja
cmake --build build -j"$(nproc)"

# Pass extra args through, e.g. ./build_and_run.sh -platform offscreen
exec ./build/AllegroScore "$@"
