#!/usr/bin/env bash
# Writes web/preact.mjs: Preact, its hooks, signals and htm in one file. Needs bun; run it only to update them.
set -euo pipefail
out="$(cd "$(dirname "$0")/.." && pwd)/web/preact.mjs"
dir="$(mktemp -d)"
cd "$dir"
echo '{"name":"vendor","private":true}' > package.json
bun add --exact --ignore-scripts preact@11.3.0 @preact/signals@2.12.0 @preact/signals-core@1.15.0 htm@3.1.1 >&2
cat > entry.mjs <<'JS'
import { h } from 'preact';
import htm from 'htm';
export const html = htm.bind(h);
export { render } from 'preact';
export { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
export { batch, computed, effect, signal, untracked, useComputed, useSignal } from '@preact/signals';
JS
bun build entry.mjs --format=esm --target=browser --minify --outfile=bundle.mjs >&2
{ echo '/* preact 11.3.0, @preact/signals 2.12.0, htm 3.1.1, by scripts/vendor.sh. MIT and Apache-2.0 licenses. */'; cat bundle.mjs; } > "$out"
