export PATH := env("HOME") / ".blood/bin:" + env("PATH")

# Everything to run before handing work over; does not touch ./paper
verify: assets check test

check:
    blood check

test:
    blood test
    node --test web/*.test.mjs

# assets.blood must match web/. A stale one is written anew, and the recipe fails to tell so
assets:
    #!/usr/bin/env bash
    set -euo pipefail
    before="$(sha256sum assets.blood)"
    python3 scripts/assets.py
    if [ "$before" != "$(sha256sum assets.blood)" ]; then
        echo "assets.blood was stale and is now up to date: run the checks again" >&2
        exit 1
    fi

# A server running from ./paper switches to the new build by itself
build:
    scripts/build.sh

# Serves web/ from disk, so that edits show at once
[positional-arguments]
dev *args:
    PAPER_WEB="{{justfile_directory()}}/web" ./paper "$@"
