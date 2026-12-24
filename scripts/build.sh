#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/assets.py
"${BLOOD:-$HOME/.blood/bin/blood}" build paper.main -o ./paper
